// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The desk: every page on screen, whichever views show it. A page can show in three places at once,
// full over the board, beside it (the sheet) and on a Wall, but is written in through one live
// editor in the whole window: the view being written in holds it, every other view of that page is
// still text, drawn again after each answered save. So two views never save one page.
//
// Each page here has one text (`text`: the words as last known, taken from the view written in at
// each save and as it stops being written in) and one saver (pageSaver.svelte.ts). Whatever takes the
// place of words not saved yet (a refusal, a save by another way, an Undo under one's fingers) keeps
// them aside first: "Not saved", to copy or put back. So does an Undo that would take words no step
// has. A page whose words couldn't be saved stays here once every view of it is gone, and is tried
// again at each flush. deskRandom.test.ts holds that no word is ever lost, doubled or put in another page.
//
// A view out of sight, or only to read, writes nothing: going there it hands its words over (`doze`),
// and isn't given the page again until it shows (`idle`).
//
// A change made from a still view (a tick on the Wall, a list's "Sort") goes through that page's
// live editor when it has one, else through the desk (`edit`): never past an open editor.
//
// No store here (the store tells it of each answered save and lends it its door), no editor either:
// a view lends what only it can do (`DeskView`). Nothing runs at import.
import { SvelteMap } from "svelte/reactivity";
import { onlyIn } from "./pageLeft";
import { PageSaver, type SaveTrouble } from "./pageSaver.svelte";
import type { PageInfo, PageRead, PlaceSaveAnswer, SaveAnswer } from "./types";
import { FORMAT, emptyPage, type PageDoc } from "./writing/types";

/** Whose page: a note's, or a board's that has no note of its own yet (its first words make it). A
 * board that has one is its note's: either way to name it is the same page here. */
export type PageOf = { readonly note: number } | { readonly place: number };

/** One text for one page. */
export const pageKey = (of: PageOf): string => ("note" in of ? `note:${of.note}` : `place:${of.place}`);

/** Where a view shows its page: over the whole board, beside it, or on a Wall. */
export type DeskSpot = "full" | "beside" | "wall";

/** What a view of a page lends while it shows. */
export interface DeskView {
  readonly where: DeskSpot;
  /** Shows this writing ("": nothing written): another view saved it, an Undo or a restore put it
   * there. On the view being written in, only by `put`, `edit` and a refusal: its editor then starts
   * again from it. */
  draw(doc: string): void;
  /** What is on screen now, as text (null: nothing written since it was read or drawn). Only asked
   * of the view being written in. */
  take(): string | null;
  /** Gives up the editor, its page still again where it is. What was on screen has been taken. */
  rest(): void;
  /** Out of sight, or only to read: never given the page to write in. */
  readonly idle?: boolean;
  /** Another way is about to change what is written in here, left so far at `at`: the spell of writing
   * until now is a step of its own (audit 2, D3). What comes next starts from what `draw` then gives. */
  breakOff?(at: string): void;
}

/** The store's door, lent by it (`store`): reading and saving either kind of page. */
export interface DeskDoor {
  readPage(note: number): Promise<PageRead | null>;
  savePage(note: number, baseRev: number, doc: string): Promise<SaveAnswer>;
  readPlacePage(place: number): Promise<PageRead | null>;
  savePlacePage(place: number, baseRev: number, doc: string): Promise<PlaceSaveAnswer>;
}

/** What was typed and isn't in the page, kept to copy or put back ("Not saved"). */
export interface Unsaved {
  id: number;
  text: string;
}

/** A page some view shows: what is saved of it, and who writes in it. Reactive. */
export interface DeskPage {
  /** Whose: a board's page is its note's from the moment it has one. */
  readonly of: PageOf;
  /** Its revision as last answered (0: nothing kept yet), and that writing, as text. */
  readonly rev: number;
  readonly doc: string;
  /** Where it is being written in (null: nowhere, every view still). */
  readonly writing: DeskSpot | null;
  /** Written by a newer Dobo: only to read. */
  readonly newer: boolean;
  /** Why its last save didn't keep what is on screen (null: all kept). */
  readonly trouble: SaveTrouble;
  readonly unsaved: readonly Unsaved[];
  /** Of the notes of before a restore: nothing of it is saved any more. */
  readonly dead: boolean;
}

