// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Whole-app fix round B: times and day words as people type them, English and French (time H1,
// M6, M7, L3; board H1, H2, L3).
import { describe, expect, it } from "vitest";
import { findDate, parseCapture } from "./capture";
import { i18n } from "./i18n.svelte";
import { findRepeat } from "./repeat";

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
const words = (s: string) => parse(s).text;

describe("French hours written the French way, with spaces (time H1)", () => {
  it("« 14 h », « 16 h 45 », « 9 h 30 » are those hours, and nothing of them is left in the words", () => {
    // (« 14 h » alone, with no « à », day or minutes, is a duration since the last fix round,
    // times M2: captureLastTimes.test.ts.)
    expect(at("Dentiste à 14 h")).toBe("We 9/12 14:00");
    expect(words("Dentiste à 14 h")).toBe("Dentiste");
    expect(at("x 16 h 45")).toBe("We 9/12 16:45");
    expect(words("x 16 h 45")).toBe("x");
    expect(at("x à 9 h")).toBe("Th 10/12 09:00");
    expect(at("Appeler demain 14 h")).toBe("Th 10/12 14:00");
    expect(words("Appeler demain 14 h")).toBe("Appeler");
    expect(at("Rdv vendredi 9 h 30")).toBe("Fr 11/12 09:30");
    expect(words("Rdv vendredi 9 h 30")).toBe("Rdv");
    expect(at("Appeler à 14 h")).toBe("We 9/12 14:00");
    expect(words("Appeler à 14 h")).toBe("Appeler");
    expect(at("x vers 23 h")).toBe("We 9/12 23:00");
  });

  it("after « dans » / \"in\" it stays a duration", () => {
    expect(at("x dans 2 h")).toBe("We 9/12 12:30");
    expect(words("x dans 2 h")).toBe("x");
  });

  it("the smart date in a line being edited covers the whole hour as written", () => {
    const text = "Dentiste 16 h 45 svp";
    const f = findDate(text, ref)!;
    expect(text.slice(f.index, f.index + f.length)).toBe("16 h 45");
    expect(f.due.getHours()).toBe(16);
    expect(f.due.getMinutes()).toBe(45);
  });
});

describe("a word ending in \"a\" before a time keeps its last letter (board H1)", () => {
  it("never cut: Backup data 3pm, Call Léa 8pm, Beta 9h", () => {
    expect(words("Backup data 3pm")).toBe("Backup data");
    expect(at("Backup data 3pm")).toBe("We 9/12 15:00");
    expect(words("Call Léa 8pm")).toBe("Call Léa");
    expect(words("Beta 9h")).toBe("Beta");
    expect(at("Beta 9h")).toBe("Th 10/12 09:00");
    expect(words("Pasta 3pm")).toBe("Pasta");
    expect(words("Projet Beta 9h demain")).toBe("Projet Beta");
    // A number alone after it is still no time: "Call Rita 3" is words.
    expect(parse("Call Rita 3").due).toBeNull();
    expect(words("Call Rita 3")).toBe("Call Rita 3");
  });

  it("« à » and \"at\" as words still go, with their hour", () => {
    expect(words("Pizza à 20h")).toBe("Pizza");
    expect(at("Pizza à 20h")).toBe("We 9/12 20:00");
    expect(words("Appeler à 3")).toBe("Appeler");
    // On the 24-hour clock (the default) « à 3 » is 03:00; on the 12-hour clock, the afternoon.
    expect(at("Appeler à 3")).toBe("Th 10/12 03:00");
    i18n.hour12 = true;
    try {
      expect(at("Appeler à 3")).toBe("We 9/12 15:00");
    } finally {
      i18n.hour12 = false;
    }
    expect(words("Data at 3pm")).toBe("Data");
  });

  it("the smart date leaves the letter out of its underline", () => {
    const text = "Backup data 3pm";
    const f = findDate(text, ref)!;
    expect(text.slice(f.index, f.index + f.length)).toBe("3pm");
  });
});

describe("a day without an hour, typed for today, isn't born late (time M6)", () => {
  it("today, aujourd'hui, today's weekday: the next whole hour once 09:00 has passed", () => {
    expect(at("x today")).toBe("We 9/12 11:00");
    expect(at("x aujourd'hui")).toBe("We 9/12 11:00");
    expect(at("x wednesday")).toBe("We 9/12 11:00");
    expect(at("x mercredi")).toBe("We 9/12 11:00");
    // Before 09:00: 09:00, as any other day.
    expect(at("x today", new Date(2026, 11, 9, 7, 15))).toBe("We 9/12 09:00");
    expect(at("x tomorrow")).toBe("Th 10/12 09:00");
    // In the day's last hour: 23:59, never tomorrow.
    expect(at("x today", new Date(2026, 11, 9, 23, 20))).toBe("We 9/12 23:59");
  });
});

