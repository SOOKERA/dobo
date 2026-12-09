// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Last smoothness fix round, looks: a change that just applies (quick, reduced motion) and the
// clock's or Windows' switch check the parts set aside before the change is made (looks M2), and a
// quick second click on the sun / moon flips back (looks L2). The check itself (M1) and the walk:
// lookAside.test.ts.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const log: string[] = [];
vi.mock("./lookAside", () => ({
  asideHeld: () => false,
  setAside: () => {
    log.push("set aside");
    return { check: () => log.push("check"), release: () => log.push("release") };
  },
}));

import { testStore } from "./testStore";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample");
});
afterEach(() => {
  log.length = 0;
});

/** A page that shows (no View Transitions, or reduced motion): frames run on timers. */
function showing(reduced: boolean) {
  const frames: (() => void)[] = [];
  vi.stubGlobal("document", { documentElement: { dataset: { mode: "light" }, style: {} }, querySelector: () => null, hasFocus: () => true, visibilityState: "visible", ...(reduced ? { startViewTransition: () => ({}) } : {}) });
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, matchMedia: (q: string) => ({ matches: reduced && q.includes("reduce"), addEventListener() {} }) });
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  const frame = () => {
    log.push("frame");
    for (const f of frames.splice(0)) f();
  };
  return { frame };
}

describe("a change that just applies (looks M2)", () => {
  it("sets the parts aside, checks them in a frame of their own, and only then makes the change; let back in once drawn", async () => {
    const { crossfade } = await import("./look.svelte");
    for (const reduced of [false, true]) {
      const { frame } = showing(reduced);
      const done = crossfade(async () => void log.push("change"));
      await new Promise((r) => setTimeout(r, 0));
      expect(log).toEqual(["set aside"]);
      frame();
      // (The change in a task after the frame that checked.)
      expect(log).toEqual(["set aside", "frame", "check"]);
      await new Promise((r) => setTimeout(r, 5));
      expect(log).toEqual(["set aside", "frame", "check", "change"]);
      await done;
      frame();
      expect(log.slice(-1)).toEqual(["release"]);
      log.length = 0;
    }
  });
  it("two quick changes: the second set aside and checked once the first is made, made after it", async () => {
    const { crossfade } = await import("./look.svelte");
    const { frame } = showing(true);
    const a = crossfade(async () => void log.push("A"));
    const b = crossfade(async () => void log.push("B"));
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 5));
      frame();
    }
    await Promise.all([a, b]);
    const seen = log.filter((x) => x !== "frame" && x !== "release");
    expect(seen).toEqual(["set aside", "check", "A", "set aside", "check", "B"]);
  });
  it("the clock's or Windows' switch: checked at once, before the mode is set", async () => {
    const { applyMode } = await import("./look.svelte");
    const root = { dataset: { mode: "light" } as Record<string, string>, style: {} as Record<string, string> };
    vi.stubGlobal("document", { documentElement: root, visibilityState: "visible" });
    const frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    const seen: string[] = [];
    const was = log.length;
    applyMode(true);
    seen.push(...log.slice(was), `mode ${root.dataset.mode}`);
    expect(seen).toEqual(["set aside", "check", "mode dark"]);
    frames.splice(0).forEach((f) => f());
    expect(log.slice(-1)).toEqual(["release"]);
  });
});

describe("the sun / moon clicked twice quickly (looks L2)", () => {
  it("flips from the mode last asked while that change is on its way: the second click flips back", async () => {
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
    vi.stubGlobal("document", { documentElement: { dataset: {}, style: {} }, querySelector: () => null, hasFocus: () => true });
    const { look } = await import("./look.svelte");
    const hours = { from: "19:00", until: "07:00" };
    await look.setDarkMode({ mode: "light", ...hours });
    expect(look.dark).toBe(false);
    expect(look.darkAsked).toBe(false);
    // (The header's flip, twice before the first change is made.)
    const flip = () => look.setDarkMode({ ...hours, mode: look.darkAsked ? "light" : "dark" });
    // (The page showing: the change waits for a frame, as a crossfade's does.)
    const { frame } = showing(false);
    const first = flip();
    expect(look.darkAsked).toBe(true);
    expect(look.dark).toBe(false);
    const second = flip();
    expect(look.darkAsked).toBe(false);
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 5));
      frame();
    }
    await Promise.all([first, second]);
    expect(look.dark).toBe(false);
    expect(s.store.settings.dark_mode).toMatchObject({ mode: "light" });
    // (Nothing asked any more: what shows.)
    expect(look.darkAsked).toBe(look.dark);
    const third = flip();
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 5));
      frame();
    }
    await third;
    expect(look.dark).toBe(true);
  });
});
