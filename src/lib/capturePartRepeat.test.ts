// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A repeat said with a part of the day: "every morning", « tous les soirs » (owner, 2026-12-21).
import { describe, expect, it } from "vitest";
import { findDate, parseCapture } from "./capture";
import { findRepeat } from "./repeat";
import { i18n } from "./i18n.svelte";

// (Sunday 20 December 2026, 11:00.)
const REF = new Date(2026, 11, 20, 11, 0);
const fmt = (d: Date | null) => (d ? `${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}` : null);
const read = (s: string) => {
  const p = parseCapture(s, "task", REF);
  return [p.text, fmt(p.due), p.repeat?.freq ?? null];
};
const marked = (s: string) => (parseCapture(s, "task", REF).marks ?? []).map(([a, b]) => s.slice(a, b));

describe("every morning, « tous les soirs »: every day at that part of the day", () => {
  it.each([
    ["Stretch every morning", "Stretch", "21/12 9:00"],
    ["Call mom every evening", "Call mom", "20/12 19:00"],
    ["Brush teeth every night", "Brush teeth", "20/12 19:00"],
    ["Walk the dog each afternoon", "Walk the dog", "20/12 15:00"],
    ["Take pills every noon", "Take pills", "20/12 12:00"],
    ["Every morning: stretch", "stretch", "21/12 9:00"],
    ["Stretch every morning at 7", "Stretch", "21/12 7:00"],
    ["Stretch every morning at 7am", "Stretch", "21/12 7:00"],
    ["Call mom every evening at 8", "Call mom", "20/12 20:00"],
    ["Read every night at 10pm", "Read", "20/12 22:00"],
    ["Méditer tous les matins", "Méditer", "21/12 9:00"],
    ["Appeler maman tous les soirs", "Appeler maman", "20/12 19:00"],
    ["Lire chaque soir", "Lire", "20/12 19:00"],
    ["Promener le chien chaque après-midi", "Promener le chien", "20/12 15:00"],
    ["Promener le chien tous les après-midis", "Promener le chien", "20/12 15:00"],
    ["Médicaments tous les midis", "Médicaments", "20/12 12:00"],
    ["Vérifier les portes toutes les nuits", "Vérifier les portes", "20/12 19:00"],
    ["Appeler maman tous les soirs à 20h", "Appeler maman", "20/12 20:00"],
    ["Méditer tous les matins à 7h", "Méditer", "21/12 7:00"],
    ["Tous les soirs : lire", "lire", "20/12 19:00"],
    // (« Nuit » with its hour: that hour as written, never the afternoon's.)
    ["Vérifier toutes les nuits à 3h", "Vérifier", "21/12 3:00"],
    ["Sauvegarde toutes les nuits vers 23h30", "Sauvegarde", "20/12 23:30"],
    ["Read every night at 11", "Read", "20/12 23:00"],
  ])("%s", (s, text, due) => expect(read(s)).toEqual([text, due, "day"]));

  it("a repeat's day with its part of the day still says that day", () => {
    expect(read("Gym every Monday morning")).toEqual(["Gym", "21/12 9:00", "week"]);
    expect(read("Sport tous les lundis soir")).toEqual(["Sport", "21/12 19:00", "week"]);
    expect(read("Standup every weekday morning")).toEqual(["Standup", "21/12 9:00", "weekday"]);
  });

  it("the words read are marked, the part of the day with them", () => {
    expect(marked("Call mom every evening at 8")).toEqual(["every evening at 8"]);
    expect(marked("Appeler maman tous les soirs")).toEqual(["tous les soirs"]);
    expect(marked("Every morning: stretch")).toEqual(["Every morning"]);
  });

  it("a part of the day that is no repeat stays as it was", () => {
    expect(read("Movie night")).toEqual(["Movie night", null, null]);
    expect(read("Dîner du soir")).toEqual(["Dîner du soir", null, null]);
    expect(findRepeat("the soirée every year")).toBeNull();
    expect(findRepeat("tous les soirées")).toBeNull();
    expect(findRepeat("chaque nuitée")).toBeNull();
    expect(findRepeat("Every nightclub")).toBeNull();
  });

  it("an idea reads no repeat", () => {
    expect(parseCapture("Stretch every morning", "idea", REF).repeat).toBeNull();
  });
});

