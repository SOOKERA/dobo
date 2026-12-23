// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A view or a dialog over the board takes the keyboard while it shows and gives it back when it
// goes: `use:modal={{ initial: "#tidy-text" }}`.
// - On open: what had the keyboard is noted, and the view's first control (or `initial`) takes it.
// - While open: Tab and Shift+Tab go round the view's own controls (and the toast's, which shows
//   over everything), never into the board under it (App also shields the board: lib/shield.ts).
// - On close (as soon as it starts to fade): the keyboard goes back to what had it, unless
//   something else took it meanwhile (a view opening in its place). When that is gone, the entry
//   line takes it; when it was nowhere (the board's own keys), it goes back to nowhere.
// Views beside the board (the Style panel) use it with `trap: false`: they take the keyboard and
// give it back, and Tab may go on to the board.
import { ROOM, fixedRoom, topRoom } from "./boardTop";
import { roomUnder, untouched, zoomOf } from "./cardPlace";
import { isCovered, isOff, isUnreachable, setShieldHome } from "./shield";

export interface ModalOpts {
  /** What takes the keyboard on open: a selector inside the view, "self" (the view itself, with
   * tabindex="-1"), "none" (it stays where it is), or a function. By default the view's first
   * control. */
  initial?: string | (() => HTMLElement | null | undefined);
  /** Tab stays inside (default true). Without (beside the board), it never takes the keyboard
   * from a view that keeps it. */
  trap?: boolean;
  /** Give the keyboard back on close (default true; a function decides then, given what had it). */
  restore?: boolean | ((was: Element | null) => boolean);
}

interface Open {
  node: HTMLElement;
  opts: ModalOpts;
  was: Element | null;
  /** `was` was on the board (a note's ⋯, a Wall card's), under no view (`giveBack`). */
  board: boolean;
}
const stack: Open[] = [];
/** Every view made, open or gone (its node to its entry): what had the keyboard inside a view
 * that has gone is followed to what that view gave it back to (`backTo`). */
const views = new WeakMap<Element, Open>();
/** How many modal views are open (lib/tip: a press that opened one isn't re-tipped). */
export const modalCount = () => stack.length;

/** A menu's opener (the button it came from), noted by the menu: a view opened from one of its
 * items gives the keyboard back there on close, the item being gone by then (not to the entry
 * line). App audit fix D. */
const openers = new WeakMap<Element, Element>();
export function openedFrom(menu: Element, opener: Element | null) {
  if (opener && opener !== document.body) openers.set(menu, opener);
}
/** What a view opening now gives the keyboard back to: what has it, or, on a menu's item, the
 * menu's opener. */
function opener(): Element | null {
  const a = document.activeElement;
  const menu = a?.closest?.("[role=menu]");
  return (menu && openers.get(menu)) || a;
}

/** Also reachable by Tab from inside a view: the toast (its Undo). */
const ALSO = "[data-modal-also]";

const FOCUSABLE = "button, a[href], input, select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable='false'])";

function shown(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === "function") return el.checkVisibility({ visibilityProperty: true });
  return el.getClientRects().length > 0;
}

/** The controls Tab stops at inside `root`, in order. */
export function tabbables(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.tabIndex < 0 || (el as HTMLButtonElement).disabled || isUnreachable(el)) return false;
    // (A radio button group is one stop: its checked one.)
    if (el instanceof HTMLInputElement && el.type === "radio" && !el.checked && el.name && root.querySelector(`input[type=radio][name="${CSS.escape(el.name)}"]:checked`)) return false;
    return shown(el);
  });
}

/** Where Tab goes from `from` (its index in `list`, -1 when outside the view): round the list,
 * or null to let the browser take the next one itself (pure, for tests). */
export function tabTarget(count: number, from: number, back: boolean): number | null {
  if (!count) return null;
  if (from < 0) return back ? count - 1 : 0;
  if (back && from === 0) return count - 1;
  if (!back && from === count - 1) return 0;
  return null;
}

/** The view on top that keeps the keyboard (not a card or panel beside the board). */
function topTrap(): Open | undefined {
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].opts.trap !== false) return stack[i];
  return undefined;
}

/** The view on top that keeps the keyboard, if any: where focus landing under a cover goes (the
 * shield's home, lib/shield.ts; smooth round S1). */
export const topTrapNode = (): HTMLElement | undefined => topTrap()?.node;
setShieldHome(topTrapNode);

