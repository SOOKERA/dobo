// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's calculations (backendMockCalc.ts) against the cases they share with Rust
// (calc.cases.json): typed in both languages, printed back, worked out, refused, going round.
import { describe, expect, it } from "vitest";
import cases from "./calc.cases.json";
import { CalcNo, Fields, Work, checked, dayOf, dayText, held, print, read, type CalcRow, type CalcWorld } from "./backendMockCalc";
import type { Calc, Cell, FieldOptions, FieldType, ThingField, ThingKind } from "./types";

const kinds: ThingKind[] = cases.kinds.map(([id, name], i) => ({ id, name, symbol: "", place_id: null, sort: i, made_at: 0, gone_at: null }));
const field = (id: string, kind: string, name: string, type: FieldType, options: FieldOptions): ThingField => ({ id, kind, name, type, options, sort: 0, quiet: false, gone_at: null });
const base = (cases.fields as [string, string, string, FieldType, FieldOptions][]).map((f) => field(...f));
type Task = [boolean, string | null, boolean?];
const rows = new Map<string, CalcRow>(
  (cases.things as unknown as [string, string, string | null, CalcRow["away"], Task[]][]).map(([a, name, kind, away, tasks], note) => {
    const own = tasks.filter((t) => !t[2]);
    const open = own.filter((t) => !t[0]);
    return [a, { name, kind, away, open: open.length, done: own.length - open.length, next: open.map((t) => t[1]).filter((d) => d !== null).sort()[0] ?? null, note }];
  }),
);
const world = (fields: ThingField[]): CalcWorld => ({ kinds, fields, rows, details: cases.details as unknown as CalcWorld["details"], links: cases.links as unknown as CalcWorld["links"], today: cases.today });
const calc = (id: string, kind: string, name: string, tree: Calc, options: FieldOptions = {}) => field(id, kind, name, "calc", { ...options, calc: tree });
const refusal = (f: () => unknown): { why: string; names: string[] } | null => {
  try {
    f();
    return null;
  } catch (e) {
    if (e instanceof CalcNo) return { why: e.why, names: e.names };
    throw e;
  }
};

interface Works {
  name: string;
  kind: string;
  en: string;
  fr: string;
  typed?: string[];
  options?: FieldOptions;
  tree: Calc;
  gives: "number" | "tick" | "date" | "text";
  cells: Record<string, Cell>;
}

describe("the cases shared with Rust", () => {
  const fields = new Fields(base, kinds);
  for (const c of cases.works as unknown as Works[])
    it(c.name, () => {
      expect(read(c.en, c.kind, fields, "en")).toEqual(c.tree);
      expect(read(c.fr, c.kind, fields, "fr")).toEqual(c.tree);
      for (const t of c.typed ?? []) expect(read(t.replace(/^fr:/, ""), c.kind, fields, t.startsWith("fr:") ? "fr" : "en"), t).toEqual(c.tree);
      for (const lang of ["en", "fr"] as const) {
        expect(print(c.tree, c.kind, fields, lang)).toBe(c[lang]);
        expect(read(c[lang], c.kind, fields, lang)).toEqual(c.tree);
      }
      const f = calc("it", c.kind, "It", c.tree, c.options);
      const all = [...base, f];
      f.options.gives = checked(new Fields(all, kinds), f);
      expect(f.options.gives).toBe(c.gives);
      const results = new Work(world(all)).everything();
      const cells = Object.fromEntries([...results].flatMap(([a, r]) => ("it" in r ? [[a, r.it]] : [])));
      expect(cells).toEqual(c.cells);
    });

  for (const c of cases.refused)
    it(`refused: ${c.en || "nothing"}`, () => {
      expect(refusal(() => checked(new Fields([...base, calc("it", c.kind, "It", read(c.en, c.kind, fields, "en"))], kinds), calc("it", c.kind, "It", read(c.en, c.kind, fields, "en"))))).toEqual({ why: c.why, names: c.names });
    });

  for (const [type, options, was, cell, words] of cases.held as unknown as [FieldType, FieldOptions, string | number, Cell | null, string][])
    it(`kept from before its type changed: ${JSON.stringify(was)} under a ${type}`, () => {
      const f = field("now", "project", "Now", type, options);
      expect(held(f, was, "en")).toEqual(cell);
      const it = calc("it", "project", "It", { do: "words", of: [{ own: "now" }] });
      const all = [...base, f, it];
      it.options.gives = checked(new Fields(all, kinds), it);
      const w = { ...world(all), details: { website: { now: was } }, lang: "en" as const };
      expect(new Work(w).everything().get("website")?.it ?? "").toBe(words);
    });

  for (const c of cases.loops as unknown as { name: string; set: [string, string, string, Calc][]; names: string[] }[])
    it(`goes round: ${c.name}`, () => {
      let all = base;
      c.set.forEach(([id, kind, name, tree], i) => {
        const f = calc(id, kind, name, tree);
        all = [...all.filter((x) => x.id !== id), f];
        const no = refusal(() => checked(new Fields(all, kinds), f));
        if (i < c.set.length - 1) expect(no?.why).not.toBe("round");
        else expect(no).toEqual({ why: "round", names: c.names });
      });
      // (In a file all the same: each says it goes round, and nothing hangs.)
      const cells = [...new Work(world(all)).everything().values()].flatMap((r) => c.set.map(([id]) => r[id]).filter((x) => x !== undefined));
      expect(cells.length).toBeGreaterThan(0);
      expect(cells.every((x) => JSON.stringify(x) === '{"err":"round"}')).toBe(true);
    });
});

