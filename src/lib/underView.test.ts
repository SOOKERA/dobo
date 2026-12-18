// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it, vi } from "vitest";
import { Owed } from "./underView.svelte";
import app from "../App.svelte?raw";

/** A calm moment that comes when asked (null when nobody wants it any more, as calm.ts's). */
function calm() {
  let come!: () => void;
  const asked = vi.fn((stop?: () => boolean) => new Promise<IdleDeadline | null>((r) => (come = () => r(stop?.() ? null : ({} as IdleDeadline)))));
  return { asked, come: async () => (come(), await Promise.resolve(), await Promise.resolve()) };
}

describe("a round owed by what is hidden under a view", () => {
  it("is done once in a calm moment, however many new widths came", async () => {
    const run = vi.fn();
    const c = calm();
    const o = new Owed(run, c.asked as never);
    o.add(), o.add(), o.add();
    expect(run).not.toHaveBeenCalled();
    expect(c.asked).toHaveBeenCalledTimes(1);
    await c.come();
    expect(run).toHaveBeenCalledTimes(1);
    expect(o.on).toBe(false);
  });
  it("is done as the view goes, and not again in the calm after", async () => {
    const run = vi.fn();
    const c = calm();
    const o = new Owed(run, c.asked as never);
    o.add();
    o.pay();
    expect(run).toHaveBeenCalledTimes(1);
    await c.come();
    o.pay();
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("can be owed again, and never once dropped or its owner gone", async () => {
    const run = vi.fn();
    const c = calm();
    const o = new Owed(run, c.asked as never);
    o.add();
    o.drop();
    await c.come();
    expect(run).not.toHaveBeenCalled();
    o.add();
    expect(c.asked).toHaveBeenCalledTimes(2);
    o.end();
    await c.come();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("Ctrl+Shift+W from a view, the window's width changed under it", () => {
  it("lets the board take its new width and be measured before its Wall starts from it", () => {
    const by = app.slice(app.indexOf("function wallByKey()"), app.indexOf("function toggleTree()"));
    const at = (w: string) => by.indexOf(w);
    expect(at("store.board?.owes?.()")).toBeGreaterThan(0);
    // (Asked before the view goes: the board pays as it does.)
    expect(at("store.board?.owes?.()")).toBeLessThan(at("settingsOpen = searchOpen = false"));
    expect(by).toMatch(/flushSync\(\);\s*void hands\.settle\?\.\(\)\.then\(\(\) => store\.board === hands && wallUi\.pick\("wall"\)\);/);
  });
});
