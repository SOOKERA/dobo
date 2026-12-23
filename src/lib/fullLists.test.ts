// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the full audit of lists and their details found, over the preview's world (?vault=sample): a type
// changed under an open list, and what was typed under the one before; a unit changed, and the calculations
// made of it; a detail taken out that others read; a link told afterwards what it goes to.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Cell, FieldType, ListOf, Note, Ref, ThingField } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let k: typeof import("./kinds.svelte");
let c: typeof import("./cells");
let L: typeof import("./lists.svelte");
let i18n: typeof import("./i18n.svelte").i18n;
const stops: (() => void)[] = [];
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  k = await import("./kinds.svelte");
  c = await import("./cells");
  L = await import("./lists.svelte");
  i18n = (await import("./i18n.svelte")).i18n;
});
afterEach(() => {
  stops.splice(0).forEach((f) => f());
  i18n.choice = "en";
  vi.restoreAllMocks();
});

const note = (title: string): Note => s.store.notes.find((n) => n.title === title)!;
const kind = (name: string) => k.liveKinds().find((x) => x.name === name)!;
const field = (of: string, name: string): ThingField => k.fieldsOf(kind(of).id).find((f) => f.name === name)!;
const cell = async (of: Ref, f: string): Promise<Cell | undefined> => (await s.api.detailsOf(of))?.cells[f];
const typ = (f: string, type: FieldType) => k.changeField(f, { type });
async function open(of: ListOf) {
  const d = new L.ListData(() => of);
  stops.push(d.start());
  await vi.waitFor(() => expect(d.ready).toBe(true));
  return d;
}
/** A detail of Book, typed as words: each book's own. */
async function pages(words: Record<string, string>, called = "Pages"): Promise<string> {
  const f = (await k.addField(kind("Book").id, { name: called, type: "text" }))!;
  for (const [title, w] of Object.entries(words)) await k.setCell({ note: note(title).id }, f, w);
  return f;
}
const held = async (f: string, ...titles: string[]) => Promise.all(titles.map((t) => cell({ note: note(t).id }, f)));

describe("T1, a type changed under an open list", () => {
  it("every line says what the file holds, after each change, its Undo and its Redo", async () => {
    const d = await open({ kind: kind("Project").id });
    const f = field("Project", "Hours").id;
    const same = async (when: string) => {
      const file = Object.fromEntries((await s.api.listRows({ kind: kind("Project").id })).map((r) => [r.address, r.cells[f]]));
      expect(Object.fromEntries(d.lines.map((l) => [l.address, l.cells[f]])), when).toEqual(file);
    };
    const was = await held(f, "Website", "Brochure");
    for (const t of ["tick", "number", "text", "number"] as const) {
      await typ(f, t);
      await same(t);
      await s.store.undo();
      await same(`${t}, taken back`);
      await s.store.redo();
      await same(`${t}, again`);
    }
    expect(await held(f, "Website", "Brochure")).toEqual(was);
  });
});

