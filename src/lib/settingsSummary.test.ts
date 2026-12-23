// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The one quiet line under each page's name in Settings' contents (lib/settingsSummary.ts),
// every page and state, in English and in French.
import { afterEach, describe, expect, it } from "vitest";
import { summaryOf, type SummaryInput } from "./settingsSummary";
import { i18n } from "./i18n.svelte";
import { PAGES } from "./settingsNav";

const NOW = new Date(2026, 11, 17, 9, 12).getTime();
const DAY = 86_400_000;
const NB = " ";

/** A sample: docked, right, Narrow, Follow Windows, English, 24-hour, 2 screens… */
const SAMPLE: SummaryInput = {
  appearance: "windows",
  lang: "en",
  clock12: false,
  mode: "docked",
  side: "right",
  onTop: false,
  width: 420,
  preset: "Narrow",
  screens: 2,
  screen: "mouse",
  day: { start: "08:00", end: "22:00" },
  workOn: true,
  rhythm: "normal",
  calendarOpensOn: "last",
  shortcuts: { toggle: "Ctrl+Shift+Space", dump: "Ctrl+Shift+D", search: "Ctrl+F" },
  lastBackup: NOW - 60_000,
  backupAuto: true,
  archived: 6,
  trashed: 2,
  version: "1.5.3",
  update: "current",
  updateError: false,
  latest: null,
  kind: "installed",
  now: NOW,
};
const fr = () => {
  i18n.choice = "fr";
  i18n.hour12 = false;
};
afterEach(() => {
  i18n.choice = "system";
  i18n.hour12 = false;
});
const sum = (page: Parameters<typeof summaryOf>[0], o: Partial<SummaryInput> = {}) => summaryOf(page, { ...SAMPLE, ...o });

describe("Settings' summaries: the sample, in English", () => {
  it("every page says something", () => {
    for (const p of PAGES) expect(sum(p.key), p.key).not.toBe("");
  });
  it("as SUMMARY draws them", () => {
    expect(sum("general")).toBe("Follow Windows · English · 24-hour");
    expect(sum("window")).toBe("Docked, on the right · Narrow · 2 screens");
    expect(sum("days")).toBe("My day 08:00 – 22:00 · Work hours on · Normal rhythm");
    expect(sum("calwall")).toBe("Ctrl+Shift+A · Ctrl+Shift+W · Opens on the last used");
    expect(sum("keyboard")).toBe("Ctrl+Shift+Space · Ctrl+Shift+D · Ctrl+F");
    expect(sum("notes")).toBe("Backed up today · 6 archived · 2 in the Trash");
    expect(sum("help")).toBe("Quick tour · All keys and gestures · Report a problem");
    expect(sum("updates")).toBe("Dobo 1.5.3 · Up to date · Installed");
  });
  it("nothing known yet says nothing (no page invents a value)", () => {
    for (const p of ["general", "window", "days", "keyboard", "notes", "updates"] as const) expect(summaryOf(p, {}), p).toBe("");
  });
});

describe("General", () => {
  it("each appearance, the language in effect in its own words, the clock", () => {
    expect(sum("general", { appearance: "light" })).toBe("Light · English · 24-hour");
    expect(sum("general", { appearance: "dark", clock12: true })).toBe("Dark · English · 12-hour (AM/PM)");
    expect(sum("general", { appearance: "hours", lang: "fr" })).toBe("By hours · Français · 24-hour");
  });
  it("in French", () => {
    fr();
    expect(sum("general", { lang: "fr" })).toBe(`Comme Windows · Français · 24${NB}h`);
    expect(sum("general", { appearance: "hours", clock12: true, lang: "fr" })).toBe(`Selon l’heure · Français · 12${NB}h (AM/PM)`);
    expect(sum("general", { lang: "en" }).split(" · ")[1]).toBe("English");
  });
});

