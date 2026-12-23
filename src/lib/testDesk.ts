// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// For tests only: a notes file that answers late and in any order, and a page's place as the app has one
// (`Pane`: PagePaper with its writing), its editor stood in for. The test file mocks the store, the
// editor's file and the still page's setup (deskRandom.test.ts, deskPlaces.test.ts).
import { PageWriting, type Writable } from "../components/page/pageWriting.svelte";
import { desk, type DeskDoor, type DeskSpot, type PageOf } from "./desk.svelte";
import type { PageInfo, PageRead, PlaceMade, PlaceSaveAnswer, SaveAnswer } from "./types";
import { emptyPage, type PageDoc } from "./writing/types";

export function dice(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T>(l: readonly T[]): T => l[Math.floor(next() * l.length)], chance: (p: number) => next() < p };
}
export type Dice = ReturnType<typeof dice>;

export const parse = (text: string): PageDoc => (text ? (JSON.parse(text) as PageDoc) : emptyPage());
export const wordsOf = (text: string | null | undefined): string[] => (text ?? "").match(/w\d+/g) ?? [];
export function withWord(text: string, word: string, at: number): string {
  const d = parse(text);
  const content = [...d.content];
  content.splice(at % (content.length + 1), 0, { type: "paragraph", content: [{ type: "text", text: word }] });
  return JSON.stringify({ ...d, content });
}
export function withoutWord(text: string, word: string): string {
  const d = parse(text);
  return JSON.stringify({ ...d, content: d.content.filter((b) => !JSON.stringify(b).includes(`"${word}"`)) });
}

/** The notes file and the way to it: each call reaches it late, and is answered late, in any order. */
export class World {
  pages = new Map<number, { rev: number; doc: string }>();
  own = new Map<number, number>();
  known = new Map<number, number>();
  tasks: (() => void)[] = [];
  epoch = 0;
  failing = false;
  small = false;
  nextNote = 100;
  constructor(readonly d: Dice) {}
  /** `act` on the file, some time later; its answer, later still. */
  ask<T>(act: () => T): Promise<T> {
    return new Promise((res, rej) =>
      this.tasks.push(() => {
        let give: () => void;
        try {
          const a = act();
          give = () => res(a);
        } catch (e) {
          give = () => rej(e);
        }
        this.tasks.push(give);
      }),
    );
  }
  info = (note: number, rev: number): PageInfo => ({ address: `a${note}`, note, format: 1, rev, summary: "", holds: rev ? 1 : 0, kind: null, krev: 0, details: 0, cover: null });
  read = (note: number | undefined): PageRead | null => {
    const p = note == null ? undefined : this.pages.get(note);
    return p ? { address: `a${note}`, note: note!, format: 1, rev: p.rev, doc: p.doc } : null;
  };
  there = (note: number) => note <= 4 || [...this.own.values()].includes(note);
  save(note: number, base: number, doc: string, epoch: number): SaveAnswer {
    if (epoch !== this.epoch) return { ok: false, why: "stale", saved: null };
    if (this.failing) throw new Error("disk full");
    if (!this.there(note)) return { ok: false, why: "gone", saved: null };
    if (this.small) return { ok: false, why: "too-big", saved: this.read(note) };
    const now = this.pages.get(note);
    if ((now?.rev ?? 0) !== base) return { ok: false, why: "stale", saved: this.read(note) };
    this.pages.set(note, { rev: base + 1, doc });
    return { ok: true, info: this.info(note, base + 1) };
  }
  made = (place: number, note: number): PlaceMade => ({ note: { id: note } as PlaceMade["note"], thing: { address: `a${note}`, note_id: note, place_id: place } as PlaceMade["thing"] });
  /** The store's door, as the store has it (store.svelte.ts): the desk told before it answers. (An
   * answer of before a restore is never told after it here.) */
  door: DeskDoor = {
    readPage: (note) => this.ask(() => this.reading(note)),
    readPlacePage: (place) => this.ask(() => this.reading(this.own.get(place))),
    savePage: async (note, base, doc) => {
      const epoch = this.epoch;
      const a = await this.ask(() => this.save(note, base, doc, epoch));
      if (a.ok && epoch === this.epoch) desk.saved({ note }, a.info, doc);
      return a;
    },
    savePlacePage: async (place, base, doc) => {
      const epoch = this.epoch;
      const a = await this.ask<PlaceSaveAnswer>(() => {
        const had = this.own.get(place);
        if (had != null) return this.save(had, base, doc, epoch);
        if (epoch !== this.epoch) return { ok: false, why: "stale", saved: null };
        if (!wordsOf(doc).length) return { ok: true, info: this.info(0, 0) };
        const note = this.nextNote++;
        this.own.set(place, note);
        let s: SaveAnswer | null = null;
        try {
          s = this.save(note, base, doc, epoch);
        } finally {
          // (All of it or nothing.)
          if (!s?.ok) this.own.delete(place);
        }
        if (!s.ok) return s;
        return { ...s, made: this.made(place, note) };
      });
      if (a.ok && epoch === this.epoch) {
        if (a.made) this.tookMade(place, a.made.note.id);
        desk.saved({ note: a.info.note }, a.info, doc);
      }
      return a;
    },
  };
  tookMade(place: number, note: number) {
    this.known.set(place, note);
    desk.made(place, note);
  }
  private reading(note: number | undefined) {
    if (this.failing && this.d.chance(0.5)) throw new Error("can't read");
    return this.read(note);
  }
}

