// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// App audit fix D: a toast held (the pointer on it, the keyboard in it) never goes from under a
// slow reach for Undo or Show; let go, it goes after what it had left, at least TOAST_AFTER_HOLD.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { testStore } from "./testStore";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a toast held", () => {
  it("waits while held, then goes TOAST_AFTER_HOLD after it is let go", async () => {
    const { TOAST_AFTER_HOLD } = await import("./store.svelte");
    vi.useFakeTimers();
    const { store } = s;
    store.showToast(() => "Deleted", { label: () => "Undo", run: () => {} }, 5200);
    vi.advanceTimersByTime(4000);
    store.holdToast();
    vi.advanceTimersByTime(20_000);
    expect(store.toast).not.toBeNull();
    store.releaseToast();
    vi.advanceTimersByTime(TOAST_AFTER_HOLD - 50);
    expect(store.toast).not.toBeNull();
    vi.advanceTimersByTime(100);
    expect(store.toast).toBeNull();
  });

  it("let go early: it keeps the time it had left", async () => {
    vi.useFakeTimers();
    const { store } = s;
    store.showToast(() => "Moved", undefined, 6500);
    vi.advanceTimersByTime(500);
    store.holdToast();
    vi.advanceTimersByTime(1000);
    store.releaseToast();
    // (Its own end, 6.5 s after it came, not the hold's 2 s: ~6 s left counted from the hold.)
    vi.advanceTimersByTime(4000);
    expect(store.toast).not.toBeNull();
    vi.advanceTimersByTime(2100);
    expect(store.toast).toBeNull();
  });

  it("a release with nothing held, or after it has gone, changes nothing", () => {
    vi.useFakeTimers();
    const { store } = s;
    store.showToast(() => "Copied", undefined, 1800);
    store.releaseToast();
    vi.advanceTimersByTime(1900);
    expect(store.toast).toBeNull();
    store.releaseToast();
    expect(store.toast).toBeNull();
  });
});
