// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's settings (calendarSettings.ts): their defaults and damaged shapes, the filters'
// boards, ticking inside a folder ticked whole, what is gone leaving at the start, and a folder
// deleted leaving what it held ticked.
import { describe, expect, it } from "vitest";
import {
  boardsOf,
  calendarFilters,
  calendarNames,
  deadlinesFolded,
  everyBoard,
  filterLast,
  filtersBack,
  folderGone,
  isTicked,
  lastBack,
  layoutLast,
  newFilterId,
  openLayout,
  openOn,
  pruneFilters,
  sameValue,
  selectionFor,
  showDone,
  showRepeats,
  tick,
  type Ticked,
} from "./calendarSettings";
import type { Place, Space } from "./types";

const place = (id: number, kind: Place["kind"], name: string, parent: number | null = null, space: Space = "work"): Place => ({ id, space, kind, parent_id: parent, name, sort: id, created_at: 0 });
/** Work: Workshops (1); Clients (2) › Beta (3), Acme (4) › Website (5), Invoices (6), Old (7) ›
 * Archive (8). Personal: Home (20). */
const PLACES: Place[] = [
  place(1, "board", "Workshops"),
  place(2, "folder", "Clients"),
  place(3, "board", "Beta", 2),
  place(4, "folder", "Acme", 2),
  place(5, "board", "Website", 4),
  place(6, "board", "Invoices", 4),
  place(7, "folder", "Old", 2),
  place(8, "board", "Archive", 7),
  place(20, "board", "Home", null, "personal"),
];
const sorted = (t: Ticked) => ({ boards: [...t.boards].sort(), folders: [...t.folders].sort() });

describe("the settings, read", () => {
  it("defaults when missing", () => {
    const s = {};
    expect([layoutLast(s), openOn(s), openLayout(s), calendarNames(s), showDone(s), showRepeats(s), deadlinesFolded(s)]).toEqual([null, "last", "agenda", "path", true, true, false]);
    expect([calendarFilters(s), filterLast(s), selectionFor(s, "work")]).toEqual([[], {}, null]);
  });

  it("as set", () => {
    const s = { calendar_layout_last: "week", calendar_names: "note", calendar_show_done: false, calendar_show_repeats: false, calendar_deadlines_folded: true };
    expect([layoutLast(s), openLayout(s), calendarNames(s), showDone(s), showRepeats(s), deadlinesFolded(s)]).toEqual(["week", "week", "note", false, false, true]);
    expect(openLayout({ ...s, calendar_open_on: "month" })).toBe("month");
    expect(openLayout({ calendar_open_on: "last" })).toBe("agenda");
  });

  it("damaged shapes read as the defaults", () => {
    const s = { calendar_layout_last: "day", calendar_open_on: 3, calendar_names: ["path"], calendar_show_done: "no", calendar_show_repeats: 0, calendar_deadlines_folded: "yes", calendar_filters: { a: 1 }, calendar_filter_last: [1] };
    expect([layoutLast(s), openOn(s), calendarNames(s), showDone(s), showRepeats(s), deadlinesFolded(s), calendarFilters(s), filterLast(s)]).toEqual([null, "last", "path", true, true, false, [], {}]);
  });

  it("filters: damaged ones and repeated ids left out, numbers read as keys", () => {
    const s = {
      calendar_filters: [
        { id: "f1", name: "Acme launch", boards: ["5", 6, null, "5"], folders: "nope" },
        { id: "f1", name: "Twice", boards: [], folders: [] },
        { name: "No id", boards: [] },
        { id: 7, name: "Number id", boards: ["main:work"], folders: [2] },
        "junk",
        null,
      ],
    };
    expect(calendarFilters(s)).toEqual([
      { id: "f1", name: "Acme launch", boards: ["5", "6"], folders: [] },
      { id: "7", name: "Number id", boards: ["main:work"], folders: ["2"] },
    ]);
  });

  it("what each view shows: a filter, ticks, or every board (also when its filter is gone)", () => {
    const s = {
      calendar_filters: [{ id: "f1", name: "Acme", boards: ["5"], folders: [] }],
      calendar_filter_last: { work: "f1", personal: { boards: ["main:personal"], folders: [] }, all: "gone", junk: "f1" },
    };
    expect(selectionFor(s, "work")).toBe("f1");
    expect(selectionFor(s, "personal")).toEqual({ boards: ["main:personal"], folders: [] });
    expect(selectionFor(s, "all")).toBeNull();
    expect(Object.keys(filterLast(s))).toEqual(["work", "personal", "all"]);
  });
});

