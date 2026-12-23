// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tree pushing the board or over it: never pushed before the stage is measured (launch), and
// open over the board only until there's room to push again.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";

let T: typeof import("./tree.svelte");
let LIVE: string;
let st: Awaited<ReturnType<typeof testStore>>["store"];
beforeAll(async () => {
  st = (await testStore("?boards=sample")).store;
  T = await import("./tree.svelte");
  ({ LIVE } = await import("./keys"));
});

describe("pushing or over the board", () => {
  it("over under 520 px of board, never before it is measured", () => {
    expect(T.overFor(0)).toBe(false);
    expect(T.overFor(420)).toBe(true);
    expect(T.overFor(T.TREE_W + T.MIN_BOARD - 1)).toBe(true);
    expect(T.overFor(T.TREE_W + T.MIN_BOARD)).toBe(false);
  });
  it("at launch (not measured yet) the remembered push waits", async () => {
    const { tree } = T;
    await st.setSetting("tree_open", true);
    tree.setRoom(0);
    expect(tree.canPush).toBe(false);
    tree.setRoom(1440);
    expect(tree.canPush).toBe(true);
    expect(tree.open).toBe(true);
    tree.setRoom(420);
    expect(tree.canPush).toBe(false);
    expect(tree.open).toBe(false);
  });
  it("open over the board is forgotten once there's room again: it never comes back by itself", () => {
    const { tree } = T;
    tree.setRoom(700);
    tree.toggle();
    expect(tree.overOpen).toBe(true);
    tree.setRoom(1440);
    expect(tree.overOpen).toBe(false);
    tree.setRoom(700);
    expect(tree.open).toBe(false);
  });
});

// Two Boards buttons open the tree: the header's and the chip at the head of the Inbox strip.
// Closing it with the keyboard gives the keyboard back to the one that opened it.
describe("the Boards button that opened it", () => {
  /** Just enough of a page: the two buttons, and the keyboard on a row of the tree. Only a live
   * button is found (keys.ts `LIVE`: never a copy on its way out, under `inert`). */
  function page() {
    const header = { focus: vi.fn() };
    const chip = { focus: vi.fn() };
    const row = { tagName: "BUTTON", closest: (s: string) => (s === "[data-tree]" ? {} : null), matches: () => true, blur: vi.fn() };
    const els: Record<string, unknown> = { [T.OPENERS.header]: header, [T.OPENERS.strip]: chip };
    const doc = { activeElement: row as unknown, body: {}, querySelector: (s: string) => (s.endsWith(LIVE) ? (els[s.slice(0, -LIVE.length)] ?? null) : null), documentElement: {}, hasFocus: () => true };
    vi.stubGlobal("document", doc);
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => (f(), 0));
    return { header, chip, row, els, doc };
  }
  afterEach(() => {
    vi.stubGlobal("document", { documentElement: {}, querySelector: () => null, hasFocus: () => true });
    T.tree.close();
    T.tree.setRoom(1440);
  });

  it("is remembered as it opens: the strip's chip, the header's, Ctrl+Shift+B (the header's)", () => {
    const { tree } = T;
    tree.setRoom(420);
    tree.toggle(true, true, "strip");
    expect(tree.open).toBe(true);
    expect(tree.by).toBe("strip");
    // (Closing doesn't change it.)
    tree.toggle(true, true, "header");
    expect(tree.open).toBe(false);
    expect(tree.by).toBe("strip");
    tree.toggle(true);
    expect(tree.by).toBe("header");
    tree.close();
    tree.toggle(false, false, "strip");
    tree.close();
    tree.openForField();
    expect(tree.by).toBe("header");
  });
  it("finds the strip's chip, or the header's button when the chip isn't there", () => {
    const header = {} as HTMLElement;
    const chip = {} as HTMLElement;
    const both = (s: string) => (s === T.OPENERS.strip ? chip : s === T.OPENERS.header ? header : null);
    expect(T.openerEl("strip", both)).toBe(chip);
    expect(T.openerEl("header", both)).toBe(header);
    expect(T.openerEl("strip", (s) => (s === T.OPENERS.header ? header : null))).toBe(header);
  });
  it("over the board, Esc with the keys gives the keyboard back to the chip that opened it", () => {
    const { tree } = T;
    const p = page();
    tree.setRoom(420);
    tree.toggle(true, true, "strip");
    tree.close();
    expect(p.chip.focus).toHaveBeenCalledTimes(1);
    expect(p.header.focus).not.toHaveBeenCalled();
  });
  it("and to the header's button when it opened it", () => {
    const { tree } = T;
    const p = page();
    tree.setRoom(420);
    tree.toggle(true, true, "header");
    tree.toggle(true, true);
    expect(p.header.focus).toHaveBeenCalledTimes(1);
    expect(p.chip.focus).not.toHaveBeenCalled();
  });
  it("closed by a click, the keyboard goes back to neither", () => {
    const { tree } = T;
    const p = page();
    tree.setRoom(420);
    tree.toggle(true, true, "strip");
    tree.close(true);
    expect(p.chip.focus).not.toHaveBeenCalled();
    expect(p.header.focus).not.toHaveBeenCalled();
    expect(p.row.blur).toHaveBeenCalled();
  });
});
