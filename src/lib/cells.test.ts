// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How each type of detail is shown and typed (cells.ts, cellHtml.ts): what is shown can be typed back,
// in either language; a number typed is the one a calculation reads; nothing typed is ever a tag.
import { afterEach, describe, expect, it } from "vitest";
import { Fields, read } from "./backendMockCalc";
import { cellHtml, esc } from "./cellHtml";
import { cellKey, cellWords, choicesIn, compareKeys, readCell, readDate, readNumber, showCell, showDate, showNumber, showWeb, typedCell, typedDate, typedNumber, webHref } from "./cells";
import { i18n, type Lang } from "./i18n.svelte";
import { vaultWords } from "./vaultWords";
import type { FieldOptions, FieldType, ThingField } from "./types";
import type { ThingLook } from "./writing/setup";

afterEach(() => void (i18n.choice = "en"));
const say = (l: Lang) => void (i18n.choice = l);
const f = (type: FieldType, options: FieldOptions = {}): ThingField => ({ id: "f", kind: "k", name: "It", type, options, sort: 0, quiet: false, gone_at: null });
/** The spaces as they are read. */
const seen = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const NOW = new Date(2026, 11, 15, 10, 30);

describe("numbers and money", () => {
  it.each<[number, { unit?: string; decimals?: number }, string, string]>([
    [1920, { unit: " €", decimals: 2 }, "1,920 €", "1 920 €"],
    [12.5, { unit: " €", decimals: 2 }, "12.50 €", "12,50 €"],
    [60, { unit: " €" }, "60 €", "60 €"],
    [2021, { decimals: 0 }, "2021", "2021"],
    [2021, {}, "2021", "2021"],
    [12000, {}, "12,000", "12 000"],
    [1234567.891, {}, "1,234,567.891", "1 234 567,891"],
    [0.1 + 0.2, {}, "0.3", "0,3"],
    [1.005, { decimals: 2 }, "1.01", "1,01"],
    [-1920.5, { unit: " €", decimals: 2 }, "-1,920.50 €", "-1 920,50 €"],
    [59.6, { unit: " %", decimals: 0 }, "60 %", "60 %"],
    [-0.001, { decimals: 2 }, "0", "0"],
    [4.999, { decimals: 2 }, "5", "5"],
    [999.999, { unit: " €", decimals: 2 }, "1,000 €", "1 000 €"],
  ])("%s %o", (n, o, en, fr) => {
    expect(seen(showNumber(n, o))).toBe(en);
    say("fr");
    expect(seen(showNumber(n, o))).toBe(fr);
  });

  it("a number never comes apart from its unit", () => {
    expect(showNumber(60, { unit: " €" })).toBe("60\u00a0€");
  });

  it.each<[string, number | null, number | null]>([
    ["1920.5", 1920.5, 1920.5],
    ["1920,5", 1920.5, 1920.5],
    ["1,920", 1920, 1.92],
    ["1.920", 1.92, 1.92],
    ["1,920.50", 1920.5, 1920.5],
    ["1.920,50", 1920.5, 1920.5],
    ["1 920,50", 1920.5, 1920.5],
    ["1\u202f920", 1920, 1920],
    ["1,234,567", 1234567, 1234567],
    ["1.234.567", 1234567, 1234567],
    ["0,500", 0.5, 0.5],
    ["12,5", 12.5, 12.5],
    [".5", 0.5, 0.5],
    [",5", 0.5, 0.5],
    ["5.", 5, 5],
    ["-5", -5, -5],
    ["−5", -5, -5],
    ["+5", 5, 5],
    ["007", 7, 7],
    ["0", 0, 0],
    ["-0", 0, 0],
    // Not one number.
    ["", null, null],
    ["about 300", null, null],
    ["1 2", null, null],
    ["12,34,5", null, null],
    ["1,92,000", null, null],
    ["1.2.3", null, null],
    ["1e5", null, null],
    ["Infinity", null, null],
    ["5h", null, null],
    ["1.920.50", null, null],
    ["2026-12-21", null, null],
    ["--5", null, null],
  ])("typed %j", (typed, en, fr) => {
    expect(readNumber(typed)).toBe(en);
    say("fr");
    expect(readNumber(typed)).toBe(fr);
  });

  it("its unit may be typed, before or after; another one may not", () => {
    for (const s of ["60 €", "60€", "€60", "€ 60"]) expect(readNumber(s, " €"), s).toBe(60);
    expect(readNumber("32 H", " h")).toBe(32);
    expect(readNumber("32 km", " h")).toBeNull();
    expect(readNumber("60 €")).toBeNull();
  });

  it("what is shown, and what a field opens on, can be typed back", () => {
    for (const l of ["en", "fr"] as const) {
      say(l);
      for (const n of [0, 5, -5, 1.5, 1920, 1920.5, 2021, 12000, 1234567.89, 0.001, 123456789012.25, 1000, 999.5, -1000]) {
        expect(readNumber(typedNumber(n)), `${l} ${typedNumber(n)}`).toBe(n);
        expect(readNumber(showNumber(n)), `${l} ${showNumber(n)}`).toBe(n);
        expect(readNumber(showNumber(n, { unit: " €" }), " €"), `${l} ${showNumber(n, { unit: " €" })}`).toBe(n);
      }
    }
  });

  it("more than 15 figures that count can't be kept as they are typed: refused, and said", () => {
    const said = (typed: string, unit?: string) => {
      const r = readCell(f("number", unit ? { unit } : {}), typed, NOW);
      return r.ok ? r.cell : vaultWords(r);
    };
    for (const s of ["1234567890123456", "12345678901234567890", "-1234567890123456", "0.1234567890123456", "1234567890.123456", "1,234,567,890,123,456"]) {
      expect(readNumber(s), s).toBeNull();
      expect(said(s), s).toBe("Too many figures: keep it as text.");
    }
    expect(said("1234567890123456 €", " €")).toBe("Too many figures: keep it as text.");
    say("fr");
    expect(seen(said("1234567890123456") as string)).toBe("Trop de chiffres : gardez-le en texte.");
    // (Zeros before or after say nothing more: what is kept is what was typed.)
    for (const [s, n] of [["123456789012345", 123456789012345], ["000000000000000000042", 42], ["1000000000000000000", 1e18], ["2.50000000000000000000", 2.5], ["0.000000000000000012", 1.2e-17]] as const) expect(readNumber(s), s).toBe(n);
  });

  it("a number a calculation reads is never read as another here", () => {
    const fields = new Fields([], []);
    const parts = ["1", "12", "920", "1920", "000", "0", "5", "50"];
    let both = 0;
    for (const l of ["en", "fr"] as const) {
      say(l);
      for (const a of parts)
        for (const x of ["", ".", ",", " "])
          for (const b of x ? parts : [""])
            for (const y of b ? ["", ".", ","] : [""])
              for (const c of y ? ["5", "50", "000"] : [""]) {
                const s = a + x + b + y + c;
                let theirs: unknown;
                try {
                  theirs = read(s, "k", fields, l);
                } catch {
                  continue;
                }
                const n = (theirs as { n?: number }).n;
                if (n === undefined) continue;
                both++;
                expect(readNumber(s), `${l} ${s}`).toBe(n);
              }
    }
    expect(both).toBeGreaterThan(200);
  });
});

