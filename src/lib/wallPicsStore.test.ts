// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W2b over the store and the preview's mock (?wall=sample): pictures pasted (mock bytes)
// and dropped (paths) laid in a row, ONE step; a drop with no file (a browser's) said, never
// fetched, nothing asked of the backend; pictures put in a note and taken out, both ways, with
// their Undo and Redo bringing back the very rows (the picture's id, order and line; the wall
// row's id and spot), the same file, in the page and in the file; nothing changed while the walls
// can't be read; the switch's count; the Viewer's list following the wall.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";
import { i18n } from "./i18n.svelte";
import type { WallItem } from "./types";

let wall: typeof import("./wall.svelte").wall;
let thumbs: typeof import("./thumbs.svelte").thumbs;
let wallUi: typeof import("./wallUi.svelte").wallUi;
let fd: typeof import("./filedrop.svelte");
let viewer: typeof import("./viewer.svelte");
let s: Awaited<ReturnType<typeof testStore>>;
let board: string;
beforeAll(async () => {
  s = await testStore("?wall=sample");
  ({ wall } = await import("./wall.svelte"));
  ({ thumbs } = await import("./thumbs.svelte"));
  ({ wallUi } = await import("./wallUi.svelte"));
  fd = await import("./filedrop.svelte");
  viewer = await import("./viewer.svelte");
  board = String(s.store.places.find((p) => p.kind === "board" && p.name === "Chenby Co")!.id);
});
afterEach(() => {
  vi.restoreAllMocks();
  i18n.choice = "en";
});

const pictures = () => wall.itemsOf(board).filter((r) => r.kind === "picture");
const row = (id: string) => wall.byId.get(id);
const note = (title: string) => s.store.notes.find((n) => n.title === title && n.board_id === Number(board))!;
/** The file's side: the wall's rows (tombstoned too) and the notes' pictures. */
const file = async () => {
  const all = await s.api.loadAll();
  return { live: all.wall_items ?? [], pictures: all.pictures };
};
const png = (n = 4) => new Blob([new Uint8Array(n).fill(7)], { type: "image/png" });

describe("pictures put on a wall", () => {
  it("pasted (their bytes), several in a row centred on the point, tops lined up, ONE step", async () => {
    const before = pictures().length;
    const rows = await wall.addPictures(board, [{ source: png() }, { source: png(6) }, { source: png(8) }], { x: 2000, y: 900 });
    expect(rows.length).toBe(3);
    const left = Math.min(...rows.map((r) => r.x));
    const right = Math.max(...rows.map((r) => r.x + r.w));
    expect((left + right) / 2).toBeCloseTo(2000, 0);
    expect(new Set(rows.map((r) => r.y)).size).toBe(1);
    // Left to right, 24 apart, none over another.
    const xs = [...rows].sort((a, b) => a.x - b.x);
    expect(xs[1].x - (xs[0].x + xs[0].w)).toBeCloseTo(24, 0);
    // As laid, in the page and in the file.
    const f = await file();
    for (const r of rows) expect(f.live.find((x) => x.id === r.id)).toMatchObject({ x: r.x, y: r.y });
    expect(pictures().length).toBe(before + 3);
    expect(await s.store.history.undo()).toBe("Pictures added");
    expect(rows.some((r) => row(r.id))).toBe(false);
    expect(await s.store.history.redo()).toBe("Pictures added");
    // Back where they were laid.
    for (const r of rows) expect([row(r.id)?.x, row(r.id)?.y]).toEqual([r.x, r.y]);
    await s.store.history.undo();
  });

  it("the row can't be laid (refused): they come in where Rust put them, still ONE step", async () => {
    const write = s.api.wallWrite;
    vi.spyOn(s.api, "wallWrite").mockImplementationOnce(() => Promise.reject("no"));
    const rows = await wall.addPictures(board, [{ source: png() }, { source: png() }], { x: 0, y: 0 });
    expect(rows.length).toBe(2);
    expect(rows.every((r) => Math.abs(r.x + r.w / 2) < 1)).toBe(true);
    vi.spyOn(s.api, "wallWrite").mockImplementation(write);
    expect(await s.store.history.undo()).toBe("Pictures added");
  });

  it("dropped (paths of this computer: copied, never fetched), each a picture, ONE step", async () => {
    const add = vi.spyOn(s.api, "wallAddPictureFile");
    const rows = await wall.addPictures(board, [{ source: "C:\\Temp\\Hallway.jpg" }, { source: "C:\\Temp\\Loop.gif" }], { x: 100, y: 100 });
    expect(add.mock.calls.map((c) => c[0])).toEqual(["C:\\Temp\\Hallway.jpg", "C:\\Temp\\Loop.gif"]);
    expect(rows.map((r) => r.kind)).toEqual(["picture", "picture"]);
    expect(rows.every((r) => Math.max(r.w, r.h) <= 480)).toBe(true);
    expect(await s.store.history.undo()).toBe("Pictures added");
  });
});

