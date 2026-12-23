// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W2b extra round (design/canvas/audit/W2b-fixes.md), as it behaves: a copy owed ("not
// just now") asked again at each settle and by nothing else (L1); a retry's back-off joined by a
// second asker, both told once, a cancel never taking a newer ask (L2); words pasted while typed
// in stay words (L3); a note's moving picture on the Wall still until hovered (L4); and the rules
// the components use, moved out so they are tested as they behave (L5): the settle clock (its
// hold always let go, the Wall's teardown too), the pictures drawn and their tiers, the small
// places' copies, a picture carried out of a card, the box held during a corner pull, the Wall
// button's name, the menu's pages, the screen's scale followed, a flight (the place hidden then
// shown as it was, the copy faded whatever happens) and the copy handed over by a take-out.
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeldBox, PictureCarry, SettleClock, menuPlace, noteCardShows, notesPageKey, picsNear, typedPaste, wallButtonName } from "./wallPics";
import { PictureShow, askSmall, type ShowKit, type SmallKit } from "./wallPicShow";
import { GhostHand, runFlight, type FlightBox, type FlightMoves } from "./picFlight";
import { Ladder, Screen, type LadderApi, type RungAnswer } from "./thumbs.svelte";
import { NOT_OURS } from "./ownFiles";
import type { Camera } from "./wallGeo";
import type { WallItem } from "./types";

const flush = () => new Promise((r) => setTimeout(r, 0));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function row(over: Partial<WallItem> = {}): WallItem {
  return { id: "p", board: "1", kind: "picture", note_id: null, path: "C:\\d\\pictures\\1-0.jpg", sha256: null, px_w: 4000, px_h: 3000, text: null, x: 0, y: 0, w: 480, h: 360, rotation: 0, z: 0, style: {}, created_at: 0, deleted_at: null, ...over };
}

function later<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

/** A backend whose `wallThumb` answers the test answers by hand. */
function api() {
  const calls: { path: string; long: number; answer: ReturnType<typeof later<string | null>> }[] = [];
  const a: LadderApi = {
    wallThumb: (path, long) => {
      const answer = later<string | null>();
      calls.push({ path, long, answer });
      return answer.promise;
    },
    wallMoving: async () => null,
  };
  return { a, calls };
}

afterEach(() => vi.useRealTimers());

describe("a copy owed is asked again at the next settle, and by nothing else (L1)", () => {
  /** A show over a ladder the test answers by hand. */
  function kit() {
    const asks: { long: number; then: (f: RungAnswer) => void; stopped: boolean }[] = [];
    const k: ShowKit = {
      api: { wallThumb: async () => null, wallMoving: async () => null },
      fileSrc: (f) => `asset:${f}`,
      ladder: {
        ask: (_a, _p, long, _r, then) => {
          const a = { long, then, stopped: false };
          asks.push(a);
          return () => void (a.stopped = true);
        },
        made: () => [],
      },
      decodes: { run: async () => true },
    };
    return { show: new PictureShow(k), asks };
  }

  it("'not just now': owed, asked again as the view settles (same size wanted), then nothing more", async () => {
    const { show, asks } = kit();
    show.want(512, "x", [], () => 0);
    expect(asks.length).toBe(1);
    // A settle before any answer: nothing owed, nothing asked.
    show.settled();
    expect(asks.length).toBe(1);
    asks[0].then(undefined);
    expect(show.owed).toBe(true);
    show.settled();
    expect(asks.map((a) => a.long)).toEqual([512, 512]);
    expect(show.owed).toBe(false);
    // (Asked once per settle: a second settle meanwhile asks nothing more.)
    show.settled();
    expect(asks.length).toBe(2);
    asks[1].then("x.L512");
    await flush();
    expect([show.shown?.size, show.owed]).toEqual([512, false]);
    show.settled();
    expect(asks.length).toBe(2);
  });

  it("owed again after another 'not just now'; let go (the view moved on), nothing owed", () => {
    const { show, asks } = kit();
    const stop = show.want(1024, "x", [], () => 0);
    asks[0].then(undefined);
    show.settled();
    asks[1].then(undefined);
    expect(show.owed).toBe(true);
    stop();
    expect(show.owed).toBe(false);
    show.settled();
    expect(asks.length).toBe(2);
    expect(asks.every((a) => a.stopped)).toBe(true);
  });

  it("null (can't be) is the tile, never owed", () => {
    const { show, asks } = kit();
    show.want(256, "x", [], () => 0);
    asks[0].then(null);
    expect([show.failed, show.owed]).toEqual([true, false]);
    show.settled();
    expect(asks.length).toBe(1);
  });

  it("over the real ladder: past its last try, the next settle asks Rust again", async () => {
    const { a, calls } = api();
    const ladder = new Ladder(2, [1]);
    const show = new PictureShow({ api: a, fileSrc: (f) => f, ladder, decodes: { run: async () => true } });
    show.want(1024, "x", [], () => 0);
    calls[0].answer.reject("held");
    await wait(15);
    calls[1].answer.reject("held");
    await flush();
    expect([calls.length, show.owed]).toEqual([2, true]);
    show.settled();
    expect(calls.length).toBe(3);
    calls[2].answer.resolve("x.L1024");
    await flush();
    await flush();
    expect(show.shown?.url).toBe("x.L1024");
  });
});

