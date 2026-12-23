// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Changes made while another one's answer is on its way, or while its cards are still leaving the
// board: both are there, shown and saved, and each Undo takes back its own (turns.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Everything, Item, Note } from "./types";

type Test = Awaited<ReturnType<typeof testStore>>;
let s: Test;
let th: typeof import("./things.svelte");
let kinds: typeof import("./kinds.svelte");
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  th = await import("./things.svelte");
  kinds = await import("./kinds.svelte");
  await s.store.setView("work");
});

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const place = (name: string) => s.store.places.find((p) => p.name === name)!;
const note = (title: string, on?: string): Note => s.store.notes.find((n) => n.title === title && (on === undefined || n.board_id === place(on).id))!;
type Run = (...a: never[]) => Promise<unknown>;
const commands = () => s.api as unknown as Record<string, Run>;
/** A command whose answer takes `ms` more to come, the file changed at once. */
function slow(name: keyof Test["api"], ms: number) {
  const run = commands()[name].bind(s.api);
  commands()[name] = async (...a) => {
    const r = await run(...a);
    await wait(ms);
    return r;
  };
}

/** What differs between what the store holds and what is saved. */
async function differs(): Promise<string[]> {
  const e: Everything = await s.api.loadAll();
  const { store } = s;
  const flat = (r: object) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k, v]) => v != null && v !== false && k !== "last_name" && k !== "last_space").sort(([x], [y]) => (x < y ? -1 : 1))));
  const differ = <T extends object>(what: string, mine: readonly T[], saved: readonly T[], key: (x: T) => string | number) => {
    const [a, b] = [mine, saved].map((l) => new Map(l.map((x) => [key(x), flat(x)] as const)));
    const twice = mine.length === a.size ? [] : [`${what} there twice`];
    return [...twice, ...[...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).map((k) => `${what} ${k}: shown ${a.get(k)}, saved ${b.get(k)}`)];
  };
  const set = (r: Record<string, unknown>) => Object.entries(r).filter(([k]) => k !== "trash_clock").map(([k, v]) => ({ k, v: JSON.stringify(v) }));
  return [
    ...differ("note", store.notes, e.notes, (n) => n.id),
    ...differ("line", store.items, e.items, (n) => n.id),
    ...differ("picture", store.pictures, e.pictures, (n) => n.id),
    ...differ("place", store.places, e.places!, (p) => p.id),
    ...differ("thing", store.things, e.things!, (t) => t.address),
    ...differ("page", store.pages, e.pages!, (p) => p.address),
    ...differ("kind", store.kinds, e.kinds!, (k) => k.id),
    ...differ("field", store.fields, e.fields!, (f) => f.id),
    ...differ("mark", store.marks, e.marks!, (m) => m.address),
    ...differ("link", store.lineLinks, e.line_links!, (l) => l.item_id),
    ...differ("setting", set(JSON.parse(JSON.stringify(store.settings)) as Record<string, unknown>), set(e.settings), (x) => x.k),
  ];
}
const likeSaved = async () => expect(await differs()).toEqual([]);

