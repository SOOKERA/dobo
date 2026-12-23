// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A length of time is no time: "plan the week" stays as typed, with no reminder; "in a week" says
// when. In a When field, where only a time is typed, "30 min" alone is from now.
import { describe, expect, it } from "vitest";
import { findDate, parseCapture } from "./capture";

// A Sunday, 11:00.
const REF = new Date(2026, 11, 20, 11, 0);
const read = (s: string, span = false) => {
  const p = parseCapture(s, "task", REF, { span });
  const d = p.due;
  return d ? [p.text, `${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`] : [p.text, null];
};

describe("a length of time stays in the words, with no time set", () => {
  const LINES = `plan the week|plan the month|plan the day|plan the year|plan the hour|plan the weekend|review the quarter|the week ahead|plan the week’s menu|day of the week
wait a minute|take a day off|book a week in Rome|one week of holiday|a few days off|half an hour walk|water twice a day|run 3 times a week|a weekend in Rome
rent for 2 weeks|two days of work|30 minutes of yoga|30 minute walk|the minutes of the meeting|the week before Christmas|plan this week|last week report|call in the week
planifier la semaine|une semaine de repos|30 minutes de yoga|10 min d’étirements|courir pendant 30 min|hôtel pour 2 semaines|bilan du mois dernier|notes de la semaine dernière|bilan des 3 derniers mois|les 2 semaines passées
1 hour 30 min of yoga|2 hours and 15 minutes of reading|study 2 hours a day|work 4 days a week|marcher 30 min par jour|a 20 min nap|rest for at least 20 minutes|away for another 2 weeks|walk for 2h|away for 2 to 3 days|2-3 weeks of work
call 10 minutes before dinner|read 30 min before bed|pack 2 days before the trip|an hour before sunset|the day before wedding|drink water every 2 hours|boire toutes les 30 minutes|call the week after next
Réunion de 30 minutes|Séjour de 3 jours|Courir pendant une heure|partir pour une semaine|Courir pendant 2 h
run for 1 hour 30 min|away for 2 weeks and 3 days|Courir pendant 1 heure 30 minutes|Réunion de 1 heure 30 minutes|run for 1h30|2 hours with Bob|3 days in Rome|20 min nap|5 min stretch|Enfants de 3 ans à 6 ans
a week before Friday|10 days before Friday|a few days before Friday|do it 2 days before|eat 2 hours before noon|3 days before Christmas|check in 24 hours before the flight`;
  for (const s of LINES.split(/[|\n]/))
    it(s, () => {
      expect(read(s)).toEqual([s, null]);
      expect(findDate(s, REF)).toBeNull();
    });
});

describe("the time said beside it is the one read", () => {
  it.each([
    ["plan the week tomorrow", "plan the week", "21/12 9:00"],
    ["plan the week 3pm", "plan the week", "20/12 15:00"],
    ["plan the week at 9am", "plan the week", "21/12 9:00"],
    ["plan the week on Friday", "plan the week", "25/12 9:00"],
    ["plan the week of March 3", "plan the week", "3/3 9:00"],
    ["meet for an hour tomorrow 9am", "meet for an hour", "21/12 9:00"],
    ["away for a week from Monday", "away for a week", "21/12 9:00"],
    ["plan the week before noon", "plan the week", "20/12 12:00"],
    ["a 1 hour call at 3pm", "a 1 hour call", "20/12 15:00"],
    ["practice piano 15 minutes a day at 6pm", "practice piano 15 minutes a day", "20/12 18:00"],
    ["meeting Friday for 30 min at 3pm", "meeting for 30 min", "25/12 15:00"],
    ["gym at 6pm for 2 hours on Monday", "gym for 2 hours", "21/12 18:00"],
    ["Réunion de 2 heures demain 14h", "Réunion de 2 heures", "21/12 14:00"],
    ["Réunion de 2 heures à 14h", "Réunion de 2 heures", "20/12 14:00"],
    ["Réunion demain pendant 2 heures à 14h", "Réunion pendant 2 heures", "21/12 14:00"],
    ["meeting Sunday for an hour at 9am", "meeting for an hour", "27/12 9:00"],
    ["meeting on the 20th for an hour at 9am", "meeting for an hour", "20/1 9:00"],
    ["meeting the 24th for an hour at 2pm", "meeting for an hour", "24/12 14:00"],
    ["movie tonight for 2 hours at 9pm", "movie for 2 hours", "20/12 21:00"],
    ["Sport ce soir pendant une heure à 20h", "Sport pendant une heure", "20/12 20:00"],
    ["run 30 min at 8am", "run 30 min", "21/12 8:00"],
    ["call Bob 3pm (15 min)", "call Bob (15 min)", "20/12 15:00"],
    ["Réunion de 1h30 à 10h", "Réunion de 1h30", "21/12 10:00"],
    ["stay 10 days from tomorrow", "stay 10 days", "21/12 9:00"],
    ["conference 3 days from Wednesday to Friday", "conference 3 days", "23/12 9:00"],
    ["send the minutes tomorrow", "send the minutes", "21/12 9:00"],
    ["6pm: 30 minutes of yoga on Friday", "30 minutes of yoga", "25/12 18:00"],
    ["Friday for an hour (3pm)", "for an hour", "25/12 15:00"],
    ["planifier la semaine à 14h", "planifier la semaine", "20/12 14:00"],
  ])("%s", (s, text, due) => expect(read(s)).toEqual([text, due]));
});

