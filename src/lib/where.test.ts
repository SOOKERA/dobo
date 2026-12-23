// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where a note is, held to the same cases as Rust (waiting.cases.json): `whereIs`, and the store's
// own answers over them (`whereOf`, `boardFor`, what waits and how much).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import cases from "./waiting.cases.json";
import { testStore } from "./testStore";
import { countsUnder, sameWhere, type Where } from "./where";
import type { Everything, Item, Note, Place, Space, Thing } from "./types";

type Case = {
  name: string;
  places: [number, Space, string, number | null, string][];
  notes: [number, string, Space, boolean, number | null][];
  things: { note?: number; place?: number; waiting?: boolean; away?: string }[];
  items: [number, number, number | null, boolean][];
  where: Record<string, string>;
  count: Record<Space, number>;
};
const all = (cases as unknown as { cases: Case[] }).cases;
const words = (w: Where) => ("id" in w ? `${w.at}:${w.id}` : w.at);

let s: Awaited<ReturnType<typeof testStore>>;
let usual: () => Promise<Everything>;
beforeAll(async () => {
  s = await testStore();
  usual = s.api.loadAll;
});
afterAll(() => void (s.api.loadAll = usual));

/** The store over a case's notes file. */
async function load(c: Case) {
  const base = await usual();
  const note = ([id, title, space, archived, board_id]: Case["notes"][number]): Note => ({ ...base.notes[0], id, title, space, archived, board_id, sort: id });
  const item = ([id, note_id, parent_id, done]: Case["items"][number]): Item => ({ ...base.items[0], id, note_id, parent_id, done_at: done ? 1 : null, sort: id });
  const place = ([id, space, kind, parent_id, name]: Case["places"][number]) => ({ id, space, kind, parent_id, name, sort: id }) as Place;
  const thing = (t: Case["things"][number], i: number): Thing => ({ address: `${i}`.padStart(32, "0"), note_id: t.note ?? null, place_id: t.place ?? null, waiting: !!t.waiting, away: t.away ?? null, away_at: t.away ? 1 : null, away_with: null, last_name: "", last_space: "" });
  s.api.loadAll = () => Promise.resolve({ ...base, notes: c.notes.map(note), items: c.items.map(item), places: c.places.map(place), things: c.things.map(thing), pages: [], wall_items: [], wall_links: [] });
  await s.store.reload();
}

describe("where each note is", () => {
  for (const c of all)
    it(c.name, async () => {
      await load(c);
      const { store } = s;
      const live = store.notes.filter((n) => !n.archived);
      const where = Object.fromEntries(live.map((n) => [String(n.id), words(store.whereOf(n))]));
      expect(where).toEqual(Object.fromEntries(Object.entries(c.where).filter(([id]) => live.some((n) => String(n.id) === id))));
      // (Every live note of the case is told: none left out of it.)
      expect(Object.keys(where).sort()).toEqual(Object.keys(c.where).sort());
      for (const n of live) {
        const w = c.where[n.id];
        expect(store.boardFor(n), n.title).toBe(/^(board|home):/.test(w) ? Number(w.split(":")[1]) : null);
      }
      for (const space of ["work", "personal"] as const) {
        store.view = space;
        expect(store.inboxCount, space).toBe(c.count[space]);
      }
      store.view = "all";
      expect(store.inboxCount).toBe(c.count.work + c.count.personal);
      expect(store.waitingNotes.map((n) => n.id)).toEqual(live.filter((n) => c.where[n.id] === "inbox" && !store.inboxIds.has(n.id)).map((n) => n.id));
    });

  it("a note asked about without its id is judged by its board alone, as ever", async () => {
    await load(all.find((c) => c.name.startsWith("a board's own note"))!);
    expect(words(s.store.whereOf({ space: "work", board_id: 5 }))).toBe("board:5");
    expect(words(s.store.whereOf({ space: "work", board_id: null }))).toBe("main");
    // (A board of the other space isn't its own.)
    expect(words(s.store.whereOf({ space: "personal", board_id: 5 }))).toBe("main");
  });
});

it("two answers are the same place, or not", () => {
  expect(sameWhere({ at: "board", id: 1 }, { at: "board", id: 1 })).toBe(true);
  expect(sameWhere({ at: "board", id: 1 }, { at: "home", id: 1 })).toBe(false);
  expect(sameWhere({ at: "board", id: 1 }, { at: "board", id: 2 })).toBe(false);
  expect(sameWhere({ at: "main" }, { at: "main" })).toBe(true);
  expect(countsUnder({ at: "inbox" })).toBeNull();
});
