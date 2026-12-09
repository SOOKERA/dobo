// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smoothness round, fixer G5 (the Calendar): its lines wake only for what changed in them
// (`onlyChanges`: a day picked, a layout chosen, a setting written reach none of them); many lines
// coming or going at once come and go as a block (lib/lineCrowd.ts); the Late lines are held for
// the layouts out of sight ("Move all to today" changes the Late card in sight only); its big
// leaving parts are marked leaving without `inert` (lib/shield.ts `quietOut`) and the code that
// looks for the live page reads those markers; a late line or a Week day far out of sight is
// neither laid out nor painted.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { clientModule, type ClientRuntime } from "./testClient";
import { crowdFold, CROWD_FADE, FEW_FOLDS } from "./lineCrowd";
import { lateTo } from "./agendaView";
import { testStore } from "./testStore";

const files = import.meta.glob<string>(["/src/components/calendar/*.svelte", "/src/lib/calendarLines.svelte.ts", "/src/lib/calendarUi.svelte.ts", "/src/lib/onlyChanges.svelte.ts"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => files[p];
const cal = (name: string) => src(`/src/components/calendar/${name}.svelte`);

describe("onlyChanges (the browser's runtime)", () => {
  type Mod = { make: () => { set: (n: number) => void; box: { readonly now: number } }; useUntrack: (u: ClientRuntime["untrack"]) => void };
  let make: Mod["make"];
  let $: ClientRuntime;
  beforeAll(async () => {
    // (Its own source, `untrack` the browser runtime's (given once loaded: a module compiled here
    // has no imports), and a small maker: a count that changes often, read as its tens through
    // `onlyChanges`.)
    const own = src("/src/lib/onlyChanges.svelte.ts").replace('import { untrack } from "svelte";', "let untrack = <T>(f: () => T): T => f();\nexport const useUntrack = (u: typeof untrack) => (untrack = u);");
    expect(own).not.toMatch(/from "svelte"/);
    const c = await clientModule<Mod>(
      `${own}
export function make() {
  let n = $state(1);
  const box = onlyChanges(() => Math.floor(n / 10));
  return { set: (x: number) => (n = x), box };
}`,
      "onlyChanges.svelte.ts",
    );
    make = c.mod.make;
    $ = c.$;
    c.mod.useUntrack($.untrack);
  });

  it("follows the value, and wakes its reader only when the value changes", () => {
    const runs = { n: 0 };
    let m!: ReturnType<Mod["make"]>;
    const stop = $.effect_root(() => {
      m = make();
      $.user_effect(() => {
        void m.box.now;
        runs.n++;
      });
    });
    $.flush();
    expect([m.box.now, runs.n]).toEqual([0, 1]);
    // (The count changes, its tens don't: nobody wakes.)
    for (const x of [2, 5, 9]) {
      m.set(x);
      $.flush();
    }
    expect([m.box.now, runs.n]).toEqual([0, 1]);
    m.set(25);
    $.flush();
    expect([m.box.now, runs.n]).toEqual([2, 2]);
    m.set(27);
    $.flush();
    expect([m.box.now, runs.n]).toEqual([2, 2]);
    stop();
  });

  it("is what the layouts' lines read their paths, Names and time through", () => {
    for (const v of ["AgendaList", "WeekView", "MonthView"]) {
      const s = cal(v);
      expect(s).toMatch(/const nowOf = onlyChanges\(\(\) => calendarUi\.nowOf\("(agenda|week|month)"\)\);\s*let nowMs = \$derived\(nowOf\.now\);/);
      expect(s).toMatch(/const namesOf = onlyChanges\(\(\) => calendarNames\(store\.settings\)\);\s*let names = \$derived\(namesOf\.now\);/);
      expect(s).toMatch(/const pathsOf = onlyChanges\(\(\) => \(pathsWere = keepPathSource\(pathsWere, (src|calendarUi\.sourceOf\("(week|month)"\))\)\)\);\s*let paths = \$derived\(pathsOf\.now\);/);
    }
    // (The Late list's lines: its time as a prop, never `calendarUi.now` read by each line.)
    // (Its layout's time, held while another one shows: last smoothness round, calendar L4.)
    expect(cal("LateList")).toMatch(/const nowOf = onlyChanges\(\(\) => \(layout \? calendarUi\.nowOf\(layout\) : calendarUi\.now\)\);/);
    expect(cal("LateList").match(/late (inline )?actions=\{acts\} held=\{heldId === l\.item\.id\} now=\{nowOf\.now\}/g)).toHaveLength(2);
    expect(cal("AgendaRow")).toMatch(/let when = \$derived\(late \? lateDay\(line\.at, new Date\(now \?\? calendarUi\.now\)\) : ""\);/);
    // (The bar's "n late" list: its Names and paths the same way.)
    expect(cal("CalendarBar")).toMatch(/names=\{lateNames\.now\} paths=\{latePaths\.now\} variant="pop"/);
  });
});

describe("many lines coming or going at once (lib/lineCrowd.ts)", () => {
  const fold = vi.fn((_n: Element, p: { duration?: number }) => () => ({ duration: p.duration ?? 280, css: () => "" }));
  const node = {} as Element;
  const settle = () => new Promise<void>((r) => queueMicrotask(r));

  it("a few: each folds as it did", async () => {
    fold.mockClear();
    const f = crowdFold(fold);
    const asks = Array.from({ length: FEW_FOLDS }, () => f(node, { duration: 240 }, { direction: "in" }) as () => { duration?: number });
    await settle();
    expect(asks.map((a) => a().duration)).toEqual(Array(FEW_FOLDS).fill(240));
    expect(fold).toHaveBeenCalledTimes(FEW_FOLDS);
  });

  it("more in one change (Move all, its Undo): none folds, they fade as a block (last smoothness round)", async () => {
    fold.mockClear();
    const f = crowdFold(fold);
    const asks = Array.from({ length: FEW_FOLDS + 1 }, (_, i) => f(node, { duration: 240 }, { direction: i % 2 ? "in" : "out" }) as () => { duration?: number });
    await settle();
    expect(asks.map((a) => a().duration)).toEqual(Array(FEW_FOLDS + 1).fill(CROWD_FADE));
    expect(fold).not.toHaveBeenCalled();
    // (The next change counts afresh: one line alone folds again.)
    const one = f(node, { duration: 240 }) as () => { duration?: number };
    await settle();
    expect(one().duration).toBe(240);
  });

  it("is the Calendar line's fold, in all three of its looks", () => {
    const row = cal("AgendaRow");
    // (Breakage fix round, calendar M2: with the Calendar's calm, breakFixCalendar.test.ts.)
    expect(row).toMatch(/const lineFold = crowdFold\(fold, FEW_FOLDS, calendarUi\);/);
    expect(row.match(/transition:lineFold=\{\{ duration: 240 \}\}/g)).toHaveLength(3);
    expect(row).not.toMatch(/transition:fold=/);
  });
});

describe("the Late lines held for the layouts out of sight (\"Move all to today\")", () => {
  let s: Awaited<ReturnType<typeof testStore>>;
  let ui: typeof import("./calendarUi.svelte");
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 14, 10, 30));
    s = await testStore("?boards=sample&calendar=sample");
    ui = await import("./calendarUi.svelte");
  });
  afterAll(() => vi.useRealTimers());

  it("the layout in sight follows; the others keep theirs until they show, then catch up", async () => {
    const { store } = s;
    const { calendarUi } = ui;
    await store.setView("all");
    store.openCalendar();
    await store.setCalendarLayout("agenda");
    const late = calendarUi.late;
    expect(late.length).toBeGreaterThan(1);
    expect(calendarUi.lateOf("agenda")).toBe(late);
    // (Read once while the Agenda shows: what the Week and the Month have, made as it was then.)
    expect(calendarUi.lateOf("week")).toBe(late);
    expect(calendarUi.lateOf("month")).toBe(late);
    // (What its Late card shows, read as it is drawn.)
    expect(calendarUi.lateShownOf("agenda")).toBe(late);
    await store.moveLate(
      late.map((l) => ({ it: l.item, due: lateTo(l.at, store.now, "today") })),
      "Moved to today",
    );
    expect(calendarUi.late).toEqual([]);
    expect(calendarUi.lateOf("agenda")).toEqual([]);
    // (The Agenda's card shows the lines as they were as it fades away whole.)
    expect(calendarUi.lateShownOf("agenda")).toBe(late);
    // (Out of sight: as they were, nothing taken down or made again.)
    expect(calendarUi.lateOf("week")).toBe(late);
    expect(calendarUi.lateOf("month")).toBe(late);
    await store.setCalendarLayout("week");
    expect(calendarUi.lateOf("week")).toEqual([]);
    expect(calendarUi.lateOf("month")).toBe(late);
    // (The bar's "n late" is always the store's.)
    expect(calendarUi.late).toEqual([]);
    await store.setCalendarLayout("agenda");
    store.closeCalendar();
  });

  it("is what each layout's Late card reads, and it catches up at once (no fade inside the switch's)", () => {
    expect(cal("AgendaList")).toMatch(/let late = \$derived\(calendarUi\.lateOf\("agenda"\)\);/);
    expect(cal("AgendaList")).toMatch(/<LateList lines=\{calendarUi\.lateShownOf\("agenda"\)\}/);
    expect(cal("WeekView")).toMatch(/let late = \$derived\(calendarUi\.lateOf\("week"\)\);/);
    expect(cal("WeekView")).toMatch(/<LateList lines=\{calendarUi\.lateShownOf\("week"\)\}/);
    expect(cal("MonthView")).toMatch(/let late = \$derived\(wide \? \[\] : calendarUi\.lateOf\("month"\)\);/);
    expect(cal("MonthView")).toMatch(/<LateList lines=\{calendarUi\.lateShownOf\("month"\)\}/);
    for (const v of ["AgendaList", "WeekView"]) {
      expect(cal(v)).toMatch(/const lateIn = \(node: Element\) => \(steady && calm\(\) \? fadeIn\(node\) : \{ duration: 0 \}\);/);
      expect(cal(v)).toMatch(/const lateOut = \(node: Element\) => \(steady && calm\(\) \? fadeOut\(node\) : \{ duration: 0 \}\);/);
    }
  });
});

