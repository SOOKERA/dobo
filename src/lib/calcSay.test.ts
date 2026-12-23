// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The sentence of a calculation (calcSay.ts, calcWords.ts), on the small world the calculations share with
// Rust (calc.cases.json): what it says is the tree, what is picked is what would be typed, in both languages.
import { afterEach, describe, expect, it, vi } from "vitest";
import cases from "./calc.cases.json";
import { Fields, print, read } from "./backendMockCalc";
import { asksOf, crossed, firstSay, followNames, followSaid, renamedChoices, howsOf, linksOf, ownChain, sameCalc, sentenceOf, treeOf, whatsOf, writtenAs, writtenOf, type Details, type Say } from "./calcSay";
import { helped, meantIn, namesIn, offersAt, readAloud, remedy, signed, timesX, TYPED, typedName } from "./calcWords";
import { i18n } from "./i18n.svelte";
import type { Calc, FieldOptions, FieldType, ThingField, ThingKind } from "./types";

// (The store's notes, which nothing here reads, would be the preview's: it wants a window.)
vi.hoisted(() => vi.stubGlobal("location", { search: "" }));

const kinds: ThingKind[] = cases.kinds.map(([id, name], i) => ({ id, name, symbol: "", place_id: null, sort: i, made_at: 0, gone_at: null }));
const field = (id: string, kind: string, name: string, type: FieldType, options: FieldOptions = {}): ThingField => ({ id, kind, name, type, options, sort: 0, quiet: false, gone_at: null });
const base = (cases.fields as [string, string, string, FieldType, FieldOptions][]).map((f) => field(...f));
const details = (fields: ThingField[]): Details => ({ field: (id) => fields.find((f) => f.id === id), of: (kind) => fields.filter((f) => f.kind === kind) });
const d = details(base);
const works = cases.works as unknown as { name: string; kind: string; en: string; tree: Calc }[];
const typed = (text: string, kind: string) => sentenceOf(read(text, kind, new Fields(base, kinds), "en"), d, kind);
const aloud = (text: string, kind: string) => {
  const s = typed(text, kind);
  return s && readAloud(s, d);
};

afterEach(() => {
  i18n.choice = "en";
});

describe("a sentence and its tree", () => {
  it("says a tree only when it makes that very tree again, and the sample's common ones are all said", () => {
    const said = works.filter((c) => {
      const s = sentenceOf(c.tree, d, c.kind);
      if (s) expect(treeOf(s, d), c.en).toEqual(c.tree);
      return s;
    });
    expect(said.length).toBeGreaterThan(20);
  });
  it("what is picked is what would be typed, in both languages", () => {
    const fields = new Fields(base, kinds);
    for (const kind of ["project", "client"])
      for (const link of linksOf(d, kind))
        for (const how of howsOf(d, link))
          for (const what of [...whatsOf(d, link, how), null]) {
            const s = { ...crossed(d, link, how), what } as Say;
            const tree = treeOf(s, d);
            if (!tree) continue;
            expect(fields.check(tree, kind)).not.toBeNull();
            for (const lang of ["en", "fr"] as const) expect(read(print(tree, kind, fields, lang), kind, fields, lang)).toEqual(tree);
            expect(sameCalc(treeOf(sentenceOf(tree, d, kind)!, d), tree)).toBe(true);
          }
  });
  it("a row of details is read by the strength of its signs, as it is typed", () => {
    const fields = new Fields(base, kinds);
    for (const text of ["Hours × Rate + 10", "Hours × Rate × 1.2", "Hours ÷ 7 × 5", "Hours + Rate − 2 × 3", "Deadline − 7", "Deadline + Hours", "Name + Words", "10 − Hours − Rate", "0 − Hours"]) {
      const tree = read(text, "project", fields, "en");
      const s = sentenceOf(tree, d, "project");
      expect(s?.as, text).toBe("own");
      expect(treeOf(s!, d), text).toEqual(tree);
    }
    // (Brackets aren't said: typed only.)
    expect(typed("(Hours + 1) × Rate", "project")).toBeNull();
    expect(typed("round(Hours ÷ 7)", "project")).toBeNull();
    expect(typed("sum(Projects.(Hours × Rate))", "client")).toBeNull();
  });
});