describe("T2, what was typed before, under a type it reads as", () => {
  it("a number: what is plainly one is; the rest stays as typed, and is told; one Undo gives all back", async () => {
    const f = await pages({ Dune: "412", Kitchen: "1,920", Piranesi: "about 300" });
    const d = await open({ kind: kind("Book").id });
    await typ(f, "number");
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual([412, 1920, "about 300"]);
    expect(d.lines.filter((l) => l.cells[f] !== undefined).map((l) => c.misread(k.fieldById(f)!, l.cells[f])).filter(Boolean)).toEqual(["about 300"]);
    await s.store.undo();
    expect(k.fieldById(f)!.type).toBe("text");
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual(["412", "1,920", "about 300"]);
    await s.store.redo();
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual([412, 1920, "about 300"]);
  });
  it("read as it is typed in the language shown", async () => {
    i18n.choice = "fr";
    const f = await pages({ Dune: "12,5", Kitchen: "1,920", Piranesi: "7 mars" });
    await typ(f, "number");
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual([12.5, 1.92, "7 mars"]);
  });
  it("a date, by its words; a number is none", async () => {
    const f = await pages({ Dune: "2 Nov 2026", Kitchen: "2026-11-22", Piranesi: "soon" });
    await typ(f, "date");
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual(["2026-11-02", "2026-11-22", "soon"]);
    const n = await pages({ Dune: "12.11" }, "Weight");
    await typ(n, "number");
    await typ(n, "date");
    expect(await held(n, "Dune")).toEqual(["12.11"]);
    await typ(n, "number");
    expect(await held(n, "Dune")).toEqual([12.11]);
  });
  it("a choice, by its name; and once a choice of that name is added", async () => {
    const f = await pages({ Dune: "Read", Kitchen: "lost", Piranesi: "Reading" });
    await k.changeField(f, { type: "choice", options: { choices: [{ id: "0000000a", name: "Read" }] } });
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual(["0000000a", "lost", "Reading"]);
    await k.changeOptions(f, (o) => ({ choices: [...o.choices!, { id: "0000000b", name: "Lost" }] }));
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual(["0000000a", "0000000b", "Reading"]);
    await s.store.undo();
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual(["0000000a", "lost", "Reading"]);
  });
  it("choices made numbers are read by their names, one taken out never by its code", async () => {
    const f = await pages({}, "Stars");
    await k.changeField(f, { type: "choice", options: { choices: [{ id: "0000000a", name: "5" }, { id: "12345678", name: "4" }] } });
    await k.setCell({ note: note("Dune").id }, f, "0000000a");
    await k.setCell({ note: note("Kitchen").id }, f, "12345678");
    await k.changeOptions(f, (o) => ({ choices: o.choices!.slice(0, 1) }));
    await typ(f, "number");
    expect(await held(f, "Dune", "Kitchen")).toEqual([5, undefined]);
  });
  it("a tick: yes and no, in either language", async () => {
    const f = await pages({ Dune: "Yes", Kitchen: "non", Piranesi: "maybe" }, "Lent");
    await typ(f, "tick");
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual([1, undefined, "maybe"]);
    await s.store.undo();
    expect(await held(f, "Dune", "Kitchen", "Piranesi")).toEqual(["Yes", "non", "maybe"]);
  });
  it("what is in the Trash too: put back, it says it as the others do", async () => {
    const f = await pages({ Dune: "412", Piranesi: "474" });
    const other = note("Piranesi").id;
    await s.store.deleteNote(note("Piranesi"));
    await typ(f, "number");
    expect((await s.api.listRows({ field: f })).find((r) => r.note === other)?.cells[f]).toBe(474);
    await s.store.undo();
    expect((await s.api.listRows({ field: f })).find((r) => r.note === other)?.cells[f]).toBe("474");
  });
  it("a type that takes it as it is rewrites nothing", async () => {
    const f = await pages({ Dune: "412" });
    await typ(f, "number");
    const write = vi.spyOn(s.api, "vaultWrite");
    await typ(f, "text");
    await typ(f, "tick");
    expect(write.mock.calls.map(([p]) => p.length)).toEqual([1, 1]);
    await typ(f, "number");
    expect(await held(f, "Dune")).toEqual([412]);
  });
});

describe("T3, a unit changed", () => {
  const units = () => Object.fromEntries([["Project", "Price"], ["Client", "Billed"]].map(([o, n]) => [n, field(o, n).options.unit]));
  const rate = (unit: string) => k.changeOptions(field("Project", "Rate").id, () => ({ unit }));
  it("goes on to what is worked out from it, and from that; one Undo", async () => {
    expect(units()).toEqual({ Price: " €", Billed: " €" });
    await rate(" $");
    expect(units()).toEqual({ Price: " $", Billed: " $" });
    await s.store.undo();
    expect(units()).toEqual({ Price: " €", Billed: " €" });
    expect(field("Project", "Rate").options.unit).toBe(" €");
  });
  it("one chosen by hand stays, and what is made of it with it", async () => {
    const price = field("Project", "Price");
    await k.changeField(price.id, { options: { ...price.options, unit: " £", by_hand: ["unit"] } });
    expect(units()).toEqual({ Price: " £", Billed: " £" });
    await rate(" $");
    expect(units()).toEqual({ Price: " £", Billed: " £" });
    await rate(" £");
    await rate(" $");
    expect(units()).toEqual({ Price: " £", Billed: " £" });
  });
  it("one that says something else already was chosen: it stays", async () => {
    const progress = { ...field("Project", "Progress").options };
    await rate(" $");
    expect(field("Project", "Progress").options).toEqual(progress);
  });
  it("what can't be worked out meanwhile is left as it is, and follows once it can be", async () => {
    const id = field("Project", "Rate").id;
    await typ(id, "text");
    await k.changeOptions(field("Project", "Hours").id, () => ({ unit: " hrs" }));
    expect(units().Price).toBe(" €");
    await k.changeField(id, { type: "number", options: { ...field("Project", "Rate").options, unit: " $" } });
    expect(units()).toEqual({ Price: " $", Billed: " $" });
  });
  it("a calculation changed for another unit goes on too", async () => {
    const price = field("Project", "Price");
    await k.changeField(price.id, { options: { ...price.options, unit: " h", decimals: undefined, calc: { own: field("Project", "Hours").id } } });
    expect(units().Billed).toBe(" h");
  });
});

