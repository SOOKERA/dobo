// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall without a mouse (W5): the order Tab walks its things in, what each is called for a
// screen reader, what is said as things move, and a thing's size changed by the keys.
//
// Tab and Shift+Tab walk the things in reading order (wallGeo `readingOrder`: rows of 120 world
// px, left to right), each thing's threads right after it, nearest first in that order. The
// keyboard is on one thing at a time: it is the selection (its outline is the focus ring), and
// the Wall's own stop (WallView) carries its words: its kind ("note", "words", "zone", "picture",
// "thread", said as the role), its name, a visitor's board, the card a Then thread leads to, and
// "Up next" for a card woken by one.
import type { Box } from "./arrange";
import { readingOrder } from "./wallGeo";
import { t, type Key } from "./i18n.svelte";
import { NUDGE_REST } from "./wallNudge";
import { pulledBy } from "./wallWriting";

/** A stop of the walk: a thing (a note's id, or a row's id), or a thread. */
export type Stop<K extends string | number> = { kind: "thing"; key: K } | { kind: "thread"; id: string };

/** The walk: the things in reading order, each one's threads right after it (in the reading order
 * of where they lead; a thread is walked from where it starts only). */
export function walkList<K extends string | number>(things: readonly { key: K; x: number; y: number }[], threads: readonly { id: string; from: K; to: K }[]): Stop<K>[] {
  const order = readingOrder(things.map((x) => ({ id: x.key, x: x.x, y: x.y })));
  const rank = new Map(order.map((k, i) => [k, i]));
  const out = new Map<K, { id: string; to: number }[]>();
  for (const l of threads) {
    if (!rank.has(l.from) || !rank.has(l.to)) continue;
    const list = out.get(l.from) ?? [];
    list.push({ id: l.id, to: rank.get(l.to)! });
    out.set(l.from, list);
  }
  const list: Stop<K>[] = [];
  for (const key of order) {
    list.push({ kind: "thing", key });
    for (const x of (out.get(key) ?? []).sort((a, b) => a.to - b.to || (a.id < b.id ? -1 : 1))) list.push({ kind: "thread", id: x.id });
  }
  return list;
}

/** Where Tab (1) or Shift+Tab (-1) goes from stop `at` of `list` (-1: from no stop, the Wall's
 * own): the next or the one before; from no stop, Tab goes to the first shown (in view: `shown`),
 * else the first; Shift+Tab from no stop leaves the Wall (null). Past either end: null (the
 * caller moves on: to the dock, or back to the Wall's own stop). */
export function walkTo(count: number, at: number, by: 1 | -1, shown?: (i: number) => boolean): number | null {
  if (!count) return null;
  if (at < 0) {
    if (by < 0) return null;
    for (let i = 0; shown && i < count; i++) if (shown(i)) return i;
    return 0;
  }
  const i = at + by;
  return i >= 0 && i < count ? i : null;
}

/** Where the walk starts from (for `walkTo`): from the dock, Shift+Tab goes back to the last
 * thing whatever was selected before (one past the end, so the one before it is the last; audit
 * M3); else from the stop the keyboard is on (`at`). */
export function walkFrom(at: number, count: number, by: 1 | -1, onDock: boolean): number {
  return onDock && by < 0 ? count : at;
}

/** Where the keyboard goes once the keys took things off (Delete): the next stop of the walk
 * still there after `at` (the one the keyboard was on; -1: none, then the first one taken off
 * counts), else the one before it, as lists do; -1: nothing left (the Wall itself). Audit L3. */
export function nextStanding<K extends string | number>(list: readonly Stop<K>[], at: number, gone: (s: Stop<K>) => boolean): number {
  const from = at >= 0 ? at : list.findIndex(gone);
  if (from < 0) return -1;
  for (let i = from + 1; i < list.length; i++) if (!gone(list[i])) return i;
  for (let i = Math.min(from, list.length) - 1; i >= 0; i--) if (!gone(list[i])) return i;
  return -1;
}

/** Which of the Wall's two keyboard stops takes the next step: the other one while one has the
 * keyboard, so each step is a real move of the keyboard a screen reader says with its new kind
 * and name (one stop whose words change is often said with nothing; audit M4); else the one it
 * is. */
export function stopTurn(turn: 0 | 1, onStop: boolean): 0 | 1 {
  return onStop ? ((1 - turn) as 0 | 1) : turn;
}

/** The index of `stop` in the walk (-1: not in it). */
export function stopIndex<K extends string | number>(list: readonly Stop<K>[], stop: Stop<K> | null): number {
  if (!stop) return -1;
  return list.findIndex((s) => (s.kind === "thing" && stop.kind === "thing" ? s.key === stop.key : s.kind === "thread" && stop.kind === "thread" && s.id === stop.id));
}

// ---- What a screen reader hears ----

export type ThingKind = "note" | "words" | "zone" | "picture" | "thread";

/** Each kind's word, said as its role ("Delivery, note"). */
const KIND_WORDS: Record<ThingKind | "wall", Key> = {
  wall: "wall (its role)",
  note: "note (its role)",
  words: "words (its role)",
  zone: "zone (its role)",
  picture: "picture (its role)",
  thread: "thread (its role)",
};
export const kindWord = (k: ThingKind | "wall"): string => t(KIND_WORDS[k]);

/** Words on one line, no longer than a screen reader needs (140 letters). */
export function shortText(text: string, max = 140): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
}

/** A thing's name for a screen reader, with what matters about it on the Wall: a visitor's board,
 * where its Then threads lead, "Up next" when one woke it; a zone's count. */
