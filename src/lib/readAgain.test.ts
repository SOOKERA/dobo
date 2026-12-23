// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A detail given another type (audit before 1.7.0, E4, E12): what was typed is read as the new type only
// where it says the whole of it by itself. Words that count from a day were typed another day; a zero in
// front (a telephone number, a code) would be lost. They stay as typed, and "Change…" counts them.
import { afterEach, describe, expect, it } from "vitest";
import { misread, readCell, rereadCell } from "./cells";
import { i18n } from "./i18n.svelte";

const NOW = new Date(2026, 11, 22, 12);
const was = { type: "text", options: {} } as const;
const date = { type: "date", options: {} } as const;
const number = { type: "number", options: { unit: "€" } } as const;
const again = (f: typeof date | typeof number, words: string) => rereadCell(was, f, words, NOW);

describe("a type changed, what was typed read again", () => {
  afterEach(() => void (i18n.choice = "en"));

  it("words that count from a day are never made a date, in either language: they stay, and are counted", () => {
    for (const lang of ["en", "fr"] as const) {
      i18n.choice = lang;
      const words =
        "today|tomorrow|Tomorrow|tonight|yesterday|Friday|fri|on Friday|next Friday|this Friday|Friday 25|in 3 days|3 days|in a week|next week|next month|this weekend|end of the month|the 15th|" +
        "aujourd’hui|aujourd'hui|demain|Demain|après-demain|hier|vendredi|ven.|vendredi prochain|vendredi 25|dans 3 jours|3 jours|dans une semaine|la semaine prochaine|le mois prochain|ce week-end|fin du mois|le 15|Mar";
      for (const w of words.split("|")) {
        expect(again(date, w), `${lang} ${w}`).toBeUndefined();
        expect(misread(date, w), `${lang} ${w}`).toBe(w);
      }
    }
    // (Typed in the date's own cell: from today, as ever.)
    expect(readCell(date, "tomorrow", NOW)).toEqual({ ok: true, cell: "2026-12-23" });
  });

  it("a day without its year stays words: which year it was typed in isn't known (G7)", () => {
    for (const w of ["22 Nov", "Nov 22", "1 May", "1er mars", "22/11", "10.11", "Friday 25 December", "mar. 22 déc."])
      for (const now of [NOW, new Date(2026, 3, 2, 12), new Date(2027, 6, 1, 12)]) {
        expect(rereadCell(was, date, w, now), w).toBeUndefined();
        expect(misread(date, w), w).toBe(w);
      }
    // (Typed in the date's own cell: the nearest one, kept with its year, and never moved after.)
    expect(readCell(date, "1 May", new Date(2026, 3, 2, 12))).toEqual({ ok: true, cell: "2026-05-01" });
    expect(rereadCell(date, { type: "text", options: {} }, "2026-05-01", NOW)).toBeUndefined();
    expect(rereadCell(was, date, "2026-05-01", NOW)).toBeUndefined();
  });

  it("a date that says its day by itself is one", () => {
    const all = { "22 Nov 2026": "2026-11-22", "Nov 22, 2026": "2026-11-22", "22/11/2025": "2025-11-22", "1er mars 2027": "2027-03-01", "Friday 25 December 2026": "2026-12-25", "le 3 janvier 2024": "2024-01-03" };
    for (const [w, is] of Object.entries(all)) expect(again(date, w), w).toBe(is);
  });

  it("a number with a zero in front, or a telephone's +, stays words, and is counted", () => {
    for (const w of ["0612345678", "007", "00", "-07", "007 €", "€ 007", "+33612345678"]) {
      expect(again(number, w), w).toBeUndefined();
      expect(misread(number, w), w).toBe(w);
    }
    for (const [w, is] of [["412", 412], ["0", 0], ["0.5", 0.5], ["-0.5", -0.5], ["12 €", 12], ["+5", 5], ["1,920", 1920], ["100", 100]] as const) expect(again(number, w), w).toBe(is);
    expect(readCell(number, "007", NOW)).toEqual({ ok: true, cell: 7 });
    // (Its unit changed later: still words.)
    expect(rereadCell(number, { type: "number", options: { unit: "h" } }, "007", NOW)).toBeUndefined();
  });
});