describe("dates", () => {
  it.each<[string, string, string]>([
    ["2026-11-22", "22 Nov", "22 nov."],
    ["2026-01-06", "6 Jan", "6 janv."],
    ["2027-01-08", "Fri 8 Jan", "ven. 8 janv."],
    ["2026-12-15", "15 Dec", "15 déc."],
    ["2026-12-16", "Wed 16 Dec", "mer. 16 déc."],
    ["2025-11-22", "22 Nov 2025", "22 nov. 2025"],
    ["2027-11-22", "22 Nov 2027", "22 nov. 2027"],
  ])("%s", (d, en, fr) => {
    expect(showDate(d, { now: NOW })).toBe(en);
    say("fr");
    expect(showDate(d, { now: NOW })).toBe(fr);
  });
  it("in a page's head, its month in full", () => {
    expect(showDate("2026-11-22", { now: NOW, long: true })).toBe("22 November");
    expect(showDate("2027-01-08", { now: NOW, long: true })).toBe("Fri 8 Jan");
    say("fr");
    expect(showDate("2024-03-01", { now: NOW, long: true })).toBe("1 mars 2024");
  });

  it.each<[string, string | null]>([
    ["2026-12-21", "2026-12-21"],
    ["22 Nov", "2026-11-22"],
    ["22 nov.", "2026-11-22"],
    ["22 novembre 2025", "2025-11-22"],
    ["November 22, 2025", "2025-11-22"],
    ["Nov 22", "2026-11-22"],
    ["1er mars", "2027-03-01"],
    ["6 jan", "2027-01-06"],
    ["3 Aug", "2026-08-03"],
    ["3 août", "2026-08-03"],
    ["22/11", "2026-11-22"],
    ["22/11/2025", "2025-11-22"],
    ["22.11.25", "2025-11-22"],
    // (Two figures: the nearest year, at most 20 to come.)
    ["12/05/85", "1985-05-12"],
    ["1/1/70", "1970-01-01"],
    ["12/05/30", "2030-05-12"],
    ["12/05/46", "2046-05-12"],
    ["12/05/47", "1947-05-12"],
    ["5 12 85", "1985-12-05"],
    ["12 May 85", "1985-05-12"],
    ["12 mai 30", "2030-05-12"],
    ["May 12, 85", "1985-05-12"],
    ["1er janv. 00", "2000-01-01"],
    ["22-11-2025", "2025-11-22"],
    ["8/1", "2027-01-08"],
    ["Fri 8 Jan", "2027-01-08"],
    ["ven. 8 janv.", "2027-01-08"],
    ["mar. 22 déc.", "2026-12-22"],
    ["Mar 22", "2027-03-22"],
    ["tomorrow", "2026-12-16"],
    ["demain", "2026-12-16"],
    ["hier", "2026-12-14"],
    ["today", "2026-12-15"],
    ["friday", "2026-12-18"],
    ["vendredi", "2026-12-18"],
    ["in 3 days", "2026-12-18"],
    ["29 Feb 2028", "2028-02-29"],
    // Not a date.
    ["29 Feb 2027", null],
    ["29 Feb", null],
    ["31/2/2026", null],
    ["22/13", null],
    ["2026-13-01", null],
    ["3 jui", null],
    ["8", null],
    ["2025", null],
    ["1 2", null],
    ["every monday", null],
    ["tomorrow 3pm", null],
    ["30 min", null],
    ["last friday", null],
    ["call Ana tomorrow", null],
    ["soon", null],
  ])("typed %j", (typed, want) => {
    for (const l of ["en", "fr"] as const) {
      say(l);
      expect(readDate(typed, NOW), l).toBe(want);
    }
  });

  it("every date shown, and every one a field opens on, can be typed back", () => {
    for (const l of ["en", "fr"] as const) {
      say(l);
      for (let i = -420; i <= 420; i++) {
        const d = new Date(2026, 11, 15 + i, 12);
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        expect(readDate(typedDate(date), NOW), `${l} ${typedDate(date)}`).toBe(date);
        // (Without its year, the nearest: last January's "6 Jan", this year's, is typed with it.)
        const shown = showDate(date, { now: NOW });
        if (/\d{4}/.test(shown) || Math.abs(i) <= 182) expect(readDate(shown, NOW), `${l} ${shown}`).toBe(date);
      }
    }
  });
});

