// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The desk under anything that can happen to a page shown in several places: views of it opened,
// clicked, written in and closed in any order, saves answered late, refused, failing, the page saved
// past the desk, an Undo or a line sent to it while one types, a board's page given its note, a
// backup put back. Held all along and at the end: no word is ever lost (it is in its page, or kept
// aside to copy or put back), none is twice in a page, none is in another's, one view at a time is
// written in, and once all is quiet every view shows what is saved.
// Each word typed is one of a kind ("w17"), so each can be followed. More of them:
// DESK_RUNS=20000 npx vitest run src/lib/deskRandom.test.ts
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { desk, pageKey, type DeskSpot, type DeskView, type PageOf, type Unsaved } from "./desk.svelte";
import { History, KeptStep, type Place } from "./history";
import { Pane, World, dice, parse, withWord, withoutWord, wordsOf, type Dice } from "./testDesk";
import type { SaveAnswer } from "./types";
import { emptyPage } from "./writing/types";

// (The places' own writing over the desk, pageWriting.svelte.ts, without the store nor the editor.)
// (A step's place in the list of Undo is taken as its spell ends: `place`, `leave`.)
const steps = vi.hoisted(() => ({
  take: (_s: { note: number; before: string | null; after: string; aside?: { id: number; text: string } }, _place?: object) => {},
  place: (): object => ({}),
  leave: (_place: object) => {},
}));
vi.mock("./store.svelte", () => ({
  store: {
    writingStep: (s: Parameters<typeof steps.take>[0], place?: object) => steps.take(s, place),
    takePlace: () => steps.place(),
    givePlaceUp: (place: object) => steps.leave(place),
    writingPlaced: <T>(run: (step: (s: Parameters<typeof steps.take>[0]) => void, here: () => void) => Promise<T>) => {
      let place: object | null = null;
      const here = () => {
        if (place) steps.leave(place);
        place = steps.place();
      };
      return run((s) => (place ?? here(), steps.take(s, place!)), here).finally(() => place && steps.leave(place));
    },
  },
}));
vi.mock("./typedAhead.svelte", () => ({ ahead: { isFor: () => false, quiet: () => Promise.resolve() } }));
vi.mock("./writing", async (o) => ({ ...(await o<typeof import("./writing")>()), loadEditor: async () => ({}) }));
vi.mock("../components/page/writingSetup", () => ({ setUpWriting: () => {} }));
vi.mock("../components/page/pictures", () => ({ knowPictures: async () => {} }));

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const RUNS = Number(env.DESK_RUNS ?? 400);
const TAIL = Number(env.DESK_LOG ?? 60);
const FIRST = Number(env.DESK_SEED ?? 1);

/** A view of a page, as WritingHost is one: still, or with the editor over it. */
class View implements DeskView {
  shown: string | null = null;
  editor: { text: string; touched: boolean } | null = null;
  gone = false;
  opening = false;
  handle: ReturnType<typeof desk.show> | null = null;
  constructor(
    readonly of: PageOf,
    readonly where: DeskSpot,
    readonly w: World,
  ) {}
  open() {
    this.handle = desk.show(this.of, this);
    this.handle.page.then(
      (text) => (this.shown ??= text),
      () => (this.shown ??= ""),
    );
  }
  draw(doc: string) {
    this.shown = doc;
    if (this.editor) this.editor = { text: doc, touched: false };
  }
  take() {
    return this.editor?.touched ? this.editor.text : null;
  }
  rest() {
    if (!this.editor) return;
    this.shown = this.editor.text;
    this.editor = null;
  }
  async click() {
    if (this.editor || this.opening || this.shown == null) return;
    this.opening = true;
    const yes = await desk.write(this.of, this);
    // (The editor's file, fetched.)
    if (yes) await this.w.ask(() => {});
    this.opening = false;
    if (yes && !this.gone) this.editor = { text: this.shown ?? "", touched: false };
  }
  /** The keyboard in it: it is the one written in, or it stays still. */
  private mine(): boolean {
    if (!this.editor) return false;
    if (!desk.holds(this)) void desk.write(this.of, this);
    return desk.holds(this) && !!this.editor;
  }
  type(word: string, at: number): boolean {
    if (!this.mine()) return false;
    this.editor = { text: withWord(this.editor!.text, word, at), touched: true };
    desk.changed(this.of);
    return true;
  }
  cut(d: Dice): string | null {
    if (!this.editor || !this.mine()) return null;
    const all = wordsOf(this.editor.text);
    if (!all.length) return null;
    const word = d.pick(all);
    this.editor = { text: withoutWord(this.editor.text, word), touched: true };
    desk.changed(this.of);
    return word;
  }
  close(): Promise<void> {
    const p = this.handle!.leave();
    this.gone = true;
    return p;
  }
  get text() {
    return this.editor?.text ?? this.shown ?? "";
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  desk.discard();
  desk.door = null;
  desk.ownNote = () => null;
  vi.useRealTimers();
});

