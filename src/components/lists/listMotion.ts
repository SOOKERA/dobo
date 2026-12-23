// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A list changes what it shows: one calm move, the same both ways.
//
// From its table to its cards and back (`in:bodyIn|global out:bodyOut|global` on the root of each): the one that goes
// fades where it is, out of the flow, the other comes up in its place, and the words under the list glide
// to where they are now, opening the room as it fills. The line on top and the one the keyboard is on are the
// same in both (`placeOf`).
//
// A filter, a sort, "Show all" (`moved`): the cards still there glide to their new places, those that come
// fade in, those that go fade out, and what is under the list glides too.
import { scrollerOf } from "../../lib/inView.svelte";
import { GLIDE, glide, reduced } from "../../lib/motion";

/** Where one was in a list, kept from its table to its cards: for what is the same list (its `ListData`). */
export interface ListPlace {
  /** The line at the top of the view while the list's own head was out of it (its note's id; null: the
   * head is in sight, nothing to find again). */
  top: number | null;
  /** The line the keyboard is, or was last, on. */
  line: number | null;
  /** The keyboard was in it as it went: the next one takes it. */
  keys: boolean;
}
const places = new WeakMap<object, ListPlace>();
export function placeOf(data: object): ListPlace {
  let p = places.get(data);
  if (!p) places.set(data, (p = { top: null, line: null, keys: false }));
  return p;
}

export const MOVE = 280;

/** What stands under an element on its page, the nearest first, as far as a screen: the blocks after it, and
 * after what holds it, up to the page's sheet. */
function under(el: Element): HTMLElement[] {
  const s = scrollerOf(el);
  const foot = (s?.getBoundingClientRect().bottom ?? innerHeight) + innerHeight;
  const out: HTMLElement[] = [];
  for (let at: Element | null = el; at && at !== s && !at.matches(".sheet"); at = at.parentElement)
    for (let n = at.nextElementSibling; n; n = n.nextElementSibling) {
      const st = getComputedStyle(n);
      if (!(n instanceof HTMLElement) || st.position === "absolute" || st.position === "fixed") continue;
      if (n.getBoundingClientRect().top > foot) break;
      out.push(n);
    }
  return out;
}
/** What is under `el` glides from `dy` px off to where it is now. Further than a screen, it is just there:
 * a thousand rows going by is no move. */
export function glideUnder(el: Element, dy: number): void {
  if (reduced() || Math.abs(dy) < 1 || Math.abs(dy) > innerHeight * 1.2) return;
  for (const n of under(el)) n.animate([{ transform: `translateY(${dy.toFixed(1)}px)` }, { transform: "none" }], { duration: MOVE, easing: GLIDE });
}

type Dir = { direction?: "in" | "out" | "both" };
/** The two of one switch, by the box they share. */
const pairs = new WeakMap<Element, { out?: number }>();

/** A body of the list on its way out: out of the flow at once, so the other has its place. */
export function bodyOut(node: HTMLElement) {
  const box = node.parentElement!;
  const at = { top: node.offsetTop, left: node.offsetLeft, w: node.offsetWidth, h: node.offsetHeight };
  const pair = { out: at.h };
  pairs.set(box, pair);
  requestAnimationFrame(() => pairs.get(box) === pair && pairs.delete(box));
  // (Only what can be seen of it: a thousand rows don't make the page longer for a moment.)
  const room = Math.min(at.h, innerHeight * 2);
  const place = `position:absolute;top:${at.top}px;left:${at.left}px;width:${at.w}px;height:${room}px;overflow:clip;`;
  // (Out of reach without a restyle of all it holds: `use:quietOut` on both. `pointer-events`, inherited, was one too.)
  node.inert = true;
  return { duration: reduced() ? 90 : 130, css: (t: number) => `${place}opacity:${t.toFixed(3)}` };
}
/** The one that takes its place. The first one of a list, or one after another that had no such move,
 * is simply there. */
