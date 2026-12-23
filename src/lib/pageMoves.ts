// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How a page comes and goes over the board's column (App.svelte), both ways:
// - its card in sight on a board in columns: the card grows into its page, and shrinks back into it
//   (12-build: 320 ms): the sheet opens from the card's box, its name, its colour and its lines glide
//   from the card's places to theirs, the writing fades in, the board only fades;
// - from anywhere else it slides in from the right as the board slides away, and out the same way;
//   going back, from the left;
// - a page out beside the board, given the whole place (its arrows; the board's own: "Page"): the same paper
//   opens to its place, its name, lines and words gliding from where they were beside, and goes back beside;
// - a board turned to its page: the page comes from the left under the bar, which stays still, and
//   goes back to it (300 ms);
// - another board opened on its page: it slides as boards do.
// Reduced motion: a short fade, always.
import { GLIDE } from "./motion";

export type PageMove =
  | { kind: "grow"; note: number }
  /** `dir`: 1 in from the right (out to the left), -1 the other way. */
  | { kind: "slide"; dir: 1 | -1 }
  | { kind: "side" }
  /** A short fade: the window's edge is in the hand. */
  | { kind: "fade" }
  /** `card`: a card's page, whose bar comes with it (a board's own keeps the board's). */
  | { kind: "beside"; card?: boolean };

const OUT_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const GROW_MS = 320;
const SIDE_MS = 300;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
const boxOf = (e: Element | null | undefined): Box | null => {
  const r = e?.getBoundingClientRect();
  return r && r.width && r.height ? r : null;
};

/** A note's card in sight on the board's columns (null: scrolled away, folded into the top, none). */
export function cardInSight(note: number): HTMLElement | null {
  const card = document.querySelector<HTMLElement>(`.board-place:not([data-away]) .place:not([data-leaving]) [data-drop-note="${note}"]`);
  const r = boxOf(card);
  const s = card?.closest(".scroll")?.getBoundingClientRect();
  return card && r && s && r.top + 40 < s.bottom && r.top + 20 > s.top ? card : null;
}

/** What plays on a page now (turned back halfway: the next move goes on from where it is). */
const playing = new WeakMap<Element, { anims: Animation[]; done: () => void }>();

function start(place: Element, anims: Animation[], after: () => void = () => {}) {
  let over = false;
  const done = () => {
    if (over) return;
    over = true;
    for (const a of anims) a.cancel();
    after();
  };
  playing.set(place, { anims, done });
}
/** Ends what plays on it; where an element was just then, for the next move to go on from. */
function stop(place: Element, el: Element): { opacity: number; transform: string } | null {
  const was = playing.get(place);
  if (!was) return null;
  const cs = getComputedStyle(el);
  const at = { opacity: +cs.opacity, transform: cs.transform };
  playing.delete(place);
  was.done();
  return at;
}