describe("web addresses", () => {
  it("only http and https open", () => {
    expect(webHref("https://example.com/a?b=c")).toBe("https://example.com/a?b=c");
    expect(webHref(" HTTP://example.com ")).toBe("http://example.com");
    expect(webHref("example.com/prices")).toBe("https://example.com/prices");
    expect(webHref("www.été.fr")).toBe("https://www.été.fr");
    for (const s of ["javascript:alert(1)", "file:///c:/x", "data:text/html,x", "https://a b", 'https://a.com/"x', "http://", "hello", "a.b", "12.50", "", "mailto:ana@example.com", "//example.com"]) expect(webHref(s), s).toBeNull();
  });
  it("shown short", () => {
    expect(showWeb("https://www.example.com/")).toBe("example.com");
    expect(showWeb("https://example.com/prices/")).toBe("example.com/prices/");
  });
});

const STATUS = f("choice", {
  choices: [
    { id: "aaaaaaaa", name: "To read" },
    { id: "bbbbbbbb", name: "Reading", colour: "yellow" },
    { id: "cccccccc", name: "Lu" },
  ],
});
const LOOK = (a: string): ThingLook | null => (a === "gone" ? null : { name: a, sign: a === "Website" ? "board" : "book", colour: "#c84" });

describe("a cell shown", () => {
  it("each type", () => {
    expect(showCell(f("text"), "Frank Herbert")).toEqual({ as: "words", text: "Frank Herbert" });
    expect(showCell(f("number", { unit: " h" }), 32)).toEqual({ as: "number", text: "32\u00a0h" });
    expect(showCell(f("tick"), 1)).toEqual({ as: "tick", on: true });
    expect(showCell(STATUS, "bbbbbbbb")).toEqual({ as: "choices", choices: [STATUS.options.choices![1]] });
    expect(showCell(f("web"), "example.com")).toEqual({ as: "web", text: "example.com", href: "https://example.com" });
    expect(showCell(f("link"), ["Website", "gone", "Dune"], LOOK)).toMatchObject({ as: "things", things: [{ address: "Website" }, { address: "Dune" }] });
    expect(showCell(f("date"), "2026-11-22", undefined, { now: NOW })).toEqual({ as: "date", text: "22 Nov" });
  });
  it("nothing there is nothing, but an unticked tick, never kept, is still a box", () => {
    for (const t of ["text", "number", "date", "choice", "web", "link", "back", "calc"] as const) expect(showCell(f(t, t === "calc" ? { gives: "number" } : {}), undefined), t).toEqual({ as: "nothing" });
    expect(showCell(f("tick"), undefined)).toEqual({ as: "tick", on: false });
    expect(showCell(f("link"), ["gone"], LOOK)).toEqual({ as: "nothing" });
  });
  it("a calculation is shown as what it gives, a tick too", () => {
    const calc = (gives: "number" | "tick" | "date" | "text", o: FieldOptions = {}) => f("calc", { gives, ...o });
    expect(showCell(calc("tick"), 1)).toEqual({ as: "tick", on: true });
    expect(showCell(calc("tick"), null)).toEqual({ as: "tick", on: false });
    expect(showCell(calc("number", { unit: " €", decimals: 2 }), 2910)).toEqual({ as: "number", text: "2,910\u00a0€" });
    expect(showCell(calc("date"), "2027-01-08", undefined, { now: NOW })).toEqual({ as: "date", text: "Fri 8 Jan" });
    expect(showCell(calc("text"), "Late")).toEqual({ as: "words", text: "Late" });
    expect(showCell(calc("number"), { err: "zero" })).toEqual({ as: "why", why: "This would divide by zero." });
    say("fr");
    expect(showCell(calc("number"), { err: "round" })).toEqual({ as: "why", why: "Cela tourne en rond." });
  });
  it("what was typed under another type is empty, with its reason", () => {
    expect(showCell(f("number"), "about 300")).toEqual({ as: "why", why: "“about 300” isn’t a number." });
    expect(showCell(f("date"), "in spring")).toEqual({ as: "why", why: "“in spring” isn’t a date." });
    expect(showCell(f("tick"), "yes, twice")).toMatchObject({ as: "why" });
    expect(showCell(STATUS, "Half read")).toMatchObject({ as: "why" });
    // (A choice taken out since: its id says nothing to anyone.)
    expect(showCell(STATUS, "dddddddd")).toEqual({ as: "nothing" });
    expect(cellWords(f("number"), "about 300")).toBe("");
  });
  it("in words", () => {
    expect(cellWords(f("tick"), 1)).toBe("Yes");
    expect(cellWords(f("back"), ["Website", "Dune"], LOOK)).toBe("Website, Dune");
    expect(cellWords(STATUS, "cccccccc aaaaaaaa")).toBe("To read, Lu");
    say("fr");
    expect(cellWords(f("tick"), undefined)).toBe("Non");
  });
});