describe("what says when still does", () => {
  it.each([
    ["call in a week", "call", "27/12 9:00"],
    ["call in an hour", "call", "20/12 12:00"],
    ["call in half an hour", "call", "20/12 11:30"],
    ["call in about an hour", "call", "20/12 12:00"],
    ["call in 2 weeks", "call", "3/1 9:00"],
    ["reply within the hour", "reply", "20/12 12:00"],
    ["call a week from now", "call", "27/12 9:00"],
    ["pack 2 days before Friday", "pack", "23/12 9:00"],
    ["call back in a few minutes", "call back", "20/12 11:03"],
    ["check on Léa in a few days", "check on Léa", "23/12 9:00"],
    ["fix in the next few days", "fix", "23/12 9:00"],
    ["send invoices end of the month 5pm", "send invoices", "31/12 17:00"],
    ["report by end of this week", "report", "26/12 9:00"],
    ["pay the last day of the month", "pay", "31/12 9:00"],
    ["pay last day of next month", "pay", "31/1 9:00"],
    ["pay rent the second of March", "pay rent", "2/3 9:00"],
    ["eat an hour before noon", "eat", "20/12 11:00"],
    ["call Bob a week today", "call Bob", "27/12 9:00"],
    ["call a week from Friday", "call", "1/1 9:00"],
    ["pack the day before Friday", "pack", "24/12 9:00"],
    ["get rid of tomorrow", "get rid of", "21/12 9:00"],
    ["the last day of next year", "", "31/12 9:00"],
    ["finish within the week", "finish", "27/12 9:00"],
    ["Laundry 30 min", "Laundry", "20/12 11:30"],
    ["run 2 hours", "run", "20/12 13:00"],
    ["send the report 10 days from today", "send the report", "30/12 9:00"],
    ["pay 2 months from today", "pay", "20/2 9:00"],
    ["Garde de 6h à 14h", "Garde", "21/12 6:00"],
    ["Call Paul tomorrow at 17h", "Call Paul", "21/12 17:00"],
    ["tomorrow 17h", "", "21/12 17:00"],
    ["Friday at 9h30", "", "25/12 9:30"],
    ["Dentist tomorrow, 14h", "Dentist", "21/12 14:00"],
    ["rdv demain at 5pm", "rdv", "21/12 17:00"],
    ["call in 2 days at 17h", "call", "22/12 17:00"],
    ["Call Paul tomorrow around 17h", "Call Paul", "21/12 17:00"],
    ["Dentist tomorrow - 14h", "Dentist", "21/12 14:00"],
    ["rdv tomorrow until 17h with Paul", "rdv until 17h with Paul", "21/12 9:00"],
    ["Leave tomorrow after 17h", "Leave", "21/12 17:00"],
    ["dinner tonight for 2 hours at 8", "dinner for 2 hours", "20/12 20:00"],
    ["Call tonight at 8h", "Call", "20/12 20:00"],
    ["dinner this evening at 20h", "dinner", "20/12 20:00"],
    ["Call Paul (tomorrow at 17h)", "Call Paul", "21/12 17:00"],
    ["Lunch tomorrow around midi", "Lunch", "21/12 12:00"],
    // (Owner, 2026-12-21: how long, said as an hour is written; « heures » is the hour's word; a
    // part of the day after a plain word is a name.)
    ["Do 2h of yoga", "Do 2h of yoga", null],
    ["faire 2h de yoga", "faire 2h de yoga", null],
    ["tomorrow 1h30 of reading", "1h30 of reading", "21/12 9:00"],
    ["Rdv à 3h de l'après-midi", "Rdv", "20/12 15:00"],
    ["Dentiste à 15 heures", "Dentiste", "20/12 15:00"],
    ["rdv à 9 heures 30 demain", "rdv", "21/12 9:30"],
    ["Movie night", "Movie night", null],
    ["movie night on Friday", "movie night", "25/12 9:00"],
    ["game night tomorrow at 8pm", "game night", "21/12 20:00"],
    ["Late night snack", "Late night snack", null],
    ["Dîner du soir", "Dîner du soir", null],
    ["Call mom at night", "Call mom", "20/12 19:00"],
    ["appeler le soir", "appeler", "20/12 19:00"],
    // (Their audit: after a repeat, « heures » alone, et demie, the evening first, "of".)
    ["every Friday night", "", "25/12 19:00"],
    ["tous les vendredis soir", "", "25/12 19:00"],
    ["dormir 8 heures", "dormir 8 heures", null],
    ["2 heures 30 de route", "2 heures 30 de route", null],
    ["Dentiste 15 heures", "Dentiste", "20/12 15:00"],
    ["rdv à 15 heures et demie", "rdv", "20/12 15:30"],
    ["rdv 15h et quart", "rdv", "20/12 15:15"],
    ["à 15 heures moins le quart", "", "20/12 14:45"],
    ["à 7 heures pile", "", "21/12 7:00"],
    ["1h et demie de sport", "1h et demie de sport", null],
    ["movie night at 8", "movie night", "20/12 20:00"],
    ["soir à 8h", "soir", "20/12 20:00"],
    ["on the evening of the 24th", "", "24/12 19:00"],
    ["appel 9h d'Anna", "appel d'Anna", "21/12 9:00"],
    ["Café 8h de préférence", "Café de préférence", "21/12 8:00"],
    ["Morning: call Paul", "call Paul", "21/12 9:00"],
    ["plan next week", "plan", "27/12 9:00"],
    ["gym this weekend", "gym", "26/12 9:00"],
    ["call the day after tomorrow", "call", "22/12 9:00"],
    ["rappeler dans une semaine", "rappeler", "27/12 9:00"],
    ["planifier la semaine prochaine", "planifier", "27/12 9:00"],
  ])("%s", (s, text, due) => expect(read(s)).toEqual([text, due]));
});

