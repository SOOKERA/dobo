// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K2b: the filter menu's rules (calendarFilterEdit.ts): what it lists, each change it
// writes (only what it changes, a newer Dobo's fields kept), its Undo entry by entry, and the
// empty states.
import { describe, expect, it } from "vitest";
import {
  boardsShown,
  checkRows,
  deleteChange,
  emptyCase,
  filterNameProblem,
  filtersAgain,
  holdsOtherSpace,
  noBoardsHere,
  pickChange,
  renameChange,
  saveChange,
  tickChange,
  ticksShown,
  viewBoards,
  viewsAgain,
  type FilterChange,
} from "./calendarFilterEdit";
import { boardsOf, calendarFilters, selectionFor, type Ticked } from "./calendarSettings";
import type { Place, Space } from "./types";

const place = (id: number, kind: Place["kind"], name: string, parent: number | null = null, space: Space = "work"): Place => ({ id, space, kind, parent_id: parent, name, sort: id, created_at: 0 });
/** Work: Workshops (1); Clients (2) › Beta (3), Acme (4) › Website (5), Invoices (6); Admin (7),
 * empty. Personal: Home (20). */
const PLACES: Place[] = [place(1, "board", "Workshops"), place(2, "folder", "Clients"), place(3, "board", "Beta", 2), place(4, "folder", "Acme", 2), place(5, "board", "Website", 4), place(6, "board", "Invoices", 4), place(7, "folder", "Admin"), place(20, "board", "Home", null, "personal")];
const COUNTS = new Map([
  ["main:work", 4],
  ["1", 2],
  ["3", 1],
  ["5", 6],
  ["main:personal", 3],
]);
const ACME = { id: "f1", name: "Acme launch", boards: ["1"], folders: ["4"] };

/** The settings after a change. */
const after = (s: Record<string, unknown>, c: FilterChange | null) => (c ? { ...s, ...(c.filters ? { calendar_filters: c.filters } : {}), ...(c.last ? { calendar_filter_last: c.last } : {}) } : s);

describe("what the filter menu lists", () => {
  it("every board ticked when every board shows; a filter's own ticks otherwise", () => {
    expect(ticksShown({}, "work", PLACES)).toEqual({ boards: ["main:work", "1"], folders: ["2", "7"] });
    const s = { calendar_filters: [ACME], calendar_filter_last: { work: "f1" } };
    expect(ticksShown(s, "work", PLACES)).toEqual({ boards: ["1"], folders: ["4"] });
    // (In All, both spaces.)
    expect(ticksShown({}, "all", PLACES).boards).toEqual(["main:work", "1", "main:personal", "20"]);
  });

  it("the boards as the tree has them, with their counts; boards with nothing left out and said", () => {
    const { rows, hidden } = checkRows(PLACES, "work", ticksShown({}, "work", PLACES), COUNTS);
    expect(rows.map((r) => `${"  ".repeat(r.depth)}${r.name}:${r.count}:${r.state}`)).toEqual(["Work:4:on", "Workshops:2:on", "Clients:0:on", "  Beta:1:on", "  Acme:0:on", "    Website:6:on"]);
    // (Invoices has no line with a time; Admin holds no board with one.)
    expect(hidden).toBe(1);
  });

  it("a folder ticked in part shows so; a board with nothing is left out, ticked or not", () => {
    const t: Ticked = { boards: ["main:work", "3", "6"], folders: [] };
    const { rows, hidden } = checkRows(PLACES, "work", t, COUNTS);
    const state = Object.fromEntries(rows.map((r) => [r.name, r.state]));
    expect(state).toMatchObject({ Work: "on", Workshops: "off", Clients: "some", Beta: "on", Acme: "off", Website: "off" });
    // (Invoices, ticked by itself, has nothing with a time: left out, and said.)
    expect(rows.some((r) => r.name === "Invoices")).toBe(false);
    expect(hidden).toBe(1);
  });

  it("unticking a box changes no row but its own (Calendar fix F6, words M1)", () => {
    // Every board shows: Invoices (nothing timed) is left out. Untick Website: the ticks become
    // every board's, one by one, and Invoices must not come into the list.
    const before = checkRows(PLACES, "work", ticksShown({}, "work", PLACES), COUNTS);
    const s = after({}, tickChange({}, "work", "5", false, PLACES));
    const now = checkRows(PLACES, "work", ticksShown(s, "work", PLACES), COUNTS);
    expect(now.rows.map((r) => r.key)).toEqual(before.rows.map((r) => r.key));
    expect(now.hidden).toBe(before.hidden);
    expect(now.rows.find((r) => r.name === "Website")?.state).toBe("off");
    // Ticked back: the same rows still.
    const back = after(s, tickChange(s, "work", "5", true, PLACES));
    expect(checkRows(PLACES, "work", ticksShown(back, "work", PLACES), COUNTS).rows.map((r) => r.key)).toEqual(before.rows.map((r) => r.key));
  });

  it("each space's main board heads its boards in All", () => {
    const { rows } = checkRows(PLACES, "all", ticksShown({}, "all", PLACES), COUNTS);
    expect(rows.filter((r) => r.kind === "main").map((r) => r.name)).toEqual(["Work", "Personal"]);
    // (Home has no line with a time.)
    expect(rows.some((r) => r.name === "Home")).toBe(false);
  });

  it("how many of this view's boards a filter shows; a filter holding the other space's boards says so", () => {
    expect([...viewBoards(PLACES, "work")]).toEqual(["main:work", "1", "3", "5", "6"]);
    expect(boardsShown("f1", [ACME], PLACES, "work")).toBe(3);
    expect(boardsShown(null, [ACME], PLACES, "work")).toBe(5);
    const both = { ...ACME, boards: ["1", "20"] };
    expect(boardsShown("f1", [both], PLACES, "work")).toBe(3);
    expect(holdsOtherSpace(both, PLACES, "work")).toBe(true);
    expect(holdsOtherSpace(both, PLACES, "all")).toBe(false);
    expect(holdsOtherSpace(ACME, PLACES, "work")).toBe(false);
    expect(holdsOtherSpace({ boards: ["main:personal"], folders: [] }, PLACES, "work")).toBe(true);
  });
});