describe("a cell typed", () => {
  it("what a field opens on gives the same cell", () => {
    for (const l of ["en", "fr"] as const) {
      say(l);
      for (const [x, cell] of [
        [f("text"), "Frank Herbert"],
        [f("number", { unit: " €", decimals: 2 }), 1920.5],
        [f("number"), 1920],
        [f("date"), "2024-03-01"],
        [f("web"), "https://www.example.com/a"],
        [STATUS, "bbbbbbbb"],
      ] as const)
        expect(readCell(x, typedCell(x, cell), NOW), `${l} ${x.type}`).toEqual({ ok: true, cell });
    }
  });
  it("nothing typed empties it; what isn't of its type is refused in Dobo's words", () => {
    expect(readCell(f("number"), "  ")).toEqual({ ok: true, cell: null });
    const said = (x: ThingField, s: string) => {
      const r = readCell(x, s, NOW);
      return r.ok ? r.cell : vaultWords(r);
    };
    expect(said(f("number"), "about 300")).toBe("That isn’t a number.");
    expect(said(f("date"), "soon")).toBe("That isn’t a date.");
    expect(said(f("web"), "javascript:alert(1)")).toBe("That isn’t a web address.");
    expect(said(STATUS, "Lost")).toBe("That isn’t one of the choices.");
    expect(said(STATUS, "to READ")).toBe("aaaaaaaa");
    expect(said(f("calc"), "5")).toBe("That can’t go in this detail.");
    // (What was typed before it was a number is there to be put right.)
    expect(typedCell(f("number"), "about 300")).toBe("about 300");
  });
});

