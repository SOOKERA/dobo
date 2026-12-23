// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Put away and found again, over the preview's world: whole boards as cards of the Archive and the
// Trash, with everything and back, a reload between; a note archived earlier stays where it is; one
// taken out of a board put away, and that undone; what "Then" threads from there wake (nothing);
// what is dropped for good shows nowhere. And where each card and each line says it is.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import { wake, type WakeWorld } from "./wake";
import type { Note, WallItem, WallLink } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let th: typeof import("./things.svelte");
let cards: typeof import("./awayCards.svelte");
let lw: typeof import("./lineWords");
let i18n: (typeof import("./i18n.svelte"))["i18n"];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  th = await import("./things.svelte");
  cards = await import("./awayCards.svelte");
  lw = await import("./lineWords");
  i18n = (await import("./i18n.svelte")).i18n;
  i18n.choice = "en";
  await s.store.setView("work");
});

const place = (name: string) => s.store.places.find((p) => p.name === name && p.kind !== "folder")!;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === place(on).id))!;
const said = () => {
  const w = s.store.toast?.text;
  return typeof w === "function" ? w() : w;
};
const names = (tab: "archive" | "trash") => cards.awayCards(tab).map((c) => c.board?.place.name ?? c.note!.title);
const card = (tab: "archive" | "trash", name: string) => cards.awayCards(tab).find((c) => c.board?.place.name === name)!.board!;
const steps = () => (s.store.history as unknown as { past: unknown[] }).past.length;

describe("a board is one card, with what left with it", () => {
  it("archived, then deleted, then back: one card each time, its notes inside, a restart between", async () => {
    const { store } = s;
    const site = place("Website");
    const held = store.notesOn(site.id).length;
    const stay = th.heldBy(site).stay.length;
    const before = cards.awayCount("archive");
    await th.endBoard(site, "archive");
    expect(names("archive")[0], "the last one put away first").toBe("Website");
    expect(cards.awayCount("archive")).toBe(before + 1);
    expect(card("archive", "Website").notes.length).toBe(held - stay);
    expect(cards.insideWords(card("archive", "Website"))).toBe(`With its ${held - stay} notes`);
    expect(cards.boardPath(card("archive", "Website"))).toEqual(["Work", "Studio"]);
    expect(cards.keptWords(card("archive", "Website"))).toMatch(/^\d+ of \d+ done\. Its page, its notes and its wall, as you left them\.$/);
    for (const n of card("archive", "Website").notes) expect(store.archived.some((x) => x.id === n.id), n.title).toBe(false);
    await store.reload();

    const n = steps();
    expect(await cards.trashAwayBoard(card("archive", "Website"))).toBe(true);
    expect(steps()).toBe(n + 1);
    expect(said()).toBe(`Board “Website” is in the Trash, with its ${held - stay} notes`);
    expect(names("archive")).not.toContain("Website");
    expect(card("trash", "Website").filed, "put back, it goes back to the Archive").toBe(true);
    expect(cards.keptWords(card("trash", "Website"))).toBe("Its page, its notes and its wall come back together.");
    await store.reload();

    await th.boardBack(site);
    expect(card("archive", "Website").notes.length).toBe(held - stay);
    await store.reload();
    await th.boardBack(site);
    expect(store.notesOn(site.id).length).toBe(held);
    expect(store.boardSpaces.has(site.id)).toBe(true);
    for (const x of ["archive", "trash"] as const) expect(names(x)).not.toContain("Website");
  });

  it("a note of it archived earlier keeps its own card, and stays in the Archive when the board is back", async () => {
    const { store } = s;
    const early = note("Launch", "Website");
    await store.archive(early);
    await th.endBoard(place("Website"), "archive");
    expect(names("archive")).toContain("Launch");
    expect(card("archive", "Website").notes.some((n) => n.id === early.id)).toBe(false);
    await cards.trashAwayBoard(card("archive", "Website"));
    expect(names("archive"), "never deleted along").toContain("Launch");
    await store.reload();
    await th.boardBack(place("Website"));
    await th.boardBack(place("Website"));
    expect(store.noteById(early.id)!.archived).toBe(true);
    expect(names("archive")).toContain("Launch");
  });

  it("emptied: the Archive's boards go to the Trash with their notes; the Trash's show nowhere, until an Undo", async () => {
    const { store } = s;
    const site = place("Website");
    await th.endBoard(site, "archive");
    const inside = card("archive", "Website").notes.map((n) => n.id);
    await store.emptyArchive();
    expect(cards.awayCount("archive")).toBe(0);
    expect(card("trash", "Website").notes.map((n) => n.id)).toEqual(inside);
    const n = steps();
    await store.emptyTrash();
    expect(steps()).toBe(n + 1);
    expect(cards.awayCount("trash")).toBe(0);
    expect(cards.awayCount("archive"), "never back in the Archive").toBe(0);
    for (const id of inside) expect([store.isDropped(id), store.inTrash(id)]).toEqual([true, true]);
    await store.undo();
    expect(card("trash", "Website").notes.map((x) => x.id)).toEqual(inside);
  });

  it("only a board in the Trash: the page opens there", async () => {
    const { store } = s;
    await store.emptyArchive();
    await store.emptyTrash();
    await th.endBoard(place("Website"), "archive");
    await cards.trashAwayBoard(card("archive", "Website"));
    vi.stubGlobal("CustomEvent", class {});
    (window as unknown as { dispatchEvent: () => void }).dispatchEvent = () => {};
    store.openArchive("board");
    expect(store.archiveTab).toBe("trash");
  });

  it("a board made a note again: its wall's side waits in the Trash, and says so", async () => {
    const { store } = s;
    const w = (await import("./wall.svelte")).wall;
    vi.spyOn(w, "looseOn").mockReturnValue({ pictures: 1, words: 0, zones: 0, threads: 0 });
    vi.spyOn(th.ends, "question").mockResolvedValue(false);
    const oak = place("Photos");
    expect(await th.unmakeBoard(oak)).toBe(true);
    const b = card("trash", "Photos");
    expect([b.unmade, cards.insideWords(b)]).toEqual([true, "The board a note was"]);
    expect(store.notes.some((n) => n.title === "Photos" && !n.archived)).toBe(true);
    await th.boardBack(oak);
    expect(store.boardOfNote(note("Photos"))?.id).toBe(oak.id);
  });
});

