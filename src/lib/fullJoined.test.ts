// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the audit of the real screens on the real Rust found, on the preview's backend: the order of what a
// link brings back, a renamed thing's name in the words around it, and a kind undone with its board. (Rust's
// own: links.rs, said.rs, kinds/door_tests.rs.)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { FieldOptions, FieldType, Note, VaultPatch } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("");
});
afterEach(() => void vi.restoreAllMocks());

let ids = 0;
const id = () => (++ids).toString(16).padStart(32, "0");
const address = async (note: number): Promise<string> => {
  const a = await s.api.addressFor({ note });
  if (!a.ok) throw new Error(a.why);
  return a.thing.address;
};
const make = (title: string): Promise<Note> => s.api.createNote(title, "work", "soft", "Butter");
const write = async (...patches: VaultPatch[]) => {
  const a = await s.api.vaultWrite(patches);
  if (!a.ok) throw new Error(`${a.why} ${a.names}`);
  return a;
};
const kind = async (name: string) => {
  const k = id();
  await write({ do: "kind_make", id: k, name, symbol: "idea", sort: 0, home: null });
  return k;
};
const field = (k: string, name: string, type: FieldType, options: FieldOptions = {}, f = id()): VaultPatch & { id: string } => ({ do: "field_make", id: f, kind: k, name, type, options, sort: 0, quiet: false });

describe("J3, what a link brings back is in the order it was made", () => {
  it("the other side's cell, join and 'Linked from'", async () => {
    const [client, project] = [await kind("Client"), await kind("Project")];
    const [to, back, all] = [id(), id(), id()];
    await write(
      field(project, "Client", "link", { to: client, back, many: false }, to),
      field(client, "Projects", "back", { of: to }, back),
      field(client, "All", "calc", { calc: { how: "join", link: to, side: "to", what: { own: "name" } } }, all),
    );
    const atelier = await address((await make("Atelier")).id);
    await write({ do: "give", of: { address: atelier }, kind: client });
    const names = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
    const made: string[] = [];
    for (const n of names) made.push(await address((await make(n)).id));
    // (Linked in another order than made.)
    for (const a of [...made].reverse()) await write({ do: "give", of: { address: a }, kind: project }, { do: "cell", of: { address: a }, field: to, cell: [atelier] });
    const row = (await s.api.detailsOf({ address: atelier }))!;
    expect(row.cells[back]).toEqual(made);
    expect(row.cells[all]).toBe(names.join(", "));
    expect((await s.api.linkedFrom(atelier)).map((l) => l.src)).toEqual(made);
  });
});

describe("J4, a kind undone takes the board it was made with", () => {
  const list = (k: string, more: object = {}) => ({ type: "list", attrs: { id: "b1", of: { kind: k }, ...more } });
  const words = { type: "paragraph", attrs: { id: "b2" }, content: [{ type: "text", text: "To lend" }] };
  const doc = (...content: object[]) => JSON.stringify({ format: 1, type: "doc", content });
  const sort = { sort: [{ by: "name", down: true }], where: [], columns: [{ col: "name", w: 300 }] };
  it.each([
    ["its list sorted, and that undone", (k: string) => [doc(list(k, sort)), doc(list(k))], true],
    ["its list sorted", (k: string) => [doc(list(k, sort))], true],
    ["an empty line under it", (k: string) => [doc(list(k), { type: "paragraph", attrs: { id: "b2" } })], true],
    ["words written under it", (k: string) => [doc(list(k), words)], false],
    ["its list named", (k: string) => [doc(list(k, { name: "To read" }))], false],
  ])("%s", async (_, saves, goes) => {
    for (const used of [false, true]) {
      const k = id();
      const there = used ? (await s.api.createPlace("work", "board", null, `Books ${ids}`)).id : null;
      const page = { base_rev: 0, doc: doc(list(k)) };
      const made = await write({ do: "kind_make", id: k, name: `Book ${ids}`, symbol: "book", sort: 0, home: there == null ? { make: { space: "work", name: `Books ${ids}` }, page } : { place: there, page } });
      const place = made.kinds[0].place_id!;
      for (const d of saves(k)) {
        const r = await s.api.pageSavePlace(place, (await s.api.pageReadPlace(place))!.rev, d);
        expect(r.ok).toBe(true);
      }
      const last = (await s.api.pageReadPlace(place))!.doc;
      const back = await s.api.vaultUndo(made.undo!);
      if (!back.ok) throw new Error(back.why);
      const all = await s.api.loadAll();
      expect(all.places!.some((p) => p.id === place)).toBe(used || !goes);
      if (used) expect((await s.api.pageReadPlace(place))!.doc.includes('"list"')).toBe(!goes);
      await s.api.vaultUndo(back.undo!);
      const again = (await s.api.pageReadPlace(place))!;
      expect(again.doc).toBe(last);
      if (goes && !used) expect(again.rev).toBe(1);
    }
  });
});

