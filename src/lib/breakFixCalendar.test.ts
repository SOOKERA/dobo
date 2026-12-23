// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Breakage fix round, the Calendar (design/app-audit/break-audit/calendar.md): its lines laid out
// with their cards, never skipped one by one at a guessed height (M1); no fold where nobody
// follows it, a layout catching up as it comes in or the Calendar sliding in (M2); a line that
// stays on its day changes in place (L2); the reminder offered under a slip's words cut at the
// slip's edge (L3); today's card drawn a slice a frame ends with all its lines and its NOW mark
// where it was (the audit's missing test).
import { describe, expect, it, vi } from "vitest";
import { crowdFold, FEW_FOLDS, CROWD_FADE, lineMoves, STILL_SEL, type CalendarCalm } from "./lineCrowd";
import { linesIn, nowAt, FIRST_LINES, SLICE_LINES } from "./agendaView";
import type { AgendaLine } from "./agenda";

const files = import.meta.glob<string>(["/src/components/calendar/*.svelte"], { query: "?raw", import: "default", eager: true });
const cal = (name: string) => files[`/src/components/calendar/${name}.svelte`].replace(/\r\n/g, "\n");
const settle = () => new Promise<void>((r) => queueMicrotask(r));
type Ask = (o?: { direction: "in" | "out" }) => { duration?: number; css?: (t: number, u: number) => string };

/** A line as the motion sees it: its list, its item, going (`inert`) or coming, and the parts
 * around it (`within`: what `closest` finds). */
function line(list: object, item: string, going = false, within: string[] = []): Element {
  return {
    parentElement: list,
    inert: going,
    getAttribute: (k: string) => (k === "data-item" ? item : null),
    closest: (sel: string) => (sel.split(", ").some((s) => within.includes(s)) ? ({} as Element) : null),
  } as unknown as Element;
}
const calm: CalendarCalm = { shown: true, settled: true };

describe("M1: a part far out of sight skipped only once drawn, at the height it was drawn at", () => {
  it("a day card's line, a Late card's line, a day of the Week's list: skipped only once marked drawn", () => {
    const day = cal("DayCard");
    expect(day).toMatch(/<ul class="lines" use:drawnOnce=\{\{ sel: "li\.line" \}\}>/);
    expect(day).toMatch(/\.lines > :global\(li\.line\) \{\s*contain-intrinsic-size: auto 56px;\s*\}\s*:global\(\.layouts\[data-far\]\) \.lines > :global\(li\.line\[data-drawn\]:not\(\[data-kept\]\)\) \{\s*content-visibility: auto;\s*\}/);
    // (The card's own skip, as at e4f1c2f; drawn even out of sight while its lines come a slice a
    // frame, so each slice is laid out in its own frame and marked, never all at once as it nears.)
    expect(day).toMatch(/\.card \{[^}]*content-visibility: auto;\s*contain-intrinsic-size: auto 150px;/);
    expect(day).toMatch(/class:filling=\{shown\.length < day\.lines\.length\}/);
    expect(day).toMatch(/\.card\.filling \{\s*content-visibility: visible;\s*\}/);
    const late = cal("LateList");
    expect(late).toMatch(/<ul class="lines" use:drawnOnce=\{\{ sel: "li\.line" \}\}>/);
    expect(late).toMatch(/:global\(\.layouts\[data-far\]\) \.late\.card \.lines > :global\(li\.line\[data-drawn\]:not\(\[data-kept\]\)\) \{\s*content-visibility: auto;\s*\}/);
    const week = cal("WeekView");
    // (A day is drawn empty first, its lines a slice later: marked once its lines are in.)
    expect(week).toMatch(/<div class="wlist" use:drawnOnce=\{\{ sel: "section\.day:has\(> \.body > \*\)", deep: true \}\}>/);
    expect(week).toMatch(/:global\(\.layouts\[data-far\]\) \.day:global\(\[data-drawn\]:not\(\[data-kept\]\)\) \{\s*content-visibility: auto;\s*\}/);
    // (Never a skip without the mark: a guess for a part never drawn is what made the view jump.)
    for (const s of [day.replace(/\.card \{[^}]*\}/, ""), late, week]) {
      const rules = [...s.matchAll(/([^{}]+)\{[^}]*content-visibility: auto;/g)].map((m) => m[1].trim());
      // (And only around a big change: at rest every part is drawn, for screen readers.)
      for (const r of rules) expect(r).toMatch(/^:global\(\.layouts\[data-far\]\) .*\[data-drawn\]:not\(\[data-kept\]\)\)$/);
    }
  });
  it("the place line on the same pixel in every line is kept by the line's own paint containment (the owner's call)", () => {
    expect(cal("AgendaRow")).toMatch(/\.line:not\(\.inline\) \{\s*contain: paint;/);
  });
});