describe("beyond the cases", () => {
  it("a loop through a removed detail is refused: it may be put back", () => {
    const cost = { ...calc("cost", "project", "Cost", { own: "margin" }), gone_at: 1 };
    const margin = calc("margin", "project", "Margin", { do: "+", of: [{ own: "hours" }, { n: 1 }] });
    const share = calc("share", "project", "Share", { do: "*", of: [{ own: "margin" }, { n: 2 }] });
    expect(new Fields([...base, cost, margin, share], kinds).wayRound("margin")).toBeNull();
    const round = calc("margin", "project", "Margin", { do: "+", of: [{ own: "cost" }, { n: 1 }] });
    expect(new Fields([...base, cost, round, share], kinds).wayRound("margin")).toEqual(["margin", "cost", "margin"]);
  });
  it("what reads a removed detail, or one of a removed kind, says it is gone", () => {
    const f = calc("it", "client", "It", { how: "sum", link: "client_", side: "to", what: { own: "hours" } }, { gives: "number" });
    const at = (fields: ThingField[], ks = kinds) => new Work({ ...world(fields), kinds: ks }).everything().get("bois")?.it;
    expect(at([...base.map((x) => (x.id === "hours" ? { ...x, gone_at: 1 } : x)), f])).toEqual({ err: "gone" });
    expect(at([...base, f], kinds.map((k) => (k.id === "project" ? { ...k, gone_at: 1 } : k)))).toEqual({ err: "gone" });
  });
  it("a name that could be taken for one of ours, or for signs, is typed in brackets", () => {
    const odd = [field("a", "project", "Today", "date", {}), field("b", "project", "Hours − Rate", "number", {}), field("c", "project", "Sales and costs", "number", {}), field("d", "project", "Sales", "tick", {})];
    const fields = new Fields([...base, ...odd], kinds);
    for (const [tree, text] of [
      [{ do: "days", of: [{ today: true }, { own: "a" }] }, "[Today] − today"],
      [{ do: "+", of: [{ own: "b" }, { own: "c" }] }, "[Hours − Rate] + Sales and costs"],
    ] as [Calc, string][]) {
      expect(print(tree, "project", fields, "en")).toBe(text);
      expect(read(text, "project", fields, "en")).toEqual(tree);
    }
  });
  it("a link sent to another kind: what read it from the first says it is gone", () => {
    const f = calc("it", "client", "It", { how: "sum", link: "client_", side: "to", what: { own: "hours" } }, { gives: "number" });
    const sent = base.map((x) => (x.id === "client_" ? { ...x, options: { ...x.options, to: "project" } } : x));
    expect(new Work(world([...sent, f])).everything().get("bois")?.it).toEqual({ err: "gone" });
  });
  it("too long, too deep or misshapen is refused", () => {
    const fields = new Fields(base, kinds);
    const deep = (n: number): Calc => (n ? { do: "not", of: [deep(n - 1)] } : { n: 1 });
    expect(refusal(() => checked(fields, calc("it", "project", "It", deep(40))))?.why).toBe("limit");
    expect(refusal(() => read("(".repeat(5000), "project", fields, "en"))?.why).toBeTruthy();
    expect(refusal(() => read(Array(300).fill("1").join("+"), "project", fields, "en"))?.why).toBe("limit");
    expect(refusal(() => checked(fields, calc("it", "project", "It", { do: "median", of: [] } as unknown as Calc)))?.why).toBe("unread");
  });
  it("words that double each other are cut, never filling the memory", () => {
    const all = [calc("w0", "client", "W0", { do: "words", of: [{ own: "name" }, { own: "name" }] }, { gives: "text" })];
    for (let i = 1; i < 30; i++) all.push(calc(`w${i}`, "client", `W${i}`, { do: "words", of: [{ own: `w${i - 1}` }, { own: `w${i - 1}` }] }, { gives: "text" }));
    const last = new Work(world([...base, ...all])).everything().get("bois")!.w29 as string;
    expect([...last].length).toBe(1001);
  });
  it("every tree made at random prints as words that read back the same, in both languages", () => {
    const fields = new Fields(base, kinds);
    let seed = 7;
    const r = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const num = (d: number, at: string): Calc => {
      const own = at === "project" ? ["hours", "rate", "paid", "price", "open", "done"] : ["discount", "open"];
      if (d <= 0 || r(4) === 0) return r(3) ? { own: own[r(own.length)] } : { n: [0, 2, 1.5, -3][r(4)] };
      const [a, b] = [num(d - 1, at), num(d - 1, at)];
      const made: Calc[] = [
        { do: "+", of: r(2) ? [a, b] : [a, b, num(d - 1, at)] }, { do: "-", of: [a, b] }, { do: "*", of: [a, b] }, { do: "/", of: [a, b] }, { do: "round", of: [a, b] },
        { do: "not", of: [a] }, { do: "and", of: [a, b] }, { do: "or", of: [a, b] }, { do: "=", of: [a, b] }, { do: "<", of: [a, b] }, { do: "<=", of: [a, b] }, { do: "empty", of: [a] },
        { do: "days", of: [day(d - 1, at), day(d - 1, at)] }, { do: "week", of: [day(d - 1, at)] }, { do: "if", of: [a, b, num(d - 1, at)] },
      ];
      return made[r(made.length)];
    };
    const day = (d: number, at: string): Calc => (d <= 0 || r(2) ? (r(2) ? { today: true } : { own: at === "project" ? "deadline" : "since" }) : { do: "plus", of: [day(d - 1, at), num(d - 1, at)] });
    for (let i = 0; i < 4000; i++) {
      const at = r(2) ? "project" : "client";
      const tree: Calc = r(3) ? num(3, at) : at === "client" ? { how: "sum", link: "client_", side: "to", what: num(2, "project"), only: num(2, "project") } : { how: "average", link: "client_", side: "from", what: num(2, "client") };
      for (const lang of ["en", "fr"] as const) {
        const text = print(tree, at, fields, lang);
        expect(read(text, at, fields, lang), text).toEqual(tree);
      }
    }
  });
  it("days and dates agree, from the year 1 to 9999", () => {
    for (const d of ["0001-01-01", "1969-12-31", "1970-01-01", "2000-02-29", "2026-12-15", "9999-12-31"]) expect(dayText(dayOf(d)!)).toBe(d);
    for (const d of ["2026-02-30", "2026-13-01", "26-1-1", "0000-01-01", "soon"]) expect(dayOf(d)).toBeNull();
    expect([dayOf("0001-01-01"), dayOf("9999-12-31")]).toEqual([-719162, 2932896]);
  });
});
