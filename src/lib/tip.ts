// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// One tooltip for the whole app: a control's name and, when it has one, its shortcut as small
// key chips ("Style  Ctrl Shift S"). The browser's own tooltips (title="…") are slow, plain and
// sometimes don't show at all in the app's web view, so none are used.
//
// A control says what to show with attributes (kept live by Svelte, so a remapped shortcut shows
// as it is now):
//   data-tip="Style"                 the name (falls back to aria-label on icon-only buttons)
//   data-tip-keys="Ctrl+Shift+S"     its shortcut; several ways with "|": "Ctrl+F|/"
//   data-tip-keys="Esc|Alt+Left"     …shown as "Esc  or  Alt Left"
//   data-tip-side="left"             beside the control, on its left (where below would leave
//                                    the window's visible part, like the quick dump bar's)
//   data-tip-cut                     only while its own words are cut short (…): the whole of them
//   data-tip-key="Done"              the name as a key of the app's words, translated as it shows:
//                                    a language switch rewrites no attribute on every row (S6 a)
//
// Timing like a desktop app: after ~400 ms resting on a control; when moving on to a neighbour
// while one is showing it glides there (or shows at once if one just was); gone on leaving,
// pressing, scrolling, typing; back after a press if the pointer rests on the control (and the
// press opened nothing); gone as soon as what holds the control starts to leave.
// Keyboard focus shows it too (focus-visible), a click's focus doesn't. One element, reused;
// placed below the control (above when there's no room), always inside the window.
import { isKey, keyName, t as tr } from "./i18n.svelte";
import { layerCount } from "./layers";
import { modalCount } from "./modal";
import { COVERED, LEAVING, isUnreachable } from "./shield";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the tooltip goes for a control (pure, for tests): under it, centred, else above; kept
 * `margin` inside the window. `side: "left"`: beside it on its left, centred on it. */
export function placeTip(
  anchor: Box,
  tip: { width: number; height: number },
  view: { width: number; height: number },
  gap = 8,
  margin = 8,
  side: "below" | "left" = "below",
): { x: number; y: number; below: boolean } {
  if (side === "left") {
    const x = Math.max(margin, anchor.left - gap - tip.width);
    const y = Math.max(margin, Math.min(view.height - margin - tip.height, anchor.top + anchor.height / 2 - tip.height / 2));
    return { x: Math.round(x), y: Math.round(y), below: true };
  }
  const cx = anchor.left + anchor.width / 2;
  let x = cx - tip.width / 2;
  x = Math.max(margin, Math.min(view.width - margin - tip.width, x));
  if (tip.width > view.width - 2 * margin) x = margin;
  const under = anchor.top + anchor.height + gap;
  const over = anchor.top - gap - tip.height;
  const below = under + tip.height <= view.height - margin || over < margin;
  let y = below ? under : over;
  y = Math.max(margin, Math.min(view.height - margin - tip.height, y));
  return { x: Math.round(x), y: Math.round(y), below };
}

/** "Ctrl+Shift+S|Ctrl+," → [["Ctrl","Shift","S"],["Ctrl",","]]. A "+" key itself stays ("Ctrl++"). */
export function splitKeys(keys: string | null | undefined): string[][] {
  if (!keys) return [];
  return keys
    .split("|")
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => {
      const parts = k.split("+");
      const out: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        // "Ctrl++": an empty part means the + key.
        if (parts[i] === "" && i > 0) {
          out.push("+");
          i++;
        } else out.push(parts[i].trim());
      }
      return out.filter(Boolean);
    });
}

/** What a control's tooltip says, or null (a button whose words already show needs none). */
export function tipOf(el: Element): { label: string; keys: string[][] } | null {
  const label = el.getAttribute("data-tip") ?? keyed(el.getAttribute("data-tip-key")) ?? (iconOnly(el) ? el.getAttribute("aria-label") : null);
  if (!label) return null;
  // (Cut short on its line, or past the last of its lines when it may take two.)
  if (el.hasAttribute("data-tip-cut") && el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1) return null;
  return { label, keys: splitKeys(el.getAttribute("data-tip-keys")) };
}

/** A `data-tip-key` in the language of the moment (a key that isn't one shows as written). */
function keyed(key: string | null): string | null {
  if (!key) return null;
  return isKey(key) ? tr(key) : key;
}

function iconOnly(el: Element): boolean {
  return !(el.textContent ?? "").trim();
}

const TARGET = "[data-tip], [data-tip-key], button[aria-label], [role='button'][aria-label], a[aria-label]";
const DELAY = 400;
/** After a tooltip goes, the next one within this time shows at once (moving along a toolbar). */
const WARM = 350;

