// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The 30-day Trash (src-tauri/src/things.rs), over the preview's mock with its sample boards: a
// deleted note goes there, no question, off its board, its reminders quiet, never counted, never
// on a wall nor waking its next card; Undo and Redo of every way in and out (a card's menu, the
// Archive's Delete, Empty archive, Put back, Empty the Trash); Put back lands on its board at its
// place, or on its space's main board when that board is gone; "Empty archive" leaves the Trash
// alone; "Gone in 12 days" counts on the Trash's clock.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { i18n } from "./i18n.svelte";
import { wake, type WakeWorld } from "./wake";
import { placeKey } from "./placeNav";
import type { Item, Note, WallItem, WallLink } from "./types";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample");
});
afterEach(() => {
  i18n.choice = "en";
});

const store = () => s.store;
const note = (title: string) => store().notes.find((n) => n.title === title)!;
const said = () => {
  const w = store().toast?.text;
  return typeof w === "function" ? w() : w;
};
const live = (id: number) => store().notes.some((n) => n.id === id && !n.archived);
/** A fresh Work note on the main board, with a line. */
let made = 0;
async function fresh(): Promise<Note> {
  const n = await store().newNote(`Fresh ${++made}`, "work", null);
  await store().addLine(n.id, "Something to do", "task");
  return store().notes.find((x) => x.id === n.id)!;
}
/** The file as the mock keeps it. */
const file = async () => s.api.loadAll();

describe("a note deleted goes to the Trash", () => {
  it("no question, off its board, out of the Archive's list, said with Undo and the way to it", async () => {
    const n = await fresh();
    expect(store().visibleNotes.some((x) => x.id === n.id)).toBe(true);
    await store().deleteNote(n);
    expect(store().trash.has(n.id)).toBe(true);
    expect(store().trashed.map((x) => x.id)).toContain(n.id);
    expect(store().archived.some((x) => x.id === n.id)).toBe(false);
    expect(store().visibleNotes.some((x) => x.id === n.id)).toBe(false);
    // (Its lines are kept with it.)
    expect(store().items.some((i) => i.note_id === n.id)).toBe(true);
    expect(said()).toBe("In the Trash");
    expect(store().toast?.more).toBeTruthy();
    // In the file: archived (at the real time, as an older Dobo shows it) and marked, on the
    // Trash's clock, with how it was before (from its board).
    const f = await file();
    const t = f.things!.find((x) => x.note_id === n.id)!;
    expect(t.away).toBe("trash");
    expect(t.away_at).toBe(store().trash.get(n.id));
    const before = JSON.parse(t.away_with!) as { archived: boolean; archived_at: number };
    expect(before.archived).toBe(false);
    expect(f.notes.find((x) => x.id === n.id)!.archived_at).toBe(before.archived_at);
    // "See the Trash" opens the Archive on its Trash tab.
    let opened: unknown = null;
    const was = window.dispatchEvent;
    (window as unknown as { dispatchEvent: (e: Event) => boolean }).dispatchEvent = (e: Event) => ((opened = (e as CustomEvent).detail), true);
    store().toast!.more!.run();
    window.dispatchEvent = was;
    expect(opened).toBe("board");
    expect(store().archiveTab).toBe("trash");
  });

  it("Undo puts it back on its board at its place, Redo in the Trash again at the time it first went", async () => {
    const n = await fresh();
    await store().deleteNote(n);
    const at = store().trash.get(n.id)!;
    expect(await store().history.undo()).toBe("Note deleted");
    expect(live(n.id)).toBe(true);
    expect(store().trash.has(n.id)).toBe(false);
    expect(store().visibleNotes.some((x) => x.id === n.id)).toBe(true);
    await store().history.redo();
    expect(store().trash.get(n.id)).toBe(at);
    expect(live(n.id)).toBe(false);
    await store().history.undo();
    expect(live(n.id)).toBe(true);
  });

  it("from the Archive: into the Trash; Undo puts it back in the Archive with its own time", async () => {
    const n = await fresh();
    await store().archive(n);
    const archivedAt = store().notes.find((x) => x.id === n.id)!.archived_at;
    expect(archivedAt).toBeTruthy();
    await store().deleteNote(store().notes.find((x) => x.id === n.id)!);
    expect(store().trash.has(n.id)).toBe(true);
    expect(store().archived.some((x) => x.id === n.id)).toBe(false);
    await store().history.undo();
    expect(store().trash.has(n.id)).toBe(false);
    expect(store().archived.find((x) => x.id === n.id)?.archived_at).toBe(archivedAt);
  });

  it("the Inbox never goes, nor a note in the Trash already", async () => {
    const inbox = store().notes.find((n) => store().inboxIds.has(n.id) && n.space === "work")!;
    await store().deleteNote(inbox);
    expect(store().trash.has(inbox.id)).toBe(false);
    expect(live(inbox.id)).toBe(true);
    const n = await fresh();
    await store().deleteNote(n);
    const at = store().trash.get(n.id);
    await store().deleteNote(store().notes.find((x) => x.id === n.id)!);
    expect(store().trash.get(n.id)).toBe(at);
  });
});

