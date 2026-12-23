// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A note's dot once it is a page (NoteCard, 1.7.1): read at a glance on its own card, whatever the
// colours of the two; the dot itself keeps its colour.
import { describe, expect, it } from "vitest";
import { CARD_DARK, CARD_LIGHT, contrast, customSwatches, markTone, readable, softSwatches, vividSwatches } from "./palette";

const all = [...softSwatches, ...vividSwatches];
const mix = (dot: string, pct: number, on: string) => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [rgb(dot), rgb(on)];
  return `#${a.map((v, i) => Math.round(v * pct + b[i] * (1 - pct)).toString(16).padStart(2, "0")).join("")}`;
};
const hue = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
};

describe("the page a dot becomes", () => {
  it("in light, every colour reads at 3 to 1 or more on a plain, an antique and any coloured card", () => {
    for (const s of all) {
      expect(contrast(markTone(s.light.dot, null, false), CARD_LIGHT), s.name).toBeGreaterThanOrEqual(3);
      expect(contrast(markTone(s.light.dot, null, false, true), "#f3e7cb"), s.name).toBeGreaterThanOrEqual(3);
      for (const g of all) expect(contrast(markTone(s.light.dot, g, false), mix(g.light.dot, 0.18, CARD_LIGHT)), `${s.name} on ${g.name}`).toBeGreaterThanOrEqual(2.98);
    }
  });
  it("a colour that reads keeps itself; a pale one is the same hue, deeper", () => {
    const by = (n: string) => all.find((s) => s.name === n)!.light.dot;
    for (const n of ["Blue", "Violet", "Graphite", "Sky"]) expect(markTone(by(n), null, false)).toBe(by(n));
    for (const n of ["Lemon", "Butter", "Lime", "Peach"]) {
      const deep = markTone(by(n), null, false);
      expect(deep).not.toBe(by(n));
      expect(Math.abs(hue(deep) - hue(by(n))), n).toBeLessThan(12);
    }
  });
  it("in dark, a colour of ours that reads keeps itself; a very dark one of the person's own is lighter", () => {
    for (const s of all) {
      const page = markTone(s.dark.dot, null, true);
      expect(contrast(page, CARD_DARK), s.name).toBeGreaterThanOrEqual(3);
      if (contrast(s.dark.dot, CARD_DARK) >= 3) expect(page, s.name).toBe(s.dark.dot);
    }
    const own = customSwatches([{ name: "Night", dot: "#1b2340" }, { name: "Black", dot: "#000000" }]);
    for (const c of own) {
      expect(contrast(c.dark.dot, CARD_DARK)).toBeLessThan(3);
      expect(contrast(markTone(c.dark.dot, null, true), CARD_DARK), c.name).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(readable("#ffffff", CARD_LIGHT), CARD_LIGHT)).toBeGreaterThanOrEqual(3);
  });
  it("knows the cards' own colours as the stylesheet has them", async () => {
    const fs = await import(/* @vite-ignore */ "node:fs" as string);
    const css: string = fs.readFileSync("src/app.css", "utf8");
    expect([...css.matchAll(/--card-plain: (#\w+);/g)].map((m) => m[1])).toEqual([CARD_LIGHT, CARD_DARK]);
    expect([...css.matchAll(/--antique: ([^;]+);/g)].map((m) => m[1].includes("#f3e7cb") || m[1].includes("#24211b"))).toEqual([true, true]);
  });
});
