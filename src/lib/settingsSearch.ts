// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Searching Settings' pages, on the page itself: what doesn't match is set aside (`.gone`), what
// stays glides to its new place, the typed words are marked. Pages.svelte calls it over its
// root, every page made first. The pages are `[data-page]` (their name, as shown, in
// `data-name`), each holding its parts, `[data-part]` (its title an `h3`, its synonyms bucket in
// `data-key`); a group inside a part may name another bucket with `data-find` (a row moved from
// another old section keeps that section's other words). What matches: lib/settingsFind.ts.
import { groupsOf, highlight, matchSettings, type Group } from "./settingsFind";

export interface FindOpts {
  /** Glide and fade what moves (off with reduced motion). */
  animate?: boolean;
}
export interface FindResult {
  /** Anything matched (else "Nothing in Settings matches…"). */
  any: boolean;
}

/** One group on the page, as searched. */
export interface FoundGroup extends Group {
  page: HTMLElement;
  part: HTMLElement;
  els: HTMLElement[];
}

/** The synonyms bucket of a group: the nearest `data-find` inside its part, else the part's. */
function bucketOf(first: HTMLElement, part: HTMLElement): string | undefined {
  const own = first.closest<HTMLElement>("[data-find]");
  if (own && part.contains(own)) return own.dataset.find;
  return part.dataset.key;
}

/** What an element shows as text, each piece apart: a row of choices is "Ask Automatic Off", never
 * one word ("AskAutomaticOff"). */
const textOf = (n: Node): string => (n.nodeType === 3 ? (n as Text).data : Array.from(n.childNodes, textOf).join(" "));

/** What `root` holds, page by page and part by part (empty ones too), and every group in it with
 * what it shows as text. Reads no layout. */
export function groupsUnder(root: HTMLElement) {
  const flat: FoundGroup[] = [];
  const partsOf = new Map<HTMLElement, HTMLElement[]>();
  const groupsIn = new Map<HTMLElement, HTMLElement[][]>();
  for (const page of Array.from(root.querySelectorAll<HTMLElement>("[data-page]"))) {
    const parts = Array.from(page.querySelectorAll<HTMLElement>("[data-part]"));
    partsOf.set(page, parts);
    for (const part of parts) {
      const title = part.querySelector(":scope > h3")?.textContent ?? "";
      const section = `${page.dataset.name ?? ""} ${title}`.trim();
      const groups = groupsOf(part);
      groupsIn.set(part, groups);
      for (const els of groups) flat.push({ page, part, els, section, key: bucketOf(els[0], part), text: els.map(textOf).join(" ") });
    }
  }
  return { flat, partsOf, groupsIn };
}

// ---- Motion ----
// Only while the words change (a search narrowed or widened): going into the results or out of
// them is the shell's move, so nothing here is read or played then. What was on screen glides to
// its new place (pages, then their parts within them); what comes back fades in where it lands.
// Nothing far off screen is measured: reading where it sits would lay it out.

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const APPEAR: Keyframe[] = [
  { opacity: 0, transform: "translateY(6px)" },
  { opacity: 1, transform: "none" },
];
/** The search's text last time, per root (going in, narrowing, or leaving). */
const lastText = new WeakMap<HTMLElement, string>();
/** Glides still playing (a quick typist turns them back from where they are). */
const playing = new WeakMap<Element, Animation>();

/** Where the visible part of the scroller is, with some room around it. */
function near(root: HTMLElement) {
  const r = root.getBoundingClientRect();
  const room = Math.max(200, r.height / 2);
  return (b: DOMRect) => b.bottom > r.top - room && b.top < r.bottom + room;
}
const glide = (el: HTMLElement, dy: number) => {
  if (Math.abs(dy) < 1) return;
  playing.set(el, el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 260, easing: EASE }));
};
const appear = (el: HTMLElement) => void el.animate(APPEAR, { duration: 240, easing: EASE });

// ---- Going in, a page a frame ----
// Laying out every page that matched, in one frame, is what makes the first keystroke heavy (a
// page laid out once costs little the next time). So going in, the first pages that matched show
// at once and the rest join below them, one a frame, out of sight under the first screen.

