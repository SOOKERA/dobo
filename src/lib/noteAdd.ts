// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Writing a task and its steps without leaving the keyboard. Ctrl+Enter changes level: in a note's
// "+ Add" it adds the task and opens its first step; in a step it adds the step and opens "+ Add"
// for the next task. Enter stays at the same level; on an empty step, it goes back to the tasks too.
// The note gives its lines the way back here (a context: NoteCard to ItemRow); the way to a task's
// steps is asked of its line (rightclick.svelte.ts `askSteps`).

import { keptChanged, keptSteps } from "./keptWords";
import { GLIDE, reduced } from "./motion";

/** What a note's lines can ask of it. A line outside a note (the Inbox strip) has none. */
export interface NoteAdd {
  /** On to the next task: its "+ Add" opens, the keyboard in it. */
  next(): void;
  /** A step is being written in it ("+ Add" says its key meanwhile); returns the end of it. */
  writing(): () => void;
  /** Brings a step's field into view (the board scrolls, or a Wall's camera moves). */
  show(el: Element): void;
}
/** The context's key. */
export const NOTE_ADD = Symbol("note add");

/** A field that stays open as its line goes in, kept in sight: at once, and again once the line has
 * unfolded (~240 ms) and pushed it down. `still`: it is still the one being written in. */
export function keepInSight(show: () => void, still: () => boolean) {
  setTimeout(() => still() && show());
  setTimeout(() => still() && show(), 280);
}

// A step's words that couldn't go in (Dobo's window left mid-step, a save refused with the keyboard
// gone on elsewhere): kept for the next time its task's field opens, never added half-typed nor
// lost. As "+ Add" keeps its own (addField.ts `keepWords`), on disk too (keptWords.ts).
export function keepStep(taskId: number, text: string) {
  const words = [keptSteps.get(taskId), text.trim()].filter(Boolean).join(" ");
  if (!words || words === keptSteps.get(taskId)) return;
  keptSteps.set(taskId, words);
  keptChanged();
}
/** The words kept for this task's field (read only: they stay on disk until they are added). */
export function keptStep(taskId: number): string {
  return keptSteps.get(taskId) ?? "";
}
/** Its kept words, let go: its field's own now. With `which`, only if they are still those. */
export function takeStep(taskId: number, which?: string): string {
  const words = keptStep(taskId);
  if (which !== undefined && which !== words) return "";
  if (keptSteps.delete(taskId)) keptChanged();
  return words;
}

// Is a mouse button (a finger, a pen) down? A field the press takes the keyboard from closes once it
// is up: closed under the press, it moved what was pressed from under the pointer, and the click was
// lost.
let down = false;
const waiting = new Set<() => void>();
function up() {
  if (!down) return;
  down = false;
  window.removeEventListener("pointermove", moved, true);
  // (Once the click it ends in has been taken.)
  const all = [...waiting];
  waiting.clear();
  setTimeout(() => all.forEach((f) => f()));
}
/** (A window dragged by its head never says the button is up: the next move does.) */
function moved(e: PointerEvent) {
  if (!e.buttons) up();
}
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener(
    "pointerdown",
    () => {
      down = true;
      window.addEventListener("pointermove", moved, true);
    },
    true,
  );
  for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, up, true);
  // (The window itself left, not a field: a field's own blur passes here too.)
  window.addEventListener("blur", (e) => e.target === window && up());
}
/** Runs `f` now, or once the button held down is up. */
export function afterPress(f: () => void) {
  if (down) waiting.add(f);
  else f();
}

/** What lies between a note's new line and its "+ Add" (its done tasks kept last, its pictures, its
 * ideas) glides to its new place when the line takes its room at once. Measured now; the function
 * given back plays it, once the page has changed. */
export function holdPlaces(card: HTMLElement | null | undefined): () => void {
  if (!card || reduced()) return () => {};
  const scale = card.getBoundingClientRect().width / card.offsetWidth || 1;
  const place = (el: Element) => (el.getBoundingClientRect().top - card.getBoundingClientRect().top) / scale;
  const els = [...card.querySelectorAll<HTMLElement>(".tasks > li, .body > :not(.tasks, .add-row, .next-foot)")].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.bottom > -200 && r.top < window.innerHeight + 200;
  });
  const was = els.map(place);
  return () => {
    const now = els.map((el) => (el.isConnected ? place(el) : null));
    els.forEach((el, i) => {
      const d = now[i] == null ? 0 : was[i] - now[i]!;
      if (Math.abs(d) >= 1) el.animate([{ translate: `0 ${d.toFixed(2)}px` }, { translate: "0 0" }], { duration: 240, easing: GLIDE });
    });
  };
}

/** Ctrl+Enter alone (AltGr, Ctrl+Alt on Windows, is a letter's). */
export function isLevelKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): boolean {
  return e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
}

/** What Enter does in a step's field: adds it and stays for the next one ("more"), adds it (if
 * anything is typed) and goes on to the next task ("next"), or nothing: held down, it never runs
 * through the levels by itself. */
