// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What opens over the board about what things are: the word's card, "This is a…", "Change…", a
// calculation being made. Asked from anywhere (a note's card, a page, a menu, a list's column) and drawn
// in one place, by components/kinds/ThingCard.svelte, which App mounts once. One of each at a time; a
// view coming over the board closes them all.
import type { Ref } from "./types";

/** Where something opens on the window (px): under its word, or over it when there is more room there.
 * `top`: the word's own top (a pointer's: none). */
export interface At {
  x: number;
  y: number;
  top?: number;
}
/** Under an element. */
export const under = (el: Element): At => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.bottom + 4, top: r.top };
};

/** The keyboard back on the word something was asked from; that one gone meanwhile (its card closed, the word
 * another by now), on what is there in its place. */
export function backTo(was: HTMLElement | null, at: At): void {
  if (was?.isConnected && was !== document.body) return was.focus({ preventScroll: true });
  const under = document.elementFromPoint(at.x + 6, ((at.top ?? at.y) + at.y) / 2);
  const word = under?.closest("button, a, [role=button][tabindex]") ?? under?.closest('[role="grid"], [tabindex="0"]');
  (word as HTMLElement | null | undefined)?.focus({ preventScroll: true });
}

/** A thing's card: its details, "Open", its kind's board, "Change…" (4-symbol). */
export interface CardAsk {
  of: Ref;
  at: At;
  /** Only pointed at: it goes as the pointer leaves it and its word. Clicked, tapped or asked by a key:
   * it stays until it is closed. */
  hover?: boolean;
  /** Asked by a key: the keyboard goes into it. */
  keys?: boolean;
}
/** "This is a…" (4-type): a name that finds a kind, or makes one. */
export interface PickAsk {
  of: Ref;
  at: At;
  /** What lets go of something held for as long as it is open, run once it closes (the room under the
   * notes the menu it took the place of was given: NoteMenu; as placeUi's picker). */
  keep?: () => void;
}
/** "Change…": a kind's name, symbol and details; opened on one of them, or on one being added. */
export interface ChangeAsk {
  kind: string;
  at: At;
  field?: string | "new";
  /** The name of one being added, come back from its calculation. */
  name?: string;
  /** The thing it was asked from: "Another", "None" are its own. */
  of?: Ref;
}
/** A calculation made or changed (5-cross, 5-sums). */
export interface CalcAsk {
  kind: string;
  /** The detail it is (null: one being made, called `name`). */
  field: string | null;
  name?: string;
  at: At;
  /** The line its result is tried on (its address); left out, the first one by name. */
  row?: string;
}

class KindsUi {
  /** Calculations left in the middle (CalcMaker), by what they are: there again the next time they are asked. */
  readonly begun = new Map<string, unknown>();
  card = $state.raw<CardAsk | null>(null);
  pick = $state.raw<PickAsk | null>(null);
  change = $state.raw<ChangeAsk | null>(null);
  calc = $state.raw<CalcAsk | null>(null);

  /** "This is a…" asked: the word's card gives way to it. */
  askKind(of: Ref, at: At, keep?: () => void): void {
    this.card = null;
    this.pick = keep ? { of, at, keep } : { of, at };
  }
  /** One of them is open. */
  get over(): boolean {
    return !!(this.card || this.pick || this.change || this.calc);
  }
  close(): void {
    this.card = this.pick = this.change = this.calc = null;
  }
}
export const kindsUi = new KindsUi();