describe("M1: drawnOnce (lib/drawnOnce.ts)", () => {
  // (A small stand-in for the page: elements with attributes, a ResizeObserver and a
  // MutationObserver driven by hand.)
  class Fake {
    attrs = new Map<string, string>();
    setAttribute(k: string, v: string) {
      this.attrs.set(k, v);
    }
    hasAttribute(k: string) {
      return this.attrs.has(k);
    }
  }
  const el = () => new Fake();
  let roCb: ((e: { target: Fake; contentRect: { width: number; height: number } }[]) => void) | null = null;
  const observed = new Set<Fake>();
  let moCb: ((c: { removedNodes: unknown[] }[]) => void) | null = null;
  let moOpts: MutationObserverInit | undefined;

  it("marks a part the first time it is laid out at a size, never while it has none (a layout out of sight); new parts too", async () => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(cb: typeof roCb) {
        roCb = cb;
      }
      observe(t: Fake) {
        observed.add(t);
      }
      unobserve(t: Fake) {
        observed.delete(t);
      }
    });
    vi.stubGlobal("MutationObserver", class {
      constructor(cb: typeof moCb) {
        moCb = cb;
      }
      observe(_n: unknown, o: MutationObserverInit) {
        moOpts = o;
      }
      disconnect() {}
    });
    vi.stubGlobal("Element", Fake);
    const { drawnOnce, DRAWN } = await import("./drawnOnce");
    const parts = [el(), el()];
    const node = { querySelectorAll: (sel: string) => (expect(sel).toBe(`li.line:not([${DRAWN}])`), parts.filter((p) => !p.hasAttribute(DRAWN))) };
    const act = drawnOnce(node as unknown as HTMLElement, { sel: "li.line" });
    expect(moOpts).toEqual({ childList: true, subtree: false });
    expect([...observed]).toEqual(parts);
    // (Laid out with no size: under `content-visibility: hidden`, waiting.)
    roCb!([{ target: parts[0], contentRect: { width: 0, height: 0 } }]);
    expect(parts[0].hasAttribute(DRAWN)).toBe(false);
    expect(observed.has(parts[0])).toBe(true);
    roCb!([{ target: parts[0], contentRect: { width: 300, height: 49 } }]);
    expect(parts[0].hasAttribute(DRAWN)).toBe(true);
    expect(observed.has(parts[0])).toBe(false);
    // (A slice comes: watched; one gone before it was drawn: let go of.)
    const more = el();
    parts.push(more);
    moCb!([{ removedNodes: [] }]);
    expect(observed.has(more)).toBe(true);
    const gone = parts.splice(1, 1)[0];
    moCb!([{ removedNodes: [gone] }]);
    expect(observed.has(gone)).toBe(false);
    expect(observed.has(parts[0])).toBe(false);
    act.destroy?.();
    expect(observed.size).toBe(0);
    vi.unstubAllGlobals();
  });
});

