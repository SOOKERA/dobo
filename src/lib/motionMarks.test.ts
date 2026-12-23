// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Full audit F8: a box easing its height leaves content moving by its own transition to it,
// known from that transition (never asked of the page: speed M8), and an open Inbox's share of
// the board over the Calendar eases in and out (regressions M2).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arrive, card, easeShare, leave, movesItself } from "./motion";

let now = 1000;
let reduce = false;
beforeEach(() => {
  now = 1000;
  reduce = false;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("window", { matchMedia: () => ({ matches: reduce }) });
  vi.stubGlobal("getComputedStyle", () => ({ height: "40px", marginTop: "0", marginBottom: "0", paddingTop: "0", paddingBottom: "0", borderTopWidth: "0", borderBottomWidth: "0" }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("content moving by its own transition", () => {
  it("is known as moving from its start to its end (its delay included)", () => {
    const el = {} as Element;
    expect(movesItself(el)).toBe(false);
    arrive(el, { delay: 90, duration: 240 });
    expect(movesItself(el)).toBe(true);
    now += 329;
    expect(movesItself(el)).toBe(true);
    now += 2;
    expect(movesItself(el)).toBe(false);
  });
  it("a card coming or going, a face leaving", () => {
    const c = {} as Element;
    const l = {} as Element;
    card(c, { duration: 300 });
    leave(l, { duration: 140 });
    expect(movesItself(c) && movesItself(l)).toBe(true);
    now += 200;
    expect(movesItself(c)).toBe(true);
    expect(movesItself(l)).toBe(false);
  });
});

describe("an Inbox's share eased", () => {
  const body = (h: number, others: Animation[] = []) => {
    const made: { frames: Keyframe[]; opts: KeyframeAnimationOptions }[] = [];
    const el = {
      isConnected: true,
      style: { overflow: "" },
      getAnimations: () => others,
      getBoundingClientRect: () => ({ height: h }),
      animate(frames: Keyframe[], opts: KeyframeAnimationOptions) {
        made.push({ frames, opts });
        return { id: "", onfinish: null, oncancel: null, cancel() {} } as unknown as Animation;
      },
    } as unknown as HTMLElement;
    return { el, made };
  };
  it("eases from the height it had to the one it has, clipped on the way", () => {
    const { el, made } = body(272);
    const a = easeShare(el, 537, 240);
    expect(a?.id).toBe("inbox-share");
    expect(made[0].frames).toEqual([{ maxHeight: "537px" }, { maxHeight: "272px" }]);
    expect(made[0].opts.duration).toBe(240);
    expect(el.style.overflow).toBe("clip");
  });
  it("nothing to ease: the same height, reduced motion, or its own fold under way", () => {
    expect(easeShare(body(272).el, 272.4, 240)).toBeNull();
    reduce = true;
    expect(easeShare(body(272).el, 537, 240)).toBeNull();
    reduce = false;
    expect(easeShare(body(272, [{ id: "" } as Animation]).el, 537, 240)).toBeNull();
  });
});
