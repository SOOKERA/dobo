// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Calendar's lines (agenda.ts): which lines show on which day, repeats (live, later, past,
// waiting), late, the marks, the counts and the Deadlines card, paths, ISO weeks, and the time a
// line is given when dropped on a day or added there.
import { readsOf } from "./readsOf";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  addHm,
  agendaLines,
  byDay,
  dayCounts,
  dayRange,
  daysOf,
  dropAmongHm,
  dropOnDayHm,
  foldPath,
  isoWeek,
  lateLines,
  laterTimes,
  linePath,
  monthDeadlines,
  monthRange,
  namesFor,
  weekOf,
  type AgendaLine,
  type AgendaSource,
} from "./agenda";
import { boardOf } from "./places";
import { reopensAt } from "./doneLog";
import { nextOccurrence } from "./repeat";
import { dayKey } from "./plan";
import { SAMPLE_ITEM, SAMPLE_NOTE } from "./sample";
import { i18n } from "./i18n.svelte";
import type { Done, Item, Note, Place, Repeat, Space } from "./types";

// (The repeats' rule as it is, counted: how many times a chain is worked out.)
vi.mock("./repeat", async (real) => {
  const m = await real<typeof import("./repeat")>();
  return { ...m, nextOccurrence: vi.fn(m.nextOccurrence) };
});

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const wasTZ = env.TZ;
afterAll(() => {
  if (wasTZ === undefined) delete env.TZ;
  else env.TZ = wasTZ;
});
afterEach(() => {
  i18n.choice = "en";
});

const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo, d, h, mi).getTime();
const never = { kind: "never" } as const;

function note(id: number, title: string, space: Space = "work", over: Partial<Note> = {}): Note {
  return { id, title, space, palette: "soft", color: "Sky", sort: id, archived: false, created_at: 0, wide: false, folded: false, paper: "plain", board_id: null, ...over };
}
const place = (id: number, kind: Place["kind"], name: string, parent: number | null = null, space: Space = "work"): Place => ({ id, space, kind, parent_id: parent, name, sort: id, created_at: 0 });

/** Work: main board, Inbox (1), Clients › Acme › Website (board 12); Personal: Inbox (2), Home. */
const PLACES: Place[] = [place(10, "folder", "Clients"), place(11, "folder", "Acme", 10), place(12, "board", "Website", 11), place(13, "board", "Hub")];
const NOTES: Note[] = [
  note(1, "Inbox"),
  note(2, "Inbox", "personal"),
  note(3, "Routine"),
  note(4, "Website", "work", { board_id: 12 }),
  note(5, "Launch", "work", { board_id: 12 }),
  note(6, "Home", "personal"),
  note(7, "Old", "work", { archived: true }),
  note(8, "Hub", "work", { board_id: 13 }),
  // (On a board of the other space: its main board.)
  note(9, "Stray", "personal", { board_id: 12 }),
];

function source(items: Item[], over: Partial<AgendaSource> = {}, log: Done[] = []): AgendaSource {
  const spaces = new Map(PLACES.filter((p) => p.kind === "board").map((p) => [p.id, p.space] as const));
  const inboxIds = new Set([1, 2]);
  return {
    view: "all",
    notes: NOTES,
    items,
    doneLog: log,
    places: PLACES,
    inboxIds,
    noteBoard: (n) => (inboxIds.has(n.id) ? null : boardOf(n, spaces)),
    boards: null,
    showDone: true,
    showRepeats: true,
    myDay: { start: "08:00", end: "22:00" },
    ...over,
  };
}
/** A line (as backend.ts `blankItem`, without its mock). */
function blankItem(over: Partial<Item>): Item {
  return { id: 0, note_id: 0, kind: "task", text: "", due_at: null, done_at: null, sort: 0, created_at: 0, parent_id: null, alarm: "reminder", rhythm: null, link: null, file: null, repeat: null, ring_state: "", rings: 0, last_ring_at: null, snooze_until: null, on_it_at: null, check_at: null, ...over };
}
let nextId = 100;
const task = (note_id: number, text: string, over: Partial<Item> = {}): Item => blankItem({ id: nextId++, note_id, kind: "task", text, ...over });
const keysOf = (lines: AgendaLine[]) => lines.map((l) => `${l.item.text}@${dayKey(l.at)}`);

// Thursday 10 December 2026, 10:00.
const NOW = at(2026, 11, 10, 10);
const DECEMBER = monthRange(2026, 11);

