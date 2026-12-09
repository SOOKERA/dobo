// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smooth round G9, the language switch's one long piece: what would take the new words for nothing
// gives them up first, in a task and a frame of its own, once the old words are out and before
// the new ones are written (`beforeNewWords`): the warm, closed Calendar is unmade then and made
// again out of sight in a calm moment (App.svelte).
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./calm", () => ({ calmMoment: () => new Promise(() => {}) }));

import { beforeNewWords, i18n, switchLanguage } from "./i18n.svelte";

afterEach(() => {
  vi.unstubAllGlobals();
});

const raw = import.meta.glob<string>(["/src/App.svelte"], { query: "?raw", import: "default", eager: true });

/** A page with a view and no words in sight: the switch's steps, counted. */
function page(log: string[]) {
  vi.stubGlobal("NodeFilter", { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 });
  vi.stubGlobal("Node", { TEXT_NODE: 3 });
  vi.stubGlobal("window", { innerWidth: 420, innerHeight: 900, matchMedia: () => ({ matches: false }), dispatchEvent: () => true });
  vi.stubGlobal("getComputedStyle", (e: { __f?: { css: Record<string, string> } }) => e.__f?.css ?? { display: "block", contentVisibility: "visible" });
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => setTimeout(() => (log.push("frame"), cb(0)), 0));
  vi.stubGlobal("document", {
    documentElement: { lang: "en" },
    querySelectorAll: () => [],
    createTreeWalker: () => ({ nextNode: () => null }),
  });
  const classes = new Set<string>();
  const scope = {
    getBoundingClientRect: () => ({ top: 0, bottom: 900, left: 0, right: 420, width: 420, height: 900 }),
    classList: { add: (c: string) => void classes.add(c), remove: (c: string) => void classes.delete(c) },
    contains: () => false,
    isConnected: true,
    closest: () => null,
  } as unknown as Element;
  return { scope, classes };
}

describe("what gives up its new words (beforeNewWords)", () => {
  it("is asked once the old words are out and before the new ones are written, in a task of its own; a frame follows what it gave up", async () => {
    const log: string[] = [];
    const { scope, classes } = page(log);
    i18n.system = "en";
    i18n.choice = "en";
    const seen: string[] = [];
    const stopA = beforeNewWords(() => (seen.push(`a:${i18n.lang}:${classes.has("lang-off")}`), log.push("a"), true));
    const stopB = beforeNewWords(() => (seen.push(`b:${i18n.lang}`), log.push("b"), false));
    await switchLanguage("fr", () => void log.push("apply"), scope);
    // (Asked while no words show, the language still the old one.)
    expect(seen).toEqual(["a:en:true", "b:en"]);
    expect(i18n.lang).toBe("fr");
    // (A frame after the one that gave something up; the new words after both.)
    const a = log.indexOf("a");
    const b = log.indexOf("b");
    expect(log.slice(a + 1, b).includes("frame")).toBe(true);
    expect(b).toBeLessThan(log.indexOf("apply"));
    stopA();
    stopB();
    // (No longer asked once stopped; never asked when the language stays the same.)
    seen.length = 0;
    await switchLanguage("en", () => {}, scope);
    expect(seen).toEqual([]);
    const stopC = beforeNewWords(() => (seen.push("c"), true));
    await switchLanguage("en", () => {}, scope);
    expect(seen).toEqual([]);
    stopC();
  });
});