const turn = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

async function run(seed: number): Promise<void> {
  const d = dice(seed);
  const w = new World(d);
  desk.door = w.door;
  desk.ownNote = (place) => w.known.get(place) ?? null;
  const log: string[] = [];
  const say = (s: string) => void log.push(s);

  // Pages 1 to 3 are notes' (3 not written yet), boards 11 and 12 (11 has its note, 12 none).
  w.pages.set(1, { rev: 4, doc: withWord("", "w1", 0) });
  w.pages.set(2, { rev: 1, doc: withWord("", "w2", 0) });
  w.own.set(11, 4);
  w.known.set(11, 4);
  w.pages.set(4, { rev: 2, doc: withWord("", "w4", 0) });
  let nextWord = 10;
  type Kind = { note: number } | { place: number };
  const kinds: Kind[] = [{ note: 1 }, { note: 2 }, { note: 3 }, { place: 11 }, { place: 12 }];
  const name = (k: Kind) => ("note" in k ? `n${k.note}` : `p${k.place}`);
  const noteOf = (k: Kind) => ("note" in k ? k.note : w.own.get(k.place));
  const dbOf = (k: Kind) => {
    const n = noteOf(k);
    return n == null ? "" : (w.pages.get(n)?.doc ?? "");
  };
  /** How a view names it: a board by itself, or (once known) by its note. */
  const ofNow = (k: Kind): PageOf => {
    if ("note" in k) return { note: k.note };
    const n = w.known.get(k.place);
    return n != null && d.chance(0.5) ? { note: n } : { place: k.place };
  };
  /** The words each page must still have somewhere, and whose each word is. */
  const must = new Map(kinds.map((k) => [name(k), new Set(wordsOf(dbOf(k)))]));
  const owner = new Map<string, string>();
  for (const k of kinds) for (const x of wordsOf(dbOf(k))) owner.set(x, name(k));
  const cutOut = new Set<string>();
  /** Words another way wrote into a page. */
  const others = new Set<string>();
  /** Words of before a restore that its notes don't have: never to be written into them. */
  const banned = new Set<string>();
  const puts = new Map<string, number>();
  const past = new Map<string, string[]>(kinds.map((k) => [name(k), [dbOf(k)].filter(Boolean)]));
  let snapshots = [{ pages: new Map(w.pages), own: new Map(w.own) }];
  let views: { v: View; k: Kind }[] = [];
  const aside = (k: Kind) => desk.unsavedOf("note" in k ? { note: k.note } : w.known.get(k.place) != null ? { note: w.known.get(k.place)! } : { place: k.place }).map((u) => u.text);

  const check = (why: string, whole: boolean) => {
    const where = `seed ${seed}, ${why}\n${log.slice(-TAIL).join("\n")}`;
    for (const k of kinds) {
      const db = wordsOf(dbOf(k));
      expect(new Set(db).size, `a word twice in ${name(k)}: ${db.join(" ")}; ${where}`).toBe(db.length);
      const kept = aside(k).flatMap(wordsOf);
      for (const x of [...db, ...kept]) {
        expect(owner.get(x), `${x} in ${name(k)}; ${where}`).toBe(name(k));
      }
      for (const x of db) expect(banned.has(x), `${x}, of before a restore, written into ${name(k)}; ${where}`).toBe(false);
      if (whole) for (const x of must.get(name(k))!) expect(db.includes(x) || kept.includes(x), `${x} lost from ${name(k)} (saved: ${db.join(" ")}; aside: ${kept.join(" ")}); ${where}`).toBe(true);
    }
    expect(views.filter(({ v }) => desk.holds(v)).length, `one view written in; ${where}`).toBeLessThanOrEqual(1);
  };
  /** Every call answered, every pause over. */
  const quiet = async () => {
    for (let i = 0; i < 400; i++) {
      await turn();
      if (w.tasks.length) w.tasks.splice(d.int(w.tasks.length), 1)[0]();
      else {
        const before = w.tasks.length;
        await vi.advanceTimersByTimeAsync(1000);
        await turn();
        if (w.tasks.length === before) return;
      }
    }
    throw new Error(`never quiet, seed ${seed}`);
  };

  /** The page put back, as the store's Undo does it (`putWriting`). */
  const put = async (k: Kind) => {
    const key = name(k);
    const doc = d.pick(past.get(key)!);
    if (!doc) return;
    const n = (puts.get(key) ?? 0) + 1;
    puts.set(key, n);
    const gone = wordsOf(doc);
    for (const x of [...must.get(key)!]) if (!gone.includes(x)) must.get(key)!.delete(x);
    say(`put ${key}: ${gone.join(" ")}`);
    const epoch = w.epoch;
    const of = ofNow(k);
    if (noteOf(k) == null) return;
    // (Not read yet: what another way wrote before it is can't be told from what was there.)
    const blind = desk.textOf(of) === undefined;
    let a: SaveAnswer | null = null;
    try {
      a = await desk.put(of, doc, dbOf(k));
      say(`put ${key} answered ${a.ok ? "ok" : a.why}`);
    } catch {
      say(`put ${key} failed`);
    }
    const last = puts.get(key) === n;
    if (blind) {
      for (const x of [...must.get(key)!]) if (others.has(x) && !gone.includes(x)) must.get(key)!.delete(x);
      // (Nor one whose answer is still to come.)
      puts.set(key, (puts.get(key) ?? 0) + 1);
    }
    if (a?.ok && last && epoch === w.epoch) for (const x of gone) if (!cutOut.has(x)) must.get(key)!.add(x);
  };
  /** A line sent to a page from outside its editor. */
  const edit = async (k: Kind) => {
    const key = name(k);
    const word = `w${nextWord++}`;
    owner.set(word, key);
    const n = puts.get(key) ?? 0;
    const epoch = w.epoch;
    say(`edit ${key}: ${word}`);
    try {
      const on = desk.edit(ofNow(k), (doc) => parse(withWord(JSON.stringify(doc), word, 99)));
      if (!on) return;
      const a = await on;
      say(`edit ${key} ${word} answered ${a.ok ? "ok" : a.why}`);
      if (a.ok && (puts.get(key) ?? 0) === n && epoch === w.epoch && !cutOut.has(word)) must.get(key)!.add(word);
      if (!a.ok) return;
      past.get(key)!.push(dbOf(k));
    } catch {
      say(`edit ${key} failed`);
    }
  };
  /** Saved past the desk: an older way to the door, or the vault's own (`told`: which). */
  const outside = async (k: Kind, told: "saved" | "wrote") => {
    const key = name(k);
    const word = `w${nextWord++}`;
    owner.set(word, key);
    others.add(word);
    // (Told of a board's note, as the store is, before anything writes to it.)
    const note = "note" in k ? k.note : w.known.get(k.place);
    if (note == null) return;
    say(`${told} ${key}: ${word}`);
    const n = puts.get(key) ?? 0;
    const at = w.pages.get(note);
    const doc = withWord(at?.doc ?? "", word, 0);
    if (told === "wrote") {
      const rev = (at?.rev ?? 0) + 1;
      w.pages.set(note, { rev, doc });
      must.get(key)!.add(word);
      desk.wrote([w.info(note, rev)]);
      return;
    }
    const epoch = w.epoch;
    const a = await w.door.savePage(note, at?.rev ?? 0, doc).catch(() => null);
    if (a?.ok && (puts.get(key) ?? 0) === n && epoch === w.epoch && !cutOut.has(word)) must.get(key)!.add(word);
  };

  for (let i = 0; i < 110; i++) {
    const r = d.next();
    const on = views.length ? d.pick(views) : null;
    if (r < 0.1 && views.length < 5) {
      const k = d.pick(kinds);
      const v = new View(ofNow(k), d.pick(["full", "beside", "wall"] as const), w);
      views.push({ v, k });
      v.open();
      say(`open ${name(k)} ${v.where} as ${pageKey(v.of)}`);
    } else if (r < 0.16 && on) {
      say(`close ${name(on.k)} ${on.v.where}`);
      void on.v.close();
      views = views.filter((x) => x !== on);
    } else if (r < 0.3 && on) {
      say(`click ${name(on.k)} ${on.v.where}`);
      void on.v.click();
    } else if (r < 0.52) {
      const at = views.filter(({ v }) => v.editor);
      if (!at.length) continue;
      const { v, k } = d.pick(at);
      const word = `w${nextWord++}`;
      owner.set(word, name(k));
      if (v.type(word, d.int(6))) {
        say(`type ${name(k)} ${v.where}: ${word}`);
        must.get(name(k))!.add(word);
      }
    } else if (r < 0.55) {
      const at = views.filter(({ v }) => v.editor);
      if (!at.length) continue;
      const { v, k } = d.pick(at);
      const word = v.cut(d);
      if (word) {
        say(`cut ${name(k)}: ${word}`);
        cutOut.add(word);
        must.get(name(k))!.delete(word);
      }
    } else if (r < 0.6) {
      const k = d.pick(kinds);
      if (dbOf(k)) past.get(name(k))!.push(dbOf(k));
      void put(k);
    } else if (r < 0.65) void edit(d.pick(kinds));
    else if (r < 0.67) void outside(d.pick(kinds), "saved");
    else if (r < 0.69) void outside(d.pick(kinds), "wrote");
    else if (r < 0.7) {
      // (A first task on a board's page: its note made beside the writing.)
      if (!w.own.has(12)) {
        const note = w.nextNote++;
        w.own.set(12, note);
        // (Told, or come with another change of the vault's.)
        if (d.chance(0.5)) w.tookMade(12, note);
        else w.known.set(12, note);
        say(`made p12 as n${note}`);
      }
    } else if (r < 0.715) {
      w.failing = !w.failing;
      say(`failing ${w.failing}`);
    } else if (r < 0.725) {
      w.small = !w.small;
      say(`too big ${w.small}`);
    } else if (r < 0.735) snapshots.push({ pages: new Map(w.pages), own: new Map(w.own) });
    else if (r < 0.742) {
      // (A backup put back: Dobo saves what is written first, then the notes are the backup's.)
      say("restore");
      void desk.flush();
      await turn();
      const s = d.pick(snapshots);
      w.epoch++;
      w.pages = new Map(s.pages);
      w.own = new Map(s.own);
      w.known = new Map(s.own);
      snapshots = [s];
      desk.discard();
      // (A page whose note isn't in them closes: App.svelte.)
      for (const x of views.filter(({ v }) => "note" in v.of && !w.there(v.of.note))) {
        void x.v.close();
        views = views.filter((y) => y !== x);
      }
      for (let n = d.int(3); n; n--) await turn();
      desk.again();
      const has = new Set([...w.pages.values()].flatMap((p) => wordsOf(p.doc)));
      for (const x of owner.keys()) if (!has.has(x)) banned.add(x);
      for (const k of kinds) {
        must.set(name(k), new Set(wordsOf(dbOf(k))));
        past.set(name(k), [dbOf(k)].filter(Boolean));
        for (const u of aside(k).flatMap(wordsOf)) banned.delete(u);
      }
      // (What is still typed into a view over the notes of before isn't asked for.)
      for (const x of [...banned]) cutOut.add(x);
    } else if (r < 0.76) {
      say("flush");
      void desk.flush();
    } else if (r < 0.83) {
      say("pause");
      await vi.advanceTimersByTimeAsync(d.pick([100, 400, 500]));
    } else if (w.tasks.length) {
      const at = d.int(w.tasks.length);
      w.tasks.splice(at, 1)[0]();
    }
    if (d.chance(0.8)) await turn();
    check(`step ${i}`, false);
    if (d.chance(0.02)) {
      w.failing = w.small = false;
      await quiet();
      void desk.flush();
      await quiet();
      check(`quiet at step ${i}`, true);
      for (const { v, k } of views) if (v.shown != null && desk.textOf(v.of) !== undefined) expect(wordsOf(v.text).sort(), `what ${name(k)} shows ${v.where}; seed ${seed}, step ${i}\n${log.slice(-TAIL).join("\n")}`).toEqual(wordsOf(dbOf(k)).sort());
    }
  }
  w.failing = w.small = false;
  for (const { v } of views) void v.close();
  views = [];
  await quiet();
  void desk.flush();
  await quiet();
  check("the end", true);
  for (const k of kinds) expect(desk.pageOf(ofNow(k)), `${name(k)} still on the desk; seed ${seed}`).toBeUndefined();
}