/** Is `node` the view on top (the one that has the keyboard)? */
export function isTopModal(node: Element | null | undefined): boolean {
  return !!node && topTrap()?.node === node;
}

function onTab(e: KeyboardEvent) {
  if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
  const top = topTrap();
  if (!top || !top.node.isConnected || isUnreachable(top.node)) return;
  const list = [...tabbables(top.node), ...[...document.querySelectorAll(ALSO)].flatMap((a) => tabbables(a))];
  const a = document.activeElement as HTMLElement | null;
  const i = a ? list.indexOf(a) : -1;
  // (Inside the view but on something Tab doesn't stop at, like the view itself: the browser goes
  // on from there, which stays inside.)
  if (i < 0 && a && top.node.contains(a) && a !== top.node) return;
  const to = tabTarget(list.length, i, e.shiftKey);
  if (to == null) return;
  e.preventDefault();
  list[to].focus();
}
let listening = false;

/** Where Tab goes from `at` (index in `count` controls, -1 when not one of them): the next one
 * round, or the previous one with Shift (pure, for tests). */
export function tabStep(count: number, at: number, back: boolean): number | null {
  if (!count) return null;
  if (at < 0) return back ? count - 1 : 0;
  return (at + (back ? count - 1 : 1)) % count;
}
/** Tab from `from` inside the view `node`, done by hand (covers L4). */
function stepFrom(node: HTMLElement, from: HTMLElement, back: boolean) {
  const list = [...tabbables(node), ...[...document.querySelectorAll(ALSO)].flatMap((a) => tabbables(a))];
  const to = tabStep(list.length, list.indexOf(from), back);
  if (to != null) list[to].focus();
}

/** A key that types a character (or composes one): no Ctrl, Alt or Meta, AltGr's characters
 * included (pure, for tests). */
export function types(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "isComposing" | "keyCode"> & { getModifierState?: (k: string) => boolean }): boolean {
  if (e.isComposing || e.keyCode === 229 || e.key === "Dead" || e.key === "Process") return true;
  if (e.key.length !== 1 || e.metaKey) return false;
  return !(e.ctrlKey || e.altKey) || !!e.getModifierState?.("AltGraph");
}

/** Takes `el` the keyboard without scrolling (a field also shows where you type). */
function put(el: HTMLElement) {
  el.focus({ preventScroll: true });
}

function pick(node: HTMLElement, opts: ModalOpts): HTMLElement | null {
  const i = opts.initial;
  if (typeof i === "function") return i() ?? null;
  if (i === "self") return node;
  if (i === "none") return null;
  if (i) return node.querySelector<HTMLElement>(i);
  return tabbables(node)[0] ?? null;
}

/** What to give the keyboard back to, `was` being what had it as a view opened: itself while it is
 * in the page and in reach; else, when it was inside a view that has gone since (a button of
 * Settings that opened the Archive, Settings closing for it), what that view itself would give
 * it back to, and so on (More, which opened Settings). Covers fix M3. */
export function backTo(was: Element | null): Element | null {
  let w = was;
  for (let hop = 0; w && w !== document.body && hop < 8; hop++) {
    if ((w as HTMLElement).isConnected && !isUnreachable(w)) return w;
    let e: Open | undefined;
    for (let n: Element | null = w; n && !e; n = n.parentElement) e = views.get(n);
    // (Not inside a view, or inside one still open: as it is.)
    if (!e || stack.includes(e)) return w;
    w = e.was;
  }
  return w;
}

/** Gives the keyboard back: to `was`, unless something else took it (`node` is what is going).
 * `board`: `was` was on the board, under no view. */
export function giveBack(node: HTMLElement, was: Element | null, board = false) {
  const a = document.activeElement;
  if (a && a !== document.body && !node.contains(a)) return;
  // (It was nowhere, as when the board's own keys were used: back to nowhere. Or what it was on
  // the board has gone, or is going, with what the view did (a card deleted or archived from its
  // ⋯ menu): back to the board too, whose keys work from nowhere (Ctrl+Z, the arrows), never
  // into the entry line, where Ctrl+Z is the field's own and undoes nothing. Audit U M2.)
  const gone = !!was && board && (!was.isConnected || isOff(was));
  if (!was || was === document.body || gone) {
    if (a && a !== document.body) (a as HTMLElement).blur();
    return;
  }
  const to = (was as HTMLElement).isConnected && !isUnreachable(was) ? (was as HTMLElement) : document.getElementById("capture");
  if (to && !isUnreachable(to)) to.focus({ preventScroll: true });
  else if (a && a !== document.body) (a as HTMLElement).blur();
}

