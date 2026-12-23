// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Making and tidying in the store and its name fields, over the preview's sample tree
// (?boards=sample): a name typed in place (made, kept open when taken, taken back when empty), a
// rename, new notes landing on the open board (in a folder: the main board, said), and a note
// moved to a board with one toast and Undo.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import type { Note, Place } from "./types";

let s: Awaited<ReturnType<typeof testStore>>;
let ui: typeof import("./placeUi.svelte").placeUi;
beforeAll(async () => {
  s = await testStore("?boards=sample");
  ui = (await import("./placeUi.svelte")).placeUi;
  await s.store.setView("work");
});

const place = (name: string): Place => s.store.places.find((p) => p.name === name)!;
const note = (title: string): Note => s.store.notes.find((n) => n.title === title)!;
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};

describe("a name typed in place", () => {
  it("a new board goes where the open place says, and opens", async () => {
    const { store } = s;
    store.goPlace(place("Acme").id);
    ui.startNew("board", { at: "cards" });
    expect(ui.draft).toMatchObject({ space: "work", kind: "board", parent: place("Acme").id, at: "cards" });
    // (A name another has: boards' may repeat.)
    expect(ui.draftProblem("website")).toBe("");
    expect(await ui.saveDraft("  Mockups ")).toBe(true);
    expect(ui.draft).toBeNull();
    const made = place("Mockups");
    expect(made).toMatchObject({ kind: "board", parent_id: place("Acme").id });
    expect(store.openPlace?.id).toBe(made.id);
  });

  it("a new folder stays where you are, lit; on a board, it goes into the board's folder", async () => {
    const { store } = s;
    const at = store.openPlace?.id;
    ui.startNew("folder", { at: "cards" });
    expect(ui.draft?.parent).toBe(place("Acme").id);
    // A name another folder has there, whatever its case: said, and the field stays.
    await store.createPlace("work", "folder", place("Acme").id, "Mockups");
    expect(ui.draftProblem("MOCKUPS")).toBe("There’s already one by that name here.");
    expect(await ui.saveDraft("mockups")).toBe(false);
    expect(ui.draft).not.toBeNull();
    await ui.saveDraft("Drafts");
    expect(place("Drafts")).toMatchObject({ kind: "folder", parent_id: place("Acme").id });
    expect(store.openPlace?.id).toBe(at);
    expect(ui.flash?.key).toBe(String(place("Drafts").id));
  });

  it("nothing typed (or Esc): taken away, nothing made", async () => {
    const count = s.store.places.length;
    ui.startNew("board", { at: "cards", parent: null, space: "work" });
    expect(await ui.saveDraft("   ")).toBe(true);
    expect(ui.draft).toBeNull();
    ui.startNew("folder", { at: "cards", parent: null, space: "work" });
    ui.cancelDraft();
    expect(s.store.places.length).toBe(count);
  });

  it("a rename: kept when free, said when taken, as it was when emptied", async () => {
    const p = place("Drafts");
    ui.startRename(p, "cards");
    expect(ui.renameProblem(p.id, "MOCKUPS")).toBe("There’s already one by that name here.");
    expect(await ui.saveRename("Mockups")).toBe(false);
    expect(ui.renaming).not.toBeNull();
    expect(await ui.saveRename("")).toBe(true);
    expect(place("Drafts")).toBeTruthy();
    ui.startRename(place("Drafts"), "cards");
    expect(await ui.saveRename("Sketches")).toBe(true);
    expect(place("Sketches")?.id).toBe(p.id);
    await s.store.undo();
    expect(place("Drafts")?.id).toBe(p.id);
  });
});

describe("App audit fix D: a rename left as it was, a board or folder moved", () => {
  it("Enter on the same name: done all the same (a tree opened over the board only for it closes)", async () => {
    const { tree } = await import("./tree.svelte");
    const { placeKey } = await import("./placeNav");
    const p = place("Website");
    tree.setRoom(400);
    expect(tree.over).toBe(true);
    ui.startRename(p, "tree");
    expect(tree.open).toBe(true);
    expect(await ui.saveRename("Website")).toBe(true);
    expect(ui.renaming).toBeNull();
    expect(tree.open).toBe(false);
    expect(ui.focusKey).toBe(placeKey(p.id));
    // Nothing typed: the same.
    ui.startRename(p, "tree");
    expect(await ui.saveRename("  ")).toBe(true);
    expect(tree.open).toBe(false);
    ui.focusKey = null;
    tree.setRoom(1400);
  });

  it("Move to…: said where it went, with Undo (a folder, the top level)", async () => {
    const { store } = s;
    const beta = place("Beta Studio");
    const was = beta.parent_id ?? null;
    expect(was).not.toBeNull();
    expect(await ui.movePlace(beta, null)).toBe(true);
    expect(place("Beta Studio").parent_id ?? null).toBeNull();
    expect(said()).toBe("Board “Beta Studio” moved to the top level");
    expect(store.toast?.action).toBeTruthy();
    store.toast?.action?.run();
    await new Promise((r) => setTimeout(r));
    expect(place("Beta Studio").parent_id ?? null).toBe(was);
    expect(await ui.movePlace(place("Beta Studio"), place("Acme").id)).toBe(true);
    expect(said()).toBe("Board “Beta Studio” moved to Acme");
    await store.undo();
    expect(await ui.movePlace(place("Acme"), null)).toBe(true);
    expect(said()).toBe("Folder “Acme” moved to the top level");
    await store.undo();
    expect(place("Acme").parent_id).toBe(place("Clients").id);
    // Where it is already: nothing, nothing said.
    store.toast = null;
    expect(await ui.movePlace(place("Acme"), place("Acme").parent_id ?? null)).toBe(false);
    expect(store.toast).toBeNull();
  });
});