describe("a drop on the Wall's paper (the window's own: paths only)", () => {
  /** A drop at (x, y), the Wall showing, `on` what is under the point. */
  async function drop(paths: string[], under: "paper" | "note" | "dock" | "corner" = "paper") {
    const el = {
      closest: (sel: string) => {
        if (sel.includes("[data-drop-note]") && under === "note") return { dataset: { dropNote: String(note("Delivery").id) } };
        if (sel === "[data-wall]") return under === "corner" ? null : { dataset: { wall: board } };
        if (sel.includes(".wall-dock") && under === "dock") return {};
        if (sel.includes(".corner") && under === "corner") return {};
        return null;
      },
    };
    vi.stubGlobal("document", { ...document, elementFromPoint: () => el });
    const dropPictures = vi.fn(async () => {});
    wallUi.on = board;
    wallUi.hands = { dropPictures } as unknown as typeof wallUi.hands;
    await fd.onFileDrop({ kind: "over", paths, x: 500, y: 400 });
    const over = { wall: fd.fileDrop.wall, bare: fd.fileDrop.bare, note: fd.fileDrop.note };
    await fd.onFileDrop({ kind: "drop", paths, x: 500, y: 400 });
    wallUi.on = null;
    wallUi.hands = null;
    return { dropPictures, over };
  }

  it("its pictures go on that wall where dropped; other files are left, and said (audit L1)", async () => {
    const toast = vi.spyOn(s.store, "showToast").mockImplementation(() => {});
    const { dropPictures, over } = await drop(["C:\\a.jpg", "C:\\b.pdf", "C:\\c.png"]);
    expect(over).toEqual({ wall: board, bare: false, note: null });
    expect(dropPictures).toHaveBeenCalledWith(["C:\\a.jpg", "C:\\c.png"], 500, 400, true);
    const said = toast.mock.calls[0][0] as () => string;
    expect(said()).toBe("Only pictures go on a wall. The other files were left.");
    i18n.choice = "fr";
    expect(said()).toBe("Seules les images vont sur un mur. Les autres fichiers n’ont pas été ajoutés.");
  });

  it("on the Wall's dock or the corner's controls: on the wall, in free room (never the Inbox: audit L2)", async () => {
    const inbox = vi.spyOn(s.store, "addPictureFile").mockResolvedValue(null);
    for (const under of ["dock", "corner"] as const) {
      const { dropPictures, over } = await drop(["C:\\a.jpg"], under);
      expect(over.wall).toBe(board);
      expect(dropPictures).toHaveBeenCalledWith(["C:\\a.jpg"], 500, 400, false);
    }
    expect(inbox).not.toHaveBeenCalled();
  });

  it("a drag that brings no file (a browser's): the hint and a toast say copy and paste; nothing fetched, nothing asked", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const toast = vi.spyOn(s.store, "showToast").mockImplementation(() => {});
    const calls: string[] = [];
    for (const k of ["wallAddPictureFile", "wallSavePicture", "addPictureFile", "createItem", "wallWrite"] as const) vi.spyOn(s.api, k).mockImplementation((() => (calls.push(k), Promise.reject("no"))) as never);
    const { dropPictures, over } = await drop([]);
    expect(over.bare).toBe(true);
    expect(dropPictures).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    const said = toast.mock.calls[0][0] as () => string;
    expect(said()).toBe("Copy the picture in your browser, then press Ctrl+V here");
    i18n.choice = "fr";
    expect(said()).toBe("Copiez l’image dans votre navigateur, puis faites Ctrl+V ici");
  });

  it("other files alone: said; on a note of the Wall: into that note, as on the board", async () => {
    const toast = vi.spyOn(s.store, "showToast").mockImplementation(() => {});
    const { dropPictures } = await drop(["C:\\b.pdf"]);
    expect(dropPictures).not.toHaveBeenCalled();
    expect((toast.mock.calls[0][0] as () => string)()).toBe("Only pictures go on a wall. Drop other files on a note.");
    const add = vi.spyOn(s.store, "addPictureFile").mockResolvedValue(null);
    const r = await drop(["C:\\a.jpg"], "note");
    expect(r.dropPictures).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith(note("Delivery").id, null, "C:\\a.jpg");
  });
});

