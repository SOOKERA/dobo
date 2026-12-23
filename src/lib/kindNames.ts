// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The name of a kind's board, from the kind's: "Book" gives "Books", « Cheval » « Chevaux ». A name that is
// several already stays as it is ("Books", « Livres »). Only a first name, put right by renaming the board;
// so the plain rules of each language, and the few words people really keep lists of that go their own way.

const EN_OWN: Record<string, string> = { person: "people", man: "men", woman: "women", child: "children", life: "lives", shelf: "shelves", knife: "knives", leaf: "leaves", series: "series", species: "species", news: "news", potato: "potatoes", tomato: "tomatoes", hero: "heroes", quiz: "quizzes", gas: "gases", lens: "lenses", atlas: "atlases", canvas: "canvases", alias: "aliases", menus: "menus", gurus: "gurus" };
const EN_MANY = new Set(Object.values(EN_OWN));
const FR_AL = /(?:^|\s)(?:bal|carnaval|chacal|festival|récital|régal)$/i;
const FR_OWN: Record<string, string> = { travail: "travaux", bijou: "bijoux", caillou: "cailloux", genou: "genoux", jeu: "jeux", pneu: "pneus", bleu: "bleus", œil: "yeux", bail: "baux", vitrail: "vitraux", corail: "coraux", émail: "émaux" };

/** As the word was written: all in capitals, or with a capital first. */
function likewise(word: string, many: string): string {
  if (word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase()) return many.toUpperCase();
  return word[0] === word[0].toUpperCase() ? many[0].toUpperCase() + many.slice(1) : many;
}
/** `word` with its ending changed: its last `cut` letters off, `end` on. (Capitals go on in a word
 * written so, not in initials: "BOOKS", "TVs".) */
const ended = (word: string, cut: number, end: string) => word.slice(0, word.length - cut) + (word.length > 3 && word === word.toUpperCase() && word !== word.toLowerCase() ? end.toUpperCase() : end);

function oneEn(word: string): string {
  const w = word.toLowerCase();
  if (Object.hasOwn(EN_OWN, w)) return likewise(word, EN_OWN[w]);
  if (!/[a-z]$/.test(w) || EN_MANY.has(w)) return word;
  // ("Analysis" is one, "Address" and "Bus" too; any other word in -s is several.)
  if (/sis$/.test(w)) return ended(word, 2, "es");
  if (/s$/.test(w) && !/(?:ss|us)$/.test(w)) return word;
  if (/[^aeiou]y$/.test(w)) return ended(word, 1, "ies");
  return ended(word, 0, /(?:s|x|z|ch|sh)$/.test(w) ? "es" : "s");
}
function oneFr(word: string): string {
  const w = word.toLowerCase();
  if (Object.hasOwn(FR_OWN, w)) return likewise(word, FR_OWN[w]);
  if (!/\p{L}$/u.test(w) || /[sxz]$/.test(w)) return word;
  if (/al$/.test(w) && !FR_AL.test(w)) return ended(word, 1, "ux");
  return ended(word, 0, /(?:eau|au|eu)$/.test(w) ? "x" : "s");
}

/** Several of them, in that language ("Books", "Fiches de lecture"). */
export function several(name: string, lang: "en" | "fr"): string {
  const n = name.trim();
  if (!n) return n;
  if (lang === "en") {
    // ("Point of sale", "Books to read": what comes after stays as it is. "Follow up": one name, whole.)
    const at = n.search(/\s(?:of|to|for|from|with|in|on)\s\S/i);
    const head = at < 0 ? n : n.slice(0, at);
    return head.replace(/\S+$/, oneEn) + (at < 0 ? "" : n.slice(at));
  }
  // (« Fiche de lecture »: what it is a sheet of stays as it is. « Compte rendu »: both words.)
  const at = n.search(/\s(?:de|du|des|d['’]|à|au|aux|en|pour|sur|sans)(?=\s|\S*$)/i);
  const head = at < 0 ? n : n.slice(0, at);
  return head.replace(/[^\s]+/g, oneFr) + (at < 0 ? "" : n.slice(at));
}
