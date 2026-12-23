// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K3: the days of any Calendar layout as drop targets for a carried line, and the lines
// that can be carried from them; the When card asked for from a day's "+ Add" (CalendarDrop
// shows it, outside the day cards: a card's `content-visibility` would cut it).
// - `use:dropZone={key}` on a day (`key`: its dayKey; `{ key, whole: true }` where a drop anywhere
//   means "on the day": a strip day, a Month cell). While a line is carried over it, the day is
//   outlined in the accent (`data-drop-on`) and, among its lines, a mark shows where it would go
//   (`.drop-mark`, CalendarDrop's styles; a day not positioned is made so while it shows).
// - Its lines carry `data-drop-at` (their time) and `data-drop-of` (their task) (AgendaRow), and
//   `onpointerdown={(e) => carryLine(e, line)}` to be carried: a line that can be ticked (not
//   done, not a repeat's drawn or past time, not paused). Its head: `data-drop-head`.
import { itemDrag } from "./itemdrag.svelte";
import { boxState } from "./agendaView";
import type { AgendaLine } from "./agenda";
import type { Box, WhenFields } from "./dayDrop";

/** A day of the Calendar that takes a carried line (see above). */
export function dropZone(node: HTMLElement, arg: string | { key: string; whole?: boolean }) {
  let mark: HTMLElement | null = null;
  /** (A day not positioned itself: made so while its mark shows, for the mark's place.) */
  let placed = false;
  const set = (a: typeof arg) => {
    const o = typeof a === "string" ? { key: a } : a;
    node.dataset.dropDay = o.key;
    node.toggleAttribute("data-drop-whole", !!o.whole);
  };
  set(arg);
  // (Every day looks at the target as it changes: only a few attributes each, no layout read.)
  const stop = $effect.root(() => {
    $effect(() => {
      const t = itemDrag.target;
      const on = t?.kind === "day" && t.day === node.dataset.dropDay;
      node.toggleAttribute("data-drop-on", on);
      const y = on ? t!.mark : null;
      if (y == null) {
        mark?.classList.remove("on");
        // (The carry over: the mark goes, and the day is as it was.)
        if (mark && !itemDrag.item) {
          mark.remove();
          mark = null;
          if (placed) node.style.position = "";
          placed = false;
        }
        return;
      }
      if (!mark) {
        if (getComputedStyle(node).position === "static") {
          node.style.position = "relative";
          placed = true;
        }
        mark = document.createElement("span");
        mark.className = "drop-mark";
        mark.setAttribute("aria-hidden", "true");
        node.append(mark);
        // (Its first place without a glide: only a move from one gap to another glides.)
        mark.style.top = `${y}px`;
        void mark.offsetTop;
      }
      mark.style.top = `${y}px`;
      mark.classList.add("on");
    });
  });
  return {
    update: set,
    destroy() {
      stop();
      mark?.remove();
    },
  };
}

/** A press on a line of the Calendar: carried (itemdrag's `press`, after a few pixels) when it can
 * be moved. Its box, its buttons and an edit's field keep their own presses. */
export function carryLine(e: PointerEvent, line: AgendaLine) {
  if (e.button !== 0 || line.done || boxState(line) !== "tick") return;
  if ((e.target as Element).closest?.("button, input, textarea, a, [contenteditable], .acts")) return;
  itemDrag.press(e, line.item);
}

/** A line of the Calendar as it shows while carried, or while its slip waits on a day. */
export const isCarried = (line: AgendaLine) => {
  const id = line.item.id;
  return boxState(line) === "tick" && (itemDrag.item?.id === id || itemDrag.held?.it.id === id || itemDrag.away.includes(id));
};

/** The When card asked for by a day's "+ Add" (no time typed): its words, its day, where it opens,
 * and what Set and closing do. */
export interface WhenAsk {
  key: number;
  text: string;
  /** The time it starts on (09:00, today the next whole hour). */
  start: number;
  deadline: boolean;
  /** Its field, on screen: the card opens beside it. */
  near: Box;
  onSet: (w: WhenFields) => Promise<unknown>;
  onClose: (set: boolean) => void;
}
class WhenAsks {
  ask = $state.raw<WhenAsk | null>(null);
}
export const whenAsks = new WhenAsks();