// Release 1.5.7 audit, times fix round (H1–H4, M1–M8, L1–L7) and marks audit (H1, H2, M1, M2, L1).
const full = (s: string, opts: Parameters<typeof parseCapture>[3] = {}) => {
  const p = parseCapture(s, "task", REF, opts);
  return [p.text, fmt(p.due), p.repeat?.freq ?? null];
};
const h12 = <T>(f: () => T): T => {
  i18n.hour12 = true;
  try {
    return f();
  } finally {
    i18n.hour12 = false;
  }
};

describe("a part of the day's repeat after punctuation, a #note or an @board (H1, marks H2)", () => {
  it.each([
    ["Pills, every evening", "Pills", "20/12 19:00"],
    ["Note: every evening", "Note", "20/12 19:00"],
    ["Pills - every evening", "Pills", "20/12 19:00"],
    ["Pills – every night", "Pills", "20/12 19:00"],
    ["Gym — every evening at 7", "Gym", "20/12 19:00"],
    ["Rappel: tous les soirs", "Rappel", "20/12 19:00"],
    ["Médicaments - tous les soirs", "Médicaments", "20/12 19:00"],
    ["Pills; tous les soirs", "Pills", "20/12 19:00"],
    ["Water #garden every evening", "Water", "20/12 19:00"],
    ["Arroser #jardin tous les soirs", "Arroser", "20/12 19:00"],
    ["Arroser #jardin toutes les nuits", "Arroser", "20/12 19:00"],
    ["Water #jardin tous les soirs à 20h", "Water", "20/12 20:00"],
    ["Arroser  tous les soirs à 20h", "Arroser", "20/12 20:00"],
  ])("%s", (s, text, due) => expect(full(s)).toEqual([text, due, "day"]));

  it("an @board, and a #note before a day's night", () => {
    expect(full("Water @garden every evening", { board: (w) => w === "garden" })).toEqual(["Water", "20/12 19:00", "day"]);
    expect(full("Arroser @jardin tous les soirs", { board: (w) => w === "jardin" })).toEqual(["Arroser", "20/12 19:00", "day"]);
    expect(full("Gym #fit every Friday night")).toEqual(["Gym", "25/12 19:00", "week"]);
  });
});

describe("no word is left that wasn't typed, and the hour said wins (H2, marks M1)", () => {
  it.each([
    ["toutes les nuits à partir de 2h", "", "21/12 2:00", "day"],
    ["tous les matins à partir de demain", "", "21/12 9:00", "day"],
    ["Starting tomorrow, stretch every morning", "stretch", "21/12 9:00", "day"],
    ["Check the nightly report tomorrow", "Check the nightly report", "21/12 9:00", null],
    ["Nightly backup at 2am", "Nightly backup", "21/12 2:00", null],
    ["tous les midis à 12h30", "", "20/12 12:30", "day"],
    ["tous les midis 12 h 30", "", "20/12 12:30", "day"],
    ["déjeuner chaque midi à 12h15", "déjeuner", "20/12 12:15", "day"],
    ["Médicaments tous les midis à 12h30", "Médicaments", "20/12 12:30", "day"],
    ["Déjeuner tous les midis à 12h", "Déjeuner", "20/12 12:00", "day"],
    ["every noon at 12:30", "", "20/12 12:30", "day"],
    ["Pills every noon at 12", "Pills", "20/12 12:00", "day"],
    ["tous les midis 13h", "", "20/12 13:00", "day"],
    ["tous les midis vers 13h", "", "20/12 13:00", "day"],
    ["every noon 1pm", "", "20/12 13:00", "day"],
  ])("%s", (s, text, due, freq) => expect(full(s)).toEqual([text, due, freq]));
});

