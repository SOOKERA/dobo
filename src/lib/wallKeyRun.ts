// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall's keys at work: App.svelte asks first while a Wall shows (`wallKey`), what the key does
// is wallKeys.ts' `wallAct` (its rules, in its order), and the Wall showing does it (`wallUi.hands`).
import { wallUi } from "./wallUi.svelte";
import { store } from "./store.svelte";
import { layerCount } from "./layers";
import { wallAct, type KeysAt } from "./wallKeys";
import { pickTool } from "./wallPencil";
import { page } from "./page.svelte";

function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
}

/** The Wall's own keyboard stop (WallView: the thing the keys are on, or the Wall itself). */
export const WALL_STOP = "[data-wall-keys]";

/** Where the keyboard is, for the Wall showing. */
export function keysAt(a: Element | null = document.activeElement): KeysAt {
  if (!a || a === document.body || a === document.documentElement) return "wall";
  if (!a.closest?.("[data-wall]")) return "away";
  if (a.matches(WALL_STOP)) return "wall";
  if (a.closest(".wall-dock")) return "dock";
  return "card";
}

/** The dock's first tool, with the keyboard on it: Shift+Tab goes back to the things from there
 * (the Wall's stop comes before the dock among the page's stops). */
function dockFirst(a: Element | null): boolean {
  const dock = a?.closest(".wall-dock");
  return !!dock && dock.querySelector("button:not(:disabled)") === a;
}

const ARROWS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/** The arrow pressed down that nudged, still held (its repeats nudge on, whatever the time the
 * first one leaves before they come: the burst is the press's, not the write's). Let go on its
 * key-up, as the window loses the keyboard, or as an arrow does anything else (the board's keys in
 * a card, typing, the view): a repeat never starts a nudge of its own (audit M1, extra audit H1). */
let armed: string | null = null;

function disarm() {
  if (armed == null) return;
  armed = null;
  wallUi.hands?.nudgeHold?.(false);
}

/** A key let go (App's window keyup): the arrow held for its nudges, let go. */
export function wallKeyUp(e: Pick<KeyboardEvent, "key">) {
  if (e.key === armed) disarm();
}

/** The window lost the keyboard: no key-up will come for what was held. */
export function wallKeysLost() {
  disarm();
}

/** A key the Wall showing takes (done, and the caller prevents its default). */
export function wallKey(e: KeyboardEvent): boolean {
  const h = wallUi.hands;
  if (!h || !wallUi.on) return false;
  // (A note open as a page over the Wall (D2): the Wall waits under it as it was left, its camera
  // and its selection; none of its keys (N, T, Z, Delete, the zoom…) act on it out of sight.)
  if (page.open) return false;
  const a = document.activeElement;
  const where = keysAt(a);
  if (e.key === "Tab" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && where === "dock" && dockFirst(a)) {
    return h.walk?.(-1) ?? false;
  }
  const act = wallAct(e, {
    typing: typing(),
    where,
    line: store.focus?.item != null,
    focus: !!store.focus,
    nudging: armed === e.key || (h.nudging?.() ?? false),
    selected: h.selected(),
    thread: h.thread?.() ?? false,
    picked: wallUi.threadPicked,
    tool: wallUi.tool,
    beside: page.beside,
    layers: layerCount(),
  });
  if (act?.do === "nudge") {
    if (armed !== e.key) {
      disarm();
      armed = e.key;
      h.nudgeHold?.(true);
    }
  } else if (ARROWS.has(e.key)) disarm();
  if (!act) return false;
  switch (act.do) {
    case "zoom":
      h.step(act.by);
      return true;
    case "actual":
      h.actual();
      return true;
    case "fit":
      h.fit();
      return true;
    case "nudge":
      h.nudge(act.x, act.y);
      return true;
    case "pan":
      h.scroll?.(act.x, act.y, act.far);
      return true;
    case "size":
      h.size?.(act.x, act.y);
      return true;
    case "page":
      h.page?.(act.by);
      return true;
    case "end":
      return h.ends?.(act.last) ?? false;
    case "walk":
      // (False: Shift+Tab from the Wall's own stop, off the Wall: the page's Tab.)
      return h.walk?.(act.by) ?? false;
    case "edit":
      return h.edit(act.key);
    case "remove":
      return h.remove();
    case "tool":
      // (L and H again put their tool down; E again takes the pencil back, as the tray's Eraser
      // does: the eraser is the pencil's own. W9 fix round, audit L4. The dock's Pencil the same:
      // `pickTool`, extra round, audit L5.)
      wallUi.tool = pickTool(wallUi.tool, act.tool);
      return true;
    case "new":
      if (act.what === "note") h.newNote();
      else if (act.what === "words") h.newWords();
      else h.newZone();
      return true;
    case "pictures":
      void h.pickPictures();
      return true;
    case "all":
      h.selectAll?.();
      return true;
    case "copy":
      h.copy?.();
      return true;
    case "menu":
      h.menu?.();
      return true;
    case "held":
      return true;
    case "esc":
      switch (act.step) {
        case "line": {
          // (Back out of the card, onto it: its lines' keys are the board's no more.)
          const f = store.focus;
          store.focus = null;
          if (f) h.out?.(f.note);
          return true;
        }
        case "picked":
          // (Never stuck on it: a pick already let go is forgotten.)
          if (!h.threadOff()) wallUi.threadPicked = false;
          return true;
        case "tool":
          wallUi.tool = "select";
          return true;
        case "selection":
          h.deselect();
          return true;
        case "held":
          return true;
        case "beside":
          // (App's: the page put away, the Wall staying.)
          return false;
        case "columns":
          wallUi.pick("columns");
          return true;
      }
  }
  return false;
}
