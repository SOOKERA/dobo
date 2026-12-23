// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Calendar K6: Settings › Calendar (its choices read back as written, its words in both
// languages, found by its other words), the Undo words of the Calendar's steps, the tour's step,
// and the help pages that say it all.
import { afterEach, describe, expect, it } from "vitest";
import { NAMES_CHOICES, openOnChoices } from "./calendarChoices";
import { calendarNames, openLayout, openOn, showDone, showRepeats } from "./calendarSettings";
import { matchSettings, SYNONYMS, type Group } from "./settingsFind";
import { backWords } from "./undoWords";
import { PREFER, STEPS } from "./tourPlan";
import { i18n, t, tIn } from "./i18n.svelte";

afterEach(() => {
  i18n.choice = "en";
});

describe("Settings › Calendar", () => {
  it("offers Opens on only once there are layouts to choose from", () => {
    expect(openOnChoices(["agenda"])).toEqual([]);
    expect(openOnChoices(["agenda", "week", "month"]).map(([k]) => k)).toEqual(["last", "agenda", "week", "month"]);
  });

  it("every choice reads back as the setting it writes", () => {
    for (const [k] of openOnChoices(["agenda", "week", "month"])) {
      expect(openOn({ calendar_open_on: k })).toBe(k);
      expect(openLayout({ calendar_open_on: k, calendar_layout_last: "month" })).toBe(k === "last" ? "month" : k);
    }
    expect(NAMES_CHOICES.map(([k]) => k)).toEqual(["none", "note", "path"]);
    for (const [k] of NAMES_CHOICES) expect(calendarNames({ calendar_names: k })).toBe(k);
    // The switches: on by default, off only when turned off.
    expect([showDone({}), showDone({ calendar_show_done: false }), showRepeats({}), showRepeats({ calendar_show_repeats: false })]).toEqual([true, false, true, false]);
  });

  it("names each choice in both languages", () => {
    const all = [...openOnChoices(["agenda", "week", "month"]), ...NAMES_CHOICES].map(([, label]) => label);
    expect(all.map((l) => tIn("en", l))).toEqual(["Last used", "Agenda", "Week", "Month", "None", "Note", "Full path"]);
    expect(all.map((l) => tIn("fr", l))).toEqual(["Dernière vue", "Agenda", "Semaine", "Mois", "Aucun", "Note", "Chemin complet"]);
  });

  // What the section shows, roughly (one group per line), among a few others.
  const G: Group[] = [
    { section: "Notes", text: "Note size Small Normal Large" },
    { section: "Archive", text: "Archived notes Open the archive" },
    { section: "Calendar", text: "Open or close it Ctrl+Shift+A" },
    { section: "Calendar", text: "Opens on Last used Agenda Week Month" },
    { section: "Calendar", text: "Names on each line None Note Full path" },
    { section: "Calendar", text: "Show done tasks Struck through, on their day." },
    { section: "Reminders", text: "Default rhythm for deadlines End a line with ! to make a deadline." },
    { section: "Work hours", text: "Switch between Work and Personal by the clock" },
  ];
  const sections = (q: string) => [...new Set(G.filter((_, i) => matchSettings(q, G).show[i]).map((g) => g.section))];

  it("is found by the words people use for it, English and French, with or without accents", () => {
    for (const q of ["calendar", "agenda", "week", "month", "planner", "calendrier", "semaine", "mois", "échéances", "echeances", "jour par jour", "chemin", "noms", "répétitions"]) expect(sections(q), q).toEqual(["Calendar"]);
    expect(sections("schedule")).toEqual(["Calendar", "Work hours"]);
    // A line of it on its own words.
    expect(sections("full path")).toEqual(["Calendar"]);
    expect(SYNONYMS.calendar).toContain("calendrier");
  });
});

describe("the Calendar's Undo words", () => {
  it("say what an undo or a redo did, in plain words, for each of its steps", () => {
    expect(backWords("Moved to today", 0)).toBe("Time change undone");
    expect(backWords("Moved to another day", 0)).toBe("Time change undone");
    expect(backWords("Added on a day", 0)).toBe("Task taken out");
    expect(backWords("Filter saved", 0)).toBe("Filter taken out");
    expect(backWords("Filter deleted", 1)).toBe("Filter deleted again");
    expect(backWords("Filter changed", 0)).toBe("Filter back as it was");
    i18n.choice = "fr";
    expect(backWords("Moved to another day", 1)).toBe("Changement d’heure rétabli");
    expect(backWords("Filter renamed", 0)).toBe("Ancien nom remis");
    expect(backWords("Filter deleted", 0)).toBe("Filtre remis");
  });
});

describe("the tour's Calendar step", () => {
  it("comes right after giving a time, its bubble under the header's button", () => {
    expect(STEPS.indexOf("calendar")).toBe(STEPS.indexOf("time") + 1);
    expect(PREFER.calendar).toBe("below");
  });

  it("names its keys in both languages", () => {
    expect(t("See it on the calendar")).toBe("See it on the calendar");
    i18n.choice = "fr";
    expect(t("See it on the calendar")).toBe("Retrouvez-la dans le calendrier");
    expect(t("Everything with a time, day by day: click this button or press {keys}. The word “Next” opens it too.", { keys: "Ctrl+Maj+A" })).toContain("jour par jour : cliquez");
  });
});

describe("the Calendar's help", () => {
  const pages = import.meta.glob<string>(["/docs/help/*.md", "/docs/help/fr/*.md"], { query: "?raw", import: "default", eager: true });

  it("has its page in both languages, in both indexes, with the same parts", () => {
    const en = pages["/docs/help/calendar.md"];
    const fr = pages["/docs/help/fr/calendar.md"];
    expect(en).toBeTruthy();
    expect(fr).toBeTruthy();
    expect(pages["/docs/help/README.md"]).toContain("](calendar.md)");
    expect(pages["/docs/help/fr/README.md"]).toContain("](calendar.md)");
    const heads = (md: string) => [...md.matchAll(/^(#{1,3}) /gm)].map((m) => m[1]);
    expect(heads(fr)).toEqual(heads(en));
    // Its keys in the keyboard pages too.
    expect(pages["/docs/help/keyboard-shortcuts.md"]).toContain("Ctrl+Shift+A");
    expect(pages["/docs/help/fr/keyboard-shortcuts.md"]).toContain("Ctrl+Maj+A");
  });

  it("writes French with its spaces: none plain before : ; ! ? or inside « »", () => {
    const fr = pages["/docs/help/fr/calendar.md"];
    expect(fr.match(/ [:;!?»]/g)).toBeNull();
    expect(fr.match(/« /g)).toBeNull();
    expect(fr.match(/[^ ]:\s/g)).toBeNull();
    expect(fr.match(/[^ ][;!?]\s/g)).toBeNull();
  });
});