it(`no word is ever lost, doubled or put in another page (${RUNS} times over)`, async () => {
  for (let i = 0; i < RUNS; i++) {
    await run(FIRST + i);
    desk.discard();
    desk.forget();
  }
}, 600_000);

// ---- The same, as a person meets it: the places' own writing, with the board's Undo ----

type Step = Parameters<typeof steps.take>[0];
/** Notes 1 and 2 in their places: the sheet (gone out of sight and back), the page shown whole, the
 * Wall's copy (written in, or ticked while another is), each only to read at times; "Not saved" put
 * back; Undo and Redo; another way's saves; saves slow, refused, failing. Held: a word is in its page or
 * waits under "Not saved", unless the person took it out or an Undo did; an Undo leaves the page as its
 * step found it, and brings back nothing else; every place shows what is saved. */
async function live(seed: number): Promise<void> {
  const d = dice(seed);
  const w = new World(d);
  desk.door = w.door;
  const log: string[] = [];
  const say = (s: string) => void log.push(s);
  w.pages.set(1, { rev: 4, doc: withWord("", "w1", 0) });
  w.pages.set(2, { rev: 1, doc: withWord("", "w2", 0) });
  let nextWord = 10;
  const notes = [1, 2];
  const saved = (n: number) => wordsOf(w.pages.get(n)?.doc);
  const aside = (n: number) => desk.unsavedOf({ note: n }).flatMap((u) => wordsOf(u.text));
  const must = new Map(notes.map((n) => [n, new Set(saved(n))]));
  const owner = new Map(notes.map((n) => [`w${n}`, n]));
  /** Taken out by hand, maybe before the save that brought them was answered. */
  const cut = new Set<string>();
  /** Those taken out while an Undo or Redo was on its way: it had drawn them already. */
  const cutSince = new Set<string>();
  const came = (n: number, x: string) => void (cut.has(x) || must.get(n)!.add(x));
  const word = (n: number) => {
    const x = `w${nextWord++}`;
    owner.set(x, n);
    return x;
  };
  const past = new History();
  /** Undos asked and not done yet; and whether a step was made meanwhile: it starts from a page that
   * Undo has changed since, so taking it back, or those before it, may bring back what the Undo took. */
  let under = 0;
  let loose = false;
  let lastBack = "";
  const context = (why: string) => `seed ${seed}, ${why}\n${log.slice(-TAIL).join("\n")}`;
  /** What the person took back isn't asked for; what came back with it is. */
  const turned = (n: number, from: string, to: string, aside?: Unsaved) => {
    const [a, b] = [wordsOf(from), wordsOf(to)];
    for (const x of a) if (!b.includes(x) && !aside) must.get(n)!.delete(x);
    for (const x of b) if (!a.includes(x) && !cutSince.has(x)) must.get(n)!.add(x);
  };
  const put = async (n: number, to: string, from: string) => {
    const a = await desk.put({ note: n }, to, from);
    if (!a.ok) throw new KeptStep(a.why, false);
  };
  const record = (s: Step, place?: Place) => {
    const { note: n, after, aside } = s;
    const before = s.before ?? JSON.stringify(emptyPage());
    if (before === after) return void (place && past.leave(place));
    const said = `${wordsOf(before).join(" ")} > ${wordsOf(after).join(" ")}`;
    say(`step ${n}: ${said}`);
    if (under) loose = true;
    past.record({
      label: said,
      undo: async () => {
        await put(n, before, after);
        if (aside) desk.keepAgain({ note: n }, aside);
        turned(n, after, before, aside);
      },
      redo: async () => {
        await put(n, after, before);
        if (aside) desk.letGo({ note: n }, aside.id);
        turned(n, before, after);
      },
    }, place);
  };
  steps.take = record;
  steps.place = () => past.reserve();
  steps.leave = (place) => past.leave(place as Place);

  let panes: { p: Pane; n: number }[] = [];
  const name = ({ p, n }: { p: Pane; n: number }) => `${p.where} of ${n}`;
  const check = (why: string, whole: boolean) => {
    for (const n of notes) {
      const now = saved(n);
      expect(new Set(now).size, `a word twice in ${n}: ${now.join(" ")}; ${context(why)}`).toBe(now.length);
      const kept = aside(n);
      for (const x of [...now, ...kept]) expect(owner.get(x), `${x} in ${n}; ${context(why)}`).toBe(n);
      if (whole) for (const x of must.get(n)!) expect(now.includes(x) || kept.includes(x), `${x} lost from ${n} (saved: ${now.join(" ")}; aside: ${kept.join(" ")}); ${context(why)}`).toBe(true);
    }
    expect(panes.filter(({ p }) => desk.holds(p.writing)).length, `one place written in; ${context(why)}`).toBeLessThanOrEqual(1);
    for (const x of panes) if (x.p.asleep || x.p.reading) expect(desk.holds(x.p.writing), `${name(x)} holds the page, out of sight or only to read; ${context(why)}`).toBe(false);
    if (whole)
      for (const x of panes)
        // (One that couldn't be read says so.)
        if (x.p.host && !x.p.asleep && desk.textOf(x.p.of) !== undefined) expect(wordsOf(x.p.text).sort(), `what the ${name(x)} shows; ${context(why)}`).toEqual(saved(x.n).sort());
  };
  const quiet = async () => {
    for (let i = 0; i < 600; i++) {
      await turn();
      for (const { p } of panes) p.drawn();
      if (w.tasks.length) w.tasks.splice(d.int(w.tasks.length), 1)[0]();
      else {
        await vi.advanceTimersByTimeAsync(1000);
        await turn();
        if (!w.tasks.length) return;
      }
    }
    throw new Error(`never quiet, ${context("")}`);
  };
  const rest = async () => {
    w.failing = w.small = false;
    await quiet();
    void desk.flush();
    await quiet();
  };
  const back = async (redo: boolean) => {
    say(redo ? "redo" : "undo");
    under++;
    const p = desk.settle().then(() => (redo ? past.redo() : past.undo()));
    const label = await p.catch((e: unknown) => `failed ${String(e)}`);
    lastBack = String(label ?? "");
    if (!--under) cutSince.clear();
    say(`${redo ? "redone" : "undone"} ${String(label)}`);
  };
  /** A line or a tick from elsewhere, one step. */
  const outside = async (n: number) => {
    const x = word(n);
    say(`line ${n}: ${x}`);
    let place: Place | null = null;
    let [before, after] = ["", ""];
    const shown = desk.edit(
      { note: n },
      (doc) => {
        before = JSON.stringify(doc);
        return parse((after = withWord(before, x, d.int(6))));
      },
      () => {
        if (place) past.leave(place);
        place = past.reserve();
      },
    );
    const a = await shown?.catch(() => null);
    say(`line ${x}: ${a ? (a.ok ? "ok" : a.why) : "no"}`);
    if (!a?.ok) return void (place && past.leave(place));
    came(n, x);
    record({ note: n, before, after }, place ?? undefined);
  };

  for (let i = 0; i < 120; i++) {
    const r = d.next();
    const on = panes.length ? d.pick(panes) : null;
    const written = panes.filter(({ p }) => p.host?.focused);
    if (r < 0.08 && panes.length < 4) {
      const x = { p: new Pane({ note: d.pick(notes) }, d.pick(["full", "beside", "wall"] as const)), n: 0 };
      x.n = (x.p.of as { note: number }).note;
      panes.push(x);
      x.p.open();
      say(`open the ${name(x)}`);
    } else if (r < 0.11 && on) {
      say(`close the ${name(on)}`);
      void on.p.close();
      panes = panes.filter((x) => x !== on);
    } else if (r < 0.24 && on) {
      if (on.p.asleep) continue;
      say(`click the ${name(on)}`);
      for (const x of panes) if (x !== on) x.p.host?.blur();
      void on.p.host?.click();
    } else if (r < 0.44 && written.length) {
      const { p, n } = d.pick(written);
      const x = word(n);
      if (!p.host!.change((t) => withWord(t, x, d.int(6)))) continue;
      say(`type in the ${p.where} of ${n}: ${x}`);
      must.get(n)!.add(x);
    } else if (r < 0.47 && written.length) {
      const { p, n } = d.pick(written);
      const all = wordsOf(p.text);
      if (!all.length) continue;
      const x = d.pick(all);
      say(`take out ${x} in the ${p.where} of ${n}`);
      must.get(n)!.delete(x);
      cut.add(x);
      if (under) cutSince.add(x);
      p.host!.change((t) => withoutWord(t, x));
    } else if (r < 0.5 && written.length) {
      say("out of the writing");
      written[0].p.host!.blur();
    } else if (r < 0.57 && on) {
      say(`the ${name(on)} ${on.p.asleep ? "shows again" : "out of sight"}`);
      on.p.sleep(!on.p.asleep);
    } else if (r < 0.6 && on) {
      const yes = !on.p.reading;
      say(`${on.n} ${yes ? "only to read" : "to write in again"}`);
      for (const x of panes) if (x.n === on.n) x.p.read(yes);
    } else if (r < 0.65) void outside(d.pick(notes));
    else if (r < 0.67) {
      const n = d.pick(notes);
      const x = word(n);
      say(`another way saves ${n}: ${x}`);
      const at = w.pages.get(n)!;
      if (d.chance(0.5)) {
        w.pages.set(n, { rev: at.rev + 1, doc: withWord(at.doc, x, 0) });
        came(n, x);
        desk.wrote([w.info(n, at.rev + 1)]);
      } else void w.door.savePage(n, at.rev, withWord(at.doc, x, 0)).then((a) => a.ok && came(n, x), () => {});
    } else if (r < 0.7 && on) {
      const kept = on.p.writing.unsaved;
      if (!kept.length || on.p.asleep || on.p.reading) continue;
      const u = d.pick(kept);
      say(`put back in the ${name(on)}: ${wordsOf(u.text).join(" ")}`);
      void on.p.writing.putBack(u).then(() => say("put back"), (e: unknown) => say(`not put back ${String(e)}`));
    } else if (r < 0.73) {
      // (All at rest: an Undo leaves the page as its step found it, words from elsewhere aside.)
      await rest();
      check(`at rest, step ${i}`, true);
      const was = new Map(notes.map((n) => [n, saved(n)]));
      void back(false);
      await quiet();
      const label = lastBack;
      check(`undone at rest, step ${i}`, true);
      // (Nor after one that failed, dropped: those before it are of another page.)
      if (label.includes(" > ") && !loose && !log.some((l) => /^(un|re)done failed/.test(l))) {
        const [from, to] = label.split(" > ").map((s) => wordsOf(s));
        const again = notes.flatMap((n) => saved(n).filter((x) => !was.get(n)!.includes(x)));
        expect(again.filter((x) => to.includes(x) || !from.includes(x)), `brought back by an Undo of ${label}; ${context(`step ${i}`)}`).toEqual([]);
      }
    } else if (r < 0.76) void back(d.chance(0.4));
    else if (r < 0.775) {
      w.failing = !w.failing;
      say(`failing ${w.failing}`);
    } else if (r < 0.785) {
      w.small = !w.small;
      say(`too big ${w.small}`);
    } else if (r < 0.8) {
      say("flush");
      void desk.flush();
    } else if (r < 0.86) {
      say("pause");
      await vi.advanceTimersByTimeAsync(d.pick([100, 400, 500]));
    } else if (w.tasks.length) w.tasks.splice(d.int(w.tasks.length), 1)[0]();
    if (d.chance(0.8)) await turn();
    for (const { p } of panes) p.drawn();
    check(`step ${i}`, false);
    if (d.chance(0.02)) {
      await rest();
      check(`quiet at step ${i}`, true);
    }
  }
  await rest();
  check("the end", true);
  for (const x of panes) {
    if (x.p.asleep) x.p.sleep(false);
    void x.p.close();
  }
  panes = [];
  await rest();
  check("closed", true);
  // All of it taken back, then done again: what was typed is there, or waits.
  const end = new Map(notes.map((n) => [n, saved(n).sort()]));
  let backs = 0;
  while (past.canUndo && backs < 200) {
    void back(false);
    await quiet();
    backs++;
    check(`undo ${backs} of the end`, true);
  }
  // (But for a step dropped as it failed, or made in the middle of an Undo; and a line refused once
  // one has typed on under it stays, without a step.)
  const plain = !loose && !log.some((l) => /^another way|^(un|re)done failed|^line w\d+: (?!ok)/.test(l));
  if (plain) for (const n of notes) expect(saved(n), `all undone; ${context("")}`).toEqual([`w${n}`]);
  while (backs-- > 0) {
    void back(true);
    await quiet();
  }
  if (plain) for (const n of notes) for (const x of end.get(n)!) expect([...saved(n), ...aside(n)], `all done again; ${context("")}`).toContain(x);
  for (const n of notes) expect(desk.pageOf({ note: n }), `${n} still on the desk; seed ${seed}`).toBeUndefined();
}

it(`in the sheet, the page and the Wall, with Undo: no word is ever nowhere (${RUNS} times over)`, async () => {
  for (let i = 0; i < RUNS; i++) {
    await live(FIRST + i);
    desk.discard();
    desk.forget();
  }
}, 900_000);