describe("the changes it makes", () => {
  it("picking: remembered for the view showing, the others' as they were; the same pick writes nothing", () => {
    const s = { calendar_filters: [ACME], calendar_filter_last: { personal: null, later: 1 } };
    expect(pickChange(s, "work", "f1")).toEqual({ last: { personal: null, later: 1, work: "f1" } });
    expect(pickChange(after(s, pickChange(s, "work", "f1")), "work", "f1")).toBeNull();
    expect(pickChange(s, "work", null)).toBeNull();
  });

  it("a box unticked with every board showing starts boards picked; ticked back, every board again", () => {
    const one = tickChange({}, "work", "5", false, PLACES)!;
    const s1 = after({}, one);
    expect(selectionFor(s1, "work")).toEqual({ boards: ["main:work", "1", "3", "6"], folders: ["7"] });
    // Ticked back: every board of the view shows again, so every board it is (null).
    expect(selectionFor(after(s1, tickChange(s1, "work", "5", true, PLACES)), "work")).toBeNull();
    // (Not all of them: still boards picked.)
    const s2 = after(s1, tickChange(s1, "work", "1", false, PLACES));
    expect(boardsOf(selectionFor(s2, "work"), [], PLACES)).toEqual(new Set(["main:work", "3", "6"]));
    // Unticked then ticked back at the top: every board again (null).
    const s3 = after({}, tickChange({}, "work", "1", false, PLACES));
    expect(selectionFor(after(s3, tickChange(s3, "work", "1", true, PLACES)), "work")).toBeNull();
  });

  it("a box ticked with a saved filter showing changes that filter at once (its other fields kept)", () => {
    const s = { calendar_filters: [{ ...ACME, colour: "rose" }], calendar_filter_last: { work: "f1" } };
    const c = tickChange(s, "work", "main:work", true, PLACES)!;
    expect(c.last).toBeUndefined();
    expect(c.filters).toEqual([{ ...ACME, colour: "rose", boards: ["1", "main:work"] }]);
    // Unticking Website inside Acme, ticked whole: Acme goes, Invoices stays.
    const d = tickChange(s, "work", "5", false, PLACES)!;
    expect(calendarFilters(after(s, d))[0]).toMatchObject({ boards: ["1", "6"], folders: [] });
  });

  it("nothing written when a box changes nothing", () => {
    const s = { calendar_filters: [ACME], calendar_filter_last: { work: "f1" } };
    expect(tickChange(s, "work", "5", true, PLACES)).toBeNull();
  });

  it("saving names what shows (every board: each ticked); the view then shows it", () => {
    const c = saveChange({ calendar_filters: [ACME] }, "work", "  Clients  ", "f2", PLACES);
    expect(c.filters![1]).toEqual({ id: "f2", name: "Clients", boards: ["main:work", "1"], folders: ["2", "7"] });
    expect(c.last).toEqual({ work: "f2" });
  });

  it("renaming and deleting touch that filter only, as found (a damaged entry before it kept)", () => {
    const s = { calendar_filters: ["junk", ACME, { id: "f2", name: "Moving", boards: [], folders: [] }], calendar_filter_last: { work: "f1" } };
    expect(renameChange(s, "f1", " Acme ")!.filters).toEqual(["junk", { ...ACME, name: "Acme" }, s.calendar_filters[2]]);
    expect(renameChange(s, "f1", "Acme launch")).toBeNull();
    expect(renameChange(s, "zz", "x")).toBeNull();
    const del = deleteChange(s, "f1")!;
    expect(del.filters).toEqual(["junk", s.calendar_filters[2]]);
    expect(del.last).toBeUndefined();
    // (A view that showed it shows every board.)
    expect(selectionFor(after(s, del), "work")).toBeNull();
  });

  it("a filter's name: its own, whatever the case; nothing typed is no problem (nothing saved)", () => {
    const f = calendarFilters({ calendar_filters: [ACME] });
    // (The filter that has it, as it is written, not as typed.)
    expect(filterNameProblem(f, "acme LAUNCH ")).toEqual({ key: "There’s already a filter called “{name}”.", name: "Acme launch" });
    expect(filterNameProblem(f, "Acme launch", "f1")).toBeNull();
    expect(filterNameProblem(f, "   ")).toBeNull();
    expect(filterNameProblem(f, "x".repeat(81))?.key).toBe("A name can have at most 80 characters.");
  });
});

