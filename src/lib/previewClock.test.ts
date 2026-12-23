// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's ?today= flag (backend.ts): its clock starts on that day and time, then runs on;
// dates given a time stay as they are.
import { afterAll, expect, it, vi } from "vitest";

const Real = Date;
afterAll(() => {
  globalThis.Date = Real;
  vi.unstubAllGlobals();
});

it("?today=2026-12-14T10:30 starts the preview's clock then", async () => {
  vi.stubGlobal("location", { search: "?today=2026-12-14T10:30" });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  const { backendPromise } = await import("./backend");
  const now = new Date();
  expect([now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()]).toEqual([2026, 11, 14, 10, 30]);
  expect(Math.abs(Date.now() - now.getTime())).toBeLessThan(1000);
  expect(new Date(2027, 0, 1).getFullYear()).toBe(2027);
  expect(new Date(0).getTime()).toBe(0);
  expect(new Date("2026-01-02T00:00:00Z").getTime()).toBe(Real.UTC(2026, 0, 2));
  expect(now instanceof Real).toBe(true);
  // (The preview's mock loads on its own after the import and reads `location`: wait for it here,
  // so afterAll's unstub never lands while it is still loading.)
  await expect(backendPromise).resolves.toBeDefined();
});