describe("a night's hour: one rule in English and French (H3, L2, marks M2)", () => {
  it.each([
    // After a night word: 1 to 5 are the small hours after it, 6 to 11 the evening's.
    ["Read every night at 2", "Read", "21/12 2:00", "day"],
    ["Take meds every night at 1", "Take meds", "21/12 1:00", "day"],
    ["Every night at 3 check backups", "check backups", "21/12 3:00", "day"],
    ["every night at 3", "", "21/12 3:00", "day"],
    ["every night at 3h", "", "21/12 3:00", "day"],
    ["toutes les nuits à 3h", "", "21/12 3:00", "day"],
    ["toutes les nuits, à 3h", "", "21/12 3:00", "day"],
    ["toutes les nuits à 9h", "", "20/12 21:00", "day"],
    ["toutes les nuits à 10h", "", "20/12 22:00", "day"],
    ["toutes les nuits 10h", "", "20/12 22:00", "day"],
    ["toutes les nuits vers 10h30", "", "20/12 22:30", "day"],
    ["toutes les nuits à 11h", "", "20/12 23:00", "day"],
    ["chaque nuit à 8h", "", "20/12 20:00", "day"],
    ["Saturday night at 1h", "", "27/12 1:00", null],
    ["Friday night at 1", "", "26/12 1:00", null],
    // ("Tonight" is « ce soir »: the evening's clock. Release 1.5.7 audit 2, M2.)
    ["tonight at 2", "", "20/12 14:00", null],
    ["cette nuit à 3h", "", "21/12 3:00", null],
    ["tonight at 8h", "", "20/12 20:00", null],
    ["Dinner tonight at 11", "Dinner", "20/12 23:00", null],
    ["movie night at 2", "movie night", "21/12 2:00", null],
    // After an evening word, 1 to 11 are the evening's; the afternoon, 1 to 6.
    ["Call mom every evening at 8", "Call mom", "20/12 20:00", "day"],
    ["Call mom every evening at 8.", "Call mom.", "20/12 20:00", "day"],
    ["demain soir 8h", "", "21/12 20:00", null],
    // (The afternoon: 1 to 11 are its own. Audit 2, M3.)
    ["tomorrow afternoon at 11h", "", "21/12 23:00", null],
    ["tomorrow afternoon at 3", "", "21/12 15:00", null],
  ])("%s", (s, text, due, freq) => expect(full(s)).toEqual([text, due, freq]));
});

describe("a morning keeps its hour on the 12-hour clock (H4)", () => {
  it.each([
    ["Stretch every morning at 6", "Stretch", "21/12 6:00", "day"],
    ["every morning at 5", "", "21/12 5:00", "day"],
    ["Run every morning at 6:30", "Run", "21/12 6:30", "day"],
    ["tous les matins à 6", "", "21/12 6:00", "day"],
    ["tomorrow morning at 6", "", "21/12 6:00", null],
    ["Friday morning at 6", "", "25/12 6:00", null],
    ["demain matin à 6", "", "21/12 6:00", null],
    ["Morning run at 6", "Morning run", "21/12 6:00", null],
    // (The rest of the 12-hour clock as it was.)
    ["call at 3", "call", "20/12 15:00", null],
    ["tomorrow at 4", "", "21/12 16:00", null],
  ])("%s", (s, text, due, freq) => expect(h12(() => full(s))).toEqual([text, due, freq]));
});

describe("words that are no repeat stay as typed (M1, M2, M4, L6)", () => {
  it.each([
    "Install Rust nightly",
    "Check nightly build",
    "Switch to the nightly toolchain",
    "Download Firefox Nightly",
    "Nightly release notes",
    "Fix nightly tests",
    "Check the locks nightly",
    "Book a hotel for each night",
    "Assign a nurse to each night shift",
    "Menu for each night of the trip",
    "Pick a playlist for every night of the party",
    "Prepare slides for each morning session",
    "Plan meals for each noon",
    "Réserver l'hôtel pour chaque nuit",
    "Un livre pour chaque nuit",
    "Préparer le menu de chaque midi",
    "Review each night's logs",
    "Prepare each morning’s agenda",
    "Regarder Tous les matins du monde",
    "Pas tous les soirs",
    "Take pills every morning and evening",
    "every morning and every evening",
    "Médicaments tous les matins et tous les soirs",
    "Médicaments tous les matins et soirs",
  ])("%s", (s) => expect(full(s)).toEqual([s, null, null]));

  it("findRepeat takes none of them; “of the week” still repeats", () => {
    expect(findRepeat("Install Rust nightly")).toBeNull();
    expect(findRepeat("Review each night's logs")).toBeNull();
    expect(findRepeat("Un livre pour chaque nuit")).toBeNull();
    expect(full("each night of the week")).toEqual(["", "20/12 19:00", "day"]);
    expect(full("Lire chaque soir de la semaine")).toEqual(["Lire", "20/12 19:00", "day"]);
    expect(full("tous les soirs de 18h à 20h")).toEqual(["", "20/12 18:00", "day"]);
  });
});

