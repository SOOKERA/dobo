// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A line's words where it shows alone (the Calendar, Next, the Now card, Search, the look back, the
// Archive, "Copy text"): those with a link end with the name of what it links to, as they read on
// their note ("Check every picture in Photos"). Rust's notifications say the same (links.rs
// `with_link`), held to the same cases: lineWords.cases.json.
import { thingLook } from "./links.svelte";
import { store } from "./store.svelte";
import type { Item } from "./types";

const WORDY = /[\p{Alphabetic}\p{N}]/u;
/** Whether the words hold the name already, whole ("Ana" isn't in "banana"), whatever the case. */
function holds(words: string, name: string): boolean {
  const [w, n] = [words.toLowerCase(), name.toLowerCase()];
  const first = WORDY.test([...n][0]);
  const last = WORDY.test([...n].at(-1)!);
  for (let i = w.indexOf(n); i >= 0; i = w.indexOf(n, i + 1)) {
    const before = [...w.slice(Math.max(0, i - 2), i)].at(-1) ?? "";
    const after = [...w.slice(i + n.length, i + n.length + 2)][0] ?? "";
    if (!(first && WORDY.test(before)) && !(last && WORDY.test(after))) return true;
  }
  return false;
}

/** Words, then the name of what they link to, unless they say it already. */
export function withLink(words: string, name: string): string {
  const n = name.trim();
  if (!n || holds(words, n)) return words;
  return `${words.trim()} ${n}`.trim();
}

/** What a line says where it shows alone. (Edited, it is its own words: `it.text`.) */
export function lineWords(it: Pick<Item, "id" | "text">): string {
  const link = store.linkOfLine(it.id);
  return link ? withLink(it.text, thingLook(link.dst)?.name || link.name) : it.text;
}
