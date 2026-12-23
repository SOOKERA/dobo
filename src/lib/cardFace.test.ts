// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a thing shows on a list's card, over the preview's world (?vault=sample): the detail the list goes by
// is always there, a bare figure says its name, the next task is the first in time.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { ListOf } from "./types";

let s: Awaited<ReturnType<typeof testStore>>;
let k: typeof import("./kinds.svelte");
let L: typeof import("./lists.svelte");
let F: typeof import("./cardFace");
const stops: (() => void)[] = [];
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 15, 10, 30), toFake: ["Date"] });
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  L = await import("./lists.svelte");
  F = await import("./cardFace");
});
afterEach(() => {
  stops.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!.id;
const field = (of: string, name: string) => k.fieldsOf(kind(of)).find((f) => f.name === name)!;
async function open(of: ListOf) {
  const d = new L.ListData(() => of);
  stops.push(d.start());
  await vi.waitFor(() => expect(d.ready).toBe(true));
  return { d, line: (title: string) => d.lines.find((l) => l.note.title === title)! };
}

describe("a card's two details", () => {
  it("the one the list goes by first, then the first of each sort as the table has them", async () => {
    const { d } = await open({ kind: kind("Book") });
    const names = (sort: { by: string }[], columns: { col: string }[] | null = null) => {
      const f = F.cardFields(d, { sort, columns });
      return [f.say?.name, f.fact?.name];
    };
    expect(names([])).toEqual(["Author", "Rating"]);
    expect(names([{ by: field("Book", "Finished").id }])).toEqual(["Author", "Finished"]);
    expect(names([{ by: field("Book", "Status").id }])).toEqual(["Status", "Rating"]);
    // (By its name, or where it is: nothing of its own to show for that.)
    expect(names([{ by: "name" }])).toEqual(["Author", "Rating"]);
    expect(names([{ by: "where" }], [{ col: "name" }])).toEqual([undefined, undefined]);
  });

  it("a bare figure says its name; one with its unit, a date or words say it all", async () => {
    const books = await open({ kind: kind("Book") });
    expect(F.factOf(field("Book", "Rating"), books.line("Dune"))).toEqual({ name: "Rating", text: "5" });
    expect(F.factOf(field("Book", "Finished"), books.line("Dune"))).toEqual({ name: "", text: "22 Nov" });
    expect(F.factOf(field("Book", "Rating"), books.line("Station Eleven"))).toBeNull();
    expect(F.factOf(undefined, books.line("Dune"))).toBeNull();
    const projects = await open({ kind: kind("Project") });
    expect(F.factOf(field("Project", "Price"), projects.line("Website"))).toEqual({ name: "", text: "1,920\u00a0€" });
    expect(F.factOf(field("Project", "Client"), projects.line("Website"))).toEqual({ name: "", text: "Atelier Bois" });
  });
});

describe("its next task and its first words", () => {
  it("the first in time of those left; none with a time, the first there is; all done, none", async () => {
    const board = s.store.places.find((p) => p.name === "Website" && s.store.boardSpaces.has(p.id))!;
    const { line } = await open({ board: s.store.thingOfPlace(board.id)!.address });
    expect(F.nextTask(line("Contact form"))?.text).toBe("Send a test message");
    expect(F.nextTask(line("Photos"))?.text).toBe("Choose twelve");
    expect(F.nextTask(line("Words"))).toBeUndefined();
  });

  it("its page's words, else its ideas, else nothing", async () => {
    const { line } = await open({ kind: kind("Book") });
    expect(F.faceWords(line("Station Eleven"))).toContain("Ana says");
    const board = s.store.places.find((p) => p.name === "Website" && s.store.boardSpaces.has(p.id))!;
    const site = await open({ board: s.store.thingOfPlace(board.id)!.address });
    expect(F.faceWords(site.line("Photos"))).toBe("One picture of the hands at work");
    expect(F.faceWords(site.line("Launch"))).toBe("");
  });
});