let el: HTMLDivElement | null = null;
let current: Element | null = null;
let timer = 0;
let shownAt = 0;
let hiddenAt = -1e9;
let pressed: Element | null = null;
/** Menus and dialogs open when the pointer went down (a press that opens one isn't re-tipped).
 * Counted from what they register (Esc's layers, the modal views), never by looking through the
 * page for them on every click. */
let popupsAtPress = 0;
const popupsOpen = () => layerCount() + modalCount();
/** Whether a press opened something (pure, for tests): its control says it is expanded, or more
 * menus and dialogs are open than when it went down. */
export function pressOpened(expanded: boolean, popups: number, atPress: number): boolean {
  return expanded || popups > atPress;
}
/** Watches, while a tooltip shows, for its control leaving (startTips). */
let watch: MutationObserver | null = null;

function node(): HTMLDivElement {
  if (el) return el;
  el = document.createElement("div");
  el.className = "ztip";
  el.setAttribute("role", "tooltip");
  el.setAttribute("aria-hidden", "true");
  // Its words fade with the view's when the language changes.
  el.setAttribute("data-lang-fade", "");
  document.body.appendChild(el);
  return el;
}

function render(t: { label: string; keys: string[][] }) {
  const n = node();
  n.replaceChildren();
  const name = document.createElement("span");
  name.className = "ztip-name";
  name.textContent = t.label;
  n.appendChild(name);
  if (t.keys.length) {
    const ks = document.createElement("span");
    ks.className = "ztip-keys";
    t.keys.forEach((combo, i) => {
      if (i) {
        const or = document.createElement("span");
        or.className = "ztip-or";
        or.textContent = tr("or");
        ks.appendChild(or);
      }
      for (const k of combo) {
        const kbd = document.createElement("kbd");
        kbd.textContent = keyName(k);
        ks.appendChild(kbd);
      }
    });
    n.appendChild(ks);
  }
}

function show(target: Element) {
  byKeys = false;
  const t = tipOf(target);
  if (!t || !target.isConnected || isUnreachable(target)) return hide();
  const n = node();
  // Moving on to a neighbour while one shows: it stays up and glides over (no dip).
  const glide = current !== null && n.classList.contains("on") && !reducedMotion();
  current = target;
  render(t);
  // One read of the control and the tooltip, one write.
  if (!glide) {
    n.classList.remove("on");
    n.style.transition = "";
    n.style.transform = "translate(-9999px, 0)";
  }
  const a = target.getBoundingClientRect();
  const size = { width: n.offsetWidth, height: n.offsetHeight };
  const side = target.getAttribute("data-tip-side") === "left" ? "left" : "below";
  const p = placeTip(a, size, { width: window.innerWidth, height: window.innerHeight }, 8, 8, side);
  n.classList.toggle("above", !p.below);
  if (glide) n.style.transition = "transform 0.14s cubic-bezier(0.3, 0.8, 0.25, 1), opacity 0.14s ease, translate 0.18s cubic-bezier(0.2, 0.8, 0.2, 1)";
  n.style.transform = `translate(${p.x}px, ${p.y}px)`;
  // Next frame: fade in from a touch lower (or higher).
  if (!glide) requestAnimationFrame(() => current === target && n.classList.add("on"));
  shownAt = performance.now();
  watch?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["inert", COVERED, LEAVING] });
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Keyboard focus given back to a control still under a view on its way out (Esc closing Style or
 * Settings: the keyboard goes back to the sun / moon while the header still has the cover's mark):
 * its tooltip shows once the mark is gone, if the keyboard is still there (never more than
 * `REACH_WAIT` later). Breakage fix round, looks L2. */
let reach: MutationObserver | null = null;
let reachCap = 0;
const REACH_WAIT = 1500;
function stopReach() {
  reach?.disconnect();
  reach = null;
  clearTimeout(reachCap);
}
export function showWhenReachable(focus: Element, t: Element, shown: (t: Element) => void = show) {
  stopReach();
  if (!isUnreachable(t)) return shown(t);
  const r = new MutationObserver(() => {
    if (reach !== r) return;
    if (document.activeElement !== focus || !t.isConnected) return stopReach();
    if (isUnreachable(t)) return;
    stopReach();
    shown(t);
  });
  reach = r;
  r.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["inert", COVERED, LEAVING] });
  reachCap = window.setTimeout(() => reach === r && stopReach(), REACH_WAIT);
}