describe("leaving without `inert`, and the live page found by the markers (lib/shield.ts)", () => {
  it("the big leaving parts are `quietOut`", () => {
    expect(cal("AgendaList")).toMatch(/<div class="late-slot" bind:this=\{lateSlot\} use:quietOut in:lateIn out:lateOut>/);
    expect(cal("AgendaList")).toMatch(/<div class="page" class:cards=\{cols > 1\} bind:this=\{pageEl\} use:quietOut in:pageIn/);
    expect(cal("WeekView")).toMatch(/<div class="late-slot" bind:this=\{lateSlot\} use:quietOut in:lateIn out:lateOut>/);
    const month = cal("MonthView");
    expect(month).toMatch(/<div class="look" use:quietOut in:fadeIn out:fadeOut>/);
    expect(month.match(/<div class="page" use:quietOut in:slideIn/g)).toHaveLength(2);
    expect(month).toMatch(/<div class="late-slot" bind:this=\{lateSlot\} use:quietOut in:fadeIn out:fadeOut>/);
    expect(cal("CalendarBar")).toMatch(/<div class="late-at" use:quietOut transition:fadeQuick/);
    expect(cal("CalendarBar")).toMatch(/use:quietOut\s+transition:pop/);
  });

  it("no lookup reads `inert` alone any more (a leaving page is `data-leaving`)", () => {
    const all = Object.entries(files);
    for (const [p, s] of all) {
      expect(s, p).not.toMatch(/:not\(\[inert\]\)/);
      expect(s, p).not.toMatch(/closest\(["'`]\[inert\]/);
    }
    expect(cal("AgendaList").match(/\.page\$\{NOT_OFF\}/g)).toHaveLength(2);
    expect(cal("MonthView").match(/\.page\$\{NOT_OFF\} button\[data-day=/g)).toHaveLength(2);
    expect(cal("LateList")).toMatch(/!isUnreachable\(rootEl\) \? \[\.\.\.rootEl\.querySelectorAll<HTMLElement>\(`\.lines > \.line\$\{NOT_OFF\}`\)\]/);
    expect(src("/src/lib/calendarLines.svelte.ts")).toMatch(/!el\.closest\(`\$\{UNREACHABLE_SEL\}, \[data-off\], \.pane\.going`\)/);
    expect(src("/src/lib/calendarUi.svelte.ts")).toMatch(/!a\.isConnected \|\| isUnreachable\(a\);/);
  });
});

describe("far out of sight: neither laid out nor painted", () => {
  it("a late line on the Late card, a day of the Week's list, a line of a day card: around a big change, once drawn (breakage fix round, calendar M1)", () => {
    const far = String.raw`:global\(\.layouts\[data-far\]\) `;
    expect(cal("LateList")).toMatch(/\.late\.card \.lines > :global\(li\.line\) \{\s*contain-intrinsic-size: auto 64px;\s*\}/);
    expect(cal("LateList")).toMatch(new RegExp(far + String.raw`\.late\.card \.lines > :global\(li\.line\[data-drawn\]:not\(\[data-kept\]\)\) \{\s*content-visibility: auto;`));
    expect(cal("WeekView")).toMatch(/\.day \{[^}]*contain-intrinsic-size: auto 96px;\s*\}/);
    expect(cal("WeekView")).toMatch(new RegExp(far + String.raw`\.day:global\(\[data-drawn\]:not\(\[data-kept\]\)\) \{\s*content-visibility: auto;`));
    expect(cal("DayCard")).toMatch(/content-visibility: auto;\s*contain-intrinsic-size: auto 150px;/);
    // (A line of a day with many: the same, the hundred "Move all to today" brings to today.)
    expect(cal("DayCard")).toMatch(/\.lines > :global\(li\.line\) \{\s*contain-intrinsic-size: auto 56px;\s*\}/);
    expect(cal("DayCard")).toMatch(new RegExp(far + String.raw`\.lines > :global\(li\.line\[data-drawn\]:not\(\[data-kept\]\)\) \{\s*content-visibility: auto;`));
  });
});
