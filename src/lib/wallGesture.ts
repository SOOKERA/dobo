// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A gesture held by a pointer's button (1.5.0 pre-release audit G-M1). The Win key, Alt+Tab or a
// system dialog in the middle of a press take the mouse away, and no pointerup ever comes: the
// page only gets moves with no button held, or, for a gesture that captured its pointer, the
// capture lost. Each Wall gesture (a drag, a pull, a turn, a crop, a thread and its bend, a zone
// drawn, the lasso, a pan) and a note's picture carried out of its card end then as if let go,
// where the pointer was last seen with the button held (never where it comes back without it), as
// the pencil does (WallPencil). Pure of the page: the gesture gives its moves and its let-go.

/** What a gesture reads of a pointer's event. */
export type Pointerish = { pointerId: number; button: number; buttons: number };

/** The bit of `PointerEvent.buttons` for the button `PointerEvent.button` names (0: the main
 * one, a finger or a pen's tip; 1: the middle one; 2: the right one; then the side ones). */
export function buttonBit(button: number): number {
  if (button === 1) return 4;
  if (button === 2) return 2;
  return button > 2 && button < 31 ? 1 << button : 1;
}

/** What a held press gives its gesture: its moves (`move`), its capture lost (`lost`), and
 * `done`, called by the gesture's own end (its pointerup, its Esc, its pointercancel): the press
 * then lets go of nothing more, the page's focus included. */
export type Held<E> = { move: (ev: E) => void; lost: (ev: { pointerId: number }) => void; done: () => void; letGo: () => void };

/** A press held: `move` is told the moves of its pointer while its button is held (another
 * pointer's are let be); the first move without that button, the capture of its pointer lost
 * (`lost`, for a gesture that captured it), or the page losing the focus (`blur` on `on`: Alt+Tab,
 * the Win key, a dialog; a press inside Dobo never does that, and nothing comes while Dobo is
 * behind, so a drag held at the stage's edge would go on panning, 1.5.0 fix audit H1) lets it go
 * once: `letGo`, with the last move seen with the button held (null: none since the press).
 * `among`: the presses of a view, each there until it ends, so the view can let go of one still
 * going when it is taken off the page (fix audit H3). */
export function heldPress<E extends Pointerish>(
  press: Pointerish,
  move: (ev: E) => void,
  letGo: (last: E | null) => void,
  among?: Set<Held<E>>,
  on: EventTarget | undefined = typeof window === "undefined" ? undefined : window,
): Held<E> {
  const want = buttonBit(press.button);
  let last: E | null = null;
  let gone = false;
  const quit = () => {
    if (gone) return false;
    gone = true;
    on?.removeEventListener("blur", end);
    among?.delete(held);
    return true;
  };
  function end() {
    if (quit()) letGo(last);
  }
  const held: Held<E> = {
    move: (ev) => {
      if (gone || ev.pointerId !== press.pointerId) return;
      if (!(ev.buttons & want)) return end();
      last = ev;
      move(ev);
    },
    lost: (ev) => {
      if (ev.pointerId === press.pointerId) end();
    },
    done: () => void quit(),
    letGo: end,
  };
  on?.addEventListener("blur", end);
  among?.add(held);
  return held;
}
