// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Which lines a list shows, and in what order, held to the same cases as the CSV an export makes of it
// (list.cases.json; src-tauri/src/export/tests.rs): what is exported is what the list shows.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import world from "./list.cases.json";
import type { testStore } from "./testStore";
import type { Cell, ListOf, Note, VaultPatch } from "./types";
import type { ListSettings } from "./writing/types";

type Test = Awaited<ReturnType<typeof testStore>>;
type ListData = InstanceType<typeof import("./lists.svelte").ListData>;
const KIND = "b".repeat(32);
const ids = new Map(world.fields.map((f, i) => [f.key, (i + 1).toString(16).padStart(32, "0")]));
let s: Test;
let data: (of: ListOf) => Promise<ListData>;
const stops: (() => void)[] = [];
const named = new Map<string, string>();
const ms = (at: string) => new Date(at).getTime();

beforeAll(async () => {
  vi.useFakeTimers({ now: ms(world.now), toFake: ["Date"] });
  vi.resetModules();
  s = await (await import("./testStore")).testStore();
  const { ListData } = await import("./lists.svelte");
  data = async (of) => {
    const d = new ListData(() => of);
    stops.push(d.start());
    await vi.waitFor(() => expect(d.ready).toBe(true));
    return d;
  };
  const boards = new Map<string, number>();
  for (const name of world.boards) {
    const b = (await s.store.createPlace("work", "board", null, name))!;
    boards.set(name, b.id);
    named.set(`@${name}`, (await s.store.addressOf({ place: b.id }))!);
  }
  const write = async (...p: VaultPatch[]) => expect(await s.store.vaultDo("Details changed", () => s.api.vaultWrite(p))).not.toBeNull();
  await write(
    { do: "kind_make", id: KIND, name: "Tome", symbol: "book", sort: 99, home: null },
    ...world.fields.map((f, i): VaultPatch => ({ do: "field_make", id: ids.get(f.key)!, kind: KIND, name: f.name, type: f.type as "text", options: f.options, sort: i, quiet: false })),
  );
  const notes = new Map<string, Note>();
  for (const n of world.notes) {
    const [space, inbox] = n.at.split("-") as ["work" | "personal", string?];
    const made = await s.store.newNoteAt(n.title, boards.has(n.at) ? { at: "board", board: boards.get(n.at)! } : { at: inbox ? "inbox" : "main", space });
    notes.set(n.title, made);
    named.set(`@${n.title}`, (await s.store.addressOf({ note: made.id }))!);
    await write({ do: "give", of: { note: made.id }, kind: KIND });
  }
  for (const n of world.notes) {
    const id = notes.get(n.title)!.id;
    for (const [key, cell] of Object.entries(n.cells)) await write({ do: "cell", of: { note: id }, field: ids.get(key)!, cell: (Array.isArray(cell) ? cell.map((x) => named.get(x)!) : cell) as Exclude<Cell, { err: unknown }> });
    for (const task of n.tasks as { due?: string; done?: boolean }[]) {
      const i = await s.api.createItem({ noteId: id, kind: "task", text: "It", alarm: "reminder", dueAt: task.due ? ms(task.due) : null });
      if (task.done) await s.api.updateItem({ ...i, done_at: ms(world.now) - 1000 });
    }
    const away = "archived" in n ? { archived: true, archived_at: ms(world.now) + (n.archived as number) } : {};
    await s.api.updateNote({ ...(await s.api.loadAll()).notes.find((x) => x.id === id)!, sort: n.sort, ...away });
  }
  for (const f of world.fields) if ("gone" in f) await write({ do: "field_set", id: ids.get(f.key)!, gone: true });
  for (const b of world.gone) expect((await s.api.putAwayPlace(boards.get(b)!, "trash", true)).ok).toBe(true);
  await s.store.reload();
  s.store.now = new Date(world.now);
});
afterAll(() => {
  stops.forEach((f) => f());
  vi.useRealTimers();
});

// ("status_": how it stands, the list's own column; "status" is the detail here.)
const col = (key: string) => ids.get(key) ?? (key === "status_" ? "status" : key);
const to = (x: string | number | undefined) => (typeof x !== "string" ? x : x.startsWith("#") ? world.fields.find((f) => f.key === "status")!.options.choices!.find((c) => c.name === x.slice(1))!.id : (named.get(x) ?? x));

describe("a list shows", () => {
  it.each(world.cases.map((c) => [c.why, c] as const))("%s", async (_, c) => {
    const l = c.list as { sort?: { by: string; down?: boolean }[]; where?: { col: string; is: string; to?: string | number }[]; archived?: boolean };
    const d = await data("board" in c && c.board ? { board: named.get(`@${c.board}`)! } : { kind: KIND });
    const set: Pick<ListSettings, "sort" | "where" | "archived"> = {
      sort: (l.sort ?? []).map((x) => ({ ...x, by: col(x.by) })),
      where: (l.where ?? []).map((x) => ({ col: col(x.col), is: x.is as "is", ...(x.to === undefined ? {} : { to: to(x.to)! }) })),
      archived: !!l.archived,
    };
    expect(d.shown(set).map((x) => x.note.title)).toEqual(c.shows);
  });
  it("names in the order the CSV has them too", async () => {
    const { compareKeys } = await import("./cells");
    for (const lang of ["en", "fr"] as const) {
      (await import("./i18n.svelte")).i18n.choice = lang;
      for (let i = 1; i < world.order.length; i++) {
        const same = world.order[i].startsWith("=");
        const [a, b] = [world.order[i - 1].replace(/^=/, ""), world.order[i].replace(/^=/, "")];
        expect(Math.sign(compareKeys(a, b)), `${lang} ${a} | ${b}`).toBe(same ? 0 : -1);
      }
    }
  });
});
