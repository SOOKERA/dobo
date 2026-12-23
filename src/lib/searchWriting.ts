// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Search's part of writing on notes (Search.svelte, 12-search): the words found in a page
// ("In the writing": one row per note, its snippet with the words found marked), and what's put
// away (in the Archive or the Trash) folded into one line for names, lines and writing together:
// "2 in the Archive · 1 in the Trash". Nothing here asks the index: the store does
// (`store.searchWriting`, Rust's search.rs through the door's own folding, beginnings of words).
import { t } from "./i18n.svelte";
import type { WritingHit } from "./types";

/** Where a note is put away: not at all (""), in the Archive, or in the Trash. */
export type Away = "" | "archive" | "trash";

/** A snippet cut where the words found are (`marks`: ranges in characters, as Rust counts them,
 * so an emoji or an accent made of two code units counts one), each part said marked or not. */
export function snippetParts(snippet: string, marks: readonly (readonly [number, number])[]): { text: string; mark: boolean }[] {
  const chars = [...snippet];
  const on = new Array<boolean>(chars.length).fill(false);
  for (const [a, b] of marks) for (let i = Math.max(0, a); i < Math.min(chars.length, b); i++) on[i] = true;
  const out: { text: string; mark: boolean }[] = [];
  chars.forEach((c, i) => {
    const last = out[out.length - 1];
    if (last && last.mark === on[i]) last.text += c;
    else out.push({ text: c, mark: on[i] });
  });
  return out;
}

/** The same parts, starting a few words before the first one found (`before`: at most that many characters,
 * from the start of a word), "…" in front: in a narrow row the word found is in sight. */
export function nearFirst(parts: readonly { text: string; mark: boolean }[], before: number): { text: string; mark: boolean }[] {
  const i = parts.findIndex((p) => p.mark);
  if (i < 0) return [...parts];
  const lead = parts.slice(0, i).map((p) => p.text).join("");
  const chars = [...lead];
  if (chars.length <= before) return [...parts];
  let from = chars.length - before;
  while (from < chars.length && !/\s/.test(chars[from - 1])) from++;
  const kept = chars.slice(from).join("").trimStart();
  return [{ text: `…${kept ? ` ${kept}` : " "}`, mark: false }, ...parts.slice(i)];
}

/** One hit per note (its first, the index's best), in the index's order. */
export function oneEach(hits: readonly WritingHit[]): WritingHit[] {
  const seen = new Set<number>();
  return hits.filter((h) => !seen.has(h.note) && (seen.add(h.note), true));
}

/** The detail a hit was found in (search.rs: "detail:<its id>"), null: in the writing. */
export const detailOf = (block: string): string | null => (block.startsWith("detail:") ? block.slice(7) : null);

/** Results that would read the same once the folders above are folded (two notes "Launch", each on a
 * board "Photos") keep enough of their path to tell them apart: its last parts in one ("Studio ›
 * Photos"), which folds last. The others as they are. */
export function toldApart<H extends { text: string; path: string[]; where: string }>(hits: H[]): H[] {
  const same = new Map<string, H[]>();
  for (const h of hits) {
    const key = JSON.stringify([h.text.trim().toLowerCase(), h.path.at(-1), h.where]);
    same.set(key, [...(same.get(key) ?? []), h]);
  }
  return hits.map((h) => {
    const twins = [...same.values()].find((l) => l.length > 1 && l.includes(h));
    if (!twins) return h;
    const differ = (k: number) => new Set(twins.map((x) => JSON.stringify(x.path.slice(-k)))).size;
    const deepest = Math.max(...twins.map((x) => x.path.length));
    let k = 1;
    while (k < deepest && differ(k) < differ(deepest)) k++;
    return k > 1 && h.path.length > 1 ? { ...h, path: [...h.path.slice(0, -k), h.path.slice(-k).join(" › ")] } : h;
  });
}

/** Where Enter on a result goes: the folded line unfolds; words in a page's writing open that
 * page at their block, put away or not (an archived or trashed note's page opens to read, with
 * Restore or Put back on its bar, D10); a name or a line put away shows in the Archive or the
 * Trash; anything else is on the board (or a wall). */
export type EnterGoes = "fold" | "page" | "archive" | "trash" | "board";
export function enterGoes(h: { kind: string; away?: Away }): EnterGoes {
  if (h.kind === "away") return "fold";
  if (h.kind === "writing") return "page";
  return h.away || "board";
}

/** How many results are put away, by where. */
export function awayCounts(aways: Iterable<Away>): { archive: number; trash: number } {
  const c = { archive: 0, trash: 0 };
  for (const a of aways) if (a) c[a] += 1;
  return c;
}

/** The folded line's words: "2 in the Archive · 1 in the Trash" (only the parts that hold some). */
export function awayWords(c: { archive: number; trash: number }): string {
  return [c.archive ? t("{n} in the Archive", { n: c.archive }) : "", c.trash ? t("{n} in the Trash", { n: c.trash }) : ""].filter(Boolean).join(" · ");
}
