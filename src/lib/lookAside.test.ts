// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Smooth round, G7 (looks): a change of look and its crossfade restyle only what can be seen;
// the parts out of sight are set aside for it and let back in after, exactly as they were
// (lib/lookAside.ts, S16).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BIG,
  FIRST_BATCH,
  LOOK_INTO,
  NEAR,
  ROOM,
  WORTH,
  asideCount,
  asideHeld,
  batches,
  canSetAside,
  contentSize,
  distance,
  findAside,
  howFar,
  inBox,
  marginsThrough,
  nextBudget,
  outOfSight,
  ownStyle,
  pastEdge,
  read,
  resetAsideForTests,
  same,
  pageInPlace,
  setAside,
  worth,
  type Box,
  type Part,
  type Read,
  type Styled,
} from "./lookAside";

const SRC = import.meta.glob<string>("/src/lib/look.svelte.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});

const W = 420;
const H = 900;
const box = (top: number, height: number, left = 0, width = 300): Box => ({
  top,
  bottom: top + height,
  left,
  right: left + width,
  width,
  height,
});

// ---- A page small enough to follow ----

const HTML = "http://www.w3.org/1999/xhtml";
type Css = Partial<Styled>;
const BLOCK: Styled = {
  display: "block",
  position: "static",
  contentVisibility: "visible",
  overflowX: "visible",
  overflowY: "visible",
  paddingLeft: "0px",
  paddingRight: "0px",
  paddingTop: "0px",
  paddingBottom: "0px",
  borderLeftWidth: "0px",
  borderRightWidth: "0px",
  borderTopWidth: "0px",
  borderBottomWidth: "0px",
  marginTop: "0px",
  marginBottom: "0px",
};

class Style {
  props = new Map<string, string>();
  getPropertyValue(p: string) {
    return this.props.get(p) ?? "";
  }
  setProperty(p: string, v: string) {
    this.props.set(p, v);
  }
  removeProperty(p: string) {
    const v = this.getPropertyValue(p);
    this.props.delete(p);
    return v;
  }
  get length() {
    return this.props.size;
  }
  item(i: number) {
    return [...this.props.keys()][i] ?? "";
  }
}

/** How far the page's scroller has scrolled (`El.scrolls`: inside it), and a move of the whole
 * page (a panel sliding). */
const page$ = { scrolled: 0, shifted: 0 };

class El implements Part {
  kids: El[] = [];
  parent: El | null = null;
  style = new Style();
  css: Styled;
  namespaceURI = HTML;
  tagName = "DIV";
  isConnected = true;
  scrollHeight = 0;
  clientHeight = 0;
  scrollWidth = 0;
  clientWidth = 0;
  currentCSSZoom = 1;
  /** Where it moves once set aside (a box that doesn't keep its place). */
  movesTo: Box | null = null;
  /** Its size once set aside, off by this much (the browser's rounding). */
  off = 0;
  /** Inside the scroller (moves with its scroll); `scroller`: the scroller itself. */
  inScroll = false;
  scroller = false;
  get scrollTop() {
    return this.scroller ? page$.scrolled : 0;
  }
  scrollLeft = 0;
  rectReads = 0;
  constructor(
    public rect: Box,
    css: Css = {},
    public className = "",
  ) {
    this.css = { ...BLOCK, ...css };
  }
  add(...kids: El[]) {
    for (const k of kids) {
      k.parent = this;
      this.kids.push(k);
    }
    return this;
  }
  get firstElementChild() {
    return this.kids[0] ?? null;
  }
  get lastElementChild() {
    return this.kids[this.kids.length - 1] ?? null;
  }
  get nextElementSibling(): El | null {
    if (!this.parent) return null;
    return this.parent.kids[this.parent.kids.indexOf(this) + 1] ?? null;
  }
  get parentElement() {
    return this.parent;
  }
  getBoundingClientRect(): Box {
    this.rectReads++;
    const r = this.placed();
    const dy = page$.shifted - (this.inScroll ? page$.scrolled : 0);
    return dy ? { ...r, top: r.top + dy, bottom: r.bottom + dy } : r;
  }
  private placed(): Box {
    const aside = this.style.getPropertyValue("content-visibility");
    if (aside && this.movesTo) return this.movesTo;
    if (aside && this.off) {
      // (Given a size `off` short, until the check gives it the difference.)
      const m = /auto ([\d.]+)px auto ([\d.]+)px/.exec(this.style.getPropertyValue("contain-intrinsic-size"));
      const given = (m ? +m[2] : this.rect.height) - this.off;
      return { ...this.rect, height: given, bottom: this.rect.top + given };
    }
    return this.rect;
  }
  getElementsByTagName() {
    let n = 0;
    const walk = (e: El) => {
      for (const k of e.kids) {
        n++;
        walk(k);
      }
    };
    walk(this);
    return { length: n };
  }
  contains(other: unknown): boolean {
    if (other === this) return true;
    return this.kids.some((k) => k.contains(other));
  }
}
const leaf = () => new El(box(0, 0, 0, 0));
/** A line: a box with a few parts inside, two levels down. */
const line = (top: number, h = 30, css: Css = {}, cls = "line") => new El(box(top, h), css, cls).add(new El(box(top, h)).add(leaf(), leaf()), leaf());
const css = (el: Part) => (el as El).css;

// ---- The rules, alone ----

describe("what counts as out of sight (S16)", () => {
  it("wholly out of the window, by the room around it", () => {
    expect(outOfSight(box(H + ROOM + 1, 30), W, H)).toBe(true);
    expect(outOfSight(box(H + ROOM - 1, 30), W, H)).toBe(false);
    expect(outOfSight(box(-30 - ROOM - 1, 30), W, H)).toBe(true);
    expect(outOfSight(box(100, 30, W + ROOM + 1), W, H)).toBe(true);
    expect(outOfSight(box(H - 10, 40), W, H)).toBe(false);
    expect(pastEdge(box(H - 10, 40), W, H)).toBe(true);
    expect(pastEdge(box(10, 40), W, H)).toBe(false);
  });
  it("how far it is (the nearest are let back in first)", () => {
    expect(distance(box(H + 100, 30), W, H)).toBe(100);
    expect(distance(box(-130, 30), W, H)).toBe(100);
    expect(distance(box(10, 30), W, H)).toBe(0);
  });
  it("`hidden` within a screen, `auto` further", () => {
    expect(NEAR).toBe(1);
    expect(howFar(100, H)).toBe("hidden");
    expect(howFar(H * NEAR + 1, H)).toBe("auto");
  });
});

describe("which boxes can be set aside", () => {
  const r = (c: Css): Read => read({ ...BLOCK, ...c });
  it("blocks, flex and grid boxes, list items", () => {
    for (const display of ["block", "flex", "grid", "list-item", "flow-root"]) expect(canSetAside(r({ display }))).toBe(true);
  });
  it("not inline ones, table parts, sticky or fixed ones, scroll boxes, or one already skipped", () => {
    for (const display of ["inline", "inline-block", "inline-flex", "contents", "table-row", "table-cell"]) expect(canSetAside(r({ display }))).toBe(false);
    expect(canSetAside(r({ position: "sticky" }))).toBe(false);
    expect(canSetAside(r({ position: "fixed" }))).toBe(false);
    expect(canSetAside(r({ position: "absolute" }))).toBe(true);
    expect(canSetAside(r({ overflowY: "auto" }))).toBe(false);
    expect(canSetAside(r({ overflowX: "hidden" }))).toBe(false);
    expect(canSetAside(r({ contentVisibility: "auto" }))).toBe(false);
    expect(canSetAside(r({ contentVisibility: "hidden" }))).toBe(false);
  });
  it("not a block a child's margin reaches out through (it would hold it in)", () => {
    const kid = r({ marginTop: "8px" });
    const flat = r({});
    expect(marginsThrough(r({}), kid, flat)).toBe(true);
    expect(marginsThrough(r({}), flat, r({ marginBottom: "4px" }))).toBe(true);
    // (A padding or a border between them, or a flex or grid box: the margin stays inside.)
    expect(marginsThrough(r({ paddingTop: "1px" }), kid, flat)).toBe(false);
    expect(marginsThrough(r({ borderTopWidth: "1px" }), kid, flat)).toBe(false);
    expect(marginsThrough(r({ display: "flex" }), kid, flat)).toBe(false);
    expect(marginsThrough(r({}), flat, flat)).toBe(false);
  });
  it("worth it: something two levels down, or several parts", () => {
    expect(worth(line(0))).toBe(true);
    expect(worth(new El(box(0, 10)).add(leaf()))).toBe(false);
    expect(worth(new El(box(0, 10)).add(...Array.from({ length: WORTH }, leaf)))).toBe(true);
    expect(worth(new El(box(0, 10)).add(...Array.from({ length: WORTH - 1 }, leaf)))).toBe(false);
  });
});

describe("a part set aside keeps its size exactly", () => {
  const r = (c: Css): Read => read({ ...BLOCK, ...c });
  it("its content box from its box on screen, to the 64th of a pixel", () => {
    // (36.78125: what the computed height would round to 36.7812.)
    expect(contentSize(r({}), box(0, 36.78125, 0, 210.40625))).toEqual({
      w: 210.40625,
      h: 36.78125,
    });
    expect(
      contentSize(
        r({
          paddingTop: "4px",
          paddingBottom: "6px",
          borderLeftWidth: "1px",
          borderRightWidth: "1px",
        }),
        box(0, 50.5, 0, 300),
      ),
    ).toEqual({ w: 298, h: 40.5 });
  });
  it("zoomed: in its own units, a hair over (the browser cuts to its 64ths)", () => {
    const { h } = contentSize(r({}), box(0, 46), 1.15);
    expect(h * 1.15).toBeGreaterThan(46);
    expect(h * 1.15).toBeLessThan(46 + 1 / 64);
  });
  it("`same` is to a hundredth of a pixel", () => {
    expect(same(box(10, 30), box(10.005, 30))).toBe(true);
    expect(same(box(10, 30), box(10.02, 30))).toBe(false);
    expect(same(box(10, 30), box(10, 30.0156))).toBe(false);
  });
});

describe("letting them back in", () => {
  it("nearest first, about a budget a batch, a big one alone", () => {
    const parts = [
      { n: 10, d: 500 },
      { n: 10, d: 50 },
      { n: 300, d: 100 },
      { n: 10, d: 60 },
    ];
    expect(batches(parts, 50)).toEqual([
      [
        { n: 10, d: 50 },
        { n: 10, d: 60 },
      ],
      [{ n: 300, d: 100 }],
      [{ n: 10, d: 500 }],
    ]);
  });
  it("the next batch: what the last one says fits", () => {
    // (Half of what fits in the idle moment: drawing it on screen comes after.)
    expect(nextBudget(100, 4)).toBe(125);
    expect(nextBudget(1000, 1)).toBe(250);
    expect(nextBudget(10, 50)).toBe(40);
    expect(FIRST_BATCH).toBeLessThanOrEqual(250);
  });
});

// ---- The walk ----

describe("finding the parts out of sight", () => {
  function page() {
    const body = new El(box(0, H, 0, W));
    const app = new El(box(0, H, 0, W));
    // A tall list reaching below the window: its lines below are found.
    const list = new El(box(100, 2000), {}, "list");
    const lines = Array.from({ length: 50 }, (_, i) => line(100 + i * 40));
    list.add(...lines);
    // A small box in sight: never looked into.
    const button = new El(box(10, 30), {}, "button").add(new El(box(5000, 30)).add(leaf(), leaf()));
    body.add(app.add(list, button));
    return { body, app, list, lines, button };
  }
  it("the lines below the window, not those in sight nor the one at its edge", () => {
    const { body, lines } = page();
    const found = findAside(body, W, H, css, null).map((f) => f.el);
    const firstOut = lines.findIndex((l) => l.rect.top > H + ROOM);
    expect(found).toEqual(lines.slice(firstOut));
    expect(lines[firstOut - 1].rect.top).toBeLessThanOrEqual(H + ROOM);
  });
  it("a small box wholly in sight isn't looked into", () => {
    const { body, button } = page();
    findAside(body, W, H, css, null);
    expect(button.kids[0].rectReads).toBe(0);
  });
  it("a box in sight that scrolls is looked into, however small", () => {
    const body = new El(box(0, H, 0, W));
    const scroller = new El(box(0, LOOK_INTO - 10));
    scroller.scrollHeight = 3000;
    scroller.clientHeight = LOOK_INTO - 10;
    const far = line(2000);
    body.add(scroller.add(far));
    expect(findAside(body, W, H, css, null).map((f) => f.el)).toEqual([far]);
  });
  it("not the one holding the keyboard; not one already skipped, nor anything in it", () => {
    const { body, lines } = page();
    const last = lines[lines.length - 1];
    const skipped = lines[lines.length - 2];
    skipped.css = { ...BLOCK, contentVisibility: "auto" };
    const found = findAside(body, W, H, css, last.kids[0]).map((f) => f.el);
    expect(found).not.toContain(last);
    expect(found).not.toContain(skipped);
    expect(skipped.kids[0].rectReads).toBe(0);
  });
  it("a block whose child's margin reaches out through it: its children instead", () => {
    const body = new El(box(0, H, 0, W));
    const group = new El(box(2000, 300), {}, "group");
    const a = line(2000, 30, { marginTop: "6px" });
    const b = line(2040);
    body.add(group.add(a, b));
    const found = findAside(body, W, H, css, null).map((f) => f.el);
    expect(new Set(found)).toEqual(new Set([a, b]));
  });
  it("a big part: its pieces, each let back in on its own", () => {
    const body = new El(box(0, H, 0, W));
    const big = new El(box(2000, 3000), {}, "page");
    const pieces = Array.from({ length: Math.ceil(BIG / 4) + 2 }, (_, i) => line(2000 + i * 30));
    body.add(big.add(...pieces));
    const found = findAside(body, W, H, css, null).map((f) => f.el);
    expect(found).not.toContain(big);
    expect(found.length).toBe(pieces.length);
  });
  it("a kind keyed on what an element's own style says of the box only: notes each with their own `transform` are one kind (smoothness round, last fixes)", () => {
    const st = (props: Record<string, string>) => {
      const x = new Style();
      for (const [k, v] of Object.entries(props)) x.setProperty(k, v);
      return x;
    };
    expect(ownStyle(st({}))).toBe("");
    expect(ownStyle(st({ transform: "translate(0px, 10px)", width: "300px", "--far-h": "40px" }))).toBe("");
    expect(ownStyle(st({ transform: "translate(0px, 10px)", "content-visibility": "auto" }))).toBe("content-visibility:auto;");
    for (const p of ["display", "position", "overflow-y", "padding-top", "margin-bottom", "border-left-width"]) expect(ownStyle(st({ [p]: "1px" }))).toBe(`${p}:1px;`);
    // (The walk: forty notes far below, each placed by its own transform, styles read as one kind.)
    const body = new El(box(0, H, 0, W));
    const board = new El(box(0, 6000), {}, "board");
    const slots = Array.from({ length: 40 }, (_, i) => {
      const slot = new El(box(2000 + i * 100, 90), { position: "absolute" }, "slot");
      slot.style.setProperty("transform", `translate(0px, ${2000 + i * 100}px)`);
      return slot.add(line(2000 + i * 100, 90));
    });
    body.add(board.add(...slots));
    let reads = 0;
    const found = findAside(body, W, H, (el) => (reads++, css(el)), null);
    expect(new Set(found.map((f) => f.el))).toEqual(new Set(slots));
    // (One look a slot at whether it is skipped already; its kind, and its first and last
    // parts' kind, read once.)
    expect(reads).toBeLessThan(40 + 6);
  });
  it("styles read once per kind of element (the lines of a note are alike)", () => {
    const { body } = page();
    let reads = 0;
    const found = findAside(body, W, H, (el) => (reads++, css(el)), null);
    // (The line kind, its first and last parts' kind, then one look a line at whether it is
    // skipped already: not 3 full reads a line.)
    expect(found.length).toBeGreaterThan(20);
    expect(reads).toBeLessThan(found.length + 6);
  });
});

// ---- Setting aside, the check, letting back in ----

describe("setting aside for a change of look", () => {
  let idle: (() => void)[] = [];
  const target = new EventTarget();
  beforeEach(() => {
    resetAsideForTests();
    page$.scrolled = page$.shifted = 0;
    idle = [];
    vi.stubGlobal("window", {
      innerWidth: W,
      innerHeight: H,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
    });
    vi.stubGlobal("document", { activeElement: null });
    vi.stubGlobal("getComputedStyle", (el: El) => el.css);
    vi.stubGlobal("requestIdleCallback", (f: (d: IdleDeadline) => void) => idle.push(() => f({ didTimeout: false, timeRemaining: () => 40 } as IdleDeadline)));
  });
  afterEach(() => {
    resetAsideForTests();
    vi.unstubAllGlobals();
  });
  const runIdle = () => {
    for (let i = 0; i < 100 && idle.length; i++) idle.shift()!();
  };
  function page() {
    const body = new El(box(0, H, 0, W));
    const list = new El(box(100, 4000), {}, "list");
    const lines = Array.from({ length: 100 }, (_, i) => line(100 + i * 40));
    body.add(list.add(...lines));
    return { body, list, lines };
  }
  const cv = (e: El) => e.style.getPropertyValue("content-visibility");

  it("each part out of sight gets its own size; near ones `hidden`, far ones `auto`", () => {
    const { body, lines } = page();
    const turn = setAside(body);
    const out = lines.filter((l) => cv(l));
    expect(out.length).toBeGreaterThan(50);
    expect(lines.filter((l) => l.rect.top <= H + ROOM).every((l) => !cv(l))).toBe(true);
    for (const l of out) {
      expect(l.style.getPropertyValue("contain-intrinsic-size")).toBe(`auto 300px auto 30px`);
      expect(cv(l)).toBe(howFar(distance(l.rect, W, H), H));
    }
    expect(out.some((l) => cv(l) === "hidden") && out.some((l) => cv(l) === "auto")).toBe(true);
    expect(asideHeld()).toBe(true);
    turn.check();
    expect(asideCount()).toBe(out.length);
    turn.release();
    expect(asideHeld()).toBe(false);
  });

  it("let back in after the change, in idle moments, nearest first: the page as it was", () => {
    const { body, lines } = page();
    lines[80].style.setProperty("contain-intrinsic-size", "auto 1px auto 2px");
    const turn = setAside(body);
    turn.check();
    // (Nothing let back in while the change is being made.)
    runIdle();
    expect(asideCount()).toBeGreaterThan(0);
    turn.release();
    // The first batch: the nearest ones.
    idle.shift()!();
    const back = lines.filter((l) => l.rect.top > H + ROOM && !cv(l));
    expect(back.length).toBeGreaterThan(0);
    expect(Math.max(...back.map((l) => l.rect.top))).toBeLessThan(Math.min(...lines.filter((l) => cv(l)).map((l) => l.rect.top)));
    runIdle();
    expect(asideCount()).toBe(0);
    expect(lines.every((l) => !cv(l))).toBe(true);
    // (What was written there before comes back.)
    expect(lines[80].style.getPropertyValue("contain-intrinsic-size")).toBe("auto 1px auto 2px");
    expect(lines.filter((l) => l !== lines[80]).every((l) => !l.style.getPropertyValue("contain-intrinsic-size"))).toBe(true);
  });

  it("not let back in while something moves on screen: after it", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let moving = true;
    vi.stubGlobal("document", { activeElement: null, getAnimations: () => (moving ? [{ playState: "running", effect: { getComputedTiming: () => ({ endTime: 300 }) } }] : [{ playState: "running", effect: { getComputedTiming: () => ({ endTime: Infinity }) } }]) });
    const { body } = page();
    const turn = setAside(body);
    turn.check();
    turn.release();
    const n = asideCount();
    runIdle();
    vi.advanceTimersByTime(500);
    runIdle();
    expect(asideCount()).toBe(n);
    // (A looping one doesn't count.)
    moving = false;
    vi.advanceTimersByTime(200);
    runIdle();
    expect(asideCount()).toBe(0);
    vi.useRealTimers();
  });

  it("what someone else wrote there meanwhile stays", () => {
    const { body, lines } = page();
    const turn = setAside(body);
    turn.check();
    const l = lines[90];
    l.style.setProperty("content-visibility", "visible");
    l.style.setProperty("contain-intrinsic-size", "auto 10px auto 20px");
    turn.release();
    runIdle();
    expect(cv(l)).toBe("visible");
    expect(l.style.getPropertyValue("contain-intrinsic-size")).toBe("auto 10px auto 20px");
  });

  it("turns that overlap: let back in after the last one", () => {
    const { body } = page();
    const a = setAside(body);
    const b = setAside(body);
    a.release();
    runIdle();
    expect(asideCount()).toBeGreaterThan(0);
    b.release();
    runIdle();
    expect(asideCount()).toBe(0);
  });

  it("a part that moves when set aside is put back, with the ones beside it, and never set aside again", () => {
    const { body, lines } = page();
    const bad = lines[60];
    bad.movesTo = {
      ...bad.rect,
      top: bad.rect.top - 4,
      bottom: bad.rect.bottom - 4,
    };
    const turn = setAside(body);
    turn.check();
    expect(cv(bad)).toBe("");
    // (Its neighbours, under the same box, are put back too: the box around them was looked at.)
    turn.release();
    runIdle();
    const again = setAside(body);
    expect(cv(bad)).toBe("");
    expect(lines.filter((l) => cv(l)).length).toBeGreaterThan(0);
    again.check();
    again.release();
    runIdle();
  });

  it("where each part sits is measured in the box around it: `inBox`", () => {
    // (Its offset in the box around it, what that box has scrolled added back, and its size.)
    expect(inBox(box(130, 30), box(100, 400), { top: 50, left: 0 })).toEqual({ ...box(80, 30) });
    // (A scroll moves the part on screen, not in its box.)
    expect(same(inBox(box(130 - 40, 30), box(100, 400), { top: 90, left: 0 }), inBox(box(130, 30), box(100, 400), { top: 50, left: 0 }))).toBe(true);
    // (Everything moved together: the same.)
    expect(same(inBox(box(160, 30), box(130, 400)), inBox(box(130, 30), box(100, 400)))).toBe(true);
    // (A part moved in its box, or a size changed: not the same.)
    expect(same(inBox(box(134, 30), box(100, 400)), inBox(box(130, 30), box(100, 400)))).toBe(false);
    expect(same(inBox(box(130, 31), box(100, 400)), inBox(box(130, 30), box(100, 400)))).toBe(false);
    expect(inBox(box(130, 30), null)).toEqual(box(130, 30));
  });

  /** A page that scrolls: a scroller in the window, a long list in it. */
  function scrolling() {
    const body = new El(box(0, H, 0, W));
    const scroller = new El(box(0, H, 0, W), {}, "scroll");
    scroller.scroller = true;
    scroller.scrollHeight = 5000;
    scroller.clientHeight = H;
    const list = new El(box(100, 4000), {}, "list");
    list.inScroll = true;
    const lines = Array.from({ length: 100 }, (_, i) => {
      const l = line(100 + i * 40);
      l.inScroll = true;
      return l;
    });
    body.add(scroller.add(list.add(...lines)));
    return { body, lines };
  }

  it("a scroll under way between setting aside and the check moves nothing: every part kept, and set aside again the next time (looks M1, L4)", () => {
    const { body, lines } = scrolling();
    const turn = setAside(body);
    const n = lines.filter((l) => cv(l)).length;
    expect(n).toBeGreaterThan(50);
    // (The board scrolls smoothly as the change is asked for: 40 px by the check.)
    page$.scrolled = 40;
    turn.check();
    expect(asideCount()).toBe(n);
    expect(lines.filter((l) => cv(l)).length).toBe(n);
    turn.release();
    runIdle();
    expect(asideCount()).toBe(0);
    // (None marked: the next change sets as many aside.)
    const again = setAside(body);
    expect(lines.filter((l) => cv(l)).length).toBeGreaterThan(50);
    again.check();
    again.release();
    runIdle();
  });

  it("the whole page moving as one (a panel sliding, a transform) moves nothing either", () => {
    const { body, lines } = page();
    const turn = setAside(body);
    const n = asideCount();
    page$.shifted = 30;
    turn.check();
    expect(asideCount()).toBe(n);
    expect(lines.filter((l) => cv(l)).length).toBe(n);
    turn.release();
    runIdle();
  });

  it("only the part that moved is never set aside again; those beside it, under a box that moved, come back the next time", () => {
    const body = new El(box(0, H, 0, W));
    // (A box reaching below the window, whose size follows a part: set aside, that part makes the
    // box grow.)
    const group = new El(box(800, 1600), {}, "group");
    const bad = line(2000, 30);
    const others = Array.from({ length: 5 }, (_, i) => line(2040 + i * 40));
    bad.movesTo = { ...bad.rect, height: 34, bottom: bad.rect.top + 34 };
    bad.off = 0;
    group.add(bad, ...others);
    const grows = { ...group.rect, height: 404, bottom: group.rect.bottom + 4 };
    group.getBoundingClientRect = () => (cv(bad) ? grows : group.rect);
    body.add(group);
    const turn = setAside(body);
    turn.check();
    // (All put back for this change: the box around them moved.)
    expect([bad, ...others].every((l) => !cv(l))).toBe(true);
    turn.release();
    runIdle();
    const again = setAside(body);
    expect(cv(bad)).toBe("");
    expect(others.every((l) => cv(l))).toBe(true);
    again.check();
    expect(others.every((l) => cv(l))).toBe(true);
    again.release();
    runIdle();
  });

  it("a size a 64th off (zoomed) is given the difference", () => {
    const { body, lines } = page();
    const l = lines[70];
    l.off = 1 / 64;
    const turn = setAside(body);
    turn.check();
    expect(cv(l)).not.toBe("");
    expect(same(l.getBoundingClientRect(), l.rect)).toBe(true);
    turn.release();
  });

  it("never in the way of the change: a page that can't be read sets nothing aside", () => {
    const { body, lines } = page();
    vi.stubGlobal("getComputedStyle", () => {
      throw new Error("no style");
    });
    const turn = setAside(body);
    expect(lines.every((l) => !cv(l))).toBe(true);
    turn.check();
    turn.release();
    expect(asideHeld()).toBe(false);
  });

  it("never in the way of the change: a check that fails puts everything back", () => {
    const { body, lines } = page();
    const turn = setAside(body);
    expect(lines.some((l) => cv(l))).toBe(true);
    lines[70].getBoundingClientRect = () => {
      throw new Error("gone");
    };
    turn.check();
    expect(lines.every((l) => !cv(l))).toBe(true);
    expect(asideCount()).toBe(0);
    turn.release();
  });

  it("a wheel wakes every `hidden` part, above the window and below it alike: the scroll after it woke them anyway (looks L5)", () => {
    const { body, lines } = scrolling();
    // (Scrolled down the list: parts above the window and below it.)
    for (const l of lines) l.rect = { ...l.rect, top: l.rect.top - 1800, bottom: l.rect.bottom - 1800 };
    const turn = setAside(body);
    turn.check();
    const above = lines.filter((l) => cv(l) === "hidden" && l.rect.bottom < 0);
    const below = lines.filter((l) => cv(l) === "hidden" && l.rect.top > H);
    expect(above.length).toBeGreaterThan(0);
    expect(below.length).toBeGreaterThan(0);
    target.dispatchEvent(Object.assign(new Event("wheel"), { deltaY: 120, deltaX: 0 }));
    expect([...above, ...below].every((l) => cv(l) === "auto")).toBe(true);
    turn.release();
    runIdle();
    expect(lines.every((l) => !cv(l))).toBe(true);
  });

  it("scrolled far in one frame, what comes within a screen and a half of the window is put back in that frame, before it is drawn; the rest stays aside", () => {
    let frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    const frame = () => {
      const now = frames;
      frames = [];
      for (const f of now) f();
    };
    const { body, lines } = page();
    const turn = setAside(body);
    turn.check();
    turn.release();
    const move = (by: number) => {
      for (const l of lines) l.rect = { ...l.rect, top: l.rect.top - by, bottom: l.rect.bottom - by };
    };
    // (A key first, its scroll in the next frames.)
    target.dispatchEvent(new Event("keydown"));
    frame();
    expect(cv(lines[99])).toBe("auto");
    move(2600);
    frame();
    const near = lines.filter((l) => distance(l.rect, W, H) < H * 1.5);
    expect(near).toContain(lines[99]);
    expect(near.every((l) => !cv(l))).toBe(true);
    expect(lines.some((l) => cv(l) === "auto")).toBe(false);
    // (Back up, past what was put back: nothing left to look at.)
    for (let i = 0; i < 20; i++) frame();
    expect(frames).toHaveLength(0);
    runIdle();
  });

  it("the first sign of a move turns every `hidden` part into `auto`", () => {
    const { body, lines } = page();
    const turn = setAside(body);
    turn.check();
    expect(lines.some((l) => cv(l) === "hidden")).toBe(true);
    target.dispatchEvent(new Event("wheel"));
    expect(lines.some((l) => cv(l) === "hidden")).toBe(false);
    expect(lines.filter((l) => cv(l) === "auto").length).toBe(asideCount());
    turn.release();
    runIdle();
    expect(lines.every((l) => !cv(l))).toBe(true);
  });
  // ---- Breakage fix round, looks H1 and L4 ----

  it("the page not where it shows yet (the docked panel waiting off the window for its slide): nothing set aside (looks H1)", () => {
    // (The whole panel off the window to the right: every part of it \"out of sight\".)
    const body = new El(box(0, H, 0, W));
    const shell = new El(box(0, H - 24, W + 24, W - 24), {}, "shell");
    const parts = Array.from({ length: 6 }, (_, i) => line(20 + i * 60, 30, {}, "line").add());
    for (const p of parts) p.rect = { ...p.rect, left: W + 36, right: W + 336 };
    body.add(shell.add(...parts));
    pageInPlace(false);
    const turn = setAside(body);
    expect(parts.every((p) => !cv(p))).toBe(true);
    expect(asideCount()).toBe(0);
    turn.check();
    turn.release();
    expect(asideHeld()).toBe(false);
    // (Shown: a change sets them aside again, as before.)
    pageInPlace(true);
    const again = setAside(body);
    expect(parts.every((p) => cv(p) === "hidden")).toBe(true);
    again.check();
    again.release();
    runIdle();
  });

  it("nothing under a box gliding (its transition or animation running, one that ends) is set aside; a looping one, or a pseudo-element's (a crossfade's layers), doesn't count (looks H1)", () => {
    const { body, list, lines } = page();
    const anims: unknown[] = [];
    vi.stubGlobal("document", { activeElement: null, getAnimations: () => anims });
    const anim = (target: unknown, end = 420, pseudoElement: string | null = null) => ({ playState: "running", effect: { target, pseudoElement, getComputedTiming: () => ({ endTime: end }) } });
    anims.push(anim(list));
    let turn = setAside(body);
    expect(lines.every((l) => !cv(l))).toBe(true);
    turn.check();
    turn.release();
    anims.length = 0;
    anims.push(anim(list, Infinity), anim(body, 300, "::view-transition-old(root)"), { ...anim(list), playState: "finished" });
    turn = setAside(body);
    expect(lines.filter((l) => cv(l)).length).toBeGreaterThan(50);
    turn.check();
    turn.release();
    // (Let back in once nothing moves: the crossfade's layers do count there.)
    anims.length = 0;
    runIdle();
    expect(asideCount()).toBe(0);
    // (Only the parts under the one gliding.)
    anims.push(anim(lines[60]));
    turn = setAside(body);
    expect(cv(lines[60])).toBe("");
    expect(cv(lines[61])).not.toBe("");
    turn.check();
    turn.release();
    runIdle();
  });

  it("a `hidden` part that comes within the room of the window (a slide, a transform the check doesn't see) is put back in that frame, before it is drawn (looks H1)", () => {
    const frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    const frame = () => frames.splice(0).forEach((f) => f());
    const { body, lines } = page();
    const turn = setAside(body);
    turn.check();
    const hidden = lines.filter((l) => cv(l) === "hidden");
    const far = lines.filter((l) => cv(l) === "auto");
    expect(hidden.length).toBeGreaterThan(0);
    // (Nothing moved: nothing put back.)
    frame();
    expect(lines.filter((l) => cv(l) === "hidden")).toEqual(hidden);
    // (The page slides up by a screen: the nearest come into the window.)
    page$.shifted = -H;
    frame();
    const inSight = hidden.filter((l) => l.rect.top - H <= H + ROOM);
    expect(inSight.length).toBeGreaterThan(0);
    expect(inSight.every((l) => !cv(l) && !l.style.getPropertyValue("contain-intrinsic-size"))).toBe(true);
    expect(hidden.filter((l) => !inSight.includes(l)).every((l) => cv(l) === "hidden")).toBe(true);
    // (The \`auto\` ones are the browser's: drawn as they near the view.)
    expect(far.every((l) => cv(l) === "auto")).toBe(true);
    // (Looked at while any is \`hidden\`: after a wheel, none is, and it stops once the scroll rests.)
    target.dispatchEvent(new Event("wheel"));
    for (let i = 0; i < 14; i++) frame();
    expect(frames).toHaveLength(0);
    turn.release();
    runIdle();
    expect(lines.every((l) => !cv(l))).toBe(true);
  });

  it("the drain isn't kept waiting by its own put-backs' transitions (their new colours, out of sight); it still waits for anything else moving (looks L4)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const anims: unknown[] = [];
    vi.stubGlobal("document", { activeElement: null, getAnimations: () => anims });
    const { body, lines } = page();
    const turn = setAside(body);
    turn.check();
    turn.release();
    // (The first batch let back in: each of its lines starts its colour transitions.)
    idle.shift()!();
    const back = lines.filter((l) => l.rect.top > H + ROOM && !cv(l));
    expect(back.length).toBeGreaterThan(0);
    for (const l of back) anims.push({ playState: "running", effect: { target: l.kids[0].kids[0], getComputedTiming: () => ({ endTime: 200 }) } });
    runIdle();
    expect(asideCount()).toBe(0);
    // (Something else moving: waited for, as before.)
    const again = setAside(body);
    again.check();
    again.release();
    anims.length = 0;
    anims.push({ playState: "running", effect: { target: lines[0], getComputedTiming: () => ({ endTime: 300 }) } });
    const n = asideCount();
    runIdle();
    vi.advanceTimersByTime(200);
    runIdle();
    expect(asideCount()).toBe(n);
    anims.length = 0;
    vi.advanceTimersByTime(200);
    runIdle();
    expect(asideCount()).toBe(0);
    vi.useRealTimers();
  });
});