describe("a retry's back-off never leaves another asker waiting (L2)", () => {
  it("a second asker during the back-off joins it: one call, both told once", async () => {
    const { a, calls } = api();
    const l = new Ladder(2, [10]);
    const one: RungAnswer[] = [];
    const two: RungAnswer[] = [];
    l.ask(a, "x", 256, () => 0, (f) => one.push(f));
    calls[0].answer.reject("held");
    await flush();
    // (Resting: the WallCount card asks the same copy.)
    l.ask(a, "x", 256, () => 1, (f) => two.push(f));
    expect(calls.length).toBe(1);
    await wait(25);
    expect(calls.length).toBe(2);
    calls[1].answer.resolve("x.L256");
    await flush();
    expect([one, two]).toEqual([["x.L256"], ["x.L256"]]);
  });

  it("the first asker gone during the back-off: the second is still told", async () => {
    const { a, calls } = api();
    const l = new Ladder(2, [10]);
    const two: RungAnswer[] = [];
    const stop = l.ask(a, "x", 256, () => 0, () => {});
    calls[0].answer.reject("held");
    await flush();
    stop();
    l.ask(a, "x", 256, () => 0, (f) => two.push(f));
    await wait(25);
    expect(calls.length).toBe(2);
    calls[1].answer.resolve("x.L256");
    await flush();
    expect(two).toEqual(["x.L256"]);
  });

  it("a cancel never takes a newer ask of the same copy out of the queue", async () => {
    const { a, calls } = api();
    // (One call out at a time: the others wait in the queue.)
    const l = new Ladder(1, [10]);
    l.ask(a, "busy", 256, () => 0, () => {});
    const stopOld = l.ask(a, "x", 512, () => 0, () => {});
    stopOld();
    const got: RungAnswer[] = [];
    l.ask(a, "x", 512, () => 0, (f) => got.push(f));
    // The old ask's cancel, called again late, leaves the newer one where it is.
    stopOld();
    calls[0].answer.resolve("busy.L256");
    await flush();
    expect(calls.map((c) => `${c.path}|${c.long}`)).toEqual(["busy|256", "x|512"]);
    calls[1].answer.resolve("x.L512");
    await flush();
    expect(got).toEqual(["x.L512"]);
  });

  it("nobody wanting it as its back-off ends: no call, and its tries start again with the next ask", async () => {
    const { a, calls } = api();
    const l = new Ladder(2, [5, 5]);
    const stop = l.ask(a, "x", 256, () => 0, () => {});
    calls[0].answer.reject("held");
    await flush();
    stop();
    await wait(15);
    expect(calls.length).toBe(1);
    const told: RungAnswer[] = [];
    l.ask(a, "x", 256, () => 0, (f) => told.push(f));
    expect(calls.length).toBe(2);
    calls[1].answer.reject("held");
    await wait(15);
    // (Its full back-off again: a retry, not "not just now" at once.)
    expect([calls.length, told]).toEqual([3, []]);
  });
});

describe("words pasted while typed in stay words (L3)", () => {
  it("text beside a picture (Word, Excel) while typing: the field's own paste", () => {
    expect(typedPaste({ typing: true, text: "Brief for Monday" })).toBe(true);
    // A picture alone (a screenshot), or nothing typed in: not the field's.
    expect(typedPaste({ typing: true, text: "" })).toBe(false);
    expect(typedPaste({ typing: true, text: "  \n" })).toBe(false);
    expect(typedPaste({ typing: false, text: "Brief" })).toBe(false);
  });
});

