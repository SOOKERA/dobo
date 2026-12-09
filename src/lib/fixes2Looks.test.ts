// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Pre-release fix round, looks: the keyboard's tooltip kept through a view leaving from under a
// resting pointer while it waits to show, run through tip.ts itself (L1); a wheel during the
// crossfade ends it only when it begins a new gesture, not a touchpad's momentum (L2); and H1
// (docked, a saved mode that isn't Windows': nothing set aside at start) end to end, through
// look.svelte.ts and lookAside.ts together.
import { afterEach, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---- L1: the tooltip code itself, on a page small enough to follow ----

type Fn = (e: Record<string, unknown>) => void;

/** tip.ts started on a page of its own (a fresh module each time: it starts once per window). */
async function tips() {
  vi.useFakeTimers();
  vi.resetModules();
  const on: Record<string, Fn[]> = {};
  const listen = (type: string, fn: Fn) => (on[type] ??= []).push(fn);
  /** What tip.ts makes: its tooltip (`ztip`) and the words inside it. */
  type Made = { className: string; kids: { textContent: string }[]; classList: { contains(c: string): boolean } };
  const made: Made[] = [];
  function node(): Made {
    const classes = new Set<string>();
    const kids: { textContent: string }[] = [];
    const n = {
      className: "",
      textContent: "",
      style: {} as Record<string, string>,
      offsetWidth: 120,
      offsetHeight: 26,
      kids,
      classList: {
        add: (c: string) => void classes.add(c),
        remove: (c: string) => void classes.delete(c),
        contains: (c: string) => classes.has(c),
        toggle: (c: string, on: boolean) => void (on ? classes.add(c) : classes.delete(c)),
      },
      setAttribute() {},
      replaceChildren: () => void kids.splice(0),
      appendChild: (k: { textContent: string }) => void kids.push(k),
    };
    made.push(n);
    return n;
  }
  const observers: { cb: () => void; on: boolean }[] = [];
  vi.stubGlobal(
    "MutationObserver",
    class {
      o: { cb: () => void; on: boolean };
      constructor(cb: () => void) {
        this.o = { cb, on: false };
        observers.push(this.o);
      }
      observe() {
        this.o.on = true;
      }
      disconnect() {
        this.o.on = false;
      }
    },
  );
  vi.stubGlobal("HTMLTextAreaElement", class {});
  vi.stubGlobal("HTMLInputElement", class {});
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 16));
  const doc = {
    activeElement: null as unknown,
    hidden: false,
    body: { appendChild() {} },
    addEventListener: listen,
    createElement: node,
  };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", {
    innerWidth: 420,
    innerHeight: 900,
    addEventListener() {},
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    matchMedia: () => ({ matches: false }),
  });
  const { startTips } = await import("./tip");
  startTips();
  const fire = (type: string, e: Record<string, unknown> = {}) => (on[type] ?? []).forEach((f) => f(e));
  /** The header's Calendar button (icon only: its name from `data-tip`). `covered`: under a view's
   * cover mark. */
  const control = {
    covered: false,
    isConnected: true,
    textContent: "",
    getAttribute: (k: string) => (k === "data-tip" ? "Calendar" : null),
    hasAttribute: () => false,
    contains: (other: unknown) => other === control,
    closest: (sel: string): unknown => (sel.includes("[data-tip]") ? control : control.covered && sel.includes("data-covered") ? {} : null),
    matches: (sel: string) => sel === ":focus-visible" || sel === ":hover",
    getBoundingClientRect: () => ({ left: 300, top: 10, width: 32, height: 32 }),
  };
  /** Parts of the page with no tooltip (the Calendar's days, the place it shows in). */
  const plain = () => ({ closest: () => null, matches: () => false });
  const days = plain();
  const stage = plain();
  const at = { x: 200, y: 300 };
  /** The pointer moves to (x, y), over `to`: its over, then its move (as the browser sends them). */
  const move = (x: number, y: number, to: unknown = stage) => {
    fire("pointerover", { target: to, pointerType: "mouse", buttons: 0, clientX: x, clientY: y });
    fire("pointermove", { clientX: x, clientY: y });
  };
  /** Esc: the view leaves, the keyboard goes back to the Calendar button. */
  const escBack = () => {
    fire("keydown", { key: "Escape" });
    doc.activeElement = control;
    fire("focusin", { target: control });
  };
  /** The view going from under the resting pointer: an out and an over where the pointer is. */
  const leaves = () => {
    fire("pointerout", { target: days, relatedTarget: stage, pointerType: "mouse", clientX: at.x, clientY: at.y });
    fire("pointerover", { target: stage, pointerType: "mouse", buttons: 0, clientX: at.x, clientY: at.y });
  };
  const tip = () => made.find((n) => n.className === "ztip");
  const showing = () => (tip()?.classList.contains("on") ? tip()!.kids[0]?.textContent : null);
  const changed = () => observers.filter((o) => o.on).forEach((o) => o.cb());
  return { fire, move, escBack, leaves, showing, control, at, stage, changed };
}