describe("the boards a choice shows", () => {
  const filters = [{ id: "f1", name: "Clients", boards: ["main:work"], folders: ["2"] }];

  it("every board: null", () => {
    expect(boardsOf(null, filters, PLACES)).toBeNull();
    expect(boardsOf("gone", filters, PLACES)).toBeNull();
  });

  it("a folder ticked whole: every board in it at any depth, a new one too", () => {
    expect([...boardsOf("f1", filters, PLACES)!].sort()).toEqual(["3", "5", "6", "8", "main:work"]);
    const more = [...PLACES, place(30, "board", "New client", 4)];
    expect(boardsOf("f1", filters, more)!.has("30")).toBe(true);
    // (Unsaved ticks the same way; a folder that's gone holds nothing.)
    expect([...boardsOf({ boards: ["1"], folders: ["4", "99"] }, filters, PLACES)!].sort()).toEqual(["1", "5", "6"]);
  });
});

describe("ticking", () => {
  it("a board, a main board", () => {
    let t: Ticked = { boards: [], folders: [] };
    t = tick(t, "1", true, PLACES);
    t = tick(t, "main:work", true, PLACES);
    expect(t).toEqual({ boards: ["1", "main:work"], folders: [] });
    expect(tick(t, "1", false, PLACES)).toEqual({ boards: ["main:work"], folders: [] });
  });

  it("a folder takes what it holds (its own ticks inside go)", () => {
    const t = tick({ boards: ["5", "1"], folders: ["4"] }, "2", true, PLACES);
    expect(t).toEqual({ boards: ["1"], folders: ["2"] });
    expect([isTicked(t, "5", PLACES), isTicked(t, "4", PLACES), isTicked(t, "1", PLACES), isTicked(t, "20", PLACES)]).toEqual([true, true, true, false]);
    // (Ticked again inside: nothing to add.)
    expect(tick(t, "6", true, PLACES)).toEqual(t);
    // (Unticked: it and all it held.)
    expect(tick({ boards: ["5"], folders: ["2", "4"] }, "2", false, PLACES)).toEqual({ boards: [], folders: [] });
  });

  it("unticking a board inside a folder ticked whole: the folder unticked, what it held but that one ticked", () => {
    // Clients ticked whole; Website (Clients › Acme › Website) unticked.
    const t = tick({ boards: ["main:work"], folders: ["2"] }, "5", false, PLACES);
    expect(sorted(t)).toEqual({ boards: ["3", "6", "main:work"], folders: ["7"] });
    expect([isTicked(t, "5", PLACES), isTicked(t, "6", PLACES), isTicked(t, "8", PLACES), isTicked(t, "3", PLACES)]).toEqual([false, true, true, true]);
    // (Old, still ticked whole, takes its new boards.)
    expect(boardsOf(t, [], [...PLACES, place(31, "board", "Older", 7)])!.has("31")).toBe(true);
  });

  it("unticking a folder inside a folder ticked whole", () => {
    const t = tick({ boards: [], folders: ["2"] }, "4", false, PLACES);
    expect(sorted(t)).toEqual({ boards: ["3"], folders: ["7"] });
    expect([...boardsOf(t, [], PLACES)!].sort()).toEqual(["3", "8"]);
  });

  it("from every board: each main board and what is at the top", () => {
    const all = everyBoard(PLACES, ["work", "personal"]);
    expect(all).toEqual({ boards: ["main:work", "1", "main:personal", "20"], folders: ["2"] });
    const t = tick(everyBoard(PLACES, ["work"]), "3", false, PLACES);
    expect([...boardsOf(t, [], PLACES)!].sort()).toEqual(["1", "5", "6", "8", "main:work"]);
    expect(everyBoard(PLACES, ["work"], new Set([1]))).toEqual({ boards: ["main:work", "1"], folders: [] });
  });
});

