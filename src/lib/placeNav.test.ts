// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Moving around boards and folders: the tree's rows and keys, Back and Forward, which way the
// board slides, the breadcrumb folding, a reminder's plan, a folder's card words.
import { describe, expect, it } from "vitest";
import { boardWords, folderIcon, foldedCrumbs, holdsWords, pushWidth, ringPlan, scrollForPlace, slideWay, stepForward, stepTo, stepUp, treeHeadDrop, treeKey, treeRows, typingAt, upFrom, upToCalendar, type RingNow } from "./placeNav";
import { i18n } from "./i18n.svelte";
import type { Place, PlaceKind, Space } from "./types";

const P = (id: number, kind: PlaceKind, name: string, parent: number | null = null, sort = 0, space: Space = "work"): Place => ({ id, space, kind, parent_id: parent, name, sort, created_at: 0 });
// Work: Workshops (board), Clients (folder: Beta Studio, Acme (folder: Website, Invoices)), Admin
// (empty folder); Personal: Trips (board).
const places: Place[] = [
  P(2, "folder", "Clients", null, 0),
  P(1, "board", "Workshops", null, 0),
  P(3, "folder", "Admin", null, 1),
  P(5, "folder", "Acme", 2, 0),
  P(4, "board", "Beta Studio", 2, 0),
  P(6, "board", "Website", 5, 0),
  P(7, "board", "Invoices", 5, 1),
  P(8, "board", "Trips", null, 0, "personal"),
];
const all = new Set(places.map((p) => p.id));
const keys = (folded: number[] = [], spaces: Space[] = ["work"]) => treeRows(places, spaces, new Set(folded), all).map((r) => `${"  ".repeat(r.depth)}${r.key}`);

describe("the tree's rows", () => {
  it("the main board first, then the boards, then the folders, at every level", () => {
    expect(keys()).toEqual(["main:work", "1", "2", "  4", "  5", "    6", "    7", "3"]);
  });
  it("a folded folder's contents aren't rows; an empty folder has nothing to unfold", () => {
    const rows = treeRows(places, ["work"], new Set([5]), all);
    expect(rows.map((r) => r.key)).toEqual(["main:work", "1", "2", "4", "5", "3"]);
    expect(rows.find((r) => r.key === "5")).toMatchObject({ expanded: false, hasChildren: true, parent: "2", depth: 1 });
    expect(rows.find((r) => r.key === "3")).toMatchObject({ hasChildren: false });
  });
  it("in All: Work's tree, then Personal's, each from its main board", () => {
    expect(keys([2], ["work", "personal"])).toEqual(["main:work", "1", "2", "3", "main:personal", "8"]);
  });
  it("only the places this version shows", () => {
    const rows = treeRows(places, ["work"], new Set(), new Set([1, 2, 4]));
    expect(rows.map((r) => r.key)).toEqual(["main:work", "1", "2", "4"]);
  });
});

describe("the tree's keys (a WAI-ARIA tree)", () => {
  const rows = treeRows(places, ["work"], new Set(), all);
  const at = (k: string) => rows.findIndex((r) => r.key === k);
  it("Up / Down / Home / End move the keyboard, never past the ends", () => {
    expect(treeKey(rows, 0, "ArrowDown")).toEqual({ focus: 1 });
    expect(treeKey(rows, 0, "ArrowUp")).toEqual({ focus: 0 });
    expect(treeKey(rows, rows.length - 1, "ArrowDown")).toEqual({ focus: rows.length - 1 });
    expect(treeKey(rows, 3, "Home")).toEqual({ focus: 0 });
    expect(treeKey(rows, 3, "End")).toEqual({ focus: rows.length - 1 });
  });
  it("Right unfolds a folded folder, then goes to its first row", () => {
    const shut = treeRows(places, ["work"], new Set([5]), all);
    expect(treeKey(shut, shut.findIndex((r) => r.key === "5"), "ArrowRight")).toEqual({ fold: "5", open: true });
    expect(treeKey(rows, at("5"), "ArrowRight")).toEqual({ focus: at("6") });
    // (A board, an empty folder: nothing to open.)
    expect(treeKey(rows, at("1"), "ArrowRight")).toEqual({ focus: at("1") });
    expect(treeKey(rows, at("3"), "ArrowRight")).toEqual({ focus: at("3") });
  });
  it("Left folds an open folder, else goes up to its folder", () => {
    expect(treeKey(rows, at("5"), "ArrowLeft")).toEqual({ fold: "5", open: false });
    expect(treeKey(rows, at("6"), "ArrowLeft")).toEqual({ focus: at("5") });
    expect(treeKey(rows, at("4"), "ArrowLeft")).toEqual({ focus: at("2") });
    expect(treeKey(rows, at("1"), "ArrowLeft")).toEqual({ focus: at("1") });
  });
  it("Enter and Space open the row; other keys aren't the tree's", () => {
    expect(treeKey(rows, 2, "Enter")).toEqual({ go: 2 });
    expect(treeKey(rows, 2, " ")).toEqual({ go: 2 });
    expect(treeKey(rows, 2, "a")).toBeNull();
    expect(treeKey([], 0, "ArrowDown")).toBeNull();
  });
});

