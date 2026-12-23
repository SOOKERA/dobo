// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where a page is scrolled to, kept by the words at the window's top rather than in pixels (D1,
// audit F7): a page opened again is drawn fresh, each block out of sight skipped at a
// placeholder's height until it comes near, so the same pixels would land on other words (and be
// cut short to the shorter page). The block at the top and how far it is scrolled past do not move.
import type { PagePlace } from "../../lib/page.svelte";
import { PAGE_TOP } from "../../lib/page.svelte";

/** The writing's blocks, in order (the still page's and the editor's alike: the same elements). */
const blocksOf = (writing: Element | null): HTMLCollection | null => writing?.children ?? null;

/** Where `scroller` is now: the first of the writing's blocks still in sight at its top (found by
 * halves: a long page has hundreds), and how far above that top it starts. Above the writing (its
 * name, its lines) or a page with no blocks: only the pixels, which nothing skipped can change. */
export function placeOf(scroller: HTMLElement, writing: Element | null): PagePlace {
  const top = scroller.scrollTop;
  if (top <= 0) return PAGE_TOP;
  const blocks = blocksOf(writing);
  const n = blocks?.length ?? 0;
  if (!blocks || !n) return { top, id: null, at: -1, dy: 0 };
  const edge = scroller.getBoundingClientRect().top;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid].getBoundingClientRect().bottom > edge) hi = mid;
    else lo = mid + 1;
  }
  // (Past the last block, the page's foot: the last one, scrolled past further.)
  const i = Math.min(lo, n - 1);
  const b = blocks[i] as HTMLElement;
  const r = b.getBoundingClientRect();
  // (The first block still below the top: above the writing, the pixels hold.)
  if (i === 0 && r.top > edge) return { top, id: null, at: -1, dy: 0 };
  return { top, id: b.dataset?.id || null, at: i, dy: edge - r.top };
}

/** The block a place was kept by (by its id, else by its place among the blocks). */
export function blockOf(writing: Element | null, at: PagePlace): HTMLElement | null {
  const blocks = blocksOf(writing);
  if (!blocks || at.at < 0) return null;
  if (at.id) for (const b of blocks) if ((b as HTMLElement).dataset?.id === at.id) return b as HTMLElement;
  return (blocks[at.at] as HTMLElement | undefined) ?? null;
}

/** `scroller` put back at `at`: its block at the window's top, scrolled past by as much as it was.
 * Whether it was found (else the pixels are used). */
export function putPlace(scroller: HTMLElement, writing: Element | null, at: PagePlace): boolean {
  const b = blockOf(writing, at);
  if (!b) {
    scroller.scrollTop = at.top;
    return false;
  }
  const off = b.getBoundingClientRect().top - scroller.getBoundingClientRect().top + at.dy;
  if (Math.abs(off) >= 0.5) scroller.scrollTop += off;
  return true;
}
