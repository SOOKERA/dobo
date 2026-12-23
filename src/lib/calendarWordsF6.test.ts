// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar full-audit fix F6 (words): the wording rules the fixes added, in English and French.
import { afterEach, describe, expect, it } from "vitest";
import { i18n, isKey, t } from "./i18n.svelte";
import { formatDueInline } from "./time";

afterEach(() => {
  i18n.choice = "en";
});

const thu = new Date(2026, 10, 19, 10, 0);
const at = (d: number, h: number) => new Date(2026, 10, 19 + d, h, 0).getTime();

describe("a time after a colon (\"Added: tomorrow 15:00\")", () => {
  it("today, tomorrow and yesterday in lower case; a weekday or a date as it is", () => {
    expect(formatDueInline(at(1, 15), thu)).toBe("tomorrow 15:00");
    expect(formatDueInline(at(0, 15), thu)).toBe("today 15:00");
    expect(formatDueInline(at(2, 9), thu)).toBe("Sat 09:00");
    expect(t("Added: {when}", { when: formatDueInline(at(1, 15), thu) })).toBe("Added: tomorrow 15:00");
  });
  it("French too: « Ajoutée : demain 15:00 »", () => {
    i18n.choice = "fr";
    expect(t("Added: {when}", { when: formatDueInline(at(1, 15), thu) })).toBe("Ajoutée : demain 15:00");
    expect(formatDueInline(at(2, 9), thu)).toBe("sam. 09:00");
  });
});

describe("the Calendar's words in Settings, the filter card and its empty states", () => {
  it("each has its French (a key missing would show the English in French)", () => {
    for (const k of [
      "Shift+F10 · Menu key",
      "on a late line: Today, Tomorrow, Pick a day…",
      "in the Month’s days: a day or a week, the week’s first or last day (in the grid, Enter opens the day in the Agenda)",
      "Shift+Page Up / Down",
      "in the Month’s days: a year before or after",
      "back to the board, as you left it (from a day opened from the Month: back to the Month)",
      "Click a line in the Calendar",
      "changes its words (right-click: its menu)",
      "Click a day’s number in the Month",
      "opens that day in the Agenda",
      "“{name}” has no {space} boards.",
      "“{name}” has no boards.",
      "No boards are picked.",
    ])
      expect(isKey(k), k).toBe(true);
  });
  it("boards left out of the list: “nothing timed”, one and many", () => {
    expect(t("{n} boards with nothing timed aren’t listed", { n: 1 })).toBe("1 board with nothing timed isn’t listed");
    expect(t("{n} boards with nothing timed aren’t listed", { n: 2 })).toBe("2 boards with nothing timed aren’t listed");
    i18n.choice = "fr";
    expect(t("{n} boards with nothing timed aren’t listed", { n: 1 })).toBe("1 tableau sans tâche datée n’est pas listé");
    expect(t("“{name}” has no {space} boards.", { name: "Maison", space: "Travail" })).toBe("« Maison » n’a aucun tableau dans l’espace Travail.");
    expect(t("Calendar layouts")).toBe("Vues du calendrier");
    expect(t("Changes to it are kept")).toBe("Vos changements y sont gardés");
  });
  it("a filter's name stays as typed in the boards' head: the words around it split cleanly", () => {
    for (const lang of ["en", "fr"] as const) {
      i18n.choice = lang;
      const parts = t("Boards in “{name}”", { name: "\u{E000}" }).split("\u{E000}");
      expect(parts.length, lang).toBe(2);
      expect(parts.join("Acme"), lang).toBe(t("Boards in “{name}”", { name: "Acme" }));
    }
  });
});