describe("midnight after an evening or a night is the midnight after it (M3)", () => {
  it.each([
    ["every night at midnight", "", "21/12 0:00", "day"],
    ["every evening at midnight", "", "21/12 0:00", "day"],
    ["toutes les nuits vers minuit", "", "21/12 0:00", "day"],
    ["tous les soirs à minuit", "", "21/12 0:00", "day"],
    ["tonight at midnight", "", "21/12 0:00", null],
    ["ce soir à minuit", "", "21/12 0:00", null],
    ["Rdv à minuit", "Rdv", "21/12 0:00", null],
  ])("%s", (s, text, due, freq) => expect(full(s)).toEqual([text, due, freq]));
});

describe("an hour said around, by, after, @ (M5)", () => {
  it.each([
    ["every evening around 8", "", "20/12 20:00", "day"],
    ["every evening by 9", "", "20/12 21:00", "day"],
    ["Gym every evening after 6", "Gym", "20/12 18:00", "day"],
    ["Every night @ 10", "", "20/12 22:00", "day"],
    ["Sport tous les soirs vers 8", "Sport", "20/12 20:00", "day"],
    ["tonight around 8", "", "20/12 20:00", null],
    ["this evening by 9", "", "20/12 21:00", null],
  ])("%s", (s, text, due, freq) => expect(full(s)).toEqual([text, due, freq]));

  it("not after a plain word", () => {
    expect(full("Invite around 8 people")).toEqual(["Invite around 8 people", null, null]);
  });
});

describe("a day said with a part of the day's repeat is the first one's (M6)", () => {
  it.each([
    ["every morning tomorrow", "21/12 9:00"],
    ["tous les matins demain", "21/12 9:00"],
    ["every evening tomorrow", "21/12 19:00"],
    ["every morning next week", "27/12 9:00"],
  ])("%s", (s, due) => expect(full(s)).toEqual(["", due, "day"]));
});

describe("a part of the day's repeat beside another rule (M7)", () => {
  it("is that rule at its hour, and no “every” is left", () => {
    expect(full("every evening on weekdays")).toEqual(["", "21/12 19:00", "weekday"]);
    expect(full("Weekdays: every evening at 6")).toEqual(["", "21/12 18:00", "weekday"]);
    expect(full("Gym on weekdays")).toEqual(["Gym", "21/12 9:00", "weekday"]);
    expect(marked("Run every evening on weekdays")).toEqual(["every evening on weekdays"]);
  });
});

describe("except / sauf (M8)", () => {
  it("the day left out is no time, and the hour after it still is", () => {
    expect(full("tous les soirs sauf le dimanche")).toEqual(["sauf le dimanche", "20/12 19:00", "day"]);
    expect(full("every evening except Sunday")).toEqual(["except Sunday", "20/12 19:00", "day"]);
    expect(full("every evening except Sunday at 8")).toEqual(["except Sunday", "20/12 20:00", "day"]);
  });
});

describe("until a day ends the repeat (L1)", () => {
  const ends = (s: string) => {
    const r = parseCapture(s, "task", REF).repeat?.ends;
    return r?.kind === "on" ? fmt(new Date(r.date)) : r?.kind;
  };
  it.each([
    ["Stretch every morning until Friday", "25/12 12:00"],
    ["Stretch every day until Friday", "25/12 12:00"],
    ["Stretch every morning until the 24th", "24/12 12:00"],
    ["Sport tous les jours jusqu'à vendredi", "25/12 12:00"],
    ["Sport tous les soirs jusqu’au 24 décembre", "24/12 12:00"],
  ])("%s", (s, end) => {
    expect(ends(s)).toBe(end);
    expect(parseCapture(s, "task", REF).text).toBe(s.split(" ")[0]);
  });
  it("without a repeat, or with an hour, the words stay", () => {
    expect(full("Read until Friday")).toEqual(["Read", "25/12 9:00", null]);
    expect(ends("Stretch every morning")).toBe("never");
  });
});