describe("between a note and the wall: the same file, the very rows back", () => {
  it("put in the note: Undo takes it out to that row at its old spot; Redo puts back that picture", async () => {
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const pic = pictures()[4];
    const n = note("Review with Chenby");
    const sortBefore = Math.max(-1, ...s.store.pictures.filter((p) => p.note_id === n.id).map((p) => p.sort));
    const calls: string[] = [];
    for (const k of ["wallSavePicture", "wallAddPictureFile", "savePicture", "addPictureFile"] as const) vi.spyOn(s.api, k).mockImplementation((() => (calls.push(k), Promise.reject("no"))) as never);
    const p = (await wall.pin(pic.id, n.id))!;
    // The note's last picture, the same file; the row off the wall, in the page and the file.
    expect([p.note_id, p.path, p.item_id, p.sort]).toEqual([n.id, pic.path, null, sortBefore + 1]);
    let f = await file();
    expect(f.live.some((r) => r.id === pic.id)).toBe(false);
    expect(f.pictures.find((x) => x.id === p.id)).toMatchObject({ path: pic.path, note_id: n.id });
    expect(await s.store.history.undo()).toBe("Put in the note");
    f = await file();
    expect(row(pic.id)).toEqual(pic);
    expect(f.live.find((r) => r.id === pic.id)).toMatchObject({ x: pic.x, y: pic.y, w: pic.w, h: pic.h, path: pic.path });
    expect(f.pictures.some((x) => x.id === p.id)).toBe(false);
    expect(await s.store.history.redo()).toBe("Put in the note");
    f = await file();
    // The very picture: its id, its order, its line.
    expect(f.pictures.find((x) => x.id === p.id)).toMatchObject({ id: p.id, sort: p.sort, item_id: p.item_id, note_id: n.id, path: pic.path });
    expect(s.store.pictures.find((x) => x.id === p.id)).toMatchObject({ id: p.id, sort: p.sort, item_id: null, path: pic.path });
    expect(f.live.some((r) => r.id === pic.id)).toBe(false);
    await s.store.history.undo();
    // Never a file copied: no import of any kind was asked for.
    expect(calls).toEqual([]);
  });

  it("taken out: Undo puts back that very picture (its id, order and line) where it was; Redo takes it out to that row", async () => {
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const n = s.store.notes.find((x) => s.store.pictures.filter((p) => p.note_id === x.id).length >= 2)!;
    const list = s.store.pictures.filter((p) => p.note_id === n.id);
    const line = s.store.items.find((i) => i.note_id === n.id)!;
    // (One of its pictures in the middle of its list, on a line: what has to come back exactly.)
    const target = list[1];
    s.store.pictures = s.store.pictures.map((p) => (p.id === target.id ? { ...p, item_id: line.id } : p));
    const snap = s.store.pictures.find((p) => p.id === target.id)!;
    const at = s.store.pictures.findIndex((p) => p.id === target.id);
    const r = (await wall.unpin(target.id, board, 3000, 3000, 300))!;
    expect([r.path, r.x + r.w / 2, r.y + r.h / 2, r.w]).toEqual([snap.path, 3000, 3000, 300]);
    expect(s.store.pictures.some((p) => p.id === target.id)).toBe(false);
    expect(await s.store.history.undo()).toBe("Taken out of the note");
    expect(s.store.pictures.findIndex((p) => p.id === target.id)).toBe(at);
    expect(s.store.pictures.find((p) => p.id === target.id)).toMatchObject({ id: snap.id, sort: snap.sort, item_id: line.id, note_id: n.id, path: snap.path });
    expect(row(r.id)).toBeUndefined();
    expect((await file()).live.some((x) => x.id === r.id)).toBe(false);
    expect(await s.store.history.redo()).toBe("Taken out of the note");
    // That very row, at its spot.
    expect(row(r.id)).toMatchObject({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h, path: snap.path });
    expect(s.store.pictures.some((p) => p.id === target.id)).toBe(false);
    await s.store.history.undo();
  });

  it("taken out, its line deleted since: Undo puts it back as the note's own (no line)", async () => {
    vi.spyOn(thumbs, "soon").mockImplementation(() => {});
    const n = s.store.notes.find((x) => s.store.pictures.some((p) => p.note_id === x.id))!;
    const target = s.store.pictures.find((p) => p.note_id === n.id)!;
    const r = (await wall.unpin(target.id, board, 0, 0, 200))!;
    // (Its snapshot named a line that no longer is.)
    const pin = s.api.wallPin;
    vi.spyOn(s.api, "wallPin").mockImplementation((id, noteId, p) => pin.call(s.api, id, noteId, p ? { ...p, item_id: 987654 } : p));
    expect(await s.store.history.undo()).toBe("Taken out of the note");
    expect(s.store.pictures.find((p) => p.id === target.id)?.item_id).toBeNull();
    expect(row(r.id)).toBeUndefined();
  });

  it("while the walls can't be read: nothing put in, taken out nor added; said; no step", async () => {
    const all = await s.api.loadAll();
    vi.spyOn(s.api, "loadAll").mockResolvedValue({ ...all, wall_items: [], wall_links: [], walls_read: false });
    await s.store.reload();
    const toast = vi.spyOn(s.store, "showToast").mockImplementation(() => {});
    const record = vi.spyOn(s.store.history, "record");
    const calls: string[] = [];
    for (const k of ["wallPin", "wallUnpin", "wallSavePicture", "wallAddPictureFile", "wallWrite"] as const) vi.spyOn(s.api, k).mockImplementation((() => (calls.push(k), Promise.reject("no"))) as never);
    const pic = pictures()[0];
    const other = s.store.pictures[0];
    expect(await wall.pin(pic.id, note("Napkins").id)).toBeNull();
    expect(await wall.unpin(other.id, board, 0, 0, 100)).toBeNull();
    expect(await wall.addPictures(board, [{ source: png() }], { x: 0, y: 0 })).toEqual([]);
    expect([calls, record.mock.calls.length, toast.mock.calls.length]).toEqual([[], 0, 3]);
    vi.restoreAllMocks();
    await s.store.reload();
  });
});