describe("Back and Forward between places", () => {
  it("Back goes up one level; from the top level to the main board; nowhere from there", () => {
    expect(upFrom(places, 6)).toBe(5);
    expect(upFrom(places, 2)).toBeNull();
    expect(upFrom(places, null)).toBeUndefined();
    expect(stepUp(places, { here: 6, ahead: [] })).toEqual({ here: 5, ahead: [6] });
    expect(stepUp(places, { here: 1, ahead: [] })).toEqual({ here: null, ahead: [1] });
    expect(stepUp(places, { here: null, ahead: [] })).toBeNull();
  });
  it("Forward walks back down what Back left, a place that's gone passed over", () => {
    let s = stepUp(places, { here: 6, ahead: [] })!;
    s = stepUp(places, s)!;
    expect(s).toEqual({ here: 2, ahead: [6, 5] });
    s = stepForward(s, () => true)!;
    expect(s).toEqual({ here: 5, ahead: [6] });
    expect(stepForward({ here: 2, ahead: [6, 5] }, (id) => id !== 5)).toEqual({ here: 6, ahead: [] });
    expect(stepForward({ here: 2, ahead: [] }, () => true)).toBeNull();
  });
  it("up the path to a level, Forward can come down again; anywhere else forgets it", () => {
    expect(stepTo(places, { here: 6, ahead: [] }, 2)).toEqual({ here: 2, ahead: [6, 5] });
    expect(stepTo(places, { here: 6, ahead: [] }, null)).toEqual({ here: null, ahead: [6, 5, 2] });
    expect(stepTo(places, { here: 6, ahead: [9] }, 1)).toEqual({ here: 1, ahead: [] });
    expect(stepTo(places, { here: 6, ahead: [9] }, 6)).toEqual({ here: 6, ahead: [9] });
  });
});

describe("which way the board slides", () => {
  const order = treeRows(places, ["work", "personal"], new Set(), all).map((r) => r.key);
  it("deeper from the right, back up from the left", () => {
    expect(slideWay(places, null, 1, order)).toBe(1);
    expect(slideWay(places, 2, 5, order)).toBe(1);
    expect(slideWay(places, 6, 5, order)).toBe(-1);
    expect(slideWay(places, 1, null, order)).toBe(-1);
    expect(slideWay(places, 6, 6, order)).toBe(0);
  });
  it("at the same depth, by the tree's order", () => {
    expect(slideWay(places, 1, 3, order)).toBe(1);
    expect(slideWay(places, 7, 6, order)).toBe(-1);
  });
});

describe("the breadcrumb folding its middle", () => {
  it("nothing folds when it fits, nor with two crumbs", () => {
    expect(foldedCrumbs([50, 60, 70], 300, 16, 14)).toEqual([]);
    // (Its own width, a rounding short of it.)
    expect(foldedCrumbs([27.125, 46.59375, 63.28125], 170.999999, 17, 11.25)).toEqual([]);
    expect(foldedCrumbs([50, 400], 100, 16, 14)).toEqual([]);
  });
  it("the middle folds from the start: the folder you're in stays longest", () => {
    // 40 + 80 + 80 + 80 + 60 and four separators of 16 = 404.
    const w = [40, 80, 80, 80, 60];
    expect(foldedCrumbs(w, 404, 16, 14)).toEqual([]);
    // One folded: 40 + "…" + 80 + 80 + 60, four separators = 338.
    expect(foldedCrumbs(w, 380, 16, 14)).toEqual([1]);
    expect(foldedCrumbs(w, 300, 16, 14)).toEqual([1, 2]);
    // Never the first or the last, however narrow.
    expect(foldedCrumbs(w, 10, 16, 14)).toEqual([1, 2, 3]);
  });
});