describe("a note's moving picture on the Wall: still until hovered, as its loose pictures (L4)", () => {
  const got = (m: Record<number, RungAnswer>) => (long: number) => m[long];
  it("a still one: its 1024 copy; that small, itself", () => {
    expect(noteCardShows({ path: "a.jpg", moving: null, live: false, got: got({}) })).toEqual({ show: "wait", ask: 1024 });
    expect(noteCardShows({ path: "a.jpg", moving: null, live: false, got: got({ 1024: "a.L1024" }) })).toEqual({ show: "rung", long: 1024, file: "a.L1024" });
    expect(noteCardShows({ path: "a.jpg", moving: null, live: false, got: got({ 1024: null }) })).toEqual({ show: "original" });
    // (Hovered changes nothing for a still one.)
    expect(noteCardShows({ path: "a.png", moving: null, live: true, got: got({ 1024: null }) })).toEqual({ show: "original" });
  });

  it("a moving one: a still copy, the biggest of 1024 or less, down to its smallest; never itself unless hovered", () => {
    const gif = "b.gif";
    expect(noteCardShows({ path: gif, moving: 2_000_000, live: false, got: got({ 1024: "b.L1024" }) })).toEqual({ show: "rung", long: 1024, file: "b.L1024" });
    // A GIF of 600: no 1024, its 512.
    expect(noteCardShows({ path: gif, moving: 2_000_000, live: false, got: got({ 1024: null }) })).toEqual({ show: "wait", ask: 512 });
    expect(noteCardShows({ path: gif, moving: 2_000_000, live: false, got: got({ 1024: null, 512: "b.L512" }) })).toEqual({ show: "rung", long: 512, file: "b.L512" });
    // A tiny one: its smallest (a still at its own size).
    expect(noteCardShows({ path: gif, moving: 40_000, live: false, got: got({ 1024: null, 512: null, 256: "b.L256" }) })).toEqual({ show: "rung", long: 256, file: "b.L256" });
    // Hovered: it plays, up to 8 MB.
    expect(noteCardShows({ path: gif, moving: 2_000_000, live: true, got: got({}) })).toEqual({ show: "original" });
    expect(noteCardShows({ path: gif, moving: 9_000_000, live: true, got: got({ 1024: "b.L1024" }) })).toEqual({ show: "rung", long: 1024, file: "b.L1024" });
  });

  it("one that may move and hasn't said: held still, even hovered", () => {
    expect(noteCardShows({ path: "c.webp", moving: undefined, live: true, got: got({ 1024: null }) })).toEqual({ show: "wait", ask: 512 });
    // Said still: itself when that small.
    expect(noteCardShows({ path: "c.webp", moving: null, live: false, got: got({ 1024: null }) })).toEqual({ show: "original" });
  });
});

describe("the settle clock: the hold always let go (L5)", () => {
  function clock() {
    const holds: boolean[] = [];
    const settled: number[] = [];
    let now = 1;
    const c = new SettleClock<number>({ hold: (on) => holds.push(on), settle: (v) => settled.push(v), now: () => now }, 150);
    return { c, holds, settled, set: (v: number) => (now = v) };
  }

  it("held while the camera moves, settled where it is 150 ms after the last move, let go then", () => {
    vi.useFakeTimers();
    const { c, holds, settled, set } = clock();
    c.moved(true);
    set(2);
    vi.advanceTimersByTime(100);
    c.moved(true);
    set(3);
    vi.advanceTimersByTime(100);
    expect([holds, settled]).toEqual([[true, true], []]);
    vi.advanceTimersByTime(60);
    expect([holds, settled]).toEqual([[true, true, false], [3]]);
  });

  it("not live (the Wall not shown): never held, still settled", () => {
    vi.useFakeTimers();
    const { c, holds, settled } = clock();
    c.moved(false);
    vi.advanceTimersByTime(200);
    expect([holds, settled]).toEqual([[false], [1]]);
  });

  it("the Wall going mid-gesture lets the hold go, settles nothing; with nothing pending, does nothing", () => {
    vi.useFakeTimers();
    const { c, holds, settled } = clock();
    c.moved(true);
    c.stop();
    vi.advanceTimersByTime(500);
    expect([holds, settled]).toEqual([[true, false], []]);
    c.stop();
    expect(holds).toEqual([true, false]);
  });

  it("with the real ladder: a gesture cut short by the teardown sends the bigger asks", async () => {
    vi.useFakeTimers();
    const { a, calls } = api();
    const ladder = new Ladder();
    const c = new SettleClock<number>({ hold: (on) => ladder.hold(on), settle: () => {}, now: () => 0 });
    c.moved(true);
    ladder.ask(a, "big", 1024, () => 0, () => {});
    expect(calls.length).toBe(0);
    c.stop();
    expect(calls.map((x) => `${x.path}|${x.long}`)).toEqual(["big|1024"]);
  });

  it("a jump settles at once", () => {
    vi.useFakeTimers();
    const { c, holds, settled } = clock();
    c.moved(true);
    c.at(7);
    vi.advanceTimersByTime(500);
    expect([holds, settled]).toEqual([[true, false], [7]]);
  });
});

