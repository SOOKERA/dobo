// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Now card's fold (lib/roomHold, App audit smoothness L2 / open call 5): the board under it laid
// out once and held by a transform while the card's room closes or opens, never laid out again
// each frame; what is in sight at each frame where a layout would have put it, a scroll at the
// board's end too; the card's own motion unchanged; let go once, at its end.
import { afterEach, describe, expect, it, vi } from "vitest";
import { counterBy, held, heldBy, heldTop, holdUnder, HELD_SCROLLS, thumbAt, thumbIn, THUMB_MIN } from "./roomHold";

// (Something carried over the board, or not: the hand's layer, lib/dragHand.)
const hand = vi.hoisted(() => ({ shown: false }));
vi.mock("./dragHand", () => ({ handShown: () => hand.shown }));

const files = import.meta.glob<string>(["/src/App.svelte", "/src/components/NowCard.svelte", "/src/components/places/TreePanel.svelte", "/src/components/InboxStrip.svelte"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const src = (p: string) => files[p].replace(/\r\n/g, "\n");

describe("the rule", () => {
  it("the stage is laid out at its top with the room gone", () => {
    expect(heldTop(301.25, 113.25)).toBe(188);
    // (Opening: the card's room still nothing, its top as it is.)
    expect(heldTop(188, 0)).toBe(188);
    expect(heldTop(188, -3)).toBe(188);
  });
  it("pushed down by what of the room shows, to the fraction of a pixel, never up", () => {
    expect(heldBy(0, 301.25, 188)).toBeCloseTo(113.25);
    expect(heldBy(0, 188.39, 188)).toBeCloseTo(0.39);
    expect(heldBy(0, 188, 188)).toBe(0);
    expect(heldBy(0, 187, 188)).toBe(0);
    expect(heldBy(12, 176, 188)).toBe(0);
  });
  it("goes on only while the top's foot is not above the stage", () => {
    expect(held(0, 188, 188)).toBe(true);
    expect(held(0, 187.7, 188)).toBe(true);
    expect(held(0, 186, 188)).toBe(false);
  });
  it("a scroll cut short is given back as the room it cut still shows, to the scroll's end at each height", () => {
    // (At its end, 900 before, 860 at the new height: given back while the room left is more than
    // the 40 it cut, less after.)
    expect(counterBy(0, 900, 860, 860)).toBe(0);
    expect(counterBy(113, 900, 860, 860)).toBe(-40);
    expect(counterBy(30, 900, 860, 860)).toBe(-30);
    // (Not at its end: nothing cut, nothing given back.)
    expect(counterBy(113, 500, 860, 500)).toBe(0);
    // (All of it showing at the new height, its end below nothing: given back only as far as the
    // room left goes past it.)
    expect(counterBy(100, 60, -50, 0)).toBe(-50);
    expect(counterBy(40, 60, -50, 0)).toBe(0);
  });

  // The browser's own way, a layout each frame: the scroller's top at the top's foot, its height
  // what is left, its scroll cut at its end. The hold's: laid out once at the room's end (the
  // scroll cut there once), pushed down by `heldBy`, what it scrolls by `counterBy`. Where a point
  // of the board (`c` px into what scrolls) is seen, at every frame, in both.
  it("every frame of a fold, closing or opening, sees the board where a layout would put it (400 random folds)", () => {
    let thumbs = 0;
    let offBy = 0;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let k = 0; k < 400; k++) {
      const room = 40 + rnd() * 200;
      const foot = 100 + rnd() * 150;
      const panel = 500 + rnd() * 500;
      const content = rnd() < 0.2 ? panel * rnd() : panel + rnd() * 3000;
      const closing = rnd() < 0.5;
      // (The board's scroll before: anywhere, often at or near its end.)
      const viewOpen = panel - foot; // the scroller's height with the room gone
      const viewShut = viewOpen - room;
      const max = (v: number) => Math.max(0, content - v);
      const start = closing ? viewShut : viewOpen;
      const s0 = Math.max(0, Math.min(max(start), rnd() < 0.4 ? max(start) - rnd() * room : rnd() * max(start)));
      // Held: the stage laid out as with the room gone; its scroll cut once by the browser.
      const top = heldTop(foot + (closing ? room : 0), closing ? room : 0);
      expect(top).toBeCloseTo(foot);
      const s1 = Math.min(s0, max(viewOpen));
      // (Its end at the new height, from its height and the scroller's then: below nothing when
      // all of it shows.)
      const end = Math.max(content, start) - viewOpen;
      if (!closing) expect(s1).toBe(s0);
      const c = rnd() * content;
      for (let f = 0; f <= 24; f++) {
        const t = f / 24;
        const r = room * (closing ? 1 - t : t);
        // A layout each frame (the scroll as it came: cut at each frame's end, never given back).
        const view = viewOpen - r;
        const sNow = Math.min(s0, max(view));
        const laidOut = foot + r + c - sNow;
        const by = heldBy(0, foot + r, top);
        const seen = top + by + counterBy(by, s0, end, s1) + c - s1;
        expect(Math.abs(seen - laidOut)).toBeLessThan(0.02);
        // (Its top's edge, where what scrolls is clipped, at the top's foot.)
        expect(top + by).toBeCloseTo(foot + r, 1);
        // The scroll bar's thumb: the browser's own at this frame's height, its stand-in from the
        // stage held (a step taller, pushed down), where the browser would draw it.
        const laid = thumbAt(Math.round(panel) - Math.round(foot + r), Math.round(view), content, sNow);
        const stand = thumbIn(top, 0, viewOpen, content, s1 - counterBy(by, s0, end, s1), by);
        expect(!!stand).toBe(!!laid);
        if (!laid || !stand) continue;
        expect(stand.len).toBe(laid.len);
        // (Its page top: to the pixel, but for a float's last bit at an exact pixel's edge.)
        const off = Math.abs(top + by + stand.y - (Math.round(foot + r) + laid.top));
        expect(off).toBeLessThan(1.001);
        if (off > 1e-6) offBy++;
        thumbs++;
      }
    }
    expect(thumbs).toBeGreaterThan(2000);
    expect(offBy / thumbs).toBeLessThan(0.002);
  });
});

describe("the scroll bars' thumbs (drawn by stand-ins while held: Now card audit)", () => {
  it("as Chromium draws them (measured: length, place, the 17 px smallest, the first pixel)", () => {
    // (A 519 px board, 9 659 px of notes: at its top and at its end.)
    expect(thumbAt(519, 519, 9659, 0)).toEqual({ top: 0, len: 28 });
    expect(thumbAt(519, 519, 9659, 9140)).toEqual({ top: 491, len: 28 });
    expect(thumbAt(519, 519, 1040, 193)).toEqual({ top: 96, len: 259 });
    expect(thumbAt(519, 519, 700, 181)).toEqual({ top: 134, len: 385 });
    // (Never under 17 px, the track left for it the less.)
    expect(THUMB_MIN).toBe(17);
    expect(thumbAt(400, 400, 15000, 7300)).toEqual({ top: 191, len: 17 });
    expect(thumbAt(400, 400, 9500, 4550)).toEqual({ top: 191, len: 17 });
    // (A box at a fraction: its track the pixels it covers, its view what it shows.)
    expect(thumbAt(634, 633, 5000, 1616)).toEqual({ top: 205, len: 80 });
    // (Moved at all: a pixel at least.)
    expect(thumbAt(300, 300, 301, 0.5)).toEqual({ top: 1, len: 299 });
    expect(thumbAt(300, 300, 320, 7)).toEqual({ top: 6, len: 281 });
    // (Nothing to scroll: no thumb.)
    expect(thumbAt(300, 300, 300, 0)).toBeNull();
    expect(thumbAt(300, 300, 120, 0)).toBeNull();
  });
  it("its stand-in: where the browser draws it at rest, and with the stage pushed, where it would draw it", () => {
    // (At rest: the board's scroller at 369.25, 518.75 tall, at its end.)
    expect(thumbIn(0, 369.25, 518.75, 9659, 9140, 0)).toEqual({ y: 860, len: 28 });
    // (Held a step taller, 113.25 px higher, pushed back down: the same thumb on the page.)
    const t = thumbIn(-113.25, 369.25, 632, 9659, 9140, 113.25)!;
    expect(t.len).toBe(28);
    expect(-113.25 + 113.25 + t.y).toBe(860);
    // (All of what it scrolls in sight at the height it would have: none.)
    expect(thumbIn(0, 100, 600, 450, 0, 100)).toBeNull();
    expect(thumbIn(0, 100, 600, 520, 0, 100)).not.toBeNull();
  });
});

/** The frames asked for, run one at a time (`frame()`). */
const frames: (() => void)[] = [];
const frame = () => {
  const now = frames.splice(0);
  for (const f of now) f();
};

// A small stand-in for the page: the panel, its top, the card's room, the stage and its scroller.
interface Fake {
  room: HTMLElement;
  stage: { style: Record<string, string> };
  movers: { style: Record<string, string> }[];
  chromeH: { v: number };
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  fire: (h: number) => void;
  scroll: { top: number };
  sets: number[];
}
function page({ foot = 301.25, room = 113.25, scrollTop = 500, end = 9999, scrollers = true } = {}): Fake {
  const chromeH = { v: foot };
  const scroll = { top: scrollTop };
  const sets: number[] = [];
  const stage = { style: {} as Record<string, string>, getBoundingClientRect: () => ({ top: chromeH.v }) };
  const no = { contains: () => false };
  // (Their boxes: what the scroller holds ends 860 px down its top, 256 on the page.)
  const movers = [
    { style: {} as Record<string, string>, classList: no, children: [], getBoundingClientRect: () => ({ top: 256, bottom: 556, height: 300, width: 700 }) },
    { style: {} as Record<string, string>, classList: no, children: [], getBoundingClientRect: () => ({ top: 556, bottom: 256 + 860, height: 560, width: 700 }) },
  ];
  // (The first in a slot: no box of its own, what is in it moves.)
  const kids = [{ classList: { contains: (c: string) => c === "slot" }, children: [movers[0]] }, movers[1]];
  const scroller = {
    children: kids,
    // (Its content 1 000 px past a view of 113 px less before the step; laid out taller, 113 more.)
    get scrollHeight() {
      return end + 1000;
    },
    get clientHeight() {
      return stage.style.position === "absolute" ? 1000 : 1000 - room;
    },
    get scrollTop() {
      // (Laid out a step taller: the browser cuts what goes past the end, for good.)
      if (stage.style.position === "absolute") scroll.top = Math.min(scroll.top, end);
      return scroll.top;
    },
    set scrollTop(v: number) {
      sets.push(v);
      scroll.top = v;
    },
  };
  Object.defineProperty(stage, "querySelectorAll", { value: (sel: string) => (sel === HELD_SCROLLS && scrollers ? [scroller] : []), configurable: true });
  const shell = {
    clientTop: 0,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelector: (sel: string) => (sel === ":scope > [data-under] > [data-stage]" ? stage : null),
  };
  const chrome = { parentElement: shell, getBoundingClientRect: () => ({ top: 0, height: chromeH.v }) };
  const roomEl = { closest: (sel: string) => (sel === "[data-chrome]" ? chrome : null), getBoundingClientRect: () => ({ height: room }) } as unknown as HTMLElement;
  const observe = vi.fn();
  const disconnect = vi.fn();
  let cb: (es: { borderBoxSize: { blockSize: number }[] }[]) => void = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(f: typeof cb) {
        cb = f;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  frames.length = 0;
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", (k: number) => k > 0 && (frames[k - 1] = () => {}));
  return { room: roomEl, stage, movers, chromeH, observe, disconnect, fire: (h) => ((chromeH.v = h), cb([{ borderBoxSize: [{ blockSize: h }] }])), scroll, sets };
}

describe("holdUnder: the stage held, then let go", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it("closing: laid out at once at its top with the room gone, pushed down by the room, following the top's foot", () => {
    vi.useFakeTimers();
    const p = page();
    const letGo = holdUnder(p.room, 320);
    expect(p.stage.style).toMatchObject({ position: "absolute", top: "188px", left: "0", right: "0", bottom: "0", willChange: "transform" });
    expect(p.stage.style.translate).toBe("0 113.25px");
    expect(p.observe).toHaveBeenCalledTimes(1);
    p.fire(250);
    expect(p.stage.style.translate).toBe("0 62px");
    p.fire(188.39);
    expect(parseFloat(p.stage.style.translate.split(" ")[1])).toBeCloseTo(0.39);
    p.fire(188);
    expect(p.stage.style.translate).toBe("");
    letGo();
    expect(p.disconnect).toHaveBeenCalled();
    for (const k of ["position", "top", "left", "right", "bottom", "willChange", "translate"]) expect(p.stage.style[k]).toBe("");
  });

  it("a scroll at the board's end cut by the one step is given back on what it scrolls, until the room left is less", () => {
    vi.useFakeTimers();
    const q = page({ scrollTop: 900, end: 860 });
    const letGo = holdUnder(q.room, 320);
    // (Cut by 40: the slot's content and the other child both carried.)
    for (const m of q.movers) expect(m.style.translate).toBe("0 -40px");
    q.fire(188 + 30);
    for (const m of q.movers) expect(m.style.translate).toBe("0 -30px");
    q.fire(188);
    for (const m of q.movers) expect(m.style.translate).toBe("");
    q.fire(220);
    letGo();
    for (const m of q.movers) expect(m.style.translate).toBe("");
  });

  it("let go before its end (a press, its time up): the scroll given back goes into the scroll, what shows stays", () => {
    vi.useFakeTimers();
    const q = page({ scrollTop: 900, end: 860 });
    const letGo = holdUnder(q.room, 320);
    q.fire(188 + 30);
    for (const m of q.movers) expect(m.style.translate).toBe("0 -30px");
    letGo();
    for (const m of q.movers) expect(m.style.translate).toBe("");
    // (Cut to 860 held, 30 of it given back: 890, as the browser would have it then.)
    expect(q.sets).toEqual([890]);
    // (Let go at its end, nothing given back: the scroll left alone.)
    const r = page({ scrollTop: 900, end: 860 });
    const again = holdUnder(r.room, 320);
    r.fire(188);
    again();
    expect(r.sets).toEqual([]);
  });

  it("no scroll cut: nothing in the scroller moved", () => {
    vi.useFakeTimers();
    const p = page({ scrollTop: 100, end: 860 });
    const letGo = holdUnder(p.room, 320);
    p.fire(250);
    for (const m of p.movers) expect(m.style.translate).toBeUndefined();
    letGo();
  });

  it("opening: laid out where it is (the room still nothing), pushed down as the room opens", () => {
    vi.useFakeTimers();
    // (Asked for once the card is in, at its own height: read with it, the stage's top then is
    // its foot; the next frame's room of nothing brings the push back to none.)
    const p = page({ foot: 301.25, room: 113.25, scrollTop: 100, end: 860 });
    const letGo = holdUnder(p.room, 400);
    expect(p.stage.style.top).toBe("188px");
    p.fire(188);
    expect(p.stage.style.translate).toBe("");
    p.fire(240);
    expect(p.stage.style.translate).toBe("0 52px");
    p.fire(301.25);
    expect(p.stage.style.translate).toBe("0 113.25px");
    letGo();
    expect(p.stage.style.position).toBe("");
  });

  it("turned back halfway: the hold goes on as it is (one stage place, one release), its timer pushed on", () => {
    vi.useFakeTimers();
    const p = page();
    const a = holdUnder(p.room, 320);
    p.fire(250);
    const b = holdUnder(p.room, 400);
    expect(b).toBe(a);
    expect(p.stage.style.top).toBe("188px");
    vi.advanceTimersByTime(500);
    expect(p.stage.style.position).toBe("absolute");
    vi.advanceTimersByTime(200);
    expect(p.stage.style.position).toBe("");
    // (Let go: a new fold holds again.)
    const c = holdUnder(p.room, 320);
    expect(c).not.toBe(a);
    c();
  });

  it("let go by itself after its time if no end comes; a release given twice does nothing more", () => {
    vi.useFakeTimers();
    const p = page();
    const letGo = holdUnder(p.room, 320);
    vi.advanceTimersByTime(519);
    expect(p.stage.style.position).toBe("absolute");
    vi.advanceTimersByTime(1);
    expect(p.stage.style.position).toBe("");
    p.stage.style.position = "kept";
    letGo();
    expect(p.stage.style.position).toBe("kept");
  });

  it("the top's foot rising above the stage (something else in the top closing): let go at once, never a gap at the foot", () => {
    vi.useFakeTimers();
    const p = page();
    holdUnder(p.room, 320);
    p.fire(170);
    expect(p.stage.style.position).toBe("");
    expect(p.disconnect).toHaveBeenCalled();
  });

  it("taken `wait` frames on, in a frame of its own, with what of the room is there then", () => {
    vi.useFakeTimers();
    const p = page();
    const letGo = holdUnder(p.room, 400, 2);
    expect(p.stage.style.position).toBeUndefined();
    frame();
    expect(p.stage.style.position).toBeUndefined();
    frame();
    expect(p.stage.style).toMatchObject({ position: "absolute", top: "188px", translate: "0 113.25px" });
    p.fire(220);
    expect(p.stage.style.translate).toBe("0 32px");
    letGo();
    expect(p.stage.style.position).toBe("");
  });

  it("taken late, the room already part open: laid out with what is there, the board where it was", () => {
    vi.useFakeTimers();
    const p = page({ foot: 240, room: 52, scrollTop: 100, end: 860 });
    const letGo = holdUnder(p.room, 400, 1);
    frame();
    expect(p.stage.style.top).toBe("188px");
    expect(p.stage.style.translate).toBe("0 52px");
    letGo();
  });

  it("let go before its frame: nothing ever set on the stage", () => {
    vi.useFakeTimers();
    const p = page();
    const letGo = holdUnder(p.room, 400, 2);
    frame();
    letGo();
    frame();
    frame();
    expect(p.stage.style.position).toBeUndefined();
    expect(p.observe).not.toHaveBeenCalled();
    // (And the next fold holds anew.)
    const again = holdUnder(p.room, 400);
    expect(again).not.toBe(letGo);
    expect(p.stage.style.position).toBe("absolute");
    again();
  });

  it("no top or no stage on the page: nothing held", () => {
    const room = { closest: () => null, getBoundingClientRect: () => ({ height: 10 }) } as unknown as HTMLElement;
    expect(() => holdUnder(room, 320)()).not.toThrow();
  });
});

// The stand-in page with more of the board: the tree's foot and its list, the Inbox's share, the
// board's scroller with its bar in its column, the page's own listeners.
function fuller({ content = 9659, scrollTop = 0 } = {}) {
  const p = page({ scrollTop, end: content - 1000 });
  const el = () => ({ style: { setProperty: vi.fn(), removeProperty: vi.fn() } as unknown as Record<string, string> & { setProperty: ReturnType<typeof vi.fn>; removeProperty: ReturnType<typeof vi.fn> } });
  const foot = el();
  const list = el();
  const share = el();
  const thumbs: { className: string; style: Record<string, string>; attrs: Record<string, string>; setAttribute: (k: string, v: string) => void; remove: ReturnType<typeof vi.fn> }[] = [];
  const box = { clientTop: 0, clientLeft: 0, getBoundingClientRect: () => ({ top: p.chromeH.v - 188 + 188, left: 0 }), append: vi.fn() };
  const attrs = new Set<string>();
  const heard = new Map<string, () => void>();
  const stage = p.stage as unknown as { querySelectorAll: (sel: string) => unknown[]; contains: (n: unknown) => boolean };
  const scroller = (stage.querySelectorAll(HELD_SCROLLS) as Record<string, unknown>[])[0];
  // (The board's scroller: 10 px of bar at its right, 1 000 px tall held, its top 68 px down its column.)
  const translate = () => parseFloat((p.stage.style.translate ?? "0 0").split(" ")[1] ?? "0") || 0;
  Object.assign(scroller, {
    parentElement: box,
    offsetWidth: 760,
    clientWidth: 750,
    clientLeft: 0,
    clientTop: 0,
    getBoundingClientRect: () => ({ top: 188 + translate() + 68, left: 0, height: p.stage.style.position === "absolute" ? 1000 : 1000 - 113.25 }),
    setAttribute: (k: string) => attrs.add(k),
    removeAttribute: (k: string) => attrs.delete(k),
    addEventListener: (k: string, f: () => void) => heard.set(k, f),
    removeEventListener: (k: string) => heard.delete(k),
  });
  Object.defineProperty(scroller, "scrollHeight", { get: () => content });
  box.getBoundingClientRect = () => ({ top: 188 + translate(), left: 0 });
  const inside = { inside: true };
  Object.defineProperty(p.stage, "querySelectorAll", {
    value: (sel: string) => (sel === HELD_SCROLLS ? [scroller] : sel === "[data-held-foot]" ? [foot] : sel === "[data-held-clip]" ? [list] : sel === "[data-held-by]" ? [share] : []),
  });
  Object.defineProperty(p.stage, "contains", { value: (n: unknown) => n === inside });
  const listeners = new Map<string, (e: { target: unknown }) => void>();
  vi.stubGlobal("document", {
    addEventListener: (k: string, f: (e: { target: unknown }) => void) => listeners.set(k, f),
    removeEventListener: (k: string) => listeners.delete(k),
    createElement: () => {
      const t = { className: "", style: {} as Record<string, string>, attrs: {} as Record<string, string>, setAttribute: (k: string, v: string) => (t.attrs[k] = v), remove: vi.fn() };
      thumbs.push(t);
      return t;
    },
  });
  vi.stubGlobal("getComputedStyle", () => ({ position: "relative", marginBottom: "0px", paddingBottom: "0px" }));
  return { ...p, foot, list, share, thumbs, box, attrs, heard, listeners, inside };
}

describe("holdUnder: what sits at the stage's foot, the Inbox's share, the bars, a press", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    hand.shown = false;
  });
  it("the tree's New board and New folder stay at the panel's foot, its list cut there; the Inbox's share of the height the board would have", () => {
    vi.useFakeTimers();
    const p = fuller();
    const letGo = holdUnder(p.room, 320);
    expect(p.foot.style.translate).toBe("0 -113.25px");
    expect(p.list.style.clipPath).toBe("inset(0 0 113.25px 0)");
    expect(p.share.style.setProperty).toHaveBeenLastCalledWith("--held-by", "113.25px");
    p.fire(250);
    expect(p.foot.style.translate).toBe("0 -62px");
    expect(p.list.style.clipPath).toBe("inset(0 0 62px 0)");
    expect(p.share.style.setProperty).toHaveBeenLastCalledWith("--held-by", "62px");
    p.fire(188);
    expect(p.foot.style.translate).toBe("");
    expect(p.list.style.clipPath).toBe("");
    letGo();
    expect(p.foot.style.translate).toBe("");
    expect(p.share.style.removeProperty).toHaveBeenCalledWith("--held-by");
  });

  it("the board's thumb drawn by a stand-in in its column where the browser would draw it, the real one hidden; all given back", () => {
    vi.useFakeTimers();
    const p = fuller();
    const letGo = holdUnder(p.room, 320);
    expect(p.thumbs).toHaveLength(1);
    const t = p.thumbs[0];
    expect(t.className).toBe("held-thumb");
    expect(t.attrs["aria-hidden"]).toBe("true");
    expect(p.box.append).toHaveBeenCalledWith(t);
    expect(p.attrs.has("data-held-bar")).toBe(true);
    // (At its bar: 750 px in, 10 wide.)
    expect(t.style.cssText).toMatch(/left:750\.00px;width:10px/);
    // (Its track from the top's foot, 369.25, to the panel's, 1 256 - 113.25 + 113.25: as the
    // browser would at the board's height then.)
    const want = thumbAt(Math.round(188 + 68 + 1000) - Math.round(188 + 113.25 + 68), Math.round(1000 - 113.25), 9659, 0)!;
    expect(t.style.height).toBe(`${want.len}px`);
    expect(t.style.display).toBe("");
    expect(188 + 113.25 + parseFloat(t.style.translate.split(" ")[1])).toBeCloseTo(Math.round(188 + 113.25 + 68) + want.top, 0);
    p.fire(250);
    const then = thumbAt(Math.round(188 + 68 + 1000) - Math.round(250 + 68), Math.round(1000 - 62), 9659, 0)!;
    expect(t.style.height).toBe(`${then.len}px`);
    // (Scrolled by the wheel meanwhile: it follows.)
    expect(p.heard.has("scroll")).toBe(true);
    letGo();
    expect(t.remove).toHaveBeenCalled();
    expect(p.attrs.has("data-held-bar")).toBe(false);
    expect(p.heard.has("scroll")).toBe(false);
  });

  it("a press or a menu on the board lets go at once (what it opens placed on the board as it is); one elsewhere does not", () => {
    vi.useFakeTimers();
    const p = fuller();
    holdUnder(p.room, 320);
    expect(p.listeners.has("pointerdown")).toBe(true);
    expect(p.listeners.has("contextmenu")).toBe(true);
    p.listeners.get("pointerdown")!({ target: { elsewhere: true } });
    expect(p.stage.style.position).toBe("absolute");
    p.listeners.get("contextmenu")!({ target: p.inside });
    expect(p.stage.style.position).toBe("");
    expect(p.listeners.size).toBe(0);
    // (Pressed before its frame: never held.)
    const q = fuller();
    holdUnder(q.room, 320, 2);
    q.listeners.get("pointerdown")!({ target: q.inside });
    frame();
    frame();
    expect(q.stage.style.position).toBeUndefined();
  });

  it("something carried over the board: never held", () => {
    vi.useFakeTimers();
    hand.shown = true;
    const p = fuller();
    holdUnder(p.room, 320);
    expect(p.stage.style.position).toBeUndefined();
    expect(p.listeners.size).toBe(0);
    // (The next fold, nothing carried, holds.)
    hand.shown = false;
    const again = holdUnder(p.room, 320);
    expect(p.stage.style.position).toBe("absolute");
    again();
  });

  it("what it scrolls all in sight at the height it would have: no thumb", () => {
    vi.useFakeTimers();
    const p = fuller({ content: 880 });
    const letGo = holdUnder(p.room, 320);
    // (The browser gives its own height as its scroll's: what is in it is measured instead.)
    expect(p.thumbs[0].style.display).toBe("none");
    letGo();
  });
});