/** Plays a page's way in (`on`) or out on `place` (its box), and how long it takes (ms). */
export function playPage(place: HTMLElement, move: PageMove, on: boolean, quick: boolean): number {
  const body = place.querySelector<HTMLElement>(".paper") ?? place;
  if (quick || move.kind === "fade") {
    stop(place, place);
    const ms = on ? 140 : 100;
    start(place, [place.animate(on ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: "linear", fill: "both" })]);
    return ms;
  }
  if (move.kind === "beside") {
    stop(place, place);
    const ms = grow(place, document.querySelector<HTMLElement>("[data-beside]"), !on, true, !!move.card);
    return ms || (move.card ? playPage(place, { kind: "slide", dir: on ? 1 : -1 }, on, quick) : playPage(place, { kind: "side" }, on, quick));
  }
  if (move.kind === "grow") {
    stop(place, place);
    const ms = grow(place, cardInSight(move.note), !on);
    if (ms) return ms;
    // (Its card gone from sight since: out to the right, as a page that slid in.)
    return playPage(place, { kind: "slide", dir: on ? 1 : -1 }, on, quick);
  }
  if (move.kind === "side") {
    const at = stop(place, body);
    const far = { opacity: 0, transform: "translateX(-32px)" };
    const here = { opacity: 1, transform: "none" };
    const anims = [body.animate(on ? [at ?? far, here] : [at ?? here, { ...far, transform: "translateX(-26px)" }], { duration: on ? SIDE_MS : 200, easing: on ? GLIDE : OUT_EASE, fill: "both" })];
    // (The bar stays still: the board's own, under it, is the same at the same place, and takes over as
    // the page goes: App.svelte `boardFromPage`.)
    const tools = place.querySelector(".page-top .tools");
    if (tools) anims.push(tools.animate(on ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: on ? 200 : 120, delay: on ? 100 : 0, easing: "ease-out", fill: "both" }));
    start(place, anims);
    return on ? SIDE_MS : 200;
  }
  const at = stop(place, place);
  const a = on
    ? place.animate([at ?? { opacity: 0, transform: `translateX(${32 * move.dir}px)` }, { opacity: 1, transform: "none" }], { duration: 320, delay: at ? 0 : 110, easing: GLIDE, fill: "both" })
    : place.animate([at ?? { opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-26 * move.dir}px)` }], { duration: 170, easing: OUT_EASE, fill: "both" });
  start(place, [a]);
  return on ? (at ? 320 : 430) : 170;
}
/** The page is in: what brought it there lets go. */
export function pageIn(place: Element) {
  playing.get(place)?.done();
  playing.delete(place);
}

/** What the sheet beside and the page both have, besides their name, their lines and their writing. */
const BOTH = [".head .dot", ".head .is", ".head .meta", ".head .task", ".details .row", ".add-task", ".ideas > .add-idea", ".sheet > .rule", ".sheet > .page-writing ~ *"];

/** Its words take more lines, or fewer, in one than in the other. */
export const rewrapped = (a: { offsetHeight: number }, b: { offsetHeight: number }): boolean => Math.abs(a.offsetHeight - b.offsetHeight) > 9;

/** The card growing into its page, or (`back`) the page shrinking into it. 0: no card in sight. `beside`:
 * the card is the sheet beside the board, its writing there too; `bars`: its bar isn't the board's. */
function grow(place: HTMLElement, card: HTMLElement | null, back: boolean, beside = false, bars = false): number {
  const sheet = place.querySelector<HTMLElement>(".sheet");
  const scroll = place.querySelector<HTMLElement>(".page-scroll");
  if (!card || !sheet || !scroll) return 0;
  /** Scrolled down: its top isn't there to glide, it only fades over the card. */
  const deep = !beside && scroll.scrollTop > 40;

  // (Its first blocks drawn at once, not as tall as they are guessed: they are measured. PagePaper.)
  if (beside) sheet.dataset.moving = "";
  // (Every place read first, then everything written.)
  const c = boxOf(card)!;
  const s = boxOf(sheet)!;
  const p = boxOf(place)!;
  const view = boxOf(scroll)!;
  const top = Math.max(s.top, view.top);
  const foot = Math.min(s.top + s.height, view.top + view.height);
  /** How much smaller its words are on the card (the notes' size). */
  const size = (el: Element | null) => (el ? parseFloat(getComputedStyle(el).fontSize) : 0);
  const z = +(getComputedStyle(card).zoom || 1) || 1;
  const cardZoom = c.width / (card.offsetWidth || c.width) || z;
  const pairs: { el: HTMLElement; from: Box; to: Box; k: number }[] = [];
  const pair = (el: HTMLElement | null, from: Element | null, k = cardZoom) => {
    const a = boxOf(from);
    const b = boxOf(el);
    if (el && a && b) pairs.push({ el, from: a, to: b, k });
  };
  const pills: { el: HTMLElement; dx: number; dy: number }[] = [];
  /** Shown on the card in another place altogether: in and out with what it doesn't have. */
  const apart: HTMLElement[] = [];
  /** On the card as here: they glide, never fade. */
  const both = new Set<Element>();
  /** In only once what glides has gone by. */
  const late: HTMLElement[] = [];
  let ideas: { el: HTMLElement; from: Box; to: Box } | null = null;
  if (!deep) {
    const name = sheet.querySelector<HTMLElement>(".head .title");
    const cardName = card.querySelector(".head .title");
    pair(name, cardName, (size(cardName) * cardZoom) / (size(name) || 1) || 1);
    const dot = sheet.querySelector<HTMLElement>(".head .dot");
    const swatch = card.querySelector(".head .swatch");
    pair(dot, swatch, (boxOf(swatch)?.width ?? 0) / (boxOf(dot)?.width || 1) || 1);
    // (Under the name on the card as on the page; beside it on a wider card, it only fades, never
    // across the name.)
    const meta = sheet.querySelector<HTMLElement>(".head .meta");
    const cardMeta = card.querySelector(".head .meta");
    const nameAt = boxOf(cardName);
    const metaAt = boxOf(cardMeta);
    const is = sheet.querySelector<HTMLElement>(".head .is");
    if (beside) {
      // (The sheet has the very same: each goes from its place there to its own here.)
      for (const q of BOTH) {
        const there = card.querySelectorAll(q);
        sheet.querySelectorAll<HTMLElement>(q).forEach((el, i) => (there[i] ? (pair(el, there[i]), both.add(el.closest(".details") ?? el)) : undefined));
      }
    } else if (nameAt && metaAt && metaAt.top >= nameAt.top + nameAt.height - 6) {
      // (What it is, word on word, then what it holds: "Client · 2 to do" on the card, the word's chip and
      // "2 to do" here.)
      const word = cardMeta!.querySelector(".word");
      const says = is?.querySelector<HTMLElement>(".chip > span");
      const [w, c, chip] = [boxOf(word), boxOf(says), boxOf(is)];
      const k = (size(word) * cardZoom) / (size(says ?? null) || 1) || 1;
      if (is && w && c && chip) {
        pairs.push({ el: is, from: { left: w.left - (c.left - chip.left) * k, top: w.top + w.height / 2 - (c.top + c.height / 2 - chip.top) * k, width: 0, height: 0 }, to: chip, k });
        both.add(is);
      }
      const after = boxOf(cardMeta!.querySelector(".apart"));
      const m = boxOf(meta);
      if (meta && m) pairs.push({ el: meta, from: after ? { left: after.left + after.width, top: metaAt.top, width: 0, height: 0 } : metaAt, to: m, k: cardZoom });
      // (Nothing said of it yet: "This is a…" comes before the count, which goes by first.)
      if (meta && is && !word) late.push(is);
    } else if (meta) apart.push(meta);
    for (const row of sheet.querySelectorAll<HTMLElement>(".lines-room [data-drop-item]")) {
      const on = card.querySelector<HTMLElement>(`[data-drop-item="${row.dataset.dropItem}"]`);
      // (On more lines beside than here, or fewer: gone while it glides, or it was drawn over the next one all the way.)
      if (beside && on && rewrapped(on, row)) apart.push(row);
      pair(row, on);
      // (Its time, at the right of both: it keeps to the edge as the line widens.)
      const pill = row.querySelector<HTMLElement>(".pill");
      const [a, b, ra, rb] = [boxOf(on?.querySelector(".pill")), boxOf(pill), boxOf(on), boxOf(row)];
      if (pill && a && b && ra && rb) pills.push({ el: pill, dx: (a.left - ra.left) / cardZoom - (b.left - rb.left), dy: (a.top - ra.top) / cardZoom - (b.top - rb.top) });
    }
    const pics = sheet.querySelector<HTMLElement>(".lines-room .pics");
    const cardPics = card.querySelector(".pics");
    pair(pics, cardPics, (boxOf(cardPics)?.width ?? 0) / (boxOf(pics)?.width || 1) || 1);
    // (The ideas' own paper: from edge to edge of the card to its corner of the page.)
    const el = sheet.querySelector<HTMLElement>(".lines-room .ideas");
    const a = boxOf(card.querySelector(".ideas"));
    const b = boxOf(el);
    if (el && a && b) {
      // (Down to the card's foot: its "+ Add" under the ideas is of their colour too.)
      ideas = { el, from: beside ? a : { left: a.left, top: a.top, width: a.width, height: c.top + c.height - a.top }, to: b };
      const fold = el.querySelector<HTMLElement>(":scope > .fold");
      pair(fold, card.querySelector(".ideas > .fold"), cardZoom);
    }
  }
  /** Its writing from where it is beside, block by block: the sheet wraps its lines sooner, so each of them
   * has its own way to go, and a heading or a short line stays the very same all along. */
  const wordsFrom = (): { el: HTMLElement; blocks: { el: HTMLElement; mate: HTMLElement; dx: number; dy: number }[] } | null => {
    const el = sheet.querySelector<HTMLElement>(".page-writing");
    const here = el?.querySelector(".writing")?.children;
    const there = card.querySelector(".page-writing .writing")?.children;
    if (!beside || !el || !here || !there) return null;
    const blocks = [];
    const last = view.top + view.height;
    for (let i = 0; i < Math.min(here.length, there.length); i++) {
      const [a, b] = [there[i].getBoundingClientRect(), here[i].getBoundingClientRect()];
      if (a.top > last && b.top > last) break;
      if (a.height && b.height && (a.bottom > c.top || b.bottom > view.top)) blocks.push({ el: here[i] as HTMLElement, mate: there[i] as HTMLElement, dx: a.left - b.left, dy: a.top - b.top });
    }
    return blocks.length ? { el, blocks } : null;
  };
  const words = wordsFrom();
  const ghost = beside ? ridingWords(card, c) : null;

  const anims: Animation[] = [];
  const opts: KeyframeAnimationOptions = { duration: GROW_MS, easing: GLIDE, fill: "both" };
  // (Every part with the paper, which the page's own thread moves: a glide of the compositor's would run
  // ahead of its edge, its name cut there for a few frames, its ideas off their colour. An outline that
  // isn't there keeps it on that thread.)
  const along = (k: Keyframe, n: number): Keyframe => ("transform" in k ? { ...k, outlineOffset: `${n}px` } : k);
  const play = (el: Element, from: Keyframe, to: Keyframe, o: KeyframeAnimationOptions = opts) => anims.push(el.animate(back ? [along(to, 1), along(from, 0)] : [along(from, 0), along(to, 1)], o));
  const cut = (t: number, r: number, b: string, l: number, round: number) => `inset(${t}px ${r}px ${b} ${l}px round ${round}px)`;
  const left = (x: Box) => x.left - s.left;
  const right = (x: Box) => s.left + s.width - x.left - x.width;
  // (From its top: it grows as its writing comes, and its words never show under the paper's edge.)
  const under = (y: number) => `calc(100% - ${y - s.top}px)`;

  // (The shadow is cut with the sheet: an empty paper under it carries its own.)
  const paper = document.createElement("div");
  Object.assign(paper.style, { position: "absolute", borderRadius: "14px", background: "var(--card)", boxShadow: "var(--card-shadow)", boxSizing: "border-box", border: "1px solid color-mix(in srgb, var(--line) 70%, transparent)", borderBottom: "0", pointerEvents: "none", contain: "strict" });
  // (A card in a card colour turns into the page's own paper on the way, never at once; its ideas too.)
  const tint = beside || !card.classList.contains("tinted") ? null : getComputedStyle(card).getPropertyValue("--tint-ground").trim();
  const wash = (on: HTMLElement, colour: string) => {
    const el = document.createElement("div");
    Object.assign(el.style, { position: "absolute", inset: "0", borderRadius: "inherit", background: colour });
    on.append(el);
    play(el, { opacity: 1 }, { opacity: 0 });
  };
  if (tint) wash(paper, tint);
  place.prepend(paper);
  // (Its words as they are wrapped there ride on it, and give way to the page's, never to bare paper.)
  if (ghost) {
    paper.append(ghost.layer);
    play(ghost.layer, { opacity: 1 }, { opacity: 0 }, back ? { delay: 90, duration: 110, easing: "ease-out", fill: "both" } : { delay: 30, duration: 110, easing: "ease-in", fill: "both" });
  }
  // (Its own paper gives way to that one: where the card is wider than the sheet's place, its edge
  // would show as a line across.)
  Object.assign(sheet.style, { background: "transparent", boxShadow: "none", borderColor: "transparent" });
  const at = (b: Box): Keyframe => ({ left: `${b.left - p.left}px`, top: `${b.top - p.top}px`, width: `${b.width}px`, height: `${b.height}px` });
  play(paper, at(c), at({ left: s.left, top, width: s.width, height: foot - top }));
  play(sheet, { clipPath: cut(c.top - s.top, right(c), under(c.top + c.height), left(c), 12) }, { clipPath: cut(top - s.top, 0, under(foot), 0, 14) });
  for (const { el, from, to, k } of pairs) {
    el.style.transformOrigin = "0 0";
    // (A line across is as long as the paper lets it.)
    const [long, short] = el.matches(".rule") ? [{ width: `${to.width}px` }, { width: `${from.width}px` }] : [{}, {}];
    play(el, { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${k})`, ...short }, { transform: "none", ...long });
  }
  for (const { el, dx, dy } of pills) play(el, { transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" });
  let bed: HTMLElement | null = null;
  if (ideas) {
    const { el, from, to } = ideas;
    bed = document.createElement("div");
    Object.assign(bed.style, { position: "absolute", background: "linear-gradient(var(--tint), var(--tint)), var(--card)", pointerEvents: "none", contain: "strict", zIndex: "-1" });
    const slip = tint ? getComputedStyle(card.querySelector(".ideas")!).getPropertyValue("--tint").trim() : "";
    if (slip) wash(bed, slip);
    el.prepend(bed);
    el.style.background = "transparent";
    // (Its words over its paper, in a layer of their own.)
    el.style.isolation = "isolate";
    const box = (b: Box, round: string): Keyframe => ({ left: `${b.left - to.left}px`, top: `${b.top - to.top}px`, width: `${b.width}px`, height: `${b.height}px`, borderRadius: round });
    play(bed, box(from, beside ? "10px 10px 10px 10px" : "0 0 12px 12px"), box(to, "10px 10px 10px 10px"));
  }
  // What the card doesn't have: in once the sheet has opened; gone at once as it closes, before the
  // lines cross it.
  const comeWords = ({ el, blocks }: NonNullable<typeof words>) => {
    for (const { el, mate, dx, dy } of blocks) {
      play(el, { transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" });
      // (Its copy on the paper, whose margin is narrower, goes with it: the same line stays the same line.)
      const copy = ghost?.blocks.get(mate);
      if (copy) play(copy, { transform: "none" }, { transform: `translate(${c.left - s.left - dx}px, ${c.top - top - dy}px)` });
    }
    play(el, { opacity: 0 }, { opacity: 1 }, back ? { delay: 60, duration: 110, easing: "ease-in", fill: "both" } : { delay: 10, duration: 110, easing: "ease-out", fill: "both" });
  };
  if (words) comeWords(words);
  // (The sheet's bar stays the board's: as on its Page side, only what is at its right comes and goes.)
  const bar = beside && !bars ? place.querySelector(".page-top .tools") : place.querySelector(".page-top");
  const quiet = [...apart, ...(beside ? [] : [sheet.querySelector(".rule")]), words ? null : sheet.querySelector(".page-writing"), sheet.querySelector(".writing-room"), bar, ...sheet.querySelectorAll(".head .is, .head .task, .details, .add-task, .ideas > .add-idea, .not-saved, .page-writing ~ *")].filter((el) => !el || (!both.has(el) && !late.includes(el as HTMLElement)));
  const fade: KeyframeAnimationOptions = back ? { duration: 60, easing: "linear", fill: "both" } : { delay: 120, duration: 200, easing: "ease-out", fill: "both" };
  for (const el of new Set(quiet)) if (el) play(el, { opacity: 0 }, { opacity: 1 }, fade);
  for (const el of late) play(el, { opacity: 0 }, { opacity: 1 }, back ? { duration: 40, easing: "linear", fill: "both" } : { delay: 210, duration: 110, easing: "ease-out", fill: "both" });
  // (The card itself shows through as it lands: its "+ Add", its page mark.)
  if (back && !deep && !beside) for (const el of [sheet, paper]) anims.push(el.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 230, duration: 90, easing: "ease-out", fill: "both" }));
  if (deep) play(sheet, { opacity: 0 }, { opacity: 1 }, back ? { duration: 140, easing: "ease-out", fill: "both" } : opts);

  // (The writing, read a moment later, fades in as it comes, never at once over a small sheet.)
  let watch: MutationObserver | null = null;
  if (!back && !sheet.querySelector(".page-writing")) {
    watch = new MutationObserver(() => {
      const w = sheet.querySelector(".page-writing");
      if (!w) return;
      watch?.disconnect();
      watch = null;
      const now = Number(anims[0]?.currentTime ?? GROW_MS);
      const from = wordsFrom();
      if (from && now < GROW_MS / 2) {
        // (With the paper, as if it had been there from the start.)
        const n = anims.length;
        comeWords(from);
        const mine = anims.slice(n);
        void anims[0].ready.then(
          () => mine.forEach((a) => a.playState === "idle" || (a.startTime = anims[0].startTime)),
          () => {},
        );
        return;
      }
      if (now < GROW_MS) anims.push(w.animate([{ opacity: 0 }, { opacity: 1 }], { delay: Math.max(0, 120 - now), duration: 200, easing: "ease-out", fill: "backwards" }));
    });
    watch.observe(sheet, { childList: true, subtree: true });
  }
  start(place, anims, () => {
    watch?.disconnect();
    paper.remove();
    bed?.remove();
    delete sheet.dataset.moving;
    sheet.style.background = sheet.style.boxShadow = sheet.style.borderColor = "";
    if (ideas) ideas.el.style.background = ideas.el.style.isolation = "";
    for (const { el } of pairs) el.style.transformOrigin = "";
  });
  return GROW_MS;
}

/** What shows of the sheet beside the board and isn't paired with the page's (those glide): its bar and its
 * writing, a copy, where they are in its box. Its words wrap there as they do beside, so it is the very same
 * as it lands. `blocks`: each block's copy. */
function ridingWords(sheet: HTMLElement, box: Box): { layer: HTMLElement; blocks: Map<HTMLElement, HTMLElement> } {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  Object.assign(layer.style, { position: "absolute", inset: "0", overflow: "hidden" });
  // (Inside the paper's 1 px edge.)
  const set = (el: HTMLElement, r: Box) => Object.assign(el.style, { position: "absolute", left: `${r.left - box.left - 1}px`, top: `${r.top - box.top - 1}px`, width: `${r.width}px`, margin: "0", boxSizing: "border-box" });
  const foot = box.top + box.height;
  const bar = sheet.querySelector<HTMLElement>(".sheet-head");
  const b = boxOf(bar);
  if (bar && b) {
    const copy = bar.cloneNode(true) as HTMLElement;
    set(copy, b);
    layer.append(copy);
  }
  const blocks = new Map<HTMLElement, HTMLElement>();
  const writing = sheet.querySelector<HTMLElement>(".page-writing .writing");
  const w = boxOf(writing);
  const top = box.top + (b?.height ?? 0);
  if (writing && w) {
    const words = writing.cloneNode(false) as HTMLElement;
    let first = true;
    for (const b of writing.children) {
      const r = boxOf(b);
      if (!r || r.top + r.height < top) continue;
      if (r.top > foot) break;
      const copy = b.cloneNode(true) as HTMLElement;
      if (first) {
        set(words, { left: w.left, top: r.top, width: w.width, height: w.height });
        copy.style.marginTop = "0";
        first = false;
      }
      words.append(copy);
      blocks.set(b as HTMLElement, copy);
    }
    words.style.display = "flow-root";
    layer.prepend(words);
  }
  return { layer, blocks };
}

/** The board under a page, as it goes (`away`) or comes back: what plays on one of its parts. */
export function playBoard(el: HTMLElement, move: PageMove, away: boolean, quick: boolean, from: { opacity: number; transform: string }): Animation {
  if (quick || move.kind === "fade") return el.animate([{ opacity: from.opacity }, { opacity: away ? 0 : 1 }], { delay: away ? 0 : 40, duration: away ? 90 : 140, easing: OUT_EASE, fill: away ? "forwards" : "backwards" });
  if (move.kind === "grow" || move.kind === "beside") {
    // (Slowly: the card grows out of its board, never over an empty one.)
    return el.animate([{ opacity: from.opacity }, { opacity: away ? 0 : 1 }], { duration: away ? 260 : 240, easing: away ? "cubic-bezier(0.4, 0, 0.7, 1)" : "cubic-bezier(0.2, 0.6, 0.4, 1)", fill: away ? "forwards" : "backwards" });
  }
  // (The other way from the page: it leaves as the page comes, and comes as it goes.)
  const dir = move.kind === "side" ? 1 : -move.dir;
  if (away) return el.animate([from, { opacity: 0, transform: `translateX(${26 * dir}px)` }], { duration: 170, easing: OUT_EASE, fill: "forwards" });
  const back = move.kind === "side" ? 1 : move.dir;
  return el.animate([{ opacity: 0, transform: `translateX(${32 * back}px)` }, { opacity: 1, transform: "none" }], { delay: move.kind === "side" ? 60 : 110, duration: move.kind === "side" ? SIDE_MS - 60 : 320, easing: GLIDE, fill: "backwards" });
}
