// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W0b: the wall store (wall.svelte.ts) over the preview's mock (?wall=sample): each change
// ONE Undo step with Redo, an Undo that keeps what changed meanwhile, `open()` writing once, a note
// back at its old spot, pictures in and out of a note with the exact rows, the settings pruned when
// the notes are read (never at mount), no backend call from a view being built, the writes Undo
// waits for, and the Undo words in both languages.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { backWords } from "./undoWords";
import { i18n, isKey, type Key } from "./i18n.svelte";
import type { Backend } from "./backend";
import type { Picture, WallItem } from "./types";

// (Loaded once the browser's globals are stood in for: testStore.ts. They load the backend, which
// loads the preview's mock at once.)
let wall: typeof import("./wall.svelte").wall;
let pruneWallSettings: typeof import("./wall.svelte").pruneWallSettings;
let thumbs: typeof import("./thumbs.svelte").thumbs;
let s: Awaited<ReturnType<typeof testStore>>;
let board: string;
beforeAll(async () => {
  s = await testStore("?wall=sample");
  ({ wall, pruneWallSettings } = await import("./wall.svelte"));
  ({ thumbs } = await import("./thumbs.svelte"));
  board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  i18n.choice = "en";
});

const on = () => wall.itemsOf(board);
const card = (title: string) => {
  const n = s.store.notes.find((x) => x.title === title && x.board_id === Number(board))!;
  return wall.noteRow(board, n.id)!;
};
const kind = (k: WallItem["kind"]) => on().filter((r) => r.kind === k);
const row = (id: string) => wall.byId.get(id);
/** Every call the backend gets from now on (`calls()` lists their names). */
function watch() {
  const names: string[] = [];
  const api = s.api as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(api)) if (typeof v === "function") vi.spyOn(api as Record<string, (...a: unknown[]) => unknown>, k).mockImplementation(((...a: unknown[]) => (names.push(k), (v as (...a: unknown[]) => unknown).apply(api, a))) as never);
  return () => names;
}
/** The rows as the mock's notes file has them now (live ones). */
const saved = async () => (await s.api.loadAll()).wall_items ?? [];

describe("the sample wall", () => {
  it("loads with the notes: 5 notes, a zone of 7 pictures, words, 4 threads, on its Wall", () => {
    expect(kind("note").length).toBe(5);
    expect(kind("picture").length).toBe(7);
    expect(kind("zone").map((r) => r.text)).toEqual(["References"]);
    expect(kind("words").length).toBe(2);
    expect(wall.linksOf(board).length).toBe(4);
    expect(wall.side(board)).toBe("wall");
    // Each picture is 4 to 24 MP, inside its zone.
    const zone = kind("zone")[0];
    for (const p of kind("picture")) {
      expect(p.px_w! * p.px_h!).toBeGreaterThanOrEqual(4e6);
      expect(p.px_w! * p.px_h!).toBeLessThanOrEqual(24e6);
      expect(p.x >= zone.x && p.y >= zone.y && p.x + p.w <= zone.x + zone.w && p.y + p.h <= zone.y + zone.h).toBe(true);
    }
    // The first card all done: the one after it wakes (W3b).
    const first = s.store.notes.find((n) => n.title === "Marquetry order" && n.board_id === Number(board))!;
    expect(s.store.items.filter((i) => i.note_id === first.id).every((i) => i.done_at != null)).toBe(true);
  });
});

