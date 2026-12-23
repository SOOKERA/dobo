// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Inbox strip's head is one stop for the board's arrows; Tab on it goes into it, onto its
// first button, the Boards chip (and on through its buttons from there, the browser's own way).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";

let K: typeof import("./keys");
let st: Awaited<ReturnType<typeof testStore>>["store"];
beforeAll(async () => {
  st = (await testStore("?boards=sample")).store;
  K = await import("./keys");
});

const key = (k: string, more: Partial<KeyboardEvent> = {}) => ({ key: k, code: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...more }) as KeyboardEvent;
/** Just enough of a page: the keyboard nowhere (the board's own keys), and the strip's chip. */
function page() {
  const chip = { focus: vi.fn() };
  const body = { tagName: "BODY" };
  vi.stubGlobal("document", {
    activeElement: body,
    body,
    documentElement: {},
    hasFocus: () => true,
    querySelector: (s: string) => (s.startsWith(K.STRIP_FIRST) ? chip : null),
    querySelectorAll: () => [],
  });
  return { chip };
}

describe("Tab on the Inbox strip's head", () => {
  it("goes to the Boards chip, and the board's keyboard place goes", () => {
    const { chip } = page();
    st.focus = { note: st.stripNotes[0]?.id ?? K.STRIP, item: null };
    expect(K.boardKey(key("Tab"))).toBe(true);
    expect(chip.focus).toHaveBeenCalledTimes(1);
    expect(st.focus).toBeNull();
  });
  it("Shift+Tab, or Tab on a note, goes its own way", () => {
    const { chip } = page();
    const strip = st.stripNotes[0]?.id ?? K.STRIP;
    st.focus = { note: strip, item: null };
    expect(K.boardKey(key("Tab", { shiftKey: true }))).toBe(false);
    const note = st.boardNotes[0];
    st.focus = { note: note.id, item: null };
    expect(K.boardKey(key("Tab"))).toBe(false);
    expect(chip.focus).not.toHaveBeenCalled();
    expect(st.focus).toEqual({ note: note.id, item: null });
  });
  it("the chip is the strip's first button: the arrows still take the head as one stop", () => {
    page();
    const strip = st.stripNotes[0]?.id ?? K.STRIP;
    expect(K.stops()[0].inbox).toBe(true);
    expect(K.stops().filter((s) => s.inbox)).toHaveLength(1);
    expect(K.isStrip(strip)).toBe(true);
  });
});