describe("the keyboard's tooltip, a view leaving from under a resting pointer (looks L1, tip.ts run)", () => {
  it("while it waits to show (Esc closing the Calendar, the pointer resting over it): it still shows", async () => {
    const p = await tips();
    p.move(p.at.x, p.at.y);
    await vi.advanceTimersByTimeAsync(2000);
    p.escBack();
    await vi.advanceTimersByTimeAsync(6);
    p.leaves();
    await vi.advanceTimersByTimeAsync(200);
    expect(p.showing()).toBe("Calendar");
  });

  it("once it shows: kept through the same; the pointer moving to a new place takes it away", async () => {
    const p = await tips();
    p.move(p.at.x, p.at.y);
    await vi.advanceTimersByTimeAsync(2000);
    p.escBack();
    await vi.advanceTimersByTimeAsync(200);
    expect(p.showing()).toBe("Calendar");
    p.leaves();
    await vi.advanceTimersByTimeAsync(50);
    expect(p.showing()).toBe("Calendar");
    p.move(p.at.x + 1, p.at.y);
    await vi.advanceTimersByTimeAsync(50);
    expect(p.showing()).toBeNull();
  });

  it("the pointer really moving while it waits: no keyboard tooltip (as before)", async () => {
    const p = await tips();
    p.move(p.at.x, p.at.y);
    await vi.advanceTimersByTimeAsync(2000);
    p.escBack();
    await vi.advanceTimersByTimeAsync(6);
    p.move(p.at.x + 40, p.at.y);
    p.fire("pointerout", { target: p.stage, relatedTarget: p.stage, pointerType: "mouse", clientX: p.at.x + 40, clientY: p.at.y });
    await vi.advanceTimersByTimeAsync(300);
    expect(p.showing()).toBeNull();
  });

  it("while it waits for a cover's mark to go (`showWhenReachable`): kept through the same, shows once the mark goes", async () => {
    const p = await tips();
    p.move(p.at.x, p.at.y);
    await vi.advanceTimersByTimeAsync(2000);
    p.control.covered = true;
    p.escBack();
    await vi.advanceTimersByTimeAsync(200);
    expect(p.showing()).toBeNull();
    p.leaves();
    p.control.covered = false;
    p.changed();
    await vi.advanceTimersByTimeAsync(50);
    expect(p.showing()).toBe("Calendar");
  });

  it("only the keyboard's: a hover tooltip still goes when the page changes under the resting pointer", async () => {
    const p = await tips();
    p.move(p.at.x, p.at.y, p.control);
    await vi.advanceTimersByTimeAsync(500);
    expect(p.showing()).toBe("Calendar");
    p.fire("pointerout", { target: p.control, relatedTarget: p.stage, pointerType: "mouse", clientX: p.at.x, clientY: p.at.y });
    await vi.advanceTimersByTimeAsync(50);
    expect(p.showing()).toBeNull();
  });
});

// ---- L2: a wheel during the crossfade ----

