// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A card that takes another width as the board makes room for a page (Board.svelte), or takes it back: it is
// laid out once, at the width it goes to, and its right edge is seen to go there as it glides. A still picture of
// it as it was lies over it, fading: at the first moment nothing has changed yet, wider or narrower alike.
// (Clips and opacities alone: nothing is laid out again on the way.)

/** Under this (px), a change of width isn't seen on its way: the columns' last pixels. */
export const SEEN = 8;
/** How long its edge goes, as its glide does; the picture is gone before that. */
export const EASE_MS = 300;
const EASING = "cubic-bezier(.3,.8,.25,1)";
/** What of a card is drawn outside its box: its shadow, its ring (px). */
const ROUND = 30;

const clipTo = (cut: number): string => `inset(-${ROUND}px ${cut > 0 ? `${cut}px` : `-${ROUND}px`} -${ROUND}px -${ROUND}px)`;
/** The two clips: the card's own (null: it goes narrower, whole under its picture) and its picture's. */
export function clips(from: number, to: number): { card: [string, string] | null; was: [string, string] | null } {
  const by = Math.round(to - from);
  return by > 0 ? { card: [clipTo(by), clipTo(0)], was: null } : { card: null, was: [clipTo(0), clipTo(-by)] };
}

/** The picture's own: nothing of it is looked for by name, read out, or reached. */
function stillOf(box: HTMLElement, w: number): HTMLElement {
  const c = box.cloneNode(true) as HTMLElement;
  for (const el of [c, ...c.querySelectorAll<HTMLElement>("*")]) for (const a of [...el.attributes]) if (a.name === "id" || a.name === "name" || a.name.startsWith("data-") || a.name.startsWith("aria-") || a.name === "tabindex") el.removeAttribute(a.name);
  c.inert = true;
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { position: "absolute", left: "0", top: "0", width: `${w}px`, pointerEvents: "none" });
  return c;
}

const going = new WeakMap<HTMLElement, () => void>();
/** `slot`: the card's place; `box`: what is in it. Called before it is laid out anew. */
export function easeWidth(slot: HTMLElement, box: HTMLElement, from: number, to: number): void {
  // (Placed again a moment later at the same width, it goes on.)
  if (Math.abs(to - from) < SEEN) return;
  going.get(slot)?.();
  const c = clips(from, to);
  const was = stillOf(box, from);
  slot.append(was);
  // (Its handle, under the pointer, waits at its edge until it is there: NoteCard.)
  box.toggleAttribute("data-easing", true);
  const anims = [was.animate({ opacity: [1, 0] }, { duration: to > from ? 170 : 240, easing: "ease-out", fill: "forwards" })];
  if (c.card) anims.push(box.animate({ clipPath: c.card }, { duration: EASE_MS, easing: EASING }));
  if (c.was) anims.push(was.animate({ clipPath: c.was }, { duration: EASE_MS, easing: EASING, fill: "forwards" }));
  const end = () => {
    if (going.get(slot) !== end) return;
    going.delete(slot);
    box.removeAttribute("data-easing");
    for (const a of anims) a.cancel();
    was.remove();
  };
  going.set(slot, end);
  void Promise.all(anims.map((a) => a.finished)).then(end, end);
}
