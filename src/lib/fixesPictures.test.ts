// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo · Fixes: pictures pasted onto a note or into a new line, and files dropped on a note, are
// ONE Undo step each (before, a paste had no Undo at all: found by the Wall's W2).
import { describe, expect, it, vi } from "vitest";
import type { Backend } from "./backend";
import type { Picture } from "./types";

async function start() {
  vi.resetModules();
  const { testStore } = await import("./testStore");
  const t = await testStore();
  const store = t.store;
  const inbox = await store.inboxId(store.space);
  const words = await import("./undoWords");
  return { store, api: t.api, inbox, backWords: words.backWords };
}

const png = (bytes = 10) => ({ size: bytes, type: "image/png", arrayBuffer: async () => new Uint8Array(Math.min(bytes, 8)).buffer }) as unknown as Blob;
const saved = async (api: Backend) => (await api.loadAll()).pictures ?? [];

describe("Pictures pasted", () => {
  it("onto a note: one step takes them all out, and Redo brings them back as they were", async () => {
    const { store, api, inbox, backWords } = await start();
    const on = () => store.pictures.filter((p) => p.note_id === inbox).map((p) => p.id);
    const had = on();
    const told: [number | null, number | null][] = [];
    store.picturesChanged = (back, gone) => told.push([back?.id ?? null, gone]);
    expect(await store.pastePictures(inbox, [png(), png()], null)).toBe(true);
    const added = on().filter((id) => !had.includes(id));
    expect(added.length).toBe(2);
    expect(await store.history.undo()).toBe("Pictures added");
    expect(on()).toEqual(had);
    expect((await saved(api)).some((p: Picture) => added.includes(p.id))).toBe(false);
    expect(told.filter(([, gone]) => gone != null).map(([, g]) => g).sort()).toEqual([...added].sort());
    await store.redo();
    expect(on()).toEqual([...had, ...added]);
    expect((await saved(api)).filter((p: Picture) => added.includes(p.id)).length).toBe(2);
    expect(backWords("Pictures added", 0)).toBe("Pictures taken out");
  });

  it("as a new line: its line and its picture go together, and come back together", async () => {
    const { store, api, inbox } = await start();
    const had = store.items.length;
    expect(await store.pastePictures(inbox, [png()], "Picture")).toBe(true);
    const line = store.items[store.items.length - 1];
    expect(store.pictures.filter((p) => p.item_id === line.id).length).toBe(1);
    expect(await store.history.undo()).toBe("Picture added");
    expect(store.items.length).toBe(had);
    expect(store.pictures.some((p) => p.item_id === line.id)).toBe(false);
    expect((await api.loadAll()).items.some((x) => x.id === line.id)).toBe(false);
    await store.redo();
    expect(store.items.some((x) => x.id === line.id)).toBe(true);
    expect(store.pictures.filter((p) => p.item_id === line.id).length).toBe(1);
    expect((await saved(api)).some((p: Picture) => p.item_id === line.id)).toBe(true);
  });

  it("none kept: no step at all", async () => {
    const { store, inbox } = await start();
    const record = vi.spyOn(store.history, "record");
    expect(await store.pastePictures(inbox, [png(41_000_000)], null)).toBe(false);
    expect(record).not.toHaveBeenCalled();
  });
});

describe("Files dropped on a note", () => {
  it("pictures and other files are one step, said as files; one refused is said, the rest still come in", async () => {
    const { store, api, inbox, backWords } = await start();
    // (The preview can't read files: a picture file stands in for what Rust gives.)
    (store as unknown as { api: Backend }).api = {
      ...api,
      addPictureFile: (noteId: number, itemId: number | null, path: string) => (path.includes("bad") ? Promise.reject("Can't read bad.png") : api.savePicture(noteId, itemId, new Uint8Array([1]), "png")),
    } as Backend;
    const items = store.items.length;
    const pics = store.pictures.length;
    await store.dropFiles(inbox, ["C:\\a\\one.png", "C:\\a\\bad.png", "C:\\a\\plan.pdf"], (p) => p.endsWith(".png"));
    expect(store.items.length).toBe(items + 1);
    expect(store.items[store.items.length - 1].text).toBe("plan.pdf");
    expect(store.pictures.length).toBe(pics + 1);
    expect(String(store.toast?.text)).toContain("bad.png");
    expect(backWords("Files added", 0)).toBe("Files taken out");
    const line = store.items[store.items.length - 1];
    const pic = store.pictures[store.pictures.length - 1];
    const gone: (number | null)[] = [];
    store.picturesChanged = (_back, g) => gone.push(g);
    expect(await store.history.undo()).toBe("Files added");
    expect(store.items.length).toBe(items);
    expect(store.pictures.length).toBe(pics);
    expect(gone).toEqual([pic.id]);
    const all = await api.loadAll();
    expect(all.items.some((x) => x.id === line.id)).toBe(false);
    expect((all.pictures ?? []).some((p: Picture) => p.id === pic.id)).toBe(false);
    await store.redo();
    expect(store.items.length).toBe(items + 1);
    expect(store.pictures.length).toBe(pics + 1);
    const again = await api.loadAll();
    expect(again.items.some((x) => x.id === line.id)).toBe(true);
    expect((again.pictures ?? []).some((p: Picture) => p.id === pic.id)).toBe(true);
  });

  it("a line refused stops the drop there, said once, and what came in before keeps its Undo", async () => {
    const { store, api, inbox } = await start();
    let made = 0;
    (store as unknown as { api: Backend }).api = {
      ...api,
      addPictureFile: (n: number, i: number | null) => api.savePicture(n, i, new Uint8Array([1]), "png"),
      createItem: (a: Parameters<Backend["createItem"]>[0]) => (made++ ? Promise.reject("The disk is full") : api.createItem(a)),
    } as Backend;
    const toast = vi.spyOn(store, "showToast");
    const items = store.items.length;
    await store.dropFiles(inbox, ["C:\\a\\one.png", "C:\\a\\a.pdf", "C:\\a\\b.pdf", "C:\\a\\c.pdf"], (p) => p.endsWith(".png"));
    expect(made).toBe(2);
    expect(store.items.length).toBe(items + 1);
    expect(toast).not.toHaveBeenCalled();
    expect(await store.history.undo()).toBe("Files added");
    expect(store.items.length).toBe(items);
  });

  it("Redo after an Undo of a later change brings them back in order", async () => {
    const { store, inbox } = await start();
    const on = () => store.pictures.filter((p) => p.note_id === inbox).length;
    const had = on();
    await store.pastePictures(inbox, [png()], null);
    const t = (await store.addLine(inbox, "After", "task"))!;
    await store.undo();
    expect(store.items.some((x) => x.id === t.id)).toBe(false);
    await store.undo();
    expect(on()).toBe(had);
    await store.redo();
    expect(on()).toBe(had + 1);
    await store.redo();
    expect(store.items.some((x) => x.id === t.id)).toBe(true);
  });

  it("pictures alone are said as pictures", async () => {
    const { store, api, inbox } = await start();
    (store as unknown as { api: Backend }).api = { ...api, addPictureFile: (n: number, i: number | null) => api.savePicture(n, i, new Uint8Array([1]), "png") } as Backend;
    await store.dropFiles(inbox, ["C:\\a\\one.png"], () => true);
    expect(await store.history.undo()).toBe("Picture added");
  });
});