describe("a wheel during the crossfade ends it only when it begins a new gesture (looks L2)", () => {
  const wheels = new EventTarget();
  /** A wheel heard at `at` (`e.timeStamp`, the clock of `performance.now()`). */
  const wheel = (at: number) => {
    const e = new Event("wheel");
    Object.defineProperty(e, "timeStamp", { value: at });
    wheels.dispatchEvent(e);
  };
  /** A flick's momentum: a wheel every 16 ms from `from` until `to`; the last one's time. */
  const momentum = (from: number, to: number) => {
    let last = from;
    for (let at = from; at <= to; at += 16) wheel((last = at));
    return last;
  };
  /** The page, its wheels heard from the start (as the look's `init` does). */
  async function ready() {
    await testStore("?boards=sample");
    vi.stubGlobal("window", {
      addEventListener: wheels.addEventListener.bind(wheels),
      removeEventListener: wheels.removeEventListener.bind(wheels),
      matchMedia: () => ({ matches: false, addEventListener() {} }),
    });
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 0));
    const { crossfade, hearWheels, WHEEL_QUIET } = await import("./look.svelte");
    hearWheels();
    /** A crossfade asked at `click` (its `performance.now()`), and the means to end it. `before`:
     * between the click and its start (its frame for the parts set aside). */
    async function fade(click: number, before: () => void = () => {}) {
      let end!: () => void;
      const skip = vi.fn();
      const vt = { finished: new Promise<void>((r) => (end = r)), updateCallbackDone: Promise.resolve(), skipTransition: skip };
      vi.stubGlobal("document", {
        documentElement: { dataset: { mode: "light" }, style: {} },
        querySelector: () => null,
        hasFocus: () => true,
        visibilityState: "visible",
        startViewTransition: (cb: () => Promise<void>) => (void cb(), vt),
      });
      const now = vi.spyOn(performance, "now").mockReturnValue(click);
      const done = crossfade(async () => {});
      now.mockRestore();
      before();
      await done;
      const stop = async () => {
        end();
        await new Promise((r) => setTimeout(r, 0));
      };
      return { skip, stop };
    }
    return { fade, quiet: WHEEL_QUIET };
  }

  it("momentum still coming from a flick made before the click: the crossfade plays on", async () => {
    const { fade } = await ready();
    momentum(9_700, 10_000);
    const { skip, stop } = await fade(10_000);
    momentum(10_016, 10_800);
    await stop();
    expect(skip).not.toHaveBeenCalled();
  });

  it("a new gesture after the click (a quiet gap since the last wheel): it ends it, momentum before or not", async () => {
    const { fade, quiet } = await ready();
    expect(quiet).toBeGreaterThanOrEqual(100);
    expect(quiet).toBeLessThanOrEqual(150);
    momentum(19_700, 20_000);
    const { skip, stop } = await fade(20_000);
    // (The flick's momentum running on into the crossfade, then a pause, then the hand again.)
    const last = momentum(20_016, 20_300);
    expect(skip).not.toHaveBeenCalled();
    wheel(last + quiet);
    expect(skip).toHaveBeenCalledTimes(1);
    await stop();
  });

  it("a gap just short of the quiet time is still the same gesture", async () => {
    const { fade, quiet } = await ready();
    const last = momentum(29_700, 30_000);
    const { skip, stop } = await fade(30_000);
    wheel(last + quiet - 1);
    await stop();
    expect(skip).not.toHaveBeenCalled();
  });

  it("a gesture begun after the click, before the crossfade's start: its next wheel ends it", async () => {
    const { fade } = await ready();
    const { skip, stop } = await fade(40_000, () => wheel(40_005));
    expect(skip).not.toHaveBeenCalled();
    wheel(40_021);
    expect(skip).toHaveBeenCalledTimes(1);
    await stop();
  });
});

// ---- H1 end to end: look.svelte.ts's `applyMode` over the real lookAside ----

const W = 420;
const H = 900;
const HTML = "http://www.w3.org/1999/xhtml";
interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}
const box = (top: number, height: number, left = 0, width = W): Box => ({ top, bottom: top + height, left, right: left + width, width, height });
/** The docked panel's slide: how far right of where it shows it is now. */
const slide = { dx: 0 };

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

class El {
  kids: El[] = [];
  parent: El | null = null;
  style = new Style();
  namespaceURI = HTML;
  tagName = "DIV";
  isConnected = true;
  scrollHeight = 0;
  clientHeight = 0;
  scrollWidth = 0;
  clientWidth = 0;
  scrollTop = 0;
  scrollLeft = 0;
  currentCSSZoom = 1;
  /** In the docked panel: moves with its slide. */
  slides = false;
  css: Record<string, string>;
  constructor(
    public rect: Box,
    public className = "",
    css: Record<string, string> = {},
  ) {
    this.css = {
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
      ...css,
    };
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
    return this.parent?.kids[this.parent.kids.indexOf(this) + 1] ?? null;
  }
  get parentElement() {
    return this.parent;
  }
  getBoundingClientRect(): Box {
    const dx = this.slides ? slide.dx : 0;
    return dx ? { ...this.rect, left: this.rect.left + dx, right: this.rect.right + dx } : this.rect;
  }
  getElementsByTagName() {
    let n = 0;
    const walk = (e: El) => e.kids.forEach((k) => (n++, walk(k)));
    walk(this);
    return { length: n };
  }
  contains(other: unknown): boolean {
    return other === this || this.kids.some((k) => k.contains(other));
  }
  all(): El[] {
    return [this, ...this.kids.flatMap((k) => k.all())];
  }
}
/** A part with a few elements inside, two levels down. */
const part = (top: number, h: number, cls: string) => new El(box(top, h), cls).add(new El(box(top, h)).add(new El(box(top, h)), new El(box(top, h))), new El(box(top, h)));