describe("one note taken out of a board put away", () => {
  for (const how of ["archive", "trash"] as const)
    it(`(${how}) is on its own, and inside again with its Undo: as saved, each time`, async () => {
      const { store, api } = s;
      await th.endBoard(place("Website"), "archive");
      if (how === "trash") await cards.trashAwayBoard(card("archive", "Website"));
      const one = card(how, "Website").notes[0];
      const things = async () => expect(store.things.map((t) => [t.address, t.away, t.away_with])).toEqual((await api.loadAll()).things!.map((t) => [t.address, t.away, t.away_with]));
      const out = () => (how === "trash" ? store.putBackNote(store.noteById(one.id)!) : store.unarchive(store.noteById(one.id)!));
      await out();
      expect(store.noteById(one.id)!.archived).toBe(false);
      expect(card(how, "Website").notes.some((n) => n.id === one.id)).toBe(false);
      await things();
      await store.undo();
      expect(card(how, "Website").notes.some((n) => n.id === one.id), "inside again").toBe(true);
      await things();
      await store.redo();
      await things();
      // (Archived on its own since: a card of its own.)
      await store.archive(store.noteById(one.id)!);
      expect(store.archived.some((n) => n.id === one.id)).toBe(true);
      await things();
    });

  it("Restore on the page of the board itself brings the board back, with its notes", async () => {
    const { store } = s;
    const site = place("Website");
    const held = store.notesOn(site.id).length;
    await th.endBoard(site, "archive");
    await store.unarchive(store.noteById(store.thingOfPlace(site.id)!.note_id!)!);
    expect(store.boardSpaces.has(site.id)).toBe(true);
    expect(store.notesOn(site.id).length).toBe(held);
    await th.endBoard(site, "archive");
    await cards.trashAwayBoard(card("archive", "Website"));
    await store.putBackNote(store.noteById(store.thingOfPlace(site.id)!.note_id!)!);
    expect(card("archive", "Website").notes.length).toBeGreaterThan(0);
  });
});

describe("“Then” threads from a board put away", () => {
  it("in the Trash, or dropped for good, its notes wake nothing; in the Archive, as any archived note", async () => {
    const { store } = s;
    const from = th.heldBy(place("Website")).notes.find((n) => (store.itemsByNote.get(n.id) ?? []).some((i) => i.kind === "task"))!;
    const to = store.notes.find((n) => n.space === "work" && !n.archived && n.board_id !== place("Website").id && store.whereOf(n).at === "board" && !store.boardOfNote(n))!;
    const next = await store.addLine(to.id, "Then this", "task").catch(() => null);
    expect(next ?? (store.itemsByNote.get(to.id) ?? []).some((i) => i.kind === "task" && i.done_at == null)).toBeTruthy();
    for (const i of store.itemsByNote.get(from.id) ?? []) if (i.kind === "task" && i.done_at == null) await store.toggleDone(i);
    const row = (id: string, note: number) => ({ id, board: "main:work", kind: "note", note_id: note, deleted_at: null }) as unknown as WallItem;
    const world = (): WakeWorld => ({
      links: [{ id: "t", board: "main:work", from_item: "a", to_item: "b", kind: "then", created_at: 0, deleted_at: null } as unknown as WallLink],
      rows: new Map([["a", row("a", from.id)], ["b", row("b", to.id)]]),
      notes: new Map(store.notes.map((n) => [n.id, n])),
      lines: (id) => store.itemsByNote.get(id),
      spaceOf: () => "work",
      away: (id) => store.inboxIds.has(id) || store.inTrash(id),
    });
    expect(wake(world()).has(to.id), "live").toBe(true);
    await th.endBoard(place("Website"), "archive");
    expect(wake(world()).has(to.id), "archived: what comes next still lies ahead").toBe(true);
    await cards.trashAwayBoard(card("archive", "Website"));
    expect(wake(world()).size, "in the Trash").toBe(0);
    await th.dropBoard(place("Website"));
    expect(wake(world()).size, "gone for good").toBe(0);
    await store.undo();
    await store.undo();
    expect(wake(world()).has(to.id), "back in the Archive").toBe(true);
  });
});

describe("a line with a link, where it shows alone", () => {
  it("says the name of what it links to, as it is now; once that is gone, the last one it had", async () => {
    const { store } = s;
    const it = store.items.find((i) => i.kind === "task" && !store.linkOfLine(i.id))!;
    await store.editItem(it, "Check every picture in");
    const line = () => store.items.find((i) => i.id === it.id)!;
    expect(lw.lineWords(line())).toBe("Check every picture in");
    await store.setLineLink(it.id, (await store.addressOf({ place: place("Newsletter").id }))!, "Link added");
    expect(lw.lineWords(line())).toBe("Check every picture in Newsletter");
    const { lineText } = await import("./astext");
    expect(lineText(line())).toBe("Check every picture in Newsletter");
    await store.renamePlace(place("Newsletter"), "News");
    expect(lw.lineWords(line())).toBe("Check every picture in News");
  });
});
