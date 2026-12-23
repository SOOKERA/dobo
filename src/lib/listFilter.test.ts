// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A list's filters, over the preview's world (?vault=sample): each way keeps the lines one would expect
// and reads as a sentence in both languages; one on what is gone holds nothing back, and counts again once
// it is back.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Filter } from "./listFilter";
import type { testStore } from "./testStore";
import type { ListOf } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let L: typeof import("./lists.svelte");
let W: typeof import("../components/lists/filterWords");
let F: typeof import("./listFilter");
let lingo: typeof import("./i18n.svelte");
type Data = InstanceType<typeof L.ListData>;
const stops: (() => void)[] = [];
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 15, 10, 30), toFake: ["Date"] });
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  L = await import("./lists.svelte");
  W = await import("../components/lists/filterWords");
  F = await import("./listFilter");
  lingo = await import("./i18n.svelte");
});
afterEach(() => {
  stops.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!.id;
const field = (of: string, name: string) => k.fieldsOf(kind(of)).find((f) => f.name === name)!;
const boardId = (name: string) => s.store.places.find((p) => p.name === name && s.store.boardSpaces.has(p.id))!.id;
async function open(of: ListOf) {
  const d = new L.ListData(() => of);
  stops.push(d.start());
  await vi.waitFor(() => expect(d.ready).toBe(true));
  return d;
}
const kept = (d: Data, ...where: Filter[]) => d.shown({ sort: [{ by: "name" }], where, archived: false }).map((l) => l.note.title);
const said = (d: Data, f: Filter) => {
  const en = W.filterWords(f, d);
  lingo.i18n.choice = "fr";
  const fr = W.filterWords(f, d).replace(/[\u00a0\u202f]/g, " ");
  lingo.i18n.choice = "en";
  return [en, fr];
};

describe("books", () => {
  it("choices, words, numbers, dates", async () => {
    const d = await open({ kind: kind("Book") });
    const [author, status, rating, finished] = ["Author", "Status", "Rating", "Finished"].map((n) => field("Book", n));
    const read = status.options.choices!.find((c) => c.name === "Read")!.id;
    expect(kept(d, { col: status.id, is: "is", to: read })).toHaveLength(6);
    expect(kept(d, { col: status.id, is: "is", to: "read" })).toHaveLength(6);
    expect(kept(d, { col: status.id, is: "not", to: read })).toEqual(["Station Eleven", "The Left Hand of Darkness"]);
    expect(kept(d, { col: author.id, is: "has", to: " HERBERT" })).toEqual(["Dune"]);
    expect(kept(d, { col: author.id, is: "is", to: "frank herbert" })).toEqual(["Dune"]);
    expect(kept(d, { col: "name", is: "has", to: "one's" })).toEqual(["A Room of One’s Own"]);
    expect(kept(d, { col: rating.id, is: "after", to: 4 })).toEqual(["Dune", "Invisible Cities", "Piranesi"]);
    expect(kept(d, { col: rating.id, is: "before", to: 4 })).toEqual(["A Room of One’s Own"]);
    expect(kept(d, { col: rating.id, is: "is", to: 4 })).toHaveLength(2);
    // (Nothing there isn't 4 either.)
    expect(kept(d, { col: rating.id, is: "not", to: 4 })).toHaveLength(6);
    expect(kept(d, { col: rating.id, is: "empty" })).toEqual(["Station Eleven", "The Left Hand of Darkness"]);
    expect(kept(d, { col: rating.id, is: "filled" }, { col: rating.id, is: "before", to: 5 })).toHaveLength(3);
    expect(kept(d, { col: finished.id, is: "after", to: "2026-11-21" })).toEqual(["Dune"]);
    expect(kept(d, { col: finished.id, is: "after", to: "2026-11-22" })).toEqual([]);
    expect(kept(d, { col: finished.id, is: "is", to: "2026-11-22" })).toEqual(["Dune"]);
    expect(kept(d, { col: finished.id, is: "before", to: "today" })).toHaveLength(6);
    expect(said(d, { col: status.id, is: "is", to: read })).toEqual(["Status is Read", "Status : Read"]);
    expect(said(d, { col: status.id, is: "not", to: read })).toEqual(["Status isn’t Read", "Status : tout sauf Read"]);
    expect(said(d, { col: author.id, is: "has", to: "Herb" })).toEqual(["Author contains “Herb”", "Author contient « Herb »"]);
    expect(said(d, { col: rating.id, is: "after", to: 3 })).toEqual(["Rating over 3", "Rating : plus de 3"]);
    expect(said(d, { col: finished.id, is: "before", to: "2026-11-22" })).toEqual(["Finished before 22 Nov", "Finished avant le 22 nov."]);
    expect(said(d, { col: finished.id, is: "after", to: "today" })).toEqual(["Finished after today", "Finished après aujourd’hui"]);
    expect(said(d, { col: finished.id, is: "is", to: "2026-11-22" })).toEqual(["Finished is 22 Nov", "Finished le 22 nov."]);
    expect(said(d, { col: rating.id, is: "empty" })).toEqual(["Rating is empty", "Rating : vide"]);
  });

  it("where they live: by the board itself, whatever it is called later", async () => {
    const d = await open({ kind: kind("Book") });
    const picks = W.picksFor("where", d)!;
    expect(picks.length).toBeGreaterThan(1);
    const news = picks.find((p) => p.name === "Newsletter")!;
    const to = news.to ?? (await s.store.addressOf({ place: news.board! }))!;
    expect(kept(d, { col: "where", is: "is", to })).toEqual(["The Design of Everyday Things"]);
    expect(kept(d, { col: "where", is: "not", to })).toHaveLength(7);
    await s.store.renamePlace(s.store.places.find((p) => p.id === boardId("Newsletter"))!, "Letters");
    expect(kept(d, { col: "where", is: "is", to })).toEqual(["The Design of Everyday Things"]);
    expect(said(d, { col: "where", is: "is", to })).toEqual(["In Letters", "Dans Letters"]);
    expect(said(d, { col: "where", is: "not", to: "work-inbox" })[0]).toBe("Not in Work › Inbox");
  });

  it("a number is compared as it reads: 4.6 shown as 5 is 5", async () => {
    const r = field("Book", "Rating");
    await k.changeField(r.id, { options: { ...r.options, decimals: 0 } });
    await k.setCell({ note: s.store.notes.find((n) => n.title === "Dune")!.id }, r.id, 4.6);
    const d = await open({ kind: kind("Book") });
    const dune = (...where: Filter[]) => kept(d, ...where).includes("Dune");
    expect([dune({ col: r.id, is: "is", to: 5 }), dune({ col: r.id, is: "not", to: 5 }), dune({ col: r.id, is: "before", to: 5 }), dune({ col: r.id, is: "after", to: 4 })]).toEqual([true, false, false, true]);
    // (What it is compared with, too: "over 4.6" is over 5.)
    expect([dune({ col: r.id, is: "after", to: 4.6 }), dune({ col: r.id, is: "is", to: 4.6 })]).toEqual([false, true]);
  });

  it("a web address is found as it is shown, and as it is kept", async () => {
    const f = (await k.addField(kind("Book"), { name: "Site", type: "web" }))!;
    await k.setCell({ note: s.store.notes.find((n) => n.title === "Dune")!.id }, f, "https://www.example.com/dune");
    const d = await open({ kind: kind("Book") });
    for (const to of ["https://www.example.com/dune", "http://example.com/dune", "www.example.com/dune", "example.com/dune", "Example.com/DUNE"]) expect(kept(d, { col: f, is: "is", to }), to).toEqual(["Dune"]);
    for (const to of ["https://www.example.com", "www.example.com", "example.com/du", "https://", "dune"]) expect(kept(d, { col: f, is: "has", to }), to).toEqual(["Dune"]);
    expect(kept(d, { col: f, is: "is", to: "example.com" })).toEqual([]);
    expect(kept(d, { col: f, is: "not", to: "https://www.example.com/dune" })).toHaveLength(7);
  });

  it("what is gone holds nothing back, and counts again once it is back", async () => {
    const d = await open({ kind: kind("Book") });
    const rating = field("Book", "Rating");
    const f: Filter = { col: rating.id, is: "after", to: 4 };
    expect(kept(d, f)).toHaveLength(3);
    await k.takeOutField(rating.id);
    expect([F.live(f, d), kept(d, f).length]).toEqual([false, 8]);
    await k.putBackField(rating.id);
    expect([F.live(f, d), kept(d, f).length]).toEqual([true, 3]);
    // (Not whole, or asked of something it can't be asked of.)
    for (const bad of [{ col: rating.id, is: "after" }, { col: rating.id, is: "ticked" }, { col: "f".repeat(32), is: "empty" }, { col: field("Book", "Status").id, is: "is", to: "00000000" }] as Filter[]) expect(kept(d, bad), JSON.stringify(bad)).toHaveLength(8);
  });
});

describe("projects, and the notes of a board", () => {
  it("links, ticks, calculations", async () => {
    const d = await open({ kind: kind("Project") });
    const [client, paid, price] = ["Client", "Paid", "Price"].map((n) => field("Project", n));
    const bois = W.picksFor(client.id, d)!.find((p) => p.name === "Atelier Bois")!;
    expect(kept(d, { col: client.id, is: "is", to: bois.to! })).toEqual(["Brochure", "Website"]);
    expect(kept(d, { col: client.id, is: "has", to: "lyon" })).toEqual(["Photos"]);
    expect(kept(d, { col: paid.id, is: "ticked" })).toEqual(["Logo", "Photos", "Website"]);
    // (A box never ticked isn't ticked.)
    expect(kept(d, { col: paid.id, is: "unticked" })).toEqual(["Brochure", "Shop signs"]);
    expect(kept(d, { col: price.id, is: "after", to: 1000 })).toContain("Website");
    expect(said(d, { col: price.id, is: "before", to: 1000 })[0]).toBe("Price under 1,000\u00a0€");
    expect(said(d, { col: paid.id, is: "unticked" })).toEqual(["Paid isn’t ticked", "Paid : pas coché"]);
  });

  it("how they stand", async () => {
    const d = await open({ board: s.store.thingOfPlace(boardId("Website"))!.address });
    expect(kept(d, { col: "status", is: "is", to: "late" })).toEqual(["Contact form"]);
    expect(kept(d, { col: "status", is: "not", to: "done" })).not.toContain("Words");
    expect(kept(d, { col: "progress", is: "after", to: 0.5 })).toEqual(["Photos", "Words"]);
    expect(kept(d, { col: "next", is: "before", to: "today" })).toEqual(["Contact form"]);
    expect(kept(d, { col: "next", is: "is", to: "today" })).toEqual(["Welcome screen"]);
    expect(kept(d, { col: "next", is: "empty" })).toEqual(["Words"]);
    expect(said(d, { col: "status", is: "is", to: "late" })).toEqual(["Status is Late", "État : En retard"]);
    expect(said(d, { col: "progress", is: "after", to: 0.5 })).toEqual(["Progress over 50%", "Avancement : plus de 50 %"]);
    // (A share typed with its one decimal is said with it: the words are what is kept.)
    expect(said(d, { col: "progress", is: "before", to: 0.125 })).toEqual(["Progress under 12.5%", "Avancement : moins de 12,5 %"]);
  });

  it("every way there is reads as a sentence, in both languages", async () => {
    for (const of of [{ kind: kind("Book") }, { kind: kind("Project") }, { board: s.store.thingOfPlace(boardId("Website"))!.address }]) {
      const d = await open(of);
      const { allColumns } = await import("../components/lists/sortWords");
      for (const col of allColumns(d)) {
        const sort = F.filterSort(col, d)!;
        for (const is of F.waysOf(col, d)) {
          const pick = W.picksFor(col, d)?.[0];
          const to = F.aloneIs(is) ? undefined : pick ? (pick.to ?? (await s.store.addressOf({ place: pick.board! }))!) : sort === "date" ? "2026-12-21" : sort === "words" ? "x" : 1;
          const f: Filter = { col, is, ...(to === undefined ? {} : { to }) };
          if (!pick && W.picksFor(col, d) && !F.aloneIs(is)) continue;
          expect(F.live(f, d), JSON.stringify(f)).toBe(true);
          for (const x of said(d, f)) expect(x).toMatch(/^\S.*\S$/);
          expect(W.wayWords(is, sort)).not.toContain("(");
        }
      }
    }
  });
});