describe("J2, a renamed thing says its new name wherever a page links to it", () => {
  const page = (to: string, more = "") => JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "a" }, content: [{ type: "text", text: `${more}As good as ` }, { type: "thing", attrs: { to, name: "Old" } }, { type: "text", text: ". More." }] }] });
  const words = async (n: Note, to: string) => {
    const file = (await s.api.loadAll()).pages!.find((p) => p.note === n.id)!;
    await vi.waitFor(() => expect(s.store.pageOf(n)).toEqual(file));
    return [file.summary, (await s.api.linkedFrom(to)).map((l) => l.words)];
  };
  const both = (name: string) => [`As good as ${name}. More.`, [`As good as ${name}.`]];
  const found = async (q: string) => (await s.api.searchWriting(q, 9)).map((h) => h.note);

  it("a note, its Undo and its Redo: the card, 'Linked from', Search; the writing isn't touched, nor another page", async () => {
    const [dune, other, piranesi] = [await make("Dune"), await make("Other"), await make("Piranesi")];
    await s.store.reload();
    const to = await address(piranesi.id);
    for (const [n, a] of [[dune, to], [other, await address(other.id)]] as const) expect((await s.api.pageSave(n.id, 0, page(a))).ok).toBe(true);
    await s.store.reload();
    expect(await words(dune, to)).toEqual(both("Piranesi"));
    const was = [await s.api.pageRead(dune.id), s.store.pageOf(other)];
    await s.store.rename(s.store.noteById(piranesi.id)!, "Strange");
    expect(await words(dune, to)).toEqual(both("Strange"));
    expect([await found("strange"), await found("piranesi")]).toEqual([[dune.id], []]);
    expect([await s.api.pageRead(dune.id), s.store.pageOf(other)]).toEqual(was);
    expect(s.store.pageOf(other)).toBe(was[1]);
    expect([...s.store.saidAgain]).toEqual([await address(dune.id)]);
    await s.store.undo();
    expect(await words(dune, to)).toEqual(both("Piranesi"));
    await s.store.redo();
    expect(await words(dune, to)).toEqual(both("Strange"));
  });

  it("a board called Inbox is said by its name, as its link shows it", async () => {
    const [dune, b] = [await make("Dune"), await s.api.createPlace("work", "board", null, "Inbox")];
    const a = await s.api.addressFor({ place: b.id });
    if (!a.ok) throw new Error(a.why);
    await s.api.pageSave(dune.id, 0, page(a.thing.address));
    await s.store.reload();
    expect(await words(dune, a.thing.address)).toEqual(both("Inbox"));
  });

  it("a board, and a rename while the page is being written in: the later writing stays", async () => {
    const dune = await make("Dune");
    const site = await s.api.createPlace("work", "board", null, "Site");
    const a = await s.api.addressFor({ place: site.id });
    if (!a.ok) throw new Error(a.why);
    const to = a.thing.address;
    await s.api.pageSave(dune.id, 0, page(to));
    await s.store.reload();
    await s.api.renamePlace(site.id, "Website", null);
    expect(await words(dune, to)).toEqual(both("Website"));
    // (Told of its words before the last ones: those stay.)
    const now = s.store.pageOf(dune)!;
    (s.store as unknown as { pagesSaid(l: object[]): void }).pagesSaid([{ address: now.address, rev: now.rev - 1, summary: "Before", holds: 1 }]);
    expect(s.store.pageOf(dune)).toBe(now);
  });
});

