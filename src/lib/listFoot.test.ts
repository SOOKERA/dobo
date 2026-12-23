// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The totals at a list's foot (5-sums), over the preview's world: what they add up is what shows.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { ListOf } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let L: typeof import("./lists.svelte");
let F: typeof import("./listFoot");
let i18n: typeof import("./i18n.svelte").i18n;
const stops: (() => void)[] = [];
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 15, 10, 30), toFake: ["Date"] });
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  L = await import("./lists.svelte");
  F = await import("./listFoot");
  i18n = (await import("./i18n.svelte")).i18n;
});
afterEach(() => {
  stops.splice(0).forEach((f) => f());
  vi.useRealTimers();
});
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!.id;
const field = (of: string, name: string) => k.fieldsOf(kind(of)).find((f) => f.name === name)!;
async function open(of: ListOf) {
  const d = new L.ListData(() => of);
  stops.push(d.start());
  await vi.waitFor(() => expect(d.ready).toBe(true));
  return d;
}
const plain = (x: { label: string; text: string } | null) => x && `${x.label}|${x.text}`.replace(/[\u00a0\u202f]/g, " ");

describe("the totals of a list", () => {
  it("as the sketch has them, in both languages", async () => {
    const d = await open({ kind: kind("Project") });
    const foot = (name: string, how: Parameters<typeof F.footOf>[2]) => plain(F.footOf(d.lines, field("Project", name).id, how, d));
    expect(["sum", "average", "smallest", "largest", "count"].map((h) => foot("Hours", h as "sum"))).toEqual(["Sum|92 h", "Average|18.4 h", "Smallest|9 h", "Largest|32 h", "Filled in|5"]);
    expect([foot("Rate", "average"), foot("Price", "sum"), foot("Paid", "ticked")]).toEqual(["Average|56 €", "Sum|5,235 €", "Done|3 of 5"]);
    expect([foot("Deadline", "smallest"), foot("Deadline", "largest")]).toEqual(["Earliest|10 Nov", "Latest|Fri 8 Jan"]);
    expect(plain(F.footOf(d.lines, "name", "count", d))).toBe("|5 in all");
    i18n.choice = "fr";
    expect([foot("Hours", "average"), foot("Price", "sum"), foot("Paid", "ticked")]).toEqual(["Moyenne|18,4 h", "Somme|5 235 €", "Fait|3 sur 5"]);
  });
  it("of the lines it is given only; nothing to add up says nothing; a total that isn't its own neither", async () => {
    const d = await open({ kind: kind("Book") });
    const rating = field("Book", "Rating").id;
    const unread = d.lines.filter((l) => l.cells[rating] === undefined);
    expect(unread).toHaveLength(2);
    expect(F.footOf(unread, rating, "average", d)).toBeNull();
    expect(plain(F.footOf(unread, rating, "count", d))).toBe("Filled in|0");
    // (Whole ratings: one figure more says what their average is.)
    expect(plain(F.footOf(d.lines, rating, "average", d))).toBe("Average|4.3");
    expect(F.footOf(d.lines, field("Book", "Author").id, "sum", d)).toBeNull();
    expect(F.footOf(d.lines, rating, undefined, d)).toBeNull();
  });
  it("a board's notes: their tasks, all together", async () => {
    const place = s.store.places.find((p) => p.name === "Website")!.id;
    const d = await open({ board: s.store.thingOfPlace(place)!.address });
    expect(plain(F.footOf(d.lines, "progress", "ticked", d))).toBe("Done|8 of 18");
    expect(F.footsFor("status", undefined)).toEqual(["count"]);
  });
  it("cents add up to what is seen, however many there are", () => {
    expect(F.added([0.1, 0.2])).toBe(0.3);
    expect(F.added(Array.from({ length: 1000 }, () => 0.1))).toBe(100);
    expect(F.added([1e15, 0.5, -1e15])).toBe(0.5);
    expect(F.added([])).toBe(0);
  });
  it("a thousand is read as one", () => {
    expect([F.counted(8), F.counted(1000)]).toEqual([8, "1,000"]);
  });
});
