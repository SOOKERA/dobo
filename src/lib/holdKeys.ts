// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A field asked for keeps the keyboard until a person's own hand moves it: a page whose editor is made a
// moment later takes the keyboard as it comes in, and what is typed for "This is a…" would go into the
// page's words. A press elsewhere is a hand; a key that leaves (Tab, Esc, Enter) is the field's to hear.
const pressed = { on: null as EventTarget | null, at: -Infinity };
let hears = 0;
const press = (e: Event) => ((pressed.on = e.target), (pressed.at = performance.now()));

/** `use:holdKeys={() => open}` on what has the field: as long as that says so (closing, it gives the keyboard
 * back itself). */
export function holdKeys(node: HTMLElement, open: () => boolean) {
  if (!hears++) addEventListener("pointerdown", press, true);
  /** (Something that insists has it in the end: never a fight.) */
  let times = 0;
  const out = (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!open() || !taken(node, e) || ++times > 4) return;
    queueMicrotask(() => open() && el.isConnected && !node.contains(document.activeElement) && el.focus({ preventScroll: true }));
  };
  node.addEventListener("focusout", out);
  return {
    destroy() {
      node.removeEventListener("focusout", out);
      if (!--hears) removeEventListener("pointerdown", press, true);
    },
  };
}
/** The keyboard left `node` for another part of the page with no press outside `node` just before. */
export function taken(node: HTMLElement | undefined, e: Pick<FocusEvent, "relatedTarget">): boolean {
  const to = e.relatedTarget as Node | null;
  if (!node || !to || node.contains(to)) return false;
  const byHand = performance.now() - pressed.at < 1000 && !(pressed.on instanceof Node && node.contains(pressed.on));
  return !byHand;
}
