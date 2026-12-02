// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Without boards, #note files exactly as before boards: in All too, the space new lines go to
// comes first, and the # list lights the note Enter files into.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { findNoteForTag, suggestNotes } from "./capture";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("");
});

describe("#note without boards", () => {
  it("in All, a name in both spaces: the space new lines go to, as before; the list agrees", async () => {
    const { store } = s;
    // (Personal's made first: earlier in the board's order.)
    const home = await store.newNote("Plans", "personal");
    const work = await store.newNote("Plans", "work");
    for (const view of ["all", "work", "personal"] as const) {
      await store.setView(view);
      expect(store.hasBoards).toBe(false);
      const here = (n: Parameters<typeof store.onOpenBoard>[0]) => store.onOpenBoard(n);
      const old = findNoteForTag("plans", store.notes, store.space);
      expect(findNoteForTag("plans", store.notes, store.space, here)?.id, view).toBe(old?.id);
      expect(suggestNotes("pla", store.notes, store.space, 6, here).map((n) => n.id), view).toEqual(suggestNotes("pla", store.notes, store.space).map((n) => n.id));
      expect(suggestNotes("", store.notes, store.space, 6, here).map((n) => n.id), view).toEqual(suggestNotes("", store.notes, store.space).map((n) => n.id));
    }
    await store.setView("all");
    expect(store.space).toBe("work");
    const it = await store.capture("x #plans", "task");
    expect(it?.note_id).toBe(work.id);
    await store.setView("personal");
    expect((await store.capture("y #plans", "task"))?.note_id).toBe(home.id);
    // An @ is plain text: the line keeps it.
    expect((await store.capture("ping @plans", "task"))?.text).toBe("ping @plans");
  });
});