describe("the wiring", () => {
  it("the Now card folds with the card's own motion, the hold asked for once its sizes are read, let go at its end", () => {
    const now = src("/src/components/NowCard.svelte");
    expect(now).toMatch(/transition:nowCard\|global=\{\{ duration: 400 \}\} onintroend=\{settled\} onoutroend=\{settled\}/);
    expect(now).not.toMatch(/transition:card\|global/);
    // (The card's own transition, as it was; reduced motion and a quiet one give no function: no hold.)
    expect(now).toMatch(/const c = card\(node, p, o\);\s*if \(typeof c !== "function"\) return c;/);
    expect(now).toMatch(/return \(way\?: \{ direction\?: "in" \| "out" \}\) => \{\s*const played = c\(\);\s*const room = node\.parentElement;\s*if \(room && played\.duration\) letGo = holdUnder\(room, played\.duration, way\?\.direction === "out" \? 2 : 1\);/);
    expect(now).toMatch(/<div class="now-room" use:easeHeight=\{\{ still: \(\) => underView\.hidden \}\}>\s*<section class="now/);
    // (Gone with the card: let go too.)
    expect(now).toMatch(/\$effect\(\(\) => settled\);/);
  });
  it("App marks the top, what is under it and the stage the hold looks for; the scrollers it gives back are there", () => {
    const app = src("/src/App.svelte");
    expect(app).toMatch(/<div class="chrome" [^>]*data-chrome>/);
    expect(app).toMatch(/<div class="under" [^>]*data-under>\s*<!--[^>]*-->\s*<div class="stage" [^>]*data-stage>/);
    // (The stage the last box in the panel's flow, to its foot: held out of it, nothing after it moves.)
    expect(app).toMatch(/\.under \{\s*display: contents;\s*\}/);
    expect(app).toMatch(/<div class="scroll" [^>]*data-carry-scroll[ >]/);
    expect(HELD_SCROLLS).toContain("[data-carry-scroll]");
    const tree = src("/src/components/places/TreePanel.svelte");
    // (The list a child of the tree itself, written one step in from it, as the selector says.)
    expect(tree).toMatch(/\n<aside class="tree"[^>]*data-tree[^>]*>[\s\S]*?\n {2}<div class="list" /);
    expect(HELD_SCROLLS).toContain("[data-tree] > .list");
  });
  it("the tree's foot and its list, the Inbox's share and the thumbs' stand-ins are marked as the hold looks for them", async () => {
    const tree = src("/src/components/places/TreePanel.svelte");
    expect(tree).toMatch(/\n {2}<div class="list" [^>]*data-held-clip>/);
    expect(tree).toMatch(/\n {2}<div class="foot" data-held-foot>/);
    const app = src("/src/App.svelte");
    // (Only over the Calendar or a Wall, where it has a share: never a restyle of the Inbox
    // otherwise.)
    expect(app).toMatch(/bind:this=\{inboxHost\} style:--board-h=\{inboxCapped \? `\$\{boardH\}px` : null\} data-held-by=\{inboxCapped \|\| undefined\}/);
    expect(app).toMatch(/let inboxCapped = \$derived\(store\.calendar\.open \|\| wallUi\.shows\);/);
    expect(src("/src/components/InboxStrip.svelte")).toMatch(/max-height: max\(120px, calc\(\(var\(--board-h, 600px\) - var\(--held-by, 0px\)\) \* 0\.55/);
    // (The stand-in drawn as the thumb is, the real one hidden while it shows.)
    // (CSS comes in empty through Vite here: read from the disk.)
    const fs = await import(/* @vite-ignore */ "node:fs" as string);
    const css = (fs.readFileSync("src/app.css", "utf8") as string).replace(/\r\n/g, "\n");
    const rule = (sel: string) => {
      const at = css.indexOf(`\n${sel} {`);
      return at < 0 ? "" : css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
    };
    const real = rule("::-webkit-scrollbar-thumb");
    const stand = rule(".held-thumb");
    for (const d of real.split(";").map((x) => x.trim()).filter(Boolean)) expect(stand).toContain(d);
    expect(rule("[data-held-bar]::-webkit-scrollbar-thumb")).toMatch(/background: transparent/);
    expect(css).toMatch(/::-webkit-scrollbar \{\s*width: 10px;/);
  });
});
