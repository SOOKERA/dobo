// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A detail being written in: a choice's list as it is typed in, what couldn't be kept is there again, and
// what is made on the way (a choice, a thing to link) is one step with the value.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Cell, Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let w: typeof import("./cellWriting");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  w = await import("./cellWriting");
});
afterEach(() => vi.restoreAllMocks());

const note = (title: string): Note => s.store.notes.find((n) => n.title === title)!;
const field = (of: string, name: string) => k.fieldsOf(k.kindNamed(of)!.id).find((f) => f.name === name)!;
const cell = async (n: Note, f: string): Promise<Cell | undefined> => (await s.api.detailsOf({ note: n.id }))?.cells[f];

describe("a choice's list", () => {
  const names = (words: string, same = false, now: string | null = "Read") => {
    const f = field("Book", "Status");
    const { lines, at } = w.picksFor(f, f.options.choices!.find((c) => c.name === now)?.id, words, same);
    return [lines.map((l) => ("pick" in l ? l.pick.name : "make" in l ? `+${l.make}` : "-")), at] as const;
  };
  it("opened: all of them, the one there now first for Enter, and nothing at all last", () => {
    expect(names("Read", true)).toEqual([["To read", "Reading", "Read", "-"], 2]);
    expect(names("", true, null)).toEqual([["To read", "Reading", "Read"], 0]);
  });
  it("typed: those it may be, the best for Enter, one to make unless it has that name", () => {
    expect(names("rea")).toEqual([["To read", "Reading", "Read", "+rea"], 1]);
    expect(names("READ")).toEqual([["To read", "Reading", "Read"], 2]);
    expect(names(" Given up ")).toEqual([["+Given up"], 0]);
  });
  it("emptied by hand: Enter empties it", () => {
    expect(names("")).toEqual([["To read", "Reading", "Read", "-"], 3]);
  });
  it("one made: the detail has it, the thing too, one Undo for both", async () => {
    const f = field("Book", "Status");
    const was = await cell(note("Dune"), f.id);
    expect(await w.makeChoice({ note: note("Dune").id }, f, " Given up ")).toBe(true);
    const made = field("Book", "Status").options.choices!.at(-1)!;
    expect(made.name).toBe("Given up");
    expect(await cell(note("Dune"), f.id)).toBe(made.id);
    await s.store.undo();
    expect(field("Book", "Status").options.choices).toHaveLength(3);
    expect(await cell(note("Dune"), f.id)).toBe(was);
  });
});

describe("what couldn't be kept", () => {
  it("is there for that detail of that thing alone, until it is let go", () => {
    const [dune, kitchen] = [{ note: note("Dune").id }, { note: note("Kitchen").id }];
    w.keepTyped(dune, "f", "about five");
    expect(w.typedBefore(dune, "f")).toBe("about five");
    // (By its address too: the same thing.)
    expect(w.typedBefore({ address: s.store.thingOf(dune)!.address }, "f")).toBe("about five");
    expect(w.typedBefore(kitchen, "f")).toBeUndefined();
    expect(w.typedBefore(dune, "g")).toBeUndefined();
    w.keepTyped(dune, "f", null);
    expect(w.typedBefore(dune, "f")).toBeUndefined();
  });
});

describe("a link", () => {
  it("offers the things of its kind, never the thing itself nor one named already", async () => {
    const { findThings } = await import("./links.svelte");
    const bois = { note: note("Atelier Bois").id };
    const f = field("Client", "Projects");
    expect(w.kindLinked(f)).toBe(k.kindNamed("Project")!.id);
    expect(w.linksMany(f)).toBe(true);
    expect(w.linksMany(field("Project", "Client"))).toBe(false);
    const has = (await cell(note("Atelier Bois"), f.id)) as string[];
    const ask = w.linkAskFor(bois, f, { at: { x: 0, y: 0 }, now: null, not: has, pick: () => {} });
    const names = findThings("", 30, { not: ask.not, among: ask.among }).map((l) => l.look.name);
    expect(names.sort()).toEqual(["Logo", "Photos", "Shop signs"]);
    expect(ask.makeWhere).toBe("Projects");
  });
  it("one made on the way is of that kind, on its board; the note, its kind and the link are one step", async () => {
    const dune = { note: note("Dune").id };
    const f = field("Book", "Lent to");
    const was = await cell(note("Dune"), f.id);
    const pick = vi.fn();
    const ask = w.linkAskFor(dune, f, { at: { x: 0, y: 0 }, now: null, pick });
    // (Linked as it is made: nothing left to pick.)
    expect(await ask.make!("Nobody Known")).toBeNull();
    expect(pick).not.toHaveBeenCalled();
    const made = note("Nobody Known");
    const address = s.store.thingOfNote(made.id)!.address;
    expect(s.store.kindOf(made.id)?.name).toBe("Person");
    expect(await cell(note("Dune"), f.id)).toEqual([address]);
    await s.store.undo();
    expect(s.store.noteById(made.id)).toBeUndefined();
    expect(await cell(note("Dune"), f.id)).toEqual(was);
  });
});
