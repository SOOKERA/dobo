// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Out of reach without `inert`. `inert` is part of every element's computed style: set on the
// board under a view (or by Svelte on an element on its way out) it restyled the whole subtree,
// 150–230 ms on a big board at a slow CPU, twice per view. Smooth round, S1 / S2.
//
// Two markers instead, which no CSS selects (so setting them restyles nothing):
// - `shield` / `setShield`: the board and the top bar under a view (`data-covered`);
// - `quietOut`: an element on its way out (`data-leaving`), where Svelte would write `inert`.
// Each does what `inert` did that the views don't already do:
// - screen readers skip it (`aria-hidden`, set once the keyboard is out of it: Chrome refuses
//   `aria-hidden` over a focused element);
// - a press, a click, a wheel, a right-click or a key aimed inside does nothing (capture guards,
//   only while marked: a wheel listener left on the board would slow its scrolling);
// - focus can't land inside: `startShield` watches `focusin` and sends it back where it came from,
//   else to the view on top (`setShieldHome`), else nowhere; a Tab into a part only leaving goes
//   on past it (`pastLeaving`), as Tab skipped an inert part;
// - Tab never goes in: modal.ts keeps Tab inside the top view (`onTab`), as before.
// One difference: a press over a marked element is swallowed, where an inert one let it through
// to what is under it. Every covering view has its sheet or veil over the board, so nothing
// changes there; a leaving view's fade takes its presses with it (it still looks there). Its
// wheel, though, goes on to what is under it, as it did through `inert`: the board scrolls (or
// takes Ctrl+wheel's note size) the moment the view starts to go (`passWheel`; covers fix L1).
//
// Code that asks "is this out of reach?" reads the markers too: `isUnreachable(el)` (any),
// `isCovered(el)` (under a cover), `isOff(el)` (leaving), and in selectors `NOT_OFF` (a live
// page: `.page${NOT_OFF}`).

import { scrollFrom } from "./dragHand";

/** Under a view: the board and the top bar (`shield`), the Calendar out of sight. */
export const COVERED = "data-covered";
/** On its way out (`quietOut`). */
export const LEAVING = "data-leaving";

/** Under a cover (or still inert the old way). */
export const COVERED_SEL = `[inert], [${COVERED}]`;
/** Leaving (or inert the old way: Svelte's small outros keep it). */
export const OFF_SEL = `[inert], [${LEAVING}]`;
/** Out of reach for any reason. */
export const UNREACHABLE_SEL = `[inert], [${COVERED}], [${LEAVING}]`;
/** For a selector: not leaving (`.days${NOT_OFF}`), what `:not([inert])` said before. */
export const NOT_OFF = `:not([inert]):not([${LEAVING}])`;

type Closest = { closest?(sel: string): Element | null } | null | undefined;
const near = (el: Closest, sel: string) => !!el?.closest?.(sel);

/** Under a cover (the board under a view, the Calendar out of sight). */
export const isCovered = (el: Closest): boolean => near(el, COVERED_SEL);
/** On its way out. */
export const isOff = (el: Closest): boolean => near(el, OFF_SEL);
/** Out of reach: covered, leaving or inert. What `el.closest("[inert]")` meant before. */
export const isUnreachable = (el: Closest): boolean => near(el, UNREACHABLE_SEL);

// ---- Guards ----

/** What a marked element swallows while marked. */
const SWALLOW = ["pointerdown", "mousedown", "click", "dblclick", "auxclick", "contextmenu", "keydown", "keypress", "wheel"] as const;
const stop = (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
  // (Only leaving: its wheel goes on to what is under it.)
  if (e.type === "wheel" && e.isTrusted && onlyLeaving(e.currentTarget)) passWheel(e as WheelEvent);
};
const onlyLeaving = (el: EventTarget | null) => {
  const set = marks.get(el as HTMLElement);
  return !!set && set.size === 1 && set.has(LEAVING);
};

/** A wheel over a view fading out, given to what is under it (what the pointer reached through
 * `inert`): the page's own wheel listeners first, on a copy (Ctrl+wheel's note size, the board
 * noting it was scrolled by hand); then, unless one of them took it, what scrolls there.
 * Presses stay swallowed: the view still looks there. Covers fix L1. */
export function passWheel(e: WheelEvent, scroll: (start: Element, e: WheelEvent) => void = scrollFrom) {
  const doc = (e.target as Node | null)?.ownerDocument;
  if (!doc?.elementsFromPoint) return;
  const below = doc.elementsFromPoint(e.clientX, e.clientY).find((n) => !isOff(n));
  if (!below || isUnreachable(below)) return;
  const copy = new WheelEvent("wheel", e);
  below.dispatchEvent(copy);
  if (!copy.defaultPrevented && !e.ctrlKey) scroll(below, e);
}
const OPTS: AddEventListenerOptions = { capture: true, passive: false };
function guard(el: HTMLElement, on: boolean) {
  for (const ty of SWALLOW) (on ? el.addEventListener : el.removeEventListener).call(el, ty, stop, OPTS);
}