// ---- Where it is used ----

describe("the look's changes set the parts out of sight aside", () => {
  const look = SRC["/src/lib/look.svelte.ts"];
  const crossfade = look.slice(look.indexOf("export async function crossfade"), look.indexOf("export function applyMode"));
  it("a crossfade: set aside, laid out and checked in a frame of their own, then the old frame kept; let back in once it has played", () => {
    const i = crossfade.indexOf("hold(new Promise");
    const a = crossfade.indexOf("const aside = setAside()", i);
    const c = crossfade.indexOf("await checked(aside);", a);
    const vt = crossfade.indexOf("doc.startViewTransition(", c);
    expect(i).toBeGreaterThan(0);
    expect(a).toBeGreaterThan(i);
    expect(c).toBeGreaterThan(a);
    expect(vt).toBeGreaterThan(c);
    expect(crossfade).toMatch(/vt\.finished[\s\S]*?\.finally\(\(\) => \{\s*window\.removeEventListener\("wheel", wheel, opts\);\s*fading = false;\s*aside\.release\(\);/);
  });
  it("a change that just applies (quick, reduced motion): set aside once the change before is made, checked in a frame of its own BEFORE the change (looks M2), let back in once drawn", () => {
    const quick = crossfade.slice(0, crossfade.indexOf("fading = true;"));
    expect(quick).toMatch(/const run = afterMaking\(async \(\) => \{\s*aside = setAside\(\);\s*await checked\(aside\);\s*await update\(\);\s*\}\);/);
    expect(quick).toMatch(/hold\(run\);\s*return run\.finally\(\(\) => requestAnimationFrame\(\(\) => aside\?\.release\(\)\)\);/);
    // (The frame of its own: checked in it, the change in a task after it.)
    const fn = look.slice(look.indexOf("function checked("), look.indexOf("export function applyMode"));
    expect(fn).toMatch(/const go = \(\) => \{\s*if \(gone\) return;\s*gone = true;\s*try \{\s*aside\.check\(\);\s*\} finally \{\s*setTimeout\(r\);/);
    expect(fn).toMatch(/requestAnimationFrame\(go\);\s*setTimeout\(go, 120\);/);
  });
  it("light or dark by the clock or Windows: set aside when the mode really changes, outside a crossfade, and checked at once, before the mode is set (looks M2)", () => {
    const mode = look.slice(look.indexOf("export function applyMode"));
    expect(mode).toMatch(/root\.dataset\.mode && root\.dataset\.mode !== mode && !fading && !asideHeld\(\)/);
    expect(mode).toMatch(/const aside = setAside\(\);\s*aside\.check\(\);\s*requestAnimationFrame\(\(\) => aside\.release\(\)\);/);
    expect(mode.indexOf("aside.check()")).toBeLessThan(mode.indexOf("root.dataset.mode = mode"));
  });
  it("the crossfade's own rules are tried against the page's root only", async () => {
    const fs = await import(/* @vite-ignore */ "node:fs" as string);
    const css = (fs.readFileSync("src/app.css", "utf8") as string).replace(/\/\*[\s\S]*?\*\//g, "");
    const sels = [...css.matchAll(/([^{}]*::view-transition[^{}]*)\{/g)].flatMap((m) => m[1].split(",").map((s: string) => s.trim()));
    expect(sels.length).toBeGreaterThan(0);
    for (const s of sels) expect(s).toMatch(/^html::view-transition/);
  });
});
