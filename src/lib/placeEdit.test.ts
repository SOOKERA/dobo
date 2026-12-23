// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Making and tidying boards and folders: where a new one goes and where its name field shows,
// where a dragged row lands (boards before folders, never inside itself), Alt+arrows, the Move
// to… picker, what Delete asks, where a new note lands, what a carried note can be dropped on.
import { afterEach, describe, expect, it } from "vitest";
import { boardChoices, boardTree, treeOpen, deleteAsk, depthIn, draftIndex, dropBoard, dropsThere, firstPick, fold, folderChoices, newPlaceParent, nextPick, noteLanding, nudge, sortBetween, treeDrop } from "./placeEdit";
import { treeRows } from "./placeNav";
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
// Rows: 0 main:work, 1 Workshops, 2 Clients, 3 Beta Studio, 4 Acme, 5 Website, 6 Invoices, 7 Admin.
const rows = treeRows(places, ["work"], new Set(), all);
const both = treeRows(places, ["work", "personal"], new Set(), all);

afterEach(() => {
  i18n.choice = "en";
});

describe("a new board or folder", () => {
  it("goes into the folder open; on a board, into its folder; else the top level", () => {
    expect(newPlaceParent(null)).toBeNull();
    expect(newPlaceParent(places[0])).toBe(2);
    expect(newPlaceParent(places[5])).toBe(5);
    expect(newPlaceParent(places[1])).toBeNull();
  });
  it("its name field shows after the boards of its folder (a board), or after all it holds (a folder)", () => {
    expect(draftIndex(rows, "work", null, "board")).toBe(2);
    expect(draftIndex(rows, "work", null, "folder")).toBe(8);
    expect(draftIndex(rows, "work", 2, "board")).toBe(4);
    expect(draftIndex(rows, "work", 2, "folder")).toBe(7);
    expect(draftIndex(rows, "work", 5, "board")).toBe(7);
    expect(draftIndex(rows, "work", 3, "board")).toBe(8);
    // In All, at the end of Work's tree, before Personal's.
    expect(draftIndex(both, "work", null, "folder")).toBe(8);
    expect(draftIndex(both, "personal", null, "board")).toBe(10);
    // A folded folder isn't shown open: the tree unfolds it first.
    expect(draftIndex(treeRows(places, ["work"], new Set([2]), all), "work", 2, "board")).toBe(-1);
    expect(depthIn(rows, null)).toBe(0);
    expect(depthIn(rows, 5)).toBe(2);
  });
  it("a sort between two neighbours", () => {
    expect(sortBetween(null, null)).toBe(0);
    expect(sortBetween(null, 0)).toBe(-1);
    expect(sortBetween(2, null)).toBe(3);
    expect(sortBetween(1, 2)).toBe(1.5);
  });
});

