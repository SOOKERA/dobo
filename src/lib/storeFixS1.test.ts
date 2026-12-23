// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// 1.5.0 pre-release fix round, part S1 (the store): an Undo pressed while pictures are still coming
// in (a paste or a drop on a note, pictures put on a wall) waits for them and takes them back,
// never the step before (C2, F1); a write that changes no thread keeps each note's threads out the
// same object (F3, speed S1); an older wall write's answer arriving after a newer one's is not
// merged over it (F2).
import { describe, expect, it, vi } from "vitest";
import type { Backend } from "./backend";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const png = (bytes = 10) => ({ size: bytes, type: "image/png", arrayBuffer: async () => new Uint8Array(Math.min(bytes, 8)).buffer }) as unknown as Blob;

async function start(search = "") {
  vi.resetModules();
  const { testStore } = await import("./testStore");
  const t = await testStore(search);
  const { wall } = await import("./wall.svelte");
  return { ...t, wall, inbox: await t.store.inboxId(t.store.space) };
}

/** A step before the import: its Undo must not run while the import is under way. */
function stepBefore(store: { history: { record(s: { label: string; undo: () => Promise<void>; redo: () => Promise<void> }): void } }) {
  const undone = vi.fn(async () => {});
  store.history.record({ label: "Task done", undo: undone, redo: async () => {} });
  return undone;
}

/** `name` on the backend answered `ms` later (as a big file's copy and hash take). */
function slow(api: Backend, name: "savePicture" | "addPictureFile" | "wallSavePicture", ms: number, run?: (...a: unknown[]) => Promise<unknown>) {
  const real = (run ?? (api[name] as (...a: unknown[]) => Promise<unknown>)).bind(api);
  (api as unknown as Record<string, unknown>)[name] = async (...a: unknown[]) => {
    await sleep(ms);
    return real(...a);
  };
}

describe("Undo waits for pictures still coming in (C2, F1)", () => {
  it("a paste on a note: Ctrl+Z at once takes back the paste, and the step before keeps its place", async () => {
    const { store, api, inbox } = await start();
    const undone = stepBefore(store);
    const had = store.pictures.length;
    slow(api, "savePicture", 200);
    const pasting = store.pastePictures(inbox, [png()], null);
    await sleep(20);
    await store.undo();
    expect(await pasting).toBe(true);
    expect(undone).not.toHaveBeenCalled();
    expect(store.pictures.length).toBe(had);
    expect(store.history.canRedo).toBe(true);
    expect(await store.history.redo()).toBe("Picture added");
    expect(store.pictures.length).toBe(had + 1);
  });

  it("a drop on a note: the same", async () => {
    const { store, api, inbox } = await start();
    const undone = stepBefore(store);
    const had = store.pictures.length;
    slow(api, "addPictureFile", 200, (noteId, itemId) => api.savePicture(noteId as number, itemId as number | null, new Uint8Array([1]), "png"));
    const dropping = store.dropFiles(inbox, ["C:\\a\\one.png"], () => true);
    await sleep(20);
    await store.undo();
    await dropping;
    expect(undone).not.toHaveBeenCalled();
    expect(store.pictures.length).toBe(had);
    expect(store.history.canRedo).toBe(true);
  });

  it("pictures put on a wall: the same", async () => {
    const { store, api, wall } = await start("?wall=sample");
    const board = String(store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const undone = stepBefore(store);
    const had = wall.itemsOf(board).length;
    slow(api, "wallSavePicture", 200);
    const adding = wall.addPictures(board, [{ source: new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }), x: 0, y: 0 }]);
    await sleep(20);
    await store.undo();
    const [row] = await adding;
    expect(undone).not.toHaveBeenCalled();
    expect(wall.itemsOf(board).length).toBe(had);
    expect(wall.itemsOf(board).some((r) => r.id === row.id)).toBe(false);
    expect(store.history.canRedo).toBe(true);
  });

  it("a refused import is still said once, and Undo isn't held by it", async () => {
    const { store, api, inbox } = await start();
    const said = vi.spyOn(store, "showToast");
    api.savePicture = () => Promise.reject("The disk is full");
    expect(await store.pastePictures(inbox, [png()], null)).toBe(false);
    expect(said).toHaveBeenCalledTimes(1);
  });
});