describe("the pictures drawn: tiers and ranks from where the view settled (L5)", () => {
  const stage = { w: 1000, h: 800 };
  it("one come near only mid-gesture is far; rank from the settled view's middle; in view now", () => {
    const settled: Camera = { x: 0, y: 0, zoom: 1 };
    const now: Camera = { x: -2000, y: 0, zoom: 1 };
    const a = row({ id: "a", x: 400, y: 300, w: 200, h: 200 });
    const b = row({ id: "b", x: 2400, y: 300, w: 200, h: 200 });
    const c = row({ id: "c", x: 9000, y: 300, w: 200, h: 200 });
    const out = picsNear([a, b, c], now, settled, stage, new Set());
    const by = Object.fromEntries(out.map((p) => [p.row.id, p]));
    expect(Object.keys(by).sort()).toEqual(["a", "b"]);
    expect([by.b.tier, by.b.view]).toEqual(["far", true]);
    expect([by.a.tier, by.a.view]).toEqual(["near", false]);
    // (a's middle is the settled view's: rank 0.)
    expect(by.a.rank).toBe(0);
    expect(by.b.rank).toBe(2000);
    // Selected far away: drawn, far.
    expect(picsNear([c], now, settled, stage, new Set(["c"]))[0].tier).toBe("far");
    // Not laid out: none.
    expect(picsNear([a], now, settled, { w: 0, h: 0 }, new Set())).toEqual([]);
  });
});

describe("the small places' copies (L5)", () => {
  function small(over: { moving?: Promise<number | null | undefined>; src?: (p: string) => string } = {}) {
    const asks: { long: number; then: (f: RungAnswer) => void; stopped: boolean }[] = [];
    const kit: SmallKit = {
      api: { wallThumb: async () => null, wallMoving: async () => null },
      src: over.src ?? ((p) => `asset:${p}`),
      ladder: {
        ask: (_a, _p, long, _r, then) => {
          const a = { long, then, stopped: false };
          asks.push(a);
          return () => void (a.stopped = true);
        },
        moving: () => over.moving ?? Promise.resolve(null),
      },
    };
    return { kit, asks };
  }

  it("its smallest copy; nothing told until it is known", () => {
    const { kit, asks } = small();
    const told: string[] = [];
    askSmall(kit, row(), () => 0, (u) => told.push(u));
    expect([asks.map((a) => a.long), told]).toEqual([[256], []]);
    asks[0].then("x.L256");
    expect(told).toEqual(["asset:x.L256"]);
  });

  it("none made: a big one a stand-in, a small still one itself, a file not Dobo's own a stand-in", () => {
    const big = small();
    const told: string[] = [];
    askSmall(big.kit, row(), () => 0, (u) => told.push(u));
    big.asks[0].then(null);
    const tiny = small();
    askSmall(tiny.kit, row({ px_w: 200, px_h: 100 }), () => 0, (u) => told.push(u));
    tiny.asks[0].then(null);
    const away = small({ src: () => NOT_OURS });
    askSmall(away.kit, row(), () => 0, (u) => told.push(u));
    away.asks[0].then("x.L256");
    expect(told).toEqual(["none", "asset:C:\\d\\pictures\\1-0.jpg", "none"]);
  });

  it("a small one that may move: itself only once said still; let go, nothing told", async () => {
    const said = later<number | null | undefined>();
    const { kit, asks } = small({ moving: said.promise });
    const told: string[] = [];
    askSmall(kit, row({ path: "C:\\d\\pictures\\2-0.gif", px_w: 200, px_h: 100 }), () => 0, (u) => told.push(u));
    asks[0].then(null);
    expect(told).toEqual(["none"]);
    said.resolve(null);
    await flush();
    expect(told).toEqual(["none", "asset:C:\\d\\pictures\\2-0.gif"]);
    const gone = small();
    const late: string[] = [];
    askSmall(gone.kit, row(), () => 0, (u) => late.push(u))();
    expect(gone.asks[0].stopped).toBe(true);
    gone.asks[0].then("x.L256");
    expect(late).toEqual([]);
  });
});