describe("T4, a detail others read", () => {
  it("names the calculations it would empty, those of other kinds and those that read them too", () => {
    const names = (of: string, n: string) => k.readersOf(field(of, n).id).map((f) => `${s.store.kindById(f.kind)!.name} › ${f.name}`);
    expect(names("Project", "Price")).toEqual(["Client › Billed"]);
    expect(names("Project", "Rate")).toEqual(["Project › Price", "Client › Billed"]);
    expect(names("Project", "Client")).toContain("Client › Billed");
    expect(names("Client", "Projects")).toContain("Client › Billed");
    expect(names("Book", "Status")).toEqual([]);
  });
  it("taken out, they say why they are empty; back, they are as before", async () => {
    const [price, billed] = [field("Project", "Price"), field("Client", "Billed")];
    const bois = { note: note("Atelier Bois").id };
    const was = await cell(bois, billed.id);
    await k.takeOutField(price.id);
    expect(await cell(bois, billed.id)).toEqual({ err: "gone" });
    expect(c.showCell(field("Client", "Billed"), { err: "gone" })).toEqual({ as: "why", why: "It reads “Price”, which was taken out." });
    expect(s.store.toast?.action).toBeTruthy();
    await s.store.undo();
    expect(await cell(bois, billed.id)).toEqual(was);
  });
});

describe("T6, what a link goes to", () => {
  const authors = async () => {
    const f = (await k.addField(kind("Book").id, { name: "Written by", type: "link", options: { to: null, back: null, many: false } }))!;
    const w = await import("./cellWriting");
    for (const [b, a] of [["Dune", "Frank Herbert"], ["Piranesi", "Jane Austen"]]) await w.makeLinked({ note: note(b).id }, k.fieldById(f)!, a, []);
    return f;
  };
  it("said afterwards: what it names already becomes one, on its board, its other side with it; one Undo", async () => {
    const f = await authors();
    const before = await held(f, "Dune", "Piranesi");
    expect(await k.linkTo(f, { make: "Author" })).toBe(true);
    const author = kind("Author");
    expect(k.fieldById(f)!.options.to).toBe(author.id);
    expect(await held(f, "Dune", "Piranesi")).toEqual(before);
    expect(s.store.kindOf(note("Frank Herbert"))?.id).toBe(author.id);
    const back = field("Author", "Books");
    expect(await cell({ note: note("Frank Herbert").id }, back.id)).toEqual([s.store.thingOfNote(note("Dune").id)!.address]);
    await s.store.undo();
    expect(k.fieldById(f)!.options.to).toBeNull();
    expect(k.kindNamed("Author")?.gone_at ?? 1).not.toBeNull();
    expect(s.store.kindOf(note("Frank Herbert"))).toBeUndefined();
    expect(await held(f, "Dune", "Piranesi")).toEqual(before);
  });
  it("a kind that is there; what is something else already stays what it is, linked", async () => {
    const f = await authors();
    await k.giveKind({ note: note("Jane Austen").id }, kind("Client").id);
    const book = (await cell({ note: note("Piranesi").id }, f)) as string[];
    const person = (await k.makeKind("Person"))!;
    expect(await k.linkTo(f, { to: person })).toBe(true);
    expect([s.store.kindOf(note("Frank Herbert"))?.name, s.store.kindOf(note("Jane Austen"))?.name]).toEqual(["Person", "Client"]);
    expect(await cell({ note: note("Piranesi").id }, f)).toEqual(book);
  });
  it("a new link and the kind it goes to are one step", async () => {
    const id = await k.addField(kind("Book").id, { name: "Written by", type: "link", options: { to: null, back: null, many: false }, make: "Author" });
    expect(k.fieldById(id!)!.options.to).toBe(kind("Author").id);
    expect(field("Author", "Books").options.of).toBe(id);
    await s.store.undo();
    expect([k.fieldById(id!)?.gone_at == null, k.kindNamed("Author")?.gone_at == null && !!k.kindNamed("Author")]).toEqual([false, false]);
  });
});

describe("C13, a calculation from a column's head", () => {
  it("is tried on the first, by name, that it gives something on", async () => {
    const p = kind("Project").id;
    await s.store.newThingAt("Aaa", { at: "inbox", space: "work" }, p);
    const on = async (tree: { own: string }) => {
      const a = await s.api.calcTry(p, null, { tree }, null);
      return a.ok ? thing(a.row) : a;
    };
    const thing = (address: string | null) => s.store.noteById(s.store.thingAt(address!)!.note_id!)!.title;
    expect(await on({ own: field("Project", "Hours").id })).toBe("Brochure");
    await k.addField(p, { name: "Never", type: "number" });
    expect(await on({ own: field("Project", "Never").id })).toBe("Aaa");
  });
});