export function bodyIn(node: HTMLElement, _p?: unknown, _o?: Dir) {
  return () => {
    const was = pairs.get(node.parentElement!)?.out;
    if (was == null) return { duration: 0 };
    if (reduced()) return { delay: 60, duration: 120, css: (t: number) => `opacity:${t.toFixed(3)}` };
    const dy = was - node.offsetHeight;
    glideUnder(node.closest(".list-block") ?? node, dy);
    // (Taller than the one before: uncovered as the words under it go down, never drawn over them.)
    const hide = dy < 0 && -dy < innerHeight * 1.2 ? -dy : 0;
    const gone = 70 / (MOVE + 40);
    return {
      duration: MOVE + 40,
      css: (t: number) => {
        const show = glide(Math.max(0, (t - gone) / (1 - gone)));
        const open = hide * (1 - glide(Math.min(1, (t * (MOVE + 40)) / MOVE)));
        return `opacity:${show.toFixed(3)};transform:translateY(${((1 - show) * 6).toFixed(2)}px);${hide ? `clip-path:inset(-12px -24px ${open.toFixed(1)}px -24px);` : ""}`;
      },
    };
  };
}

/** Where each item in view is, by its `data-id`, before a change. */
export interface Were {
  at: Map<string, { box: DOMRect; el: HTMLElement }>;
  bottom: number;
  scroll: number;
}
const inSight = (b: DOMRect, v: { top: number; bottom: number }) => b.bottom > v.top && b.top < v.bottom;
const viewOf = (el: Element) => scrollerOf(el)?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
export function were(body: HTMLElement, items: string): Were {
  const v = viewOf(body);
  const at = new Map<string, { box: DOMRect; el: HTMLElement }>();
  for (const el of body.querySelectorAll<HTMLElement>(items)) {
    const box = el.getBoundingClientRect();
    if (inSight(box, v)) at.set(el.dataset.id!, { box, el });
  }
  return { at, bottom: body.getBoundingClientRect().bottom, scroll: scrollerOf(body)?.scrollTop ?? 0 };
}
/** The change made, each glides from where it was. `ghosts`: a box over the list where those that went fade. */
export function moved(body: HTMLElement, items: string, was: Were, ghosts: HTMLElement | undefined): void {
  const v = viewOf(body);
  /** Those in sight now: the others of before fade where they were. */
  const seen = new Set<string>();
  const still = reduced();
  const plays: (() => void)[] = [];
  for (const el of body.querySelectorAll<HTMLElement>(items)) {
    const id = el.dataset.id!;
    const box = el.getBoundingClientRect();
    if (!inSight(box, v)) continue;
    seen.add(id);
    const old = was.at.get(id)?.box;
    const [dx, dy] = old ? [old.left - box.left, old.top - box.top] : [0, 0];
    if (!old) plays.push(() => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still ? 120 : 220, delay: still ? 0 : 50, easing: "ease-out", fill: "backwards" }));
    else if (!still && (Math.abs(dx) >= 1 || Math.abs(dy) >= 1)) plays.push(() => el.animate([{ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` }, { transform: "none" }], { duration: MOVE, easing: GLIDE }));
  }
  const g = ghosts?.getBoundingClientRect();
  if (g && !still)
    for (const [id, { box, el }] of was.at) {
      if (seen.has(id)) continue;
      const copy = el.cloneNode(true) as HTMLElement;
      copy.removeAttribute("tabindex");
      copy.setAttribute("aria-hidden", "true");
      Object.assign(copy.style, { position: "absolute", left: `${box.left - g.left}px`, top: `${box.top - g.top}px`, width: `${box.width}px`, height: `${box.height}px`, margin: "0" });
      plays.push(() => {
        ghosts!.append(copy);
        const a = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-out", fill: "forwards" });
        a.onfinish = a.oncancel = () => copy.remove();
      });
    }
  const dy = was.bottom - body.getBoundingClientRect().bottom;
  for (const p of plays) p();
  glideUnder(body.closest(".list-block") ?? body, dy);
}
