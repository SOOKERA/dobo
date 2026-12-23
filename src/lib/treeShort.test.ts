// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tree kept short once a first page exists: one way down in each space, the last two things
// opened round a folder opened inside another, nothing folding during a drag; before that, the tree
// as it always was.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import { treeDrop } from "./placeEdit";
import { placeKey, treeKey, treeRows } from "./placeNav";
import { firstWay, hiddenIn, wayNow, wayTo } from "./treeShort";
import type { Place, PlaceKind, Space } from "./types";

const place = (id: number, kind: PlaceKind, parent: number | null, sort: number, space: Space = "work"): Place => ({ id, kind, parent_id: parent, sort, space, name: `${kind} ${id}`, created_at: 0 });
// Studio (2): Website 10, Newsletter 11, Prices 12, Hours 13, January fair 20 (Stand 21, Hotels 22), Old 30 (31)
const places: Place[] = [
  place(1, "board", null, 0),
  place(3, "folder", null, 0),
  place(4, "board", 3, 0),
  place(2, "folder", null, 1),
  place(10, "board", 2, 0),
  place(11, "board", 2, 1),
  place(12, "board", 2, 2),
  place(13, "board", 2, 3),
  place(20, "folder", 2, 0),
  place(21, "board", 20, 0),
  place(22, "board", 20, 1),
  place(30, "folder", 2, 1),
  place(31, "board", 30, 0),
];
const shown = new Set(places.map((p) => p.id));
const foldedBut = (...open: number[]) => new Set(places.filter((p) => p.kind === "folder" && !open.includes(p.id)).map((p) => p.id));
const hidden = (way: number[], at: Record<number, number> = {}, whole: number[] = []) => hiddenIn(places, "work", way, shown, (p) => at[p.id] ?? 0, new Set(whole));
const drawn = (way: number[], at: Record<number, number> = {}) => treeRows(places, ["work"], foldedBut(...way), shown, hidden(way, at)).map((r) => (r.more ? `${r.more.n} more in ${r.more.folder.id}` : r.key));

describe("the way down", () => {
  it("to a folder, through those above it; cut where it no longer holds", () => {
    expect(wayTo(places, 20)).toEqual([2, 20]);
    expect(wayTo(places, 21)).toEqual([2, 20]);
    expect(wayNow(places, "work", [2, 20], shown)).toEqual([2, 20]);
    expect(wayNow(places, "work", [3, 20], shown)).toEqual([3]);
    expect(wayNow(places, "work", [99, 20], shown)).toEqual([]);
    expect(wayNow(places, "personal", [2], shown)).toEqual([]);
    expect(wayNow(places, "work", "no", shown)).toEqual([]);
  });
  it("as the first page comes: down to what is open, else the first folder open at the top", () => {
    expect(firstWay(places, "work", new Set(), 21, shown)).toEqual([2, 20]);
    expect(firstWay(places, "work", new Set(), null, shown)).toEqual([3]);
    expect(firstWay(places, "work", new Set([3]), 1, shown)).toEqual([2]);
    expect(firstWay(places, "work", new Set([2, 3]), null, shown)).toEqual([]);
    expect(firstWay(places, "work", new Set([20]), 21, shown)).toEqual([2]);
  });
});

describe("kept short", () => {
  it("a folder alone shows all it holds; one opened in it leaves the last two, in their own order", () => {
    expect(drawn([2])).toEqual(["main:work", "1", "3", "2", "10", "11", "12", "13", "20", "30"]);
    expect(drawn([2, 20], { 12: 5, 10: 9 })).toEqual(["main:work", "1", "3", "2", "10", "12", "3 more in 2", "20", "21", "22"]);
  });
  it("nothing opened there yet: its first two; a folder opened there counts as a board does", () => {
    expect(drawn([2, 20])).toEqual(["main:work", "1", "3", "2", "10", "11", "3 more in 2", "20", "21", "22"]);
    expect(drawn([2, 20], { 30: 9, 13: 5 })).toEqual(["main:work", "1", "3", "2", "13", "3 more in 2", "20", "21", "22", "30"]);
    // (Those hidden all come after the folder open: their line is where they were.)
    expect(drawn([2, 30], { 10: 4, 11: 3, 12: 2, 13: 1 }).slice(3)).toEqual(["2", "10", "11", "3 more in 2", "30", "31"]);
  });
  it("one alone isn't hidden, nor anything round an empty folder, nor in one asked to show all", () => {
    const few = places.filter((p) => ![12, 13, 30, 31].includes(p.id)).concat(place(14, "board", 2, 9));
    expect(hiddenIn(few, "work", [2, 20], shown, () => 0, new Set()).size).toBe(0);
    const empty = places.filter((p) => ![21, 22].includes(p.id));
    expect(hiddenIn(empty, "work", [2, 20], shown, () => 0, new Set()).size).toBe(0);
    expect(hidden([2, 20], {}, [2]).size).toBe(0);
  });
  it("the keys go over its line as any row, and a row dropped just before it lands there", () => {
    const rows = treeRows(places, ["work"], foldedBut(2, 20), shown, hidden([2, 20]));
    const at = rows.findIndex((r) => r.more);
    expect(treeKey(rows, at, "ArrowDown")).toEqual({ focus: at + 1 });
    expect(treeKey(rows, at, "ArrowLeft")).toEqual({ focus: rows.findIndex((r) => r.key === "2") });
    expect(treeKey(rows, at, "Enter")).toEqual({ go: at });
    expect(treeDrop(rows, places, 1, at, 0.5)).toBeNull();
    expect(treeDrop(rows, places, 1, at - 1, 0.9)).toMatchObject({ parent: 2, line: at, depth: 1 });
  });
});

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let tree: (typeof import("./tree.svelte"))["tree"];
async function world(flags: string) {
  vi.resetModules();
  s = await (await import("./testStore")).testStore(flags);
  tree = (await import("./tree.svelte")).tree;
  await s.store.setView("work");
}
const id = (name: string, kind: PlaceKind = "folder") => s.store.places.find((p) => p.name === name && p.kind === kind)!.id;
const open = () => s.store.places.filter((p) => p.kind === "folder" && p.space === "work" && !tree.folded.has(p.id)).map((p) => p.name).sort();