it("a board whose first page has nothing in it is given no address, as in Rust (pages.rs `save_place`)", async () => {
  const p = await s.api.createPlace("work", "board", null, "Bare");
  const nothing = JSON.stringify({ format: 1, type: "doc", content: [{ type: "paragraph" }] });
  const a = await s.api.pageSavePlace(p.id, 0, nothing);
  expect(a.ok && [a.info.rev, a.info.note, a.info.address, a.made]).toEqual([0, 0, "", undefined]);
  expect((await s.api.loadAll()).things!.some((t) => t.place_id === p.id)).toBe(false);
  // (One it has already stays its own; no note is made for it either.)
  const it = await s.api.addressFor({ place: p.id });
  const b = await s.api.pageSavePlace(p.id, 0, nothing);
  expect(b.ok && it.ok && [b.info.note, b.info.address === it.thing.address, it.thing.note_id]).toEqual([0, true, null]);
});

it("a detail made in the same step as a note moved goes with its Undo, wherever the note is since", async () => {
  const [k, n, b] = [await kind("Film"), await make("Dune"), await s.api.createPlace("work", "board", null, "Site")];
  const f = field(k, "Hours", "number");
  const made = await write({ do: "home", notes: [n.id], home: { at: "board", board: b.id } }, f);
  await s.api.setNoteBoard(n.id, null);
  await s.api.vaultUndo(made.undo!);
  expect((await s.api.loadAll()).fields!.find((x) => x.id === f.id)!.gone_at).not.toBeNull();
});

describe("what the stories found the preview to do otherwise than Rust", () => {
  it("a board called Inbox given a kind, or its first detail: its new name is told", async () => {
    const [k, b] = [await kind("Film"), await s.api.createPlace("work", "board", null, "Inbox")];
    const made = await write({ do: "give", of: { place: b.id }, kind: k });
    expect(made.places?.find((p) => p.id === b.id)?.name).toBe("Inbox (2)");
  });

  it("an idea unticked with its time past never waits to ring (db.rs `wait_a_minute`)", async () => {
    const n = await make("Dune");
    const line = async (kind: "task" | "idea") => s.api.createItem({ noteId: n.id, kind, text: "Read", dueAt: Date.now() - 3600_000, parentId: null, alarm: "reminder" });
    for (const [kind, waits] of [["task", true], ["idea", false]] as const) {
      const done = await s.api.updateItem({ ...(await line(kind)), done_at: Date.now() });
      expect((await s.api.updateItem({ ...done, done_at: null })).snooze_until != null, kind).toBe(waits);
    }
  });

  it("a ticked repeat saved again with its rule in another order stays as it was (db.rs `still_ticked`)", async () => {
    const n = await make("Dune");
    const i = await s.api.createItem({ noteId: n.id, kind: "task", text: "Water", dueAt: Date.now() - 3600_000, parentId: null, alarm: "off" });
    const open = await s.api.updateItem({ ...i, repeat: { freq: "month", interval: 1, days: [], monthday: 31, ends: { kind: "after", count: 5 } } });
    const done = await s.api.updateItem({ ...open, done_at: Date.now() });
    // (Its time taken off while it waits: none comes back with its words.)
    const none = await s.api.updateItem({ ...done, due_at: null });
    const again = await s.api.updateItem({ ...none, text: "Water them", repeat: { ...none.repeat!, ends: { count: 5, kind: "after" } } });
    expect([again.due_at, again.repeat]).toEqual([null, none.repeat]);
  });

  it("a calculation over a link whose kind was taken out says which", async () => {
    const [client, project] = [await kind("Client"), await kind("Project")];
    const [a, b] = [id(), id()];
    await write(field(project, "Client", "link", { to: client, back: b, many: false }, a), field(client, "Projects", "back", { of: a }, b));
    await write({ do: "kind_set", id: project, gone: true });
    expect(await s.api.calcTry(client, null, { text: "count(Projects)" }, null)).toMatchObject({ ok: false, why: "gone", names: ["Projects"] });
  });

  it("a kind taken out, or put back: what holds words of its details counts as changed (kinds/door.rs `respeak`)", async () => {
    const [k, n] = [await kind("Film"), await make("Dune")];
    const f = field(k, "Said", "text");
    await write(f, { do: "give", of: { note: n.id }, kind: k }, { do: "cell", of: { note: n.id }, field: f.id, cell: "Slow" });
    const krev = async () => (await s.api.loadAll()).pages!.find((p) => p.note === n.id)!.krev;
    const was = await krev();
    await write({ do: "kind_set", id: k, gone: true });
    expect(await krev()).toBe(was + 1);
    await write({ do: "kind_set", id: k, gone: false });
    expect(await krev()).toBe(was + 2);
  });
});