describe("names and their parts of the day (L3, L4, L5)", () => {
  it.each([
    ["Evening walk at 6", "Evening walk", "20/12 18:00"],
    ["Night shift at 10", "Night shift", "20/12 22:00"],
    ["movie night at 8", "movie night", "20/12 20:00"],
    ["Rdv à midi", "Rdv", "20/12 12:00"],
    ["demain midi", "", "21/12 12:00"],
    ["Lunch at noon", "Lunch", "20/12 12:00"],
  ])("%s", (s, text, due) => expect(full(s)).toEqual([text, due, null]));

  it.each(["Menu du midi", "Repas de midi", "Pause de midi", "Pause du midi"])("%s sets nothing", (s) => expect(full(s)).toEqual([s, null, null]));

  it("« après midi » without its hyphen", () => {
    expect(full("Promener le chien chaque après midi")).toEqual(["Promener le chien", "20/12 15:00", "day"]);
    expect(full("tous les après midi")).toEqual(["", "20/12 15:00", "day"]);
    expect(full("cet après midi")).toEqual(["", "20/12 15:00", null]);
  });
});

describe("an hour in brackets (L7)", () => {
  it("is read with its day", () => {
    expect(full("Call Paul tomorrow (17h)")).toEqual(["Call Paul", "21/12 17:00", null]);
    expect(full("Book Friday (3pm)")).toEqual(["Book", "25/12 15:00", null]);
    expect(marked("Book Friday (3pm)")).toEqual(["Friday (3pm)"]);
    const f = findDate("Ship it Friday (17h)", REF);
    expect(f && [fmt(f.due), f.certain]).toEqual(["25/12 17:00", true]);
  });
});

describe("emoji and other letters outside the BMP (marks H1)", () => {
  it("the marks cover all their words", () => {
    expect(marked("😀 Call tomorrow")).toEqual(["tomorrow"]);
    expect(marked("🎉🎉🎉🎉 Party tomorrow 10pm")).toEqual(["tomorrow 10pm"]);
    expect(marked("𝐂𝐚𝐥𝐥 mom tomorrow at 9")).toEqual(["tomorrow at 9"]);
    expect(full("🎉🎉🎉🎉 Party tomorrow 10pm")).toEqual(["🎉🎉🎉🎉 Party", "21/12 22:00", null]);
  });
  it("words kept after an emoji stay words", () => {
    const s = "🎉🎉🎉🎉 Party tomorrow 10pm";
    const [a, b] = parseCapture(s, "task", REF).marks![0];
    expect(full(s, { keep: [[a, b]] })).toEqual([s, null, null]);
    const t = "𝐂𝐚𝐥𝐥 mom tomorrow at 9";
    const m = parseCapture(t, "task", REF).marks![0];
    expect(full(t, { keep: [m] })).toEqual([t, null, null]);
  });
});

describe("the user's own space before « : » and « ; » (marks L1)", () => {
  it("stays; one a cut left goes", () => {
    const s = "Tous les soirs : lire";
    const m = parseCapture(s, "task", REF).marks![0];
    expect(full(s, { keep: [m] })).toEqual([s, null, null]);
    expect(full("Courses : pain demain")).toEqual(["Courses : pain", "21/12 9:00", null]);
    expect(full("Courses ; pain demain")).toEqual(["Courses ; pain", "21/12 9:00", null]);
    expect(full("Call Paul tomorrow: bring cake")).toEqual(["Call Paul: bring cake", "21/12 9:00", null]);
  });
});

describe("the help pages' examples", () => {
  it.each([
    ["ce soir vers 8", "", "20/12 20:00", null],
    ["demain après-midi à 3h", "", "21/12 15:00", null],
    ["Soirée jeux à 8h", "Soirée jeux", "20/12 20:00", null],
    ["tous les soirs en semaine", "", "21/12 19:00", "weekday"],
    ["tous les matins à partir de lundi", "", "21/12 9:00", "day"],
    ["tous les matins à partir de mardi", "", "22/12 9:00", "day"],
    ["tous les midis à 1h", "", "20/12 13:00", "day"],
    ["every noon at 1", "", "20/12 13:00", "day"],
    ["this evening at 8", "", "20/12 20:00", null],
    ["tonight at 11", "", "20/12 23:00", null],
    ["toutes les nuits à 11h", "", "20/12 23:00", "day"],
  ])("%s", (s, text, due, freq) => expect(full(s)).toEqual([text, due, freq]));
});