describe("a row dragged in the tree", () => {
  it("onto a folder's middle goes inside it", () => {
    expect(treeDrop(rows, places, 1, 7, 0.5)).toEqual({ into: 3 });
    expect(treeDrop(rows, places, 3, 4, 0.5)).toEqual({ into: 5 });
  });
  it("never into itself or a folder inside it", () => {
    expect(treeDrop(rows, places, 2, 2, 0.5)).toBeNull();
    expect(treeDrop(rows, places, 2, 4, 0.5)).toBeNull();
    // Nor between the rows inside it.
    expect(treeDrop(rows, places, 2, 5, 0.2)).toBeNull();
  });
  it("onto the folder it is in: between rows instead (where it is: nothing)", () => {
    expect(treeDrop(rows, places, 6, 4, 0.5)).toBeNull();
  });
  it("between rows, among its kind in that folder", () => {
    expect(treeDrop(rows, places, 7, 5, 0.2)).toEqual({ parent: 5, sort: -1, line: 5, depth: 2 });
    expect(treeDrop(rows, places, 4, 7, 0.9)).toEqual({ parent: null, sort: 1, line: 2, depth: 0 });
  });
  it("a board among folders lands at the nearest board slot; a folder among boards, at the first folder slot", () => {
    // Workshops just above Acme (a folder in Clients): after Clients' boards.
    expect(treeDrop(rows, places, 1, 4, 0.1)).toEqual({ parent: 2, sort: 1, line: 4, depth: 1 });
    // Admin just under the main board, above Workshops: before Clients.
    expect(treeDrop(rows, places, 3, 1, 0.2)).toEqual({ parent: null, sort: -1, line: 2, depth: 0 });
  });
  it("where it is already, or beside itself: nowhere", () => {
    expect(treeDrop(rows, places, 6, 6, 0.2)).toBeNull();
    expect(treeDrop(rows, places, 1, 7, 0.9)).toBeNull();
    expect(treeDrop(rows, places, 1, 1, 0.2)).toBeNull();
    expect(treeDrop(rows, places, 1, 1, 0.8)).toBeNull();
  });
  it("never into a folder that has one of its name: nothing lights, nothing lands", () => {
    // (A board goes anywhere: boards' names may repeat.)
    const twin = [...places, P(9, "board", "website", null, 1)];
    const t = treeRows(twin, ["work"], new Set(), new Set(twin.map((p) => p.id)));
    expect(treeDrop(t, twin, 9, t.findIndex((x) => x.key === "5"), 0.5)).toEqual({ into: 5 });
    const clash = [...places, P(8, "folder", "Website", 5, 0), P(9, "folder", "website", null, 1)];
    const r = treeRows(clash, ["work"], new Set(), new Set(clash.map((p) => p.id)));
    const acme = r.findIndex((x) => x.key === "5");
    const inside = r.findIndex((x) => x.key === "6");
    expect(treeDrop(r, clash, 9, acme, 0.5)).toBeNull();
    expect(treeDrop(r, clash, 9, inside, 0.9)).toBeNull();
    // (Elsewhere it goes: Clients has no "website".)
    expect(treeDrop(r, clash, 9, r.findIndex((x) => x.key === "2"), 0.5)).toEqual({ into: 2 });
    // Moved within its own folder, its own name is no clash.
    expect(treeDrop(r, clash, 9, r.findIndex((x) => x.key === "2"), 0.2)).toMatchObject({ parent: null });
  });
  it("never above its main board, nor into another space", () => {
    expect(treeDrop(rows, places, 1, 0, 0.1)).toBeNull();
    expect(treeDrop(both, places, 8, 3, 0.2)).toBeNull();
    expect(treeDrop(both, places, 1, 9, 0.2)).toBeNull();
  });
  it("Alt+↑ / Alt+↓: one up or down among its kind, none past the ends", () => {
    expect(nudge(places, 7, -1)).toEqual({ parent: 5, sort: -1 });
    expect(nudge(places, 6, 1)).toEqual({ parent: 5, sort: 2 });
    expect(nudge(places, 6, -1)).toBeNull();
    expect(nudge(places, 3, 1)).toBeNull();
    expect(nudge(places, 3, -1)).toEqual({ parent: null, sort: -1 });
  });
});

