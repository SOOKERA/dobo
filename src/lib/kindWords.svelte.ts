// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What the pieces of "This is a…" share (components/kinds): the types of detail, named; the word that
// opens a thing's card; a thing just given a kind, whose first detail is then ready to type.
import { kindsUi, under } from "./kindsUi.svelte";
import { noteOfRef } from "./kinds.svelte";
import { store } from "./store.svelte";
import type { Key } from "./i18n.svelte";
import type { Cell, FieldType, Ref, ThingField } from "./types";

// ---- The types of detail ----

/** Those one can ask for, in the order they are offered. */
export const FIELD_TYPES = ["text", "number", "date", "choice", "tick", "web", "link", "calc"] as const;
export type AskedType = (typeof FIELD_TYPES)[number];
const TYPE_WORDS: Readonly<Record<FieldType, Key>> = {
  text: "Text",
  number: "Number (detail)",
  date: "Date (detail)",
  choice: "Choice",
  tick: "Tick (detail)",
  web: "Web address",
  link: "Link",
  back: "Link",
  calc: "Calculation",
};
export const typeWord = (f: FieldType): Key => TYPE_WORDS[f] ?? "Text";
/** A unit as it is written after a number: « 12 % », "12%"; a space before any other ("12 kg"). */
export function unitAfter(typed: string, lang: "en" | "fr"): string {
  const u = typed.trim();
  return !u ? "" : u.startsWith("°") || (u === "%" && lang === "en") ? u : ` ${u}`;
}
/** Types one can be changed into another without its values losing their sense (a link and a calculation are
 * made as they are). */
export const changesType = (f: Pick<ThingField, "type">): boolean => f.type !== "link" && f.type !== "back" && f.type !== "calc";

// ---- The word that opens a thing's card ----

/** How long the pointer rests on a word before its card comes: passing by does nothing. */
const REST_MS = 320;
const sameOne = (a: Ref, b: Ref) => noteOfRef(a) === noteOfRef(b) && (noteOfRef(a) != null || JSON.stringify(a) === JSON.stringify(b));
export const cardOpenFor = (of: Ref): boolean => kindsUi.card != null && sameOne(kindsUi.card.of, of);

/** A word (or a chip) that opens a thing's card: pointed at (`hover`, with a mouse), clicked or tapped, or
 * Enter. Clicked again, it closes. `data-word-card` is how the card knows its word. */
export function wordCard(node: HTMLElement, opts: { of: Ref; hover?: boolean }) {
  let o = opts;
  let rest: ReturnType<typeof setTimeout> | undefined;
  const open = (how: { hover?: boolean; keys?: boolean }) => {
    kindsUi.pick = kindsUi.change = null;
    kindsUi.card = { of: o.of, at: under(node), ...how };
  };
  const enter = (e: PointerEvent) => {
    if (!o.hover || e.pointerType !== "mouse" || e.buttons) return;
    clearTimeout(rest);
    rest = setTimeout(() => {
      if (!node.isConnected || kindsUi.card || kindsUi.pick || kindsUi.change || kindsUi.calc || store.over) return;
      open({ hover: true });
    }, REST_MS);
  };
  const leave = () => clearTimeout(rest);
  const click = (e: MouseEvent) => {
    clearTimeout(rest);
    e.stopPropagation();
    const now = kindsUi.card;
    if (now && sameOne(now.of, o.of)) {
      // (It came by itself: it stays now. The same one, so nothing moves.)
      if (now.hover) now.hover = false;
      else kindsUi.card = null;
      return;
    }
    open({ keys: e.detail === 0 });
  };
  const key = (e: KeyboardEvent) => {
    if ((e.key !== "Enter" && e.key !== " ") || e.ctrlKey || e.altKey || e.metaKey) return;
    if (node.tagName === "BUTTON") return;
    e.preventDefault();
    e.stopPropagation();
    if (cardOpenFor(o.of)) kindsUi.card = null;
    else open({ keys: true });
  };
  node.dataset.wordCard = "";
  node.addEventListener("pointerenter", enter);
  node.addEventListener("pointerleave", leave);
  node.addEventListener("pointerdown", leave);
  node.addEventListener("click", click);
  node.addEventListener("keydown", key);
  return {
    update(next: typeof opts) {
      o = next;
    },
    destroy() {
      clearTimeout(rest);
      node.removeEventListener("pointerenter", enter);
      node.removeEventListener("pointerleave", leave);
      node.removeEventListener("pointerdown", leave);
      node.removeEventListener("click", click);
      node.removeEventListener("keydown", key);
    },
  };
}

// ---- Just given ----

class Fresh {
  /** The note just told what it is: its page, if it is open, opens its first detail to type in. */
  note = $state<number | null>(null);
  #over: ReturnType<typeof setTimeout> | undefined;
  given(of: Ref): void {
    this.note = noteOfRef(of);
    clearTimeout(this.#over);
    // (No page of it open: forgotten, never opened later by surprise.)
    this.#over = setTimeout(() => (this.note = null), 900);
  }
}
export const fresh = new Fresh();

// ---- A thing's details, as they were last seen ----
// (Read as a page or a card opens, in a moment or two: what was there the last time shows meanwhile, so
// nothing comes in after the rest, nothing moves.)
const seen = new Map<string, Readonly<Record<string, Cell>>>();
export const seenCells = (of: Ref): Readonly<Record<string, Cell>> | undefined => seen.get(store.thingOf(of)?.address ?? "");
/** A thing about to be opened (its card pointed at): its details read, so that its page has them, and their
 * height, from its first moment. */
export async function warmCells(note: number): Promise<void> {
  const of = { note };
  if (!store.pageOf({ id: note })?.details || seenCells(of) !== undefined) return;
  const row = await store.backend.detailsOf(of).catch(() => undefined);
  if (row && seenCells(of) === undefined) sawCells(of, row.cells ?? {});
}
export function sawCells(of: Ref, cells: Readonly<Record<string, Cell>>): void {
  const at = store.thingOf(of)?.address;
  if (!at) return;
  seen.delete(at);
  seen.set(at, cells);
  if (seen.size > 300) seen.delete(seen.keys().next().value!);
}