export function stepEnter(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat">, draft: string): "more" | "next" | null {
  if (e.key !== "Enter") return null;
  const next = isLevelKey(e) || !draft.trim();
  return next ? (e.repeat ? null : "next") : "more";
}

/** Where a step goes just before its sibling `before` (`steps`: its task's steps), by their order
 * as saved: between it and the one before it; "tight": no room left between them (the same place,
 * or halved too often), their places given again first; null: `before` isn't one of them. */
export function stepSortBefore(steps: readonly { id: number; sort: number }[], before: number): number | "tight" | null {
  const sorted = [...steps].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const i = sorted.findIndex((x) => x.id === before);
  if (i < 0) return null;
  const next = sorted[i].sort;
  const prev = i > 0 ? sorted[i - 1].sort : next - 2;
  return next - prev > 1e-6 ? (prev + next) / 2 : "tight";
}

/** The room a step's place keeps from its neighbours once places are given again (`stepRespace`):
 * a few more halvings before they are needed again. */
const ROOM = 1 / 64;

/** No room left just before `before` (`stepSortBefore` says "tight"): new places for the fewest
 * steps around that spot, spread between two neighbours that stay where they are and leave room,
 * and the new step's place among them. Every place given is inside the range those steps already
 * had, so every other step keeps its saved place and an Undo that puts a line back at its place
 * still finds it in order (audits L3, L1). `before` is the upper neighbour while the run can grow
 * downward; it grows upward only once there is no room below. With no such pair (every step at
 * about one place), the steps before `before` go below it by whole places, it and the ones after
 * it staying. `places`: only the steps whose place changes. null: `before` isn't one of them. */
export function stepRespace(steps: readonly { id: number; sort: number }[], before: number): { places: { id: number; sort: number }[]; sort: number } | null {
  const s = [...steps].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const i = s.findIndex((x) => x.id === before);
  if (i < 0) return null;
  // (The run given places again: s[lo] up to s[hi - 1], with the new step before s[i]; between
  // s[lo - 1] and s[hi], which stay.)
  const plan = (lo: number, hi: number, from: number, gap: number) => {
    const run = [...s.slice(lo, i), null, ...s.slice(i, hi)];
    const places: { id: number; sort: number }[] = [];
    let sort = 0;
    run.forEach((x, j) => {
      const at = from + gap * (j + 1);
      if (!x) sort = at;
      else if (x.sort !== at) places.push({ id: x.id, sort: at });
    });
    return { places, sort };
  };
  for (let hi = i; hi < s.length; hi++) {
    // (`before` staying, the run holds the step above the spot; moving, it holds `before`.)
    for (let lo = hi === i ? i - 1 : i; lo >= 1; lo--) {
      const below = s[lo - 1].sort;
      const gap = (s[hi].sort - below) / (hi - lo + 2);
      if (gap >= ROOM) return plan(lo, hi, below, gap);
    }
  }
  return plan(0, i, s[i].sort - (i + 2), 1);
}

/** Where a task's steps' field is drawn among its steps as shown (`steps`, in their order): after
 * the step it was opened under (`anchor`) and the open steps come in since, those between it and
 * `before` as saved, so it is never moved as they come in. With no such step, last; the note keeping
 * its done tasks at the end (`doneLast`), after its last open step, before the done ones, where the
 * steps typed in it go (audit M2). The index it takes. */
export function stepFieldAt(steps: readonly { id: number; sort: number; done_at: number | null }[], anchor: number | null, before: number | null, doneLast: boolean): number {
  const a = anchor == null ? undefined : steps.find((x) => x.id === anchor);
  let at = -1;
  if (!a) {
    if (!doneLast) return steps.length;
    // (After the last open one as shown: a step just ticked keeps its place a moment, lib/doneHold.)
    steps.forEach((x, i) => x.done_at == null && (at = i));
    return at + 1;
  }
  const upTo = before == null ? Infinity : (steps.find((x) => x.id === before)?.sort ?? Infinity);
  steps.forEach((x, i) => {
    if (x.id === a.id || (x.done_at == null && (x.sort > a.sort || (x.sort === a.sort && x.id > a.id)) && x.sort < upTo)) at = i;
  });
  return at + 1;
}

/** The step that comes after `after` in its task's order as saved (null: none, it is last). */
export function stepAfterBySort(steps: readonly { id: number; sort: number }[], after: number): number | null {
  const sorted = [...steps].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const i = sorted.findIndex((x) => x.id === after);
  return i >= 0 ? (sorted[i + 1]?.id ?? null) : null;
}

/** A step offers "Add a step below" (a button beside its ⋯, the first item of its menu): one of a
 * task's steps, its row able to open its task's field (`field`; not an idea's, nor in the Calendar),
 * and not done. */
export function addsBelow(step: { parent_id: number | null; done_at: number | null }, field: boolean): boolean {
  return field && step.parent_id != null && step.done_at == null;
}