describe("new notes land on the open board", () => {
  it("New note on a board: on it", async () => {
    const { store } = s;
    store.goPlace(place("Website").id);
    const n = await store.fromTemplate(null, "Copy deck");
    expect(n.board_id).toBe(place("Website").id);
    expect(store.boardNotes.some((x) => x.id === n.id)).toBe(true);
  });

  it("in a folder: on the space's main board, said, with the way to it", async () => {
    const { store } = s;
    store.goPlace(place("Clients").id);
    const n = await store.fromTemplate(null, "Loose idea");
    expect(n.board_id ?? null).toBeNull();
    expect(n.space).toBe("work");
    expect(said()).toBe("New note “Loose idea” on the board Work");
    expect(store.toast?.action).toBeTruthy();
    expect(store.openPlace?.id).toBe(place("Clients").id);
    store.toast?.more?.run();
    expect(store.openPlace).toBeNull();
  });

  it("every new note made in a folder says it the same: a #name, Tidy's", async () => {
    const { store } = s;
    store.goPlace(place("Clients").id);
    await store.capture("Plan it #Brandnew", "task");
    expect(note("Brandnew").board_id ?? null).toBeNull();
    expect(said()).toBe("New note “Brandnew” on the board Work");
    await store.newNote("Filed from Tidy");
    expect(said()).toBe("New note “Filed from Tidy” on the board Work");
    store.goPlace(null);
  });

  it("a #name that makes a note, and Tidy's new note: on the board open", async () => {
    const { store } = s;
    store.goPlace(place("Workshops").id);
    await store.capture("Book the room #venues", "task");
    expect(note("Venues")?.board_id ?? note("venues")?.board_id).toBe(place("Workshops").id);
    const t = await store.newNote("Filed later");
    expect(t.board_id).toBe(place("Workshops").id);
    // Asked for by its board: as asked (null: the main board).
    expect((await store.newNote("Main one", "work", null)).board_id ?? null).toBeNull();
  });

  it("in All with a board open: that board's space", async () => {
    const { store } = s;
    await store.setView("all");
    store.goPlace(place("Beta Studio").id);
    const n = await store.fromTemplate(null, "From all");
    expect(n).toMatchObject({ space: "work", board_id: place("Beta Studio").id });
    store.goPlace(null);
    await store.setView("work");
  });
});

describe("a note moved to a board", () => {
  it("Undo bringing it back onto the board shown: it settles in, never pops", async () => {
    const { store } = s;
    store.goPlace(null);
    store.arriving = [];
    const n = note("Hub");
    await store.moveNoteTo(n, { space: "work", board: place("Website").id });
    await store.undo();
    expect(store.arriving).toContain(n.id);
    store.arriving = [];
    await store.redo();
    expect(store.arriving).not.toContain(n.id);
    await store.undo();
    store.arriving = [];
  });

  it("Move to board… only where there's a board besides the main ones, in either space", async () => {
    const { store } = s;
    expect(store.hasBoards).toBe(true);
    await store.setView("personal");
    expect(store.hasBoards).toBe(false);
    // (The note's menu offers Work's boards from Personal too: a tree of both spaces.)
    expect(store.anyBoards).toBe(true);
    await store.setView("all");
    expect(store.hasBoards).toBe(true);
    await store.setView("work");
  });

  it("goes there, one toast naming it, Undo puts it back", async () => {
    const { store } = s;
    store.goPlace(null);
    const n = note("Hub");
    expect(await store.moveNoteTo(n, { space: "work", board: place("Website").id })).toBe(true);
    expect(store.noteBoard(note("Hub"))).toBe(place("Website").id);
    expect(said()).toBe("Moved to Website");
    expect(store.boardNotes.some((x) => x.id === n.id)).toBe(false);
    await store.undo();
    expect(store.noteBoard(note("Hub"))).toBeNull();
  });

  it("not where it is already; another space's main board takes it there", async () => {
    const { store } = s;
    const n = note("Hub");
    expect(await store.moveNoteTo(n, { space: "work", board: null })).toBe(false);
    expect(await store.moveNoteTo(n, { space: "personal", board: null })).toBe(true);
    expect(note("Hub").space).toBe("personal");
    expect(said()).toBe("Moved to Personal");
    await store.undo();
    expect(note("Hub").space).toBe("work");
  });

  it("never the Inbox", async () => {
    const inbox = s.store.inboxOf("work")!;
    expect(await s.store.moveNoteTo(inbox, { space: "work", board: place("Website").id })).toBe(false);
  });
});
