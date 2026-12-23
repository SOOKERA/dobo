// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The three columns of a list that come from a note's tasks (6-project), as HTML for a table's row, as
// lib/cellHtml.ts makes a detail's: a bar and "3 of 4"; "Today 17:00", red when gone by; "Late", "Under way",
// "Not started", "Done". From the tasks alone: nothing here is ever set by hand. A note with no task says
// nothing. Their class names begin with `dc-` too (components/kinds/cells.css has the rest).
import "./boardCells.css";
import { esc } from "../../lib/cellHtml";
import { t, type Key } from "../../lib/i18n.svelte";
import { formatDueLong, hhmm } from "../../lib/time";
import type { Standing, TaskFacts } from "../../lib/taskFacts";

export interface BoardCellLook {
  /** The note's colour (CSS): its bar's. */
  colour: string;
  now: Date;
}
export const STANDING_WORDS: Readonly<Record<Standing, Key>> = { late: "Late (status)", under: "Under way (status)", none: "Not started (status)", done: "Done (status)" };

/** The bar alone, drawn for the eye (its words say it). */
export const barHtml = (f: TaskFacts, colour: string): string =>
  `<span class="dc-bar" style="--bar:${esc(colour)}" aria-hidden="true"><i style="width:${f.all ? Math.round((f.done / f.all) * 1000) / 10 : 0}%"></i></span>`;
export const statusHtml = (s: Standing): string => `<span class="dc-status ${s}">${esc(t(STANDING_WORDS[s]))}</span>`;

export function boardCellHtml(col: "progress" | "next" | "status", facts: TaskFacts, o: BoardCellLook): string {
  if (!facts.standing) return "";
  if (col === "status") return statusHtml(facts.standing);
  if (col === "progress") return `<span class="dc-progress">${barHtml(facts, o.colour)}<span class="dc-of">${esc(t("{a} of {b}", { a: facts.done, b: facts.all }))}</span></span>`;
  if (facts.next == null) return `<span class="dc-next no">${esc(t("None (next time)"))}</span>`;
  // (Little room: the day gives way, the hour always shows.)
  const [all, hour] = [formatDueLong(facts.next, o.now), hhmm(new Date(facts.next))];
  const day = all.endsWith(hour) ? all.slice(0, -hour.length).trimEnd() : "";
  return `<span class="dc-next${facts.next < o.now.getTime() ? " late" : ""}">${day ? `<span class="dc-t">${esc(day)}</span><span class="dc-hour">\u00a0${esc(hour)}</span>` : `<span class="dc-t">${esc(all)}</span>`}</span>`;
}

/** How a note stands, as it is said to a screen reader: "Late, 1 of 4 done, Yesterday 16:00". */
export function factsWords(f: TaskFacts, now: Date): string[] {
  if (!f.standing) return [];
  return [t(STANDING_WORDS[f.standing]), t("{a} of {b} done", { a: f.done, b: f.all }), ...(f.next == null ? [] : [formatDueLong(f.next, now)])];
}