describe("a change made before another's answer comes", () => {
  it("a note renamed while the move's answer is on its way keeps both", async () => {
    const { store } = s;
    store.goPlace(place("Website").id);
    const n = note("Words", "Website");
    slow("setHome", 15);
    const go = store.moveNoteTo(n, { space: "work", board: null, inbox: true });
    await wait(5);
    const renamed = store.rename(store.noteById(n.id)!, "Sentences");
    // (Shown at once, never once the move is answered.)
    expect(store.noteById(n.id)!.title).toBe("Sentences");
    await Promise.all([renamed, go]);
    expect([store.noteById(n.id)!.title, store.whereOf(store.noteById(n.id)!).at]).toEqual(["Sentences", "inbox"]);
    await likeSaved();
    // The last one first, then the other.
    await store.undo();
    expect([store.noteById(n.id)!.title, store.whereOf(store.noteById(n.id)!).at]).toEqual(["Words", "inbox"]);
    await store.undo();
    expect(store.whereOf(store.noteById(n.id)!).at).toBe("board");
    await likeSaved();
  });

  it("a note folded while its board goes to the Archive is folded there, still in it", async () => {
    const { store } = s;
    const b = place("Website");
    const n = note("Words", "Website");
    slow("putAwayPlace", 15);
    const go = th.endBoard(b, "archive");
    await wait(5);
    await Promise.all([store.setFolded(store.noteById(n.id)!, true), go]);
    expect([store.noteById(n.id)!.archived, store.noteById(n.id)!.folded]).toEqual([true, true]);
    await likeSaved();
  });

  it("the same while its Undo, then its Redo, are on their way", async () => {
    const { store } = s;
    const b = place("Website");
    const n = note("Words", "Website");
    await th.endBoard(b, "archive");
    slow("vaultUndo", 15);
    const back = store.undo();
    await wait(5);
    await Promise.all([store.setColour(store.noteById(n.id)!, "soft", "Mint"), back]);
    expect([store.noteById(n.id)!.archived, store.noteById(n.id)!.color]).toEqual([false, "Mint"]);
    await likeSaved();
  });

  it("a note moved again while its move to the Inbox is on its way goes where it was sent last", async () => {
    const { store } = s;
    const n = note("Words", "Website");
    slow("setHome", 15);
    const go = store.moveNoteTo(n, { space: "work", board: null, inbox: true });
    await wait(5);
    await Promise.all([store.setNoteBoard(store.noteById(n.id)!, place("Photos").id), go]);
    expect(store.whereOf(store.noteById(n.id)!)).toEqual({ at: "board", id: place("Photos").id });
    await likeSaved();
  });

  it("a line's time set while its new words are on their way: an older answer takes nothing back", async () => {
    const { store } = s;
    const it_ = (await store.addLine(note("Words").id, "first", "task"))!;
    const run = commands().updateItem.bind(s.api);
    let first = true;
    commands().updateItem = async (...a) => {
      const r = await run(...a);
      await wait(first ? ((first = false), 15) : 1);
      return r;
    };
    const at = new Date(2030, 1, 1, 9).getTime();
    const one = store.editItem(it_, "second");
    const two = store.setDue(store.items.find((i) => i.id === it_.id)!, at);
    await wait(4);
    const now = store.items.find((i) => i.id === it_.id)!;
    expect([now.text, now.due_at]).toEqual(["second", at]);
    await Promise.all([one, two]);
    await likeSaved();
    await store.undo();
    expect(store.items.find((i) => i.id === it_.id)!).toMatchObject({ text: "second", due_at: null });
  });

  it("the notes read again never take back what was done since they were asked for", async () => {
    const { store } = s;
    const n = note("Words", "Website");
    slow("loadAll", 15);
    const read = store.reload();
    await wait(3);
    const [made, added] = await Promise.all([store.createPlace("work", "board", null, "Fresh"), store.addLine(n.id, "new line", "task"), store.rename(n, "Sentences"), store.setSetting("text_size", 3)]);
    await read;
    expect(store.places.some((p) => p.id === made!.id)).toBe(true);
    expect(store.items.some((i) => i.id === added!.id)).toBe(true);
    expect(store.noteById(n.id)!.title).toBe("Sentences");
    expect(store.settings.text_size).toBe(3);
    await likeSaved();
  });
});

describe("a change made of several", () => {
  it("“Books” put away, one of its notes moved at any moment of it: Undo gives each its place back", async () => {
    const { store } = s;
    await store.setView("all");
    const k = store.kinds.find((z) => z.gone_at == null && z.place_id != null && store.notesOn(z.place_id).length > 1)!;
    const b = store.places.find((p) => p.id === k.place_id)!;
    // (Moved as its first half is answered, each time a few turns later.)
    const run = s.api.setHome.bind(s.api);
    for (let turns = 0; turns < 24; turns++) {
      const n = store.notesOn(b.id)[0];
      const h = store.history as unknown as { past: unknown[] };
      const steps = h.past.length;
      let moved: Promise<unknown> | null = null;
      s.api.setHome = async (...a) => {
        const r = await run(...a);
        s.api.setHome = run;
        void (async () => {
          for (let i = 0; i < turns; i++) await 0;
          moved = store.moveNoteTo(store.noteById(n.id)!, { space: b.space, board: null });
        })();
        return r;
      };
      await th.endBoard(b, "archive");
      await moved;
      expect(h.past.length, `${turns}`).toBe(steps + 2);
      await likeSaved();
      await store.undo();
      await store.undo();
      expect([turns, store.whereOf(store.noteById(n.id)!)]).toEqual([turns, { at: "board", id: b.id }]);
      await likeSaved();
    }
  });
});