describe("Window", () => {
  it("docked, each side; a width of your own", () => {
    expect(sum("window", { side: "left" })).toBe("Docked, on the left · Narrow · 2 screens");
    expect(sum("window", { preset: null, width: 530.4 })).toBe("Docked, on the right · Custom · 530 px · 2 screens");
  });
  it("floating: no docked width; Always on top when on", () => {
    expect(sum("window", { mode: "floating" })).toBe("Floating · 2 screens");
    expect(sum("window", { mode: "floating", onTop: true })).toBe("Floating · Always on top · 2 screens");
  });
  it("one screen says nothing; a fixed one is named", () => {
    expect(sum("window", { screens: 1 })).toBe("Docked, on the right · Narrow");
    expect(sum("window", { screens: 0 })).toBe("Docked, on the right · Narrow");
    expect(sum("window", { screens: 3, screen: 2 })).toBe("Docked, on the right · Narrow · Screen 2");
    expect(sum("window", { screens: 3 })).toBe("Docked, on the right · Narrow · 3 screens");
  });
  it("in French", () => {
    fr();
    expect(sum("window")).toBe("Ancré, à droite · Étroit · 2 écrans");
    expect(sum("window", { side: "left", preset: null, width: 600 })).toBe("Ancré, à gauche · Sur mesure · 600 px · 2 écrans");
    expect(sum("window", { mode: "floating", onTop: true, screens: 2, screen: 1 })).toBe("Flottant · Toujours au premier plan · Écran 1");
  });
});

describe("Days and reminders", () => {
  it("the day on the clock shown, work hours, each rhythm", () => {
    expect(sum("days", { workOn: false, rhythm: "gentle" })).toBe("My day 08:00 – 22:00 · No work hours · Gentle rhythm");
    expect(sum("days", { rhythm: "insistent" }).endsWith("Insistent rhythm")).toBe(true);
    expect(sum("days", { rhythm: "custom" }).endsWith("Custom rhythm")).toBe(true);
    i18n.hour12 = true;
    expect(sum("days", { day: { start: "07:30", end: "23:00" } }).startsWith(`My day 7:30${NB}AM – 11:00${NB}PM`)).toBe(true);
  });
  it("in French", () => {
    fr();
    expect(sum("days")).toBe("Ma journée 08:00 – 22:00 · Heures de travail actives · Rythme normal");
    expect(sum("days", { workOn: false, rhythm: "gentle" })).toBe("Ma journée 08:00 – 22:00 · Sans heures de travail · Rythme doux");
    expect(sum("days", { rhythm: "insistent" }).endsWith("Rythme insistant")).toBe(true);
    expect(sum("days", { rhythm: "custom" }).endsWith("Rythme sur mesure")).toBe(true);
  });
});

describe("Calendar and Wall", () => {
  it("its two keys, then where the Calendar opens", () => {
    expect(sum("calwall", { calendarOpensOn: "agenda" })).toBe("Ctrl+Shift+A · Ctrl+Shift+W · Opens on the Agenda");
    expect(sum("calwall", { calendarOpensOn: "week" })).toBe("Ctrl+Shift+A · Ctrl+Shift+W · Opens on the week");
    expect(sum("calwall", { calendarOpensOn: "month" })).toBe("Ctrl+Shift+A · Ctrl+Shift+W · Opens on the month");
  });
  it("in French, the keys as Windows names them", () => {
    fr();
    expect(sum("calwall")).toBe("Ctrl+Maj+A · Ctrl+Maj+W · S’ouvre sur la dernière vue");
    expect(sum("calwall", { calendarOpensOn: "agenda" }).endsWith("S’ouvre sur l’agenda")).toBe(true);
    expect(sum("calwall", { calendarOpensOn: "week" }).endsWith("S’ouvre sur la semaine")).toBe(true);
    expect(sum("calwall", { calendarOpensOn: "month" }).endsWith("S’ouvre sur le mois")).toBe(true);
  });
});

describe("Keyboard", () => {
  it("the three shortcuts as set", () => {
    expect(sum("keyboard", { shortcuts: { toggle: "Ctrl+Alt+Z", dump: "Ctrl+Shift+D", search: "Ctrl+F" } })).toBe("Ctrl+Alt+Z · Ctrl+Shift+D · Ctrl+F");
    fr();
    expect(sum("keyboard")).toBe("Ctrl+Maj+Espace · Ctrl+Maj+D · Ctrl+F");
  });
});

