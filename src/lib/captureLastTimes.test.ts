// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Last fix round, times: ordinary lines with numbers stay words (« tous les 3 enfants », "the 3rd
// chapter", « le 15/01 », « 2 h » as a duration), « cette soirée » whole, "this morning" before
// 09:00, a date typed on its own day after its hour, leftover joining words, "Check-in", and
// Later…'s Pick a time naming a choice above it.
import { describe, expect, it } from "vitest";
import { findDate, parseCapture } from "./capture";
import { findRepeat } from "./repeat";
import { defaultDay, laterChoices, laterPick } from "./plan";
import { i18n } from "./i18n.svelte";

// Wednesday 9 Dec 2026, 10:30.
const ref = new Date(2026, 11, 9, 10, 30);
const parse = (s: string, now = ref) => parseCapture(s, "task", now);
/** "Th 10/12 14:00" (none: null). */
const at = (s: string, now = ref) => {
  const d = parse(s, now).due;
  if (!d) return null;
  const day = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][d.getDay()];
  return `${day} ${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const words = (s: string, now = ref) => parse(s, now).text;
/** A line that is no time at all: nothing read, nothing repeating, every word kept. */
const plain = (s: string, now = ref) => {
  const p = parse(s, now);
  expect(p.due, s).toBeNull();
  expect(p.repeat, s).toBeNull();
  expect(p.text, s).toBe(s);
  expect(findDate(s, now), s).toBeNull();
};

describe("« tous les N » repeats only as a date: never a count of people or things (H1)", () => {
  it("« tous les 3 enfants », « tous les 12 participants »… stay whole lines", () => {
    for (const s of [
      "Cadeaux pour tous les 3 enfants",
      "Inviter tous les 12 participants",
      "Prévenir tous les 30 élèves",
      "Lire tous les 3 tomes",
      "Merci à tous les 2 ensemble",
    ])
      plain(s);
    expect(findRepeat("Appeler tous les 4 voisins")).toBeNull();
    // A day after it is still no repeat, and the words stay.
    expect(parse("Tous les 2 ensemble demain").repeat).toBeNull();
    expect(words("Tous les 2 ensemble demain")).toBe("Tous les 2 ensemble");
  });

  it("at the end, before a stop or an hour, it is the day of the month", () => {
    for (const s of ["Loyer tous les 15", "Loyer, tous les 15", "Loyer tous les 15, 9h", "Sport tous les 15 à 14h", "Tous les 15 : loyer", "Loyer tous les 1er"]) {
      const r = parse(s).repeat;
      expect(r?.freq, s).toBe("month");
      expect(r?.monthday, s).toBe(s.includes("1er") ? 1 : 15);
    }
    expect(words("Tous les 15 : loyer")).toBe("loyer");
    expect(at("Sport tous les 15 à 14h")).toBe("Tu 15/12 14:00");
    // Never an hour's digits: « tous les 15 h » is no 1st of the month.
    expect(parse("Sport tous les 15 h").repeat).toBeNull();
    expect(parse("Loyer tous les 15:30").repeat).toBeNull();
  });
});

describe("an ordinal in a line is no date: \"the Nth\" and « le N » only where a date ends (H2)", () => {
  it("English ordinals before a word stay words", () => {
    for (const s of [
      "Finish the 3rd chapter",
      "Write the 21st century essay",
      "Fix the 2nd floor light",
      "Read the 5th book",
      "Watch the 4th season",
      "The 1st draft",
      "May the 4th party",
      "Chapter 3 the 4th time",
    ])
      plain(s);
  });

  it("the real time beside an ordinal is read, the ordinal kept", () => {
    expect(at("Read the 5th book at 3pm")).toBe("We 9/12 15:00");
    expect(words("Read the 5th book at 3pm")).toBe("Read the 5th book");
  });

  it("French « le N » before a word stays words", () => {
    for (const s of ["Acheter le 2 kilos", "Gagner le 1er prix", "Le 1er prix", "Le 24 loyer"]) plain(s);
  });

  it("a date stays a date: at the end, before a stop, an hour or « à »", () => {
    expect(at("Rent the 24th")).toBe("Th 24/12 09:00");
    expect(at("The 24th: rent")).toBe("Th 24/12 09:00");
    expect(words("The 24th: rent")).toBe("rent");
    expect(at("Pay by the 24th")).toBe("Th 24/12 09:00");
    expect(words("Pay by the 24th")).toBe("Pay");
    expect(at("Book flight for the 24th")).toBe("Th 24/12 09:00");
    expect(at("Rent the 24th 8am")).toBe("Th 24/12 08:00");
    expect(at("Rent the 24th at 3pm")).toBe("Th 24/12 15:00");
    expect(at("Rent on the 3rd of nothing")).toBe("Su 3/1 09:00");
    expect(at("Le 24 : loyer")).toBe("Th 24/12 09:00");
    expect(words("Le 24 : loyer")).toBe("loyer");
    expect(at("Loyer le 15")).toBe("Tu 15/12 09:00");
    expect(at("Loyer le 15 à 14h")).toBe("Tu 15/12 14:00");
    expect(at("Loyer le 15, puis appeler")).toBe("Tu 15/12 09:00");
    expect(words("Loyer le 15, puis appeler")).toBe("Loyer, puis appeler");
    expect(at("Payer le 24 au plus tard")).toBe("Th 24/12 09:00");
  });
});

describe("« le 15/01 » is never the 15th of this month (M1)", () => {
  it("nothing read as this month's day, nothing left of it in the words", () => {
    for (const s of ["Loyer le 15/01", "Loyer le 15.01", "Loyer le 3/4", "Loyer le 15-01"]) {
      const p = parse(s);
      expect(p.due?.getMonth() === 11 && p.due?.getDate() === 15, s).toBe(false);
      expect(p.text, s).toBe(s);
    }
  });
});

describe("« N h » is an hour only when it clearly is one; else a duration in the words (M2, owner's call)", () => {
  it("durations stay words, never a reminder in the night", () => {
    for (const s of [
      "Lire 2 h par jour",
      "Faire 2 h de sport",
      "Il reste 2 h",
      "Réunion de 2 h",
      "Voir les 24 h du Mans",
    ])
      plain(s);
    // (At the line's end « Sport 1 h », « Dentiste 14 h » are hours since 2026-12-06: below.)
    // With a day word after it: the day, the duration kept in the words.
    expect(at("Bloquer 2 h demain")).toBe("Th 10/12 09:00");
    expect(words("Bloquer 2 h demain")).toBe("Bloquer 2 h");
    expect(words("Réunion de 2 h demain")).toBe("Réunion de 2 h");
  });

  it("after « à », « vers », « dès », a day or a part of the day, or with minutes, it is the hour", () => {
    expect(at("Sport à 7 h")).toBe("Th 10/12 07:00");
    expect(at("Dentiste vers 15 h")).toBe("We 9/12 15:00");
    expect(words("Dentiste vers 15 h")).toBe("Dentiste");
    expect(at("Sport dès 7 h")).toBe("Th 10/12 07:00");
    expect(words("Sport dès 7 h")).toBe("Sport");
    expect(at("Sport demain 7 h")).toBe("Th 10/12 07:00");
    expect(at("Rdv mardi 9 h")).toBe("Tu 15/12 09:00");
    expect(at("Sport ce soir 9 h")).toBe("We 9/12 21:00");
    expect(at("Rappel le 24 à 9 h")).toBe("Th 24/12 09:00");
    expect(at("Train 6 h 12")).toBe("Th 10/12 06:12");
    expect(at("Dentiste de 10 h à 12 h")).toBe("Th 10/12 10:00");
    expect(at("Dentiste 3 h de l’après-midi")).toBe("We 9/12 15:00");
    expect(words("Dentiste 3 h de l’après-midi")).toBe("Dentiste");
    // Right after a repeat's words: « tous les lundis 7 h ».
    expect(at("Sport tous les lundis 7 h")).toBe("Mo 14/12 07:00");
    expect(words("Loyer tous les 15 9 h")).toBe("Loyer");
    // « dans 2 h » is still a duration from now.
    expect(at("x dans 2 h")).toBe("We 9/12 12:30");
  });

  it("minutes are never a date's day: « 14 h 15 mars »", () => {
    expect(at("Réunion 14 h 15 mars")).not.toBe("We 9/12 14:15");
    expect(parse("Réunion 14 h 15 mars").due?.getMonth()).toBe(2);
    expect(words("Réunion 14 h 15 mars")).toBe("Réunion 14 h");
  });
});

describe("« N h » at the line's end is the hour, as « 14h » (owner's call, 2026-12-06)", () => {
  it("« Dentiste 14 h », « Réunion 9 h. »: that hour, taken out of the words", () => {
    expect(at("Dentiste 14 h")).toBe("We 9/12 14:00");
    expect(words("Dentiste 14 h")).toBe("Dentiste");
    expect(at("Réunion 9 h.")).toBe("Th 10/12 09:00");
    expect(words("Réunion 9 h.")).toBe(words("Réunion 9h."));
    expect(at("Réunion 9 h !")).toBe("Th 10/12 09:00");
    expect(at("Dentiste 14 h ?")).toBe("We 9/12 14:00");
    expect(at("Dentiste 14 h,")).toBe("We 9/12 14:00");
    expect(at("Dentiste 14 h…")).toBe("We 9/12 14:00");
    expect(at("« Dentiste 14 h »")).toBe("We 9/12 14:00");
    expect(at("Sport 17 h")).toBe("We 9/12 17:00");
    expect(at("Appeler Paul 23 h")).toBe("We 9/12 23:00");
    expect(at("Check-in hôtel 15 h")).toBe("We 9/12 15:00");
    expect(words("Check-in hôtel 15 h")).toBe("Check-in hôtel");
    // A deadline's « ! » and a #tag come off first: the hour is still at the line's end.
    const bang = parse("Dentiste 14 h !");
    expect([bang.text, bang.deadline, at("Dentiste 14 h !")]).toEqual(["Dentiste", true, "We 9/12 14:00"]);
    const tagged = parse("Dentiste 14 h #santé");
    expect([tagged.text, tagged.tag, at("Dentiste 14 h #santé")]).toEqual(["Dentiste", "santé", "We 9/12 14:00"]);
  });

  it("small hours too, on the 24-hour clock: « Sport 1 h » is 01:00, « Appeler Paul 0 h » midnight", () => {
    expect(at("Sport 1 h")).toBe("Th 10/12 01:00");
    expect(words("Sport 1 h")).toBe("Sport");
    expect(at("Lire 2 h")).toBe("Th 10/12 02:00");
    expect(at("Dormir 8 h")).toBe("Th 10/12 08:00");
    expect(at("Appeler Paul 0 h")).toBe("Th 10/12 00:00");
    // Written the same with or without its space.
    for (const s of ["Sport 1 h", "Dentiste 14 h", "Réunion 9 h.", "x 23 h"]) {
      const glued = s.replace(" h", "h");
      expect(at(s), s).toBe(at(glued));
      expect(words(s), s).toBe(words(glued));
    }
  });

  it("a duration's or a repeat's word just before it keeps it words, even at the end", () => {
    for (const s of [
      "Réunion de 2 h",
      "Il reste 2 h",
      "Durant 2 h",
      "Marcher environ 2 h",
      "Encore 2 h",
      "Sport tous les 2 h",
      "Sport tous les 15 h",
      "Dentiste (14 h)",
    ])
      plain(s);
    // Read as that long from now, as before; never the hour itself.
    expect(at("Travailler pendant 3 h")).toBe("We 9/12 13:30");
    expect(at("Finir en 2 h")).toBe("We 9/12 12:30");
    expect(at("Sleep for 8 h")).toBe("We 9/12 18:30");
    expect(at("Pause + 1 h")).toBe("We 9/12 11:30");
  });

  it("a duration's own words too: « dure », « durée : », \"takes\", « compter » (clock audit L1)", () => {
    for (const s of ["Le vol dure 14 h", "Durée 2 h", "Réunion, durée 2 h", "Takes 2 h", "Approx. 2 h", "Compter 2 h"]) plain(s);
    expect(at("Durée : 2 h")).toBeNull();
    expect(words("Durée : 2 h")).toContain("2 h");
  });

  it("« pour 20 h » at the line's end is 20:00, never 20 hours from now (clock audit M1)", () => {
    expect(at("Table pour 20 h")).toBe("We 9/12 20:00");
    expect(words("Table pour 20 h")).toBe("Table");
    expect(at("Table pour 20h")).toBe("We 9/12 20:00");
    expect(words("Table pour 20h")).toBe("Table");
    expect(at("Table pour 14 h")).toBe("We 9/12 14:00");
    expect(at("Table Pour 20 h 30")).toBe("We 9/12 20:30");
    expect(at("Resto pour 20 h !")).toBe("We 9/12 20:00");
    // (« pour » elsewhere is left alone: « pour » as a word, « pour 2 personnes ».)
    plain("Réserver pour 2 personnes");
    expect(words("Acheter du pain pour Paul demain")).toBe("Acheter du pain pour Paul");
  });

  it("an emoji after the hour still closes the line, as with « 14h » (clock audit L2)", () => {
    for (const s of ["Dentiste 14 h 🦷", "Dentiste 14 h ❤️", "Dentiste 14 h 👍🏽", "Dentiste 14 h 🇫🇷"]) {
      expect(at(s), s).toBe("We 9/12 14:00");
      expect(words(s), s).toBe(words(s.replace(" h", "h")));
    }
  });

  it("in the middle of the line, a duration stays words, as before", () => {
    for (const s of ["Lire 2 h par jour", "Faire 2 h de sport", "14 h dentiste", "Voir les 24 h du Mans"]) plain(s);
    expect(words("Bloquer 2 h demain")).toBe("Bloquer 2 h");
    expect(at("Bloquer 2 h demain")).toBe("Th 10/12 09:00");
    expect(words("Sport 7 h demain")).toBe("Sport 7 h");
    expect(at("x dans 2 h")).toBe("We 9/12 12:30");
    expect(at("Appeler dans 2 h.")).toBe("We 9/12 12:30");
    // Minutes always make it the hour; never a date's day.
    expect(at("Lire 1 h 30 par jour")).toBe("Th 10/12 01:30");
    expect(words("Réunion 14 h 15 mars")).toBe("Réunion 14 h");
  });

  it("the end-of-line rule doesn't depend on the clock Dobo shows", () => {
    i18n.hour12 = true;
    try {
      expect(at("Sport 1 h")).toBe("Th 10/12 01:00");
      expect(at("Dentiste 14 h")).toBe("We 9/12 14:00");
    } finally {
      i18n.hour12 = false;
    }
  });
});

describe("a bare hour follows the clock Dobo shows (owner's call, 2026-12-06)", () => {
  it("24-hour clock (the default): \"at 5:30\", \"at 4\", « à 3 » as written", () => {
    expect(at("Call mom at 5:30")).toBe("Th 10/12 05:30");
    expect(at("Call mom at 4")).toBe("Th 10/12 04:00");
    expect(at("Appeler maman à 3")).toBe("Th 10/12 03:00");
    expect(at("Call mom tomorrow at 3")).toBe("Th 10/12 03:00");
    expect(at("Call mom at 3pm")).toBe("We 9/12 15:00");
    expect(at("Call mom 5:30 pm")).toBe("We 9/12 17:30");
    expect(at("Call mom tonight")).toBe("We 9/12 19:00");
    expect(at("Gym every friday at 4")).toBe("Fr 11/12 04:00");
  });

  it("12-hour clock: the afternoon, from 1 to 6", () => {
    i18n.hour12 = true;
    try {
      expect(at("Call mom at 5:30")).toBe("We 9/12 17:30");
      expect(at("Call mom at 4")).toBe("We 9/12 16:00");
      expect(at("Appeler maman à 3")).toBe("We 9/12 15:00");
      expect(at("Call mom tomorrow at 3")).toBe("Th 10/12 15:00");
      expect(at("Call mom at 4 am")).toBe("Th 10/12 04:00");
      expect(at("Call mom at 7")).toBe("Th 10/12 07:00");
      expect(at("Gym every friday at 4")).toBe("Fr 11/12 16:00");
    } finally {
      i18n.hour12 = false;
    }
  });
});

describe("\"this morning\" / « ce matin » before 09:00 is today's, in both languages (M3)", () => {
  it("at 07:30 and 08:30: today 09:00; after 09:00: tomorrow's", () => {
    for (const hm of [[7, 30], [8, 30]]) {
      const now = new Date(2026, 11, 9, hm[0], hm[1]);
      for (const s of ["x this morning", "x ce matin", "x cette matinée"]) expect(at(s, now), `${s} ${hm}`).toBe("We 9/12 09:00");
    }
    for (const s of ["x this morning", "x ce matin"]) expect(at(s)).toBe("Th 10/12 09:00");
  });
});

describe("« soirée » and « matinée » are never cut mid-word (M5)", () => {
  it("« cette soirée », « dans la soirée », « en soirée » are the evening, taken whole", () => {
    for (const s of ["Appeler maman cette soirée", "Appeler maman dans la soirée", "Appeler maman en soirée"]) {
      expect(at(s), s).toBe("We 9/12 19:00");
      expect(words(s), s).toBe("Appeler maman");
    }
    expect(at("Appeler maman dans la matinée")).toBe("Th 10/12 09:00");
    expect(words("Appeler maman dans la matinée")).toBe("Appeler maman");
    // At 23:30 the evening has started: the next whole hour, as « ce soir ».
    expect(at("x cette soirée", new Date(2026, 11, 9, 23, 30))).toBe("Th 10/12 00:00");
  });

  it("the words alone stay words", () => {
    for (const s of ["Soirée jeux", "Belle soirée", "Grasse matinée"]) plain(s);
  });
});

describe("a date with an hour typed on that day, after the hour, is next month's (L1)", () => {
  it("« Loyer le 9 à 8h », \"Rent the 9th 8am\" on the 9th at 10:30: 9 January", () => {
    expect(at("Loyer le 9 à 8h")).toBe("Sa 9/1 08:00");
    expect(at("Rent the 9th 8am")).toBe("Sa 9/1 08:00");
    // Still to come today: today.
    expect(at("Loyer le 9 à 8h", new Date(2026, 11, 9, 7, 30))).toBe("We 9/12 08:00");
    expect(at("Loyer le 9 à 14h")).toBe("We 9/12 14:00");
  });
});

describe("joining words left after the time go; real words stay (L4)", () => {
  it("vers, d'ici, jusqu'à, around, in the, the", () => {
    expect(words("Dentiste vers 15h")).toBe("Dentiste");
    expect(words("Dentiste vers midi")).toBe("Dentiste");
    expect(words("Payer d'ici 15h")).toBe("Payer");
    expect(words("Payer d’ici demain")).toBe("Payer");
    expect(words("Payer jusqu’à vendredi")).toBe("Payer");
    expect(words("Call around 3pm")).toBe("Call");
    expect(words("Call mom in the morning")).toBe("Call mom");
    expect(words("Call Paul the 4th of July")).toBe("Call Paul");
  });

  it("\"Plan A\", \"Stand by\" and \"Think about\" keep their word", () => {
    expect(words("Plan A tomorrow")).toBe("Plan A");
    expect(words("Plan A demain")).toBe("Plan A");
    expect(words("Stand by tomorrow")).toBe("Stand by");
    expect(words("Drop by tomorrow")).toBe("Drop by");
    expect(words("Pay by Friday")).toBe("Pay");
    expect(words("Think about tomorrow")).toBe("Think about");
    // A small « a » is still « à »: "Call Chanel a" loses it.
    expect(words("Appeler a 15h")).toBe("Appeler");
  });
});

describe("a word's \"-in\" is no \"in\" (L5)", () => {
  it("\"Check-in 14h\" keeps its word and is 14:00, not in 14 hours", () => {
    expect(words("Check-in 14h")).toBe("Check-in");
    expect(at("Check-in 14h")).toBe("We 9/12 14:00");
    expect(words("Log-in 9h")).toBe("Log-in");
    // (« Check-in 14 h » at the line's end is 14:00 too since 2026-12-06.)
    expect(words("Check-in 14 h")).toBe("Check-in");
    expect(at("Check-in 14 h")).toBe("We 9/12 14:00");
    expect(words("Check-in dans 2h")).toBe("Check-in");
    expect(at("Check-in dans 2h")).toBe("We 9/12 12:30");
  });
});

describe("Later…'s Pick a time: the words of a choice give that choice's time (M4, owner's call)", () => {
  const now = ref.getTime();
  const choices = laterChoices(now, defaultDay);
  const of = (label: string) => choices.find((c) => c.label === label)!.at;

  it("\"tomorrow morning\" / « demain matin » is the list's Tomorrow morning (My day's start)", () => {
    expect(new Date(of("Tomorrow morning")).getHours()).toBe(8);
    for (const s of ["tomorrow morning", "Demain matin", "  demain   matin "]) expect(laterPick(s, choices), s).toBe(of("Tomorrow morning"));
    for (const s of ["this evening", "ce soir", "Tonight"]) expect(laterPick(s, choices), s).toBe(of("This evening"));
    for (const s of ["next monday", "Lundi prochain"]) expect(laterPick(s, choices), s).toBe(of("Next Monday"));
  });

  it("on a Monday at 01:00: Tomorrow morning is this morning, Next Monday a week on (L6)", () => {
    const monday = laterChoices(new Date(2026, 11, 14, 1, 0).getTime(), defaultDay);
    const day = (label: string) => new Date(monday.find((c) => c.label === label)!.at);
    expect(day("Tomorrow morning").getDate()).toBe(14);
    expect(day("Tomorrow morning").getHours()).toBe(8);
    expect(day("Next Monday").getDate()).toBe(21);
    expect(laterPick("demain matin", monday)).toBe(day("Tomorrow morning").getTime());
  });

  it("any other words, or a choice not offered, are read as typed", () => {
    expect(laterPick("tomorrow 2pm", choices)).toBeNull();
    expect(laterPick("demain matin 10h", choices)).toBeNull();
    // At 21:00 "This evening" isn't offered: "ce soir" is any typed time.
    const late = laterChoices(new Date(2026, 11, 9, 21, 0).getTime(), defaultDay);
    expect(laterPick("ce soir", late)).toBeNull();
  });
});