describe("in the Trash", () => {
  it("never counted, quiet, never on a wall", async () => {
    const chanel = note("Chanel VR");
    const board = chanel.board_id!;
    const count = () => store().boardCounts.get(placeKey(board)) ?? 0;
    const before = count();
    expect(before).toBeGreaterThan(0);
    await store().deleteNote(chanel);
    expect(count()).toBe(before - 1);
    expect(store().notesOn(board).some((x) => x.id === chanel.id)).toBe(false);
    expect(store().ringing.some((i) => i.note_id === chanel.id)).toBe(false);
    await store().history.undo();
    expect(count()).toBe(before);
  });

  it("a card in the Trash never wakes the card its Then thread points to (an archived one does)", () => {
    const n = (id: number, o: Partial<Note> = {}): Note => ({ id, title: `N${id}`, space: "work", palette: "soft", color: "Sky", sort: id, archived: false, created_at: 0, wide: false, folded: false, paper: "plain", board_id: 1, ...o });
    const t = (note_id: number, done_at: number | null): Item => ({ id: note_id * 10, note_id, kind: "task", text: "t", due_at: null, done_at, sort: 0, created_at: 0, parent_id: null, alarm: "reminder", rhythm: null, link: null, file: null, repeat: null, ring_state: "", rings: 0 }) as Item;
    const row = (id: string, note_id: number): WallItem => ({ id, board: "1", kind: "note", note_id, path: null, sha256: null, px_w: null, px_h: null, text: null, x: 0, y: 0, w: 260, h: 0, rotation: 0, z: 0, style: {}, created_at: 0, deleted_at: null }) as WallItem;
    const link: WallLink = { id: "a", board: "1", from_item: "r1", to_item: "r2", kind: "then", label: "", remind: false, bend: {}, created_at: 0, deleted_at: null } as WallLink;
    const world = (away: number[]): WakeWorld => ({
      links: [link],
      rows: new Map([row("r1", 1), row("r2", 2)].map((r) => [r.id, r])),
      notes: new Map([n(1, { archived: true }), n(2)].map((x) => [x.id, x])),
      lines: (id) => (id === 1 ? [t(1, 100)] : [t(2, null)]),
      spaceOf: () => "work",
      away: (id) => away.includes(id),
    });
    expect([...wake(world([])).keys()]).toEqual([2]);
    // (The wall store says a note in the Trash is away: wall.svelte.ts `wakeWorld`.)
    expect([...wake(world([1])).keys()]).toEqual([]);
  });

  it("'Gone in 12 days' counts on the Trash's clock", async () => {
    const n = await fresh();
    await store().deleteNote(n);
    expect(store().trash.get(n.id)).toBe(store().trashClock);
    const DAY = 86_400_000;
    const left = (clock: number) => Math.ceil((store().trash.get(n.id)! + 30 * DAY - clock) / DAY);
    expect(left(store().trashClock)).toBe(30);
    expect(left(store().trashClock + 18 * DAY)).toBe(12);
  });
});

