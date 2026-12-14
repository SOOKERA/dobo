// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W0b: the preview's mock keeps Rust's rules for the walls (backendMockWall.ts, as the
// design notes' contract says them), and its samples load: ?wall=sample and ?wall=heavy.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Backend } from "./backend";
import type { WallItem, WallSpot } from "./types";

let mem: Record<string, string> = {};
const stubStorage = () =>
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => mem[k] ?? null,
    setItem: (k: string, v: string) => void (mem[k] = String(v)),
    removeItem: (k: string) => void delete mem[k],
  });
let mockBackend: () => Backend;
let ulid: (now?: number) => string;
// (The backend first, as the app loads it: it loads the mock itself, in the browser globals
// stood in for here.)
beforeAll(async () => {
  stubStorage();
  vi.stubGlobal("location", { search: "" });
  await (await import("./backend")).backendPromise;
  mockBackend = (await import("./backendMock")).mockBackend;
  ulid = (await import("./backendMockWall")).ulid;
});
/** A fresh preview (its notes in an empty localStorage), with these flags. */
function fresh(search: string): Backend {
  mem = {};
  stubStorage();
  vi.stubGlobal("location", { search });
  return mockBackend();
}
/** The same preview started again (its notes as saved). */
function again(search: string): Backend {
  vi.stubGlobal("location", { search });
  return mockBackend();
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const spot = (x: number, y: number): WallSpot => ({ x, y, w: 248, h: 0, rotation: 0 });

beforeEach(() => stubStorage());

describe("the samples", () => {
  it("?wall=sample: Chanel VR in Work › Clients, on its Wall", async () => {
    const api = fresh("?wall=sample");
    const all = await api.loadAll();
    const board = all.places!.find((p) => p.name === "Chanel VR")!;
    expect(all.places!.find((p) => p.id === board.parent_id)!.name).toBe("Clients");
    const rows = all.wall_items!.filter((r) => r.board === String(board.id));
    const count = (k: WallItem["kind"]) => rows.filter((r) => r.kind === k).length;
    expect([count("note"), count("picture"), count("words"), count("zone")]).toEqual([5, 7, 2, 1]);
    expect(all.wall_links!.length).toBe(4);
    expect(all.settings.wall_sides).toEqual({ [String(board.id)]: "wall" });
    // Each note row is one of the board's own notes.
    for (const r of rows.filter((x) => x.kind === "note")) expect(all.notes.find((n) => n.id === r.note_id)!.board_id).toBe(board.id);
    // Made once: the preview's board keeps it.
    await settle();
    expect((await again("?wall=sample").loadAll()).wall_items!.length).toBe(rows.length);
  });

  it("?wall=heavy: 300 notes, 200 pictures, 120 threads, 40 words, 15 zones", async () => {
    const all = await fresh("?wall=heavy").loadAll();
    const board = String(all.places!.find((p) => p.name === "Heavy wall")!.id);
    const rows = all.wall_items!.filter((r) => r.board === board);
    const count = (k: WallItem["kind"]) => rows.filter((r) => r.kind === k).length;
    expect([count("note"), count("picture"), count("words"), count("zone")]).toEqual([300, 200, 40, 15]);
    expect(all.wall_links!.length).toBe(120);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    for (const p of rows.filter((r) => r.kind === "picture")) {
      expect(p.px_w! * p.px_h!).toBeGreaterThanOrEqual(3.9e6);
      expect(p.px_w! * p.px_h!).toBeLessThanOrEqual(24.1e6);
    }
  });

  it("ids are ULIDs: 26 characters of Crockford base32, in the order made", () => {
    const a = ulid(1_700_000_000_000);
    const b = ulid(1_700_000_000_001);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a.slice(0, 10) < b.slice(0, 10)).toBe(true);
    expect(new Set(Array.from({ length: 2000 }, () => ulid())).size).toBe(2000);
  });
});