describe("a reminder whose note is elsewhere", () => {
  const now = (o: Partial<RingNow> = {}): RingNow => ({ view: "work", here: { all: null, work: null, personal: null }, space: "work", board: null, typing: false, ...o });
  it("nothing changes when its note shows already", () => {
    expect(ringPlan(now())).toEqual({ kind: "stay" });
    expect(ringPlan(now({ here: { all: null, work: 6, personal: null }, board: 6 }))).toEqual({ kind: "stay" });
    // The Inbox (or an archived note) shows on every board, or on none.
    expect(ringPlan(now({ here: { all: null, work: 2, personal: null }, board: undefined }))).toEqual({ kind: "stay" });
    expect(ringPlan(now({ view: "all", board: null, space: "personal" }))).toEqual({ kind: "stay" });
  });
  it("its board opens, Back giving the place that was open", () => {
    expect(ringPlan(now({ here: { all: null, work: 2, personal: null }, board: 6 }))).toEqual({ kind: "show", view: "work", at: 6, back: "work", prev: 2, spaceChanged: false, placeChanged: true });
    expect(ringPlan(now({ here: { all: null, work: 2, personal: null }, board: null }))).toMatchObject({ kind: "show", at: null, prev: 2 });
  });
  it("from the other space: its space shows, and its board, Back giving both as they were", () => {
    expect(ringPlan(now({ view: "personal", here: { all: null, work: 2, personal: 8 }, board: 6 }))).toEqual({ kind: "show", view: "work", at: 6, back: "personal", prev: 2, spaceChanged: true, placeChanged: true });
    expect(ringPlan(now({ view: "personal", board: null }))).toMatchObject({ kind: "show", view: "work", spaceChanged: true, placeChanged: false });
  });
  it("in All, a board of either space opens there", () => {
    expect(ringPlan(now({ view: "all", here: { all: 1, work: null, personal: null }, space: "personal", board: null }))).toMatchObject({ kind: "show", view: "all", at: null, prev: 1, back: "all" });
  });
  it("while words are being typed on the board, it is only offered", () => {
    expect(ringPlan(now({ here: { all: null, work: 2, personal: null }, board: 6, typing: true }))).toMatchObject({ kind: "offer", at: 6 });
    expect(ringPlan(now({ view: "personal", typing: true }))).toMatchObject({ kind: "offer", view: "work", spaceChanged: true });
  });
});

describe("a folder's cards", () => {
  it("say what they hold, plurals right in both languages", () => {
    expect(holdsWords(2, 1)).toBe("2 boards · 1 folder");
    expect(holdsWords(1, 0)).toBe("1 board");
    expect(holdsWords(0, 3)).toBe("3 folders");
    expect(holdsWords(0, 0)).toBe("Empty");
    expect(boardWords(3)).toBe("Board · 3 notes");
    expect(boardWords(1)).toBe("Board · 1 note");
    expect(boardWords(0)).toBe("Board · no notes");
    i18n.choice = "fr";
    try {
      expect(holdsWords(2, 1)).toBe("2 tableaux · 1 dossier");
      expect(holdsWords(1, 2)).toBe("1 tableau · 2 dossiers");
      expect(holdsWords(0, 0)).toBe("Vide");
      expect(boardWords(3)).toBe("Tableau · 3 notes");
      expect(boardWords(0)).toBe("Tableau · aucune note");
    } finally {
      i18n.choice = "system";
    }
  });
  it("a folder's icon by what it holds", () => {
    expect([folderIcon(0, 0), folderIcon(2, 0), folderIcon(0, 1), folderIcon(1, 1)]).toEqual(["folder-empty", "folder-boards", "folder-folders", "folder-both"]);
  });
});