describe("Your notes", () => {
  it("today, yesterday, a day before, none, off", () => {
    expect(sum("notes", { lastBackup: NOW - DAY })).toBe("Backed up yesterday · 6 archived · 2 in the Trash");
    // (By the calendar: last night at 23:50 is yesterday.)
    expect(sum("notes", { lastBackup: new Date(2026, 11, 16, 23, 50).getTime() }).startsWith("Backed up yesterday")).toBe(true);
    expect(sum("notes", { lastBackup: NOW - 3 * DAY }).startsWith("Backed up on 14 Dec")).toBe(true);
    // (Another year's says which: 400 days old, it isn't last month's.)
    expect(sum("notes", { lastBackup: NOW - 400 * DAY }).startsWith("Backed up on 12 Nov 2025 ·")).toBe(true);
    expect(sum("notes", { lastBackup: null })).toBe("No backup yet · 6 archived · 2 in the Trash");
    expect(sum("notes", { backupAuto: false })).toBe("Daily backup off · 6 archived · 2 in the Trash");
    expect(sum("notes", { lastBackup: undefined })).toBe("6 archived · 2 in the Trash");
  });
  it("zeros left out; one archived", () => {
    expect(sum("notes", { archived: 0, trashed: 0 })).toBe("Backed up today");
    expect(sum("notes", { archived: 1, trashed: 0 })).toBe("Backed up today · 1 archived");
    expect(sum("notes", { archived: 0, trashed: 1 })).toBe("Backed up today · 1 in the Trash");
  });
  it("in French, archivée agreeing with the number", () => {
    fr();
    expect(sum("notes")).toBe("Sauvegardé aujourd’hui · 6 archivées · 2 dans la corbeille");
    expect(sum("notes", { lastBackup: NOW - DAY, archived: 1 })).toBe("Sauvegardé hier · 1 archivée · 2 dans la corbeille");
    expect(sum("notes", { lastBackup: NOW - 3 * DAY, archived: 0, trashed: 0 })).toBe("Sauvegardé le 14 déc.");
    expect(sum("notes", { lastBackup: NOW - 400 * DAY, archived: 0, trashed: 0 })).toBe("Sauvegardé le 12 nov. 2025");
    expect(sum("notes", { lastBackup: null, archived: 0, trashed: 0 })).toBe("Pas encore de sauvegarde");
    expect(sum("notes", { backupAuto: false, archived: 0, trashed: 0 })).toBe("Sauvegarde quotidienne coupée");
  });
});

describe("Help", () => {
  it("the quick tour, All keys, Report a problem", () => {
    fr();
    expect(sum("help")).toBe("Visite rapide · Toutes les touches et les gestes · Signaler un problème");
  });
});

describe("Updates and about", () => {
  it("each state of the update", () => {
    expect(sum("updates", { update: "ready", latest: "1.5.4" })).toBe("Dobo 1.5.3 · 1.5.4 ready · Installed");
    expect(sum("updates", { update: "checking" })).toBe("Dobo 1.5.3 · Checking… · Installed");
    expect(sum("updates", { update: "idle", updateError: true })).toBe("Dobo 1.5.3 · Couldn’t check · Installed");
    // A newer one found: the check worked, also when its download didn't.
    expect(sum("updates", { update: "out", latest: "1.5.4", updateError: true })).toBe("Dobo 1.5.3 · 1.5.4 is out · Installed");
    expect(sum("updates", { update: "out", latest: "1.5.4" })).toBe("Dobo 1.5.3 · 1.5.4 is out · Installed");
    expect(sum("updates", { update: "idle" })).toBe("Dobo 1.5.3 · Installed");
    expect(sum("updates", { kind: "portable" })).toBe("Dobo 1.5.3 · Up to date · Portable");
    expect(sum("updates", { version: "", kind: undefined })).toBe("Up to date");
  });
  it("in French", () => {
    fr();
    expect(sum("updates")).toBe("Dobo 1.5.3 · À jour · Installé");
    expect(sum("updates", { update: "ready", latest: "1.5.4" })).toBe("Dobo 1.5.3 · 1.5.4 prêt · Installé");
    expect(sum("updates", { update: "checking", kind: "portable" })).toBe("Dobo 1.5.3 · Recherche… · Portable");
    expect(sum("updates", { update: "out", latest: "1.5.4", updateError: true })).toBe("Dobo 1.5.3 · 1.5.4 disponible · Installé");
    expect(sum("updates", { update: "idle", updateError: true, kind: "dev" })).toBe("Dobo 1.5.3 · Vérification impossible · Version de développement");
  });
});