export function thingLabel(x: { kind: Exclude<ThingKind, "thread">; name: string; from?: readonly string[] | null; leads?: readonly string[]; woken?: boolean; holds?: string }): string {
  const name = x.kind === "zone" ? shortText(x.name) || t("Zone with no name") : shortText(x.name);
  const parts = [name];
  if (x.holds) parts.push(x.holds);
  if (x.from?.length) parts.push(t("visitor from {board}", { board: x.from.join(" › ") }));
  const leads = x.leads ?? [];
  if (leads.length === 1) parts.push(t("leads to {name}", { name: leads[0] }));
  else if (leads.length > 1) parts.push(t("leads to {name} and {n} more", { name: leads[0], n: leads.length - 1 }));
  if (x.woken) parts.push(t("Up next"));
  return parts.filter(Boolean).join(", ");
}

/** A thread's name: where it starts and ends, an arrow or a line, its word, and "Up next" while
 * it wakes the card it leads to. */
export function threadLabel(x: { from: string; to: string; then: boolean; word?: string; waking?: boolean }): string {
  const parts = [t("From {from} to {to}", { from: shortText(x.from, 60), to: shortText(x.to, 60) }), x.then ? t("an arrow (a thread)") : t("just a line (a thread)")];
  if (x.word?.trim()) parts.push(t("its word: {word}", { word: shortText(x.word, 60) }));
  if (x.waking) parts.push(t("Up next"));
  return parts.join(", ");
}

/** What is said as things move by the keys or a drag (politely, once they rest). */
export function movedWords(names: readonly string[]): string {
  if (!names.length) return "";
  return names.length === 1 ? t("{name} moved", { name: shortText(names[0], 60) }) : t("{n} things moved", { n: names.length });
}

// ---- A size changed by the keys ----

/** The sizes a thing keeps to (world px): a note's and words' widths, a zone's box; a picture
 * keeps its shape and is never under 24 px. */
export interface SizeRules {
  kind: Exclude<ThingKind, "thread">;
  min: { w: number; h: number };
  max: { w: number; h: number };
}

/** A box made bigger or smaller by the keys: a note or words, its width only (← narrower, →
 * wider; ↑ / ↓ nothing: what is in it decides; but a note that opens as a page, its height: longer,
 * it shows its writing); a zone, its width (← →) or its height (↑ ↓); a
 * picture, its size with its shape (→ or ↓ bigger, ← or ↑ smaller). Its top-left stays. */
export function keySize(box: Box, dx: number, dy: number, r: SizeRules): Box {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  if (r.kind === "note" && dy && r.max.h > 0) return { ...box, h: pulledBy(box.h, dy, r.min.h) };
  if (r.kind === "note" || r.kind === "words") return { ...box, w: clamp(box.w + dx, r.min.w, r.max.w) };
  if (r.kind === "zone") return { ...box, w: clamp(box.w + dx, r.min.w, r.max.w), h: clamp(box.h + dy, r.min.h, r.max.h) };
  // (A picture: by its longer side, its shape kept.)
  const by = dx || dy;
  if (!by || box.w <= 0 || box.h <= 0) return box;
  const long = Math.max(box.w, box.h);
  const want = clamp(long + by, Math.max(r.min.w, r.min.h), Math.min(r.max.w, r.max.h));
  const k = want / long;
  return { ...box, w: Math.round(box.w * k), h: Math.round(box.h * k) };
}

/** What the keys' sizes need of the Wall: how a thing is drawn at a box, and how its new box is
 * written (ONE step). */
export interface SizeHands<K> {
  show(id: K, box: Box): void;
  /** Drawn as its row has it again (a write refused). */
  back(id: K, from: Box): void;
  write(id: K, from: Box, to: Box): Promise<boolean>;
}

/** Ctrl+arrows on one thing: each press shown at once, the presses of one thing written as ONE
 * step ("Resized") once the keys rest (as the arrows' nudges: wallNudge.ts); another thing, an
 * Undo or a gesture writes what waits first (`commit`). A write refused puts it back as it was. */
export class KeySizes<K> {
  private waiting: { id: K; from: Box; to: Box } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private hands: SizeHands<K>,
    private rest = NUDGE_REST,
  ) {}

  /** Thing `id` (its box now `from`, when nothing waits for it) changed by `step`. */
  add(id: K, from: Box, step: (b: Box) => Box) {
    if (this.waiting && this.waiting.id !== id) void this.commit();
    const w = this.waiting ?? { id, from, to: from };
    const to = step(w.to);
    this.waiting = { ...w, to };
    this.hands.show(id, to);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.commit(), this.rest);
  }

  /** A size waits for thing `id` (drawn at its box, not its row's): null if none. */
  drawn(id: K): Box | null {
    return this.waiting?.id === id ? this.waiting.to : null;
  }

  get pending(): boolean {
    return !!this.waiting;
  }

  /** Writes what waits (ONE step); resolves once it is written or refused. */
  commit(): Promise<void> {
    clearTimeout(this.timer);
    const w = this.waiting;
    if (!w) return this.chain;
    this.waiting = null;
    this.chain = this.chain.then(async () => {
      const same = Math.round(w.to.w) === Math.round(w.from.w) && Math.round(w.to.h) === Math.round(w.from.h);
      const ok = same || (await this.hands.write(w.id, w.from, w.to).catch(() => false));
      if (!ok) this.hands.back(w.id, w.from);
    });
    return this.chain;
  }
}