describe("the tree's own (tree.svelte.ts)", () => {
  it("before the first page: each folder by itself, kept as ever; nothing hidden, no way kept", async () => {
    await world("?boards=sample");
    expect(s.store.begun).toBe(false);
    const all = open();
    expect(all.length).toBeGreaterThan(1);
    const one = id(all[0]);
    tree.setFolded([one], true);
    expect(open()).toEqual(all.slice(1));
    expect(s.store.settings.tree_folded).toEqual([one]);
    expect(s.store.settings.tree_way).toBeUndefined();
    expect(tree.hidden.size).toBe(0);
  });

  describe("after", () => {
    beforeEach(() => world("?vault=sample"));
    it("opening a folder folds the other one of its space; the other space's stays", async () => {
      tree.setFolded([id("Kitchen")], false);
      tree.setFolded([id("Studio")], false);
      expect(open()).toEqual(["Studio"]);
      tree.setFolded([id("Clients")], false);
      expect(open()).toEqual(["Clients"]);
      expect(tree.way("personal")).toEqual([id("Kitchen")]);
      tree.setFolded([id("Clients")], true);
      expect(open()).toEqual([]);
      // (An older Dobo finds its own folded folders as they were.)
      expect(s.store.settings.tree_folded).toBeUndefined();
    });
    it("a folder inside: what is open and opened last stay round it, and all of them once asked", async () => {
      const fair = (await s.store.createPlace("work", "folder", id("Studio"), "January fair"))!;
      await s.store.createPlace("work", "board", fair.id, "Stand");
      await s.store.opened({ place: id("Prices 2027", "board") });
      s.store.goPlace(id("Opening hours", "board"));
      tree.setFolded([fair.id], false);
      expect(open()).toEqual(["January fair", "Studio"]);
      const gone = () => [...(tree.hidden.get(id("Studio")) ?? [])].map((x) => s.store.places.find((p) => p.id === x)!.name);
      expect(gone()).toEqual(["Website", "Photos", "Newsletter"]);
      tree.reveal(id("Photos", "board"));
      expect(gone()).toEqual([]);
      // (Another way, then back: short again.)
      tree.setFolded([id("Clients")], false);
      tree.setFolded([fair.id], false);
      expect(gone()).toEqual(["Website", "Photos", "Newsletter"]);
    });
    it("nothing folds during a drag: what it opened goes after it, but where it landed", async () => {
      tree.setFolded([id("Studio")], false);
      s.store.carrying = true;
      tree.setFolded([id("Clients")], false);
      tree.setFolded([id("Suppliers")], false);
      expect(open()).toEqual(["Clients", "Studio", "Suppliers"]);
      s.store.carrying = false;
      expect(open()).toEqual(["Clients", "Studio", "Suppliers"]);
      expect(tree.held).toBe(true);
      tree.settle(id("Suppliers"));
      expect(open()).toEqual(["Suppliers"]);
      s.store.carrying = true;
      tree.setFolded([id("Clients")], false);
      s.store.carrying = false;
      tree.settle(null);
      expect(open()).toEqual(["Suppliers"]);
      expect(tree.held).toBe(false);
    });
    it("a folder moved out of the way open, or deleted: the way holds as far as it can", async () => {
      const fair = (await s.store.createPlace("work", "folder", id("Studio"), "January fair"))!;
      await s.store.createPlace("work", "board", fair.id, "Stand");
      tree.setFolded([fair.id], false);
      await s.store.movePlace(s.store.places.find((p) => p.id === fair.id)!, null);
      expect(open()).toEqual(["Studio"]);
    });
    it("a note let go on a folder is a board there, its card where it was; not one that is a board, nor another space's", async () => {
      const { folderFor, folderKey, intoFolder } = await import("./noteDrop");
      const note = (title: string) => s.store.notes.find((n) => n.title === title && !n.archived)!;
      const n = note("Launch");
      const key = folderKey(id("Suppliers"));
      expect(folderFor(key, n)).toBe(id("Suppliers"));
      expect(folderFor(folderKey(id("Kitchen")), n)).toBeNull();
      expect(folderFor(key, s.store.noteOfBoard(id("Photos", "board")))).toBeNull();
      expect(folderFor(`board:${id("Website", "board")}`, n)).toBeNull();
      const board = n.board_id;
      expect(await intoFolder(n, id("Suppliers"))).toBe(true);
      const made = s.store.boardOfNote(n)!;
      expect([made.name, made.parent_id, s.store.noteById(n.id)!.board_id]).toEqual(["Launch", id("Suppliers"), board]);
      expect(open()).toEqual(["Suppliers"]);
      expect((await import("./placeUi.svelte")).placeUi.flash?.key).toBe(placeKey(made.id));
      await s.store.undo();
      expect(s.store.boardOfNote(n)).toBeFalsy();
    });
  });
});
