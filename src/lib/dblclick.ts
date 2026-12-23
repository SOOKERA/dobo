// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A double-click that lands on a button (or another control) inside a header belongs to that
// control: it just does its own thing twice (fold, then unfold). Only a double-click on the
// header itself, its title or its plain text, starts renaming.

type Closest = { closest?: (selector: string) => unknown };

const CONTROLS = "button, a, input, textarea, select, [role=button], [role=menuitem], [contenteditable]";

/** True when the double-click came from a control inside `within` (or from `within` being one). */
export function fromControl(e: { target: EventTarget | null }, within?: unknown): boolean {
  const target = e.target as Closest | null;
  if (!target || typeof target.closest !== "function") return false;
  const hit = target.closest(CONTROLS);
  return !!hit && hit !== within;
}

/** A click that brings a page where it was pressed: the second click of a double click, on its way, is
 * for nothing (it would land on what just came there: ‹ Back, a task's box). */
export function onlyOnce(e: Pick<MouseEvent, "clientX" | "clientY" | "detail">, on: Pick<Window, "addEventListener" | "removeEventListener"> = window) {
  // (From the keyboard: no second click.)
  if (!e.detail) return;
  const names = ["pointerdown", "mousedown", "click", "dblclick"] as const;
  const none = (ev: Event) => {
    const m = ev as MouseEvent;
    if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 6) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  };
  for (const n of names) on.addEventListener(n, none, { capture: true });
  setTimeout(() => {
    for (const n of names) on.removeEventListener(n, none, { capture: true });
  }, 500);
}
