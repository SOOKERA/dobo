// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Every "Settings › …" a person can read (the app's words, the help, the README, the terms, the
// notifications, Setup), in English and in French, leads to a page Settings has; in the help's bold
// paths, each step after it is a word Dobo shows too. (What's new keeps the paths of its day.)
import { describe, expect, it } from "vitest";
import { nameOf, PAGE_KEYS } from "./settingsNav";
import { tIn, type Key, type Lang } from "./i18n.svelte";
import { fr } from "./i18n/fr";

const raw = import.meta.glob<string>(["/docs/help/**/*.md", "!/docs/help/**/whats-new.md", "/README.md", "/TERMS*.md", "/src-tauri/src/*.rs", "/src-tauri/installer/*.nsh"], { query: "?raw", import: "default", eager: true });
/** (Spaces, hyphens and apostrophes as one kind: the help types them otherwise than t() does.) */
const plain = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, " ").replace(/\u2011/g, "-").replace(/’/g, "'").trim();
const PARAMS = { app: "Dobo", os: "Windows" };
const keys = Object.keys(fr) as Key[];
const known: Record<Lang, Set<string>> = { en: new Set(keys.map((k) => plain(tIn("en", k, PARAMS)))), fr: new Set(keys.map((k) => plain(tIn("fr", k, PARAMS)))) };
const pages = (l: Lang) => PAGE_KEYS.map((k) => plain(tIn(l, nameOf(k))));
/** Windows' own Settings, named in the help on uninstalling. */
const WINDOWS = ["Apps", "Applications"];

/** Comments aside (their paths are nobody's way), each text with where it is. */
const texts: [string, string][] = [
  ...keys.flatMap((k): [string, string][] => [[`en: ${k}`, tIn("en", k, PARAMS)], [`fr: ${k}`, tIn("fr", k, PARAMS)]]),
  ...Object.entries(raw).map(([f, s]): [string, string] => [f, /\.(rs|nsh)$/.test(f) ? s.replace(/^\s*(\/\/|;).*$/gm, "").replace(/\s\/\/ .*$/gm, "") : s]),
];
/** Each path: the language, what follows "Settings › ", and whether it is a whole bold one. */
function pathsIn(s: string): { lang: Lang; rest: string; bold: boolean }[] {
  const one = plain(s);
  return [...one.matchAll(/(\*\*)?(Settings|Paramètres) › /g)].map((m) => {
    const after = one.slice(m.index + m[0].length);
    return { lang: m[2] === "Settings" ? "en" : "fr", rest: m[1] ? after.slice(0, after.indexOf("**")) : after.slice(0, 80), bold: !!m[1] };
  });
}

describe("every “Settings › …” names a real place", () => {
  it("a page of Settings, then words Dobo shows", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const [where, s] of texts)
      for (const { lang, rest, bold } of pathsIn(s)) {
        n++;
        const [first, ...more] = rest.split(" › ");
        if (WINDOWS.includes(first)) continue;
        // (Bold, the page is the whole first step; in a sentence, its words go on after it.)
        const ok = bold || more.length ? pages(lang).includes(first) : pages(lang).some((p) => rest.startsWith(p));
        if (!ok || (bold && !more.every((x) => known[lang].has(x)))) wrong.push(`${where}: ${rest}`);
      }
    expect(wrong).toEqual([]);
    // (It does find them: over a hundred in the help alone.)
    expect(n).toBeGreaterThan(100);
  });
});
