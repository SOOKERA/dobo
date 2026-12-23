// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// @board in the entry line: which @words name a board (never an e-mail address, never a word that
// names none), which board a shared name means, and #note preferring the open board.
import { afterEach, describe, expect, it } from "vitest";
import { boardRefs, spaceCompletes, completeBoard, findBoard, findNoteForTag, parseCapture, suggestBoards, suggestNotes, tagAt, type BoardRef, type Near } from "./capture";
import { i18n } from "./i18n.svelte";
import { pathParts, pathText } from "./places";
import type { Note, Place, Space } from "./types";

let pid = 0;
const place = (name: string, kind: "board" | "folder", parent: Place | null = null, space: Space = "work"): Place => ({
  id: ++pid,
  space,
  kind,
  parent_id: parent?.id ?? null,
  name,
  sort: pid,
  created_at: 0,
});
// Work: Website (top) · Clients/Acme/Website · Clients/Beta/Website · Études · Clients/Invoices.
// Personal: Trip.
const site = place("Website", "board");
const etudes = place("Études", "board");
const clients = place("Clients", "folder");
const invoices = place("Invoices", "board", clients);
const acme = place("Acme", "folder", clients);
const acmeSite = place("Website", "board", acme);
const beta = place("Beta Studio", "folder", clients);
const betaSite = place("Website", "board", beta);
const trip = place("Trip", "board", null, "personal");
const places = [site, etudes, clients, invoices, acme, acmeSite, beta, betaSite, trip];
const refs = boardRefs(places, ["work", "personal"]);
const ref = (id: number | null, space: Space = "work") => refs.find((r) => r.id === id && r.space === space)!;
const near = (open: Place[] = [], space: Space = "work"): Near => ({ space, openSpace: open[0]?.space ?? space, open: open.map((p) => p.id) });
const named = (rs: (BoardRef | null)[]) => rs.map((r) => (r ? [...r.up, r.name].join(" › ") : null));
/** Every @word names a board when it finds one. */
const reads = (line: string, n = near()) => parseCapture(line, "task", new Date(2026, 10, 30, 9), { board: (w) => !!findBoard(w, refs, n) });

afterEach(() => {
  i18n.choice = "en";
});

