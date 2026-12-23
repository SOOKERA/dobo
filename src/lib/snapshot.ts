// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// "Save as a picture": the note drawn into a PNG (off screen, nothing opens), saved into
// Pictures › Dobo and copied, ready to paste in a chat.
import { toBlob } from "html-to-image";
import { store } from "./store.svelte";
import { t } from "./i18n.svelte";

const SKIP = ["menu", "grip", "lift-shadow", "peel", "more", "chev", "acts", "tidy", "leaf"];
const SKIP_SEL = SKIP.map((c) => "." + c).join(",");

/** How a drawing's lines are painted, when a stylesheet says it rather than the drawing itself. */
export const SVG_PAINT = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "visibility",
];

/**
 * The drawer copies a drawing (an `<svg>`) whole, without the page's stylesheets, so whatever they
 * said of its lines is lost: the steps' ring round a task's box came out a solid black square (a
 * path with no `fill: none` is filled black), an idea's pie the same, and a done note's big tick
 * not at all. So, just for the picture, each line inside a drawing gets how it is painted right now
 * written on it, and gives it back after; what it already had written on it (its progress) is left
 * as it is. All read first, then all written (one restyle, not one per line); none in the parts the
 * picture leaves out. Hands back the undo.
 */
export function pinDrawings(root: HTMLElement): () => void {
  const lines = [...root.querySelectorAll<SVGElement>("svg *")].filter((el) => !el.closest(SKIP_SEL));
  const plan = lines.map((el) => {
    const now = getComputedStyle(el);
    return [el, SVG_PAINT.filter((p) => !el.style.getPropertyValue(p)).map((p) => [p, now.getPropertyValue(p)] as const).filter(([, v]) => v)] as const;
  });
  const added: [SVGElement, string[]][] = [];
  for (const [el, set] of plan) {
    if (!set.length) continue;
    for (const [p, v] of set) el.style.setProperty(p, v);
    added.push([el, set.map(([p]) => p)]);
  }
  return () => {
    for (const [el, set] of added) {
      for (const p of set) el.style.removeProperty(p);
      if (!el.style.length) el.removeAttribute("style");
    }
  };
}

/** An all-done note's "All done · 1 idea": the copy's words come out a hair wider than the room it
 * gives them, so what follows "All done" went onto the line that never shows. Kept on one line for
 * the picture where the board shows it on one (its parts side by side). Hands back the undo. */
export function pinCount(root: HTMLElement): () => void {
  const el = root.querySelector<HTMLElement>(".meta .words.parts");
  const [first, rest] = el ? [...el.querySelectorAll<HTMLElement>(".part")] : [];
  if (!el || !rest || rest.offsetTop !== first.offsetTop) return () => {};
  el.style.setProperty("flex-wrap", "nowrap");
  return () => {
    el.style.removeProperty("flex-wrap");
    if (!el.style.length) el.removeAttribute("style");
  };
}

/** The page's mark, last in the head: the picture leaves out the buttons before it (the fold's arrow, shown
 * on a folded note), and it moved into their room. Kept at the end for the picture. Hands back the undo. */
export function pinMark(root: HTMLElement): () => void {
  const el = root.querySelector<HTMLElement>(".head .end");
  if (!el) return () => {};
  el.style.setProperty("justify-content", "flex-end");
  return () => {
    el.style.removeProperty("justify-content");
    if (!el.style.length) el.removeAttribute("style");
  };
}

/** The note's dot is a small page while the card is pointed at, or has the keyboard: in the picture, the dot. */
export function pinDot(root: HTMLElement): () => void {
  const el = root.querySelector<HTMLElement>(".head .dot.plain > .swatch");
  if (!el) return () => {};
  el.style.setProperty("transition", "none");
  el.style.setProperty("opacity", "1");
  return () => {
    el.style.removeProperty("opacity");
    el.style.removeProperty("transition");
  };
}

/** A ring or a tick still easing (a step just ticked) is let finish first, a second at most, or
 * pinning it would catch it halfway: the ring's two colours, a seam at its top (audit L1). */
async function drawingsSettled(root: HTMLElement) {
  const moving = root.getAnimations({ subtree: true }).filter((a) => a.effect instanceof KeyframeEffect && a.effect.target instanceof SVGElement);
  if (!moving.length) return;
  await Promise.race([Promise.allSettled(moving.map((a) => a.finished)), new Promise((r) => setTimeout(r, 1000))]);
}

/** The drawer can stay silent for ever (its picture refused by the browser), and every later save
 * would wait behind it: after 30 seconds it is given up. Only seconds in which the page is drawn
 * count, as the drawer waits for a frame too: with the panel hidden, both wait for it to come back. */
const GIVE_UP = 30;
async function orGiveUp<T>(work: Promise<T>): Promise<T> {
  let over = false;
  const late = new Promise<never>((_, no) => {
    let left = GIVE_UP;
    const second = () => void setTimeout(() => !over && requestAnimationFrame(() => (over ? 0 : --left > 0 ? second() : no(new Error(t("Couldn’t draw the note."))))), 1000);
    second();
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    over = true;
  }
}

// One picture at a time: the menu that asked for one is gone once it closes, so a second could start
// while the first is drawing, and the first giving its lines back would take them from under the
// second (audit L2). Only the drawing waits its turn, not the file or the clipboard.
let drawing: Promise<unknown> = Promise.resolve();

export async function saveNotePicture(card: HTMLElement, title: string): Promise<void> {
  const next = drawing.catch(() => {}).then(() => draw(card));
  drawing = next;
  const blob = await next;
  if (!blob) throw new Error(t("Couldn’t draw the note."));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const path = await store.backend.saveNoteImage(bytes, title);
  let copied = false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    copied = true;
  } catch {
    /* some systems don't allow pictures on the clipboard from here */
  }
  store.showToast(() => copied ? t("Saved in Pictures › Dobo, and copied") : t("Saved in Pictures › Dobo"), { label: () => t("Show"), run: () => void store.backend.reveal(path) });
}

async function draw(card: HTMLElement): Promise<Blob | null> {
  const ground = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim() || "#f2f0eb";
  await drawingsSettled(card);
  const unpin = pinDrawings(card);
  const unpinCount = pinCount(card);
  const unpinMark = pinMark(card);
  const unpinDot = pinDot(card);
  try {
    const picture = toBlob(card, {
      pixelRatio: 2,
      backgroundColor: ground,
      // A little paper around the note, like a photo of it.
      // (Its own ground kept on the card: `backgroundColor` above is set on it too, and a card colour
      // would be drawn in the board's ground. Release 1.6.0 audit, looks 1.)
      style: { margin: "0", transform: "none", boxShadow: "none", backgroundColor: getComputedStyle(card).backgroundColor },
      filter: (node) => !(node instanceof Element && SKIP.some((c) => node.classList.contains(c))),
    });
    return await orGiveUp(picture);
  } finally {
    unpinDot();
    unpinMark();
    unpinCount();
    unpin();
  }
}
