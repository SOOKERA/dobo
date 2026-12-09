// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Undo and redo (Ctrl+Z / Ctrl+Y): each change records how to take it back and how to do it
// again. A new change after an undo drops what could be redone.

export interface Step {
  /** What the change was; a function when its words are worked out as they're shown (in the
   * language of that moment), a key otherwise. */
  label: string | (() => string);
  undo: () => Promise<void> | void;
  redo: () => Promise<void> | void;
}

/** Thrown by a step made of several changes (store.putItems) whose undo or redo could do only
 * some of them: `reason`, the first refusal; `some`, whether any of them was done. The step is kept
 * then (it can still be redone, or undone, whichever was half done), and it goes on to the caller
 * (store.undo says which). None of it done: kept to be tried once more; failing again at once, it
 * goes, as a step that fails whole does (Ctrl+Z never stuck on it, the older steps out of reach). */
export class KeptStep extends Error {
  /** Set by History: changes made while it ran were recorded after it (`held`), so its way back
   * is under them in Undo, not next in Redo (`keep`). */
  behind = false;

  constructor(
    readonly reason: unknown,
    readonly some: boolean,
  ) {
    super(String(reason));
  }
}

export class History {
  private past: Step[] = [];
  private future: Step[] = [];
  /** What recording the last step let go of (the steps that could be redone, the oldest step
   * over the limit): forgetting that step at once gives them back. */
  private dropped: { step: Step; future: Step[]; shifted: Step | null } | null = null;
  private busy = false;
  /** Changes made while an undo or redo ran (a tick, a line typed while a note's card was still
   * leaving): recorded once it is done, as any new change is (what could be redone goes). Never
   * dropped: the next Ctrl+Z would take back the step before them. (An undo's own writes record
   * nothing: they are saved without a label.) App audit data M1. */
  private held: Step[] = [];
  /** The step none of whose changes could be done the last time it was tried (`KeptStep`). */
  private retried: Step | null = null;
  /** Undo and redo run one after another: a second Ctrl+Z pressed while the first one's card is
   * still leaving waits for it (two at once would each read the board halfway through the other). */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private limit = 100) {}

  /** Records a change (made while undoing or redoing: once that is done, `held`). */
  record(step: Step) {
    if (this.busy) {
      this.held.push(step);
      return;
    }
    this.past.push(step);
    const shifted = this.past.length > this.limit ? (this.past.shift() ?? null) : null;
    this.dropped = { step, future: this.future, shifted };
    this.future = [];
    this.retried = null;
  }

  /** Forgets everything (the notes were replaced, e.g. by restoring a backup: the recorded
   * steps would write old versions over them). */
  clear() {
    this.past = [];
    this.future = [];
    this.held = [];
    this.dropped = null;
    this.retried = null;
  }

  /** Forgets one change as if it never was (a new note left empty and taken away again with
   * Esc: nothing to undo or redo). When it is still the last change, what recording it let go of
   * comes back (what could be redone, the oldest step). True when it was there to forget. */
  forget(step: Step): boolean {
    const h = this.held.indexOf(step);
    if (h >= 0) {
      this.held.splice(h, 1);
      return true;
    }
    const i = this.past.lastIndexOf(step);
    if (i < 0) return false;
    this.past.splice(i, 1);
    const d = this.dropped;
    if (d?.step === step && i === this.past.length && !this.future.length) {
      this.future = d.future;
      if (d.shifted) this.past.unshift(d.shifted);
    }
    if (d?.step === step) this.dropped = null;
    return true;
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  /** Takes back the last change; returns its label, or null when there is nothing to undo. */
  undo(): Promise<Step["label"] | null> {
    return this.inTurn(() => this.undoNow());
  }

  redo(): Promise<Step["label"] | null> {
    return this.inTurn(() => this.redoNow());
  }

  private async undoNow(): Promise<Step["label"] | null> {
    const s = this.past.pop();
    if (!s) return null;
    this.busy = true;
    try {
      await s.undo();
      this.retried = null;
      this.future.push(s);
    } catch (e) {
      // (Some of it undone: it can be redone. None of it: it can still be undone, once.)
      this.keep(e, s, this.future, this.past);
      throw e;
    } finally {
      this.done();
    }
    return s.label;
  }

  private async redoNow(): Promise<Step["label"] | null> {
    const s = this.future.pop();
    if (!s) return null;
    this.busy = true;
    try {
      await s.redo();
      this.retried = null;
      this.past.push(s);
    } catch (e) {
      this.keep(e, s, this.past, this.future);
      throw e;
    } finally {
      this.done();
    }
    return s.label;
  }

  /** An undo or redo over: the changes made meanwhile recorded now, after it (`held`). */
  private done() {
    this.busy = false;
    for (const s of this.held.splice(0)) this.record(s);
  }

  /** Where a step that failed goes (`KeptStep`): some of it done, to `done` (the other way);
   * none of it, back to `from` the first time, gone the second time in a row. Some of it done
   * while changes were made meanwhile (`held`): under them in `past` (they empty what could be
   * redone), its Undo run again after theirs, which writes only what is still as it left it
   * (`withFields`). Fix audit data L2. */
  private keep(e: unknown, s: Step, done: Step[], from: Step[]) {
    const again = this.retried === s;
    this.retried = null;
    if (!(e instanceof KeptStep)) return;
    if (e.some && this.held.length) {
      e.behind = true;
      this.past.push(s);
    } else if (e.some) done.push(s);
    else if (!again) {
      from.push(s);
      this.retried = s;
    }
  }
}

/** The fields a change made (`from` → `to`), compared by value. */
export function changedKeys<T extends object>(from: T, to: T): (keyof T)[] {
  const keys = new Set([...Object.keys(from), ...Object.keys(to)] as (keyof T)[]);
  return [...keys].filter((k) => JSON.stringify(from[k] ?? null) !== JSON.stringify(to[k] ?? null));
}

/** What an undo (or redo) writes: the thing as it is `now`, with only the fields its change made
 * taken from `want`. Whatever changed meanwhile without a step of its own (a reminder answered
 * "Done" from its notification, a link's preview arriving, a note unfolded by a ringing task)
 * stays as it is now, never written back over. */
export function withFields<T extends object>(now: T, want: T, keys: (keyof T)[]): T {
  const out = { ...now };
  for (const k of keys) out[k] = want[k];
  return out;
}