/** The text as a page (nothing, or not a page: an empty one). */
export function parsePage(text: string): PageDoc {
  if (!text) return emptyPage();
  try {
    const d = JSON.parse(text) as PageDoc;
    return d && typeof d === "object" ? d : emptyPage();
  } catch {
    return emptyPage();
  }
}
const isNewer = (text: string): boolean => {
  const { format } = parsePage(text);
  return typeof format === "number" && format > FORMAT;
};

class Entry implements DeskPage {
  of = $state.raw<PageOf>({ note: -1 });
  rev = $state(0);
  doc = $state.raw("");
  writing = $state<DeskSpot | null>(null);
  newer = $state(false);
  unsaved = $state.raw<readonly Unsaved[]>([]);
  /** Read, so that it can be shown and written in. */
  loaded = false;
  loading: Promise<void> | null = null;
  /** Of before a restore: nothing of it is ever saved or drawn again. */
  dead = false;
  /** Its words as last known: saved, or on their way. Drawn by every view but the one written in. */
  text = "";
  /** Its views, and what each was last given. */
  readonly views = new Map<DeskView, string | null>();
  /** The revision another way gave it, not read yet. */
  behind: number | null = null;
  /** Views told that it couldn't be read. */
  readonly unread = new Set<DeskView>();
  /** The view written in. */
  live: DeskView | null = null;
  /** What is being saved now, by this desk. */
  sending: string | null = null;
  /** A save by another way heard of while ours was on its way, or while it was being read: what we
   * get may be the older one. */
  heard: { rev: number; doc: string } | null = null;
  info: PageInfo | null = null;
  /** Whole-page changes one after the other (an Undo, a line sent to it, a page read again). */
  turn: Promise<unknown> = Promise.resolve();
  /** How many of them are under way or wait: it stays on the desk for them. */
  busy = 0;
  /** What waits for these words to be saved (`onceSaved`), in its order. */
  owed: { text: string; act: (note: number, only?: string) => void; drop?: () => void }[] = [];
  /** None of what waits is done any more (its words are nowhere now): each is told. */
  dropOwed() {
    const owed = this.owed;
    this.owed = [];
    for (const o of owed) o.drop?.();
  }
  /** An Undo is about to put another page in its place: what is written until then is no step (it is
   * kept aside). */
  undoing = false;
  readonly saver: PageSaver;

  constructor(
    of: PageOf,
    door: (e: Entry, rev: number, doc: string) => Promise<SaveAnswer>,
    refused: (e: Entry, saved: PageRead | null) => void,
    /** Looked at for a save, and as it was saved last (typed and taken out again, say). */
    kept: (e: Entry) => void,
  ) {
    this.of = of;
    this.saver = new PageSaver(
      -1,
      { rev: 0, doc: "" },
      (_n, rev, doc) => door(this, rev, doc),
      () => {
        const text = this.unkept();
        if (text == null) kept(this);
        return text;
      },
      (a) => refused(this, a.saved),
    );
  }
  get trouble(): SaveTrouble {
    return this.saver.trouble;
  }
  /** Its words now, those just typed with them. */
  now(): string {
    const typed = this.live?.take();
    if (typed != null) this.text = typed;
    return this.text;
  }
  /** Its words when they aren't saved yet (null: they are, or it wasn't read). */
  unkept(): string | null {
    return this.loaded && !this.dead && this.now() !== this.saver.saved ? this.text : null;
  }
  /** What it holds now, whoever saved it. */
  holds(rev: number, doc: string) {
    this.text = this.doc = doc;
    this.rev = rev;
    this.newer = isNewer(doc);
  }
}

class Desk {
  /** Lent by the store as it is made. */
  door: DeskDoor | null = null;
  /** A board's own note when it has one (trail.svelte.ts lends it): the two name one page. */
  ownNote: (place: number) => number | null = () => null;

  /** What was typed for a page whose editor isn't there yet, put into it (typedAhead.svelte.ts lends it):
   * taken as it is asked; null: nothing was. */
  ahead: ((of?: PageOf) => Promise<void> | null) | null = null;