describe("M2: no fold where nobody follows it (lib/lineCrowd.ts `lineMoves`)", () => {
  const fold = vi.fn(() => () => ({ duration: 240 }));

  it("a layout catching up as it comes in a switch: its lines arrive as they are (`data-switch`)", async () => {
    fold.mockClear();
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const list = {};
    const asks = [line(list, "a", false, ["[data-switch]"]), line({}, "b", true, ["[data-switch]"])].map((n) => f(n, { duration: 240 }) as Ask);
    await settle();
    expect(asks.map((a) => a().duration)).toEqual([0, 0]);
    expect(fold).not.toHaveBeenCalled();
  });

  it("a held Late list catching up (its layout out of sight, or fading out) yields no motion", async () => {
    fold.mockClear();
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const off = f(line({}, "a", false, ["[data-off]"]), {}) as Ask;
    const going = f(line({}, "b", true, [".pane.going"]), {}) as Ask;
    const away = f(line({}, "c", false, ["[data-away]"]), {}) as Ask;
    await settle();
    expect([off(), going(), away()].map((m) => m.duration)).toEqual([0, 0, 0]);
    expect(fold).not.toHaveBeenCalled();
  });

  it("the Calendar sliding in (not settled) or out of sight: none; settled and in sight: the fold", async () => {
    fold.mockClear();
    for (const ui of [{ shown: true, settled: false }, { shown: false, settled: false }, { shown: false, settled: true }]) {
      const a = crowdFold(fold, FEW_FOLDS, ui)(line({}, "a"), {}) as Ask;
      await settle();
      expect(a().duration).toBe(0);
    }
    expect(fold).not.toHaveBeenCalled();
    const a = crowdFold(fold, FEW_FOLDS, calm)(line({}, "a"), {}) as Ask;
    await settle();
    expect(a().duration).toBe(240);
    expect(fold).toHaveBeenCalledTimes(1);
  });

  it("is decided as the motion is asked for (the switch marked by then), not as the line is made", async () => {
    const ui = { shown: true, settled: false };
    const a = crowdFold(fold, FEW_FOLDS, ui)(line({}, "a"), {}) as Ask;
    ui.settled = true;
    await settle();
    expect(a().duration).toBe(240);
  });

  it("the selector covers every place out of sight or switching; the Calendar's switch marks its layouts", () => {
    expect(STILL_SEL.split(", ").sort()).toEqual([".pane.going", "[data-away]", "[data-off]", "[data-switch]"]);
    expect(lineMoves(line({}, "a"))).toBe(true);
    expect(lineMoves(line({}, "a"), { shown: true, settled: false })).toBe(false);
    expect(cal("CalendarView")).toMatch(/<div class="layouts" data-switch=\{going \? "" : undefined\}/);
    expect(cal("AgendaRow")).toMatch(/const lineFold = crowdFold\(fold, FEW_FOLDS, calendarUi\);/);
  });
});

