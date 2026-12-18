// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it, vi } from "vitest";
import { isTopModal, modal, openedFrom, tabTarget, types } from "./modal";

describe("Tab inside a view", () => {
  it("goes round its controls, both ways", () => {
    expect(tabTarget(3, 2, false)).toBe(0);
    expect(tabTarget(3, 0, true)).toBe(2);
  });
  it("lets the browser take the next one in between", () => {
    expect(tabTarget(3, 0, false)).toBeNull();
    expect(tabTarget(3, 2, true)).toBeNull();
  });
  it("comes in from outside (the board, nowhere) at the first, or the last going back", () => {
    expect(tabTarget(4, -1, false)).toBe(0);
    expect(tabTarget(4, -1, true)).toBe(3);
  });
  it("does nothing in a view without controls", () => {
    expect(tabTarget(0, -1, false)).toBeNull();
  });
});

describe("a view opened again while it fades out", () => {
  it("is back on top, with the keyboard, and gives it back only once it really goes", async () => {
    // (No page in these tests: just enough of one for the view and the keyboard.)
    const field = { isConnected: true, closest: () => null, focus: vi.fn() };
    const node = Object.assign(new EventTarget(), {
      isConnected: true,
      closest: () => null,
      contains: (el: unknown) => el === field,
      hasAttribute: () => false,
      querySelector: () => field,
      querySelectorAll: () => [],
    }) as unknown as HTMLElement;
    const was = { isConnected: true, closest: () => null, focus: vi.fn(), blur: vi.fn() };
    const body = {};
    vi.stubGlobal("document", { activeElement: was, body, addEventListener: () => {}, getElementById: () => null, querySelectorAll: () => [] });
    // (The keyboard comes a frame later, a field's too.)
    let frames: (() => void)[] = [];
    const nextFrame = () => {
      const fs = frames;
      frames = [];
      for (const f of fs) f();
    };
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => (frames.push(f), frames.length));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    try {
      const view = modal(node, { initial: "#field" });
      expect(isTopModal(node)).toBe(true);
      expect(field.focus).not.toHaveBeenCalled();
      nextFrame();
      expect(field.focus).toHaveBeenCalledTimes(1);
      // Closing: off the stack at once; then opened again in the same moment (Svelte turns the
      // fade round), before the keyboard was given back.
      node.dispatchEvent(new Event("outrostart"));
      expect(isTopModal(node)).toBe(false);
      (document as unknown as { activeElement: unknown }).activeElement = field;
      node.dispatchEvent(new Event("introstart"));
      expect(isTopModal(node)).toBe(true);
      nextFrame();
      expect(field.focus).toHaveBeenCalledTimes(2);
      await Promise.resolve();
      expect(was.focus).not.toHaveBeenCalled();
      // Really closing now: the keyboard goes back to what had it before the view first opened.
      node.dispatchEvent(new Event("outrostart"));
      await Promise.resolve();
      expect(was.focus).toHaveBeenCalledTimes(1);
      expect(isTopModal(node)).toBe(false);
      view.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a view opened from a menu's item (App audit fix D)", () => {
  it("gives the keyboard back to the button that opened the menu, the item being gone", async () => {
    const field = { focus: vi.fn() };
    const node = Object.assign(new EventTarget(), {
      isConnected: true,
      closest: () => null,
      contains: (el: unknown) => el === field,
      hasAttribute: () => false,
      querySelector: () => field,
      querySelectorAll: () => [],
    }) as unknown as HTMLElement;
    const more = { isConnected: true, closest: () => null, focus: vi.fn(), blur: vi.fn() };
    const menu = {};
    // (The menu's item had the keyboard; it is gone once the view closes.)
    const item = { isConnected: false, closest: (sel: string) => (sel === "[role=menu]" ? menu : null), focus: vi.fn() };
    const capture = { closest: () => null, focus: vi.fn() };
    const body = {};
    vi.stubGlobal("document", { activeElement: item, body, addEventListener: () => {}, getElementById: () => capture, querySelectorAll: () => [] });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    try {
      openedFrom(menu as Element, more as unknown as Element);
      const view = modal(node, { initial: "#field" });
      (document as unknown as { activeElement: unknown }).activeElement = field;
      node.dispatchEvent(new Event("outrostart"));
      await Promise.resolve();
      expect(more.focus).toHaveBeenCalledTimes(1);
      expect(capture.focus).not.toHaveBeenCalled();
      view.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a menu whose card went with what it did (audit U M2)", () => {
  it("gives the keyboard to the board (nowhere), never into the entry line, where Ctrl+Z undoes nothing", async () => {
    const field = { focus: vi.fn(), blur: vi.fn() };
    const node = Object.assign(new EventTarget(), {
      isConnected: true,
      closest: () => null,
      contains: (el: unknown) => el === field,
      hasAttribute: () => false,
      querySelector: () => field,
      querySelectorAll: () => [],
    }) as unknown as HTMLElement;
    // (A Wall card's ⋯, on the board under no view; the card is gone once the menu closes.)
    const more = { isConnected: true, id: "", closest: () => null, focus: vi.fn(), blur: vi.fn() };
    const capture = { closest: () => null, focus: vi.fn() };
    const body = {};
    vi.stubGlobal("document", { activeElement: more, body, addEventListener: () => {}, getElementById: () => capture, querySelectorAll: () => [] });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    try {
      const menu = modal(node, { initial: "#field", trap: false });
      (document as unknown as { activeElement: unknown }).activeElement = field;
      more.isConnected = false;
      node.dispatchEvent(new Event("outrostart"));
      await Promise.resolve();
      expect(capture.focus).not.toHaveBeenCalled();
      expect(field.blur).toHaveBeenCalledTimes(1);
      menu.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a key that types, in the frame before a field takes the keyboard", () => {
  const k = (key: string, o: Partial<KeyboardEvent> = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, keyCode: 0, ...o });
  it("a character, AltGr's included, or a composing key: it goes on to the field", () => {
    expect(types(k("d"))).toBe(true);
    expect(types(k(" "))).toBe(true);
    expect(types(k("@", { ctrlKey: true, altKey: true, getModifierState: (m: string) => m === "AltGraph" } as never))).toBe(true);
    expect(types(k("Dead"))).toBe(true);
    expect(types(k("Process", { keyCode: 229 }))).toBe(true);
  });
  it("not Esc, Tab, Backspace, the arrows, nor a shortcut: those are sent on as before", () => {
    for (const key of ["Escape", "Tab", "Backspace", "ArrowLeft", "Enter"]) expect(types(k(key)), key).toBe(false);
    expect(types(k("f", { ctrlKey: true }))).toBe(false);
    expect(types(k("ArrowLeft", { altKey: true }))).toBe(false);
  });
});