describe("each change is ONE Undo step, with Redo", () => {
  const undo = () => s.store.history.undo();
  const redo = () => s.store.history.redo();

  it("moved (and to the front in the same step), resized, front and back", async () => {
    const a = card("Napkins");
    const b = card("Delivery");
    expect(await wall.move([a.id, b.id], 40, -10, true)).toBe(true);
    expect([row(a.id)!.x, row(a.id)!.y, row(b.id)!.x]).toEqual([a.x + 40, a.y - 10, b.x + 40]);
    expect(row(a.id)!.z).toBeGreaterThan(Math.max(...kind("note").filter((r) => r.id !== a.id && r.id !== b.id).map((r) => r.z)));
    expect(await undo()).toBe("Moved on the wall");
    expect([row(a.id)!.x, row(a.id)!.y, row(a.id)!.z, row(b.id)!.x]).toEqual([a.x, a.y, a.z, b.x]);
    expect(await redo()).toBe("Moved on the wall");
    expect(row(a.id)!.x).toBe(a.x + 40);
    expect((await saved()).find((r) => r.id === a.id)!.x).toBe(a.x + 40);

    const w = row(a.id)!.w;
    await wall.resize(a.id, { w: 320 });
    expect(row(a.id)!.w).toBe(320);
    expect(await undo()).toBe("Resized");
    expect(row(a.id)!.w).toBe(w);
    expect(await redo()).toBe("Resized");
    expect(row(a.id)!.w).toBe(320);

    const zone = kind("zone")[0];
    const pic = kind("picture")[3];
    // (Already at the back of its band: nothing to do, no step.)
    expect(await wall.toBack([kind("picture")[0].id])).toBe(false);
    expect(await wall.toBack([pic.id])).toBe(true);
    expect(row(pic.id)!.z).toBeLessThan(Math.min(...kind("picture").filter((r) => r.id !== pic.id).map((r) => r.z)));
    expect(await undo()).toBe("Sent to the back");
    expect(row(pic.id)!.z).toBe(pic.z);
    // (A zone stays in its own band, below the rest: alone there, it is at its front already.)
    expect(await wall.toFront([zone.id])).toBe(false);
    expect(await wall.toFront([pic.id])).toBe(true);
    expect(row(pic.id)!.z).toBeGreaterThan(Math.max(...on().filter((r) => r.id !== pic.id).map((r) => r.z)));
    expect(await undo()).toBe("Brought to the front");
    expect(row(pic.id)!.z).toBe(pic.z);
    expect(await redo()).toBe("Brought to the front");
    await undo();
  });

  it("words and zones added and changed", async () => {
    const words = (await wall.add({ board, kind: "words", spot: { x: 10, y: 700, w: 240, h: 0, rotation: 0 }, body: { text: "Hello", style: { kind: "plain", size: "M" } } }))!;
    expect(row(words.id)!.text).toBe("Hello");
    await wall.setWords(words.id, "Hello there");
    expect(row(words.id)!.text).toBe("Hello there");
    expect(row(words.id)!.style).toEqual({ kind: "plain", size: "M" });
    expect(await undo()).toBe("Words changed");
    expect(row(words.id)!.text).toBe("Hello");
    expect(await undo()).toBe("Words added");
    expect(row(words.id)).toBeUndefined();
    expect((await saved()).some((r) => r.id === words.id)).toBe(false);
    expect(await redo()).toBe("Words added");
    expect(row(words.id)!.text).toBe("Hello");

    const zone = (await wall.add({ board, kind: "zone", spot: { x: 0, y: 800, w: 300, h: 200, rotation: 0 }, body: { text: "Ideas", style: { colour: "Sky" } } }))!;
    await wall.setZone(zone.id, "Ideas, later", { colour: "Rose" });
    expect(row(zone.id)!.style).toEqual({ colour: "Rose" });
    expect(await undo()).toBe("Zone changed");
    expect([row(zone.id)!.text, row(zone.id)!.style]).toEqual(["Ideas", { colour: "Sky" }]);
    expect(await undo()).toBe("Zone added");
    expect(row(zone.id)).toBeUndefined();
  });

  it("removed from the wall (a note taken off never touches the note), and brought back", async () => {
    const pic = kind("picture")[1];
    await wall.remove([pic.id]);
    expect(row(pic.id)).toBeUndefined();
    expect(await undo()).toBe("Removed from the wall");
    expect(row(pic.id)).toEqual(pic);

    const c = card("Delivery");
    const notes = s.store.notes.length;
    await wall.remove([c.id]);
    expect(wall.noteRow(board, c.note_id!)).toBeUndefined();
    expect(s.store.notes.length).toBe(notes);
    expect(await undo()).toBe("Taken off the wall");
    expect(wall.noteRow(board, c.note_id!)!.id).toBe(c.id);
    expect(await redo()).toBe("Taken off the wall");
    await wall.bringBack([c.id]);
    expect(wall.noteRow(board, c.note_id!)!.id).toBe(c.id);
    expect(await undo()).toBe("Put on the wall");
    expect(wall.noteRow(board, c.note_id!)).toBeUndefined();
    expect(await redo()).toBe("Put on the wall");
  });

  it("threads drawn, changed and removed", async () => {
    const a = card("Napkins");
    const zone = kind("zone")[0];
    // Between a note and a zone: just a line (only two notes can be "then").
    expect(await wall.link(board, a.id, zone.id, "then")).toBeNull();
    const l = (await wall.link(board, a.id, zone.id))!;
    expect(l.kind).toBe("line");
    await wall.setLink(l.id, { label: "see these" });
    expect(wall.links.find((x) => x.id === l.id)!.label).toBe("see these");
    expect(await undo()).toBe("Thread changed");
    expect(wall.links.find((x) => x.id === l.id)!.label).toBe("");
    await redo();
    await wall.unlink([l.id]);
    expect(wall.links.some((x) => x.id === l.id)).toBe(false);
    expect(await undo()).toBe("Thread removed");
    expect(wall.links.find((x) => x.id === l.id)!.label).toBe("see these");
    expect(await undo()).toBe("Thread changed");
    expect(await undo()).toBe("Thread drawn");
    expect(wall.links.some((x) => x.id === l.id)).toBe(false);
    expect(await redo()).toBe("Thread drawn");
    expect(wall.links.some((x) => x.id === l.id)).toBe(true);
    // Two notes: "then" by default.
    const t = (await wall.link(board, card("Napkins").id, card("Review with Chenby").id))!;
    expect(t.kind).toBe("then");
    await undo();
  });

  it("pictures added: one step for all; one too big is said, the others come in", async () => {
    const toasts: unknown[] = [];
    vi.spyOn(s.store, "showToast").mockImplementation((t) => void toasts.push(t));
    const small = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
    const big = { size: 41_000_000, type: "image/png" } as Blob;
    const rows = await wall.addPictures(board, [
      { source: small, x: 100, y: 100 },
      { source: big, x: 200, y: 100 },
      { source: small, x: 300, y: 100 },
    ]);
    expect(rows.length).toBe(2);
    expect(toasts.length).toBe(1);
    // Centred on its point, the long side 480 at most.
    expect(rows[0].x + rows[0].w / 2).toBeCloseTo(100);
    expect(Math.max(rows[0].w, rows[0].h)).toBeLessThanOrEqual(480);
    expect(rows.every((r) => row(r.id))).toBe(true);
    expect(await undo()).toBe("Pictures added");
    expect(rows.some((r) => row(r.id))).toBe(false);
    expect(await redo()).toBe("Pictures added");
    expect(rows.every((r) => row(r.id))).toBe(true);
    const one = await wall.addPictures(board, [{ source: small, x: 0, y: 0 }]);
    expect(await undo()).toBe("Picture added");
    expect(row(one[0].id)).toBeUndefined();
  });
});

