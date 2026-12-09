// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Last smoothness fix round, the Calendar (design/app-audit/smooth-audit/calendar.md): a line
// turned back halfway goes on with the sizes it first had (M1, L5); a crowd of lines fades as a
// block (the owner's call); "Move all to today" draws today's card a slice a frame, the slices
// arriving as they are (M2); the When card's warm-up waits for a calm moment with room for it
// (L1); a carried line never targets a page sliding out (L2); a language switch drops no pending
// re-measure of the waiting Calendar (L3); the Late lines out of sight read their layout's held
// time (L4); the place line under the words on the same pixel in every kind of row (the owner's
// call).
import { describe, expect, it, vi } from "vitest";
import { crowdFold, CROWD_FADE, CROWD_MAX, FEW_FOLDS, quietLines } from "./lineCrowd";
import { liveDayAt, DAY_ZONE } from "./dayDrop";
import { OFF_SEL } from "./shield";

const files = import.meta.glob<string>(["/src/components/calendar/*.svelte", "/src/App.svelte"], { query: "?raw", import: "default", eager: true });
const src = (p: string) => files[p];
const cal = (name: string) => src(`/src/components/calendar/${name}.svelte`).replace(/\r\n/g, "\n");
const settle = () => new Promise<void>((r) => queueMicrotask(r));
type Ask = () => { duration?: number; css?: (t: number, u: number) => string };

describe("crowdFold (lib/lineCrowd.ts)", () => {
  const node = {} as Element;

  it("a line turned back halfway: asked again, the same motion, its fold measured once (M1, L5)", async () => {
    // (A fold as motion.ts `card` makes it: its sizes kept in a closure of its own, per call.)
    let measures = 0;
    const fold = vi.fn(() => {
      let sized: { duration: number; h: number } | null = null;
      return () => (sized ??= { duration: 240, h: 50 - 27 * measures++ });
    });
    const f = crowdFold(fold);
    const ask = f(node, { duration: 240 }, { direction: "both" }) as Ask;
    await settle();
    const first = ask();
    // (Svelte keeps the function and calls it at each turn: `in()`, then `out()`, then `in()`.)
    expect(ask()).toBe(first);
    expect(ask()).toBe(first);
    expect(fold).toHaveBeenCalledTimes(1);
    expect(measures).toBe(1);
    expect((first as { h: number }).h).toBe(50);
  });

  it("a crowd fades in or out where it is, opacity only (the owner's call)", async () => {
    const fold = vi.fn(() => () => ({ duration: 240 }));
    const f = crowdFold(fold);
    const asks = Array.from({ length: FEW_FOLDS + 1 }, () => f(node, { duration: 240 }, { direction: "both" }) as Ask);
    await settle();
    const m = asks.map((a) => a());
    expect(fold).not.toHaveBeenCalled();
    for (const x of m) {
      expect(x.duration).toBe(CROWD_FADE);
      expect(x.css?.(0.5, 0.5)).toBe("opacity:0.500");
      // (No height, no transform: nothing laid out a frame.)
      expect(x.css?.(0.25, 0.75)).not.toMatch(/height|margin|padding|transform|translate/);
    }
    // (Turned back halfway, the same fade.)
    expect(asks[0]()).toBe(m[0]);
  });

  it("a great many (a filter at +400 dated lines) come and go at once: two 90 ms frames each way saved", async () => {
    const fold = vi.fn(() => () => ({ duration: 240 }));
    const f = crowdFold(fold);
    const at = (n: number) => Array.from({ length: n }, () => f(node, { duration: 240 }) as Ask);
    const max = at(CROWD_MAX);
    await settle();
    expect(new Set(max.map((a) => a().duration))).toEqual(new Set([CROWD_FADE]));
    const over = at(CROWD_MAX + 1);
    await settle();
    expect(new Set(over.map((a) => a().duration))).toEqual(new Set([0]));
  });

  it("a slice drawn out of sight arrives as it is, however few (`quietLines`)", async () => {
    const fold = vi.fn(() => () => ({ duration: 240 }));
    const f = crowdFold(fold);
    quietLines();
    const asks = Array.from({ length: 3 }, () => f(node, { duration: 240 }) as Ask);
    await settle();
    expect(asks.map((a) => a().duration)).toEqual([0, 0, 0]);
    expect(fold).not.toHaveBeenCalled();
    // (The next change counts afresh: one line alone folds again.)
    const one = f(node, { duration: 240 }) as Ask;
    await settle();
    expect(one().duration).toBe(240);
    expect(fold).toHaveBeenCalledTimes(1);
  });
});