describe("the Move to… picker", () => {
  it("a note's: the main board, then the boards with their folders as headings (an empty folder left out)", () => {
    const r = boardChoices(places, ["work"], all, { space: "work", board: 6 });
    expect(r.map((x) => `${x.pick ? "" : "# "}${"  ".repeat(x.depth)}${x.name}`)).toEqual(["Work", "Workshops", "# Clients", "  Beta Studio", "#   Acme", "    Website", "    Invoices"]);
    expect(r.filter((x) => x.current).map((x) => x.name)).toEqual(["Website"]);
    expect(firstPick(r)).toBe(0);
  });
  it("filtered: the boards whose path has the words, flat, with their path", () => {
    const r = boardChoices(places, ["work"], all, { space: "work", board: null }, "acme");
    expect(r.map((x) => [x.name, x.path, x.depth])).toEqual([
      ["Website", "Work › Clients › Acme", 0],
      ["Invoices", "Work › Clients › Acme", 0],
    ]);
    expect(boardChoices(places, ["work"], all, { space: "work", board: null }, "zzz")).toEqual([]);
  });
  it("in All, both spaces' trees", () => {
    const r = boardChoices(places, ["work", "personal"], all, { space: "work", board: null }, "");
    expect(r.filter((x) => x.space === "personal").map((x) => x.name)).toEqual(["Personal", "Trips"]);
    expect(r[0].current).toBe(true);
  });
  it("as a tree: both spaces always, a folder's boards under it once open, the way to the note's board open at first", () => {
    const open = treeOpen(places, { board: 6 });
    expect([...open].sort()).toEqual(["2", "5", "main:personal", "main:work"]);
    const show = (r: ReturnType<typeof boardTree>) => r.map((x) => `${"  ".repeat(x.depth)}${x.fold === "open" ? "v " : x.fold === "shut" ? "> " : ""}${x.name}${x.current ? " *" : ""}`);
    expect(show(boardTree(places, all, { space: "work", board: 6 }, open))).toEqual(["v Work", "  Workshops", "  v Clients", "    Beta Studio", "    v Acme", "      Website *", "      Invoices", "v Personal", "  Trips"]);
    // (Clients shut: nothing under it; Personal shut: its boards too. Admin, empty, never shows.)
    const shut = new Set(["main:work"]);
    expect(show(boardTree(places, all, { space: "work", board: null }, shut))).toEqual(["v Work *", "  Workshops", "  > Clients", "> Personal"]);
    // (Filtered: flat, with paths, in both spaces.)
    expect(boardTree(places, all, { space: "work", board: null }, shut, "trip").map((x) => [x.name, x.path])).toEqual([["Trips", "Personal"]]);
    // (A folder is a stop for the keys; never the first row picked.)
    const r = boardTree(places, all, { space: "work", board: null }, shut);
    expect(nextPick(r, 1, 1)).toBe(2);
    expect(nextPick(r, 2, 1)).toBe(3);
    expect(firstPick(r)).toBe(1);
  });
  it("as a tree, once a first page exists: each space's Inbox first under it; a waiting note is there, a card at home on no board", () => {
    const show = (r: ReturnType<typeof boardTree>) => r.map((x) => `${"  ".repeat(x.depth)}${x.fold === "open" ? "v " : x.fold === "shut" ? "> " : ""}${x.name}${x.current ? " *" : ""}`);
    const waits = { space: "work", board: null, where: "inbox" } as const;
    expect(show(boardTree(places, all, waits, new Set(["main:work"]), "", { inbox: true }))).toEqual(["v Work", "  Inbox *", "  Workshops", "  > Clients", "> Personal"]);
    // (A space with no board opens on its Inbox all the same.)
    expect(show(boardTree([], new Set(), { space: "work", board: null }, treeOpen([], { board: null }), "", { inbox: true }))).toEqual(["v Work *", "  Inbox", "v Personal", "  Inbox"]);
    // (A board's own note at home, its card on no board: its board isn't where it is, nor its way opened.)
    const home = { space: "work", board: 6, where: "home" } as const;
    expect([...treeOpen(places, home)].sort()).toEqual(["main:personal", "main:work"]);
    expect(boardTree(places, all, home, new Set(["main:work", "2", "5"]), "", { inbox: true }).some((r) => r.current)).toBe(false);
    // (Typed: each space's Inbox by its name, with its space.)
    expect(boardTree(places, all, waits, new Set(), "inb", { inbox: true }).map((x) => [x.name, x.path, x.current])).toEqual([["Inbox", "Work", true], ["Inbox", "Personal", false]]);
    expect(boardTree(places, all, waits, new Set(["main:work"])).some((r) => r.kind === "inbox")).toBe(false);
  });
  it("a board's or folder's: the top level and the folders it can go into (never itself or inside itself)", () => {
    expect(folderChoices(places, all, 2).map((x) => [x.name, x.current])).toEqual([
      ["Top level", true],
      ["Admin", false],
    ]);
    const r = folderChoices(places, all, 6);
    expect(r.map((x) => `${"  ".repeat(x.depth)}${x.name}`)).toEqual(["Top level", "  Clients", "    Acme", "  Admin"]);
    expect(r.find((x) => x.current)?.name).toBe("Acme");
    expect(firstPick(r)).toBe(0);
    expect(folderChoices(places, all, 6, "acm").map((x) => [x.name, x.path])).toEqual([["Acme", "Work › Clients"]]);
    // A folder that has one of its name is shown, not picked, with why.
    const clash = [...places, P(8, "folder", "website", 5, 0), P(9, "folder", "Website", 3, 0)];
    const c = folderChoices(clash, new Set(clash.map((p) => p.id)), 9);
    expect(c.find((x) => x.name === "Acme")).toMatchObject({ pick: false, why: "“Website” is in it already" });
    expect(c.find((x) => x.name === "Admin")).toMatchObject({ pick: true, current: true });
    expect(c.find((x) => x.name === "Clients")?.why).toBeUndefined();
  });
  it("↑ / ↓ go over the headings and stop at the ends", () => {
    const r = boardChoices(places, ["work"], all, { space: "work", board: null });
    expect(nextPick(r, 1, 1)).toBe(3);
    expect(nextPick(r, 3, -1)).toBe(1);
    expect(nextPick(r, 0, -1)).toBe(0);
    expect(nextPick(r, 6, 1)).toBe(6);
    expect(nextPick([], 0, 1)).toBe(-1);
  });
  it("matches words whatever their accents and case", () => {
    expect(fold("  Équipe ")).toBe("equipe");
  });
});