describe("a note's picture carried out of its card (L5)", () => {
  function carry() {
    const log: string[] = [];
    let n = 0;
    const c = new PictureCarry<string>(
      { x: 100, y: 100 },
      {
        lift: () => (log.push("lift"), `ghost${++n}`),
        follow: (g, at) => void log.push(`follow ${g} ${at.x}`),
        drop: (g) => void log.push(`drop ${g}`),
        out: (g, at) => void log.push(`out ${g} ${at.x},${at.y}`),
        end: () => void log.push("end"),
      },
    );
    return { c, log };
  }
  const paper = () => ({ overCard: false, overChrome: false, overPaper: true });

  it("nothing until 6 px; then one copy follows; let go on the paper, handed to the Wall once", () => {
    const { c, log } = carry();
    c.move({ x: 104, y: 100 });
    expect(log).toEqual([]);
    c.move({ x: 107, y: 100 });
    c.move({ x: 300, y: 100 });
    c.up({ x: 300, y: 200 }, paper);
    c.up({ x: 300, y: 200 }, paper);
    expect(log).toEqual(["lift", "follow ghost1 107", "follow ghost1 300", "end", "out ghost1 300,200"]);
  });

  it("let go on a card, the dock or off the paper: the copy goes, nothing taken out", () => {
    for (const under of [{ overCard: true, overChrome: false, overPaper: true }, { overCard: false, overChrome: true, overPaper: true }, { overCard: false, overChrome: false, overPaper: false }]) {
      const { c, log } = carry();
      c.move({ x: 200, y: 100 });
      c.up({ x: 200, y: 100 }, () => under);
      expect(log).toEqual(["lift", "follow ghost1 200", "drop ghost1", "end"]);
    }
  });

  it("Esc while carried ends it (taken), the let go after takes nothing; Esc before, not taken", () => {
    const { c, log } = carry();
    expect(c.escape()).toBe(false);
    c.move({ x: 200, y: 100 });
    expect(c.escape()).toBe(true);
    c.up({ x: 200, y: 100 }, paper);
    c.move({ x: 300, y: 100 });
    expect(log).toEqual(["lift", "follow ghost1 200", "drop ghost1", "end"]);
  });

  it("a click (no carry): nothing read under the pointer, nothing taken out", () => {
    const { c, log } = carry();
    const under = vi.fn(paper);
    c.up({ x: 100, y: 100 }, under);
    expect([log, under.mock.calls.length]).toEqual([["end"], 0]);
  });
});

describe("the components' small rules (L5)", () => {
  it("the box held while a corner is pulled (L8)", () => {
    const h = new HeldBox();
    expect(h.of({ w: 480, h: 360 }, false)).toEqual({ w: 480, h: 360 });
    expect(h.of({ w: 900, h: 700 }, true)).toEqual({ w: 480, h: 360 });
    expect(h.of({ w: 960, h: 720 }, false)).toEqual({ w: 960, h: 720 });
  });

  it("the Wall button's name says what is on it (L4)", () => {
    const say = (k: string, p?: { n: number }) => (p ? k.replace("{n}", String(p.n)) : k);
    expect(wallButtonName(0, say)).toBe("Wall");
    expect(wallButtonName(10, say)).toBe("Wall, 10 things on the wall");
  });

  it("the picture menu's pages: Left or Backspace back, Right in; placed again as it turns (L10)", () => {
    expect(notesPageKey("ArrowLeft", true)).toBe("back");
    expect(notesPageKey("Backspace", true)).toBe("back");
    expect(notesPageKey("ArrowRight", true)).toBeNull();
    expect(notesPageKey("ArrowRight", false)).toBe("open");
    expect(notesPageKey("ArrowLeft", false)).toBeNull();
    expect(notesPageKey("Backspace", false)).toBeNull();
    const at = { x: 10, y: 20 };
    const motion = { y: -4 };
    expect(menuPlace(at, false, motion).at).toBe(at);
    const turned = menuPlace(at, true, motion);
    expect([turned.at, turned.at === at, turned.motion]).toEqual([at, false, motion]);
    expect(menuPlace(null, true, motion).at).toBeNull();
  });

  it("the screen's scale followed as the window moves to another screen (L7)", () => {
    const listeners: (() => void)[] = [];
    const win = { devicePixelRatio: 1.5, matchMedia: () => ({ addEventListener: (_: string, f: () => void) => listeners.push(f) }) } as unknown as Window;
    const s = new Screen(win);
    expect(s.scale).toBe(1.5);
    (win as { devicePixelRatio: number }).devicePixelRatio = 2;
    listeners.shift()!();
    expect(s.scale).toBe(2);
    expect(listeners.length).toBe(1);
    expect(new Screen(null).scale).toBe(1);
  });
});

