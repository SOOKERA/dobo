// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A line of a menu pressed twice, as a double-click: the first press does what the line says, and the menu
// goes, or gives its place to a picker or a question. The second one landed on whatever had come there: a task
// linked to a thing nobody picked, a folder moved, a board opened. It is no choice: it reaches nothing.
// For every menu, here, once: heard on the window before anything else.

/** A double-click: this soon after (Windows' usual), this near. */
export const TWICE_MS = 500;
export const TWICE_PX = 8;

/** The menus, and the small cards and pickers that are menus too; never a tour's stations. */
const MENU = "[role=menu], [role=dialog]:not([aria-modal]), [role=alertdialog]:not([aria-modal])";
const LINE = "button, a[href], [role=menuitem], [role=option], [role=treeitem]";
const GONE = "[inert], [data-leaving]";

interface First {
  menu: Element;
  line: Element;
  x: number;
  y: number;
  at: number;
}
type Press = Pick<MouseEvent, "clientX" | "clientY" | "timeStamp" | "button"> & { target: EventTarget | null };

/** Whether a press is only the second one of a double-click on `first`'s line, landing elsewhere. A line
 * still there (one that turns on and off, a step) takes each press; so does a view that stays open. */
export function isSecond(first: First | null, e: Press): boolean {
  if (!first || e.button !== 0 || e.timeStamp - first.at > TWICE_MS || Math.hypot(e.clientX - first.x, e.clientY - first.y) > TWICE_PX) return false;
  const on = e.target as Element | null;
  const live = first.menu.isConnected && !first.menu.closest(GONE);
  if (!live || !on || !first.menu.contains(on)) return true;
  return first.menu.getAttribute("role") !== "dialog" && !(first.line.isConnected && !first.line.closest(GONE));
}

export function startSecondPress(win: Window = window) {
  let first: First | null = null;
  let eaten = false;
  const eat = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  win.addEventListener(
    "pointerdown",
    (e) => {
      eaten = isSecond(first, e);
      first = null;
      if (eaten) eat(e);
    },
    true,
  );
  for (const kind of ["mousedown", "click", "dblclick"] as const)
    win.addEventListener(
      kind,
      (e) => {
        // (By the keyboard, or by Dobo itself: no press.)
        if (!e.detail) return;
        if (eaten) return eat(e);
        if (kind !== "click") return;
        const line = (e.target as Element | null)?.closest?.(LINE);
        const menu = line?.closest(MENU);
        first = line && menu ? { menu, line, x: e.clientX, y: e.clientY, at: e.timeStamp } : null;
      },
      true,
    );
}