describe("at the start: what is gone leaves the filters", () => {
  it("deleted boards and folders go, the rest kept; a filter left empty stays", () => {
    const s = {
      calendar_filters: [
        { id: "f1", name: "Acme", boards: ["5", "99", "main:work"], folders: ["4", "98"] },
        { id: "f2", name: "Gone", boards: ["97"], folders: [] },
        { id: "f3", name: "Fine", boards: ["1"], folders: ["2"] },
      ],
      calendar_filter_last: { work: "f2", personal: { boards: ["20", "96"], folders: ["95"] }, all: null },
    };
    const p = pruneFilters(s, PLACES)!;
    expect(p.filters).toEqual([
      { id: "f1", name: "Acme", boards: ["5", "main:work"], folders: ["4"] },
      { id: "f2", name: "Gone", boards: [], folders: [] },
      { id: "f3", name: "Fine", boards: ["1"], folders: ["2"] },
    ]);
    expect(p.last).toEqual({ work: "f2", personal: { boards: ["20"], folders: [] }, all: null });
  });

  it("a view's filter that's gone shows every board again", () => {
    const p = pruneFilters({ calendar_filters: [], calendar_filter_last: { work: "f9", all: { boards: ["1"], folders: [] } } }, PLACES)!;
    expect(p).toEqual({ filters: null, last: { work: null, all: { boards: ["1"], folders: [] } } });
  });

  it("boards ticked unsaved, all gone: every board again (never a view showing nothing)", () => {
    const p = pruneFilters({ calendar_filter_last: { work: { boards: ["99"], folders: ["98"] }, personal: { boards: [], folders: [] } } }, PLACES)!;
    // (One left with nothing by hand stays as it is.)
    expect(p).toEqual({ filters: null, last: { work: null, personal: { boards: [], folders: [] } } });
  });

  it("what a newer Dobo added is kept: a filter's fields, a view's, the setting's", () => {
    const s = {
      calendar_filters: [{ id: "f1", name: "Acme", boards: ["5", "99"], folders: [], colour: "Sky", order: 2 }, { future: true }, "odd"],
      calendar_filter_last: { work: { boards: ["5", "99"], folders: [], pinned: true }, later: { x: 1 } },
    };
    const p = pruneFilters(s, PLACES)!;
    expect(p.filters).toEqual([{ id: "f1", name: "Acme", boards: ["5"], folders: [], colour: "Sky", order: 2 }, { future: true }, "odd"]);
    expect(p.last).toEqual({ work: { boards: ["5"], folders: [], pinned: true }, later: { x: 1 } });
  });

  it("only the two main boards' keys are kept as main boards", () => {
    const p = pruneFilters({ calendar_filters: [{ id: "f1", name: "A", boards: ["main:work", "main:personal", "main:foo"], folders: [] }] }, PLACES)!;
    expect(p.filters).toEqual([{ id: "f1", name: "A", boards: ["main:work", "main:personal"], folders: [] }]);
  });

  it("nothing gone: nothing written", () => {
    expect(pruneFilters({ calendar_filters: [{ id: "f1", name: "A", boards: ["1", "main:personal"], folders: ["2"] }], calendar_filter_last: { work: "f1" } }, PLACES)).toBeNull();
    expect(pruneFilters({}, PLACES)).toBeNull();
    // (A newer Dobo's place is a place: kept.)
    expect(pruneFilters({ calendar_filters: [{ id: "f1", name: "A", boards: ["40"], folders: [] }] }, [...PLACES, { ...place(40, "board", "Future"), kind: "shelf" as Place["kind"] }])).toBeNull();
  });
});