describe("which @words name a board", () => {
  it("one at a word's start, taken out of the line; the #note and the time read as before", () => {
    const p = reads("Send the parcel @website #acme tomorrow 3pm");
    expect(p).toMatchObject({ text: "Send the parcel", board: "website", tag: "acme" });
    expect(p.due?.getHours()).toBe(15);
    expect(reads("@website Call Chenby")).toMatchObject({ text: "Call Chenby", board: "website" });
  });

  it("an e-mail address is never one, nor an @ inside a word or after a bracket", () => {
    for (const line of ["Write to me@website.com", "Ask (@website) first", "Price: 5@website"]) {
      const p = parseCapture(line, "idea", new Date(), { board: () => true });
      expect(p.board, line).toBeNull();
      expect(p.text, line).toBe(line);
    }
  });

  it("a word naming no board stays in the line as written; the next one may name one", () => {
    expect(reads("Ping @nobody about it")).toMatchObject({ text: "Ping @nobody about it", board: null });
    expect(reads("Ping @nobody @website")).toMatchObject({ text: "Ping @nobody", board: "website" });
  });

  it("without boards (no way to name one), every @ is text, as before boards", () => {
    expect(parseCapture("Lunch @website at noon", "idea")).toMatchObject({ text: "Lunch @website at noon", board: null });
    // (A line added in a note itself keeps its # and its @.)
    expect(parseCapture("See #acme @website", "idea", new Date(), { tags: false, board: () => true })).toMatchObject({ text: "See #acme @website", board: null, tag: null });
  });

  it("accents and case ignored; spaces in a name as dashes, as #", () => {
    expect(findBoard("etudes", refs, near())?.id).toBe(etudes.id);
    expect(findBoard("ÉTUDES", refs, near())?.id).toBe(etudes.id);
    expect(findBoard("trip", refs, near())?.id).toBe(trip.id);
    expect(findBoard("", refs, near())).toBeNull();
  });

  it("a main board by its space's name, as shown and in English", () => {
    expect(findBoard("work", refs, near())).toMatchObject({ id: null, space: "work" });
    expect(findBoard("personal", refs, near())).toMatchObject({ id: null, space: "personal" });
    i18n.choice = "fr";
    const fr = boardRefs(places, ["work", "personal"]);
    expect(findBoard("travail", fr, near())).toMatchObject({ id: null, space: "work" });
    expect(findBoard("perso", fr, near())).toMatchObject({ id: null, space: "personal" });
    expect(findBoard("work", fr, near())).toMatchObject({ id: null, space: "work" });
  });

  it("typed without picking, only a whole name: never one it starts or holds (an @handle stays)", () => {
    for (const w of ["son", "al", "w", "studio", "web", "per", "onal", "wor", "beta"]) expect(findBoard(w, refs, near()), w).toBeNull();
    for (const line of ["Call @son about the car", "Ask @al", "Text @w", "Meet Bob @studio", "Reply to @per tomorrow"]) {
      const p = reads(line);
      expect(p.board, line).toBeNull();
      expect(p.text.includes("@"), line).toBe(true);
    }
    // The name or its tag form, whatever the case, accents and punctuation.
    expect(findBoard("beta-studio", boardRefs([...places, place("Beta Studio", "board")], ["work"]), near())?.name).toBe("Beta Studio");
    expect(findBoard("BetaStudio", boardRefs([...places, place("Beta Studio", "board")], ["work"]), near())?.name).toBe("Beta Studio");
    // The list itself stays loose.
    expect(named(suggestBoards("web", refs, near())).length).toBe(3);
    i18n.choice = "fr";
    const fr = boardRefs(places, ["work", "personal"]);
    expect(findBoard("so", fr, near())).toBeNull();
    expect(findBoard("perso", fr, near())).toMatchObject({ id: null, space: "personal" });
    expect(findBoard("personal", fr, near())).toMatchObject({ id: null, space: "personal" });
  });

  it("Space completes only a word that starts the board's name (two letters or more)", () => {
    expect(spaceCompletes("web", ref(site.id))).toBe(true);
    expect(spaceCompletes("beta-st", ref(null, "personal"))).toBe(false);
    expect(spaceCompletes("son", ref(null, "personal"))).toBe(false);
    expect(spaceCompletes("per", ref(null, "personal"))).toBe(true);
    expect(spaceCompletes("w", ref(site.id))).toBe(false);
  });

  it("a board whose name has no letter or digit is never offered (it has no tag)", () => {
    const stars = place("★★", "board");
    const r = boardRefs([...places, stars], ["work"]);
    expect(suggestBoards("", r, near()).some((x) => x.id === stars.id)).toBe(false);
  });

  it("a path's parts stay whole, also a name holding \" › \"", () => {
    const q = place("Q1 › Q2", "board", clients);
    expect(pathParts([...places, q], q.id, "work")).toEqual(["Work", "Clients", "Q1 › Q2"]);
    expect(pathText([...places, q], q.id, "work")).toBe("Work › Clients › Q1 › Q2");
    expect(boardRefs([...places, q], ["work"]).find((x) => x.id === q.id)?.up).toEqual(["Work", "Clients"]);
  });

  it("folders hold no notes: never one", () => {
    expect(refs.some((r) => r.id === clients.id || r.id === acme.id)).toBe(false);
    expect(findBoard("clients", refs, near())).toBeNull();
  });
});