describe("Put back", () => {
  it("on its board at its place; Undo puts it back in the Trash at the time it went; Redo out again", async () => {
    const chanel = note("Chanel VR");
    const board = chanel.board_id!;
    await store().deleteNote(chanel);
    const at = store().trash.get(chanel.id)!;
    await store().putBackNote(store().notes.find((x) => x.id === chanel.id)!);
    expect(live(chanel.id)).toBe(true);
    expect(store().notes.find((x) => x.id === chanel.id)!.board_id).toBe(board);
    expect(store().trash.has(chanel.id)).toBe(false);
    expect(said()).toMatch(/back on the board/);
    expect((await file()).things!.find((x) => x.note_id === chanel.id)!.away).toBeNull();
    expect(await store().history.undo()).toBe("Put back");
    expect(store().trash.get(chanel.id)).toBe(at);
    expect(live(chanel.id)).toBe(false);
    await store().history.redo();
    expect(live(chanel.id)).toBe(true);
    expect(store().trash.has(chanel.id)).toBe(false);
  });

  it("its board gone: on its space's main board, said", async () => {
    const n = await fresh();
    const p = await s.api.createPlace("work", "board", null, `Gone board ${made}`);
    await s.api.setNoteBoard(n.id, p.id);
    await store().reload();
    await store().deleteNote(store().notes.find((x) => x.id === n.id)!);
    await s.api.deletePlace(p.id);
    await store().reload();
    await store().putBackNote(store().notes.find((x) => x.id === n.id)!);
    expect(live(n.id)).toBe(true);
    expect(store().notes.find((x) => x.id === n.id)!.board_id ?? null).toBeNull();
  });

  it("its board gone under an older Dobo: on the main board, said as a Put back (audit U L5), EN and FR", async () => {
    for (const lang of ["en", "fr"] as const) {
      i18n.choice = lang;
      const n = await fresh();
      await store().deleteNote(n);
      // (Its board, as an older Dobo left it: a place that isn't there any more.)
      store().notes = store().notes.map((x) => (x.id === n.id ? { ...x, board_id: 987_654 } : x));
      await store().putBackNote(store().notes.find((x) => x.id === n.id)!);
      expect(live(n.id)).toBe(true);
      expect(said()).toBe(lang === "en" ? "Put back on Work: its board is gone" : "Remise sur le tableau Travail\u00a0: son tableau n’existe plus");
    }
  });

  it("deleted from the Archive: back in the Archive with its own time (LOG decision 1); Undo, Redo", async () => {
    const n = await fresh();
    await store().archive(n);
    const archivedAt = store().notes.find((x) => x.id === n.id)!.archived_at;
    await store().deleteNote(store().notes.find((x) => x.id === n.id)!);
    expect(store().fromArchive(n.id)).toBe(true);
    const at = store().trash.get(n.id)!;
    await store().putBackNote(store().notes.find((x) => x.id === n.id)!);
    expect(live(n.id)).toBe(false);
    expect(store().trash.has(n.id)).toBe(false);
    expect(store().archived.find((x) => x.id === n.id)?.archived_at).toBe(archivedAt);
    expect(said()).toBe(`“${n.title}” is back in the archive`);
    expect(await store().history.undo()).toBe("Put back in the archive");
    expect(store().trash.get(n.id)).toBe(at);
    expect(store().fromArchive(n.id)).toBe(true);
    await store().history.redo();
    expect(store().archived.some((x) => x.id === n.id)).toBe(true);
  });

  it("put back on its board, then its Undo: put back again, it goes to its board, not the Archive", async () => {
    const n = await fresh();
    await store().deleteNote(n);
    await store().putBackNote(store().notes.find((x) => x.id === n.id)!);
    await store().history.undo();
    expect(store().fromArchive(n.id)).toBe(false);
    await store().putBackNote(store().notes.find((x) => x.id === n.id)!);
    expect(live(n.id)).toBe(true);
  });

  it("only from the Trash: an archived note is restored, never put back", async () => {
    const n = await fresh();
    await store().archive(n);
    await store().putBackNote(store().notes.find((x) => x.id === n.id)!);
    expect(live(n.id)).toBe(false);
    await store().unarchive(store().notes.find((x) => x.id === n.id)!);
    expect(live(n.id)).toBe(true);
  });
});