describe("a folder deleted: what it held stays ticked", () => {
  const clients = PLACES.find((p) => p.id === 2)!;
  const acme = PLACES.find((p) => p.id === 4)!;

  it("its boards and folders ticked instead, in saved filters and each view's unsaved boards", () => {
    const s = {
      calendar_filters: [
        { id: "f1", name: "Clients", boards: ["1"], folders: ["2"], colour: "Sky" },
        { id: "f2", name: "Home", boards: ["20"], folders: [] },
      ],
      calendar_filter_last: { work: "f1", all: { boards: ["3", "20"], folders: ["2"] } },
    };
    const p = folderGone(s, clients, PLACES)!;
    // (Beta is a board; Acme and Old, folders: they keep taking their new boards.)
    expect(p.filters).toEqual([
      { id: "f1", name: "Clients", boards: ["1", "3"], folders: ["4", "7"], colour: "Sky" },
      { id: "f2", name: "Home", boards: ["20"], folders: [] },
    ]);
    expect(p.last).toEqual({ work: "f1", all: { boards: ["3", "20"], folders: ["4", "7"] } });
    // (The same boards as before, once it's gone and they've moved up.)
    const after = PLACES.filter((x) => x.id !== 2).map((x) => (x.parent_id === 2 ? { ...x, parent_id: null } : x));
    const was = calendarFilters(s);
    expect([...boardsOf("f1", calendarFilters({ calendar_filters: p.filters }), after)!].sort()).toEqual([...boardsOf("f1", was, PLACES)!].sort());
  });

  it("a folder inside: its own boards", () => {
    const p = folderGone({ calendar_filters: [{ id: "f1", name: "Acme", boards: [], folders: ["4"] }] }, acme, PLACES)!;
    expect(p.filters).toEqual([{ id: "f1", name: "Acme", boards: ["5", "6"], folders: [] }]);
  });

  it("an empty folder: a saved filter left with nothing stays, unsaved boards show every board again", () => {
    const empty = place(30, "folder", "Empty");
    const places = [...PLACES, empty];
    const p = folderGone({ calendar_filters: [{ id: "f1", name: "E", boards: [], folders: ["30"] }], calendar_filter_last: { personal: { boards: [], folders: ["30"] } } }, empty, places)!;
    expect(p).toEqual({ filters: [{ id: "f1", name: "E", boards: [], folders: [] }], last: { personal: null } });
  });

  it("not ticked anywhere, or a board: nothing to write", () => {
    expect(folderGone({ calendar_filters: [{ id: "f1", name: "A", boards: ["5"], folders: ["7"] }], calendar_filter_last: { work: { boards: ["4"], folders: [] } } }, acme, PLACES)).toBeNull();
    expect(folderGone({ calendar_filters: [{ id: "f1", name: "A", boards: ["5"], folders: [] }] }, PLACES[4], PLACES)).toBeNull();
    expect(folderGone({}, clients, PLACES)).toBeNull();
  });

  it("leaves a view's filter that's gone to the start's pruning", () => {
    const s = { calendar_filters: [{ id: "f1", name: "A", boards: [], folders: ["4"] }], calendar_filter_last: { work: "gone", personal: "f1" } };
    expect(folderGone({ calendar_filter_last: { work: "gone" } }, acme, PLACES)).toBeNull();
    expect(folderGone(s, acme, PLACES)!.last).toBeNull();
    expect(pruneFilters(s, PLACES)!.last).toEqual({ work: null, personal: "f1" });
  });
});

describe("a rewrite's Undo, entry by entry", () => {
  const was = [{ id: "f1", name: "A", boards: [], folders: ["2"] }, { id: "f2", name: "B", boards: ["1"] }, "junk"];
  const wrote = [{ id: "f1", name: "A", boards: ["3"], folders: ["4"] }, { id: "f2", name: "B", boards: ["1"] }, "junk"];

  it("filters: ticks back where still as written, other fields as they are now", () => {
    expect(filtersBack(was, wrote, wrote)).toEqual(was);
    // (Renamed since: its ticks back, the new name kept. Ticked since: left as it is.)
    expect(filtersBack(was, wrote, [{ id: "f1", name: "A2", folders: ["4"], boards: ["3"] }, wrote[1]])).toEqual([{ id: "f1", name: "A2", boards: [], folders: ["2"] }, wrote[1]]);
    expect(filtersBack(was, wrote, [{ ...wrote[0] as object, boards: ["3", "1"] }])).toBeUndefined();
    // (A key the filter didn't have goes again.)
    expect(filtersBack([{ id: "f1", name: "A", folders: ["2"] }], [{ id: "f1", name: "A", folders: ["4"], boards: [] }], [{ id: "f1", name: "A", folders: ["4"], boards: [] }])).toEqual([{ id: "f1", name: "A", folders: ["2"] }]);
    expect(filtersBack(was, wrote, null)).toBeUndefined();
  });

  it("views: each back where still as written, in any key order", () => {
    const w = { work: { boards: [], folders: ["2"] }, personal: "f1", all: { boards: ["20"], folders: ["2"] } };
    const r = { work: { boards: ["3"], folders: ["4"] }, personal: "f1", all: { boards: ["20", "3"], folders: ["4"] } };
    expect(lastBack(w, r, { all: { folders: ["4"], boards: ["20", "3"] }, personal: "f1", work: { folders: ["4"], boards: ["3"] } })).toEqual(w);
    expect(lastBack(w, r, { ...r, work: null })).toEqual({ ...w, work: null });
    expect(lastBack(w, r, { ...r, work: null, all: "f1" })).toBeUndefined();
    expect(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
  });
});

it("a new filter's id is never one in use", () => {
  const id = newFilterId([], 1000);
  expect(id).toBe("f" + (1000).toString(36));
  expect(newFilterId([{ id, name: "", boards: [], folders: [] }], 1000)).toBe(`${id}-2`);
});
