// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Moving around boards and folders in the store, over the preview's sample tree
// (?boards=sample): Back and Forward between places, a main board from All, the tree's counts.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import type { Place } from "./types";

let s: Awaited<ReturnType<typeof testStore>>;
beforeAll(async () => {
  s = await testStore("?boards=sample");
});
const place = (name: string): Place => s.store.places.find((p) => p.name === name)!;

describe("moving around", () => {
  it("Back goes up one level, Forward down again; going elsewhere forgets what was ahead", async () => {
    const { store } = s;
    await store.setView("work");
    store.goPlace(place("Website").id);
    expect(store.placeBack()).toBe(true);
    expect(store.openPlace?.name).toBe("Acme");
    expect(store.placeBack()).toBe(true);
    expect(store.placeBack()).toBe(true);
    expect(store.openPlace).toBeNull();
    expect(store.placeBack()).toBe(false);
    expect(store.placeForward()).toBe(true);
    expect(store.openPlace?.name).toBe("Clients");
    store.goPlace(place("Workshops").id);
    expect(store.placeForward()).toBe(false);
    // Up the path by the breadcrumb: Forward walks back down.
    store.goPlace(place("Invoices").id);
    store.goPlace(place("Clients").id);
    expect(store.placeForward()).toBe(true);
    expect(store.openPlace?.name).toBe("Acme");
    expect(store.placeForward()).toBe(true);
    expect(store.openPlace?.name).toBe("Invoices");
    // From All, a main board's row shows its space at its main board.
    await store.setView("all");
    store.goPlace(place("Website").id);
    await store.openMainOf("work");
    expect(store.view).toBe("work");
    expect(store.openPlace).toBeNull();
    await store.setView("all");
    expect(store.openPlace?.name).toBe("Website");
    store.openAt(null);
    await store.setView("work");
  });

  it("counts each board's notes, the Inbox and the archive left out", () => {
    const { store } = s;
    expect(store.boardCounts.get(String(place("Website").id))).toBe(1);
    expect(store.boardCounts.get("main:work")).toBe(store.notes.filter((n) => n.space === "work" && !n.archived && !store.inboxIds.has(n.id) && store.noteBoard(n) == null).length);
    expect(store.notesOn(place("Beta Studio").id).map((n) => n.title)).toEqual(["Chanel VR"]);
  });

  it("the banner's Back gives the place and what Forward had ahead", async () => {
    const { store } = s;
    await store.setView("work");
    store.goPlace(place("Website").id);
    store.placeBack();
    expect(store.openPlace?.name).toBe("Acme");
    expect(store.placeAhead.work).toEqual([place("Website").id]);
    const hub = store.notes.find((n) => n.space === "work" && store.noteBoard(n) == null && !store.inboxIds.has(n.id))!;
    const line = store.items.find((i) => i.note_id === hub.id)!;
    (store as unknown as { onRing(e: { item: typeof line; space: "work"; note_title: string }): void }).onRing({ item: line, space: "work", note_title: hub.title });
    expect(store.openPlace).toBeNull();
    expect(store.placeAhead.work).toEqual([]);
    await store.bannerBack();
    expect(store.openPlace?.name).toBe("Acme");
    expect(store.placeForward()).toBe(true);
    expect(store.openPlace?.name).toBe("Website");
    store.openAt(null);
  });

  it("Undo of deleting the open board opens it again; Redo leaves it as the delete did", async () => {
    const { store } = s;
    await store.setView("work");
    const made = (await store.createPlace("work", "board", place("Acme").id, "Draft"))!;
    store.goPlace(made.id);
    await store.deletePlace(made);
    expect(store.openPlace?.name).toBe("Acme");
    await store.history.undo();
    expect(store.openPlace?.id).toBe(made.id);
    await store.history.redo();
    expect(store.openPlace?.name).toBe("Acme");
    // Something else opened since: Undo leaves it.
    store.goPlace(place("Clients").id);
    await store.history.undo();
    expect(store.openPlace?.name).toBe("Clients");
    store.openAt(null);
  });
});

describe("the audit's fixes (1.3.0)", () => {
  it("a change sent with an older copy of a moved note never puts it back on its old board", async () => {
    const { store } = s;
    await store.setView("work");
    const n = store.notes.find((x) => x.space === "work" && !x.archived && store.noteBoard(x) == null && !store.inboxIds.has(x.id))!;
    const old = { ...n };
    expect(await store.setNoteBoard(n, place("Website").id)).toBe(true);
    // (A title committed on blur as its card leaves, from the copy it had.)
    await store.rename(old, "Renamed after the move");
    await store.setColour(old, old.palette, "Sage");
    const now = store.notes.find((x) => x.id === n.id)!;
    expect(now.board_id).toBe(place("Website").id);
    expect(now.title).toBe("Renamed after the move");
    expect(now.color).toBe("Sage");
  });

  it("the Inbox is never on a board, read as such; a note standing in for it keeps its board", () => {
    const { store } = s;
    const inbox = store.inboxOf("work")!;
    expect(store.noteBoard({ ...inbox, board_id: place("Website").id })).toBeNull();
    // (Read without the note's id: as its board says.)
    expect(store.noteBoard({ board_id: place("Website").id, space: "work" })).toBe(place("Website").id);
  });
});
