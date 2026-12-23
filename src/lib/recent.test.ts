// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Recent and the pins: what each lists, in which order, and the space it follows.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let R: typeof import("./recent.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  R = await import("./recent.svelte");
  await s.store.setView("work");
  s.store.marks = [];
});
const board = (name: string) => s.store.places.find((p) => p.name === name && p.kind === "board")!;
const note = (title: string) => s.store.notes.find((n) => n.title === title && !n.archived)!;
const names = () => R.recentRows().map((r) => r.look.name);
/** Opened at that moment. */
async function openAt(of: Parameters<typeof s.store.opened>[0], at: number) {
  await s.store.opened(of);
  const a = s.store.thingOf(of)!.address;
  s.store.marks = s.store.marks.map((m) => (m.address === a ? { ...m, opened_at: at } : m));
}

describe("Recent", () => {
  it("the last one first, of the space showing; in All, both", async () => {
    await openAt({ place: board("Website").id }, 10);
    await openAt({ note: note("Launch").id }, 30);
    await openAt({ place: board("Recipes").id }, 20);
    expect(names()).toEqual(["Launch", "Website"]);
    await s.store.setView("all");
    expect(names()).toEqual(["Launch", "Recipes", "Website"]);
    const [launch, recipes] = R.recentRows();
    expect([launch.path, launch.place, recipes.path]).toEqual([["Work", "Studio", "Website"], null, ["Personal", "Kitchen"]]);
  });
  it("a note that is a board is there once, as the board; never the Inbox nor a folder", async () => {
    await openAt({ note: s.store.noteOfBoard(board("Photos").id)!.id }, 1);
    await openAt({ place: board("Photos").id }, 2);
    await s.store.opened({ place: s.store.places.find((p) => p.name === "Studio")!.id });
    await s.store.opened({ note: [...s.store.inboxIds][0] });
    expect(R.recentRows().map((r) => [r.look.name, r.place?.id])).toEqual([["Photos", board("Photos").id]]);
  });
  it("what is put away leaves it, and is back in its place once put back", async () => {
    await openAt({ note: note("Launch").id }, 5);
    await openAt({ place: board("Website").id }, 4);
    await s.store.deleteNote(note("Launch"));
    expect(names()).toEqual(["Website"]);
    await s.store.undo();
    expect(names()).toEqual(["Launch", "Website"]);
  });
  it("one waiting in the Inbox says so", async () => {
    const n = note("Launch");
    await s.store.moveHome([n.id], { at: "inbox", space: "work" }, "Moved to the Inbox");
    await openAt({ note: n.id }, 5);
    expect(R.recentRows()[0].path).toEqual(["Inbox"]);
  });
  it("when: today, yesterday, the day of the week, the date, its year when long ago", () => {
    const now = new Date(2026, 11, 15, 10, 30);
    const at = (...d: [number, number, number]) => R.openedWords(new Date(...d, 23, 50).getTime(), now);
    expect([at(2026, 11, 15), at(2026, 11, 14), at(2026, 11, 9), at(2026, 11, 8), at(2026, 1, 3)]).toEqual(["Today", "Yesterday", "Wednesday", "8 Dec", "3 Feb 2026"]);
  });
});

describe("the pins", () => {
  const pinned = () => R.pinnedRows().map((r) => r.look.name);
  it("boards and notes, in the order pinned; moved among those showing; off again", async () => {
    await R.togglePin({ place: board("Website").id });
    await R.togglePin({ note: note("Launch").id });
    await R.togglePin({ place: board("Books").id });
    await R.togglePin({ place: board("Newsletter").id });
    expect(pinned()).toEqual(["Website", "Launch", "Newsletter"]);
    const launch = s.store.thingOf({ note: note("Launch").id })!.address;
    await R.movePin(launch, 0);
    expect(pinned()).toEqual(["Launch", "Website", "Newsletter"]);
    await R.movePin(launch, 2);
    expect(pinned()).toEqual(["Website", "Newsletter", "Launch"]);
    await R.movePin(launch, 3);
    await R.movePin(launch, -1);
    expect(pinned()).toEqual(["Website", "Newsletter", "Launch"]);
    await R.togglePin({ place: board("Website").id });
    expect(pinned()).toEqual(["Newsletter", "Launch"]);
    await s.store.setView("personal");
    expect(pinned()).toEqual(["Books"]);
  });
});

describe("an empty page only looked at (owner, 2026-12-22: left empty, nothing changes)", () => {
  it("leaves no trace in Recent; its words saved as it is left, it was opened", async () => {
    const [empty, written] = [note("Workshop").id, s.store.pages.find((p) => p.holds > 0)!.note];
    const opened = vi.spyOn(s.store, "opened");
    R.leftEmpty(empty, Promise.resolve());
    expect(s.store.pageOf({ id: empty })?.holds ?? 0).toBe(0);
    // (By the time it is saved, it holds something: here, one that does.)
    R.leftEmpty(written, Promise.resolve());
    await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    expect(opened).toHaveBeenCalledWith({ note: written });
    opened.mockRestore();
  });
  it("App tells Recent of a page only once it holds something", () => {
    const app = Object.values(import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true }))[0];
    // (A page shown whole, or a card's out beside its board.)
    expect(app).toMatch(/const openedNote = \$derived\(pageNote \?\? \(page\.open \|\| store\.calendar\.open \|\| recent\.open \? null : asideNote\)\);/);
    expect(app).toMatch(/const openedKey = \$derived\(openedNote && !pageWritten\(openedNote\) \? `empty:\$\{openedNote\.id\}`/);
    expect(app).toMatch(/if \(what === "empty"\) \{[\s\S]*?return \(\) => leftEmpty\(Number\(id\), desk\.flush\(\)\);\s+\}/);
  });
});
