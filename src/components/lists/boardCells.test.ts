// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How a note stands, in a list's row: worked out from its tasks, said in both languages; the hour is a part of
// its own, so a narrow column cuts the day and never the time.
import { afterEach, describe, expect, it, vi } from "vitest";
import { i18n } from "../../lib/i18n.svelte";
import { taskFacts } from "../../lib/taskFacts";
import { boardCellHtml, factsWords } from "./boardCells";

vi.mock("./boardCells.css", () => ({}));
const now = new Date(2026, 11, 15, 10, 30);
const at = (day: number, h: number) => new Date(2026, 11, day, h).getTime();
const task = (done: boolean, due: number | null = null) => ({ kind: "task" as const, done_at: done ? 1 : null, due_at: due, parent_id: null });
const look = { colour: "#c66", now };
const words = (html: string) => html.replace(/<[^>]*>/g, "").replace(/[\u00a0\u202f]/g, " ");
afterEach(() => void (i18n.choice = "en"));

describe("a board's three columns", () => {
  it("late, under way, not started, done, and how many", () => {
    const f = [taskFacts([task(true), task(false, at(14, 16))], +now), taskFacts([task(true), task(false, at(15, 17))], +now), taskFacts([task(false)], +now), taskFacts([task(true)], +now)];
    expect(f.map((x) => words(boardCellHtml("status", x, look)))).toEqual(["Late", "Under way", "Not started", "Done"]);
    expect(f.map((x) => words(boardCellHtml("progress", x, look)))).toEqual(["1 of 2", "1 of 2", "0 of 1", "1 of 1"]);
    expect(f.map((x) => words(boardCellHtml("next", x, look)))).toEqual(["Yesterday 16:00", "Today 17:00", "None", "None"]);
    expect(factsWords(f[0], now)).toEqual(["Late", "1 of 2 done", "Yesterday 16:00"]);
    i18n.choice = "fr";
    expect(f.map((x) => words(boardCellHtml("status", x, look)))).toEqual(["En retard", "En cours", "Pas commencé", "Terminé"]);
    expect(words(boardCellHtml("next", f[1], look))).toBe("Aujourd’hui 17:00");
  });

  it("the hour apart from the day, in either language and on either clock", () => {
    for (const lang of ["en", "fr"] as const)
      for (const twelve of [false, true])
        for (const due of [at(14, 16), at(15, 17), at(16, 9), at(18, 8), new Date(2027, 10, 24, 9).getTime()]) {
          i18n.choice = lang;
          i18n.hour12 = twelve;
          const html = boardCellHtml("next", taskFacts([task(false, due)], +now), look);
          const hour = /<span class="dc-hour">([^<]*)<\/span>/.exec(html)?.[1].trim();
          expect(hour, html).toMatch(/^\d{1,2}:\d{2}/);
          expect(words(html).endsWith(hour!.replace(/[\u00a0\u202f]/g, " "))).toBe(true);
        }
    i18n.hour12 = false;
  });

  it("a note with no task says nothing", () => {
    for (const col of ["progress", "next", "status"] as const) expect(boardCellHtml(col, taskFacts([], +now), look)).toBe("");
  });
});