describe("a choice renamed while it is made", () => {
  const stage = base.find((f) => f.type === "choice" && f.kind === "project")!;
  const [first] = stage.options.choices!;
  const renamed = renamedChoices(new Map([[stage.id, stage.options.choices]]), [{ ...stage, options: { choices: [{ ...first, name: "Priced" }, ...stage.options.choices!.slice(1)] } }]);
  it("is followed in its tree and in its sentence, only where it is compared with", () => {
    const text = `if(Stage = "${first.name.toLowerCase()}", "${first.name}", Words)`;
    const tree = read(text, "project", new Fields(base, kinds), "en");
    expect(followNames(tree, renamed)).toEqual({ do: "if", of: [{ do: "=", of: [{ own: stage.id }, { t: "Priced" }] }, { t: first.name }, { own: "words" }] });
    expect(followNames(read(`count(Projects where Stage = "${first.name}")`, "client", new Fields(base, kinds), "en"), renamed)).toMatchObject({ only: { of: [{ own: stage.id }, { t: "Priced" }] } });
    expect(followSaid({ as: "if", cond: { col: stage.id, is: "is", to: { t: first.name } }, yes: null, no: { t: first.name } }, renamed)).toEqual({ as: "if", cond: { col: stage.id, is: "is", to: { t: "Priced" } }, yes: null, no: { t: first.name } });
  });
});

describe("read aloud", () => {
  it("in English", () => {
    expect(aloud("sum(Projects.Price where Paid)", "client")).toBe("Add up Price of its Projects, only where Paid is ticked");
    expect(aloud("average(Projects.Hours)", "client")).toBe("Average Hours of its Projects");
    expect(aloud("count(Projects where not Paid)", "client")).toBe("Count its Projects, only where Paid isn’t ticked");
    expect(aloud("share(Projects.Paid)", "client")).toBe("Percentage of its Projects where Paid is ticked");
    expect(aloud("join(Projects.name)", "client")).toBe("List the names of its Projects");
    expect(aloud("latest(Projects.Deadline where Deadline < today)", "client")).toBe("Latest Deadline of its Projects, only where Deadline is before today");
    expect(aloud("Client.Discount", "project")).toBe("Take Discount from its Client");
    expect(aloud("Hours × Rate", "project")).toBe("Calculate Hours times Rate");
    expect(aloud("Deadline − today", "project")).toBe("Count the days from today to Deadline");
    expect(aloud('if(Deadline < today, "Late", "On time")', "project")).toBe("Show “Late” if Deadline is before today, otherwise “On time”");
    expect(aloud('if(Stage = "Quote", 1, 0)', "project")).toBe("Show 1 if Stage is Quote, otherwise 0");
    expect(aloud("sum(Projects.Price where Rate > 55)", "client")).toBe("Add up Price of its Projects, only where Rate is over 55\u00a0€");
  });
  it("in French", () => {
    i18n.choice = "fr";
    const n = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, " ");
    expect(n(aloud("sum(Projects.Price where Paid)", "client"))).toBe("Additionner Price de ses Projects, seulement si Paid est coché");
    expect(n(aloud("average(Projects.Hours)", "client"))).toBe("Moyenne de Hours dans ses Projects");
    expect(n(aloud("Client.Discount", "project"))).toBe("Reprendre Discount de Client");
    expect(n(aloud("Deadline − today", "project"))).toBe("Compter les jours entre aujourd’hui et Deadline");
    expect(n(aloud('if(Deadline < today, "Late", "On time")', "project"))).toBe("Afficher « Late » si Deadline est avant aujourd’hui, sinon « On time »");
  });
});