export function modal(node: HTMLElement, opts: ModalOpts = {}) {
  const was = opener();
  const entry: Open = { node, opts, was, board: !!was && was !== document.body && (was as HTMLElement).id !== "capture" && !stack.some((e) => e.node.contains(was)) && !isUnreachable(was) };
  stack.push(entry);
  views.set(node, entry);
  if (!listening) {
    listening = true;
    document.addEventListener("keydown", onTab, true);
  }
  let gone = false;
  // Now (the view is in the page, its motion starting); what it shows a frame later, then.
  const take = () => {
    if (entry.opts.initial === "none") return true;
    if (!node.isConnected || isUnreachable(node)) return false;
    // (Beside the board: not while a view over it has the keyboard. Looked at again a frame
    // later, once: that view may be the one stepping away for it, Tidy before Style opens.)
    if (entry.opts.trap === false && topTrap()) return false;
    if (entry.opts.trap !== false && !isTopModal(node)) return true;
    const el = pick(node, entry.opts);
    const to = el ?? (node.hasAttribute("tabindex") ? node : null);
    // (It takes it a frame later, the view laid out by then: a focus at once laid the page out in
    // the middle of the view being made, then again in the frame for what its effects changed,
    // 30–50 ms at a slow CPU; a field too.)
    // Meanwhile, a key pressed on a control the view now covers (its opener in the top bar) went
    // to the cover's guard and was lost (an Esc at once): the view takes the keyboard then, and
    // the key with it (`early`). And what had it may be let go of anyway (a view leaving for this
    // one, `quietOut`): the view still takes it a frame later. Covers fixes L3, M3.
    // A field: a key that types, pressed in that frame, wherever the keyboard was (nowhere, the
    // board's own keys, included), has the field take the keyboard and goes on: a focus taken
    // during its keydown puts its character in the field, so nothing typed at once is lost. A
    // key composing (an IME) goes on the same way, the field having the keyboard as it starts.
    if (to) {
      const field = to.matches?.("input, textarea, select, [contenteditable]") ?? true;
      const had = document.activeElement;
      const mine = () => !gone && to.isConnected && !isUnreachable(to) && (entry.opts.trap === false || isTopModal(node));
      const free = () => {
        const a = document.activeElement;
        return a === had || ((!a || a === document.body) && (!had || had === document.body || !had.isConnected || isUnreachable(had)));
      };
      const early = (e: KeyboardEvent) => {
        if (document.activeElement !== had || !mine()) return;
        if (field && types(e)) return put(to);
        if (!had || !isCovered(had)) {
          // (Nowhere, or on nothing the view covers: as before, a key there is its own, but a
          // field's view takes the keyboard for it all the same, the key sent on to it.)
          if (!field || (had && had !== document.body)) return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        put(to);
        // (Tab moves on from there itself, as it would from the view's first control: a Tab sent
        // on moves nothing. Break fix, covers L4.)
        if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) return void stepFrom(node, to, e.shiftKey);
        to.dispatchEvent(new KeyboardEvent(e.type, e));
      };
      const win = entry.opts.trap !== false && (field || (had && had !== document.body && !node.contains(had))) && typeof window !== "undefined" ? window : null;
      win?.addEventListener("keydown", early, true);
      requestAnimationFrame(() => {
        win?.removeEventListener("keydown", early, true);
        if (mine() && free()) put(to);
      });
    }
    return !!el;
  };
  let frame = take() ? 0 : requestAnimationFrame(() => ((frame = 0), take()));
  const go = () => {
    if (gone) return;
    gone = true;
    if (frame) cancelAnimationFrame(frame);
    const i = stack.indexOf(entry);
    if (i >= 0) stack.splice(i, 1);
    const r = entry.opts.restore ?? true;
    // (Once the page has settled: what was under the view is no longer shielded then, and a view
    // opening in its place has taken the keyboard. Not if it came back meanwhile: below.)
    if (typeof r === "function" ? r(entry.was) : r) queueMicrotask(() => gone && giveBack(node, backTo(entry.was), entry.board));
  };
  node.addEventListener("outrostart", go);
  // Opened again while it was fading out: Svelte keeps the same view and turns its fade round
  // (this action doesn't run again), so it is put back on top and takes the keyboard again,
  // with what had it before it first opened still noted.
  const back = () => {
    if (!gone) return;
    gone = false;
    if (!stack.includes(entry)) stack.push(entry);
    if (frame) cancelAnimationFrame(frame);
    frame = take() ? 0 : requestAnimationFrame(() => ((frame = 0), take()));
  };
  node.addEventListener("introstart", back);
  // What had the keyboard went (a question replacing its button, a card removed): it comes back
  // to the view, never to nowhere (which is the board's).
  const fell = (e: FocusEvent) => {
    if (e.relatedTarget || entry.opts.trap === false) return;
    setTimeout(() => {
      const a = document.activeElement;
      // (Not a view on its way out: its focus let go as it leaves, `quietOut`.)
      if (gone || (a && a !== document.body) || !node.isConnected || isUnreachable(node) || !isTopModal(node)) return;
      const to = node.hasAttribute("tabindex") ? node : pick(node, entry.opts);
      to?.focus({ preventScroll: true });
    });
  };
  node.addEventListener("focusout", fell);
  return {
    update(o: ModalOpts) {
      entry.opts = o;
    },
    destroy() {
      node.removeEventListener("outrostart", go);
      node.removeEventListener("introstart", back);
      node.removeEventListener("focusout", fell);
      go();
    },
  };
}