/** The docked panel: its header, the capture line (its input), the Now card, and a board taller
 * than the window. */
function panel() {
  const body = new El(box(0, H));
  const shell = new El(box(0, H), "shell", { position: "fixed" });
  const header = part(0, 56, "header");
  const input = new El(box(72, 32), "input");
  const capture = new El(box(64, 48), "capture").add(new El(box(64, 48), "field").add(input, new El(box(72, 32)), new El(box(72, 32))));
  const now = part(120, 160, "now");
  const lines = Array.from({ length: 70 }, (_, i) => part(300 + i * 40, 36, "line"));
  const board = new El(box(300, 70 * 40), "board").add(...lines);
  body.add(shell.add(header, capture, now, board));
  for (const e of shell.all()) e.slides = true;
  return { body, header, capture, input, now, lines };
}
const aside = (e: El) => e.style.getPropertyValue("content-visibility") !== "";
const around = (e: El) => {
  const out: El[] = [];
  for (let x: El | null = e; x; x = x.parent) out.push(x);
  return out;
};

describe("docked, a saved mode that isn't Windows': the start, end to end (looks H1)", () => {
  async function start() {
    const { store } = await testStore("?boards=sample");
    const p = panel();
    const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
    const doc = { documentElement: root, body: p.body, activeElement: p.body as unknown, visibilityState: "visible", scrollingElement: null };
    const frames: (() => void)[] = [];
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", { innerWidth: W, innerHeight: H, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
    vi.stubGlobal("getComputedStyle", (el: El) => el.css);
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    vi.stubGlobal("requestIdleCallback", (f: (d: IdleDeadline) => void) => setTimeout(() => f({ didTimeout: false, timeRemaining: () => 40 } as IdleDeadline)));
    const { look, applyMode } = await import("./look.svelte");
    const lookAside = await import("./lookAside");
    lookAside.resetAsideForTests();
    const frame = () => frames.splice(0).forEach((f) => f());
    return { store, look, applyMode, ...lookAside, p, root, doc, frame };
  }
  const dark = { mode: "dark", from: "19:00", until: "07:00" };
  const windows = { mode: "windows", from: "19:00", until: "07:00" };

  it("Dark saved on a light Windows: nothing set aside while the panel waits off the window, the capture line can take the keyboard; once it shows, a switch sets aside only what is out of sight", async () => {
    const s = await start();
    // main.ts: until the settings are read, as Windows says (light). App: the panel not shown yet.
    slide.dx = W + 40;
    s.applyMode(false);
    s.pageInPlace(false);
    s.look.systemDark = false;
    await s.store.setSetting("dark_mode", dark);
    expect(s.look.dark).toBe(true);
    // The look's effect once the settings are read (init: `$effect(() => applyMode(this.dark))`;
    // Node runs no effects).
    s.applyMode(s.look.dark);
    expect(s.root.dataset.mode).toBe("dark");
    expect(s.p.body.all().filter(aside)).toEqual([]);
    s.frame();
    expect(s.asideHeld()).toBe(false);
    // The slide in: App says the panel shows, its start focus lands in the capture line, whole.
    slide.dx = 0;
    s.pageInPlace(true);
    s.doc.activeElement = s.p.input;
    expect(around(s.p.input).some(aside)).toBe(false);
    // A later switch (Windows', the clock's): the board's far lines set aside, nothing in sight.
    await s.store.setSetting("dark_mode", windows);
    s.applyMode(s.look.dark);
    expect(s.root.dataset.mode).toBe("light");
    expect(s.p.lines.filter(aside).length).toBeGreaterThan(40);
    expect([s.p.header, s.p.capture, s.p.now, ...s.p.lines.filter((l) => l.rect.top < H)].some(aside)).toBe(false);
    expect(around(s.p.input).some(aside)).toBe(false);
    s.frame();
    await new Promise((r) => setTimeout(r, 30));
    expect(s.p.body.all().filter(aside)).toEqual([]);
    slide.dx = 0;
  });

  it("(what the guard holds back: had the page been taken as shown, the header, the capture line and the Now card were set aside before the slide)", async () => {
    const s = await start();
    slide.dx = W + 40;
    s.applyMode(false);
    s.pageInPlace(true);
    s.look.systemDark = false;
    await s.store.setSetting("dark_mode", dark);
    s.applyMode(s.look.dark);
    expect([s.p.header, s.p.capture, s.p.now].every(aside)).toBe(true);
    s.frame();
    await new Promise((r) => setTimeout(r, 30));
    slide.dx = 0;
    s.resetAsideForTests();
  });
});