describe("Rust's rules, kept by the mock", () => {
  async function start() {
    const api = fresh("?wall=sample");
    const all = await api.loadAll();
    const board = String(all.places!.find((p) => p.name === "Chanel VR")!.id);
    const rows = all.wall_items!.filter((r) => r.board === board);
    return { api, all, board, rows, note: rows.find((r) => r.kind === "note")! };
  }

  it("a create of a note row: the live row as it is; else the old row at its old spot; else a new one", async () => {
    const { api, board, note } = await start();
    const [same] = (await api.wallWrite([{ board, kind: "note", note_id: note.note_id!, spot: spot(1, 1) }], [])).items;
    expect(same).toEqual(note);
    await api.wallWrite([{ id: note.id, gone: true }], []);
    const [back] = (await api.wallWrite([{ board, kind: "note", note_id: note.note_id!, spot: spot(1, 1) }], [])).items;
    expect([back.id, back.x, back.y, back.deleted_at]).toEqual([note.id, note.x, note.y, null]);
    const n = await api.createNote("New", "work", "soft", "Sky", Number(board));
    const [made] = (await api.wallWrite([{ board, kind: "note", note_id: n.id, spot: spot(5, 6) }], [])).items;
    expect([made.x, made.y, made.kind, made.note_id]).toEqual([5, 6, "note", n.id]);
    expect(made.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it("answers the rows it touched, whole, in the order sent; tombstoned ones too", async () => {
    const { api, board, rows } = await start();
    const [a, b] = rows;
    const saved = await api.wallWrite(
      [
        { id: b.id, z: 99 },
        { board, kind: "words", spot: spot(0, 0), body: { text: "Hi", style: {} } },
        { id: a.id, gone: true },
      ],
      [],
    );
    expect(saved.items.map((r) => r.id).slice(0, 1)).toEqual([b.id]);
    // (Without a ladder, as Rust answers a write: the page keeps the one it has.)
    const { ladder: _, ...bare } = b;
    expect(saved.items[0]).toEqual({ ...bare, z: 99 });
    expect(saved.items.some((r) => "ladder" in r)).toBe(false);
    expect(saved.items[1].text).toBe("Hi");
    expect(saved.items[2].id).toBe(a.id);
    expect(saved.items[2].deleted_at).not.toBeNull();
    // Only live rows load; the tombstoned one is kept (never deleted).
    expect((await api.loadAll()).wall_items!.some((r) => r.id === a.id)).toBe(false);
    const [kept] = (await api.wallWrite([{ id: a.id, gone: false }], [])).items;
    expect(kept.deleted_at).toBeNull();
  });

  it("a refusal anywhere in a write leaves everything as it was", async () => {
    const { api, rows } = await start();
    await expect(api.wallWrite([{ id: rows[0].id, z: 77 }, { id: "NOPE" }], [])).rejects.toBeTruthy();
    expect((await api.loadAll()).wall_items!.find((r) => r.id === rows[0].id)!.z).toBe(rows[0].z);
    await expect(api.wallWrite([{ board: "424242", kind: "words", spot: spot(0, 0) }], [])).rejects.toBeTruthy();
  });

  it("threads: two ends of one wall; only note → note can be 'then'", async () => {
    const { api, board, rows } = await start();
    const notes = rows.filter((r) => r.kind === "note");
    const zone = rows.find((r) => r.kind === "zone")!;
    const body = (kind: "then" | "line") => ({ kind, label: "", remind: false, bend: {} });
    await expect(api.wallWrite([], [{ board, from_item: notes[0].id, to_item: zone.id, body: body("then") }])).rejects.toBeTruthy();
    const [l] = (await api.wallWrite([], [{ board, from_item: notes[0].id, to_item: notes[1].id, body: body("then") }])).links;
    expect([l.from_item, l.to_item, l.kind]).toEqual([notes[0].id, notes[1].id, "then"]);
    await expect(api.wallWrite([], [{ board: "main:work", from_item: notes[0].id, to_item: notes[1].id, body: body("line") }])).rejects.toBeTruthy();
    // A thread stays when an end goes (the Wall hides it).
    await api.wallWrite([{ id: notes[1].id, gone: true }], []);
    expect((await api.loadAll()).wall_links!.some((x) => x.id === l.id)).toBe(true);
  });

  it("a bring-back of a note row while another live row holds that note answers the live one", async () => {
    const { api, board, note } = await start();
    await api.wallWrite([{ id: note.id, gone: true }], []);
    // (Two rows for one note: a second, as a merge from another PC could leave.)
    const all = JSON.parse(mem["ztodo-mock-v3"]);
    all.wall_items.push({ ...note, id: ulid(), deleted_at: null, x: 3 });
    mem["ztodo-mock-v3"] = JSON.stringify(all);
    const api2 = again("");
    const [r] = (await api2.wallWrite([{ id: note.id, gone: false, z: 500 }], [])).items;
    expect(r.id).not.toBe(note.id);
    expect(r.x).toBe(3);
    expect((await api2.loadAll()).wall_items!.filter((x) => x.board === board && x.note_id === note.note_id).length).toBe(1);
  });

  it("pin and unpin: the same file; with their argument, the exact rows back", async () => {
    const { api, all, rows, note } = await start();
    const pic = rows.find((r) => r.kind === "picture")!;
    const p = await api.wallPin(pic.id, note.note_id!);
    expect([p.path, p.note_id, p.item_id]).toEqual([pic.path, note.note_id, null]);
    // Undo: that row back at its own spot (x, y, w ignored).
    const [r] = (await api.wallUnpin(p.id, pic.board, 0, 0, 10, pic.id)).items;
    expect([r.id, r.x, r.y, r.w]).toEqual([pic.id, pic.x, pic.y, pic.w]);
    // Redo: that picture back exactly.
    const p2 = await api.wallPin(pic.id, note.note_id!, p);
    expect(p2).toEqual(p);
    // Another picture's path is refused.
    const other = all.pictures[0];
    await expect(api.wallPin(rows.filter((x) => x.kind === "picture")[1].id, note.note_id!, other)).rejects.toBeTruthy();
    // Taken out to a new row, centred, w wide; its Undo puts the same picture back.
    const snap = all.pictures[1];
    const [out] = (await api.wallUnpin(snap.id, pic.board, 400, 300, 200)).items;
    expect([out.path, out.x + out.w / 2, out.y + out.h / 2, out.w]).toEqual([snap.path, 400, 300, 200]);
    expect((await api.loadAll()).pictures.some((x) => x.id === snap.id)).toBe(false);
    expect(await api.wallPin(out.id, snap.note_id, snap)).toEqual(snap);
    expect((await api.loadAll()).pictures.find((x) => x.id === snap.id)).toEqual(snap);
  });

  it("a new row's z is above every row of its wall, tombstoned ones too; the first is 0", async () => {
    const { api, board, rows } = await start();
    const top = rows.reduce((m, r) => (r.z > m.z ? r : m));
    await api.wallWrite([{ id: top.id, gone: true }], []);
    const [w] = (await api.wallWrite([{ board, kind: "words", spot: spot(0, 0) }], [])).items;
    expect(w.z).toBe(top.z + 1);
    const [first] = (await api.wallWrite([{ board: "main:personal", kind: "words", spot: spot(0, 0) }], [])).items;
    expect(first.z).toBe(0);
    const [below] = (await api.wallWrite([{ board: "main:personal", kind: "zone", spot: spot(0, 0), z: -5 }], [])).items;
    expect(below.z).toBe(-5);
    const [next] = (await api.wallWrite([{ board: "main:personal", kind: "words", spot: spot(0, 0) }], [])).items;
    expect(next.z).toBe(1);
  });

  it("a row (or thread) tombstoned again keeps the time it first went", async () => {
    const { api, board, rows } = await start();
    const r = rows.find((x) => x.kind === "words")!;
    const [gone] = (await api.wallWrite([{ id: r.id, gone: true }], [])).items;
    await new Promise((ok) => setTimeout(ok, 5));
    const [again] = (await api.wallWrite([{ id: r.id, gone: true }], [])).items;
    expect(again.deleted_at).toBe(gone.deleted_at);
    const l = (await api.loadAll()).wall_links!.find((x) => x.board === board)!;
    const [lg] = (await api.wallWrite([], [{ id: l.id, gone: true }])).links;
    await new Promise((ok) => setTimeout(ok, 5));
    const [la] = (await api.wallWrite([], [{ id: l.id, gone: true }])).links;
    expect(la.deleted_at).toBe(lg.deleted_at);
  });

  it("refuses what Rust refuses: spots beyond the world or not finite, sizes below 0, styles and bends that aren't objects, a thread to itself", async () => {
    const { api, board, rows } = await start();
    const r = rows.find((x) => x.kind === "words")!;
    const notes = rows.filter((x) => x.kind === "note");
    const bad: Parameters<Backend["wallWrite"]>[] = [
      [[{ board, kind: "words", spot: { ...spot(0, 0), x: 2e7 } }], []],
      [[{ board, kind: "words", spot: { ...spot(0, 0), w: Infinity } }], []],
      [[{ board, kind: "words", spot: { ...spot(0, 0), w: -1 } }], []],
      [[{ board, kind: "words", spot: spot(0, 0), body: { text: "x", style: [] as unknown as Record<string, unknown> } }], []],
      [[{ board, kind: "words", spot: spot(0, 0), z: NaN }], []],
      [[{ id: r.id, spot: { ...spot(0, 0), y: -2e7 } }], []],
      [[{ id: r.id, body: { text: "x", style: null as unknown as Record<string, unknown> } }], []],
      [[], [{ board, from_item: notes[0].id, to_item: notes[0].id, body: { kind: "line", label: "", remind: false, bend: {} } }]],
      [[], [{ board, from_item: notes[0].id, to_item: notes[1].id, body: { kind: "line", label: "", remind: false, bend: "x" as unknown as Record<string, unknown> } }]],
    ];
    for (const [items, links] of bad) await expect(api.wallWrite(items, links), JSON.stringify([items, links])).rejects.toBeTruthy();
    expect((await api.loadAll()).wall_items!.find((x) => x.id === r.id)).toEqual(r);
    // At the edge of the world: fine.
    await expect(api.wallWrite([{ board, kind: "words", spot: { ...spot(1e7, -1e7), w: 1e7 } }], [])).resolves.toBeTruthy();
    await expect(api.wallSavePicture(new Uint8Array([1]), board, 2e7, 0, "png")).rejects.toBeTruthy();
    // The box as stored, not only the spot asked: centred on the world's edge, it reaches past.
    const before = (await api.loadAll()).wall_items!.length;
    await expect(api.wallSavePicture(new Uint8Array([1]), board, -1e7, 0, "png")).rejects.toBeTruthy();
    const pic = (await api.loadAll()).pictures[0];
    await expect(api.wallUnpin(pic.id, board, -1e7 + 1, 0, 100)).rejects.toBeTruthy();
    const after = await api.loadAll();
    expect([after.wall_items!.length, after.pictures.some((p) => p.id === pic.id)]).toEqual([before, true]);
  });

  it("pin: a snapshot of another note is refused, a path of another case or slash is the same file, a gone line leaves it the note's own", async () => {
    const { api, all, rows, note } = await start();
    const pic = rows.find((r) => r.kind === "picture")!;
    const other = all.notes.find((n) => n.id !== note.note_id)!;
    const p = await api.wallPin(pic.id, note.note_id!);
    await api.wallUnpin(p.id, pic.board, 0, 0, 10, pic.id);
    await expect(api.wallPin(pic.id, other.id, p)).rejects.toBeTruthy();
    await expect(api.wallPin(pic.id, note.note_id!, { ...p, path: p.path.toUpperCase() })).resolves.toBeTruthy();
    await api.wallUnpin(p.id, pic.board, 0, 0, 10, pic.id);
    // (A line of the note, deleted since.)
    const line = await api.createItem({ noteId: note.note_id!, kind: "task", text: "Gone" });
    await api.deleteItem(line.id);
    const back = await api.wallPin(pic.id, note.note_id!, { ...p, item_id: line.id });
    expect([back.id, back.item_id]).toEqual([p.id, null]);
  });

  it("wallThumb: a size off the ladder is refused; a file not the preview's own has none (null: the tile), as lib.rs", async () => {
    const { api, rows } = await start();
    const pic = rows.find((r) => r.kind === "picture")!;
    await expect(api.wallThumb(pic.path!, 300)).rejects.toBe("not a ladder size");
    await expect(api.wallThumb("C:\\elsewhere\\x.jpg", 256)).resolves.toBeNull();
    await expect(api.wallMoving("C:\\elsewhere\\x.gif")).resolves.toBeNull();
    // (No canvas in the tests: a ladder size answers null here, never an error.)
    await expect(api.wallThumb(pic.path!, 256)).resolves.toBeNull();
  });

  it("at the start, rows of notes and boards that are gone are tombstoned (archived notes keep theirs)", async () => {
    const { api, board, rows } = await start();
    const notes = rows.filter((r) => r.kind === "note");
    await api.deleteNote(notes[0].note_id!);
    const archived = (await api.loadAll()).notes.find((n) => n.id === notes[1].note_id)!;
    await api.updateNote({ ...archived, archived: true });
    await settle();
    let all = await again("").loadAll();
    expect(all.wall_items!.some((r) => r.id === notes[0].id)).toBe(false);
    expect(all.wall_items!.some((r) => r.id === notes[1].id)).toBe(true);
    const api3 = again("");
    await api3.deletePlace(Number(board));
    await settle();
    all = await again("").loadAll();
    expect(all.wall_items!.some((r) => r.board === board)).toBe(false);
    expect(all.wall_links!.some((l) => l.board === board)).toBe(false);
  });
});
