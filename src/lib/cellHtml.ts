// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A detail's value as HTML, made at once: a list of a thousand rows writes whole rows so (a
// component for each cell costs twice as much), and a page's details, a card and a table then show
// the very same thing. Its looks: components/kinds/cells.css, whose names are its own (`dc-`), as the
// writing's page.css styles what is inside a list too.
//
// What can be pressed in it says so: `data-href` (a web address, opened outside Dobo), `data-to` (a
// thing, followed), `data-tick` (a tick, turned); whoever shows it hears the press (`pressOf`).
import { showCell, type LookOf, type Shown } from "./cells";
import type { Cell, ThingField } from "./types";
import type { ThingLook } from "./writing/setup";

const MARKS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Words put in HTML, or in an attribute between quotes: never a tag, never a way out. */
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => MARKS[c]);

/** A thing's sign: the board's square (a kind's own board, "Books": that kind's symbol in its place), its
 * kind's symbol white in its colour, a note's dot. */
export function signHtml(look: ThingLook): string {
  const kindBoard = look.sign === "board" && !!look.symbol;
  const sort = kindBoard ? "kind-board" : look.sign === "board" || look.sign === "note" ? look.sign : "symbol";
  return `<span class="dc-sign ${sort}" data-sign="${esc(kindBoard ? look.symbol! : look.sign)}"${look.colour ? ` style="--sign:${esc(look.colour)}"` : ""} aria-hidden="true"></span>`;
}
/** A thing's sign and name, followed when pressed. */
export const thingHtml = (address: string, look: ThingLook): string =>
  `<span class="dc-thing" data-to="${esc(address)}"${look.away ? ` data-away="${esc(look.away)}"` : ""}>${signHtml(look)}<span class="dc-t">${esc(look.name)}</span></span>`;

/** `label`: what a tick is ("Paid"), for a screen reader. `still`: only to read. */
export interface CellLook {
  label?: string;
  still?: boolean;
  now?: Date;
  long?: boolean;
}
export function shownHtml(s: Shown, o: CellLook = {}): string {
  switch (s.as) {
    case "nothing":
      return "";
    case "why":
      return `<span class="dc-why" data-tip="${esc(s.why)}" aria-label="${esc(s.why)}">–</span>`;
    case "tick":
      return `<span class="dc-tick${s.on ? " on" : ""}" role="checkbox" aria-checked="${s.on}"${o.still ? ' aria-readonly="true"' : " data-tick"}${o.label ? ` aria-label="${esc(o.label)}"` : ""}></span>`;
    case "choices":
      return s.choices.map((c) => `<span class="dc-choice"${c.colour ? ` data-colour="${esc(c.colour)}"` : ""}>${esc(c.name)}</span>`).join("");
    case "things":
      return s.things.map((x) => thingHtml(x.address, x.look)).join("");
    case "web":
      return `<span class="dc-web dc-t" role="link" data-href="${esc(s.href)}">${esc(s.text)}</span>`;
    default:
      return `<span class="dc-${s.as} dc-t">${esc(s.text)}</span>`;
  }
}
/** A detail's cell, as HTML. `look`: links.svelte.ts `thingLook`. */
export function cellHtml(f: Pick<ThingField, "type" | "options" | "name">, cell: Cell | null | undefined, look: LookOf, o: CellLook = {}): string {
  return shownHtml(showCell(f, cell, look, o), { label: f.name, still: f.type === "calc", ...o });
}

/** What a press on a cell's HTML is on (null: the cell itself). */
export type Pressed = { href: string } | { to: string } | { tick: true };
export function pressOf(target: EventTarget | null): Pressed | null {
  const el = (target as Element | null)?.closest?.<HTMLElement>("[data-href], [data-to], [data-tick]");
  if (!el) return null;
  if (el.dataset.href) return { href: el.dataset.href };
  return el.dataset.to ? { to: el.dataset.to } : "tick" in el.dataset ? { tick: true } : null;
}