describe("a change made while cards are leaving the board", () => {
  it("a board made while a card that is a board fades stays", async () => {
    const { store } = s;
    const b = (await th.makeBoard(note("This week")))!;
    store.goPlace(null);
    let made: Promise<unknown> | null = null;
    let named: Promise<unknown> | null = null;
    store.noteLeaves = async () => {
      await 0;
      made = store.createPlace("work", "board", null, "Fresh");
      named = store.renamePlace(place("Website"), "Site");
      await wait(10);
    };
    await th.endBoard(b, "archive");
    await Promise.all([made, named]);
    store.noteLeaves = null;
    expect(place("Fresh")).toBeDefined();
    expect(place("Site")).toBeDefined();
    await likeSaved();
  });

  it("a page saved while its note's card leaves keeps its new words", async () => {
    const { store } = s;
    const n = store.notes.find((x) => !x.archived && x.space === "work" && store.pageOf(x) && store.whereOf(x).at === "board")!;
    store.goPlace((store.whereOf(n) as { id: number }).id);
    const doc = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Written just now" }] }] });
    let saved: Promise<unknown> | null = null;
    store.noteLeaves = async () => {
      await 0;
      saved = store.savePage(n.id, store.pageOf(n)!.rev, doc);
      await wait(10);
    };
    await store.moveNoteTo(n, { space: "work", board: null, inbox: true });
    await saved;
    store.noteLeaves = null;
    expect(store.pageOf(n)!.summary).toBe("Written just now");
    await likeSaved();
  });
});

