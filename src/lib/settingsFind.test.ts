// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import {
  fold,
  matchSettings,
  SYNONYMS,
  terms,
  wordAt,
  type Group,
} from "./settingsFind";

// What Settings' pages show, roughly (one group per row): its page and part, its bucket, and a
// name for the tests (`id`, the old section's or the row's own).
type T = Group & { id: string };
const G: T[] = [
  {
    id: "Appearance",
    section: "General",
    key: "look",
    text: "Appearance Light Dark Follow Windows By hours Dark mode darkens the app and the notes",
  },
  {
    id: "Language",
    section: "General",
    key: "language",
    text: "Language / Langue Follow Windows English Français",
  },
  {
    id: "Clock",
    section: "General",
    key: "clock",
    text: "Clock 12-hour (AM/PM) 24-hour",
  },
  {
    id: "Note size",
    section: "General",
    key: "size",
    text: "Note size Also Ctrl+wheel Small Normal Large",
  },
  {
    id: "Start",
    section: "General",
    key: "launch",
    text: "Start Dobo with Windows Reminders only ring while it runs",
  },
  {
    id: "Window",
    section: "Window",
    key: "window",
    text: "Docked to the edge A floating window",
  },
  {
    id: "Window",
    section: "Window",
    key: "window",
    text: "Side of the screen Left Right",
  },
  {
    id: "Window",
    section: "Window",
    key: "window",
    text: "Width Narrow Medium Wide Or drag the panel’s inner edge.",
  },
  {
    id: "Screen",
    section: "Window Screen",
    key: "screen",
    text: "Show on Screen with the mouse One screen",
  },
  {
    id: "My day",
    section: "Days and reminders My day",
    key: "my day",
    text: "Starts at Ends at",
  },
  {
    id: "Work hours",
    section: "Days and reminders Work hours",
    key: "work hours",
    text: "Switch between Work and Personal by the clock",
  },
  {
    id: "Reminders",
    section: "Days and reminders Reminders",
    key: "reminders",
    text: "Default rhythm for deadlines End a line with ! to make a deadline.",
  },
  {
    id: "Dates",
    section: "Days and reminders Reminders",
    key: "dates",
    text: "Dates written in a note Ask Automatic Off",
  },
  {
    id: "Reminders",
    section: "Days and reminders Tidy the Inbox",
    key: "reminders",
    text: "Tidy the Inbox Every day at When things wait",
  },
  {
    id: "Calendar",
    section: "Calendar and Wall Calendar",
    key: "calendar",
    text: "Open or close it Ctrl+Shift+A Opens on Last used Agenda Week Month Names on each line",
  },
  {
    id: "Keyboard",
    section: "Keyboard",
    key: "keyboard",
    text: "Open or hide Dobo, from anywhere Ctrl+Shift+Space Change",
  },
  {
    id: "Backups",
    section: "Your notes Backups",
    key: "backups",
    text: "Back up every day A copy of your notes and pictures",
  },
  {
    id: "Backups",
    section: "Your notes Backups",
    key: "backups",
    text: "Your backups Restore…",
  },
  {
    id: "Archive",
    section: "Your notes Archive and Trash",
    key: "archive",
    text: "Archived notes None yet.",
  },
  {
    id: "Archive",
    section: "Your notes Archive and Trash",
    key: "archive",
    text: "Trash Empty.",
  },
  {
    id: "Sticky",
    section: "Your notes On this computer",
    key: "start",
    text: "Bring in the notes from Windows Sticky Notes Import",
  },
  {
    id: "Data folder",
    section: "Your notes On this computer",
    key: "about",
    text: "Data folder C:\\Dobo Open folder",
  },
  {
    id: "About",
    section: "Updates and about About",
    key: "about",
    text: "Dobo 1.0.0 Portable",
  },
];
const sections = (q: string, g: T[] = G) => [
  ...new Set(g.filter((_, i) => matchSettings(q, g).show[i]).map((x) => x.id)),
];

