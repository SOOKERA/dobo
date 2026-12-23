// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Links to anything, over the preview's world: what a link shows is the thing as it is now; what is
// found for what is typed, and what never is; a line's link, one step; what links to a page.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let L: typeof import("./links.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  L = await import("./links.svelte");
});

const place = (name: string) => s.store.places.find((p) => p.name === name)!;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === place(on).id))!;
const address = (title: string) => s.store.thingOfNote(note(title).id)!.address;
const names = (q: string, limit?: number) => L.findThings(q, limit).map((l) => l.look.name);
const steps = () => (s.store.history as unknown as { past: unknown[] }).past.length;

describe("what a link shows", () => {
  it("the thing as it is now: its kind's symbol, the board's square, a plain note's dot", () => {
    expect(L.thingLook(address("Dune"))).toMatchObject({ name: "Dune", sign: "book" });
    expect(L.thingLook(address("Website"))).toEqual({ name: "Website", sign: "board" });
    expect(L.thingLook(address("Welcome screen"))).toMatchObject({ name: "Welcome screen", sign: "note", colour: expect.stringMatching(/^#/) });
  });
  it("a rename shows everywhere, no page saved", async () => {
    const at = address("Dune");
    const rev = s.store.pageOf(note("Website"))!.rev;
    await s.store.rename(note("Dune"), "Dune, the first");
    expect(L.thingLook(at)?.name).toBe("Dune, the first");
    expect(s.store.pageOf(note("Website"))!.rev).toBe(rev);
  });
  it("put away: the Archive, the Trash; gone: nothing", async () => {
    const { store } = s;
    expect(L.thingLook(address("Summer fair"))?.away).toBe("archive");
    expect(L.thingLook(address("Spring catalogue"))).toEqual({ name: "Spring catalogue", sign: "board", away: "archive" });
    expect(L.thingLook(address("Open day 2025"))).toMatchObject({ sign: "board", away: "trash" });
    expect(L.thingLook(address("Old flyer"))?.away).toBe("trash");
    expect(L.thingLook("0".repeat(32))).toBeNull();
    const at = address("Old flyer");
    store.things = store.things.filter((t) => t.address !== at);
    expect(L.thingLook(at)).toBeNull();
    expect(await L.followThing(at)).toBe(false);
  });
});

describe("found by what is typed", () => {
  it("the sketch: boards, pages and notes whose words begin so, each with where it is", () => {
    const got = L.findThings("pho");
    expect(got[0]).toMatchObject({ look: { name: "Photos", sign: "board" }, where: "Work › Studio" });
    expect(got.map((l) => l.look.name)).toEqual(["Photos", "Photos", "Photographer"]);
    expect(got.map((l) => l.where)).toEqual(["Work › Studio", "Projects", "Photos"]);
  });
  it("two of one name at places called the same: told apart by their whole path", async () => {
    const { store } = s;
    await store.newNoteAt("Oak samples", { at: "main", space: "work" });
    await store.newNoteAt("Oak samples", { at: "main", space: "personal" });
    expect(L.findThings("oak samples").map((l) => l.where).sort()).toEqual(["Personal", "Work"]);
    const a = await store.createPlace("work", "folder", null, "Old");
    const b = await store.createPlace("work", "board", a!.id, "Photos");
    await store.newNoteAt("Retouching", { at: "board", board: b!.id });
    expect(L.findThings("retouching").map((l) => l.where).sort()).toEqual(["Work › Old › Photos", "Work › Studio › Photos"]);
    // (And found by it.)
    expect(L.findThings("old retouching").map((l) => l.where)).toEqual(["Photos"]);
  });
  it("accents, œ, apostrophes and capitals don't count", async () => {
    const { store } = s;
    for (const x of ["L’été à Évian", "Les œufs de Pâques", "Noël, les cadeaux"]) await store.newNoteAt(x, { at: "main", space: "work" });
    expect(names("ete")).toContain("L’été à Évian");
    expect(names("l'été")).toEqual(["L’été à Évian"]);
    expect(names("Œufs")).toEqual(["Les œufs de Pâques"]);
    expect(names("oeufs de paq")).toEqual(["Les œufs de Pâques"]);
    expect(names("noel")).toEqual(["Noël, les cadeaux"]);
    // (An accent typed as a letter and its mark: the same word.)
    expect(names("e\u0301te")).toContain("L’été à Évian");
  });
  it("never the Inbox, a folder, a main board, nor what is in the Trash; the Archive last, once asked", () => {
    for (const q of ["inbox", "studio", "work", "personal", "open day", "old flyer", "thank-you cards"]) expect(names(q, 50), q).not.toEqual(expect.arrayContaining([expect.stringMatching(/^(Inbox|Studio|Work|Personal|Open day 2025|Old flyer|Thank-you cards)$/)]));
    const price = L.findThings("pri", 50);
    expect(price.map((l) => [l.look.name, l.look.away ?? ""])).toEqual([["Prices 2027", ""], ["Ideas for spring", ""], ["Prices", "archive"], ["The printer", "archive"], ["Spring catalogue", "archive"]]);
    expect(L.findThings("", 500).some((l) => l.look.away)).toBe(false);
  });
  it("a note that is a board is there once, as its board; the page written on isn't", () => {
    const { store } = s;
    expect(L.findThings("website", 50).filter((l) => l.look.name === "Website")).toHaveLength(1);
    expect(L.findThings("website", 50, { not: { note: note("Website").id } })).toHaveLength(0);
    expect(L.findThings("launch", 50, { not: { note: note("Launch").id } })).toHaveLength(0);
    expect(store.thingOfPlace(place("Website").id)).toBeDefined();
  });
  it("nothing typed: what was opened last", () => {
    expect(names("", 4)).toEqual(["Website", "Dune", "Books", "Welcome screen"]);
  });
});

describe("a page made of a name that finds nothing", () => {
  it("offered for a name, never for a sentence going on", () => {
    expect(L.nameToMake("Dun")).toEqual({ name: "Dun", sure: true });
    expect(L.nameToMake("Open day 2028")).toEqual({ name: "Open day 2028", sure: false });
    expect(L.nameToMake("home ")).toEqual({ name: "home", sure: false });
    for (const q of ["", " ", "-", "home, then", "home call mum about it", "Inbox", "inbox"]) expect(L.nameToMake(q), q).toBeNull();
  });
  it("goes beside the page it is made on: its board, a board's page: that board, the Inbox", async () => {
    const { store } = s;
    const made = async (beside: Note) => {
      const at = await L.makeThing("Dun", { note: beside.id });
      return store.noteById(store.thingAt(at!)!.note_id!)!;
    };
    expect((await made(note("Welcome screen"))).board_id).toBe(place("Website").id);
    expect((await made(note("Website"))).board_id).toBe(place("Website").id);
    expect(store.whereOf(await made(note("This week")))).toEqual({ at: "main" });
    const waiting = await made(note("Paul"));
    expect([store.whereOf(waiting).at, waiting.space]).toEqual(["inbox", "personal"]);
    expect([L.makesWhere({ note: note("Welcome screen").id }), L.makesWhere({ note: note("Paul").id }), L.makesWhere({ note: note("This week").id })]).toEqual(["Website", "Inbox", "Work"]);
  });
});

describe("a line's link", () => {
  it("set, replaced and taken off, each one step, Undo and Redo", async () => {
    const { store } = s;
    const line = store.items.find((i) => i.note_id === note("Launch").id)!;
    const has = () => store.linkOfLine(line.id)?.dst ?? null;
    const before = steps();
    expect(L.lineMenuLines(line.id).map((l) => l.label)).toEqual(["Link to…"]);
    await L.linkLine(line.id, address("Photos"));
    await L.linkLine(line.id, address("Dune"));
    expect(has()).toBe(address("Dune"));
    expect(L.lineMenuLines(line.id).map((l) => l.label)).toEqual(["Link to…", "Remove its link"]);
    await L.linkLine(line.id, null);
    expect([has(), steps() - before]).toEqual([null, 3]);
    await store.undo();
    expect(has()).toBe(address("Dune"));
    await store.undo();
    expect(has()).toBe(address("Photos"));
    await store.redo();
    expect(has()).toBe(address("Dune"));
    expect((await s.api.loadAll()).line_links!.find((l) => l.item_id === line.id)?.dst).toBe(address("Dune"));
  });
  it("a tick's last word is its link: the task says it once", () => {
    const dune = address("Dune");
    expect(L.wordsBefore("Read Dune ", dune)).toBe("Read");
    for (const x of ["Read Dune again", "Dune", "« Dune", "Re-Dune"]) expect(L.wordsBefore(x, dune), x).toBe(x);
    expect(L.wordsBefore("Read Dune", null)).toBe("Read Dune");
  });
  it("before a first page, no menu says so", async () => {
    const { store } = s;
    const line = store.items[0];
    store.pages = [];
    expect(L.lineMenuLines(line.id)).toEqual([]);
  });
  it("a tick with a link, made a task, keeps it: one step, there and back", async () => {
    const { store } = s;
    const n = note("Welcome screen");
    const page = (await store.readPage(n.id))!.doc;
    const it = (await store.makeItTask(n.id, "Read Dune again", { before: page, after: page, thing: address("Dune") }))!;
    expect(store.linkOfLine(it.id)?.dst).toBe(address("Dune"));
    await store.undo();
    expect(store.items.some((i) => i.id === it.id)).toBe(false);
    await store.redo();
    expect(store.linkOfLine(it.id)?.dst).toBe(address("Dune"));
  });
});

describe("linked from", () => {
  it("pages and lines, with the words they are in; none from the Trash", async () => {
    const { store } = s;
    const got = await L.linkedFrom({ note: note("Dune").id });
    expect(got.map((l) => [l.from, l.note])).toEqual([
      ["page", note("Website").id],
      ["page", note("Welcome screen").id],
      ["line", note("Welcome screen").id],
    ]);
    expect(got[0].words).toContain("like the first chapter of Dune");
    await store.deleteNote(note("Welcome screen"));
    expect((await L.linkedFrom({ note: note("Dune").id })).map((l) => l.note)).toEqual([note("Website").id]);
    // (Nothing can name what has no address.)
    expect(await L.linkedFrom({ place: 999999 })).toEqual([]);
  });
});

describe("ways in (audit 2)", () => {
  it("a sign after the name ends it: Enter is the writing's", async () => {
    for (const sign of [".", ",", "!", " !", ")", "?", ";", ":", "…", " »"]) expect(L.findThings("Dune" + sign), sign).toEqual([]);
    // (Inside a name they stay, and a name may end with one.)
    await s.store.newNoteAt("What next?", { at: "main", space: "work" });
    await s.store.newNoteAt("St. Martin's", { at: "main", space: "work" });
    expect(names("what next?")).toEqual(["What next?"]);
    expect(names("st.")).toEqual(["St. Martin's"]);
    expect(names("martin's")).toContain("St. Martin's");
    // ("Link to…" looks for a name, not for the end of a sentence.)
    expect(L.findThings("Dune.", 8, { signs: true })[0]?.look.name).toBe("Dune");
  });
  it("a link to a board in the Archive with no note of its own opens it there", async () => {
    const { store } = s;
    const board = place("Trade shows");
    const at = (await store.addressOf({ place: board.id }))!;
    await (await import("./things.svelte")).endBoard(board, "archive", false);
    const { awaySpot } = await import("./awayCards.svelte");
    const asked = vi.spyOn(store, "openArchive").mockImplementation(() => {});
    expect(await L.followThing(at)).toBe(true);
    expect(asked).toHaveBeenCalledWith("board", "archive");
    expect(awaySpot.board).toBe(board.id);
  });
  describe("a line that links here is gone to", () => {
    const go = async (id: number) => (await import("./goToLine")).goToLine(id);
    it("in the Inbox: its strip opens, the line lit", async () => {
      const { store } = s;
      const it = (await store.addLine(await store.inboxId("personal"), "Lend it to Ana", "task"))!;
      await L.linkLine(it.id, address("Dune"));
      const row = (await L.linkedFrom({ note: note("Dune").id })).find((l) => l.words === "Lend it to Ana")!;
      expect(row.block).toBe(String(it.id));
      const { page } = await import("./page.svelte");
      await page.openPage(note("Dune").id, "menu");
      expect(await go(Number(row.block))).toBe(true);
      expect(page.open).toBe(false);
      expect(store.inboxShown).toBe(true);
      expect(store.glowLater).toEqual({ note: it.note_id, line: it.id });
    });
    it("on a board: that board, its note and the line; and Back comes to the page again", async () => {
      const { store } = s;
      const { page } = await import("./page.svelte");
      const { trail } = await import("./trail.svelte");
      const it = store.items.find((i) => store.linkOfLine(i.id)?.dst === address("Dune"))!;
      const on = store.noteById(it.note_id)!;
      await store.setView("personal");
      await page.openPage(note("Dune").id, "menu");
      expect(await go(it.id)).toBe(true);
      expect(page.open).toBe(false);
      expect(store.visibleNotes.some((n) => n.id === on.id)).toBe(true);
      expect(store.glowLater).toEqual({ note: on.id, line: it.id });
      expect(trail.name).toBe("Dune");
    });
    it("on a note waiting in the Inbox, or put away: that note's page", async () => {
      const { store } = s;
      const { page } = await import("./page.svelte");
      const n = await store.newNoteAt("Hyperion", { at: "inbox", space: "personal" });
      const it = (await store.addLine(n.id, "After that one", "task"))!;
      expect(await go(it.id)).toBe(true);
      expect([page.open, page.noteId]).toEqual([true, n.id]);
      await page.leave();
      await store.archive(store.noteById(n.id)!);
      expect(await go(it.id)).toBe(true);
      expect([page.open, page.noteId]).toEqual([true, n.id]);
      expect(await go(999999)).toBe(false);
    });
  });
});

describe("a link detail's picker", () => {
  it("takes the letter that opened it as the first of what is looked for", async () => {
    const { linkAskFor } = await import("./cellWriting");
    const field = s.store.fields.find((f) => f.type === "link")!;
    const ask = (typed?: string) => linkAskFor({ note: note("Dune").id }, field, { at: { x: 0, y: 0 }, now: null, typed, pick: () => {} });
    expect(ask("P").typed).toBe("P");
    expect(ask().typed).toBeUndefined();
  });
});