describe("J5, keys with Caps Lock on", () => {
  const caps = (key: string, more: Partial<KeyboardEvent> = {}) => ({ key, code: `Key${key.toUpperCase()}`, keyCode: key.toUpperCase().charCodeAt(0), ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...more }) as KeyboardEvent;

  it("in the writing, Ctrl+Shift+Z with nothing to redo does nothing, and is the writing's all the same", async () => {
    const { EditorState } = await import("prosemirror-state");
    const { history } = await import("prosemirror-history");
    const { keys } = await import("./writing/keys");
    const { fromJSON } = await import("./writing/json");
    const doc = fromJSON({ format: 1, type: "doc", content: [{ type: "paragraph", attrs: { id: "a" }, content: [{ type: "text", text: "one two" }] }] });
    let state = EditorState.create({ doc, plugins: [history(), ...keys({})] });
    const view = { get state() { return state; }, endOfTextblock: () => false, dispatch: (tr: never) => (state = state.apply(tr)) };
    const press = (e: KeyboardEvent) => [state.plugins.some((p) => p.props.handleKeyDown?.call(p, view as never, e)), state.doc.textContent];
    view.dispatch(state.tr.insertText(" three", 8) as never);
    // (With Caps Lock and Shift the browser says the small letter; without, the big one.)
    for (const key of ["z", "Z"]) {
      expect(press(caps(key, { shiftKey: true })), key).toEqual([true, "one two three"]);
      expect(press(caps(key)), key).toEqual([true, "one two"]);
      expect(press(caps(key)), "nothing left to undo").toEqual([true, "one two"]);
      expect(press(caps(key, { shiftKey: true })), key).toEqual([true, "one two three"]);
      expect(press(caps(key === "z" ? "y" : "Y")), "nothing left to redo").toEqual([true, "one two three"]);
    }
  });

  it("Ctrl+C copies a list's line whatever the letter's size", async () => {
    const { chord } = await import("./keyboard");
    expect([chord(caps("c")), chord(caps("C")), chord(caps("с", { code: "KeyC" }))]).toEqual(["Ctrl+c", "Ctrl+c", "Ctrl+c"]);
    expect([chord(caps("ArrowLeft", { shiftKey: true })), chord(caps("End")), chord(caps("C", { ctrlKey: false }))]).toEqual(["Ctrl+Shift+ArrowLeft", "Ctrl+End", "C"]);
    const table = (await import("../components/lists/Table.svelte?raw")).default as string;
    expect(table).toContain("const k = chord(e);");
  });
});