/** Pages shown at once going in: they fill the first screen. */
export const FIRST_PAGES = 2;
const staging = new WeakMap<HTMLElement, number>();
function stopStaging(root: HTMLElement) {
  const raf = staging.get(root);
  if (raf) cancelAnimationFrame(raf);
  staging.delete(root);
}
function stage(root: HTMLElement, later: HTMLElement[]) {
  for (const page of later) page.classList.add("gone");
  const next = () => {
    later.shift()?.classList.remove("gone");
    if (later.length) staging.set(root, requestAnimationFrame(next));
    else staging.delete(root);
  };
  staging.set(root, requestAnimationFrame(next));
}

/** Shows only what matches `text` under `root` (every page, every part); empty text shows all
 * again. */
export function runFind(root: HTMLElement, text: string, opts: FindOpts = {}): FindResult {
  const was = lastText.get(root) ?? "";
  lastText.set(root, text);
  stopStaging(root);
  // (Nothing searched and nothing set aside, as Settings opens: nothing to read or move.)
  if (!text.trim() && !root.querySelector(".gone")) {
    highlight(root, []);
    return { any: true };
  }
  const { flat, partsOf, groupsIn } = groupsUnder(root);
  const found = matchSettings(text, flat);
  // (Going in or out: the results come or go as a whole, the shell's move.)
  const moving = !!opts.animate && !!was.trim() && !!text.trim();

  // Before: what shows now, and where (only near the screen).
  const shown = (el: Element) => !el.classList.contains("gone");
  const before = new Set<Element>();
  const at = new Map<Element, DOMRect>();
  if (moving) {
    const inView = near(root);
    for (const [page, parts] of partsOf) {
      if (!shown(page)) continue;
      before.add(page);
      const b = page.getBoundingClientRect();
      if (inView(b)) at.set(page, b);
      for (const part of parts) {
        if (!shown(part)) continue;
        before.add(part);
        if (inView(b)) at.set(part, part.getBoundingClientRect());
        for (const els of groupsIn.get(part)!) for (const el of els) if (shown(el)) before.add(el);
      }
    }
    // (A glide still playing is where it shows now, then let go: the new one starts from there.)
    for (const el of at.keys()) playing.get(el)?.cancel();
  }

  flat.forEach((f, i) => f.els.forEach((el) => el.classList.toggle("gone", !found.show[i])));
  // (A part with nothing in it shows only while nothing is searched.)
  const searching = !!text.trim();
  for (const [part, groups] of groupsIn) part.classList.toggle("gone", searching && !groups.some((els) => shown(els[0])));
  for (const [page, parts] of partsOf) page.classList.toggle("gone", searching && !parts.some(shown));
  highlight(root, found.marks);
  if (searching && !was.trim()) {
    const later = [...partsOf.keys()].filter(shown).slice(FIRST_PAGES);
    if (later.length) stage(root, later);
  }

  if (moving) {
    // (Where everything lands is read first, all of it: a glide started would move what is read.)
    const inView = near(root);
    const plays: (() => void)[] = [];
    for (const [page, parts] of partsOf) {
      if (!shown(page)) continue;
      const b = page.getBoundingClientRect();
      const a = at.get(page);
      if (!a && !inView(b)) continue;
      // A page back in the results, or coming up from far below, fades in whole.
      if (!before.has(page) || !a) {
        plays.push(() => appear(page));
        continue;
      }
      if (a) plays.push(() => glide(page, a.top - b.top));
      for (const part of parts) {
        if (!shown(part)) continue;
        if (!before.has(part)) {
          plays.push(() => appear(part));
          continue;
        }
        // (Within its page: the page's own glide carries the rest.)
        const pa = at.get(part);
        if (a && pa) {
          const pb = part.getBoundingClientRect();
          plays.push(() => glide(part, pa.top - a.top - (pb.top - b.top)));
        }
        for (const els of groupsIn.get(part)!) if (shown(els[0]) && !before.has(els[0])) plays.push(() => els.forEach(appear));
      }
    }
    for (const play of plays) play();
  }
  return { any: found.any };
}

/** The first part still showing on a page (a found label opens the page there). */
export function firstFound(page: HTMLElement): string | undefined {
  return page.querySelector<HTMLElement>("[data-part]:not(.gone)")?.dataset.part;
}

/** Everything shown again and nothing marked (leaving the search, or Settings closing). */
export function clearFind(root: HTMLElement) {
  stopStaging(root);
  for (const el of root.querySelectorAll(".gone")) el.classList.remove("gone");
  lastText.delete(root);
  highlight(root, []);
}
