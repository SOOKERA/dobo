// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// One page's saving (step B, B3), whoever shows the page: the desk keeps one for each page on
// screen (desk.svelte.ts).
import type { SaveAnswer } from "./types";

// ---- Saving a page: at each pause, and at once when asked (B3) ----

/** The door (the store's `savePage`, Rust's pages.rs `save`). */
export type SaveDoor = (note: number, baseRev: number, doc: string) => Promise<SaveAnswer>;

/** Why the last save didn't keep what's on screen (null: all kept). */
export type SaveTrouble =
  | null
  /** The door refused it: saved meanwhile elsewhere (a restore), a newer Dobo's page, its note
   * gone. What was typed is kept aside (`unsaved`), the page shows what is saved. */
  | { why: "stale" | "newer" | "gone"; unsaved: string }
  /** Over 4 MB: kept on screen, saved again at the next change. */
  | { why: "too-big" }
  /** It failed (a disk full, say): kept on screen, saved again at the next change. */
  | { why: "error"; error: string };

/** One page's saving: a change is saved at the next 400 ms pause, a flush saves at once (what's on
 * screen taken in the same moment), one save at a time, each at the revision the last one gave,
 * through the door. A refusal never loses what was typed: it's handed to `refused` (the page then
 * shows what is saved, and keeps what was typed under "Not saved"). */
export class PageSaver {
  /** The revision the next save is based on (0: nothing kept yet). */
  rev: number;
  /** The writing as last kept (or read), as text: the same again isn't saved. */
  saved: string;
  trouble = $state<SaveTrouble>(null);
  /** A save is being answered. */
  #running: Promise<void> | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #stopped = false;
  /** The notes under the page were put back (a restore): nothing more is ever sent. */
  #discarded = false;
  /** Refusals so far: a save taken before one, waiting its turn, is already in what it kept aside. */
  #refusals = 0;
  /** Whole pages asked for and not answered yet (`putDoc`). */
  #puts = 0;
  /** What was on screen when last taken (a later take holds all an earlier one did, and more). */
  #latest: string | null = null;

  constructor(
    readonly note: number,
    base: { rev: number; doc: string },
    private readonly door: SaveDoor,
    /** What's on screen now, as text (null: nothing to save: read only, or not drawn yet). */
    private readonly take: () => string | null,
    /** Refused by the door: what it holds now (null when nothing), and what was typed. */
    private readonly refused: (answer: Extract<SaveAnswer, { ok: false }>, unsaved: string) => void,
    readonly pause = 400,
  ) {
    this.rev = base.rev;
    this.saved = base.doc;
  }

  /** The writing changed: saved at the next pause. */
  changed() {
    if (this.#stopped) return;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.flush();
    }, this.pause);
  }

  /** Whether something on screen isn't kept yet (a pause still to come, or a save under way). */
  get pending(): boolean {
    return !!this.#timer || !!this.#running;
  }

  /** Saved now: what's on screen is taken in this same moment; settles once the door answered. */
  flush(): Promise<void> {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    let doc = this.take();
    if (doc != null) this.#latest = doc;
    const before = this.#running;
    const seen = this.#refusals;
    const run = (async () => {
      if (before) await before.catch(() => {});
      // (Refused meanwhile: what was on screen then, this with it, waits under "Not saved"; sent
      // now it would write over what the door holds. Audit D7.)
      if (this.#refusals !== seen) return;
      // (The notes put back meanwhile (a restore): what it holds is of the notes before, never
      // sent into the ones put back. Audit-b recheck R3.)
      if (this.#discarded) return;
      // (Written back to what was saved before the save under way: nothing to save then, and something
      // now that one is kept. Never the page an Undo is putting there: that is its own save.)
      if (doc == null && before && !this.#puts) {
        doc = this.take();
        if (doc != null) this.#latest = doc;
      }
      if (doc == null || doc === this.saved) return;
      await this.#send(doc);
    })();
    const mine = run.finally(() => {
      if (this.#running === mine) this.#running = null;
    });
    this.#running = mine;
    return mine;
  }

  /** `doc` saved now in the page's place (the board's Undo or Redo of a spell of writing put it
   * back), after any save under way and before any to come, at the revision the last one gave:
   * a keystroke meanwhile never races it at the same revision (audit D16). Gives the door's
   * answer; what it holds afterwards is what the next save builds on. */
  putDoc(doc: string): Promise<SaveAnswer> {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    const before = this.#running;
    this.#puts++;
    const run = (async () => {
      if (before) await before.catch(() => {});
      // (After a restore: never sent, as a refusal with nothing kept here. Audit-b recheck R3.)
      if (this.#discarded) return { ok: false, why: "stale", saved: null } as SaveAnswer;
      // (Failed, the page stays as it was: a save taken while it was on its way took the page put
      // back, which the desk takes off the screen again; sent after it, it would write it all the same.)
      const a = await this.door(this.note, this.rev, doc).catch((e: unknown) => {
        this.#refusals++;
        throw e;
      });
      if (a.ok) {
        this.rev = a.info.rev;
        this.saved = doc;
        if (this.trouble) this.trouble = null;
      } else {
        // (A pause waiting its turn behind it was of a page that isn't there: whoever asked for
        // this keeps its words aside. Sent, it would write over what the door holds.)
        // (Too big, nothing has moved: never on to a revision whose words weren't seen.)
        if (a.why !== "too-big") {
          this.#refusals++;
          if (a.saved) this.reset(a.saved.rev, a.saved.doc);
          else if (a.why === "stale") this.reset(0, "");
        }
      }
      return a;
    })();
    const mine: Promise<void> = run.then(
      () => {},
      () => {},
    );
    void mine.finally(() => {
      this.#puts--;
      if (this.#running === mine) this.#running = null;
    });
    this.#running = mine;
    return run;
  }

  /** The notes under the page were put back (a restore, Rust's "restored"): no more pauses, and
   * nothing taken before it and still waiting its turn is sent (audit-b recheck R3). */
  discard() {
    this.#discarded = true;
    this.stop();
  }

  /** No more pauses (the page closed: its last flush already took what was there). */
  stop() {
    this.#stopped = true;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }

  /** The page now holds `doc` at `rev` (shown after a refusal, or put back by Undo). */
  reset(rev: number, doc: string) {
    this.rev = rev;
    this.saved = doc;
  }

  /** Saved meanwhile by another way: `doc` at `rev` is what the page holds now. A save taken before
   * this and still waiting its turn isn't sent (what it held has been kept aside). */
  superseded(rev: number, doc: string) {
    this.#refusals++;
    this.#latest = null;
    this.reset(rev, doc);
  }

  async #send(doc: string) {
    let a: SaveAnswer;
    try {
      a = await this.door(this.note, this.rev, doc);
    } catch (e) {
      this.trouble = { why: "error", error: String(e) };
      return;
    }
    if (a.ok) {
      this.rev = a.info.rev;
      this.saved = doc;
      if (this.trouble) this.trouble = null;
      return;
    }
    if (a.why === "too-big") {
      this.trouble = { why: "too-big" };
      return;
    }
    // (What the door holds now is what the next save builds on: nothing at all, a restore having
    // brought back a time before this page was written, is a page to write from its start, never
    // the same refusal again at each pause. Audit D2.)
    if (a.saved) this.reset(a.saved.rev, a.saved.doc);
    else this.reset(0, "");
    // (Handed over: the latest taken, words typed while it was on its way with it. Audit D7.)
    const typed = this.#latest ?? doc;
    this.#refusals++;
    this.trouble = { why: a.why, unsaved: typed };
    this.refused(a, typed);
  }
}