describe("other typed times (time M7)", () => {
  it("in 1h30 / dans 1h30: that long from now", () => {
    expect(at("x dans 1h30")).toBe("We 9/12 12:00");
    expect(words("x dans 1h30")).toBe("x");
    expect(at("x in 1h30")).toBe("We 9/12 12:00");
    expect(words("x in 1h30")).toBe("x");
    expect(at("x dans 1 h 30")).toBe("We 9/12 12:00");
    expect(at("x in 2 hours")).toBe("We 9/12 12:30");
  });

  it("day after tomorrow is in two days, as après-demain", () => {
    expect(at("x day after tomorrow")).toBe("Fr 11/12 09:00");
    expect(words("Pay the day after tomorrow")).toBe("Pay");
    expect(at("x après-demain")).toBe("Fr 11/12 09:00");
  });

  it("« le 24 » / \"the 24th\": the next 24th, once, in both languages", () => {
    expect(at("Facture le 24")).toBe("Th 24/12 09:00");
    expect(words("Facture le 24")).toBe("Facture");
    expect(parse("Facture le 24").repeat).toBeNull();
    expect(at("Bill the 24th")).toBe("Th 24/12 09:00");
    expect(words("Bill the 24th")).toBe("Bill");
    expect(at("Bill on the 24th")).toBe("Th 24/12 09:00");
    // Gone by this month: next month's.
    expect(at("x le 8")).toBe("Fr 8/1 09:00");
    expect(at("x le 1er")).toBe("Fr 1/1 09:00");
    // A month without it: the next that has it.
    expect(at("x the 31st", new Date(2026, 10, 2, 10))).toBe("Th 31/12 09:00");
    // With its hour.
    expect(at("Facture le 15 à 14h")).toBe("Tu 15/12 14:00");
    expect(at("Facture le 15 9 h 30")).toBe("Tu 15/12 09:30");
    expect(at("Bill the 15th at 2pm")).toBe("Tu 15/12 14:00");
    // Not a day: « le 2e étage », a date that doesn't exist.
    expect(parse("x le 2e étage").due).toBeNull();
    expect(parse("x le 32").due).toBeNull();
  });

  it("« aujourd’hui » with the typographic apostrophe, as Dobo writes it", () => {
    expect(at("x aujourd’hui")).toBe("We 9/12 11:00");
    expect(words("Appeler aujourd’hui")).toBe("Appeler");
    // The apostrophe is kept in the words left.
    expect(words("L’appeler demain")).toBe("L’appeler");
  });

  it("French hours with their part of the day: « 3h du matin », « 8h du soir », « de 10h »", () => {
    expect(at("x 3h du matin")).toBe("Th 10/12 03:00");
    expect(words("x 3h du matin")).toBe("x");
    expect(at("x 3 h du matin")).toBe("Th 10/12 03:00");
    expect(at("x 8h du soir")).toBe("We 9/12 20:00");
    expect(at("x 3h de l'après-midi")).toBe("We 9/12 15:00");
    expect(at("Rdv de 15h")).toBe("We 9/12 15:00");
    expect(at("Course de 10h")).toBe("Th 10/12 10:00");
    expect(words("Course de 10h")).toBe("Course");
  });
});

