// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A picture going between a note and the Wall flies there (W2b fix round, audit M5): put in a note
// ("Put in a note…", or let go on its card), it glides from its spot on the Wall into the card's
// picture as the card makes room for it; taken out of a card, the small copy carried settles into
// its new box on the Wall; their Undo and Redo fly back the same ways. A copy of the picture
// (a plain <img>, fixed on the page, out of the Wall's zoom) goes from where it was to where it
// lands, following that place as it moves into place (a card growing), eased as the glides, in
// under 300 ms; then it fades as the picture there shows. Reduced motion: no flight, the picture
// fades in where it lands.
import { cubicOut } from "svelte/easing";

/** How long a flight takes. */
export const FLY_MS = 260;
/** How long the copy takes to fade once it has landed. */
export const LAND_MS = 150;
/** How long a landing waits at most for the picture there to be drawn before the copy fades. */
export const LAND_WAIT_MS = 400;

export interface FlightBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The box a flight is at, a share `k` (0 to 1, eased) of its way from `a` to `b`. */
export function between(a: FlightBox, b: FlightBox, k: number): FlightBox {
  const at = (x: number, y: number) => x + (y - x) * k;
  return { left: at(a.left, b.left), top: at(a.top, b.top), width: at(a.width, b.width), height: at(a.height, b.height) };
}

/** Whether two boxes meet (a flight from or to a place out of sight: none). */
export function meetsBox(a: FlightBox, b: FlightBox): boolean {
  return a.width > 0 && a.height > 0 && a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}

/** How a picture goes: "fly" (a copy from where it was to where it lands), "fade" (no flight:
 * reduced motion, nothing to fly, or one end out of sight; it fades in where it lands), "none"
 * (where it lands isn't drawn: nothing to show). */
export function flightPlan(o: { reduce: boolean; from: FlightBox | null; to: FlightBox | null; picture: boolean; view: FlightBox }): "fly" | "fade" | "none" {
  if (!o.to) return "none";
  if (o.reduce || !o.from || !o.picture || !meetsBox(o.from, o.view) || !meetsBox(o.to, o.view)) return "fade";
  return "fly";
}

/** A copy of a picture for a flight (`src`), at `box`. */
export function flier(src: string, box: FlightBox): HTMLImageElement {
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.decoding = "sync";
  img.setAttribute("aria-hidden", "true");
  Object.assign(img.style, {
    position: "fixed",
    left: "0",
    top: "0",
    zIndex: "100001",
    objectFit: "cover",
    borderRadius: "6px",
    boxShadow: "var(--lift-shadow)",
    pointerEvents: "none",
  });
  place(img, box);
  document.body.appendChild(img);
  return img;
}

function place(el: HTMLElement, b: FlightBox) {
  el.style.transform = `translate(${b.left.toFixed(1)}px, ${b.top.toFixed(1)}px)`;
  el.style.width = `${b.width.toFixed(1)}px`;
  el.style.height = `${b.height.toFixed(1)}px`;
}

/** `el` (fixed on the page) flown from `from` to the box `to` reads each frame (null: where it
 * last was), over `ms`. */
export function flyTo(el: HTMLElement, from: FlightBox, to: () => FlightBox | null, ms = FLY_MS): Promise<void> {
  return new Promise((done) => {
    let t0 = -1;
    let last = from;
    const step = (now: number) => {
      if (t0 < 0) t0 = now;
      const k = Math.min(1, (now - t0) / ms);
      last = to() ?? last;
      place(el, between(from, last, cubicOut(k)));
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
}

/** Waits until `ready()` (the picture where it lands is drawn), a frame at a time, `ms` at most. */
export function whenReady(ready: () => boolean, ms = LAND_WAIT_MS): Promise<void> {
  return new Promise((done) => {
    const t0 = performance.now();
    const look = () => (ready() || performance.now() - t0 >= ms ? done() : requestAnimationFrame(look));
    look();
  });
}

/** A copy landed: it fades as the picture under it shows, then goes. */
export function landed(el: HTMLElement, ms = LAND_MS) {
  const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: "ease-out", fill: "forwards" });
  void a.finished.catch(() => {}).then(() => el.remove());
}

/** A picture where it lands, faded in (no flight). */
export function fadeIn(el: Element, ms = 160) {
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease-out" });
}

// ---- A flight as the Wall runs it (WallView; W2b extra round, audit L5: tested as it behaves) ----

/** What a flight is made with (the real ones by default; tests give their own). */
export interface FlightMoves {
  flier: (src: string, box: FlightBox) => HTMLElement;
  flyTo: (el: HTMLElement, from: FlightBox, to: () => FlightBox | null) => Promise<void>;
  whenReady: (ready: () => boolean) => Promise<void>;
  landed: (el: HTMLElement) => void;
  fadeIn: (el: Element) => void;
}
const MOVES: FlightMoves = { flier, flyTo: (el, from, to) => flyTo(el, from, to), whenReady: (r) => whenReady(r), landed: (el) => landed(el), fadeIn: (el) => fadeIn(el) };

/** Where a flight lands, read as it goes. */
export interface FlightEnds {
  /** Where it lands now (a card's picture box, a picture's box on the Wall); null: not drawn. */
  at(): HTMLElement | null;
  /** Whether the picture where it lands is drawn. */
  ready(el: HTMLElement): boolean;
  /** The Wall's stage on the page. */
  view(): FlightBox;
  reduce: boolean;
}

/** A picture's flight, once the lists changed: a copy (the one a take-out carried, `ghost`, else a
 * new one of `src`) flies from `from` to where it lands, which is hidden meanwhile and shown again
 * as the copy lands (its opacity as it was, whatever happens on the way); then the copy fades. No
 * flight (`flightPlan`): a copy handed over fades where it is, and the place fades in. */
export async function runFlight(o: { from: FlightBox | null; src: string | null; ghost: HTMLElement | null }, ends: FlightEnds, m: FlightMoves = MOVES): Promise<"fly" | "fade" | "none"> {
  const el = ends.at();
  const plan = flightPlan({ reduce: ends.reduce, from: o.from, to: el ? el.getBoundingClientRect() : null, picture: !!(o.ghost || o.src), view: ends.view() });
  if (plan !== "fly" || !el || !o.from) {
    if (o.ghost) m.landed(o.ghost);
    if (el && plan === "fade") m.fadeIn(el);
    return plan;
  }
  const g = o.ghost ?? m.flier(o.src!, o.from);
  const was = el.style.opacity;
  el.style.opacity = "0";
  try {
    await m.flyTo(g, o.from, () => ends.at()?.getBoundingClientRect() ?? null);
    await m.whenReady(() => ends.ready(ends.at() ?? el));
  } finally {
    el.style.opacity = was;
    m.landed(g);
  }
  return "fly";
}

/** The small copy a take-out carried, handed over to its flight (WallView): held while the take-out
 * is written; a flight told meanwhile takes it (`take`); one no flight took (refused, the Wall
 * gone) fades where it is, never left on the page. */
export class GhostHand {
  private held: HTMLElement | null = null;
  constructor(private fade: (el: HTMLElement) => void = (el) => landed(el)) {}
  async with<T>(ghost: HTMLElement | null, run: () => Promise<T>): Promise<T> {
    this.held = ghost;
    try {
      return await run();
    } finally {
      if (this.held) this.fade(this.held);
      this.held = null;
    }
  }
  /** Taken by a flight (once). */
  take(): HTMLElement | null {
    const g = this.held;
    this.held = null;
    return g;
  }
}