describe("\"Move all to today\": today's card a slice a frame (M2)", () => {
  it("draws its lines through `linesIn`: all at its first drawing, then the new ones FIRST_LINES at once and SLICE_LINES a frame", () => {
    const s = cal("DayCard");
    expect(s).toMatch(/if \(!had\) return lines;\s*const out = linesIn\(lines, had, fresh \? FIRST_LINES : SLICE_LINES\);\s*if \(!fresh\) quietLines\(\);/);
    expect(s).toMatch(/\{#each shown as l, i \(l\.key\)\}/);
    expect(s).not.toMatch(/\{#each day\.lines as/);
    // (The now mark among those drawn; out of sight, the slices in idle moments.)
    expect(s).toMatch(/nowAt\(shown, calendarUi\.now\)/);
    expect(s).toMatch(/if \(!calendarUi\.shown\) return sliceAway\(\(\) => \(more \+= 1\)\);/);
  });

  it("the Agenda's own slices (another filter, the cards kept) mark their change quiet too", () => {
    expect(cal("AgendaList")).toMatch(/const slice = \(n: number\) => \{\s*drawn = sliceNew\(days, drawn, n, drawnOf\(shownWere\)\);\s*quietLines\(\);\s*\};/);
    expect(cal("AgendaList")).toMatch(/requestAnimationFrame\(\(\) => slice\(SLICE_LINES\)\)/);
  });

  it("the Late lists' slices arrive as they are too; the bar's list opens with fewer", () => {
    const s = cal("LateList");
    expect(s).toMatch(/if \(!fresh\) quietLines\(\);\s*return linesIn\(lines, had, fresh \? \(pop && !had\.size \? POP_FIRST : LATE_FIRST\) : pop \? POP_FIRST : LATE_SLICE\);/);
    expect(s).toMatch(/const POP_FIRST = 8;/);
  });
});

describe("the When card's warm-up (L1)", () => {
  it("waits for a calm moment with room for all of it, the Calendar at rest", () => {
    const s = cal("CalendarDrop");
    expect(s).toMatch(/const WARM_ROOM = 45;/);
    expect(s).toMatch(/calmMoment\(\(\) => !store\.calendar\.open \|\| !calendarUi\.settled, WARM_ROOM\)/);
  });
});

describe("a carried line over a page sliding out (L2, lib/dayDrop.ts `liveDayAt`)", () => {
  type Fake = { closest: (sel: string) => Fake | null; classList: { contains: (c: string) => boolean }; name: string };
  const fake = (name: string, o: { zone?: Fake | null; off?: boolean; layer?: boolean } = {}): Fake => {
    const me: Fake = {
      name,
      closest: (sel) => (sel === DAY_ZONE ? (o.zone === undefined ? null : o.zone) : sel === OFF_SEL && o.off ? me : null),
      classList: { contains: (c) => !!o.layer && c === "drag-hand" },
    };
    return me;
  };
  const leavingDay = fake("leaving day", { off: true });
  (leavingDay as { closest: Fake["closest"] }).closest = (sel) => (sel === DAY_ZONE || sel === OFF_SEL ? leavingDay : null);
  const liveDay = fake("live day");
  (liveDay as { closest: Fake["closest"] }).closest = (sel) => (sel === DAY_ZONE ? liveDay : null);
  const doc = (list: Fake[]) => ({ elementsFromPoint: vi.fn(() => list as unknown as Element[]) });

  it("a live day: as it is, nothing else looked at", () => {
    const line = fake("a line", { zone: liveDay });
    const d = doc([]);
    expect(liveDayAt(line as unknown as Element, 10, 10, d)).toEqual({ zone: liveDay, el: line });
    expect(d.elementsFromPoint).not.toHaveBeenCalled();
  });

  it("a day on the page leaving: the day under it on the page coming in, the hand's layer looked through", () => {
    const old = fake("old line", { zone: leavingDay, off: true });
    const layer = fake("hand", { layer: true });
    const head = fake("new day's head", { zone: liveDay });
    expect(liveDayAt(old as unknown as Element, 10, 10, doc([layer, old, leavingDay, head, liveDay]))).toEqual({ zone: liveDay, el: head });
  });

  it("nothing live under it: no day", () => {
    const old = fake("old line", { zone: leavingDay, off: true });
    const list = fake("the pages", { zone: null });
    expect(liveDayAt(old as unknown as Element, 10, 10, doc([old, leavingDay, list]))).toBeNull();
    expect(liveDayAt(fake("elsewhere") as unknown as Element, 10, 10, doc([]))).toBeNull();
  });
});

describe("the Late lines' time (L4)", () => {
  it("each layout's Late card reads its layout's held time; the bar's list the Calendar's", () => {
    expect(cal("AgendaList")).toMatch(/<LateList lines=\{calendarUi\.lateShownOf\("agenda"\)\}[^>]* layout="agenda" \/>/);
    expect(cal("WeekView")).toMatch(/<LateList lines=\{calendarUi\.lateShownOf\("week"\)\}[^>]* layout="week" \/>/);
    expect(cal("MonthView")).toMatch(/<LateList lines=\{calendarUi\.lateShownOf\("month"\)\}[^>]* layout="month" \/>/);
    expect(cal("CalendarBar")).toMatch(/<LateList lines=\{calendarUi\.lateShown\} [^>]*variant="pop" \/>/);
    expect(cal("CalendarBar")).not.toMatch(/variant="pop" layout=/);
  });
});

describe("a language switch and the waiting Calendar (L3)", () => {
  it("made again, it takes the size waiting aside: no re-measure left pending", () => {
    expect(src("/src/App.svelte")).toMatch(/if \(!languageAtRest\(\)\) return remake\(\);[^]*?calendarUi\.stale = false;\s*calendarMade = true;/);
  });
});

describe("the fold and the crowd's fade play at all", () => {
  it("each look of a Calendar line is its own element in a snippet, drawn by `@render` (see-through to Svelte), never under an {#if}", () => {
    const row = cal("AgendaRow");
    const markup = row.slice(row.indexOf("{#snippet inlineRow()}")).replace(/<!--[^]*?-->/g, "");
    for (const s of ["inlineRow", "slipRow", "plainRow"]) {
      const body = markup.slice(markup.indexOf(`{#snippet ${s}()}`), markup.indexOf("{/snippet}", markup.indexOf(`{#snippet ${s}()}`)));
      expect(body).toMatch(/^\{#snippet \w+\(\)\}\s*<li [^>]*transition:lineFold=\{\{ duration: 240 \}\}/);
    }
    expect(markup).toMatch(/\{@render \(inline \? inlineRow : slip \? slipRow : plainRow\)\(\)\}\s*<style>/);
    expect(row).not.toMatch(/^\{#if inline\}/m);
  });
});

describe("the place line on the same pixel in every row (the owner's call)", () => {
  it("every line is drawn on its own (paint containment), as the day cards' and the Late card's are; not the bar's subgrid lines", () => {
    expect(cal("AgendaRow")).toMatch(/\.line:not\(\.inline\) \{\s*contain: paint;\s*\}/);
  });
});