describe("Delete asks first, in plain words", () => {
  it("a board with notes: where they go", () => {
    expect(deleteAsk(places, places[5], 3)).toBe("Delete the board “Website”? Its 3 notes go to Work.");
    expect(deleteAsk(places, places[5], 1)).toBe("Delete the board “Website”? Its note goes to Work.");
  });
  it("a folder: what moves up, and where", () => {
    expect(deleteAsk(places, places[3], 0)).toBe("Delete the folder “Acme”? Its 2 boards move up to Clients.");
    expect(deleteAsk(places, places[0], 0)).toBe("Delete the folder “Clients”? Its 1 board and 1 folder move up to the top level.");
    expect(deleteAsk([...places, P(9, "folder", "Old", 5)].filter((p) => p.id !== 6 && p.id !== 7), places[3], 0)).toBe("Delete the folder “Acme”? Its folder moves up to Clients.");
  });
  it("in French", () => {
    i18n.choice = "fr";
    // (Its typography's narrow spaces as plain ones, to read.)
    const ask = (p: Place, n: number) => deleteAsk(places, p, n)?.replace(/[  ]/g, " ");
    expect(ask(places[5], 3)).toBe("Supprimer le tableau « Website » ? Ses 3 notes passent sur le tableau Travail.");
    expect(ask(places[5], 1)).toBe("Supprimer le tableau « Website » ? Sa note passe sur le tableau Travail.");
    expect(ask(places[0], 0)).toBe("Supprimer le dossier « Clients » ? Son contenu (1 tableau et 1 dossier) remonte au premier niveau.");
    expect(ask(places[3], 0)).toBe("Supprimer le dossier « Acme » ? Son contenu (2 tableaux) remonte dans le dossier Clients.");
  });
  it("an empty one goes without asking", () => {
    expect(deleteAsk(places, places[6], 0)).toBeNull();
    expect(deleteAsk(places, places[2], 0)).toBeNull();
  });
});

describe("a new note lands on the open board", () => {
  it("a board: there, in its space (All too); a folder: the space's main board, said", () => {
    expect(noteLanding(null, "work")).toEqual({ space: "work", board: null, elsewhere: false });
    expect(noteLanding(places[5], "personal")).toEqual({ space: "work", board: 6, elsewhere: false });
    expect(noteLanding(places[0], "personal")).toEqual({ space: "work", board: null, elsewhere: true });
  });
});

describe("a note carried onto a board", () => {
  const spaces = new Map<number, Space>([
    [6, "work"],
    [8, "personal"],
  ]);
  it("reads where it would go", () => {
    expect(dropBoard("board:6", "work", spaces)).toEqual({ space: "work", board: 6 });
    expect(dropBoard("board:8", "work", spaces)).toEqual({ space: "personal", board: 8 });
    expect(dropBoard("main:personal", "work", spaces)).toEqual({ space: "personal", board: null });
    expect(dropBoard("main:*", "personal", spaces)).toEqual({ space: "personal", board: null });
    expect(dropBoard("board:99", "work", spaces)).toBeNull();
    expect(dropBoard(null, "work", spaces)).toBeNull();
  });
  it("never where it is already", () => {
    expect(dropsThere({ space: "work", board: 6 }, { space: "work", board: 6 })).toBe(false);
    expect(dropsThere({ space: "work", board: null }, { space: "work", board: 6 })).toBe(true);
    expect(dropsThere({ space: "personal", board: null }, { space: "work", board: null })).toBe(true);
    expect(dropsThere(null, { space: "work", board: null })).toBe(false);
    // (Waiting in the Inbox, or a board's own note: on no board, so it can go to any, its space's main
    // board and the board it is among them.)
    expect(dropsThere({ space: "work", board: null }, { space: "work", board: null, where: "inbox" })).toBe(true);
    expect(dropsThere({ space: "work", board: 6 }, { space: "work", board: 6, where: "home" })).toBe(true);
    expect(dropsThere({ space: "work", board: 6 }, { space: "work", board: 6, where: "board" })).toBe(false);
    expect(dropsThere({ space: "work", board: null }, { space: "work", board: null, where: "main" })).toBe(false);
    // (In a folder, a new note waits in the Inbox once a first page exists.)
    expect(noteLanding(places[0], "personal", true)).toEqual({ space: "work", board: null, elsewhere: true, inbox: true });
    expect(noteLanding(places[5], "personal", true)).toEqual({ space: "work", board: 6, elsewhere: false });
    // (Where a note can be sent: the Inbox first in its space, when asked for; "here" where it is.)
    const rows = boardChoices(places, ["work"], all, { space: "work", board: null, where: "inbox" }, "", { inbox: true });
    expect(rows.slice(0, 2).map((r) => [r.kind, r.current])).toEqual([["inbox", true], ["main", false]]);
    expect(boardChoices(places, ["work"], all, { space: "work", board: 6, where: "home" }, "", { inbox: true }).some((r) => r.current)).toBe(false);
    expect(boardChoices(places, ["work"], all, { space: "work", board: null }, "").some((r) => r.kind === "inbox")).toBe(false);
  });
});
