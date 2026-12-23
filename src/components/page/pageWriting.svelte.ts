// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What stands between a page's writing on screen (WritingHost) and the desk, wherever the page shows:
// full, beside the board, on a Wall. It reads the page, lets the writing be written in when the desk
// gives it, saves what is typed, draws what another view saved, and makes each spell of writing one
// of the board's steps. One for each view of a page; its props for WritingHost are `props`.
import { desk, parsePage, type DeskPage, type DeskSpot, type DeskView, type PageOf, type Unsaved } from "../../lib/desk.svelte";
import { withKept } from "../../lib/pageLeft";
import { store, type WritingSpell } from "../../lib/store.svelte";
import { ahead } from "../../lib/typedAhead.svelte";
import { emptyPage, loadEditor, withList, type ListSettings, type PageDoc } from "../../lib/writing";
import { knowPictures } from "./pictures";
import { setUpWriting } from "./writingSetup";

/** What it asks of the WritingHost it stands behind. */
export interface Writable {
  take(): string | null;
  replace(text: string, save: boolean): void;
  rest(): void;
  /** The keyboard out of it. */
  blur(): void;
}

export class PageWriting implements DeskView {
  /** Read: the writing can be drawn (`doc`). */
  ready = $state(false);
  /** It couldn't be read: why. */
  failed = $state<string | null>(null);
  /** The page as it was when the writing was entered (null: nothing kept yet). */
  #before: string | null = null;
  /** A spell of writing is under way. */
  #spell = false;
  #gone = false;
  /** Out of sight: what is saved elsewhere meanwhile is drawn once, as it wakes. */
  #asleep = false;
  #missed: string | null = null;
  /** Something went into its editor while it was out of sight (a picture pasted just before). */
  #late = false;
  /** Only to read. */
  #reading = false;

  /** `of`: whose page (a board's may be given its note meanwhile). `host`: the writing, once there. */
  constructor(
    readonly of: () => PageOf,
    readonly where: DeskSpot,
    private readonly host: () => Writable | undefined,
  ) {}

  /** The page as the desk has it. Reactive. */
  get page(): DeskPage | undefined {
    return desk.pageOf(this.of());
  }
  /** Its writing as it is now, for a WritingHost about to be made. */
  doc(): PageDoc {
    this.#missed = null;
    return parsePage(desk.textFor(this));
  }
  /** "Not saved": what was typed and isn't in the page, to copy or put back. Reactive. */
  get unsaved(): Unsaved[] {
    return [...desk.unsavedOf(this.of())];
  }
  forget(id: number) {
    desk.letGo(this.of(), id);
  }
  /** Put back in the page, at its end: what it doesn't have of it, as one step. Its Undo has it wait
   * under "Not saved" again. Fails when it can't be saved (it waits there still). */
  putBack(u: Unsaved): Promise<void> {
    return store.writingPlaced((step, here) => this.#putBack(u, step, here));
  }
  async #putBack(u: Unsaved, writingStep: (spell: WritingSpell) => void, here: () => void): Promise<void> {
    let [before, after] = ["", ""];
    const a = await desk.edit(
      this.of(),
      (doc) => {
        const next = withKept(doc, parsePage(u.text));
        [before, after] = [JSON.stringify(doc), next ? JSON.stringify(next) : ""];
        return next;
      },
      here,
    );
    if (!a?.ok) throw a?.why ?? "gone";
    if (after) writingStep({ note: a.info.note, before, after, aside: u });
    this.forget(u.id);
  }