describe("rows as Rust answers them", () => {
  it("a picture keeps its ladder after a write answered without one (moved, Undo, taken off and back)", async () => {
    const pic = kind("picture")[3];
    // (As the notes' read gives it: two sizes made.)
    wall.load(
      wall.items.map((r) => (r.id === pic.id ? { ...r, ladder: [256, 1024] } : r)),
      wall.links,
    );
    const answers: unknown[] = [];
    const write = s.api.wallWrite;
    vi.spyOn(s.api, "wallWrite").mockImplementation(async (items, links) => {
      const out = await write.call(s.api, items, links);
      answers.push(...out.items);
      return out;
    });
    await wall.move([pic.id], 12, 0);
    expect(answers.every((r) => !(r as object).hasOwnProperty("ladder"))).toBe(true);
    expect(row(pic.id)!.ladder).toEqual([256, 1024]);
    expect(await s.store.history.undo()).toBe("Moved on the wall");
    expect(row(pic.id)!.ladder).toEqual([256, 1024]);
    await wall.remove([pic.id]);
    expect(await s.store.history.undo()).toBe("Removed from the wall");
    expect(row(pic.id)!.ladder).toEqual([256, 1024]);
    // One never known keeps what it came with (the mock's import answers `[]`; W2b asks for more).
    const [fresh] = await wall.addPictures(board, [{ source: new Blob([new Uint8Array([1])], { type: "image/png" }), x: 0, y: 0 }]);
    await wall.move([fresh.id], 1, 1);
    expect(row(fresh.id)!.ladder).toEqual([]);
  });

  it("rows of a kind this Dobo doesn't draw (a newer Dobo's) never reach the lists", async () => {
    const ink = { ...kind("words")[0], id: "01INKINKINKINKINKINKINKINK", kind: "ink" } as unknown as WallItem;
    wall.load([...wall.items, ink], wall.links);
    expect(row(ink.id)).toBeUndefined();
    expect(wall.items.some((r) => (r.kind as string) === "ink")).toBe(false);
    const all = await s.api.loadAll();
    wall.load(all.wall_items, all.wall_links);
  });

  it("nor do they from a write's answer", async () => {
    const w = kind("words")[0];
    const ink = { ...w, id: "01INKINKINKINKINKINKINKIN2", kind: "ink" } as unknown as WallItem;
    const write = s.api.wallWrite;
    vi.spyOn(s.api, "wallWrite").mockImplementation(async (items, links) => {
      const out = await write.call(s.api, items, links);
      return { ...out, items: [...out.items, ink] };
    });
    expect(await wall.move([w.id], 3, 0)).toBe(true);
    expect(row(ink.id)).toBeUndefined();
    expect(wall.items.some((r) => (r.kind as string) === "ink")).toBe(false);
    expect(row(w.id)!.x).toBe(w.x + 3);
    vi.restoreAllMocks();
    expect(await s.store.history.undo()).toBe("Moved on the wall");
  });
});