describe("a name two boards share", () => {
  it("the list shows each, with its path", () => {
    expect(named(suggestBoards("website", refs, near()))).toEqual(["Work › Website", "Work › Clients › Acme › Website", "Work › Clients › Beta Studio › Website"]);
  });

  it("typed without picking: the open board, then inside the open folder, then the closest, then the shortest path", () => {
    expect(findBoard("website", refs, near([clients, acme, acmeSite]))?.id).toBe(acmeSite.id);
    expect(findBoard("website", refs, near([clients, beta]))?.id).toBe(betaSite.id);
    // (From Invoices: the two in Clients are closer than the shorter one at the top; between them,
    // the tree's order.)
    expect(findBoard("website", refs, near([clients, invoices]))?.id).toBe(acmeSite.id);
    // (From the main board: the shortest path.)
    expect(findBoard("website", refs, near())?.id).toBe(site.id);
  });

  it("a whole name before one it starts, before one it holds; the space new lines go to first", () => {
    const more = [...places, place("Web", "board", acme), place("Old web", "board")];
    const r = boardRefs(more, ["work", "personal"]);
    expect(named(suggestBoards("web", r, near()))).toEqual(["Work › Clients › Acme › Web", "Work › Website", "Work › Clients › Acme › Website", "Work › Clients › Beta Studio › Website", "Work › Old web"]);
    expect(findBoard("trip", r, near([], "work"))?.space).toBe("personal");
  });

  it("a bare @ offers the open board first, then the tree's order", () => {
    expect(named(suggestBoards("", refs, near([clients, invoices]))).slice(0, 3)).toEqual(["Work › Clients › Invoices", "Work", "Work › Website"]);
    expect(suggestBoards("", refs, near())[0]).toEqual(ref(null));
  });

  it("completing writes the board's tag, which finds it again", () => {
    const at = tagAt("Plan @bet", 9, "@")!;
    expect(at).toEqual({ start: 5, end: 9, query: "bet" });
    const done = completeBoard("Plan @bet", at, { name: "Beta Studio" });
    expect(done).toEqual({ text: "Plan @beta-studio ", caret: 18 });
    // ("#" words are #'s own.)
    expect(tagAt("Plan #bet", 9, "@")).toBeNull();
    expect(tagAt("me@site", 7, "@")).toBeNull();
  });
});

describe("#note prefers the open board", () => {
  let nid = 0;
  const note = (title: string, space: Space, board: number | null): Note => ({
    id: ++nid,
    title,
    space,
    palette: "soft",
    color: "Butter",
    sort: nid,
    archived: false,
    created_at: 0,
    wide: false,
    folded: false,
    paper: "plain",
    board_id: board,
  });
  const homeAcme = note("Acme", "personal", null);
  const mainAcme = note("Acme", "work", null);
  const siteAcme = note("Acme", "work", acmeSite.id);
  const acmePlan = note("Acme plan", "work", acmeSite.id);
  const notes = [homeAcme, mainAcme, siteAcme, acmePlan];
  const on = (board: number | null) => (n: Note) => n.space === "work" && (n.board_id ?? null) === board;

  it("on the open board first, then the space new lines go to, then anywhere; a whole name first at each", () => {
    expect(findNoteForTag("acme", notes, "work", on(acmeSite.id))?.id).toBe(siteAcme.id);
    expect(findNoteForTag("acme", notes, "work", on(null))?.id).toBe(mainAcme.id);
    expect(findNoteForTag("acme", notes, "personal", on(trip.id))?.id).toBe(homeAcme.id);
    // (Without a board open to prefer: the space first, as before boards.)
    expect(findNoteForTag("acme", notes, "work")?.id).toBe(mainAcme.id);
    // A whole name anywhere before a name only starting with it on the open board.
    expect(findNoteForTag("acme", [acmePlan, homeAcme], "work", on(acmeSite.id))?.id).toBe(homeAcme.id);
  });

  it("the # list in the same order", () => {
    expect(suggestNotes("acme", notes, "work", 6, on(acmeSite.id)).map((n) => n.id)[0]).toBe(siteAcme.id);
    expect(suggestNotes("acme", notes, "work", 6, on(null)).map((n) => n.id)[0]).toBe(mainAcme.id);
  });
});