/** A popover (a note's menu, a task's menu) closes when Tab takes the keyboard out of it, and Tab
 * goes on: `use:closeOnLeave={onClose}`. (A click elsewhere is the popover's own business: its
 * button toggles it.) */
export function closeOnLeave(node: HTMLElement, close: () => void) {
  let run = close;
  let tabbing = false;
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Tab") return;
    tabbing = true;
    setTimeout(() => (tabbing = false));
  };
  const out = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (tabbing && to && !node.contains(to)) run();
  };
  node.addEventListener("keydown", key);
  node.addEventListener("focusout", out);
  return {
    update(c: () => void) {
      run = c;
    },
    destroy() {
      node.removeEventListener("keydown", key);
      node.removeEventListener("focusout", out);
    },
  };
}

/** A popover opened near the board's lower edge (a note's menu, a task's menu): the board scrolls
 * just enough to show it whole, never so far that its top goes out of sight: `use:keepInView`.
 * Given a value (`use:keepInView={asking}`), it looks again once that changes and the popover has
 * grown (a question unfolding in it). (Measured from its layout size, which the pop it opens
 * with doesn't change; the board's zoom scales it.) */
export function keepInView(node: HTMLElement, _grows?: unknown) {
  // (The room it was given under the notes, let go once it is gone: cardPlace `roomUnder`.)
  let letGo: (() => void) | null = null;
  const check = () => {
    const sc = node.closest<HTMLElement>(ROOM);
    const host = node.offsetParent as HTMLElement | null;
    // (A line in the Inbox at the top that stays: nothing scrolls there; it was made to fit, and
    // what grows in it scrolls inside it: rightclick `atPointer`.)
    if (!sc || !host || !node.isConnected || fixedRoom(sc)) return;
    const box = sc.getBoundingClientRect();
    const h = host.getBoundingClientRect();
    const z = zoomOf(host, h);
    const top = h.top + node.offsetTop * z;
    const bottom = top + node.offsetHeight * z;
    const by = Math.min(bottom - (box.bottom - 16), top - box.top - topRoom(sc, 12));
    if (by > 0) letGo = roomUnder(sc, node, by);
    if (by > 0) sc.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const frame = requestAnimationFrame(check);
  // (Once more when it has settled in: what is around it may still have moved a few px. Not if
  // the board was scrolled by hand meanwhile: it never pulls it back.)
  const again = (ms: number) => {
    const left = untouched(node.closest<HTMLElement>(ROOM));
    return window.setTimeout(() => left() && check(), ms);
  };
  let later = again(320);
  return {
    update() {
      clearTimeout(later);
      later = again(300);
    },
    destroy() {
      cancelAnimationFrame(frame);
      clearTimeout(later);
      letGo?.();
    },
  };
}

/** Takes the keyboard to `el` once it is in the page (a confirmation's safe choice, a field that
 * just opened): `use:takeFocus`. */
export function takeFocus(el: HTMLElement, on: boolean | undefined = true) {
  if (on !== false) queueMicrotask(() => el.isConnected && !isUnreachable(el) && put(el));
}

/** A field that just opened (a rename) takes the keyboard, its text selected: `use:focusSelect`.
 * (Svelte's `autofocus` only does it when the keyboard is nowhere, never from the button or menu
 * that opened it.) */
export function focusSelect(el: HTMLInputElement) {
  el.focus({ preventScroll: true });
  el.select();
}