export function hideTip() {
  stopReach();
  clearTimeout(timer);
  timer = 0;
  byKeys = false;
  if (current) hiddenAt = performance.now();
  current = null;
  watch?.disconnect();
  el?.classList.remove("on");
}

/** Makes the tooltip's element and lays out a sample once, in an idle moment, so the first
 * tooltip after launch costs no more than the 100th. */
export function warmTip() {
  if (el) return;
  const n = node();
  render({ label: "Style", keys: [["Ctrl", "Shift", "S"]] });
  n.style.transform = "translate(-9999px, 0)";
  void n.offsetWidth;
  n.replaceChildren();
}
const hide = hideTip;
/** Gone on purpose (pressing, scrolling, a drag): the next one waits its full delay again, so
 * tooltips don't flicker on and off under a scrolling list. */
function dismiss() {
  hide();
  hiddenAt = -1e9;
}
/** The last key press: only focus that follows one (Tab, arrows, Esc back to a button) is
 * keyboard focus worth a tooltip, not focus coming back with the window. */
let keyAt = -1e9;
/** Where the pointer last moved to. A pointer over or out where it already was is the page changing
 * under a resting pointer (a panel going: it stops taking the pointer), not the pointer moving. */
const pointerAt = { x: NaN, y: NaN };
/** The tooltip showing, or on its way (the focus's short wait, `showWhenReachable`'s), was asked
 * for by the keyboard: only the pointer moving takes it away (Esc closing Style gave the keyboard
 * back to the sun / moon, its tooltip showed, and the panel, going from under the resting pointer,
 * took it away in the next frame). Breakage fix round, looks L2. Its wait too: Esc closing the
 * Calendar gave the keyboard back to the header's Calendar, and the Calendar, going from under
 * the resting pointer, stopped the wait before it showed. Pre-release fix round, looks L1. */
let byKeys = false;
/** Something came under the resting pointer: its tip comes once the pointer moves (`over`). */
let unmoved = false;
const resting = (e: PointerEvent) => byKeys && (current !== null || timer !== 0 || reach !== null) && e.clientX === pointerAt.x && e.clientY === pointerAt.y;
const showByKeys = (t: Element) => {
  show(t);
  byKeys = current === t;
};

function over(e: PointerEvent) {
  if (e.pointerType === "touch" || resting(e)) return;
  // (The page changed under a pointer that hasn't moved, Back pressed say: what comes under it is
  // not pointed at, and its tip would open over what came. It waits for the pointer to move.)
  if (e.clientX === pointerAt.x && e.clientY === pointerAt.y && !byKeys) {
    clearTimeout(timer);
    timer = 0;
    if (current) hide();
    unmoved = true;
    return;
  }
  unmoved = false;
  // (The pointer moved: what the keyboard asked for no longer holds against it.)
  byKeys = false;
  // A button held: a drag (a note, a line to the hours, a width) passes over controls; none shows,
  // except drop spots made for that moment (the hours ruler's dots and Tomorrow: `data-tip-drag`).
  const target = e.target as Element | null;
  if (e.buttons && !target?.closest?.("[data-tip-drag]")) {
    if (current || timer) dismiss();
    return;
  }
  const t = target?.closest?.(TARGET) ?? null;
  if (t === current || (t && t === pressed)) return;
  clearTimeout(timer);
  if (!t || !tipOf(t)) {
    if (current) hide();
    return;
  }
  // One showing: it glides over to this one. One just gone: this one shows at once. (A drop spot
  // made for a drag, under the pointer as the page changes around a drop: in the next frame, so
  // measuring it doesn't lay the page out again in the middle of the drop's own changes.)
  if (t.closest("[data-tip-drag]")) {
    requestAnimationFrame(() => {
      if (!t.isConnected || !t.matches(":hover") || t === current) return;
      clearTimeout(timer);
      if (current || performance.now() - hiddenAt < WARM) show(t);
      else timer = window.setTimeout(() => t.matches(":hover") && show(t), DELAY);
    });
    return;
  }
  if (current) return show(t);
  const warm = performance.now() - hiddenAt < WARM;
  if (warm) show(t);
  // Still under the pointer then (a list may have scrolled it away meanwhile).
  else timer = window.setTimeout(() => t.matches(":hover") && show(t), DELAY);
}

function out(e: PointerEvent) {
  if (resting(e)) return;
  byKeys = false;
  const to = e.relatedTarget as Element | null;
  const from = (e.target as Element | null)?.closest?.(TARGET) ?? null;
  if (from && to && from.contains(to)) return;
  if (!to || !to.closest?.(TARGET)) {
    if (from === pressed) pressed = null;
    clearTimeout(timer);
    if (current) hide();
  }
}