describe("how it starts", () => {
  it("is whole, with the unit of what it is made of", () => {
    const client = firstSay(d, "client", null);
    expect(readAloud(client, d)).toBe("Add up Price of its Projects");
    expect(writtenAs(client, d)).toEqual({ unit: " €" });
    const own = ownChain(d, "project", "price");
    expect(readAloud(own, d)).toBe("Calculate Hours times Rate");
    expect(writtenAs(own, d)).toEqual({ unit: " €", decimals: 2 });
    expect(writtenAs(crossed(d, "projects", "share"), d)).toEqual({ unit: "%", decimals: 0 });
    expect(writtenAs(crossed(d, "projects", "count"), d)).toEqual({});
  });
  it("one date is the days left; one number waits for the other; nothing says so", () => {
    const one = (...f: ThingField[]) => readAloud(firstSay(details(f), "k", null), details(f));
    expect(one(field("a", "k", "Due", "date"))).toBe("Count the days from today to Due");
    expect(one(field("a", "k", "Pages", "number"))).toBe("Calculate Pages times Choose…");
    expect(firstSay(details([]), "k", null)).toEqual({ as: "own", first: null, then: [{ sign: "*", part: null }] });
  });
  it("another way keeps what still makes sense", () => {
    const only = { col: "paid", is: "ticked" } as const;
    const s: Say = { as: "cross", how: "sum", through: "projects", what: "hours", only };
    expect(crossed(d, "projects", "average", s)).toEqual({ ...s, how: "average" });
    expect(crossed(d, "projects", "latest", s)).toEqual({ ...s, how: "latest", what: "deadline" });
    expect(asksOf(d, "project", null)).not.toContain("client_");
  });
});

describe("its unit, from what it is made of", () => {
  const more = [...base, field("fee", "project", "Fee", "number", { unit: " €", decimals: 2 }), field("weight", "project", "Weight", "number", { unit: " kg", decimals: 1 }), field("tare", "project", "Tare", "number", { unit: " kg", decimals: 1 })];
  const all = details(more);
  const as = (text: string, kind = "project") => writtenOf(read(text, kind, new Fields(more, kinds), "en"), all);
  it("typed by hand as chosen", () => {
    expect(as("(Hours + 2) × Rate")).toEqual({ unit: " €", decimals: 2 });
    expect(as("if(Paid, Fee, 0)")).toEqual({ unit: " €", decimals: 2 });
    expect(as("if(Paid, Fee, Hours)")).toEqual({});
    expect(as("round(Fee ÷ 7, 0)")).toEqual({ unit: " €", decimals: 0 });
    expect(as("sum(Projects.(Hours × Rate))", "client")).toEqual({ unit: " €", decimals: 2 });
    expect(as("Weight + Tare")).toEqual({ unit: " kg", decimals: 1 });
    expect(as("Weight")).toEqual({ unit: " kg", decimals: 1 });
  });
  it("only that of what isn't divided by", () => {
    expect(as("Hours ÷ Rate")?.unit).not.toBe(" €");
    expect(as("100 ÷ Rate")).toEqual({ decimals: 2 });
    expect(as("Fee ÷ Hours")).toEqual({ unit: " €", decimals: 2 });
    expect(as("Fee ÷ Rate")).toEqual({ decimals: 2 });
    expect(as("Hours × Rate ÷ 7 × 5")).toEqual({ unit: " €", decimals: 2 });
  });
  it("can't be told without what it reads", () => {
    const tree = read("Hours × Rate", "project", new Fields(more, kinds), "en");
    expect(writtenOf(tree, details(more.filter((f) => f.id !== "rate")))).toBeNull();
    expect(writtenOf(tree, details(more.map((f) => (f.id === "rate" ? { ...f, type: "text" as const } : f))))).toBeNull();
  });
});