describe("Settings search", () => {
  it("shows everything when nothing is typed", () => {
    expect(matchSettings("", G).show.every(Boolean)).toBe(true);
    expect(matchSettings("   ", G).show.every(Boolean)).toBe(true);
  });

  it("finds words people use for a section", () => {
    expect(sections("dark")).toEqual(["Appearance"]);
    expect(sections("theme")).toEqual(["Appearance"]);
    expect(sections("night")).toEqual(["Appearance", "My day"]);
    expect(sections("hotkey")).toEqual(["Keyboard"]);
    expect(sections("shortcut")).toEqual(["Keyboard"]);
    // (Start with Windows by its own words; the Sticky Notes row, moved to Your notes, keeps the old
    // Start section's.)
    expect(sections("startup")).toEqual(["Start", "Sticky"]);
    expect(sections("boot")).toEqual(["Start", "Sticky"]);
    expect(sections("sticky")).toEqual(["Sticky"]);
    expect(sections("restore")).toEqual(["Backups"]);
    expect(sections("snooze")).toEqual(["Reminders"]);
    expect(sections("nag")).toEqual(["Reminders"]);
    expect(sections("notification")).toEqual(["Reminders"]);
    expect(sections("dock")).toEqual(["Window"]);
    expect(sections("on top")).toEqual(["Window"]);
  });

  it("finds the archive, English and French", () => {
    for (const q of [
      "archive",
      "archived",
      "archives",
      "archivées",
      "archivees",
      "corbeille",
      "put away",
    ])
      expect(sections(q), q).toEqual(["Archive"]);
  });

  it("finds where the notes are kept (installed or portable): the Data folder row, moved to Your notes, keeps About's words", () => {
    for (const q of [
      "installed",
      "portable",
      "version",
      "données",
      "emplacement",
      "a propos",
      "confidentialité",
    ])
      expect(sections(q), q).toEqual(["Data folder", "About"]);
    for (const q of [
      "data folder",
      "where are my notes",
      "dossier des données",
      "où sont mes notes",
    ])
      expect(sections(q), q).toContain("Data folder");
  });

  it("finds Updates, English and French, with or without accents", () => {
    const U: T[] = [
      ...G,
      // (As Settings shows it: the version line with its state and button, then the switch.)
      {
        id: "Updates",
        section: "Updates and about Updates",
        key: "updates",
        text: "Dobo 1.2.0 · Installed You’re up to date. Last checked Tue 24 Nov, 10:24. Dobo looks once a day. Check for updates",
      },
      {
        id: "Updates",
        section: "Updates and about Updates",
        key: "updates",
        text: "Check for updates automatically A new version is downloaded and checked, then used the next time Dobo starts.",
      },
      {
        id: "Updates",
        section: "Updates and about Updates",
        key: "updates",
        text: "What’s new What this version brings. Read",
      },
    ];
    // ("update" is in its page's name, Updates and about: About shows with it, as a page named.)
    for (const q of ["update", "updates"])
      expect(sections(q, U), q).toEqual(["About", "Updates"]);
    for (const q of [
      "mise à jour",
      "mises a jour",
      "upgrade",
      "new version",
      "check for updates",
      "mettre à jour",
      "nouvelle version",
      "redémarrer",
      "up to date",
      "latest version",
      "dernière version",
      "once a day",
      "une fois par jour",
    ])
      expect(sections(q, U), q).toEqual(["Updates"]);
    for (const q of [
      "what's new",
      "what’s new",
      "whats new",
      "changelog",
      "release notes",
      "nouveautés",
      "nouveautes",
      "quoi de neuf",
    ])
      expect(sections(q, U), q).toEqual(["Updates"]);
    // (The Data folder's row lives on Your notes, with About's words: "notes" and "version" both.)
    expect(sections("notes de version", U)).toEqual(["Data folder", "Updates"]);
    // "version" is in both: the version installed (About, and the data folder's row) and the new one (Updates).
    expect(sections("version", U)).toEqual(["Data folder", "About", "Updates"]);
  });

  it("finds Help by the steps of a task, English and French, with or without accents", () => {
    const H: T[] = [
      ...G,
      {
        id: "Help",
        section: "Help",
        key: "help",
        text: "Quick tour Take the tour All keys and gestures",
      },
    ];
    for (const q of [
      "steps",
      "subtask",
      "étapes",
      "etapes",
      "sous-tâche",
      "sous-taches",
    ])
      expect(matchSettings(q, H).show.at(-1), q).toBe(true);
  });

  it("finds the note sizes by their names, old and new, in both languages", () => {
    for (const q of [
      "small",
      "normal",
      "large",
      "compact",
      "comfortable",
      "petite",
      "grandes",
      "compacte",
      "confortable",
    ])
      expect(sections(q), q).toContain("Note size");
  });

  it("finds the size of notes and the dates in them each by its own words: they are on two pages", () => {
    const U: T[] = [...G, { id: "Updates", section: "Updates and about Updates", key: "updates", text: "Check for updates automatically Once a day" }];
    for (const q of ["size", "zoom", "taille"]) expect(sections(q, U), q).toEqual(["Note size"]);
    // ("dates" is inside "updates", but begins no word there.)
    for (const q of ["dates", "Dates"]) expect(sections(q, U), q).toEqual(["Dates"]);
    expect(sections("updates", U)).toContain("Updates");
  });

  it("reads a typed word at the beginning of a word, wherever that is", () => {
    expect(wordAt("check for updates", "dates")).toBe(-1);
    expect(wordAt("updates dates", "dates")).toBe(8);
    expect(wordAt("ctrl+wheel", "wheel")).toBe(5);
    expect(wordAt("sous-taches", "tache")).toBe(5);
    expect(wordAt("l'heure", "heure")).toBe(2);
    expect(wordAt("12-hour", "-hour")).toBe(2);
  });

  it("takes the apostrophe a keyboard types for the curly one Dobo shows, and back", () => {
    const A: T[] = [...G, { id: "Rhythm", section: "Days and reminders Reminders", key: "reminders", text: "After “I’m on it”, asks “Really done?” · Pendant l’heure d’avant" }];
    for (const q of ["I'm on it", "i’m on it", "d'avant", "d’avant"]) expect(sections(q, A), q).toEqual(["Rhythm"]);
    expect(sections("l'heure", A)).toEqual(sections("l’heure", A));
    expect(fold("I’m")).toBe("i'm");
  });

  it("understands French, with or without accents", () => {
    expect(sections("raccourci")).toEqual(["Keyboard"]);
    expect(sections("écran")).toEqual(["Screen"]);
    expect(sections("ecran")).toEqual(["Screen"]);
    expect(sections("sauvegarde")).toEqual(["Backups"]);
    expect(sections("démarrage")).toEqual(["Start", "Sticky"]);
    // (« Rappels » is in its page's name, Journées et rappels: the whole page shows, as in French.)
    expect(sections("rappel")).toEqual(["My day", "Work hours", "Reminders"]);
    expect(sections("snooze")).toEqual(["Reminders"]);
    expect(sections("mode sombre")).toEqual(["Appearance"]);
  });

  it("a section's own words keep all its lines; other words keep only the matching lines", () => {
    const window = matchSettings("window", G).show.filter(
      (_, i) => G[i].id === "Window",
    );
    expect(window.every(Boolean)).toBe(true);
    const width = matchSettings("drag", G);
    expect(
      G.filter((_, i) => width.show[i]).map((g) => g.text.split(" ")[0]),
    ).toEqual(["Width"]);
  });

  it("needs every typed word", () => {
    expect(sections("tidy inbox")).toEqual(["Reminders"]);
    expect(matchSettings("tidy inbox", G).show.filter(Boolean).length).toBe(2);
    expect(sections("copy pictures")).toEqual(["Backups"]);
    expect(matchSettings("copy pictures", G).show.filter(Boolean).length).toBe(
      1,
    );
    expect(matchSettings("zebra dark", G).any).toBe(false);
  });

  it("says when nothing matches", () => {
    const f = matchSettings("zzzz", G);
    expect(f.any).toBe(false);
    expect(f.show.some(Boolean)).toBe(false);
  });

  it("marks the typed words, not the connecting ones", () => {
    expect(matchSettings("the inbox", G).marks).toEqual(["inbox"]);
    expect(terms("Dark, mode")).toEqual(["dark", "mode"]);
    expect(fold("Écran Démarrage")).toBe("ecran demarrage");
    expect(fold("Pense‑bêtes")).toBe("pense-betes");
  });

  it("finds each page by its name in the other language too, and the Settings tour under Help", () => {
    const P: T[] = [
      ...G,
      {
        id: "Help",
        section: "Help",
        key: "help",
        text: "Quick tour Take the tour",
      },
      {
        id: "Keys",
        section: "All keys and gestures Everywhere",
        key: "keyboard",
        text: "Ctrl+Z undo",
      },
    ];
    expect(sections("journées", P)).toEqual([
      "My day",
      "Work hours",
      "Reminders",
    ]);
    // (On the page itself, the Dates row too: it lives there.)
    expect(sections("days and reminders", P)).toEqual([
      "My day",
      "Work hours",
      "Reminders",
      "Dates",
    ]);
    // A name counts by its words' beginnings: "date" is not in "Updates and about".
    expect(sections("date", P)).toEqual(["Dates"]);
    expect(sections("calendrier et mur", P)).toEqual(["Calendar"]);
    expect(sections("vos notes", P)).toEqual(["Backups", "Archive"]);
    // (Help too: its row opens All keys and gestures.)
    expect(sections("toutes les touches", P)).toEqual([
      "Keyboard",
      "Help",
      "Keys",
    ]);
    // ("notes" alone doesn't bring About along: where the notes are is a question typed whole.)
    expect(sections("notes de version", P)).not.toContain("About");
    expect(sections("mises à jour et à propos", P)).toContain("About");
    expect(SYNONYMS.updates).toContain("mises a jour et a propos");
    for (const q of [
      "settings tour",
      "tour of settings",
      "visite des paramètres",
    ])
      expect(sections(q, P), q).toEqual(["Help"]);
  });

  it("keeps the old sections' buckets whole, for a row that still names one", () => {
    for (const w of [...SYNONYMS.look, ...SYNONYMS.language, ...SYNONYMS.clock])
      expect(SYNONYMS.appearance).toContain(w);
    for (const w of SYNONYMS.launch.filter((x) => !x.includes("windows")))
      expect(SYNONYMS.start).toContain(w);
    // Every bucket in the plain words the search folds to (lower case, no accents).
    for (const [k, words] of Object.entries(SYNONYMS))
      for (const w of words) expect(fold(w), `${k}: ${w}`).toBe(w);
  });

  it("finds the Calendar by the words people use for it, English and French alike (Calendar fix F6)", () => {
    for (const q of [
      "vues",
      "vue",
      "deadlines",
      "échéances",
      "emploi du temps",
      "retard",
      "overdue",
      "late",
      "planner",
    ])
      expect(sections(q), q).toContain("Calendar");
  });
});