describe("one hour per part of the day, the same in English and French (time L3, board L3)", () => {
  it("evening, tonight, night ↔ soir, ce soir, nuit: 19:00", () => {
    for (const s of ["tonight", "this evening", "ce soir", "cette nuit"]) expect(at(`x ${s}`)).toBe("We 9/12 19:00");
    expect(at("x friday evening")).toBe("Fr 11/12 19:00");
    expect(at("x vendredi soir")).toBe("Fr 11/12 19:00");
    expect(at("x Thursday night")).toBe("Th 10/12 19:00");
    expect(parse("Call Paul tonight").partHm).toBe(19 * 60);
    expect(parse("Appeler Paul ce soir").partHm).toBe(19 * 60);
  });

  it("afternoon ↔ après-midi: 15:00; morning ↔ matin: 09:00; noon ↔ midi: 12:00", () => {
    expect(at("x this afternoon")).toBe("We 9/12 15:00");
    expect(at("x cet après-midi")).toBe("We 9/12 15:00");
    expect(at("x tomorrow afternoon")).toBe("Th 10/12 15:00");
    expect(at("x demain après-midi")).toBe("Th 10/12 15:00");
    expect(parse("x cet après-midi").partHm).toBe(15 * 60);
    expect(at("x tomorrow morning")).toBe("Th 10/12 09:00");
    expect(at("x demain matin")).toBe("Th 10/12 09:00");
    expect(at("x tomorrow noon")).toBe("Th 10/12 12:00");
    expect(at("x demain midi")).toBe("Th 10/12 12:00");
  });

  it("an hour typed with it is as written", () => {
    expect(at("x tonight 9pm")).toBe("We 9/12 21:00");
    expect(at("x ce soir 20h")).toBe("We 9/12 20:00");
  });

  it("today's part already started: the next whole hour; this morning and tonight late stay as they were (owner)", () => {
    expect(at("x ce soir", new Date(2026, 11, 9, 19, 10))).toBe("We 9/12 20:00");
    expect(at("x this afternoon", new Date(2026, 11, 9, 16, 5))).toBe("We 9/12 17:00");
    expect(at("x this morning")).toBe("Th 10/12 09:00");
  });

  it("\"at 4:30\" alone is as written on the 24-hour clock, the afternoon on the 12-hour one, as \"at 4\"", () => {
    expect(at("Call Sam at 4:30")).toBe("Th 10/12 04:30");
    expect(words("Call Sam at 4:30")).toBe("Call Sam");
    i18n.hour12 = true;
    try {
      expect(at("Call Sam at 4:30")).toBe("We 9/12 16:30");
      expect(at("at 7:30")).toBe("Th 10/12 07:30");
    } finally {
      i18n.hour12 = false;
    }
    expect(at("at 7:30")).toBe("Th 10/12 07:30");
    expect(at("at 4:30am")).toBe("Th 10/12 04:30");
  });

  it("joining words left over: « Le 3 mars anniversaire », « Payer avant vendredi ! », \"The 24th: rent\"", () => {
    expect(words("Le 3 mars anniversaire")).toBe("anniversaire");
    expect(words("Payer avant vendredi !")).toBe("Payer");
    expect(parse("Payer avant vendredi !").deadline).toBe(true);
    expect(words("Send report by Friday 5pm")).toBe("Send report");
    expect(words("The 24th: rent")).toBe("rent");
    expect(words("x l’après-midi")).toBe("x");
    expect(words("x de 9h à 17h")).toBe("x");
    // Words in the middle stay.
    expect(words("Plan a party Friday")).toBe("Plan a party");
    expect(words("Call la banque demain")).toBe("Call la banque");
  });
});

describe("\"on the 15th\" is once; \"every 15th\" repeats (board H2, owner's call)", () => {
  it("on the 15th / « le 15 »: the next 15th, no repeat", () => {
    for (const s of ["Gym on the 15th", "Gym le 15"]) {
      const p = parse(s);
      expect(p.repeat).toBeNull();
      expect(at(s)).toBe("Tu 15/12 09:00");
      expect(p.text).toBe("Gym");
    }
    expect(findRepeat("Dentist on the 15th")).toBeNull();
  });

  it("every 15th, each month on the 15th, the 15th of every month, « tous les 15 », « chaque mois le 15 »: monthly", () => {
    for (const s of ["Rent every 15th", "Rent each month on the 15th", "Rent on the 15th of every month", "Loyer tous les 15", "Loyer chaque mois le 15", "Loyer le 15 de chaque mois", "Loyer tous les mois le 15"]) {
      const p = parse(s);
      expect(p.repeat, s).toMatchObject({ freq: "month", monthday: 15 });
      expect(at(s), s).toBe("Tu 15/12 09:00");
      expect(p.text, s).toMatch(/^(Rent|Loyer)$/);
    }
  });

  it("« tous les 15 jours » is every 15 days, not the 15th", () => {
    expect(parse("Sport tous les 15 jours").repeat).toMatchObject({ freq: "day", interval: 15 });
  });

  it("a weekday typed beside \"every week\" is the week's day", () => {
    expect(parse("Gym every week on friday").repeat).toMatchObject({ freq: "week", days: [5] });
    expect(at("Gym every week on friday")).toBe("Fr 11/12 09:00");
  });
});