describe("L2: a line that stays on its day changes in place", () => {
  const fold = vi.fn(() => () => ({ duration: 240 }));

  it("going under one key and coming under another, same item, same day's list, same change: no motion for either", async () => {
    fold.mockClear();
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const day = {};
    const out = f(line(day, "rep", true), {}) as Ask;
    const inn = f(line(day, "rep", false), {}) as Ask;
    await settle();
    expect([out().duration, inn().duration]).toEqual([0, 0]);
    expect(fold).not.toHaveBeenCalled();
  });

  it("the one going, given no motion, leaves the page before the one coming asks: still a pair (read at the first ask)", async () => {
    fold.mockClear();
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const day = {};
    const going = line(day, "rep", true);
    const coming = line(day, "rep", false);
    const out = f(going, {}) as Ask;
    const inn = f(coming, {}) as Ask;
    await settle();
    expect(out().duration).toBe(0);
    // (Svelte ends a motion of 0 at once: the line is taken off the page.)
    (going as unknown as { parentElement: object | null }).parentElement = null;
    expect(inn().duration).toBe(0);
    expect(fold).not.toHaveBeenCalled();
  });

  it("a repeat carried: on each day in sight, the same (four days, eight lines: none fades nor folds)", async () => {
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const asks: Ask[] = [];
    for (let d = 0; d < 4; d++) {
      const day = {};
      asks.push(f(line(day, "rep", true), {}) as Ask, f(line(day, "rep", false), {}) as Ask);
    }
    await settle();
    expect(new Set(asks.map((a) => a().duration))).toEqual(new Set([0]));
  });

  it("moved to another day: it folds out of one and into the other, as before", async () => {
    fold.mockClear();
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const out = f(line({}, "x", true), {}) as Ask;
    const inn = f(line({}, "x", false), {}) as Ask;
    await settle();
    expect([out().duration, inn().duration]).toEqual([240, 240]);
  });

  it("another line of the same item staying in the list (a late repeat's other day), or another item: the fold, as before", async () => {
    fold.mockClear();
    const list = {};
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const a = f(line(list, "x", true), {}) as Ask;
    const b = f(line(list, "y", false), {}) as Ask;
    await settle();
    expect([a().duration, b().duration]).toEqual([240, 240]);
  });

  it("in a crowd (a fade), the pair that stays on its day neither fades", async () => {
    const f = crowdFold(fold, FEW_FOLDS, calm);
    const day = {};
    const pair = [f(line(day, "rep", true), {}) as Ask, f(line(day, "rep", false), {}) as Ask];
    const rest = Array.from({ length: FEW_FOLDS }, (_, i) => f(line({}, "o" + i), {}) as Ask);
    await settle();
    expect(pair.map((a) => a().duration)).toEqual([0, 0]);
    expect(new Set(rest.map((a) => a().duration))).toEqual(new Set([CROWD_FADE]));
  });
});