describe("the switch's count and the Viewer's list", () => {
  it("counts the sample wall's pictures, words and zones; its Viewer list follows it", async () => {
    const { wallCount, readingPictures } = await import("./wallPics");
    expect(wallCount(wall.itemsOf(board))).toEqual({ pictures: 7, words: 2, zones: 1, total: 10 });
    // No loose things on the main board's wall: no count.
    expect(wallCount(wall.itemsOf("main:personal")).total).toBe(0);
    const ids = readingPictures(pictures()).map((r: WallItem) => r.id);
    viewer.openWallViewer(board, wall.items, ids[2]);
    expect([viewer.viewer.wall?.ids, viewer.viewer.index, viewer.viewer.open]).toEqual([ids, 2, true]);
    await wall.remove([ids[1]]);
    expect(viewer.wallPictures(ids, wall.byId).ids).toEqual(ids.filter((x) => x !== ids[1]));
    expect(await s.store.history.undo()).toBe("Removed from the wall");
    expect(viewer.wallPictures(ids, wall.byId).ids).toEqual(ids);
    // A note's pictures opened after: no wall source left.
    viewer.openViewer(s.store.pictures.slice(0, 1), 0);
    expect(viewer.viewer.wall).toBeNull();
    viewer.viewer.open = false;
  });
});