// Release 1.5.7 audit 2 of the times fix round (H1, M1–M8, L1–L8). (Monday 21 December 2026, 10:00
// unless said.)
const MON = new Date(2026, 11, 21, 10, 0);
const at = (ref: Date, s: string, opts: Parameters<typeof parseCapture>[3] = {}) => {
  const p = parseCapture(s, "task", ref, opts);
  return [p.text, fmt(p.due), p.repeat?.freq ?? null];
};
const endOf = (ref: Date, s: string) => {
  const e = parseCapture(s, "task", ref).repeat?.ends;
  return e?.kind === "on" ? fmt(new Date(e.date)) : e?.kind;
};

describe("audit 2, H1: a number before a plain word is a count, not an hour", () => {
  it.each([
    ["Tomorrow around 8 people come", "around 8 people come", "22/12 9:00", null],
    ["Read every evening about 10 pages", "Read about 10 pages", "21/12 19:00", "day"],
    ["Walk every morning about 5 km", "Walk about 5 km", "22/12 9:00", "day"],
    ["Tonight around 10 friends come over", "around 10 friends come over", "21/12 19:00", null],
    ["Saturday about 6 boxes to ship", "about 6 boxes to ship", "26/12 9:00", null],
    ["Tomorrow after 3 tries, give up", "after 3 tries, give up", "22/12 9:00", null],
    ["Every evening after 2 glasses of wine, stop", "after 2 glasses of wine, stop", "21/12 19:00", "day"],
    ["Demain vers 8 personnes", "vers 8 personnes", "22/12 9:00", null],
    // (Before the line's end, a stop or a word that says when, it is the hour.)
    ["Demain vers 8", "", "22/12 8:00", null],
    ["tomorrow around 8, then sleep", "then sleep", "22/12 8:00", null],
    ["every evening at around 8", "", "21/12 20:00", "day"],
  ])("%s", (s, text, due, freq) => expect(at(MON, s)).toEqual([text, due, freq]));
});

describe("audit 2, M1, M2, M3, M8: the clocks, never a day late nor a time gone by", () => {
  it.each([
    ["Call at 3 at night", "Call", "22/12 3:00", null],
    ["Backup at 2 at night", "Backup", "22/12 2:00", null],
    ["Drinks tonight at 5", "Drinks", "21/12 17:00", null],
    ["Dinner tonight at 5:30", "Dinner", "21/12 17:30", null],
    ["Apéro ce soir à 5h", "Apéro", "21/12 17:00", null],
    ["Tea this afternoon at 7", "Tea", "21/12 19:00", null],
    ["Goûter cet après-midi à 7h", "Goûter", "21/12 19:00", null],
    ["Friday afternoon at 7", "", "25/12 19:00", null],
    ["every afternoon at 7", "", "21/12 19:00", "day"],
    ["every noon at 1", "", "21/12 13:00", "day"],
    ["Ce soir à 0h30", "", "22/12 0:30", null],
    ["Ce soir à 00h30", "", "22/12 0:30", null],
    ["Cette nuit à 0h30", "", "22/12 0:30", null],
    ["Call at 9 in the evening", "Call", "21/12 21:00", null],
    ["tomorrow at 8 in the evening", "", "22/12 20:00", null],
  ])("%s", (s, text, due, freq) => expect(at(MON, s)).toEqual([text, due, freq]));

  it("after midnight, the coming one", () => {
    const TUE = new Date(2026, 11, 22, 1, 30);
    expect(at(TUE, "Deploy tonight at midnight")).toEqual(["Deploy", "23/12 0:00", null]);
    expect(at(TUE, "cette nuit à 2h")).toEqual(["", "22/12 2:00", null]);
    expect(at(TUE, "at 3 at night")).toEqual(["", "22/12 3:00", null]);
    const LATE = new Date(2026, 11, 21, 22, 30);
    expect(at(LATE, "cette nuit à 2h")).toEqual(["", "22/12 2:00", null]);
    expect(at(LATE, "at night at 2")).toEqual(["", "22/12 2:00", null]);
  });
});