describe("which lines show", () => {
  const items = [
    task(3, "Timed task", { due_at: at(2026, 11, 14, 9) }),
    task(3, "No time"),
    blankItem({ id: nextId++, note_id: 3, kind: "idea", text: "An idea", due_at: at(2026, 11, 14, 9) }),
    task(7, "In an archived note", { due_at: at(2026, 11, 14, 9) }),
    task(1, "Work Inbox line", { due_at: at(2026, 11, 15, 9) }),
    task(2, "Personal Inbox line", { due_at: at(2026, 11, 15, 10) }),
    task(4, "On Website", { due_at: at(2026, 11, 16, 9) }),
    task(6, "At home", { due_at: at(2026, 11, 16, 18) }),
    task(9, "Stray", { due_at: at(2026, 11, 17, 9) }),
    blankItem({ id: SAMPLE_ITEM, note_id: SAMPLE_NOTE, kind: "task", text: "Tour line", due_at: at(2026, 11, 14, 9) }),
  ];
  const parent = task(5, "Launch day");
  const idea = blankItem({ id: nextId++, note_id: 5, kind: "idea", text: "Big idea" });
  items.push(parent, idea, task(5, "Freeze content", { parent_id: parent.id, due_at: at(2026, 11, 18, 10) }), task(5, "Ask Paul", { parent_id: idea.id, due_at: at(2026, 11, 19, 10) }));

  it("tasks with a time of their own, steps too (under an idea as well), Inbox lines; never ideas, archived notes or the tour's", () => {
    const lines = agendaLines(source(items), DECEMBER, NOW);
    expect(lines.map((l) => l.item.text)).toEqual(["Timed task", "Work Inbox line", "Personal Inbox line", "On Website", "At home", "Stray", "Freeze content", "Ask Paul"]);
    const step = lines.find((l) => l.item.text === "Freeze content")!;
    expect([step.step, step.parent?.text]).toEqual([true, "Launch day"]);
    expect(lines.find((l) => l.item.text === "Work Inbox line")!.inbox).toBe(true);
  });

  it("only the space showing (both Inboxes in All)", () => {
    expect(agendaLines(source(items, { view: "personal" }), DECEMBER, NOW).map((l) => l.item.text)).toEqual(["Personal Inbox line", "At home", "Stray"]);
    expect(agendaLines(source(items, { view: "work" }), DECEMBER, NOW).map((l) => l.item.text)).not.toContain("Personal Inbox line");
  });

  it("the boards chosen: an Inbox line counts as its main board's, a note by the board it shows on", () => {
    const lines = agendaLines(source(items, { boards: new Set(["12", "main:personal"]) }), DECEMBER, NOW);
    expect(lines.map((l) => l.item.text)).toEqual(["Personal Inbox line", "On Website", "At home", "Stray", "Freeze content", "Ask Paul"]);
    expect(lines.find((l) => l.item.text === "Stray")!.board).toBe("main:personal");
    expect(agendaLines(source(items, { boards: new Set(["main:work"]) }), DECEMBER, NOW).map((l) => l.item.text)).toEqual(["Timed task", "Work Inbox line"]);
    expect(agendaLines(source(items, { boards: new Set() }), DECEMBER, NOW)).toEqual([]);
  });

  it("in All, only Work's main board: Work's Inbox lines show, Personal's don't", () => {
    const lines = agendaLines(source(items, { view: "all", boards: new Set(["main:work"]) }), DECEMBER, NOW);
    const texts = lines.map((l) => l.item.text);
    expect(texts).toContain("Work Inbox line");
    expect(texts).not.toContain("Personal Inbox line");
    expect(new Set(lines.map((l) => l.board))).toEqual(new Set(["main:work"]));
  });

  it("only the range: midnight to midnight", () => {
    const r = dayRange(new Date(2026, 11, 15, 18), 1);
    expect(agendaLines(source(items), r, NOW).map((l) => l.item.text)).toEqual(["Work Inbox line", "Personal Inbox line"]);
    expect(daysOf(dayRange(new Date(2026, 11, 30), 4)).map(dayKey)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
});

describe("done and late", () => {
  const parentDone = task(3, "Done task", { done_at: at(2026, 11, 8, 9) });
  const items = [
    task(3, "Done one-off", { due_at: at(2026, 11, 8, 9), done_at: at(2026, 11, 9, 9) }),
    task(3, "Late one-off", { due_at: at(2026, 11, 9, 15) }),
    task(3, "Earlier today", { due_at: at(2026, 11, 10, 9) }),
    task(3, "Later today", { due_at: at(2026, 11, 10, 11), alarm: "deadline" }),
    task(3, "Done without a time", { done_at: at(2026, 11, 9, 9) }),
    parentDone,
    task(3, "Step of a done task", { parent_id: parentDone.id, due_at: at(2026, 11, 9, 9) }),
  ];

  it("a done one-off shows on its own day, struck; hidden when done lines are off", () => {
    const lines = agendaLines(source(items), DECEMBER, NOW);
    const done = lines.find((l) => l.item.text === "Done one-off")!;
    expect([done.day, done.done, done.late, done.readOnly]).toEqual(["2026-12-08", true, false, false]);
    expect(lines.some((l) => l.item.text === "Done without a time")).toBe(false);
    expect(agendaLines(source(items, { showDone: false }), DECEMBER, NOW).some((l) => l.done)).toBe(false);
  });

  it("late: its time passed and not done; a step whose task is done never is", () => {
    const lines = agendaLines(source(items), DECEMBER, NOW);
    const late = (t: string) => lines.find((l) => l.item.text === t)!.late;
    expect([late("Late one-off"), late("Earlier today"), late("Later today"), late("Step of a done task")]).toEqual([true, true, false, false]);
    expect(lines.find((l) => l.item.text === "Later today")!.deadline).toBe(true);
    expect(lateLines(source(items), NOW).map((l) => l.item.text)).toEqual(["Late one-off", "Earlier today"]);
  });

  // (Steps hold steps: one dropped on a step becomes its step. Dobo pauses every step under a task
  // that is done, at any depth: db.rs `timed_items`.)
  const top = task(3, "Done top task", { done_at: at(2026, 11, 8, 9) });
  const mid = task(3, "Open step", { parent_id: top.id });
  const deep = [
    top,
    mid,
    task(3, "Step of a step", { parent_id: mid.id, due_at: at(2026, 11, 9, 9), alarm: "deadline" }),
    task(3, "Later step of a step", { parent_id: mid.id, due_at: at(2026, 11, 20, 9), alarm: "deadline" }),
  ];

  it("a step under a done task at any depth is paused: never late, not counted, not in the Deadlines card", () => {
    const lines = agendaLines(source(deep), DECEMBER, NOW);
    const step = lines.find((l) => l.item.text === "Step of a step")!;
    expect([step.paused, step.late, step.step, step.parent?.text]).toEqual([true, false, true, "Open step"]);
    expect(lateLines(source(deep), NOW)).toEqual([]);
    const counts = dayCounts(lines);
    expect(counts.has("2026-12-09")).toBe(false);
    expect(counts.has("2026-12-20")).toBe(false);
    expect(monthDeadlines(lines, 2026, 11, NOW)).toEqual([]);
    // (Its task open again: a step like any other.)
    const open = deep.map((i) => (i.id === top.id ? { ...i, done_at: null } : i));
    const again = agendaLines(source(open), DECEMBER, NOW);
    expect(again.find((l) => l.item.text === "Step of a step")!.late).toBe(true);
    expect(dayCounts(again).get("2026-12-20")).toEqual({ open: 1, deadline: true });
    expect(monthDeadlines(again, 2026, 11, NOW).map((l) => l.item.text)).toEqual(["Later step of a step"]);
  });

  it("a step of a ticked repeat waiting for its next day is paused too; the repeat itself still counts", () => {
    const rep = task(3, "Weekly review", {
      due_at: at(2026, 11, 17, 9),
      done_at: at(2026, 11, 10, 9, 30),
      repeat: { freq: "week", interval: 1, days: [4], monthday: null, ends: never, done: 3, at: "09:00", ticked: { due: at(2026, 11, 10, 9), done: 2 } },
    });
    const items = [rep, task(3, "Gather the numbers", { parent_id: rep.id, due_at: at(2026, 11, 9, 16), alarm: "deadline" })];
    const lines = agendaLines(source(items, { showRepeats: false }), DECEMBER, NOW);
    const step = lines.find((l) => l.item.text === "Gather the numbers")!;
    expect([step.paused, step.late]).toEqual([true, false]);
    expect(lateLines(source(items), NOW)).toEqual([]);
    expect(dayCounts(lines).has("2026-12-09")).toBe(false);
    expect(dayCounts(lines).get("2026-12-17")).toEqual({ open: 1, deadline: false });
  });
});

const weekly = (days: number[], over: Partial<Repeat> = {}): Repeat => ({ freq: "week", interval: 1, days, monthday: null, ends: never, done: 0, ...over });

describe("repeats", () => {
  it("the live one at its time, later ones drawn from it (read-only), hidden by Repeats off", () => {
    const it = task(3, "Daily", { due_at: at(2026, 11, 10, 18), repeat: { freq: "day", interval: 1, ends: never, done: 4, at: "18:00" } });
    const lines = agendaLines(source([it]), dayRange(new Date(2026, 11, 10), 3), NOW);
    expect(lines.map((l) => [l.day, l.occurrence, l.readOnly, l.repeat])).toEqual([
      ["2026-12-10", "live", false, true],
      ["2026-12-11", "later", true, true],
      ["2026-12-12", "later", true, true],
    ]);
    expect(new Set(lines.map((l) => l.key)).size).toBe(3);
    expect(agendaLines(source([it], { showRepeats: false }), dayRange(new Date(2026, 11, 10), 3), NOW).map((l) => l.occurrence)).toEqual(["live"]);
  });

  it("a weekly one moved by hand to another day: once that week, then its own days again", () => {
    // Every Tuesday, this week's moved to Thursday 10th.
    const it = task(3, "Tuesdays", { due_at: at(2026, 11, 10, 17), repeat: weekly([2], { at: "17:00" }) });
    const lines = agendaLines(source([it]), dayRange(new Date(2026, 11, 7), 21), at(2026, 11, 10, 8));
    expect(lines.map((l) => l.day)).toEqual(["2026-12-10", "2026-12-15", "2026-12-22"]);
  });

  it("every 2 weeks", () => {
    const it = task(3, "Fortnightly", { due_at: at(2026, 11, 7, 9), repeat: weekly([1], { interval: 2, at: "09:00" }) });
    expect(agendaLines(source([it]), DECEMBER, at(2026, 11, 1)).map((l) => l.day)).toEqual(["2026-12-07", "2026-12-21"]);
  });

  it("on the 31st: the last day of a shorter month", () => {
    const it = task(3, "Rent", { due_at: at(2027, 0, 31, 9), repeat: { freq: "month", interval: 1, monthday: 31, ends: never, done: 0, at: "09:00" } });
    const r = { start: at(2027, 0, 1, 0), end: at(2027, 5, 1, 0) };
    expect(agendaLines(source([it]), r, at(2027, 0, 1)).map((l) => l.day)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });

  it("ends after N times: those still to do, its time now the first", () => {
    const it = task(3, "Five times", { due_at: at(2026, 11, 11, 8), repeat: { freq: "day", interval: 1, ends: { kind: "after", count: 5 }, done: 2, at: "08:00" } });
    expect(agendaLines(source([it]), DECEMBER, NOW).map((l) => l.day)).toEqual(["2026-12-11", "2026-12-12", "2026-12-13"]);
  });

  it("ends after N times, late: the times it let pass use up the count", () => {
    // (Seven times, two done: the 7th's is the 3rd, the 8th, 9th and 10th let pass, the 11th the last.)
    const it = task(3, "Seven times", { due_at: at(2026, 11, 7, 8), repeat: { freq: "day", interval: 1, ends: { kind: "after", count: 7 }, done: 2, at: "08:00" } });
    expect(agendaLines(source([it]), DECEMBER, NOW).map((l) => [l.day, l.occurrence, l.late])).toEqual([
      ["2026-12-07", "live", true],
      ["2026-12-11", "later", false],
    ]);
  });

  it("ends after N times, ticked and waiting: its next time and those still to do after it", () => {
    // (Seven times, five done with the 10th's: the 11th is the 6th, the 12th the last.)
    const it = task(3, "Seven times", {
      due_at: at(2026, 11, 11, 8),
      done_at: at(2026, 11, 10, 8, 5),
      repeat: { freq: "day", interval: 1, ends: { kind: "after", count: 7 }, done: 5, at: "08:00", ticked: { due: at(2026, 11, 10, 8), done: 4 } },
    });
    const log: Done[] = [{ id: 30, item_id: it.id, due_at: at(2026, 11, 10, 8), done_at: at(2026, 11, 10, 8, 5) }];
    expect(agendaLines(source([it], {}, log), DECEMBER, NOW).map((l) => [l.day, l.occurrence])).toEqual([
      ["2026-12-10", "past"],
      ["2026-12-11", "waiting"],
      ["2026-12-12", "later"],
    ]);
  });

  it("ends on a day: that whole day still", () => {
    const it = task(3, "Until the 15th", { due_at: at(2026, 11, 11, 20), repeat: { freq: "day", interval: 1, ends: { kind: "on", date: at(2026, 11, 15, 0) }, done: 0, at: "20:00" } });
    expect(agendaLines(source([it]), DECEMBER, NOW).map((l) => l.day)).toEqual(["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"]);
  });

  it("its history: past times done (read-only), at the time they were for; none drawn for the times missed", () => {
    const it = task(3, "Daily", { due_at: at(2026, 11, 10, 18), repeat: { freq: "day", interval: 1, ends: never, done: 4, at: "18:00" } });
    const log: Done[] = [
      { id: 1, item_id: it.id, due_at: at(2026, 11, 7, 18), done_at: at(2026, 11, 7, 19) },
      // (Ticked early, on the 8th for the 9th: the 9th's.)
      { id: 2, item_id: it.id, due_at: at(2026, 11, 9, 18), done_at: at(2026, 11, 8, 20) },
    ];
    const lines = agendaLines(source([it], {}, log), dayRange(new Date(2026, 11, 6), 5), NOW);
    expect(lines.map((l) => [l.day, l.occurrence, l.done, l.readOnly])).toEqual([
      ["2026-12-07", "past", true, true],
      ["2026-12-09", "past", true, true],
      ["2026-12-10", "live", false, false],
    ]);
    expect(agendaLines(source([it], { showDone: false }, log), dayRange(new Date(2026, 11, 6), 5), NOW).map((l) => l.occurrence)).toEqual(["live"]);
  });

  it("late once: its live time; the times missed after it aren't drawn", () => {
    const it = task(3, "Daily", { due_at: at(2026, 11, 7, 18), repeat: { freq: "day", interval: 1, ends: never, done: 4, at: "18:00" } });
    const lines = agendaLines(source([it]), DECEMBER, NOW);
    expect(lines.slice(0, 3).map((l) => [l.day, l.occurrence, l.late])).toEqual([
      ["2026-12-07", "live", true],
      // (Today's 18:00 is still to come: what ticking it would lead to.)
      ["2026-12-10", "later", false],
      ["2026-12-11", "later", false],
    ]);
    expect(lateLines(source([it]), NOW).map((l) => l.day)).toEqual(["2026-12-07"]);
  });

  it("ticked and waiting: its ticked time done, its next one read-only until it opens", () => {
    const it = task(3, "Stretch", {
      due_at: at(2026, 11, 11, 7, 30),
      done_at: at(2026, 11, 10, 7, 40),
      repeat: { freq: "day", interval: 1, ends: never, done: 5, at: "07:30", ticked: { due: at(2026, 11, 10, 7, 30), done: 4 } },
    });
    const log: Done[] = [{ id: 9, item_id: it.id, due_at: at(2026, 11, 10, 7, 30), done_at: at(2026, 11, 10, 7, 40) }];
    const lines = agendaLines(source([it], {}, log), dayRange(new Date(2026, 11, 10), 3), NOW);
    expect(lines.map((l) => [l.day, l.occurrence, l.done, l.readOnly, l.late])).toEqual([
      ["2026-12-10", "past", true, true, false],
      ["2026-12-11", "waiting", false, true, false],
      ["2026-12-12", "later", false, true, false],
    ]);
    expect(lines[1].opensAt).toBe(reopensAt(at(2026, 11, 11, 7, 30), { start: "08:00", end: "22:00" }));
    expect(lines[1].opensAt).toBe(at(2026, 11, 11, 7, 30));
    expect(dayCounts(lines).get("2026-12-11")).toEqual({ open: 1, deadline: false });
    expect(lateLines(source([it], {}, log), NOW)).toEqual([]);
  });

  it("over (its last time done): its history only", () => {
    const it = task(3, "Three times", { due_at: at(2026, 11, 9, 9), done_at: at(2026, 11, 9, 9, 5), repeat: { freq: "day", interval: 1, ends: { kind: "after", count: 3 }, done: 3, at: "09:00" } });
    const log: Done[] = [7, 8, 9].map((d, i) => ({ id: 20 + i, item_id: it.id, due_at: at(2026, 11, d, 9), done_at: at(2026, 11, d, 9, 5) }));
    expect(agendaLines(source([it], {}, log), DECEMBER, NOW).map((l) => [l.day, l.occurrence])).toEqual([
      ["2026-12-07", "past"],
      ["2026-12-08", "past"],
      ["2026-12-09", "past"],
    ]);
  });

  it("a repeat without a time (made before repeats kept one) doesn't show, nor its history", () => {
    const it = task(3, "Legacy", { repeat: { freq: "day", interval: 1, ends: never, done: 2 } });
    const log: Done[] = [{ id: 1, item_id: it.id, due_at: null, done_at: at(2026, 11, 9, 9) }];
    expect(agendaLines(source([it], {}, log), DECEMBER, NOW)).toEqual([]);
  });

  it("later times are worked out once, and only grown for a later range (a strip scrolled on)", () => {
    const counted = vi.mocked(nextOccurrence);
    const it = task(3, "Daily", { due_at: at(2026, 11, 10, 18), repeat: { freq: "day", interval: 1, ends: never, done: 0, at: "18:00" } });
    counted.mockClear();
    const a = laterTimes(it, DECEMBER);
    expect(a.length).toBe(21);
    const first = counted.mock.calls.length;
    expect(first).toBe(22);
    // (The same range, or one inside it: nothing worked out again.)
    expect(laterTimes(it, DECEMBER)).toEqual(a);
    expect(laterTimes(it, dayRange(new Date(2026, 11, 20), 5)).length).toBe(5);
    expect(counted.mock.calls.length).toBe(first);
    // (Scrolled on a week: only that week's times are added.)
    const on = laterTimes(it, dayRange(new Date(2026, 11, 28), 7));
    expect(on.map(dayKey)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(counted.mock.calls.length).toBe(first + 3);
    // (A list of its own: changing it never changes the next one.)
    (a as number[]).splice(0, 5);
    expect(laterTimes(it, DECEMBER).length).toBe(21);
    // (A line changed is a new object: worked out again.)
    expect(laterTimes({ ...it, due_at: at(2026, 11, 20, 18) }, DECEMBER).length).toBe(11);
  });
});

describe("counts and deadlines", () => {
  const items = [
    task(3, "Open", { due_at: at(2026, 11, 12, 9) }),
    task(3, "Deadline", { due_at: at(2026, 11, 12, 17), alarm: "deadline" }),
    task(3, "Done deadline", { due_at: at(2026, 11, 13, 17), alarm: "deadline", done_at: at(2026, 11, 13, 16) }),
    task(3, "Past deadline", { due_at: at(2026, 11, 3, 17), alarm: "deadline" }),
    task(3, "Monthly deadline", { due_at: at(2026, 11, 20, 9), alarm: "deadline", repeat: { freq: "month", interval: 1, monthday: 20, ends: never, done: 0, at: "09:00" } }),
  ];

  it("each day: its open lines, red when one is a deadline", () => {
    const c = dayCounts(agendaLines(source(items), DECEMBER, NOW));
    expect(c.get("2026-12-12")).toEqual({ open: 2, deadline: true });
    expect(c.has("2026-12-13")).toBe(false);
    expect(c.get("2026-12-03")).toEqual({ open: 1, deadline: true });
  });

  it("the Deadlines card: open ones from now to the month's end (from the 1st for a later month), later repeats too", () => {
    expect(monthDeadlines(agendaLines(source(items), DECEMBER, NOW), 2026, 11, NOW).map((l) => l.item.text)).toEqual(["Deadline", "Monthly deadline"]);
    const jan = monthRange(2027, 0);
    const later = monthDeadlines(agendaLines(source(items), jan, NOW), 2027, 0, NOW);
    expect(later.map((l) => [l.item.text, l.day, l.occurrence])).toEqual([["Monthly deadline", "2027-01-20", "later"]]);
    expect(monthDeadlines(agendaLines(source(items, { showRepeats: false }), jan, NOW), 2027, 0, NOW)).toEqual([]);
  });
});

describe("weeks", () => {
  it("ISO week numbers, with the year of the week's Thursday", () => {
    expect(isoWeek(new Date(2026, 11, 5))).toEqual({ week: 49, year: 2026 });
    expect(isoWeek(new Date(2026, 0, 1))).toEqual({ week: 1, year: 2026 });
    expect(isoWeek(new Date(2027, 0, 1))).toEqual({ week: 53, year: 2026 });
    expect(isoWeek(new Date(2024, 11, 30))).toEqual({ week: 1, year: 2025 });
    expect(isoWeek(new Date(2027, 0, 4))).toEqual({ week: 1, year: 2027 });
  });

  it("a week is Monday to Sunday", () => {
    expect(weekOf(new Date(2026, 11, 10)).map(dayKey)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(weekOf(new Date(2026, 11, 13, 23)).map(dayKey)[0]).toBe("2026-12-07");
  });
});

describe("where a line lives", () => {
  const src = source([]);
  const path = (noteId: number, view: AgendaSource["view"] = "all", parent: Item | null = null) =>
    linePath({ ...src, view }, { note: NOTES.find((n) => n.id === noteId)!, parent });
  const full = (p: ReturnType<typeof path>) => namesFor(p, "path").join(" › ");

  it("left to right; the space only in All; a main board isn't named", () => {
    expect(full(path(5))).toBe("Work › Clients › Acme › Website › Launch");
    expect(full(path(5, "work"))).toBe("Clients › Acme › Website › Launch");
    expect(full(path(3))).toBe("Work › Routine");
    expect(full(path(3, "work"))).toBe("Routine");
    expect(full(path(9))).toBe("Personal › Stray");
  });

  it("a note named like its board says it once", () => {
    expect(full(path(4))).toBe("Work › Clients › Acme › Website");
    expect(full(path(8, "work"))).toBe("Hub");
  });

  it("the Inbox, in the language shown", () => {
    expect(full(path(1))).toBe("Work › Inbox");
    expect(full(path(1, "work"))).toBe("Inbox");
    i18n.choice = "fr";
    expect(full(path(2))).toBe("Perso › À trier");
    expect(full(path(3))).toBe("Travail › Routine");
  });

  it("a step: its task last; Names = Note: the note (and the task); None: nothing", () => {
    const p = path(5, "all", task(5, "Launch day"));
    expect(full(p)).toBe("Work › Clients › Acme › Website › Launch › Launch day");
    expect(namesFor(p, "note")).toEqual(["Launch", "Launch day"]);
    expect(namesFor(p, "none")).toEqual([]);
  });

  it("a note waiting in the Inbox: the Inbox, then its name", () => {
    const n = note(41, "Paul", "work");
    const waits = { ...src, inboxIds: new Set([...src.inboxIds, 41]) };
    expect(namesFor(linePath(waits, { note: n, parent: null }), "path")).toEqual(["Work", "Inbox", "Paul"]);
    expect(namesFor(linePath({ ...waits, view: "work" }, { note: n, parent: null }), "path")).toEqual(["Inbox", "Paul"]);
    i18n.choice = "fr";
    expect(namesFor(linePath(waits, { note: n, parent: null }), "path")).toEqual(["Travail", "À\u00a0trier", "Paul"]);
  });

  it("a board's own note, at home: the board's path, its name once, also cut short or “Work (2)”", () => {
    const boards = src.places.map((p) => (p.id === 12 ? { ...p, name: "x".repeat(200) } : p));
    const own = (title: string, places = src.places) => namesFor(linePath({ ...src, places, noteBoard: () => 12 }, { note: note(42, title, "work", { board_id: 12 }), parent: null }), "path");
    const name = src.places.find((p) => p.id === 12)!.name;
    expect(own(name).filter((x) => x === name).length).toBe(1);
    expect(own("x".repeat(230), boards).filter((x) => x.startsWith("xxx"))).toEqual(["x".repeat(230)]);
  });

  it("a step: its task as it is said", () => {
    const p = linePath({ ...src, view: "work" }, { note: NOTES.find((n) => n.id === 3)!, parent: task(3, "Check") }, (i) => `${i.text} Photos`);
    expect(namesFor(p, "note")).toEqual(["Routine", "Check Photos"]);
  });

  it("an untitled note adds nothing", () => {
    const n = note(40, "  ", "work", { board_id: 13 });
    expect(namesFor(linePath(src, { note: n, parent: null }), "path")).toEqual(["Work", "Hub"]);
  });

  it("narrow: the middle folds into one “…”", () => {
    const parts = ["Work", "Clients", "Acme", "Website", "Launch"];
    expect(foldPath(parts, [40, 50, 40, 60, 50], 1000, 10, 12)).toEqual(parts);
    expect(foldPath(parts, [40, 50, 40, 60, 50], 245, 10, 12)).toEqual(["Work", "…", "Acme", "Website", "Launch"]);
    expect(foldPath(parts, [40, 50, 40, 60, 50], 230, 10, 12)).toEqual(["Work", "…", "Website", "Launch"]);
    expect(foldPath(parts, [40, 50, 40, 60, 50], 120, 10, 12)).toEqual(["Work", "…", "Launch"]);
  });
});

describe("the time a line is given on a day", () => {
  const thu = new Date(2026, 11, 10, 12);
  const fri = new Date(2026, 11, 11, 12);
  const time = (h: number, m = 0, d = fri) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();

  it("“+ Add”: 09:00; today, the next whole hour once 09:00 has passed", () => {
    expect(addHm(fri, new Date(NOW))).toBe("09:00");
    // (Today before 09:00: 09:00, still ahead, not the next whole hour.)
    expect(addHm(thu, new Date(at(2026, 11, 10, 7, 20)))).toBe("09:00");
    expect(addHm(thu, new Date(at(2026, 11, 10, 8, 59)))).toBe("09:00");
    expect(addHm(thu, new Date(at(2026, 11, 10, 10, 20)))).toBe("11:00");
    expect(addHm(thu, new Date(at(2026, 11, 10, 23, 10)))).toBe("23:59");
  });

  it("dropped on the day: its own time there; without one, as “+ Add”; never in the past", () => {
    expect(dropOnDayHm(fri, at(2026, 11, 3, 14, 30), new Date(NOW))).toBe("14:30");
    expect(dropOnDayHm(fri, null, new Date(NOW))).toBe("09:00");
    expect(dropOnDayHm(thu, at(2026, 11, 3, 8, 30), new Date(NOW))).toBe("11:00");
    expect(dropOnDayHm(thu, at(2026, 11, 3, 14, 30), new Date(NOW))).toBe("14:30");
  });

  it("dropped among the lines: above, below, between", () => {
    const now = new Date(NOW);
    expect(dropAmongHm(fri, null, time(15), now)).toBe("14:00");
    expect(dropAmongHm(fri, time(14), time(15), now)).toBe("14:30");
    expect(dropAmongHm(fri, time(14), time(14, 50), now)).toBe("14:30");
    // (Fix F7, when L4: strictly between, never on the next line's time.)
    expect(dropAmongHm(fri, time(14), time(14, 5), now)).toBe("14:02");
    expect(dropAmongHm(fri, time(14, 10), time(14, 12), now)).toBe("14:11");
    expect(dropAmongHm(fri, time(15), null, now)).toBe("16:00");
    expect(dropAmongHm(fri, time(23, 10), null, now)).toBe("23:45");
    // (Below a line at 23:45 or later: a minute after it, so it sorts below it; 23:59 at most.)
    expect(dropAmongHm(fri, time(23, 50), null, now)).toBe("23:51");
    expect(dropAmongHm(fri, time(23, 45), null, now)).toBe("23:46");
    expect(dropAmongHm(fri, time(23, 44), null, now)).toBe("23:45");
    expect(dropAmongHm(fri, time(23, 59), null, now)).toBe("23:59");
    expect(dropAmongHm(fri, null, time(0, 30), now)).toBe("00:00");
    expect(dropAmongHm(fri, null, null, now)).toBe("09:00");
  });

  it("today, never in the past: the next whole hour", () => {
    const now = new Date(NOW);
    expect(dropAmongHm(thu, null, time(9, 30, thu), now)).toBe("11:00");
    expect(dropAmongHm(thu, time(8, 0, thu), time(10, 0, thu), now)).toBe("11:00");
    expect(dropAmongHm(thu, time(9, 0, thu), time(12, 0, thu), now)).toBe("10:30");
    expect(dropAmongHm(thu, time(11, 0, thu), time(13, 0, thu), now)).toBe("12:00");
  });
});

describe("speed", () => {
  // (By what it reads of them, not by the clock: readsOf.ts. Twice the lines, twice the reading; a line
  // looked for among all the others, for each, would be four times.)
  it("1,000 timed lines and 20 daily repeats over the strip's weeks stay quick", () => {
    const notes = [3, 4, 5, 6, 8];
    // (The strip: a week back, five on; the list: 30 days more.)
    const r = dayRange(new Date(2026, 11, 3), 66);
    const work = (n: number) => {
      const items: Item[] = [];
      for (let k = 0; k < n; k++) items.push(task(notes[k % 5], `Line ${k}`, { due_at: at(2026, 11, 1 + (k % 60), 8 + (k % 12), (k * 7) % 60), alarm: k % 9 ? "reminder" : "deadline", done_at: k % 11 ? null : at(2026, 11, 1) }));
      for (let k = 0; k < n / 50; k++) items.push(task(notes[k % 5], `Daily ${k}`, { due_at: at(2026, 11, 10, 6 + k % 14), repeat: { freq: "day", interval: 1, ends: never, done: 0, at: `${String(6 + (k % 14)).padStart(2, "0")}:00` } }));
      const log: Done[] = [];
      for (let k = 0; k < n / 50; k++) for (let d = 1; d < 40; d++) log.push({ id: log.length + 1, item_id: items[n + k].id, due_at: at(2026, 10, d, 9), done_at: at(2026, 10, d, 9, 5) });
      const [lines, done] = [readsOf(items), readsOf(log)];
      const all = agendaLines(source(lines.value, {}, done.value), r, NOW);
      return { lines: all.length, days: dayCounts(all).size, reads: lines.reads() + done.reads() };
    };
    const [half, whole] = [work(500), work(1000)];
    expect(whole.lines).toBeGreaterThan(1000);
    expect(whole.days).toBeGreaterThan(50);
    expect(whole.reads / half.reads).toBeLessThan(2.5);
  });
});

// (Last: it changes the time zone the dates are made in.)
describe("days on the clock", () => {
  afterEach(() => {
    if (wasTZ === undefined) delete env.TZ;
    else env.TZ = wasTZ;
  });

  it("DST spring-forward: 02:30 is 03:00 that night, on its own day; the day is 23 hours", () => {
    env.TZ = "Europe/Paris";
    const it = task(3, "Night", { due_at: new Date(2027, 2, 27, 2, 30).getTime(), repeat: { freq: "day", interval: 1, ends: never, done: 0, at: "02:30" } });
    const r = dayRange(new Date(2027, 2, 27), 3);
    const lines = agendaLines(source([it]), r, new Date(2027, 2, 26).getTime());
    expect(lines.map((l) => `${l.day} ${new Date(l.at).getHours()}:${String(new Date(l.at).getMinutes()).padStart(2, "0")}`)).toEqual(["2027-03-27 2:30", "2027-03-28 3:00", "2027-03-29 2:30"]);
    const day = dayRange(new Date(2027, 2, 28, 12), 1);
    expect(day.end - day.start).toBe(23 * 3_600_000);
    expect(daysOf(r).map(dayKey)).toEqual(["2027-03-27", "2027-03-28", "2027-03-29"]);
  });

  it("DST fall-back: a 01:30 daily stays once a day at 01:30 across the 25-hour day", () => {
    env.TZ = "Europe/Paris";
    const it = task(3, "Night", { due_at: new Date(2027, 9, 30, 1, 30).getTime(), repeat: { freq: "day", interval: 1, ends: never, done: 0, at: "01:30" } });
    const r = dayRange(new Date(2027, 9, 30), 3);
    const lines = agendaLines(source([it]), r, new Date(2027, 9, 29).getTime());
    expect(lines.map((l) => `${l.day} ${new Date(l.at).getHours()}:${String(new Date(l.at).getMinutes()).padStart(2, "0")}`)).toEqual(["2027-10-30 1:30", "2027-10-31 1:30", "2027-11-01 1:30"]);
    const day = dayRange(new Date(2027, 9, 31, 12), 1);
    expect(day.end - day.start).toBe(25 * 3_600_000);
    expect(daysOf(r).map(dayKey)).toEqual(["2027-10-30", "2027-10-31", "2027-11-01"]);
  });

  it("a 01:00 line in a 22:00–06:00 night stays on its own date", () => {
    const it = task(3, "Night check", { due_at: at(2026, 11, 12, 1) });
    const src = source([it], { myDay: { start: "22:00", end: "06:00" } });
    expect(byDay(agendaLines(src, DECEMBER, NOW)).get("2026-12-12")!.map((l) => l.item.text)).toEqual(["Night check"]);
    // (Ticked and waiting, it opens the evening before; its day is still its own.)
    const rep = task(3, "Night round", {
      due_at: at(2026, 11, 12, 2),
      done_at: at(2026, 11, 11, 2, 10),
      repeat: { freq: "day", interval: 1, ends: never, done: 1, at: "02:00", ticked: { due: at(2026, 11, 11, 2), done: 0 } },
    });
    const w = agendaLines(source([rep], { myDay: { start: "22:00", end: "06:00" } }), dayRange(new Date(2026, 11, 12), 1), NOW)[0];
    expect([w.day, w.occurrence, w.opensAt]).toEqual(["2026-12-12", "waiting", at(2026, 11, 11, 22)]);
  });
});