  readonly #entries = new SvelteMap<string, Entry>();
  /** Boards given their note while on the desk, by their keys. */
  readonly #same = new Map<string, string>();
  readonly #entryOf = new Map<DeskView, Entry>();
  /** How each view named its page, and those waiting for the notes to be read after a restore. */
  readonly #named = new WeakMap<DeskView, PageOf>();
  readonly #waiting = new Set<DeskView>();
  /** The one page written in, in the whole window. */
  #live: Entry | null = null;
  /** Views gone idle with their editor still open (`doze`): closed once another is written in. */
  readonly #dozing = new Set<DeskView>();
  /** Each page's "Not saved" copies, kept while Dobo runs: Back, the tree, Search or the view made
   * again never drop them (audit D8). They go when Dobo quits. */
  readonly #unsaved = new Map<string, readonly Unsaved[]>();
  #unsavedN = 0;

  #keyOf(of: PageOf): string {
    if ("place" in of) {
      const note = this.ownNote(of.place);
      if (note != null) return `note:${note}`;
    }
    const key = pageKey(of);
    return this.#same.get(key) ?? key;
  }
  #find(of: PageOf): Entry | undefined {
    // (A board whose note came with another change, its page not told yet: still under its place.)
    return this.#entries.get(this.#keyOf(of)) ?? ("place" in of ? this.#entries.get(pageKey(of)) : undefined);
  }
  /** Boards that have a note since, however it came: their pages go by it from now on. (Called by
   * whatever names a page, but the reactive reads: they change nothing.) */
  #boardsNamed() {
    for (const e of [...this.#entries.values()]) {
      if ("note" in e.of) continue;
      const note = this.ownNote(e.of.place);
      if (note != null) this.made(e.of.place, note);
    }
  }

  /** The page as the desk has it (undefined: no view shows it). Reactive. */
  pageOf(of: PageOf): DeskPage | undefined {
    return this.#find(of);
  }

  /** Its words now, as text, those just typed with them (undefined: not on the desk). */
  textOf(of: PageOf): string | undefined {
    const e = this.#find(of);
    return e?.loaded ? e.now() : undefined;
  }

  /** The words for a view about to be drawn, those just typed elsewhere with them: what it is given next
   * is told from these. */
  textFor(view: DeskView): string {
    const e = this.#entryOf.get(view);
    if (!e?.loaded) return "";
    const text = e.now();
    if (e.live !== view) e.views.set(view, text);
    return text;
  }

  /** A view shows this page: read once for all of them (the same writing, whichever comes first).
   * Gives the words to draw, saved or on their way ("": nothing written yet, an empty page); fails when
   * it can't be read (it is tried again as it is about to be written in). `leave`: the view goes; being written
   * in, its words are saved first. Called while its writing is still there. */
  show(of: PageOf, view: DeskView): { page: Promise<string>; leave(): Promise<void> } {
    this.#boardsNamed();
    this.#named.set(view, of);
    return { page: this.#shown(this.#join(of, view), view), leave: () => this.#leave(view) };
  }
  #join(of: PageOf, view: DeskView): Entry {
    let e = this.#find(of);
    if (!e) this.#entries.set(this.#keyOf(of), (e = this.#make(of)));
    e.views.set(view, null);
    this.#entryOf.set(view, e);
    return e;
  }
  #make(of: PageOf): Entry {
    const key = this.#keyOf(of);
    const named: PageOf = key.startsWith("note:") ? { note: Number(key.slice(5)) } : of;
    const e = new Entry(
      named,
      (en, rev, doc) => this.#save(en, rev, doc),
      (en, saved) => this.#refused(en, saved),
      (en) => void (en.loaded && !en.dead && this.#drawAll(en)),
    );
    e.unsaved = this.#unsaved.get(key) ?? [];
    return e;
  }
  async #shown(e: Entry, view: DeskView): Promise<string> {
    if (!e.loaded)
      await this.#load(e).catch((err) => {
        e.unread.add(view);
        throw err;
      });
    // (The notes put back as it was read: as it is in them.)
    const now = this.#entryOf.get(view);
    if (now && now !== e) return this.#shown(now, view);
    // (As it is drawn from here: whatever comes later is drawn over it.)
    if (e.views.has(view)) e.views.set(view, e.text);
    return e.text;
  }
  #load(e: Entry): Promise<void> {
    e.loading ??= (async () => {
      const read = await this.#read(e);
      if (e.dead || e.loaded) return;
      // (Saved by another way while it was read: the later of the two.)
      const heard = e.heard && e.heard.rev > (read?.rev ?? 0) ? e.heard : null;
      const { rev, doc } = heard ?? read ?? { rev: 0, doc: "" };
      e.heard = null;
      e.saver.reset(rev, doc);
      e.holds(rev, doc);
      e.loaded = true;
      // (Told it couldn't be read, and it can now.)
      for (const v of e.unread) if (e.views.has(v)) this.#draw(e, v);
      e.unread.clear();
    })().finally(() => {
      e.loading = null;
      this.#drop(e);
    });
    return e.loading;
  }
  #read(e: Entry): Promise<PageRead | null> {
    const door = this.door;
    if (!door) return Promise.resolve(null);
    return "note" in e.of ? door.readPage(e.of.note) : door.readPlacePage(e.of.place);
  }

  async #leave(view: DeskView): Promise<void> {
    this.#waiting.delete(view);
    const e = this.#entryOf.get(view);
    if (!e) return;
    this.#entryOf.delete(view);
    this.#dozing.delete(view);
    const was = e.live === view;
    const saved = was ? e.saver.flush() : null;
    if (was) this.#stopWriting(e);
    e.views.delete(view);
    if (was) this.#drawAll(e);
    await (saved ?? (e.saver.pending ? e.saver.flush() : null));
    this.#drop(e);
  }
  /** Off the desk once no view shows it and all its words are kept. */
  #drop(e: Entry) {
    if (e.dead || e.views.size || e.busy || e.loading || e.saver.pending || (e.loaded && e.unkept() != null)) return;
    const key = pageKey(e.of);
    if (this.#entries.get(key) !== e) return;
    this.#entries.delete(key);
    for (const [from, to] of [...this.#same]) if (to === key) this.#same.delete(from);
    e.saver.stop();
  }

  /** This view is about to be written in: the one that was is saved and rests first, so there is
   * one editor in the window. False: it can't be (read only, gone): stay still. (All of it in the
   * same moment once the page is read: the next key is this view's.) */
  async write(of: PageOf, view: DeskView): Promise<boolean> {
    const e = this.#entryOf.get(view) ?? this.#find(of);
    if (!e || !e.views.has(view) || view.idle) return false;
    if (!e.loaded) {
      // (It couldn't be read: never written over.)
      await this.#load(e).catch(() => {});
      if (!e.loaded || e.dead || !e.views.has(view) || view.idle) return false;
    }
    if (e.newer) return false;
    if (e.live === view) return true;
    this.#rest();
    this.#dozing.delete(view);
    for (const v of [...this.#dozing]) v.rest();
    this.#dozing.clear();
    this.#draw(e, view);
    e.live = view;
    e.writing = view.where;
    this.#live = e;
    return true;
  }
  /** Whether some page is written in now, wherever. */
  get writing(): boolean {
    return this.#live != null;
  }
  /** Whether this view is the one written in. */
  holds(view: DeskView): boolean {
    return this.#live != null && this.#live.live === view;
  }
  #stopWriting(e: Entry) {
    e.live = null;
    e.writing = null;
    if (this.#live === e) this.#live = null;
  }
  /** Nothing is written in any more: its words are taken and on their way, its page still. */
  #rest() {
    const e = this.#live;
    const v = e?.live;
    if (!e || !v) return;
    void e.saver.flush().then(() => this.#drop(e));
    e.views.set(v, e.text);
    v.rest();
    this.#stopWriting(e);
    this.#drawAll(e);
  }

  /** A view going out of sight, or only to read from now on: it hands over its words and the page, and
   * writes nothing until it is given it again (`write`). Its editor may stay as it is meanwhile. */
  doze(view: DeskView): void {
    const e = this.#live;
    if (!e || e.live !== view) return;
    const saved = e.saver.flush();
    e.views.set(view, e.text);
    this.#stopWriting(e);
    this.#dozing.add(view);
    this.#drawAll(e);
    void saved.then(() => this.#drop(e));
  }

  #draw(e: Entry, view: DeskView) {
    if (e.views.get(view) === e.text) return;
    e.views.set(view, e.text);
    view.draw(e.text);
  }
  /** Every still view, and the one written in too (`all`): its editor starts again from it. */
  #drawAll(e: Entry, all = false) {
    for (const v of [...e.views.keys()]) {
      if (v !== e.live) this.#draw(e, v);
      else if (all) {
        e.views.set(v, e.text);
        v.draw(e.text);
      }
    }
  }

  /** The view written in changed: saved at the next pause (pageSaver.svelte.ts). */
  changed(of: PageOf): void {
    const e = this.#find(of);
    if (!e) return;
    if (e.live) e.views.set(e.live, null);
    e.saver.changed();
  }

  // ---- Saving: one page, one save at a time ----

  async #save(e: Entry, rev: number, doc: string): Promise<SaveAnswer> {
    const door = this.door;
    if (!door || e.dead) return { ok: false, why: "stale", saved: null };
    e.sending = doc;
    e.heard = null;
    let a: SaveAnswer | null = null;
    try {
      a = "note" in e.of ? await door.savePage(e.of.note, rev, doc) : await door.savePlacePage(e.of.place, rev, doc);
    } finally {
      e.sending = null;
      // (Saved by another way while ours was on its way, and ours isn't the last: read again.)
      const heard = e.heard as { rev: number } | null;
      if (heard && !e.dead && heard.rev > (a?.ok ? a.info.rev : e.saver.rev)) {
        e.behind = Math.max(heard.rev, e.behind ?? 0);
        void this.#catchUp(e);
      }
    }
    if (a.ok && !e.dead) {
      e.info = a.info;
      e.doc = doc;
      e.rev = a.info.rev;
      this.#drawAll(e);
      this.#paid(e);
    }
    return a;
  }

  /** `act` with the page's note once these words (`at`; left out: as they are now) are saved: at once
   * when they are. Never when an Undo takes their place, and when they are refused only for what was
   * saved of them (`only`): the rest isn't in the page. `drop`: told when it never will be. */
  onceSaved(of: PageOf, act: (note: number, only?: string) => void, at?: string, drop?: () => void): void {
    const e = this.#find(of);
    if (!e || e.dead || !e.loaded || e.undoing) return void drop?.();
    e.owed.push({ text: at ?? e.now(), act, drop });
    this.#paid(e);
  }
  #paid(e: Entry) {
    if (!e.owed.length) return;
    const upTo = e.now() === e.doc ? e.owed.length : e.owed.map((o) => o.text).lastIndexOf(e.doc) + 1;
    for (const { act, drop } of e.owed.splice(0, upTo))
      if ("note" in e.of) act(e.of.note);
      else drop?.();
  }
  /** Another way takes the place of what is written: the spell until the last save is a step (the one
   * under way, or the first whose words are still to be saved); what came after it goes aside. */
  #breakOff(e: Entry) {
    const [first] = e.owed;
    if (!first) e.live?.breakOff?.(e.doc);
    else if ("note" in e.of) {
      e.owed.shift();
      first.act(e.of.note, e.doc);
    }
    e.dropOwed();
  }

  /** The door refused what was typed: what it holds is shown everywhere, what was typed waits under
   * "Not saved" (one writer, never a lost word). Words typed while it was on its way are with it. */
  #refused(e: Entry, saved: PageRead | null) {
    if (e.dead) return;
    this.#aside(e, e.now());
    this.#breakOff(e);
    e.holds(saved?.rev ?? 0, saved?.doc ?? "");
    this.#drawAll(e, true);
  }

  /** Words about to leave the screen, kept to copy or put back. Their id (0: nothing to keep). */
  #aside(e: Entry, text: string): number {
    if (!text) return 0;
    this.keepAside(e.of, text);
    return this.#unsavedN;
  }
  /** These words under the page's "Not saved". */
  keepAside(of: PageOf, text: string): void {
    this.keepUnsaved(of, [...this.unsavedOf(of), { id: ++this.#unsavedN, text }]);
  }
  /** One of a page's "Not saved" copies taken off (put back in it, say). */
  letGo(of: PageOf, id: number): void {
    this.keepUnsaved(
      of,
      this.unsavedOf(of).filter((u) => u.id !== id),
    );
  }
  /** One of them there again (an Undo of its being put back). */
  keepAgain(of: PageOf, u: Unsaved): void {
    if (!this.unsavedOf(of).some((x) => x.id === u.id)) this.keepUnsaved(of, [...this.unsavedOf(of), u]);
  }
  /** A page's "Not saved" copies (none: an empty list). */
  unsavedOf(of: PageOf): readonly Unsaved[] {
    return this.#find(of)?.unsaved ?? this.#unsaved.get(this.#keyOf(of)) ?? [];
  }
  keepUnsaved(of: PageOf, list: readonly Unsaved[]): void {
    const key = this.#keyOf(of);
    if (list.length) this.#unsaved.set(key, list);
    else this.#unsaved.delete(key);
    const e = this.#find(of);
    if (e) e.unsaved = list;
  }

  /** Another way saved it: that is what it holds now, words not saved yet kept aside. */
  #meanwhile(e: Entry, rev: number, doc: string) {
    if (e.dead || !e.loaded) return;
    const typed = e.unkept();
    if (typed != null && typed !== doc) this.#aside(e, typed);
    this.#breakOff(e);
    e.saver.superseded(rev, doc);
    e.holds(rev, doc);
    this.#drawAll(e, true);
  }

  /** A save was answered (the store, after every one, whoever asked for it): every other view of
   * that page draws it. `doc`: the writing as kept. */
  saved(of: PageOf, info: PageInfo, doc: string): void {
    this.#boardsNamed();
    const e = this.#find(of);
    if (!e) return;
    // (While ours is on its way, or while it is being read: looked at once that is answered. Ours
    // is told here first, and is then the last there is.)
    if (!e.loaded || e.sending != null) {
      if (!e.heard || info.rev > e.heard.rev) e.heard = { rev: info.rev, doc };
      return;
    }
    if (info.rev <= e.saver.rev) return;
    e.info = info;
    this.#meanwhile(e, info.rev, doc);
  }

  /** A board's page has its own note now, made by its first words, task or kind: the same page. */
  made(place: number, note: number): void {
    const from = `place:${place}`;
    const to = `note:${note}`;
    const kept = this.#unsaved.get(from);
    if (kept) {
      this.#unsaved.delete(from);
      this.#unsaved.set(to, [...(this.#unsaved.get(to) ?? []), ...kept]);
    }
    const e = this.#entries.get(from);
    if (!e) return;
    this.#entries.delete(from);
    e.of = { note };
    this.#entries.set(to, e);
    this.#same.set(from, to);
  }

  /** These pages were written past the desk (an Undo of the vault's, a kind's list put on its
   * board): the views showing one read it again. */
  wrote(infos: readonly PageInfo[]): void {
    this.#boardsNamed();
    for (const info of infos) {
      const e = this.#find({ note: info.note });
      if (!e || (e.loaded && e.saver.rev === info.rev)) continue;
      e.behind = info.rev;
      void this.#catchUp(e);
    }
  }
  /** Read again what was written past the desk (it couldn't be read: again at the next flush). */
  #catchUp(e: Entry): Promise<void> {
    return this.#inTurn(e, async () => {
      const rev = e.behind;
      if (rev == null) return;
      await this.#again(e, rev);
      // (Written once more meanwhile: that one has its own turn.)
      if (e.behind === rev) e.behind = null;
    }).catch(() => {});
  }
  async #again(e: Entry, rev: number) {
    for (let i = 0; i < 20; i++) {
      await this.#settled(e);
      // (Its own save may have been refused meanwhile, and shown what it holds already.)
      if (e.dead || e.saver.rev === rev) return;
      const at = e.saver.rev;
      const read = await this.#read(e);
      if (e.dead) return;
      // (Saved while it was read: what was read may be the older.)
      if (e.sending != null || e.saver.rev !== at) continue;
      if ((read?.rev ?? 0) !== e.saver.rev) this.#meanwhile(e, read?.rev ?? 0, read?.doc ?? "");
      return;
    }
  }

  // ---- A whole page at once: the board's Undo, a change from outside its editor ----

  #inTurn<T>(e: Entry, act: () => Promise<T>): Promise<T> {
    e.busy++;
    const run = e.turn.then(act, act);
    e.turn = run.catch(() => {});
    return run.finally(() => {
      e.busy--;
      this.#drop(e);
    });
  }
  /** Read, and nothing of it on its way any more. */
  async #settled(e: Entry) {
    if (!e.loaded && !e.dead) await this.#load(e);
    for (let i = 0; i < 20 && !e.dead && e.saver.pending; i++) await e.saver.flush();
  }

  /** `text` shown and saved in the page's place, whatever is typed onto it meanwhile saved after it.
   * Refused: what the door holds is shown instead. Words it took the place of are its caller's. */
  async #whole(e: Entry, text: string, was: string): Promise<SaveAnswer> {
    e.text = text;
    this.#drawAll(e, true);
    let a: SaveAnswer;
    try {
      a = await e.saver.putDoc(text);
    } catch (err) {
      // (Nothing was kept: back as it was, unless someone has typed onto it since.)
      if (!e.dead) this.#unput(e, text, was);
      throw err;
    }
    if (a.ok || e.dead) return a;
    if (a.why === "too-big") {
      this.#unput(e, text, was);
      return a;
    }
    const typed = e.now();
    if (typed !== text) this.#aside(e, typed);
    // (A spell ended meanwhile was of words that aren't in the page.)
    e.dropOwed();
    e.holds(a.saved?.rev ?? 0, a.saved?.doc ?? "");
    if (!a.saved) e.saver.superseded(0, "");
    this.#drawAll(e, true);
    return a;
  }
  #unput(e: Entry, text: string, was: string) {
    const now = e.now();
    if (now !== text) {
      // (It stays as it was written on, then: what it had before and hasn't now is kept aside.)
      const left = onlyIn(parsePage(was), [parsePage(now)]);
      if (left.length) this.#aside(e, JSON.stringify({ ...parsePage(was), content: left }));
      return;
    }
    e.text = was;
    this.#drawAll(e, true);
  }

  /** The whole page put back (the board's Undo or Redo of writing), `from` being the page its step
   * leaves: through the view written in, or the desk's own copy (read for it when no view shows it),
   * and drawn everywhere; tried again once if it was saved meanwhile. Words the page holds that the
   * step has on neither side (typed since, put there by another way) would be nowhere after it: they
   * are kept aside (audit 2, D2). The door's answer. */
  put(of: PageOf, doc: string, from: string): Promise<SaveAnswer> {
    this.#boardsNamed();
    let e = this.#find(of);
    if (!e) this.#entries.set(this.#keyOf(of), (e = this.#make(of)));
    return this.#inTurn(e, () => this.#put(e, doc, from));
  }
  async #put(e: Entry, doc: string, from: string): Promise<SaveAnswer> {
    let a: SaveAnswer = { ok: false, why: "stale", saved: null };
    for (let i = 0; i < 2 && !a.ok && a.why === "stale"; i++) {
      e.dropOwed();
      e.undoing = true;
      await this.#settled(e).finally(() => (e.undoing = false));
      if (e.dead) break;
      const was = e.now();
      const left = onlyIn(parsePage(was), [parsePage(doc), parsePage(from)]);
      const id = left.length ? this.#aside(e, JSON.stringify({ ...parsePage(was), content: left })) : 0;
      // (Nothing was kept: the page is as it was, they are in it; or `#unput` kept them.)
      const still = () => void (id && !e.dead && this.letGo(e.of, id));
      try {
        a = await this.#whole(e, doc, was);
      } catch (err) {
        still();
        throw err;
      }
      if (!a.ok && a.why === "too-big") still();
    }
    return a;
  }

  /** One change to a page from outside its editor (a tick on the Wall, "Sort" in a still list, a
   * line sent to "Added"): `change` gives the new page, or null when there's nothing to do. Through
   * the live editor as one change of its own, else read, changed and saved here, tried again once
   * if it was saved meanwhile. Null: the page isn't on the desk (go through the door). `made`: as the
   * change is made, after the spell of writing it ends has become a step (its own step's place in the
   * list of Undo is taken then). */
  edit(of: PageOf, change: (doc: PageDoc) => PageDoc | null, made?: () => void): Promise<SaveAnswer> | null {
    this.#boardsNamed();
    const e = this.#find(of);
    if (!e) return null;
    return this.#inTurn(e, async () => {
      let a: SaveAnswer = { ok: false, why: "stale", saved: null };
      for (let i = 0; i < 2; i++) {
        await this.#settled(e);
        if (e.dead) return { ok: false, why: "stale", saved: null };
        if (e.newer) return { ok: false, why: "newer", saved: null };
        const unkept = e.unkept();
        const was = e.text;
        const next = change(parsePage(was));
        if (!next) return { ok: true, info: e.info ?? nothingKept(e) };
        const text = JSON.stringify(next);
        e.live?.breakOff?.(was);
        made?.();
        // (Words still to be saved are kept by this very save: their steps come before its own.)
        for (const o of e.owed) o.text = text;
        a = await this.#whole(e, text, was);
        if (a.ok || e.dead || a.why === "too-big") return a;
        // (Words that couldn't be saved before it are in neither page: aside.)
        if (unkept != null) this.#aside(e, unkept);
        if (a.why !== "stale") return a;
      }
      return a;
    });
  }

  /** Everything on screen saved now (`of`: one page's alone); settles once the door has answered. */
  async flush(of?: PageOf): Promise<void> {
    const typed = this.ahead?.(of);
    if (typed) await typed;
    const one = of && this.#find(of);
    await Promise.all(
      (of ? (one ? [one] : []) : [...this.#entries.values()]).map(async (e) => {
        await e.saver.flush();
        if (e.behind != null) await this.#catchUp(e);
        this.#drop(e);
      }),
    );
  }

  /** What is written so far made a step of its own, all of it saved, and what was asked of a page done:
   * before the board's Undo or Redo, and before a note goes with its page. */
  async settle(): Promise<void> {
    const e = this.#live;
    e?.live?.breakOff?.(e.now());
    await Promise.all([...this.#entries.values()].map((x) => x.turn));
    await this.flush();
  }

  /** The notes were put back (a restore): nothing of before is ever sent. A view still there rests
   * and waits: `again` once the notes are read (a board may have another note now, or none). */
  discard(): void {
    const all = [...this.#entries.values()];
    if (this.#live) this.#stopWriting(this.#live);
    this.#entries.clear();
    this.#same.clear();
    this.#entryOf.clear();
    this.#dozing.clear();
    for (const e of all) {
      e.dead = true;
      e.dropOwed();
      e.saver.discard();
      for (const v of e.views.keys()) {
        v.rest();
        this.#waiting.add(v);
      }
      e.views.clear();
    }
  }
  /** The notes are read after a restore: each view that waits shows its page as it is in them. */
  again(): void {
    this.#boardsNamed();
    const all = [...this.#waiting];
    this.#waiting.clear();
    for (const v of all) {
      const of = this.#named.get(v);
      if (!of) continue;
      const e = this.#join(of, v);
      const shown = () => {
        if (this.#entryOf.get(v) !== e) return;
        e.views.set(v, null);
        this.#draw(e, v);
      };
      if (e.loaded) shown();
      else void this.#load(e).then(shown, () => void e.unread.add(v));
    }
  }
  /** Nothing kept aside any more, no view known (tests: each starts with an empty desk). */
  forget(): void {
    for (const e of this.#entries.values()) e.dead = true;
    this.#entries.clear();
    this.#same.clear();
    this.#entryOf.clear();
    this.#waiting.clear();
    this.#unsaved.clear();
    this.#dozing.clear();
    this.#live = null;
  }
}

/** Where a page with nothing kept stands, for an answer that changed nothing. */
const nothingKept = (e: DeskPage): PageInfo => ({ address: "", note: "note" in e.of ? e.of.note : 0, format: FORMAT, rev: e.rev, summary: "", holds: 0, kind: null, krev: 0, details: 0, cover: null });

export const desk = new Desk();