describe("typed", () => {
  const at = (text: string, kind = "client") => offersAt(text, text.length, kind, d, null).offers.map((o) => o.put);
  it("offers the names that fit where the caret is", () => {
    expect(at("")).toEqual(["Projects.", "Discount", "Since"]);
    expect(at("Dis")).toEqual(["Discount"]);
    expect(at("su")).toEqual(["sum("]);
    expect(at("sum(Projects.Pr")).toEqual(["Price"]);
    expect(at("sum(Projects.Price where ")).toContain("Paid");
    expect(at("sum(Projects.Price where Pa")).toEqual(["Paid"]);
    expect(at("sum(Projects.Price where Paid) + ")).toContain("Discount");
    expect(at('if(Discount > 1, "Dis')).toEqual([]);
    expect(at("Discount")).toEqual([]);
    expect(at("2 × Was h", "project")).toEqual(["Was hours"]);
  });
  it("what it offers is what the calculator reads", () => {
    const odd = [...base, field("odd", "project", "Price (net)", "number"), field("or", "project", "Or", "number"), field("br", "project", "a ] b", "number")];
    for (const f of odd.filter((x) => x.kind === "project" && x.type === "number")) for (const lang of ["en", "fr"] as const) expect(read(typedName(f.name), "project", new Fields(odd, kinds), lang)).toEqual({ own: f.id });
    for (const lang of ["en", "fr"] as const) {
      const fields = new Fields(base, kinds);
      const [sum, average, smallest, largest, count, share, earliest, latest, round, yes, empty, week, month] = TYPED[lang].open;
      for (const f of [sum, average, smallest, largest, count]) read(`${f}(Projects.Hours)`, "client", fields, lang);
      read(`${share}(Projects.Paid)`, "client", fields, lang);
      for (const f of [earliest, latest]) read(`${f}(Projects.Deadline)`, "client", fields, lang);
      for (const f of [week, month, empty]) read(`${f}(Deadline)`, "project", fields, lang);
      read(`${round}(Hours)`, "project", fields, lang);
      const [today, open, done, next, where, and, or, not] = TYPED[lang].alone;
      read(`${yes}(Paid ${and} ${not} Paid ${or} Deadline < ${today} ; ${open} ; ${done})`, "project", fields, lang);
      read(`${latest}(Projects.${next} ${where} Paid)`, "client", fields, lang);
    }
  });
  /** What the correction makes of what was typed (null: none offered). */
  const meant = (text: string, wrong: string, kind = "client") => meantIn(text, wrong, kind, d, null);
  it("finds the name meant, and puts it where the wrong one stands whole", () => {
    expect(meant("sum(Projects.Prise)", "Prise")).toEqual({ name: "Price", text: "sum(Projects.Price)" });
    expect(meant("Discuont × 2", "Discuont")).toEqual({ name: "Discount", text: "Discount × 2" });
    expect(meant("Elephant", "Elephant")).toBeNull();
    expect(meant("Hours + Hour", "Hour", "project")).toEqual({ name: "Hours", text: "Hours + Hours" });
    expect(meant("[Prise] + 1", "Prise", "project")).toEqual({ name: "Price", text: "Price + 1" });
    expect(meant("[Hous] + 1", "Hous", "project")).toEqual({ name: "Hours", text: "Hours + 1" });
    // (Refused up to the next sign: the words before "where" are tried too.)
    expect(meant("sum(Projects.Prise where Paid)", "Prise where Paid")).toEqual({ name: "Price", text: "sum(Projects.Price where Paid)" });
    expect(meant("sum(Projects.Price where Payd)", "Payd")).toEqual({ name: "Paid", text: "sum(Projects.Price where Paid)" });
    expect(meant('if(Discount > 1, "Hour", Discont)', "Discont")).toEqual({ name: "Discount", text: 'if(Discount > 1, "Hour", Discount)' });
  });
  it("a linked thing's detail, by its bare name, is offered as it can be read; never the very word typed", () => {
    expect(meant("sum(Price)", "Price")).toEqual({ name: "Projects.Price", text: "sum(Projects.Price)" });
    expect(meant("sum(Project.Price)", "Project")).toEqual({ name: "Projects", text: "sum(Projects.Price)" });
    expect(meant("Discount Discount", "Discount")).toBeNull();
  });
  it("a × typed as a * or an x, never one in words or in a name", () => {
    expect(signed('if(Paid, "5*", “*”) * 2')).toBe('if(Paid, "5*", “*”) × 2');
    expect(signed("Hours * [Rate*] * «*»")).toBe("Hours × [Rate*] × «*»");
    expect(signed('"5*')).toBe('"5*');
    expect(timesX("Price x 2")).toBe("Price × 2");
    expect(timesX("Price x2")).toBe("Price ×2");
    expect(timesX("2x Price")).toBe("2× Price");
    expect(timesX("Hours X Rate")).toBe("Hours × Rate");
    for (const s of ["Box 2", 'if(Paid, "3 x 4", 1)', "[a x b] + 1", "Tax", "x + 1", "Max x"]) expect(timesX(s)).toBe(s);
  });
  it("never the name alone where a number is glued to it: the number would be lost", () => {
    for (const [text, wrong] of [["10Hours x Rate", "10Hours"], ["Rate × 2Hous", "2Hous"], ["1.5Hours", "1.5Hours"]]) expect(meant(text, wrong, "project"), text).toBeNull();
    // (A detail whose own name begins with it is still meant.)
    const with3 = details([...base, field("m3", "project", "3D model", "number")]);
    expect(meantIn("[3D modl] + 1", "3D modl", "project", with3, null)).toEqual({ name: "3D model", text: "[3D model] + 1" });
  });
  it("an x typed for ×, the x in a detail's own name left alone", () => {
    const names = ["Hours", "x", "A4", "A4 x 2", "Max x min", "Prix x 2"];
    expect(timesX("Hours x Rate x A4 x 2", names)).toBe("Hours × Rate × A4 x 2");
    expect(timesX("2x max  X Min x 3", names)).toBe("2× max  X Min × 3");
    expect(timesX("Hours x A4 x 20", names)).toBe("Hours × A4 × 20");
    expect(timesX("Prix x 2 x Hours", names)).toBe("Prix x 2 × Hours");
    expect(timesX("Hours x Rate", names)).toBe("Hours × Rate");
    const more = details([...base, field("a4", "project", "A4 x 2", "number")]);
    expect(namesIn("project", more)).toContain("A4 x 2");
    expect(namesIn("client", more)).toContain("A4 x 2");
  });
  it("says how to write a percentage, a unit, two values side by side", () => {
    const help = (text: string, wrong: string, kind = "project") => helped({ why: "unread", names: [wrong] }, text, kind, d)?.replace(/[\u00a0\u202f]/g, " ");
    expect(help("Hours × 20%", "%")).toBe("Write 0.2 for 20%.");
    expect(help("Hours × 12.5 %", "%")).toBe("Write 0.125 for 12.5%.");
    expect(help("Hours + 20%", "%")).toBe("To add 20%, write × 1.2.");
    expect(help("Hours − 20%", "%")).toBe("To take 20% off, write × 0.8.");
    expect(help("Hours − 10 €", "€")).toBe("Leave “€” out: a number is written alone.");
    expect(help("€ 10 + Hours", "€")).toBe("Leave “€” out: a number is written alone.");
    expect(help("Hours + 10 kg", "kg")).toBe("Leave “kg” out: a number is written alone.");
    expect(help("Hours + 10kg", "10kg")).toBe("Leave “kg” out: a number is written alone.");
    expect(help("Rate Hours", "Hours")).toBe("Put +, −, × or ÷ before “Hours”.");
    expect(help("2 Hours", "Hours")).toBe("Put +, −, × or ÷ before “Hours”.");
    expect(help("2Hours", "2Hours")).toBe("Put +, −, × or ÷ before “Hours”.");
    expect(help("sum(Price)", "Price", "client")).toBe("");
    i18n.choice = "fr";
    expect(help("Hours × 12,5 %", "%")).toBe("Écrivez 0,125 pour 12,5 %.");
  });
  it("says what to do", () => {
    expect(remedy({ why: "round", names: ["Client › Cost", "Client › Cost"] }, "Cost")).toBe("Choose something that doesn’t itself use “Cost”.");
    expect(remedy({ why: "unread", names: ["1,920"] }, "Cost")).toBe("Write it without commas: 1920.");
    expect(remedy({ why: "gone", names: ["Price"] }, "Cost")).toContain("“Price” was taken out");
  });
});