describe("audit 2, M4: on the 12-hour clock, after / around / by N is read as at N", () => {
  it.each([
    ["Leave tomorrow after 5", "Leave", "22/12 17:00"],
    ["Pick up kids tomorrow around 4", "Pick up kids", "22/12 16:00"],
    ["Call Sunday after 3", "Call", "27/12 15:00"],
    ["Call tomorrow by 2", "Call", "22/12 14:00"],
    ["Call tomorrow at 3", "Call", "22/12 15:00"],
  ])("%s", (s, text, due) => expect(h12(() => at(MON, s))).toEqual([text, due, null]));
});

describe("audit 2, M5: an end before the first time", () => {
  it("a weekday said that day is the next one", () => {
    expect(endOf(MON, "Stretch every morning until Monday")).toBe("28/12 12:00");
    expect(endOf(MON, "Stretch every Monday until Friday")).toBe("1/1 12:00");
    expect(endOf(new Date(2026, 11, 25, 10, 0), "Stretch every morning until Friday")).toBe("1/1 12:00");
  });
  it("any other end before it is no end, and the words stay", () => {
    expect(endOf(MON, "Stretch every morning until today")).toBe("never");
    expect(at(MON, "Stretch every morning until today")).toEqual(["Stretch until today", "22/12 9:00", "day"]);
  });
});

describe("audit 2, M6: a day is the first one's only when it goes with the repeat", () => {
  it.each([
    ["Stretch every morning but Sunday", "Stretch but Sunday", "22/12 9:00"],
    ["Stretch every day but Sunday", "Stretch but Sunday", "22/12 9:00"],
    ["Call mom every evening, see you Friday", "Call mom, see you Friday", "21/12 19:00"],
    ["Train every day until the marathon on Friday", "Train until the marathon on Friday", "22/12 9:00"],
    ["Pills every evening #until Friday", "Pills Friday", "21/12 19:00"],
    ["Stretch every morning next week", "Stretch", "28/12 9:00"],
    ["Stretch every morning starting Tuesday", "Stretch", "22/12 9:00"],
    ["Stretch every morning starting Wednesday", "Stretch", "23/12 9:00"],
    ["méditer tous les matins à partir de mercredi", "méditer", "23/12 9:00"],
    ["Méditer tous les matins, à vendredi", "Méditer, à vendredi", "22/12 9:00"],
  ])("%s", (s, text, due) => expect(at(MON, s)).toEqual([text, due, "day"]));

  it("until the end of the month", () => {
    expect(at(MON, "Stretch every morning until the end of the month")).toEqual(["Stretch", "22/12 9:00", "day"]);
    expect(endOf(MON, "Stretch every morning until the end of the month")).toBe("31/12 12:00");
    expect(endOf(MON, "Lire tous les soirs jusqu'à la fin du mois")).toBe("31/12 12:00");
  });
});