  /** It shows (in an effect, never as it is made): the page is read. The function returned: it goes;
   * call it while its writing is still there. */
  open(): () => Promise<void> {
    setUpWriting();
    const { page, leave } = desk.show(this.of(), this);
    void page
      .then((text) => knowPictures(parsePage(text)))
      .catch((e) => void (this.failed = String(e)))
      .then(() => {
        if (!this.#gone) this.ready = true;
      });
    return () => {
      this.#asleep = false;
      this.#lateIn();
      this.#gone = true;
      return leave();
    };
  }

  // ---- Out of sight, or only to read: it writes nothing ----
  get idle(): boolean {
    return this.#asleep || this.#reading;
  }
  /** It goes out of sight (a page or Recent over it): its words are taken and saved, the page free to be
   * written in elsewhere. Its editor waits as it is. */
  sleep() {
    if (this.#asleep) return;
    this.#giveUp();
    this.#asleep = true;
  }
  /** It shows again: drawn as the page is now. */
  wake() {
    this.#asleep = false;
    this.#lateIn();
    const text = this.#missed;
    this.#missed = null;
    if (text != null) this.draw(text);
  }
  /** Only to read from now on, or not: said while its writing is still there. */
  set reading(yes: boolean) {
    if (yes && !this.#reading) this.#giveUp();
    this.#reading = yes;
  }
  #giveUp() {
    this.host()?.blur();
    this.#endSpell();
    desk.doze(this);
  }
  /** What went into its editor meanwhile: in the page now, or kept aside when that has changed since. */
  #lateIn() {
    if (!this.#late) return;
    this.#late = false;
    const of = this.of();
    const text = this.take();
    const was = desk.textOf(of);
    if (text == null || was == null || text === was) return;
    if (this.#missed == null) void desk.write(of, this);
    if (!desk.holds(this)) return desk.keepAside(of, text);
    desk.changed(of);
    this.#step(was || null, text);
  }

  // ---- The desk's side ----
  draw(text: string) {
    this.failed = null;
    // (Changed by another way in the middle of a spell: the rest of it starts from there.)
    if (this.#spell) this.#before = text || null;
    if (this.#asleep) return void (this.#missed = text);
    const shown = text || JSON.stringify(emptyPage());
    // (Not made yet: it is made from the desk's words as they are then, `doc`.)
    this.host()?.replace(shown, false);
  }
  take(): string | null {
    return this.host()?.take() ?? null;
  }
  rest() {
    this.host()?.rest();
  }
  breakOff(at: string) {
    if (!this.#spell) return;
    this.#step(this.#before, at);
    this.#before = at || null;
  }
  /** One of the board's steps once its words are saved, whenever that is (audit 2, D4), at its place
   * in the list of Undo from now: before what is done meanwhile. */
  #step(before: string | null, after: string) {
    if (!after || after === before) return;
    const place = store.takePlace();
    const step = (note: number, only = after) => (only && only !== before ? store.writingStep({ note, before, after: only }, place) : store.givePlaceUp(place));
    desk.onceSaved(this.of(), step, after, () => store.givePlaceUp(place));
  }

  // ---- The writing's side ----
  /** Asked before its editor comes: the view written in until now rests first. (The editor's file is
   * here by then: between the two, nothing else can be given the page.) */
  onWrite = async (): Promise<boolean> => {
    await loadEditor();
    // (A word being composed is finished where it is typed first: so nothing is waited for after this.)
    if (ahead.isFor(this.of())) await ahead.quiet();
    return !this.#gone && desk.write(this.of(), this);
  };
  /** The page is still this view's as its editor comes (it may have gone out of sight in between). */
  onMine = (): boolean => desk.holds(this);
  /** No editor came after all, though the page was given for it. */
  onNoEditor = () => desk.doze(this);
  onChange = () => {
    if (this.idle) return void (this.#late = true);
    if (!desk.holds(this)) void desk.write(this.of(), this);
    desk.changed(this.of());
  };
  onSpellStart = () => {
    if (this.idle) return;
    // (Another view was given the page as this editor came: the keyboard is here now.)
    if (!desk.holds(this)) void desk.write(this.of(), this);
    this.#before = desk.textOf(this.of()) || null;
    this.#spell = true;
  };
  /** The spell so far is saved, and one of the board's steps, "Writing": Undo puts back the page as it
   * was entered, Redo as it was left. The page as saved then (null: nothing kept). */
  onSpellEnd = async (): Promise<string | null> => {
    const p = this.page;
    this.#endSpell();
    if (!p) return null;
    await desk.flush(this.of());
    return p.rev > 0 ? p.doc : null;
  };
  #endSpell() {
    if (!this.#spell) return;
    this.#spell = false;
    this.#step(this.#before, desk.textOf(this.of()) ?? "");
  }
  onSaveNow = async (): Promise<void> => {
    const p = this.page;
    if (!p) throw new Error("no page");
    await desk.flush(this.of());
    const tr = p.trouble;
    if (tr) throw tr.why === "error" ? tr.error : tr.why;
  };
  onLeave = () => void desk.flush(this.of());
  /** A list's settings changed on the still page ("Sort"): kept through the desk, every view of the page
   * drawn again, and one of the board's steps. (Open to write, it is the editor's own step.) */
  onList = (id: string, patch: Partial<ListSettings>): Promise<void> =>
    store.writingPlaced(async (writingStep, here) => {
      let [before, after] = ["", ""];
      const a = await desk.edit(
        this.of(),
        (doc) => {
          const next = withList(doc, id, patch);
          [before, after] = [JSON.stringify(doc), next ? JSON.stringify(next) : ""];
          return next;
        },
        here,
      );
      if (a?.ok && after && after !== before) writingStep({ note: a.info.note, before, after });
    });

  /** Its part of WritingHost's props. */
  readonly props = ((me: PageWriting) => ({
    onWrite: me.onWrite,
    onMine: me.onMine,
    onNoEditor: me.onNoEditor,
    onChange: me.onChange,
    onSpellStart: me.onSpellStart,
    onSpellEnd: me.onSpellEnd,
    onSaveNow: me.onSaveNow,
    onLeave: me.onLeave,
    onList: (id: string, patch: Partial<ListSettings>) => void me.onList(id, patch),
    get spot(): DeskSpot {
      return me.where;
    },
  }))(this);
}