describe("Undo, entry by entry", () => {
  const F1 = { id: "f1", name: "Acme", boards: ["1"], folders: [] };
  const F2 = { id: "f2", name: "Moving", boards: ["3"], folders: [] };

  it("a field goes back only while it is as the change left it", () => {
    const was = [F1, F2];
    const wrote = [{ ...F1, name: "Acme launch" }, F2];
    expect(filtersAgain(wrote, was, wrote)).toEqual(was);
    // Its boards ticked since (another step, or another view): the name still goes back.
    expect(filtersAgain(wrote, was, [{ ...F1, name: "Acme launch", boards: ["1", "5"] }, F2])).toEqual([{ ...F1, boards: ["1", "5"] }, F2]);
    // Renamed again since: kept.
    expect(filtersAgain(wrote, was, [{ ...F1, name: "Other" }, F2])).toBeUndefined();
  });

  it("a filter saved goes; a filter deleted comes back at its place; Redo the other way", () => {
    expect(filtersAgain([F1, F2], [F1], [F1, F2])).toEqual([F1]);
    expect(filtersAgain([F2], [F1, F2], [F2])).toEqual([F1, F2]);
    expect(filtersAgain([F1, F2], [F2], [F1, F2])).toEqual([F2]);
    // (Back already, or gone already: nothing to write.)
    expect(filtersAgain([F2], [F1, F2], [F1, F2])).toBeUndefined();
    expect(filtersAgain([F1, F2], [F1], [F1])).toBeUndefined();
  });

  it("a filter changed that isn't there any more stays gone", () => {
    expect(filtersAgain([{ ...F1, name: "x" }], [F1], [F2])).toBeUndefined();
  });

  it("a view's choice goes back only while it is as the change left it; one not there before goes", () => {
    const was = { personal: "f2" };
    const wrote = { personal: "f2", work: "f1" };
    expect(viewsAgain(wrote, was, wrote)).toEqual(was);
    expect(viewsAgain(wrote, was, { personal: null, work: "f1" })).toEqual({ personal: null });
    expect(viewsAgain(wrote, was, { personal: "f2", work: null })).toBeUndefined();
    expect(viewsAgain(was, wrote, was)).toEqual(wrote);
    // (Fields in any order: the backend reads objects back with their keys sorted.)
    const t = { boards: ["1"], folders: ["4"] };
    expect(viewsAgain({ work: { folders: ["4"], boards: ["1"] } }, {}, { work: t })).toEqual({});
  });
});

describe("the empty states", () => {
  it("nothing with a time in the space at all, whatever is picked", () => {
    expect(emptyCase(new Map(), null, null, [])).toEqual({ kind: "none" });
    expect(emptyCase(new Map([["1", 0]]), new Set(["1"]), "f1", [{ ...ACME }])).toEqual({ kind: "none" });
  });
  it("nothing on the boards a filter shows: its name, or the boards picked", () => {
    const f = calendarFilters({ calendar_filters: [ACME] });
    expect(emptyCase(COUNTS, new Set(["6"]), "f1", f)).toEqual({ kind: "filter", name: "Acme launch" });
    expect(emptyCase(COUNTS, new Set(["6"]), { boards: ["6"], folders: [] }, f)).toEqual({ kind: "filter", name: null });
  });
  it("a filter holding none of the view's boards says so (not \"Nothing … yet\")", () => {
    const home = { id: "f2", name: "Only home", boards: ["20", "main:personal"], folders: [] };
    const f = calendarFilters({ calendar_filters: [ACME, home] });
    expect(noBoardsHere("f2", f, PLACES, "work")).toBe(true);
    expect(noBoardsHere("f2", f, PLACES, "personal")).toBe(false);
    expect(noBoardsHere("f2", f, PLACES, "all")).toBe(false);
    expect(noBoardsHere("f1", f, PLACES, "work")).toBe(false);
    // (Every box unticked: none; every board: never.)
    expect(noBoardsHere({ boards: [], folders: [] }, f, PLACES, "work")).toBe(true);
    expect(noBoardsHere(null, f, PLACES, "work")).toBe(false);
  });
  it("something somewhere: nothing to say", () => {
    expect(emptyCase(COUNTS, null, null, [])).toBeNull();
    expect(emptyCase(COUNTS, new Set(["5"]), "f1", [])).toBeNull();
  });
});