/** The writing in a place (WritingHost): still, or with the editor over it. */
class Host implements Writable {
  editor: { text: string; touched: boolean } | null = null;
  focused = false;
  gone = false;
  #opening = false;
  #spelling = false;
  constructor(
    readonly w: PageWriting,
    public current: string,
    readonly readOnly: boolean,
  ) {}
  async click(): Promise<void> {
    if (this.readOnly || this.gone || this.#opening) return;
    if (!this.editor) {
      this.#opening = true;
      const yes = await this.w.onWrite();
      this.#opening = false;
      if (!yes || this.gone || !this.w.onMine()) return;
      this.editor = { text: this.current, touched: false };
    }
    this.focus();
  }
  focus() {
    this.focused = true;
    if (this.#spelling) return;
    this.#spelling = true;
    this.w.onSpellStart();
  }
  /** One change of its words, the keyboard in it. */
  change(to: (text: string) => string): boolean {
    if (!this.editor || !this.focused) return false;
    this.editor = { text: to(this.editor.text), touched: true };
    this.w.onChange();
    return true;
  }
  blur() {
    if (!this.focused) return;
    this.focused = false;
    this.endSpell();
    this.w.onLeave();
  }
  private endSpell() {
    if (!this.#spelling) return;
    this.#spelling = false;
    void this.w.onSpellEnd();
  }
  take() {
    return this.editor?.touched ? this.editor.text : null;
  }
  replace(text: string) {
    this.current = text;
    if (this.editor) this.editor = { text, touched: false };
  }
  rest() {
    if (!this.editor || this.gone) return;
    this.endSpell();
    this.current = this.editor.text;
    this.editor = null;
    this.focused = false;
  }
  destroy() {
    this.gone = true;
    if (this.editor) this.endSpell();
  }
  get text() {
    return this.editor?.text ?? this.current;
  }
}

/** A page in one of its places (PagePaper, WallWriter): its writing, out of sight or not, read only or not. */
export class Pane {
  host: Host | null = null;
  asleep = false;
  reading = false;
  readonly writing: PageWriting;
  #leave: (() => Promise<void>) | null = null;
  constructor(
    readonly of: PageOf,
    readonly where: DeskSpot,
  ) {
    this.writing = new PageWriting(
      () => of,
      where,
      () => this.host ?? undefined,
    );
  }
  open() {
    this.#leave = this.writing.open();
  }
  /** Its writing drawn, once the page is read. */
  drawn(): boolean {
    if (!this.host && this.writing.ready && this.#leave) this.host = new Host(this.writing, JSON.stringify(this.writing.doc()), this.reading);
    return !!this.host;
  }
  sleep(yes: boolean) {
    this.asleep = yes;
    if (yes) this.writing.sleep();
    else this.writing.wake();
  }
  read(yes: boolean) {
    if (yes === this.reading) return;
    this.writing.reading = this.reading = yes;
    const had = this.host;
    if (!had) return;
    // (The next one is there as the one before is taken down: `{#key}`.)
    this.host = new Host(this.writing, JSON.stringify(this.writing.doc()), yes);
    had.destroy();
  }
  close(): Promise<void> {
    this.host?.destroy();
    const left = this.#leave?.() ?? Promise.resolve();
    this.#leave = null;
    return left;
  }
  get text() {
    return this.host?.text ?? "";
  }
}