describe("Undo never takes off what was on the wall before its step", () => {
  it("bringBack: a row on the wall already is left out of the step", async () => {
    const a = card("Napkins");
    const b = card("Delivery");
    await wall.remove([b.id]);
    const record = vi.spyOn(s.store.history, "record");
    expect(await wall.bringBack([a.id])).toBe(false);
    expect(record).not.toHaveBeenCalled();
    expect(await wall.bringBack([a.id, b.id])).toBe(true);
    expect(await s.store.history.undo()).toBe("Put on the wall");
    expect([row(a.id)?.id, row(b.id)]).toEqual([a.id, undefined]);
    await s.store.history.redo();
    expect(row(b.id)?.id).toBe(b.id);
  });

  it("bringBack: a live row Rust answered in the place of the one asked is never in the step", async () => {
    const c = card("Delivery");
    await wall.remove([c.id]);
    // (As Rust answers when that note got another live row on this wall meanwhile, one the list
    // never held.)
    const other: WallItem = { ...c, id: "01OTHERLIVEROWOFTHATNOTE00", deleted_at: null };
    vi.spyOn(s.api, "wallWrite").mockResolvedValueOnce({ items: [other], links: [] });
    const record = vi.spyOn(s.store.history, "record");
    expect(await wall.bringBack([c.id])).toBe(false);
    expect(record).not.toHaveBeenCalled();
    expect(row(other.id)).toEqual(other);
    expect(row(c.id)).toBeUndefined();
    // (The lists as the notes file has them, then the removal undone.)
    const all = await s.api.loadAll();
    wall.load(all.wall_items, all.wall_links);
    expect(await s.store.history.undo()).toBe("Taken off the wall");
    expect(row(c.id)?.id).toBe(c.id);
  });

  it("add: two quick calls for one note make one step", async () => {
    const n = await s.api.createNote("Twice", "work", "soft", "Sky", Number(board));
    await s.store.reload();
    const record = vi.spyOn(s.store.history, "record");
    const sp = { x: 2000, y: 0, w: 248, h: 0, rotation: 0 };
    const [x, y] = await Promise.all([wall.add({ board, kind: "note", note_id: n.id, spot: sp }), wall.add({ board, kind: "note", note_id: n.id, spot: sp })]);
    expect(x!.id).toBe(y!.id);
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe("an Undo keeps what changed meanwhile", () => {
  it("moved, then its words and its width changed without a step: Undo puts back x and y alone", async () => {
    const words = kind("words")[1];
    await wall.move([words.id], 30, 30);
    // (Changed meanwhile without a step of its own: another group, and another field of the spot.)
    await s.api.wallWrite([{ id: words.id, body: { text: "Changed elsewhere", style: words.style }, spot: { x: words.x + 30, y: words.y + 30, w: 300, h: 0, rotation: 0 } }], []);
    const all = await s.api.loadAll();
    wall.load(all.wall_items, all.wall_links);
    expect(await s.store.history.undo()).toBe("Moved on the wall");
    const now = row(words.id)!;
    expect([now.x, now.y, now.w, now.text]).toEqual([words.x, words.y, 300, "Changed elsewhere"]);
  });
});

describe("opening a wall", () => {
  it("writes the missing note rows once, and nothing on a second call", async () => {
    const n = await s.api.createNote("Extra", "work", "soft", "Sky", Number(board));
    await s.store.reload();
    const calls = watch();
    const rows = await wall.open(board, new Map([[n.id, { x: 1500, y: 40, w: 248, h: 0, rotation: 0 }]]));
    expect(rows.map((r) => [r.note_id, r.x, r.y])).toEqual([[n.id, 1500, 40]]);
    expect(calls()).toEqual(["wallWrite"]);
    expect(await wall.open(board)).toEqual([]);
    expect(calls()).toEqual(["wallWrite"]);
  });

  it("a note without a spot given goes to the first free spot right of the others", async () => {
    const n = await s.api.createNote("Extra 2", "work", "soft", "Sage", Number(board));
    await s.store.reload();
    const right = Math.max(...on().map((r) => r.x + r.w));
    const [r] = await wall.open(board);
    expect(r.note_id).toBe(n.id);
    expect(r.x).toBe(right + 18);
  });

  it("never puts an Inbox or a note of another board on it", async () => {
    const inbox = await s.store.inboxId("work");
    expect(wall.homeNotes(board).some((n) => n.id === inbox)).toBe(false);
    expect(wall.homeNotes(board).every((n) => n.board_id === Number(board))).toBe(true);
    expect(await wall.add({ board, kind: "note", note_id: inbox, spot: { x: 0, y: 0, w: 248, h: 0, rotation: 0 } })).toBeNull();
  });

  it("a note put back where it once was returns to its old spot (the same row)", async () => {
    const c = card("Review with Chenby");
    await wall.remove([c.id]);
    const back = (await wall.add({ board, kind: "note", note_id: c.note_id!, spot: { x: 9999, y: 9999, w: 248, h: 0, rotation: 0 } }))!;
    expect([back.id, back.x, back.y]).toEqual([c.id, c.x, c.y]);
    // Already there: answered as it is, no step.
    const steps = s.store.history.canUndo;
    const again = await wall.add({ board, kind: "note", note_id: c.note_id!, spot: { x: 1, y: 1, w: 248, h: 0, rotation: 0 } });
    expect(again).toBe(row(c.id));
    expect(s.store.history.canUndo).toBe(steps);
  });
});

describe("pictures between a note and the wall: the same file, the exact rows back", () => {
  it("put in the note, Undo, Redo", async () => {
    const told: [Picture | null, number | null][] = [];
    s.store.picturesChanged = (b, g) => void told.push([b, g]);
    const soon = vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const pic = kind("picture")[2];
    const noteId = card("Napkins").note_id!;
    const p = (await wall.pin(pic.id, noteId))!;
    expect([p.note_id, p.path, p.item_id]).toEqual([noteId, pic.path, null]);
    expect(row(pic.id)).toBeUndefined();
    expect(s.store.pictures.at(-1)).toEqual(p);
    expect(told.at(-1)).toEqual([p, null]);
    expect(soon).toHaveBeenCalledWith(s.store.backend, p);
    expect(await s.store.history.undo()).toBe("Put in the note");
    expect(row(pic.id)).toEqual(pic);
    expect(s.store.pictures.some((x) => x.id === p.id)).toBe(false);
    expect(told.at(-1)).toEqual([null, p.id]);
    expect(await s.store.history.redo()).toBe("Put in the note");
    expect(s.store.pictures.find((x) => x.id === p.id)).toEqual(p);
    expect((await s.api.loadAll()).pictures.find((x) => x.id === p.id)).toEqual(p);
    expect(row(pic.id)).toBeUndefined();
    await s.store.history.undo();
    s.store.picturesChanged = null;
  });

  it("taken out of the note, Undo, Redo", async () => {
    const told: [Picture | null, number | null][] = [];
    s.store.picturesChanged = (b, g) => void told.push([b, g]);
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const chenby = s.store.notes.find((n) => n.title === "Chenby Co" && n.board_id == null)!;
    const before = s.store.pictures.filter((p) => p.note_id === chenby.id);
    const pic = before[1];
    const r = (await wall.unpin(pic.id, board, 700, 700, 200))!;
    expect([r.path, r.x + r.w / 2, r.y + r.h / 2, r.w]).toEqual([pic.path, 700, 700, 200]);
    expect(s.store.pictures.some((x) => x.id === pic.id)).toBe(false);
    expect(told.at(-1)).toEqual([null, pic.id]);
    expect(await s.store.history.undo()).toBe("Taken out of the note");
    // The same picture, at its place among the note's.
    expect(s.store.pictures.filter((p) => p.note_id === chenby.id)).toEqual(before);
    expect((await s.api.loadAll()).pictures.find((x) => x.id === pic.id)).toEqual(pic);
    expect(row(r.id)).toBeUndefined();
    expect(await s.store.history.redo()).toBe("Taken out of the note");
    expect(row(r.id)).toEqual(r);
    await s.store.history.undo();
    s.store.picturesChanged = null;
  });
});

describe("the Wall's settings", () => {
  it("are pruned at the start and after a restore (gone boards, gone threads, one key per thread), kept otherwise", async () => {
    const live = wall.linksOf(board)[0].id;
    // (Its card woke at the time "Marquetry order" was all done: W3b's key. Another of the same
    // thread before it: only the last of a thread is kept, W3b fix round M4.)
    const at = [...wall.woken.values()].flatMap((w) => w.by).find((v) => v.link.id === live)!.at;
    await s.store.setSetting("wall_sides", { [board]: "wall", "99999": "wall", "main:work": "wall", odd: "wall" });
    await s.store.setSetting("wall_views", { [board]: { x: 1, y: 2, zoom: 0.5 }, "99999": { x: 0, y: 0, zoom: 1 } });
    await s.store.setSetting("wall_seen", [`${live}@123`, `${live}@${at}`, "01GONEGONEGONEGONEGONEGONE@5", 7]);
    // Mid-session (a save that failed, the quick dump bar's new Inbox): an Undo may bring the
    // board or the thread back, so nothing goes.
    await s.store.reload();
    expect(Object.keys(s.store.settings.wall_sides as object)).toContain("99999");
    expect(Object.keys(s.store.settings.wall_views as object)).toContain("99999");
    expect(s.store.settings.wall_seen).toHaveLength(4);
    await s.store.reload({ tidy: true });
    expect(s.store.settings.wall_sides).toEqual({ [board]: "wall", "main:work": "wall", odd: "wall" });
    expect(s.store.settings.wall_views).toEqual({ [board]: { x: 1, y: 2, zoom: 0.5 } });
    expect(s.store.settings.wall_seen).toEqual([`${live}@${at}`]);
    expect((await s.api.loadAll()).settings.wall_seen).toEqual([`${live}@${at}`]);
    expect(wall.camera(board)).toEqual({ x: 1, y: 2, zoom: 0.5 });
    expect(wall.seen.has(`${live}@${at}`)).toBe(true);
    // Nothing gone: nothing written.
    expect(pruneWallSettings(s.store.settings, s.store.places, wall.links)).toEqual([]);
  });

  it("a board deleted, a reload mid-session, then its Undo: its side and camera are still there", async () => {
    const b = (await s.store.createPlace("work", "board", null, "Short-lived"))!;
    const key = String(b.id);
    await wall.setSide(key, "wall");
    await wall.saveCamera(key, { x: 3, y: 4, zoom: 1 });
    vi.spyOn(s.store, "showToast").mockImplementation(() => {});
    expect(await s.store.deletePlace(b)).toBe(true);
    expect(s.store.places.some((p) => p.id === b.id)).toBe(false);
    await s.store.reload();
    expect(await s.store.history.undo()).toBe("Board deleted");
    expect(s.store.places.some((p) => p.id === b.id)).toBe(true);
    expect([wall.side(key), wall.camera(key)]).toEqual(["wall", { x: 3, y: 4, zoom: 1 }]);
  });

  it("when the walls can't be read: the rows are kept, and the dismissed reminders too", async () => {
    const rows = wall.items;
    const live = wall.linksOf(board)[0].id;
    await s.store.setSetting("wall_seen", [`${live}@1`]);
    const all = await s.api.loadAll();
    vi.spyOn(s.api, "loadAll").mockResolvedValue({ ...all, wall_items: [], wall_links: [], walls_read: false });
    await s.store.reload({ tidy: true });
    expect(wall.items).toBe(rows);
    expect(s.store.settings.wall_seen).toEqual([`${live}@1`]);
    expect(pruneWallSettings({ wall_seen: ["gone@1"] }, [], [], false)).toEqual([]);
    vi.restoreAllMocks();
    await s.store.reload();
    expect(wall.items).toBe(rows);
  });

  it("when the boards can't be read: every board's side and camera are kept", async () => {
    await s.store.setSetting("wall_sides", { [board]: "wall", "99999": "wall" });
    await s.store.setSetting("wall_views", { [board]: { x: 1, y: 2, zoom: 0.5 }, "99999": { x: 0, y: 0, zoom: 1 } });
    const all = await s.api.loadAll();
    vi.spyOn(s.api, "loadAll").mockResolvedValue({ ...all, places: [], places_read: false });
    await s.store.reload({ tidy: true });
    expect(s.store.settings.wall_sides).toEqual({ [board]: "wall", "99999": "wall" });
    expect(Object.keys(s.store.settings.wall_views as object)).toEqual([board, "99999"]);
    expect(pruneWallSettings({ wall_sides: { 1: "wall" }, wall_views: { 1: {} } }, [], [], true, false)).toEqual([]);
    vi.restoreAllMocks();
    await s.store.reload({ tidy: true });
    expect(s.store.settings.wall_sides).toEqual({ [board]: "wall" });
    expect(s.store.settings.wall_views).toEqual({ [board]: { x: 1, y: 2, zoom: 0.5 } });
  });

  it("when the walls can't be read: nothing is changed there, said, and no step recorded", async () => {
    const all = await s.api.loadAll();
    vi.spyOn(s.api, "loadAll").mockResolvedValue({ ...all, wall_items: [], wall_links: [], walls_read: false });
    await s.store.reload();
    const toast = vi.spyOn(s.store, "showToast").mockImplementation(() => {});
    const record = vi.spyOn(s.store.history, "record");
    const write = vi.spyOn(s.api, "wallWrite");
    const pin = vi.spyOn(s.api, "wallPin");
    const a = card("Napkins");
    const l = wall.linksOf(board)[0];
    const pic = kind("picture")[0];
    const sp = { x: 0, y: 0, w: 100, h: 0, rotation: 0 };
    expect(await wall.move([a.id], 5, 5)).toBe(false);
    expect(await wall.toFront([a.id])).toBe(false);
    expect(await wall.remove([a.id])).toBe(false);
    expect(await wall.add({ board, kind: "words", spot: sp })).toBeNull();
    expect(await wall.add({ board, kind: "note", note_id: a.note_id!, spot: sp })).toBeNull();
    expect(await wall.bringBack(["01NOTONTHEWALLNOTONTHEWALL"])).toBe(false);
    expect(await wall.link(board, a.id, card("Delivery").id)).toBeNull();
    expect(await wall.setLink(l.id, { label: "x" })).toBe(false);
    expect(await wall.unlink([l.id])).toBe(false);
    expect(await wall.pin(pic.id, a.note_id!)).toBeNull();
    // A wall opened by its switch: nothing written, nothing said (W1 shows it on the Wall).
    expect(await wall.open(board)).toEqual([]);
    expect([write, pin, record].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
    expect(toast).toHaveBeenCalledTimes(10);
    const said = toast.mock.calls[0][0] as () => string;
    expect(said()).toBe("This wall can’t be read just now, so nothing was changed. Restart Dobo to try again.");
    i18n.choice = "fr";
    expect(said()).toBe("Ce mur ne peut pas être lu pour l’instant, rien n’a donc été changé. Redémarrez Dobo pour réessayer.");
    vi.restoreAllMocks();
    await s.store.reload();
    expect(await wall.move([a.id], 5, 5)).toBe(true);
    expect(await s.store.history.undo()).toBe("Moved on the wall");
  });

  it("are read without a write; sides, cameras and the dismissed are saved on an action only", async () => {
    const calls = watch();
    expect(wall.opensOn(board)).toBe("wall");
    expect(wall.side("main:personal")).toBe("columns");
    expect(wall.wheel).toBe("pan");
    expect(wall.openOn).toBe("last");
    expect(calls()).toEqual([]);
    await wall.setSide(board, "columns");
    expect(wall.side(board)).toBe("columns");
    await wall.setSide(board, "columns");
    await wall.saveCamera(board, { x: 5, y: 6, zoom: 9 });
    expect(wall.camera(board)).toEqual({ x: 5, y: 6, zoom: 4 });
    await wall.markSeen("x@1");
    await wall.markSeen("x@1");
    expect(calls()).toEqual(["setSetting", "setSetting", "setSetting"]);
    await s.store.setSetting("wall_open_on", "columns");
    await wall.setSide(board, "wall");
    expect(wall.opensOn(board)).toBe("columns");
    await s.store.setSetting("wall_open_on", "last");
  });
});

describe("never at mount", () => {
  it("a view being built (everything it reads) calls nothing on the backend", () => {
    const calls = watch();
    // (What a rehearsed Wall view reads: its rows, threads, side, camera, the notes on it.)
    void [wall.itemsOf(board), wall.linksOf(board), wall.byId, wall.itemsOn, wall.side(board), wall.opensOn(board), wall.camera(board), wall.seen, wall.wheel, wall.homeNotes(board), wall.noteRow(board, 1)];
    void wall.noteMoved({ id: 1 }, board, "main:work");
    void wall.forget({ id: 1 });
    expect(calls()).toEqual([]);
  });

  it("the moves' hooks are laid down, doing nothing yet (W1c)", async () => {
    const also = wall.noteMoved({ id: 1 }, board, "main:work");
    await also.run();
    await also.back();
    const gone = wall.forget({ id: 1 });
    await gone.run();
    await gone.back();
  });
});

describe("the writes Undo waits for", () => {
  it("wallWrite, wallPin and wallUnpin are writes (refusals said, waited for); the imports are not", async () => {
    const { guardWrites, onSaveFailed, writesInFlight } = await import("./backend");
    const told: unknown[] = [];
    onSaveFailed((e) => told.push(e));
    let answer!: () => void;
    const b = guardWrites({
      wallWrite: () => new Promise<void>((r) => (answer = r)),
      wallPin: () => Promise.reject("no pin"),
      wallUnpin: () => Promise.reject("no unpin"),
      wallSavePicture: () => Promise.reject("too big"),
      wallAddPictureFile: () => Promise.reject("not a picture"),
    } as unknown as Backend);
    const p = b.wallWrite([], []);
    expect(writesInFlight().length).toBe(1);
    answer();
    await p;
    await expect(b.wallPin("a", 1)).rejects.toBe("no pin");
    await expect(b.wallUnpin(1, "1", 0, 0, 10)).rejects.toBe("no unpin");
    await expect(b.wallSavePicture(new Uint8Array(), "1", 0, 0, "png")).rejects.toBe("too big");
    await expect(b.wallAddPictureFile("x", "1", 0, 0)).rejects.toBe("not a picture");
    expect(told).toEqual(["no pin", "no unpin"]);
    onSaveFailed(() => {});
  });
});

describe("the Undo words", () => {
  const LABELS = [
    "Moved on the wall",
    "Resized",
    "Brought to the front",
    "Sent to the back",
    "Put on the wall",
    "Taken off the wall",
    "Words added",
    "Words changed",
    "Zone added",
    "Zone changed",
    "Picture added",
    "Pictures added",
    "Put in the note",
    "Taken out of the note",
    "Thread drawn",
    "Thread changed",
    "Thread removed",
    "Removed from the wall",
    "Put back on the wall",
    "Duplicated",
  ];

  it("each label has its French and its own words back, both ways, in both languages", () => {
    for (const label of LABELS) {
      expect(isKey(label), label).toBe(true);
      for (const lang of ["en", "fr"] as const) {
        i18n.choice = lang;
        for (const way of [0, 1] as const) expect(backWords(label as Key, way), `${label} (${lang})`).not.toMatch(/^(Undone|Redone|Annulé|Rétabli)/);
      }
    }
    i18n.choice = "fr";
    expect(backWords("Put in the note", 0)).toBe("Image remise sur le mur");
    expect(backWords("Moved on the wall", 1)).toBe("Déplacement rétabli");
    expect(backWords("Put on the wall", 0)).toBe("Note enlevée du mur");
    expect(backWords("Put back on the wall", 1)).toBe("De nouveau remis sur le mur");
    i18n.choice = "en";
    expect(backWords("Put on the wall", 0)).toBe("Note taken off the wall");
    expect(backWords("Put back on the wall", 0)).toBe("Off the wall again");
  });
});