describe("typing a reminder never changes the board under", () => {
  const el = (o: Record<string, unknown>, inBoard: boolean) => ({ closest: (sel: string) => (sel.split(",").some((x) => x.trim() === ".scroll") && inBoard ? {} : null), ...o });
  it("a field in a note or a line, the entry line with words in it", () => {
    expect(typingAt(el({ tagName: "INPUT" }, true))).toBe(true);
    // A name typed in the tree, or the Move to… filter.
    expect(typingAt({ tagName: "INPUT", closest: (sel: string) => (sel.includes("[data-tree]") ? {} : null) })).toBe(true);
    expect(typingAt({ tagName: "INPUT", closest: (sel: string) => (sel.includes(".picker") ? {} : null) })).toBe(true);
    expect(typingAt(el({ tagName: "DIV", isContentEditable: true }, true))).toBe(true);
    expect(typingAt(el({ tagName: "INPUT", id: "capture", value: "halfway through a th" }, false))).toBe(true);
  });
  it("not the empty entry line, a button, a field elsewhere, or nothing", () => {
    expect(typingAt(el({ tagName: "INPUT", id: "capture", value: "  " }, false))).toBe(false);
    expect(typingAt(el({ tagName: "BUTTON" }, true))).toBe(false);
    expect(typingAt(el({ tagName: "INPUT" }, false))).toBe(false);
    expect(typingAt(null)).toBe(false);
  });
});

describe("the tree pushing the board", () => {
  it("the notes are laid out at the width the board goes to", () => {
    expect(pushWidth(1416, -256, 1, 248)).toBe(1160);
    expect(pushWidth(1160, 256, 1, 248)).toBe(1416);
    expect(pushWidth(1160, -256, 1.25, 248)).toBeCloseTo(955.2);
    expect(pushWidth(1416, 0, 1, 248)).toBeNull();
    expect(pushWidth(0, -256, 1, 248)).toBeNull();
    expect(pushWidth(400, -256, 1, 248)).toBe(248);
  });
  it("turned round half-way, from the width the board has then", () => {
    // Closing (going to 1416), then opened again with 100 px of the room left: 156 px to go.
    expect(pushWidth(1316, -(256 - 100), 1, 248)).toBe(1160);
  });
});

describe("the board's scroll when another place opens", () => {
  it("back to the top, so Back and the path show", () => {
    expect(scrollForPlace(1, 6, 380)).toBe(0);
    expect(scrollForPlace(6, null, 40)).toBe(0);
    expect(scrollForPlace(1, 6, 0)).toBeNull();
    expect(scrollForPlace(6, 6, 380)).toBeNull();
  });
});

describe("the Calendar's row above the tree (full audit F8)", () => {
  it("↑ or Home on the first row goes up to it, as ↓ comes down from it", () => {
    expect(upToCalendar(0, "ArrowUp")).toBe(true);
    expect(upToCalendar(0, "Home")).toBe(true);
  });
  it("from any other row they stay in the tree; other keys never leave it", () => {
    expect(upToCalendar(2, "ArrowUp")).toBe(false);
    expect(upToCalendar(3, "Home")).toBe(false);
    expect(upToCalendar(0, "ArrowDown")).toBe(false);
    expect(upToCalendar(-1, "ArrowUp")).toBe(false);
  });
});

describe("the tree's head, level with the board's top row (App audit fix D)", () => {
  it("on a main board, level with the Inbox strip's head; with a path bar, with its Back", () => {
    // (Measured: the strip's head 7 px below the path bar's Back at the usual size.)
    expect(treeHeadDrop(false, false, 1)).toBe(7);
    expect(treeHeadDrop(true, false, 1)).toBe(0);
    expect(treeHeadDrop(true, true, 1.25)).toBe(0);
    // Under pins or tape the board's top is 8 px taller.
    expect(treeHeadDrop(false, true, 1)).toBe(15);
    // At the notes' size.
    expect(treeHeadDrop(false, false, 1.25)).toBe(13);
    expect(treeHeadDrop(false, false, 0.5)).toBe(0);
  });
});