describe("L3: the reminder offered under a slip's words, never past the slip's edge", () => {
  it("its words in a part of their own; the offer never wider than the field", () => {
    const s = cal("LineEdit");
    // (Its time from lib/lineOffer, and onto a second line rather than cut, since the pre-release
    // fix round, L2: fixes2Calendar.test.ts.)
    expect(s).toMatch(/<Icon name="clock" size=\{12\} stroke=\{2\.2\} \/><span class="say">\{offeredTime\(found\.due, store\.now\)\}/);
    expect(s).toMatch(/\.offer \{[^}]*max-width: 100%;\s*min-width: 0;\s*overflow: hidden;/);
    expect(s).toMatch(/\.say \{\s*min-width: 0;\s*line-height: 16px;\s*overflow: hidden;\s*text-overflow: ellipsis;/);
    // (The clock never squeezed.)
    expect(s).toMatch(/\.offer > :global\(svg\) \{\s*flex-shrink: 0;/);
  });
});

describe("today's card a slice a frame (DayCard): it ends with all its lines, the NOW mark in place", () => {
  const ln = (k: number, at: number) => ({ key: `i${k}@${at}`, at }) as unknown as AgendaLine;
  it("from the lines it had to all of them, in order; the NOW mark where it is among all of them", () => {
    const now = 1000 + 50 * 60;
    const before = Array.from({ length: 5 }, (_, k) => ln(k, 1000 + k * 200));
    // (Move all brings a hundred to today, among those it had.)
    const after = [...before, ...Array.from({ length: 100 }, (_, k) => ln(100 + k, 1000 + k * 60 + 30))].sort((a, b) => a.at - b.at);
    let had = new Set(before.map((l) => l.key));
    let shown = linesIn(after, had, FIRST_LINES);
    expect(shown.length).toBe(before.length + FIRST_LINES);
    let frames = 0;
    while (shown.length < after.length) {
      had = new Set(shown.map((l) => l.key));
      shown = linesIn(after, had, SLICE_LINES);
      frames++;
      // (Each slice in time order, a subsequence of all of them.)
      expect(shown.every((l, i) => i === 0 || shown[i - 1].at <= l.at)).toBe(true);
    }
    expect(frames).toBe(Math.ceil((100 - FIRST_LINES) / SLICE_LINES));
    expect(shown).toBe(after);
    expect(nowAt(shown, now)).toBe(nowAt(after, now));
    expect(shown[nowAt(shown, now)].at).toBeGreaterThan(now);
    expect(shown[nowAt(shown, now) - 1].at).toBeLessThanOrEqual(now);
  });
});

describe("M1 and the screen readers' call: skipped only around a big change, drawn again once calm", () => {
  it("CalendarView arms the skip at a switch or the opening, and lets it go once every part is drawn again", () => {
    const v = cal("CalendarView");
    expect(v).toMatch(/data-far=\{far \? "" : undefined\} bind:this=\{layoutsEl\}/);
    // (Armed in the same update as the switch or the opening: the layout coming in is drawn skipping.)
    // (And at the closing, pre-release fix round L1: it sleeps skipped, so the next opening paints
    // only what is in sight and a warm-up out of sight lays out only what isn't skipped; made
    // closed, it starts skipped.)
    expect(v).toMatch(/if \(now\.layout === was\.layout && \(now\.shown === was\.shown \|\| !now\.shown\) && \(now\.open \|\| !was\.open\)\) return;\s*untrack\(\(\) => \{\s*far = true;\s*farRun\+\+;/);
    expect(v).toMatch(/const now = \{ layout: calendarUi\.layout, shown: calendarUi\.shown, open: store\.calendar\.open \};/);
    expect(v).toMatch(/let far = \$state\(untrack\(\(\) => !calendarUi\.shown\)\);/);
    // (Drawn back once settled, no switch under way; then the skip let go and the marks cleared.)
    expect(v).toMatch(/if \(!far \|\| !layoutsEl \|\| !calendarUi\.shown \|\| !calendarUi\.settled \|\| going\) return;/);
    expect(v).toMatch(/void drawBack\(root, stop\)\.then\(async \(done\) => \{\s*if \(!done \|\| stop\(\)\) return;\s*far = false;\s*await tick\(\);\s*if \(!stop\(\)\) clearKept\(root\);/);
  });

  it("drawBack: those in sight only marked, the skipped ones as many as each idle moment has time for, those waiting out of sight left; true once none is left", async () => {
    // (Pre-release fix round, calendar M1: by the idle time left, never a count; in sight read
    // from the part's first child, a part skipping its own content saying it is visible itself.)
    vi.resetModules();
    let clock = 0;
    const now = vi.spyOn(performance, "now").mockImplementation(() => clock);
    let calls = 0;
    /** Each idle moment: 50 ms from the clock as it is given. */
    vi.doMock("./calm", () => ({ calmMoment: async () => (calls++, { didTimeout: false, timeRemaining: ((end) => () => Math.max(0, end - clock))(clock + 50) }) }));
    const { drawBack, clearKept, DRAWN, KEPT, DRAW_BUDGET } = await import("./drawnOnce");
    type P = { attrs: Set<string>; off: boolean; isConnected: boolean; firstElementChild: { checkVisibility(): boolean } | null; offsetHeight: number; setAttribute(k: string): void; removeAttribute(k: string): void; closest(s: string): unknown; checkVisibility(): boolean };
    /** A part: in sight or skipped (its content says which; the part itself always says visible),
     * laid out again in `cost` ms (as its height is read). */
    const part = (seen: boolean, cost = 8, off = false): P => {
      let dirty = false;
      return {
        attrs: new Set([DRAWN]),
        off,
        isConnected: true,
        firstElementChild: { checkVisibility: () => seen },
        get offsetHeight() {
          if (dirty) clock += cost;
          dirty = false;
          return 40;
        },
        setAttribute(k) {
          this.attrs.add(k);
          if (k === KEPT && !seen) dirty = true;
        },
        removeAttribute(k) {
          this.attrs.delete(k);
        },
        closest(s) {
          return s === "[data-off]" && this.off ? {} : null;
        },
        checkVisibility: () => true,
      };
    };
    const parts = [...Array.from({ length: 5 }, () => part(true)), ...Array.from({ length: 30 }, () => part(false)), part(false, 8, true)];
    const root = {
      querySelectorAll: (sel: string) => (sel === `[${KEPT}]` ? parts.filter((p) => p.attrs.has(KEPT)) : (expect(sel).toBe(`[${DRAWN}]:not([${KEPT}])`), parts.filter((p) => !p.attrs.has(KEPT)))),
    } as unknown as Element;
    /** The idle moment each part was drawn again in. */
    const marks: number[] = [];
    const seen = new Set<P>();
    const per: number[] = [];
    for (const p of parts) {
      const set = p.setAttribute.bind(p);
      p.setAttribute = (k: string) => {
        set(k);
        if (k === KEPT && !seen.has(p)) {
          seen.add(p);
          marks.push(calls);
        }
      };
    }
    expect(await drawBack(root, () => false)).toBe(true);
    for (const m of marks) per[m] = (per[m] ?? 0) + 1;
    // (The five in sight, free, with the first moment's skipped ones; each moment's skipped ones
    // within its budget (8 ms each: 4 a moment), never all 30 at once.)
    expect(per[1]).toBe(5 + 4);
    expect(per.slice(2).every((n) => n <= 4)).toBe(true);
    expect(4 * 8).toBeLessThanOrEqual(DRAW_BUDGET);
    expect(parts.slice(0, 35).every((p) => p.attrs.has(KEPT))).toBe(true);
    // (Waiting out of sight in a layout not showing: left.)
    expect(parts[35].attrs.has(KEPT)).toBe(false);
    clearKept(root);
    expect(parts.some((p) => p.attrs.has(KEPT))).toBe(false);
    // (Stopped: a new big change came.)
    expect(await drawBack(root, () => true)).toBe(false);
    expect(parts.some((p) => p.attrs.has(KEPT))).toBe(false);
    // (One part longer than a whole moment: still one a moment, so it always ends.)
    const big = [part(false, 120), part(false, 120), part(false, 120)];
    const bigRoot = { querySelectorAll: (sel: string) => (sel === `[${KEPT}]` ? big.filter((p) => p.attrs.has(KEPT)) : big.filter((p) => !p.attrs.has(KEPT))) } as unknown as Element;
    calls = 0;
    expect(await drawBack(bigRoot, () => false)).toBe(true);
    expect(calls).toBe(4);
    now.mockRestore();
    vi.doUnmock("./calm");
  });

  it("drawBack with no idle time given (no requestIdleCallback): a few parts a moment", async () => {
    vi.resetModules();
    vi.doMock("./calm", () => ({ calmMoment: async () => null }));
    const { drawBack, DRAWN, KEPT, DRAW_PIECE } = await import("./drawnOnce");
    const parts = Array.from({ length: 10 }, () => ({ attrs: new Set([DRAWN]), isConnected: true, firstElementChild: { checkVisibility: () => false }, offsetHeight: 0, setAttribute(k: string) { this.attrs.add(k); }, closest: () => null }));
    let moments = 0;
    const root = { querySelectorAll: () => (moments++, parts.filter((p) => !p.attrs.has(KEPT))) } as unknown as Element;
    expect(await drawBack(root, () => false)).toBe(true);
    expect(moments).toBe(Math.ceil(10 / DRAW_PIECE) + 1);
    vi.doUnmock("./calm");
  });

  it("inSight: a part skipping its own content is out of sight (its first child says so), a part with nothing in it is free", async () => {
    const { inSight } = await import("./drawnOnce");
    const el = (kid: boolean | null) => ({ firstElementChild: kid === null ? null : { checkVisibility: () => kid }, checkVisibility: () => true }) as unknown as Element;
    expect(inSight(el(true))).toBe(true);
    expect(inSight(el(false))).toBe(false);
    expect(inSight(el(null))).toBe(true);
    // (No checkVisibility in this browser: drawn again by time, never taken as free.)
    expect(inSight({ firstElementChild: {} } as unknown as Element)).toBe(false);
  });
});