describe("a flight, as the Wall runs it (L5)", () => {
  const view: FlightBox = { left: 0, top: 0, width: 1440, height: 900 };
  /** A fake element: its box, its style. */
  const el = (box: FlightBox, opacity = "") => ({ getBoundingClientRect: () => box, style: { opacity } }) as unknown as HTMLElement;
  function moves(over: Partial<FlightMoves> = {}) {
    const log: string[] = [];
    const m: FlightMoves = {
      flier: (src) => (log.push(`flier ${src}`), el(view)),
      flyTo: async () => void log.push("fly"),
      whenReady: async (ready) => void log.push(`ready ${ready()}`),
      landed: () => void log.push("landed"),
      fadeIn: () => void log.push("fadeIn"),
      ...over,
    };
    return { m, log };
  }
  const from: FlightBox = { left: 100, top: 100, width: 200, height: 150 };
  const to: FlightBox = { left: 700, top: 300, width: 248, height: 150 };

  it("a copy flies from where it was; the place hidden meanwhile, shown again as it was; the copy fades", async () => {
    const place = el(to, "0.5");
    const { m, log } = moves({
      flyTo: async () => {
        log.push(`fly, place at ${place.style.opacity}`);
      },
    });
    expect(await runFlight({ from, src: "x.L256", ghost: null }, { at: () => place, ready: () => true, view: () => view, reduce: false }, m)).toBe("fly");
    expect(log).toEqual(["flier x.L256", "fly, place at 0", "ready true", "landed"]);
    expect(place.style.opacity).toBe("0.5");
  });

  it("the copy handed over flies (no new one); a flight that fails on the way still shows the place and fades the copy", async () => {
    const place = el(to);
    const ghost = el(from);
    const { m, log } = moves({ flyTo: async () => Promise.reject(new Error("gone")) });
    await expect(runFlight({ from, src: null, ghost }, { at: () => place, ready: () => true, view: () => view, reduce: false }, m)).rejects.toThrow("gone");
    expect(log).toEqual(["landed"]);
    expect(place.style.opacity).toBe("");
  });

  it("reduced motion or an end out of sight: the handed copy fades where it is, the place fades in; nothing drawn there: nothing", async () => {
    const ghost = el(from);
    const a = moves();
    expect(await runFlight({ from, src: null, ghost }, { at: () => el(to), ready: () => true, view: () => view, reduce: true }, a.m)).toBe("fade");
    expect(a.log).toEqual(["landed", "fadeIn"]);
    const b = moves();
    expect(await runFlight({ from: { ...from, left: 5000 }, src: "x", ghost: null }, { at: () => el(to), ready: () => true, view: () => view, reduce: false }, b.m)).toBe("fade");
    expect(b.log).toEqual(["fadeIn"]);
    const c = moves();
    expect(await runFlight({ from, src: null, ghost }, { at: () => null, ready: () => true, view: () => view, reduce: false }, c.m)).toBe("none");
    expect(c.log).toEqual(["landed"]);
  });

  it("a take-out's copy: taken by its flight, else (refused, no flight) faded, never left on the page", async () => {
    const faded: unknown[] = [];
    const hand = new GhostHand((g) => void faded.push(g));
    const ghost = el(from);
    // Refused: no flight took it.
    expect(await hand.with(ghost, async () => null)).toBeNull();
    expect(faded).toEqual([ghost]);
    // Taken out: the flight told meanwhile takes it (once).
    let took: HTMLElement | null = null;
    await hand.with(ghost, async () => {
      took = hand.take();
      expect(hand.take()).toBeNull();
      return "row";
    });
    expect([took, faded.length]).toEqual([ghost, 1]);
    // The write throwing: faded all the same.
    await expect(hand.with(ghost, async () => Promise.reject(new Error("refused")))).rejects.toThrow();
    expect(faded.length).toBe(2);
  });
});