describe("changes started inside one another, at any moment", () => {
  /** Rust, as it is: one command after another, in the order they came, each answer a while later. */
  function rust(rnd: (n: number) => number) {
    let line: Promise<unknown> = Promise.resolve();
    for (const [name, f] of Object.entries(commands())) {
      if (typeof f !== "function" || ["fileSrc", "onEvent", "onFocusChanged"].includes(name)) continue;
      const run = f.bind(s.api);
      commands()[name] = (...a) => {
        const did = line.then(() => run(...a));
        line = did.catch(() => {});
        return did.then(
          async (r) => (await wait(rnd(6)), r),
          async (e) => (await wait(rnd(6)), Promise.reject(e)),
        );
      };
    }
  }
  // (STORIES=200 FROM=1000 npx vitest run …: more of them.)
  const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
  const seeds = Array.from({ length: Number(env.STORIES ?? 12) }, (_, i) => i + Number(env.FROM ?? 1));
  it.each(seeds)("what shows is what is saved, the last word said on each thing stays, each Undo takes back its own (%i)", async (seed) => {
    const { store } = s;
    let x = (seed * 2654435761) >>> 0;
    const rnd = (n: number) => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0), Math.floor((x / 2 ** 32) * n));
    const pick = <T>(l: readonly T[]): T => l[rnd(l.length)];
    vi.spyOn(th.ends, "question").mockImplementation(() => Promise.resolve([true, false][rnd(2)]));
    await store.setView(seed % 2 ? "work" : "all");
    const real = { ...commands() };
    rust(rnd);
    store.noteLeaves = () => wait(rnd(9));
    const log: string[] = [];
    const h = store.history as unknown as { past: object[]; future: object[]; held: object[] };
    let takenBack = 0;
    /** Every change done: no step still waits for its place in the list. */
    const listed = (when: string) => void (h.held.length && fail(when, [`${h.held.length} steps never reached the list of Undo`]));
    /** Everything a person sees, but the order boards and folders were read in. */
    const seen = async () => {
      const o: Record<string, string> = {};
      // (A kind's board: which one it goes by, while there is one to see.)
      for (const k of kinds.liveKinds()) {
        o[`kind ${k.id}`] = [k.name, k.symbol, kinds.boardOfKind(k)?.id].join(" | ");
        for (const r of await real.listRows({ kind: k.id } as never) as { note: number; cells: object }[]) if (!store.isDropped(r.note)) o[`details ${r.note}`] = JSON.stringify(Object.entries(r.cells).sort());
      }
      for (const f of store.fields) if (f.gone_at == null) o[`field ${f.id}`] = [f.kind, f.name, f.type].join(" | ");
      for (const n of store.notes) if (!store.isDropped(n.id)) o[`note ${n.id}`] = [n.title, n.color, n.ground, n.folded, n.wide, n.archived, n.space, JSON.stringify(store.whereOf(n)), store.awayOf(n.id), store.pageOf(n)?.kind].join(" | ");
      for (const i of store.items) o[`line ${i.id}`] = [i.text, i.note_id, i.parent_id ?? "", i.done_at != null, i.due_at, store.linkOfLine(i.id)?.dst].join(" | ");
      for (const p of store.places) if (store.shown.has(p.id)) o[`place ${p.id}`] = [p.name, p.space, p.parent_id ?? ""].join(" | ");
      return o;
    };
    const fail = (why: string, what: string[]) => {
      throw new Error(`${why}\n${what.join("\n")}\n(${log.join(" · ")})`);
    };
    for (let round = 0; round < 9; round++) {
      const before = await seen();
      const steps = h.past.length;
      const top = h.past.at(-1);
      /** What each change asks for, the last one asked for of each thing: it is there at the end. */
      const want = new Map<string, [() => unknown, unknown]>();
      const plain = store.notes.filter((n) => !n.archived && !store.inboxIds.has(n.id));
      // (Few of each, so that they meet.)
      const notes = [pick(plain), pick(plain)];
      const boards = [0, 1].map(() => pick(store.places.filter((p) => store.boardSpaces.has(p.id) && p.name !== "Work" && p.name !== "Personal")));
      const lines = store.items.filter((i) => notes.some((n) => n.id === i.note_id));
      const going: Promise<unknown>[] = [];
      log.push(`[${round}]`);
      for (let i = 0, many = 2 + rnd(5); i < many; i++) {
        const n = () => store.noteById(notes[rnd(2)].id)!;
        const b = boards[rnd(2)];
        const line = (): Item | undefined => store.items.find((z) => z.id === (lines.length ? pick(lines).id : -1));
        // (A card put away has none of these to ask of it.)
        const up = () => notes.every((m) => !store.noteById(m.id)!.archived);
        const asked = (of: string, is: () => unknown, will: unknown) => want.set(of, [is, will]);
        const go: [string, () => unknown][] = [
          ["rename", () => { const m = n(), t = `Name ${round}.${i}`; asked(`title ${m.id}`, () => store.noteById(m.id)?.title, t); return store.rename(m, t); }],
          ["colour", () => { const m = n(), c = `#${(0x100000 + rnd(0xeffff)).toString(16)}`; asked(`colour ${m.id}`, () => store.noteById(m.id)?.color, c); return store.setColour(m, "custom" as never, c); }],
          ["card colour", () => { const m = n(), g = pick(["", "vivid:Coral", "soft:Sky", "custom:2"]); asked(`ground ${m.id}`, () => store.noteById(m.id)?.ground ?? "", g); return store.setGround(m, g); }],
          ["fold", () => { const m = n(), f = !m.folded; asked(`folded ${m.id}`, () => !!store.noteById(m.id)?.folded, f); return store.setFolded(m, f); }],
          ["wide", () => store.setWide(n(), !!rnd(2))],
          ["inbox", () => { const m = n(); return store.moveNoteTo(m, { space: m.space, board: null, inbox: true }); }],
          ["to board", () => store.moveNoteTo(n(), { space: b.space, board: b.id })],
          ["set board", () => store.setNoteBoard(n(), b.id)],
          ["to main", () => store.moveNoteTo(n(), { space: n().space, board: null })],
          ["to space", () => store.setNoteSpace(n(), pick(["work", "personal"] as const))],
          ["make board", () => th.makeBoard(n())],
          ["make note", () => th.unmakeBoard(b)],
          ["archive board", () => th.endBoard(b, "archive")],
          ["delete board", () => th.endBoard(b, "trash")],
          ["board back", () => store.awayBoards.length && th.boardBack(pick(store.awayBoards).place)],
          ["board to space", () => th.boardToSpace(b, pick(["work", "personal"] as const))],
          ["archive", () => store.archive(n())],
          ["delete", () => store.deleteNote(n())],
          ["put back", () => store.trashed.length && store.putBackNote(pick(store.trashed))],
          ["restore", () => store.archived.length && store.unarchive(pick(store.archived))],
          ["new board", async () => { const p = await store.createPlace(pick(["work", "personal"] as const), "board", null, `Board ${round}.${i}`); if (p) asked(`board ${p.id}`, () => store.places.some((z) => z.id === p.id), true); }],
          // (Its own note takes the name too: the last one said is the board's.)
          ["rename board", () => { const own = store.noteOfBoard(b.id); if (own) want.delete(`title ${own.id}`); return store.renamePlace(b, `Place ${round}.${i}`); }],
          ["what it is", () => { const m = n(), k = pick(store.kinds.filter((z) => z.gone_at == null)); return kinds.giveKind({ note: m.id }, k?.id ?? null); }],
          // Kinds: a new one, its first, with its board; changed, taken out, typed again; a board that went,
          // wanted again; details. (The same few names, so that a board called so is there, or a kind taken
          // out comes back.)
          ["first", () => kinds.makeKind(pick(["Film", "Song", "Book", "Trip"]), { of: { note: n().id } })],
          ["kind of its own", () => kinds.makeKind(pick(["Film", "Song", "Book", "Trip"]))],
          ["board is", () => kinds.giveKind({ place: b.id }, pick([...kinds.liveKinds().map((z) => z.id), null]))],
          ["kind out", () => { const k = pick(kinds.liveKinds()); return k && kinds.takeOutKind(k.id); }],
          ["kind changed", () => { const k = pick(kinds.liveKinds()); if (!k) return; asked(`kind ${k.id}`, () => store.kindById(k.id)?.symbol, `s${round}x${i}`.replace(/\d/g, (d) => "abcdefghij"[+d])); return kinds.changeKind(k.id, { symbol: `s${round}x${i}`.replace(/\d/g, (d) => "abcdefghij"[+d]) }); }],
          ["its board", () => { const k = pick(kinds.liveKinds()); return k && kinds.wantBoard(k.id); }],
          ["its board goes", () => { const k = pick(kinds.liveKinds().filter((z) => kinds.boardOfKind(z))); return k && th.endBoard({ id: k.place_id! }, pick(["archive", "trash"] as const)); }],
          ["one more", () => { const k = pick(kinds.liveKinds()); return k && store.newThingAt(`Thing ${round}.${i}`, pick([{ at: "board", board: b.id }, { at: "inbox", space: b.space }] as const), k.id); }],
          ["detail", () => { const k = pick(kinds.liveKinds()); const m = k && pick(kinds.thingsOf(k.id)); const f = k && pick(kinds.fieldsOf(k.id).filter((z) => z.type === "text" || z.type === "number")); return m && f && kinds.setCell({ note: m.id }, f.id, f.type === "number" ? rnd(90) : `Value ${round}.${i}`); }],
          ["new detail", () => { const k = pick(kinds.liveKinds()); return k && kinds.addField(k.id, { name: `Detail ${round}.${i}`, type: pick(["text", "number", "tick"] as const) }); }],
          ["detail out", () => { const k = pick(kinds.liveKinds()); const f = k && pick(kinds.fieldsOf(k.id)); return f && kinds.takeOutField(f.id); }],
          ["words", () => { const l = line(); if (!l) return; const t = `Line ${round}.${i}`; asked(`text ${l.id}`, () => store.items.find((z) => z.id === l.id)?.text, t); return store.editItem(l, t); }],
          ["tick", () => { const l = line(); return l && store.toggleDone(l); }],
          ["time", () => { const l = line(); return l && store.setDue(l, new Date(2031, rnd(12), 1 + rnd(28), 9).getTime()); }],
          ["new line", async () => { const l = await store.addLine(n().id, `New ${round}.${i}`, "task"); if (l) asked(`line ${l.id}`, () => store.items.some((z) => z.id === l.id), true); }],
          // (A step last, or just before one of them: "Add a step below".)
          ["step", async () => { const l = line(); const up = l && store.items.find((z) => z.id === (l.parent_id ?? l.id)); if (up?.kind !== "task") return; const its = store.items.filter((z) => z.parent_id === up.id); const st = await store.addStep(up, `Step ${round}.${i}`, its.length && rnd(3) ? pick(its).id : null); if (st) asked(`line ${st.id}`, () => store.items.some((z) => z.id === st.id), true); }],
          ["link", async () => { const l = line(); const to = await store.addressOf({ note: n().id }); if (l && to) await store.setLineLink(l.id, to, "Link added"); }],
          ["pin", () => store.pin({ note: n().id }, rnd(2) ? rnd(5) : null)],
          ["setting", () => { asked("setting", () => store.settings.text_size, round * 10 + i); return store.setSetting("text_size", round * 10 + i); }],
          ["read", () => store.reload()],
          ["page", () => { const m = n(); return store.savePage(m.id, store.pageOf(m)?.rev ?? 0, JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Words ${round}.${i}` }] }] })); }],
        ];
        const [what, run] = pick(go);
        if (!up() && ["inbox", "to board", "set board", "to main", "to space", "make board", "archive", "delete", "what it is", "first"].includes(what)) continue;
        log.push(what);
        going.push(Promise.resolve(run()).catch((e) => log.push(`(${String(e).slice(0, 60)})`)));
        // (At any moment of the one before: in the same turn, a few turns later, a few ms later.)
        const gap = rnd(4);
        if (gap === 1) for (let j = rnd(12); j > 0; j--) await 0;
        else if (gap > 1) await wait(rnd(9));
      }
      await Promise.all(going);
      listed("all done");
      const off = await differs();
      if (off.length) fail("shown isn't saved", off);
      const lost = [...want].filter(([, [is, will]]) => is() !== will).map(([k, [is, will]]) => `${k}: asked ${String(will)}, is ${String(is())}`);
      if (lost.length) fail("lost", lost);
      // Taken back one by one, as they were before; then done again.
      const made = h.past.length - steps;
      if (made <= 0 || (steps && !h.past.includes(top!))) continue;
      const after = await seen();
      const same = (a: Record<string, string>, z: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(z)])].filter((k) => a[k] !== z[k]).map((k) => `${k}: was ${a[k]}, is ${z[k]}`);
      for (let j = 0; j < made; j++) {
        await store.undo();
        const o = await differs();
        if (o.length) fail(`undo ${j + 1} of ${made}: shown isn't saved`, o);
      }
      // (A board made a note again and back has a note of its own from then on.)
      const undone = same(before, await seen()).filter((d) => !/^note \d+: was undefined, .*"at":"home"/.test(d));
      if (undone.length) fail(`${made} undone`, undone);
      for (let j = 0; j < made; j++) await store.redo();
      listed("redone");
      takenBack += made;
      const redone = same(after, await seen());
      if (redone.length) fail(`${made} redone`, redone);
      const o = await differs();
      if (o.length) fail("redone: shown isn't saved", o);
    }
    store.noteLeaves = null;
    Object.assign(commands(), real);
    // (A story that took nothing back proves little.)
    expect(takenBack, log.join(" · ")).toBeGreaterThan(5);
  }, 60_000);
});