describe("audit 2, M7: a line full of hours in brackets stays quick", () => {
  it("10k characters of “(17h)”", () => {
    const t = performance.now();
    parseCapture("(17h) ".repeat(1700), "task", MON);
    parseCapture("Slots " + Array.from({ length: 20 }, (_, i) => `(${(i % 12) + 1}h)`).join(" "), "task", MON);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe("audit 2, L1–L5: nothing a cut leaves behind", () => {
  it.each([
    ["Pills, every evening, with food", "Pills, with food"],
    ["Pills (every evening)", "Pills"],
    ["Pills [every evening]", "Pills"],
    ["Stretch every morning (until Friday)", "Stretch"],
    ["Water plants (every Monday)", "Water plants"],
    ["Read every evening until Friday 25", "Read"],
    ["Méditer tous les matins jusqu'au vendredi 25", "Méditer"],
    ["Stretch every morning until March", "Stretch"],
    ["Pay rent every 1st until June", "Pay rent"],
    ["Until Friday, every morning: stretch", "stretch"],
    ["Read until Friday every evening at 9", "Read"],
    ["Lire tous les soirs jusqu'au 24", "Lire"],
    ["Rest until Friday", "Rest"],
    ["Repos jusqu'à vendredi", "Repos"],
  ])("%s", (s, text) => expect(at(MON, s)[0]).toBe(text));

  it("“until” days", () => {
    expect(endOf(MON, "Read every evening until Friday 25")).toBe("25/12 12:00");
    expect(endOf(MON, "Stretch every morning until March")).toBe("31/3 12:00");
    expect(endOf(MON, "Pay rent every 1st until June")).toBe("30/6 12:00");
    expect(endOf(MON, "Read until Friday every evening at 9")).toBe("25/12 12:00");
    expect(at(MON, "Read until Friday every evening at 9")[1]).toBe("21/12 21:00");
    expect(endOf(MON, "Lire tous les soirs jusqu'au 24")).toBe("24/12 12:00");
    expect(endOf(MON, "Read every evening until Dec 31")).toBe("31/12 12:00");
  });

  it("a space a cut left before « : » goes, the user's stays", () => {
    expect(at(MON, "Why ? Call tomorrow: bring cake")[0]).toBe("Why ? Call: bring cake");
    expect(at(MON, "Pourquoi ? Appeler Paul demain: apporter")[0]).toBe("Pourquoi ? Appeler Paul: apporter");
    expect(at(MON, "Courses : pain demain")[0]).toBe("Courses : pain");
  });

  it("marks never hold half a bracket", () => {
    const mk = (s: string) => (parseCapture(s, "task", MON).marks ?? []).map(([a, b]) => s.slice(a, b));
    expect(mk("Dinner (8pm) tomorrow")).toEqual(["(8pm) tomorrow"]);
    expect(mk("Call Paul tomorrow (17h)")).toEqual(["tomorrow (17h)"]);
    expect(mk("Pills (every evening)")).toEqual(["(every evening)"]);
    expect(mk("Stretch every morning (until Friday)")).toEqual(["every morning (until Friday)"]);
  });
});

describe("audit 2, L6, L7: a name's or a heading's part of the day sets the clock", () => {
  it.each([
    ["Evening class Friday at 7", "Evening class", "25/12 19:00"],
    ["Soirée jeux vendredi à 8h", "Soirée jeux", "25/12 20:00"],
    ["Movie night Friday at 9", "Movie night", "25/12 21:00"],
    ["Afternoon nap at 2 tomorrow", "Afternoon nap", "22/12 14:00"],
    ["Afternoon nap at 2", "Afternoon nap", "21/12 14:00"],
    ["Wake at 6 tomorrow morning", "Wake", "22/12 6:00"],
    ["Réveil à 6h demain matin", "Réveil", "22/12 6:00"],
    ["Morning: run at 6", "run", "22/12 6:00"],
    ["Evening: read at 9", "read", "21/12 21:00"],
    ["Matin : courir à 6h", "courir", "22/12 6:00"],
  ])("%s", (s, text, due) => expect(at(MON, s)).toEqual([text, due, null]));

  it("on the 12-hour clock too", () => {
    expect(h12(() => at(MON, "Wake at 6 tomorrow morning"))).toEqual(["Wake", "22/12 6:00", null]);
  });
});

describe("audit 2, L8: a part of the day's repeat before a noun that makes it a name", () => {
  it.each(["Every morning counts", "Plan every night out", "Write about each morning ritual", "My every morning routine", "Chaque matin compte"])("%s", (s) =>
    expect(at(MON, s)).toEqual([s, null, null]),
  );
});

describe("audit 2: the help pages' examples", () => {
  it.each([
    ["at 3 at night", "", "22/12 3:00", null],
    ["every night at 11", "", "21/12 23:00", "day"],
    ["tonight at midnight", "", "22/12 0:00", null],
    ["ce soir vers 8", "", "21/12 20:00", null],
    ["cet après-midi à 7h", "", "21/12 19:00", null],
    ["Stretch every morning starting Monday", "Stretch", "22/12 9:00", "day"],
    ["tous les matins dès lundi", "", "22/12 9:00", "day"],
  ])("%s", (s, text, due, freq) => expect(at(MON, s)).toEqual([text, due, freq]));
  it("on the 12-hour clock", () => {
    expect(h12(() => at(MON, "tomorrow after 5"))).toEqual(["", "22/12 17:00", null]);
    expect(h12(() => at(MON, "demain vers 5"))).toEqual(["", "22/12 17:00", null]);
  });
});