/** `aria-hidden` as it was before a marker set it (restored after). */
const ariaWas = new WeakMap<Element, string | null>();
/** Elements waiting for the keyboard to leave before they take `aria-hidden`. */
const ariaWaiting = new Set<HTMLElement>();
/** What marked an element (it may be shielded and leaving at once): one count per marker. */
const marks = new WeakMap<HTMLElement, Set<string>>();

function hideAria(el: HTMLElement) {
  if (!ariaWas.has(el)) ariaWas.set(el, el.getAttribute("aria-hidden"));
  el.setAttribute("aria-hidden", "true");
  ariaWaiting.delete(el);
}
function showAria(el: HTMLElement) {
  ariaWaiting.delete(el);
  if (!ariaWas.has(el)) return;
  const was = ariaWas.get(el);
  ariaWas.delete(el);
  if (was == null) el.removeAttribute("aria-hidden");
  else el.setAttribute("aria-hidden", was);
}
const holdsFocus = (el: HTMLElement) => {
  const a = el.ownerDocument?.activeElement;
  return !!a && a !== el.ownerDocument.body && el.contains(a);
};

/** Marks `el` (`attr`) out of reach, or lets it go when the last marker on it goes. */
function mark(el: HTMLElement, attr: string, on: boolean) {
  let set = marks.get(el);
  if (on) {
    if (set?.has(attr)) return;
    if (!set) marks.set(el, (set = new Set()));
    const first = set.size === 0;
    set.add(attr);
    el.setAttribute(attr, "");
    if (!first) return;
    guard(el, true);
    startShield();
    // (Holding the keyboard: hidden once it has gone, `focusin` below. Never left in there: the
    // view takes it within a frame; if none did, it goes where `focusin` would send it.)
    // (Leaving: let go in a microtask, as the page drops focus from an inert element at its next
    // update, never in the middle of Svelte's own work; its blur still fires.)
    if (holdsFocus(el)) {
      ariaWaiting.add(el);
      if (attr === LEAVING) queueMicrotask(() => marks.get(el)?.has(LEAVING) && holdsFocus(el) && (el.ownerDocument.activeElement as HTMLElement).blur());
      else afterFrames(2, () => ariaWaiting.has(el) && holdsFocus(el) && sendBack(el.ownerDocument.activeElement as HTMLElement, null));
    } else hideAria(el);
    return;
  }
  if (!set?.has(attr)) return;
  set.delete(attr);
  el.removeAttribute(attr);
  if (set.size) return;
  marks.delete(el);
  guard(el, false);
  showAria(el);
}

function afterFrames(n: number, f: () => void) {
  if (typeof requestAnimationFrame !== "function") return void setTimeout(f, 16 * n);
  const step = (left: number) => requestAnimationFrame(() => (left <= 1 ? f() : step(left - 1)));
  step(n);
}

// ---- Focus ----

let home: () => HTMLElement | null | undefined = () => null;
/** Where focus goes when it lands under a cover and can't go back where it came from: the view on
 * top that keeps the keyboard (App: modal.ts' top trapping view). */
export function setShieldHome(f: () => HTMLElement | null | undefined) {
  home = f;
}

const FOCUSABLE = "button, a[href], input, select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable='false'])";
/** The first control Tab stops at in `root`, out of reach ones aside. */
export function firstControl(root: Element): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el.tabIndex < 0 || (el as HTMLButtonElement).disabled || isUnreachable(el)) continue;
    if (el.getClientRects && !el.getClientRects().length) continue;
    return el;
  }
  return null;
}

/** The last control that had the keyboard and wasn't out of reach. */
let lastGood: HTMLElement | null = null;

/** Where focus that landed on `bad` (out of reach) goes (pure, for tests): back to where it came
 * from (`from`), as a `.focus()` on an inert control did nothing; else the view on top (its last
 * focused control, else its first, else itself); else nowhere (null). */
export function returnTo(
  from: HTMLElement | null,
  view: HTMLElement | null | undefined,
  last: HTMLElement | null,
  first: (root: HTMLElement) => HTMLElement | null = firstControl,
): HTMLElement | null {
  const ok = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && !isUnreachable(el) && (!view || view.contains(el));
  if (ok(from)) return from;
  if (!view || !view.isConnected || isUnreachable(view)) return null;
  if (ok(last)) return last;
  return first(view) ?? (view.hasAttribute("tabindex") ? view : null);
}