describe("the warm, closed Calendar on a switch (App.svelte)", () => {
  const app = raw["/src/App.svelte"];
  const hook = /beforeNewWords\(\(\) => \{([\s\S]*?)\n    \}\),/.exec(app)?.[1] ?? "";
  it("is unmade then, only if it is made, closed and out of sight; its list counted as not drawn", () => {
    expect(app).toMatch(/\$effect\(\(\) =>\s*beforeNewWords\(/);
    expect(hook).toMatch(/if \(!calendarMade \|\| store\.calendar\.open \|\| calendarUi\.shown\) return false;/);
    expect(hook).toMatch(/calendarMade = false;\s*warming = false;\s*calendarUi\.drawn = false;/);
    expect(hook).toMatch(/return true;/);
  });
  it("is made again out of sight in a calm moment (as after the start), once the switch and its let-go are over, never over an opening", () => {
    expect(hook).toMatch(/calmMoment\(\(\) => calendarMade \|\| store\.calendar\.open, 45\)\.then\(\(\) => \{\s*if \(calendarMade \|\| store\.calendar\.open\) return;\s*if \(!languageAtRest\(\)\) return remake\(\);\s*(\/\/[^\n]*\s*)*calendarUi\.stale = false;\s*calendarMade = true;/);
    // (Made closed: it waits under the board, laid out once, out of reach: `warmCalendar`.)
    expect(app).toMatch(/if \(c && c !== calendarSeen\) \{\s*calendarSeen = c;\s*if \(!open\) warmCalendar\(c\);/);
    expect(app).toMatch(/\{#if calendarMade\}\s*<div class="place calendar-place looks"/);
  });
});

describe("the held board let go a few lines at a time (G9)", () => {
  /** A part of the board: its style writes and its layout reads logged. */
  function part(log: string[], name: string, h: number, kids: HTMLElement[] = [], drawn = true, top = 0) {
    const style: Record<string, string> = {};
    const target = {
      name,
      isConnected: true,
      // (Where it is on screen: read only once the board is let go with each note held.)
      getBoundingClientRect: () => {
        log.push(`place ${name}`);
        return { top, bottom: top + h, left: 0, right: 300, width: 300, height: h };
      },
      parentElement: { closest: () => null },
      firstElementChild: { checkVisibility: () => drawn },
      querySelectorAll: () => kids,
      get offsetHeight() {
        log.push(`layout ${name}`);
        return h;
      },
      __f: { css: { width: "300px", height: `${h}px`, boxSizing: "content-box" } },
    };
    return new Proxy(target, {
      get: (t, k) => (k === "style" ? new Proxy(style, { set: (o, key, v) => ((o[key as string] = v), log.push(`${name}.${String(key)}=${v}`), true) }) : Reflect.get(t, k, t)),
    }) as unknown as HTMLElement & { name: string };
  }
  let restSeen: boolean[] = [];
  async function run(slow: boolean, leave = false, again = false, calm = true) {
    vi.doMock("./calm", () => ({ calmMoment: () => (calm ? Promise.resolve(null) : new Promise(() => {})) }));
    vi.resetModules();
    const mod = await import("./i18n.svelte");
    const log: string[] = [];
    page(log);
    // (A slow computer: each job takes 5 ms, so a frame's 8 ms fits two.)
    let clock = 0;
    vi.stubGlobal("performance", { now: () => (slow ? (clock += 5) : clock) });
    const l1 = part(log, "l1", 30);
    const l2 = part(log, "l2", 30);
    // (The note reaches below the window: its last line is down there.)
    const l3 = part(log, "l3", 30, [], true, 1200);
    const n1 = part(log, "n1", 120, [l1, l2, l3], true, 300);
    // (A note skipped as far out of sight: reading the size of a line in it would lay it out.)
    const deep = {
      parentElement: { closest: () => null },
      style: {},
      get __f(): never {
        throw new Error("read inside a skipped note");
      },
    } as unknown as HTMLElement;
    const far = part(log, "far", 400, [deep], false, 2400);
    const board = Object.assign(part(log, "board", 2000), { querySelectorAll: () => [n1, far] });
    let leaving = false;
    const scope = {
      getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
      classList: { add: () => {}, remove: () => {} },
      contains: () => false,
      isConnected: true,
      // (On its way out, the view is `data-leaving`: lib/shield.ts.)
      closest: () => (leaving ? scope : null),
    } as unknown as Element;
    vi.stubGlobal("document", { documentElement: { lang: "en" }, createTreeWalker: () => ({ nextNode: () => null }), querySelectorAll: (sel: string) => (sel === "[data-lang-later]" ? [board] : []) });
    mod.i18n.system = "en";
    mod.i18n.choice = "en";
    const rest: boolean[] = [mod.languageAtRest()];
    await mod.switchLanguage("fr", () => void rest.push(mod.languageAtRest()), scope);
    // (Over, but the board not yet all let go.)
    rest.push(mod.languageAtRest());
    if (leave) leaving = true;
    if (again) {
      // (Another switch while the board is still let go: held again before its words, whatever
      // the last one held.)
      await new Promise((r) => setTimeout(r, 4));
      log.push("again");
      let heldThen = "";
      await mod.switchLanguage("en", () => void (heldThen = (board.style as unknown as Record<string, string>).contentVisibility), scope);
      log.push(`board held at the words: ${heldThen}`);
    }
    await new Promise((r) => setTimeout(r, 120));
    rest.push(mod.languageAtRest());
    restSeen = rest;
    mod.i18n.choice = "en";
    vi.doUnmock("./calm");
    return log.slice(log.indexOf("board.contentVisibility=hidden") + 1);
  }
  it("each note laid out with its lines held at their sizes (its own size kept), then its lines, then the note at its new size; a note skipped far out of sight is never read inside", async () => {
    const after = (await run(false)).filter((x) => x !== "frame");
    expect(after).toEqual([
      // (Held: the note and each of its lines at the size they had; the far note as a whole.)
      "n1.containIntrinsicSize=300px 120px",
      "n1.contentVisibility=hidden",
      "l1.containIntrinsicSize=300px 30px",
      "l1.contentVisibility=hidden",
      "l2.containIntrinsicSize=300px 30px",
      "l2.contentVisibility=hidden",
      "l3.containIntrinsicSize=300px 30px",
      "l3.contentVisibility=hidden",
      "far.containIntrinsicSize=300px 400px",
      "far.contentVisibility=hidden",
      "board.contain=",
      "board.containIntrinsicSize=",
      "board.contentVisibility=",
      // (The note drawn, its size kept: the board never places its notes again for it.)
      "n1.contentVisibility=",
      "n1.contain=size",
      "layout n1",
      "l1.contain=",
      "l1.containIntrinsicSize=",
      "l1.contentVisibility=",
      "layout l1",
      "l2.contain=",
      "l2.containIntrinsicSize=",
      "l2.contentVisibility=",
      "layout l2",
      "l3.contain=",
      "l3.containIntrinsicSize=",
      "l3.contentVisibility=",
      "layout l3",
      "n1.contain=",
      "n1.containIntrinsicSize=",
      "n1.contentVisibility=",
      "layout n1",
      "far.contain=",
      "far.containIntrinsicSize=",
      "far.contentVisibility=",
      "layout far",
    ]);
  });
  it("as many pieces as fit in a frame's time: on a slow computer, a few a frame", async () => {
    const after = await run(true);
    const lays = after.filter((x) => x.startsWith("layout") || x === "frame");
    // (Each frame: two pieces laid out at most, then the next frame.)
    const runs = lays
      .join(",")
      .split("frame")
      .map((s) => s.split(",").filter(Boolean).length)
      .filter((n) => n);
    expect(runs.length).toBeGreaterThan(2);
    expect(Math.max(...runs)).toBeLessThanOrEqual(2);
    expect(lays.filter((x) => x !== "frame")).toEqual(["layout n1", "layout l1", "layout l2", "layout l3", "layout n1", "layout far"]);
    // (At rest only before the switch and once all is let go: what waits for a calm moment after
    // a switch (the Calendar made again) never lands in the let-go's frames.)
    expect(restSeen).toEqual([true, false, false, true]);
  });
  /** Each part's last write of each property. */
  const lastOf = (after: string[]) => {
    const last = new Map<string, string>();
    for (const x of after) {
      const m = /^(\w+)\.(contentVisibility|containIntrinsicSize|contain)=(.*)$/.exec(x);
      if (m) last.set(`${m[1]}.${m[2]}`, m[3]);
    }
    return last;
  };
  it("the view leaving during the let-go: the notes in sight let go at once, lines included; the one below drawn as it nears, let go after", async () => {
    const after = await run(true, true);
    // (Cut short: not every piece was laid out on its own.)
    expect(after.filter((x) => x.startsWith("layout")).length).toBeLessThan(6);
    // (Nothing is left held: each part's last write clears it.)
    const last = lastOf(after);
    for (const n of ["board", "n1", "l1", "l2", "l3", "far"]) expect(last.get(`${n}.contentVisibility`) ?? "").toBe("");
    for (const v of last.values()) expect(v).toBe("");
  });
  it("the view leaving before the calm moment: only the board, the notes in sight and their lines in sight laid out as it leaves; the note and the line below kept at their size, `auto`, and let go a frame later (smoothness round, last fixes)", async () => {
    const after = await run(true, true, false, false);
    const leaving = after.slice(after.indexOf("place n1"));
    // (Each note held at its size first, the board let go, then where each one is.)
    expect(after.slice(0, after.indexOf("place n1"))).toEqual(expect.arrayContaining(["n1.contentVisibility=hidden", "far.contentVisibility=hidden", "board.contentVisibility="]));
    expect(after.indexOf("board.contentVisibility=")).toBeLessThan(after.indexOf("place n1"));
    // (In sight: let go whole, at once, nothing laid out on its own. Below: `auto`, its size kept.)
    const atOnce = leaving.slice(0, leaving.indexOf("frame"));
    expect(atOnce).toEqual(expect.arrayContaining(["n1.contentVisibility=", "l1.contentVisibility=", "l2.contentVisibility=", "l3.contentVisibility=auto", "far.contentVisibility=auto"]));
    expect(atOnce.includes("l3.contentVisibility=")).toBe(false);
    expect(atOnce.some((x) => x.startsWith("layout") || x.startsWith("far.containIntrinsicSize") || x.startsWith("l3.containIntrinsicSize"))).toBe(false);
    // (The line and the note below let go on their own in later frames, nothing in sight laid out
    // again; nothing left held.)
    expect(leaving.filter((x) => x.startsWith("layout"))).toEqual(["layout l3", "layout far"]);
    const last = lastOf(after);
    for (const v of last.values()) expect(v).toBe("");
    // (Over: nothing left waiting.)
    expect(restSeen[restSeen.length - 1]).toBe(true);
  });
  it("another switch while the board is still let go: the board held again before its words, and nothing left held after", async () => {
    const after = await run(true, false, true);
    expect(after.includes("again")).toBe(true);
    expect(after.includes("board held at the words: hidden")).toBe(true);
    const last = new Map<string, string>();
    for (const x of after) {
      const m = /^(\w+)\.(contentVisibility|containIntrinsicSize|contain)=(.*)$/.exec(x);
      if (m) last.set(`${m[1]}.${m[2]}`, m[3]);
    }
    for (const v of last.values()) expect(v).toBe("");
  });
});

describe("the Calendar's opening after a switch (App.svelte `noteSeen`)", () => {
  it("never reads the place of a note skipped far below the view: after a switch each would be laid out in its new words", () => {
    const app = raw["/src/App.svelte"];
    const seen = /function noteSeen\([\s\S]*?\n  \}/.exec(app)?.[0] ?? "";
    expect(seen).toMatch(/querySelectorAll<HTMLElement>\("\[data-drop-note\]"\)\]\.filter\(\(el\) => el\.checkVisibility\?\.\(\{ contentVisibilityAuto: true \} as CheckVisibilityOptions\) !== false\)\.map\(/);
  });
});
