// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The twelve symbols: one drawing each, the same as an icon and as a mask; and the one a new kind is given.
import { describe, expect, it } from "vitest";
import icon from "../components/Icon.svelte?raw";
import { SYMBOL_ART, SYMBOLS, symbolFor, symbolSvg } from "./symbols";

// (Read from the disk: vitest gives a stylesheet as nothing.)
const readCss = async (): Promise<string> => (await import(/* @vite-ignore */ "node:fs" as string)).readFileSync("src/components/kinds/symbols.css", "utf8");

describe("symbols", () => {
  it("every one has its mask, the very drawing Icon has", async () => {
    const css = await readCss();
    const masks = new Map([...css.matchAll(/\[data-sign="(\w+)"\] \{\s*--symbol: url\("data:image\/svg\+xml,([^"]+)"\)/g)].map((m) => [m[1], decodeURIComponent(m[2])]));
    expect([...masks.keys()]).toEqual([...SYMBOLS]);
    for (const s of SYMBOLS) expect(masks.get(s), s).toBe(symbolSvg(s));
    expect(Object.keys(SYMBOL_ART)).toEqual([...SYMBOLS]);
  });
  it("none is called as another icon is", () => {
    for (const s of SYMBOLS) expect(icon).not.toContain(`name === "${s}"`);
  });
  it("a new kind's, from its name in either language; else the star", () => {
    const of = (names: string) => names.split(", ").map(symbolFor);
    expect(of("Book, Livre, BD, Cookery book")).toEqual(["book", "book", "book", "book"]);
    expect(of("Client, Fournisseurs, Élève")).toEqual(["person", "person", "person"]);
    expect(of("Projet, Recette, Soup, Film, Série, Song, Voyage, Outil, Idée, Tâche, Lieu")).toEqual(["project", "recipe", "recipe", "film", "film", "music", "trip", "tool", "idea", "task", "place"]);
    expect(of("Horse, Boo, 馬, ")).toEqual(["star", "star", "star", "star"]);
  });
});