describe("threads out kept the same objects (F3, speed S1)", () => {
  it("a write that changes no thread keeps a note's threads out; a thread's change gives new ones", async () => {
    const { store, wall } = await start("?wall=sample");
    const board = String(store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const note = (title: string) => store.notes.find((n) => n.title === title && n.board_id === Number(board))!;
    const from = note("Marquetry order").id;
    const was = wall.outOf(board, from)!;
    expect(was).not.toBeNull();
    const words = wall.itemsOf(board).find((r) => r.kind === "words" || r.kind === "zone")!;
    expect(await wall.move([words.id], 10, 0)).toBe(true);
    expect(wall.outOf(board, from)).toBe(was);
    // (Its note's own row moved: the same thread, the same note, still the same.)
    expect(await wall.move([wall.noteRow(board, from)!.id], 0, 10)).toBe(true);
    expect(wall.outOf(board, from)).toBe(was);
    expect(await wall.setLink(was.link.id, { label: "Friday" })).toBe(true);
    const now = wall.outOf(board, from)!;
    expect(now).not.toBe(was);
    expect(now.link.label).toBe("Friday");
    expect(now.to).toBe(was.to);
  });
});

describe("an older wall write's answer is not merged over a newer one's (F2)", () => {
  it("a move answered after the remove sent after it: the row stays removed", async () => {
    const { store, api, wall } = await start("?wall=sample");
    const board = String(store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const words = wall.itemsOf(board).find((r) => r.kind === "words")!;
    const real = api.wallWrite.bind(api);
    let first = true;
    api.wallWrite = async (items, links) => {
      const answer = await real(items, links);
      if (first) {
        first = false;
        await sleep(60);
      }
      return answer;
    };
    const moving = wall.move([words.id], 40, 0);
    await sleep(0);
    const removing = wall.remove([words.id]);
    await Promise.all([moving, removing]);
    expect(wall.itemsOf(board).some((r) => r.id === words.id)).toBe(false);
    // (The next write's answer, in order again, is merged as ever.)
    api.wallWrite = real;
    await wall.bringBack([words.id]);
    expect(wall.itemsOf(board).find((r) => r.id === words.id)?.x).toBe(words.x + 40);
  });

  it("writes go one after another (H2): the next is sent only once a slow one has answered, and the last one sent is what stays", async () => {
    const { store, api, wall } = await start("?wall=sample");
    const board = String(store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const words = wall.itemsOf(board).find((r) => r.kind === "words")!;
    const real = api.wallWrite.bind(api);
    const log: string[] = [];
    let n = 0;
    api.wallWrite = async (items, links) => {
      const k = ++n;
      log.push(`sent ${k}`);
      // (The first run late, as a pool thread may: it would land after the second if both were sent.)
      if (k === 1) await sleep(80);
      const answer = await real(items, links);
      log.push(`answered ${k}`);
      return answer;
    };
    const moving = wall.move([words.id], 40, 0);
    await sleep(0);
    const removing = wall.remove([words.id]);
    await sleep(20);
    expect(log).toEqual(["sent 1"]);
    // (An Undo pressed meanwhile waits for both, the one waiting its turn too.)
    const undoing = store.undo();
    await Promise.all([moving, removing]);
    expect(log).toEqual(["sent 1", "answered 1", "sent 2", "answered 2"]);
    expect(wall.itemsOf(board).some((r) => r.id === words.id)).toBe(false);
    api.wallWrite = real;
    await undoing;
    // (That Undo took back the remove, the last step, never the move before it.)
    expect(wall.itemsOf(board).find((r) => r.id === words.id)?.x).toBe(words.x + 40);
  });

  it("a refused write doesn't hold up the next one", async () => {
    const { store, api, wall } = await start("?wall=sample");
    const board = String(store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const words = wall.itemsOf(board).find((r) => r.kind === "words")!;
    const real = api.wallWrite.bind(api);
    let n = 0;
    api.wallWrite = async (items, links) => {
      if (++n === 1) {
        await sleep(30);
        throw new Error("The disk is full");
      }
      return real(items, links);
    };
    const refused = wall.move([words.id], 40, 0);
    const next = wall.move([words.id], 0, 15);
    await expect(refused).rejects.toThrow("The disk is full");
    expect(await next).toBe(true);
    const now = wall.itemsOf(board).find((r) => r.id === words.id)!;
    expect([now.x, now.y]).toEqual([words.x, words.y + 15]);
  });

  it("answers in order are all merged, and a later write's answer is never held back by an old one", async () => {
    const { store, wall } = await start("?wall=sample");
    const board = String(store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
    const words = wall.itemsOf(board).find((r) => r.kind === "words")!;
    await wall.move([words.id], 5, 0);
    await wall.move([words.id], 5, 0);
    expect(wall.itemsOf(board).find((r) => r.id === words.id)!.x).toBe(words.x + 10);
  });
});