describe("in order", () => {
  it("choices by the detail's own order, words as the language has them, what is empty nowhere", () => {
    expect(choicesIn(STATUS, "cccccccc aaaaaaaa").map((c) => c.name)).toEqual(["To read", "Lu"]);
    expect(cellKey(STATUS, "cccccccc")).toBe(2);
    expect(cellKey(f("number"), "about 300")).toBeNull();
    expect(cellKey(f("calc", { gives: "number" }), { err: "zero" })).toBeNull();
    expect(cellKey(f("tick"), undefined)).toBe(0);
    expect(["Zoé", "écrin", "Ana", "Note 10", "Note 9"].sort(compareKeys)).toEqual(["Ana", "écrin", "Note 9", "Note 10", "Zoé"]);
    expect(compareKeys("2026-01-02", "2026-11-01")).toBeLessThan(0);
  });
});

describe("as HTML", () => {
  const BAD = `<img src=x onerror="alert(1)">'&`;
  it("nothing typed is ever a tag, nor gets out of an attribute", () => {
    const bad = (a: string): ThingLook => ({ name: a, sign: BAD, colour: BAD });
    for (const h of [
      cellHtml(f("text"), BAD, LOOK),
      cellHtml(f("number"), BAD, LOOK),
      cellHtml({ ...f("tick"), name: BAD }, 1, LOOK),
      cellHtml(f("choice", { choices: [{ id: "aaaaaaaa", name: BAD, colour: BAD }] }), "aaaaaaaa", LOOK),
      cellHtml(f("link"), [BAD], bad),
      cellHtml(f("web"), `https://a.com/'onclick=alert(1)`, LOOK),
    ]) {
      expect(h).not.toMatch(/<(?!\/?span\b)/);
      // (Outside its quotes, a tag holds only its own attributes' names.)
      for (const tag of h.match(/<span[^>]*>/g) ?? []) expect(tag.replace(/"[^"]*"/g, ""), h).toMatch(/^<span(?: (?:class|data-sign|style|aria-hidden|data-to|data-away|data-tip|aria-label|role|aria-checked|aria-readonly|data-tick|data-colour|data-href)=?)*>$/);
    }
    expect(esc(BAD)).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&#39;&amp;");
  });
  it("what can be pressed says so; a calculation's tick can't be", () => {
    expect(cellHtml(f("tick"), 1, LOOK)).toContain("data-tick");
    expect(cellHtml(f("calc", { gives: "tick" }), 1, LOOK)).not.toContain("data-tick");
    expect(cellHtml(f("link"), ["Dune"], LOOK)).toContain('data-to="Dune"');
    expect(cellHtml(f("web"), "example.com", LOOK)).toContain('data-href="https://example.com"');
  });
});
