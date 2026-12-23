// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// With only the main boards (every note of a file from before boards, the default preview), the
// board shows exactly what it showed before boards: every note of the space showing.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore();
});

describe("only the main boards", () => {
  it("shows every note of the space showing, as before boards", async () => {
    const { store } = s;
    expect(store.places).toEqual([]);
    for (const view of ["all", "work", "personal"] as const) {
      await store.setView(view);
      const before = store.notes.filter((n) => !n.archived && !store.inboxIds.has(n.id) && (view === "all" || n.space === view)).map((n) => n.id);
      expect(store.boardNotes.map((n) => n.id).sort()).toEqual(before.sort());
      expect(store.visibleNotes).toEqual(store.spaceNotes);
      expect(store.openPlace).toBeNull();
      expect(store.stepsView).toBe(view);
    }
    expect(store.notes.every((n) => (n.board_id ?? null) === null)).toBe(true);
  });
});