it("in a When field, a part of the day alone is a time (never a name)", () => {
  for (const [w, due] of [["morning", "21/12 9:00"], ["evening", "20/12 19:00"], ["night at 10", "20/12 22:00"], ["soir", "20/12 19:00"]]) expect(read(`x ${w}`, true)[1]).toBe(due);
});

it("in a When field, a length alone is from now", () => {
  for (const [s, due] of [["30 min", "20/12 11:30"], ["an hour", "20/12 12:00"], ["a week", "27/12 9:00"], ["2 weeks", "3/1 9:00"], ["the weekend", "26/12 9:00"]]) expect(read(`x ${s}`, true)[1]).toBe(due);
});

it("a day and its hour round a length, offered while editing: the day's words, with the hour", () => {
  const f = findDate("meeting Friday for 30 min at 3pm", REF)!;
  expect([f.index, f.length, f.due.getDate(), f.due.getHours(), f.certain]).toEqual([8, 24, 25, 15, true]);
  const g = findDate("Dec 24 for an hour at 3pm", REF)!;
  expect([g.index, g.length]).toEqual([0, 25]);
  const k = findDate("Call Paul tomorrow at 17h", REF)!;
  expect([k.index, k.length, k.due.getHours(), k.certain]).toEqual([10, 15, 17, true]);
  // ("Tonight 20h" stays a part of the day: the Calendar's "+ Add on a day" keeps the day it is on.)
  const p = parseCapture("Call tonight 20h", "task", REF);
  expect([p.dayTyped, p.partHm]).toEqual([false, 1200]);
});

it("a very long line stays quick to read", () => {
  const t = performance.now();
  parseCapture("plan the week and call mom ".repeat(400), "task", REF);
  expect(performance.now() - t).toBeLessThan(1000);
});
