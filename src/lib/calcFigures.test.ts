// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A number typed with more figures than can be kept says so wherever a number is typed: in a
// calculation's parts (CalcMaker.svelte) and in its "where" (CalcWhere.svelte), as in a cell and a filter,
// never "That isn't a number.".
import { describe, expect, it } from "vitest";
import { notNumber } from "./cells";
import { vaultWords } from "./vaultWords";

const files = import.meta.glob<string>(["/src/components/lists/CalcMaker.svelte", "/src/components/lists/CalcWhere.svelte"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const src = (name: string) => files[`/src/components/lists/${name}`];

describe("too many figures, in a calculation", () => {
  it("is said as too many figures, with the column's unit taken off", () => {
    expect(vaultWords(notNumber("12345678901234567"))).toBe("Too many figures: keep it as text.");
    expect(vaultWords(notNumber("12345678901234567 €", " €"))).toBe("Too many figures: keep it as text.");
    expect(vaultWords(notNumber("twelve"))).toBe("That isn’t a number.");
  });

  it("CalcMaker's parts and CalcWhere's answer refuse a number through notNumber", () => {
    const maker = src("CalcMaker.svelte");
    const number = maker.slice(maker.indexOf("const number = (w: string)"), maker.indexOf("const day = (w: string)"));
    expect(number).toMatch(/vaultWords\(notNumber\(w\)\)/);
    expect(maker).not.toMatch(/why: "type", names: \["number"\]/);
    const where = src("CalcWhere.svelte");
    const enter = where.slice(where.indexOf("function enter()"), where.indexOf("// (One Esc asked"));
    expect(enter).toMatch(/vaultWords\(notNumber\(s, unit\)\)/);
    // (A day not read keeps its own words.)
    expect(enter).toMatch(/names: \["date"\]/);
  });
});