function sendBack(bad: HTMLElement, from: HTMLElement | null) {
  const to = returnTo(from, home(), lastGood);
  if (to && to !== bad) to.focus({ preventScroll: true });
  else bad.blur();
}

/** A Tab on its way (its focus lands in the same task): 1 forward, -1 back (Shift+Tab), else 0. */
let tabbing: -1 | 0 | 1 = 0;
function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
  tabbing = e.shiftKey ? -1 : 1;
  setTimeout(() => (tabbing = 0));
}

/** Where Tab goes when it lands in `el`, inside a part only on its way out (a Calendar page, the
 * Late card): the next control after that whole part (`back`: the one before it), as Tab skipped
 * an inert part; inside `view` (the view on top that keeps the keyboard) when there is one; null
 * when there is none. Break fix, covers (calendar L1): it was sent back where it came from, one
 * press lost. */
export function pastLeaving(el: HTMLElement, back: boolean, view: HTMLElement | null | undefined = home()): HTMLElement | null {
  // (The outermost part on its way out around it.)
  let part: HTMLElement | null = null;
  for (let n: HTMLElement | null = el; n; n = n.parentElement) if (n.matches?.(OFF_SEL)) part = n;
  if (!part) return null;
  const doc = el.ownerDocument;
  const root = view && view.isConnected && view.contains(part) ? view : doc;
  const list = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  if (back) list.reverse();
  // (Node.DOCUMENT_POSITION_PRECEDING, _FOLLOWING.)
  const side = back ? 2 : 4;
  for (const c of list) {
    if (part.contains(c) || !(part.compareDocumentPosition(c) & side)) continue;
    if (c.tabIndex < 0 || (c as HTMLButtonElement).disabled || isUnreachable(c)) continue;
    if (c.getClientRects && !c.getClientRects().length) continue;
    return c;
  }
  return null;
}

function onFocusIn(e: FocusEvent) {
  const el = e.target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return;
  if (isUnreachable(el)) {
    // (Tab into a part only leaving, not under a cover: on past it.)
    const past = tabbing && !isCovered(el) ? pastLeaving(el, tabbing < 0) : null;
    if (past) past.focus();
    else sendBack(el, e.relatedTarget as HTMLElement | null);
    return;
  }
  lastGood = el;
  // (The keyboard has left a marked element: it can be hidden from screen readers now.)
  for (const w of ariaWaiting) if (!holdsFocus(w)) hideAria(w);
}
function onFocusOut(e: FocusEvent) {
  // (Gone to nowhere, a blur: the waiting ones can be hidden.)
  if (e.relatedTarget || !ariaWaiting.size) return;
  queueMicrotask(() => {
    for (const w of ariaWaiting) if (!holdsFocus(w)) hideAria(w);
  });
}

let started = false;
/** Watches focus for the markers (once; marking anything starts it). */
export function startShield(doc: Document | undefined = typeof document === "undefined" ? undefined : document) {
  if (started || !doc) return;
  started = true;
  doc.addEventListener("focusin", onFocusIn, true);
  doc.addEventListener("focusout", onFocusOut, true);
  doc.addEventListener("keydown", onKeyDown, true);
}

// ---- Covers ----

/** Covers `el` (the board, the top bar under a view; the Calendar out of sight) or uncovers it,
 * at once: no restyle either way. */
export function setShield(el: HTMLElement, on: boolean) {
  mark(el, COVERED, on);
}

/** `use:shield={covered}`: the element is out of reach while `covered`. */
export function shield(node: HTMLElement, on: boolean | undefined) {
  setShield(node, !!on);
  return {
    update(v: boolean | undefined) {
      setShield(node, !!v);
    },
    destroy() {
      setShield(node, false);
    },
  };
}

// ---- Leaving ----

/** `use:quietOut` on an element with a big subtree and an `out:` / `transition:` (a board's place,
 * a note's body, a view's sheet, a Calendar page): Svelte's `inert` on its way out lands here
 * instead and marks it `data-leaving` (out of reach, no restyle); an intro turned back unmarks it.
 * Reading `el.inert` still says whether it is leaving. (Small outros keep Svelte's own `inert`.) */
export function quietOut(node: HTMLElement) {
  let leaving = false;
  Object.defineProperty(node, "inert", {
    configurable: true,
    get: () => leaving,
    set: (v: boolean) => {
      leaving = !!v;
      mark(node, LEAVING, leaving);
    },
  });
  return {
    destroy() {
      // (Gone with its outro, or its block destroyed at once: the page's own `inert` back.)
      delete (node as { inert?: boolean }).inert;
      if (leaving) mark(node, LEAVING, false);
    },
  };
}

/** Tests only: forget the module's state. */
export function resetShieldForTests() {
  started = false;
  lastGood = null;
  tabbing = 0;
  home = () => null;
  ariaWaiting.clear();
}
