// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The arrows' nudges on the Wall (W1b, its fix round: audit M1, M2, M3). Each nudge is shown at
// once; the nudges of one selection are written as ONE Undo step once the arrows rest. A nudge is
// never written twice nor lost:
// - the nudges waiting are taken out of the waiting total as their write is sent, so a nudge made
//   while that write is on its way starts a total of its own (M1);
// - another selection, a drag, a width gesture, an Undo or a Redo writes what waits first (M2,
//   M3: `commit`, awaited), so a nudge always moves the notes it was made on and is in the
//   history before Undo looks at it;
// - a write refused puts its cards back (the rest still shown where they are going).
// Pure of the page: the Wall gives how a card is drawn moved and how a move is written.

/** How long the arrows rest before their nudges are written (ms). */
export const NUDGE_REST = 450;
/** How long a nudge waits while its arrow is still held down (ms): past the longest delay Windows
 * leaves before a held key repeats (1 s; 500 ms by default), so a held arrow's first nudge and its
 * repeats are ONE step. Bounded, so a key-up never seen can't keep a nudge from being written. */
export const HELD_REST = 1200;

/** What is nudged is named by a key: a note's id, or a words or zone row's id (W2a). */
export interface NudgeHands<K = number> {
  /** Draws card `id` moved by (dx, dy) world px from its spot as the wall store has it now
   * (`offset(id)`: drawn again whenever that changes, a write answered included). */
  show(id: K, dx: number, dy: number): void;
  /** Writes `ids` moved by (dx, dy) as ONE Undo step; whether it was written. */
  write(ids: ReadonlySet<K>, dx: number, dy: number): Promise<boolean>;
  /** Once a write is answered: the cards drawn again from their new spots (the page's next tick). */
  drawn?(): Promise<void>;
}

interface Nudge<K> {
  ids: ReadonlySet<K>;
  dx: number;
  dy: number;
}

const same = <K>(a: ReadonlySet<K>, b: ReadonlySet<K>) => a.size === b.size && [...a].every((id) => b.has(id));

export class Nudges<K = number> {
  /** The nudges waiting to be written (one selection's). */
  private waiting: Nudge<K> | null = null;
  /** Those sent, not answered yet (the cards are drawn with them until their spots are). */
  private flying: Nudge<K>[] = [];
  /** The writes, one after another. */
  private chain: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The arrow that made the last nudge is still held down (`hold`). */
  private held = false;

  constructor(
    private hands: NudgeHands<K>,
    private rest = NUDGE_REST,
    private heldRest = HELD_REST,
  ) {}

  /** The arrow is held down (true) or let go (false): while it is, what waits is written only after
   * `heldRest` (its repeats come before then and go on with it); let go, after the usual rest. */
  hold(on: boolean) {
    if (this.held === on) return;
    this.held = on;
    if (this.waiting) this.wait();
  }

  private wait() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.commit(), this.held ? this.heldRest : this.rest);
  }

  /** Nudges `selected` by (dx, dy): shown now, written once the arrows rest. Nudges of another
   * selection still waiting are written first, as they were. */
  add(selected: ReadonlySet<K>, dx: number, dy: number) {
    if (this.waiting && !same(this.waiting.ids, selected)) void this.commit();
    const w = this.waiting ?? { ids: new Set(selected), dx: 0, dy: 0 };
    this.waiting = { ids: w.ids, dx: w.dx + dx, dy: w.dy + dy };
    this.draw(w.ids);
    this.wait();
  }

  /** Nudges wait to be written (a burst goes on: what it carries stays as it started). */
  get pending(): boolean {
    return !!this.waiting;
  }

  /** Something waits or is on its way. */
  get busy(): boolean {
    return !!this.waiting || this.flying.length > 0;
  }

  /** How far card `id` is drawn from its spot by the nudges not in its spot yet. */
  offset(id: K): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (const n of this.waiting ? [...this.flying, this.waiting] : this.flying)
      if (n.ids.has(id)) {
        x += n.dx;
        y += n.dy;
      }
    return { x, y };
  }

  /** Writes what waits now (one step); resolves once every nudge made so far is written (or
   * refused). */
  commit(): Promise<void> {
    clearTimeout(this.timer);
    const n = this.waiting;
    if (!n) return this.chain;
    this.waiting = null;
    this.flying = [...this.flying, n];
    this.chain = this.chain.then(async () => {
      const ok = await this.hands.write(n.ids, n.dx, n.dy).catch(() => false);
      // (Answered: written, its spots hold it; refused, its cards go back. Either way it is no
      // longer drawn on top of them.)
      this.flying = this.flying.filter((f) => f !== n);
      await this.hands.drawn?.();
      this.draw(n.ids);
    });
    return this.chain;
  }

  /** The spots changed under nudges not in them yet (a drop's write answered after an arrow was
   * pressed, a width's, any other): the page has drawn their cards at their spots alone, so they
   * are drawn again where their nudges take them. Nothing nudged: nothing. */
  redraw() {
    for (const n of this.waiting ? [...this.flying, this.waiting] : this.flying) this.draw(n.ids);
  }

  /** The cards of `ids` drawn where their nudges take them. */
  private draw(ids: Iterable<K>) {
    for (const id of ids) {
      const o = this.offset(id);
      this.hands.show(id, o.x, o.y);
    }
  }
}