/** A field being typed in (its focus counts as visible even from a click): no tooltip over it. */
function typing(t: Element): boolean {
  if (t instanceof HTMLTextAreaElement || (t as HTMLElement).isContentEditable) return true;
  return t instanceof HTMLInputElement && !["button", "checkbox", "radio", "range", "color", "submit", "reset", "file"].includes(t.type);
}

/** Starts the tooltips for this window (once). */
let started = false;
export function startTips() {
  if (started) return;
  started = true;
  // Nobody gets the browser's own tooltip on top of ours.
  document.addEventListener("pointerover", over, true);
  document.addEventListener(
    "pointermove",
    (e) => {
      // (The pointer moves at last over what came under it: as if it had just come in.)
      if (unmoved && (e.clientX !== pointerAt.x || e.clientY !== pointerAt.y)) over(e);
      pointerAt.x = e.clientX;
      pointerAt.y = e.clientY;
    },
    { capture: true, passive: true },
  );
  document.addEventListener("pointerout", out, true);
  document.addEventListener(
    "pointerdown",
    (e) => {
      pressed = (e.target as Element | null)?.closest?.(TARGET) ?? null;
      popupsAtPress = popupsOpen();
      dismiss();
    },
    true,
  );
  // A press done, the pointer still resting on the control: its tooltip comes back after the
  // usual delay (it may say something new: "Pinned"), unless the press opened something.
  document.addEventListener(
    "pointerup",
    (e) => {
      const p = pressed;
      if (!p || e.pointerType === "touch") return;
      clearTimeout(timer);
      // (Placed at the start of a frame: measured then, the page is already laid out.)
      timer = window.setTimeout(
        () =>
          requestAnimationFrame(() => {
            if (pressed !== p || !p.isConnected || !p.matches(":hover")) return;
            if (pressOpened(p.getAttribute("aria-expanded") === "true", popupsOpen(), popupsAtPress)) return;
            pressed = null;
            show(p);
          }),
        DELAY + 200,
      );
    },
    true,
  );
  document.addEventListener(
    "keydown",
    () => {
      keyAt = performance.now();
      // A hover's tooltip still waiting: typing cancels it.
      if (!current) {
        clearTimeout(timer);
        timer = 0;
        stopReach();
        byKeys = false;
      } else if (keyAt - shownAt > 30) hide();
    },
    true,
  );
  document.addEventListener("scroll", () => (current || timer) && dismiss(), true);
  document.addEventListener("wheel", () => (current || timer) && dismiss(), { capture: true, passive: true });
  window.addEventListener("blur", dismiss);
  // Hidden to the tray or the edge: nothing left showing for when it comes back.
  document.addEventListener("visibilitychange", () => document.hidden && dismiss());
  // Keyboard focus shows it; a click's focus doesn't.
  document.addEventListener(
    "focusin",
    (e) => {
      const t = (e.target as Element | null)?.closest?.(TARGET) ?? null;
      if (!t || !(e.target as Element).matches(":focus-visible") || typing(e.target as Element)) return;
      if (performance.now() - keyAt > 600) return;
      clearTimeout(timer);
      // (Still there by then: focus only passing through, given back on its way elsewhere,
      // shows nothing.)
      const el = e.target as Element;
      // (Asked for by the keyboard from now: a view going from under a resting pointer meanwhile
      // doesn't stop the wait. Pre-release fix round, looks L1.)
      byKeys = true;
      timer = window.setTimeout(() => {
        timer = 0;
        if (document.activeElement === el) showWhenReachable(el, t, showByKeys);
        else byKeys = false;
      }, current ? 0 : 120);
    },
    true,
  );
  document.addEventListener("focusout", (e) => (e.target as Element | null)?.closest?.(TARGET) === current && hide(), true);
  // A control removed while its tooltip shows, or what holds it starting to leave (a panel or a
  // menu closing: Svelte makes it inert, or `quietOut` marks it leaving; a view covering it): the
  // tooltip goes too. (Watched only while one shows: `show` / `hideTip`; the page's own changes, a
  // Calendar drawing its lines, cost nothing then.)
  watch = new MutationObserver(() => current && (!current.isConnected || isUnreachable(current)) && hide());
  // The language changed while one shows: it says it again in the new words (still faded out).
  window.addEventListener("dobo-language", () => current && show(current));
  // Ready before it's first needed.
  const idle = (fn: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1500));
  idle(warmTip);
}