describe("the Archive page's tab", () => {
  it("opens on the Trash while only the Trash holds notes (audit U L1); open, asks the page to move", async () => {
    const was = window.dispatchEvent;
    (window as unknown as { dispatchEvent: (e: Event) => boolean }).dispatchEvent = () => true;
    try {
      const archived = [...store().archived];
      const trashed = [...store().trashed];
      // (As if only the Trash held notes.)
      store().notes = store().notes.map((x) => (archived.some((a) => a.id === x.id) ? { ...x, archived: false } : x));
      if (!trashed.length) await store().deleteNote(await fresh());
      store().openArchive("board");
      expect(store().archiveTab).toBe("trash");
      store().openArchive("board", "archive");
      expect(store().archiveTab).toBe("archive");
      // Open already: the page is asked (it slides there itself), each ask told apart.
      store().archiveOpen = "board";
      store().openArchive("board", "trash");
      const ask = store().archiveAsk!;
      expect(ask.tab).toBe("trash");
      store().openArchive("board", "trash");
      expect(store().archiveAsk!.n).toBe(ask.n + 1);
      expect(store().archiveTab).toBe("archive");
    } finally {
      window.dispatchEvent = was;
      store().archiveOpen = null;
      await store().reload();
    }
  });
});

describe("gone for good as the day turns (things.rs tick: trash-gone)", () => {
  it("off every list, with its lines; a live note named there is never touched", async () => {
    const n = await fresh();
    const other = await fresh();
    await store().deleteNote(n);
    (store() as unknown as { trashGone(ids: number[]): void }).trashGone([n.id, other.id]);
    expect(store().notes.some((x) => x.id === n.id)).toBe(false);
    expect(store().items.some((i) => i.note_id === n.id)).toBe(false);
    expect(store().trash.has(n.id)).toBe(false);
    expect(live(other.id)).toBe(true);
  });
});

describe("emptying", () => {
  it("Empty archive moves the archived notes into the Trash and leaves what is there alone; Undo, Redo", async () => {
    const [a, b, c] = [await fresh(), await fresh(), await fresh()];
    await store().archive(a);
    await store().archive(b);
    await store().deleteNote(c);
    const inTrash = store().trashed.length;
    const inArchive = store().archived.length;
    expect(inArchive).toBeGreaterThanOrEqual(2);
    await store().emptyArchive();
    expect(store().archived).toEqual([]);
    expect(store().trashed.length).toBe(inTrash + inArchive);
    expect(said()).toBe(`Moved ${inArchive} archived notes to the Trash`);
    await store().history.undo();
    expect(store().archived.length).toBe(inArchive);
    expect(store().trashed.length).toBe(inTrash);
    await store().history.redo();
    expect(store().archived).toEqual([]);
    await store().history.undo();
  });

  it("Empty the Trash deletes them for good, one step Undo takes back whole", async () => {
    const n = await fresh();
    await store().deleteNote(n);
    const ids = store().trashed.map((x) => x.id);
    await store().emptyTrash();
    expect(store().trashed).toEqual([]);
    expect(store().notes.some((x) => ids.includes(x.id))).toBe(false);
    expect((await file()).notes.some((x) => ids.includes(x.id))).toBe(false);
    expect(said()).toBe(`Deleted ${ids.length} notes for good`);
    await store().history.undo();
    expect(store().trashed.map((x) => x.id).sort()).toEqual([...ids].sort());
    expect(store().items.some((i) => i.note_id === n.id)).toBe(true);
  });

  it("says it in French too", async () => {
    i18n.choice = "fr";
    const n = await fresh();
    await store().deleteNote(n);
    expect(said()).toBe("Dans la corbeille");
    await store().history.undo();
  });
});

describe("the keyboard after a note leaves from its menu (audit U L4)", () => {
  it("goes to the note beside it, never to nothing", async () => {
    const { keysAfter } = await import("./keys");
    const a = await fresh();
    const b = await fresh();
    const order = store().boardNotes.map((n) => n.id);
    const next = order[order.indexOf(a.id) + 1] ?? order[order.indexOf(a.id) - 1];
    const give = keysAfter(a.id);
    await store().deleteNote(store().notes.find((x) => x.id === a.id)!);
    give();
    expect(store().focus).toEqual({ note: next, item: null });
    expect(next === b.id || order.includes(next)).toBe(true);
  });
});
