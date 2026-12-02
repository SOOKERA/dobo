// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Your picture as the board's background: covered, softened and dimmed once into a still picture
// at the board's size (BoardBackground.svelte). The last ones are kept, up to a budget in bytes,
// so a board with its own picture, made ready ahead in a calm moment (warm.ts), shows at once
// when you move to it.
import { store } from "./store.svelte";

/** What the softened pictures kept may take (as the paintings kept, paint.svelte.ts). */
export const SOFT_BUDGET = 96 * 1024 * 1024;
/** And how many: the one showing and a few ahead (a board of pictures never holds a dozen
 * canvases nobody looks at). */
export const SOFT_KEEP = 4;
const made = new Map<string, { p: Promise<HTMLCanvasElement>; bytes: number }>();

const keyOf = (path: string, W: number, H: number, dark: boolean) => `${path}|${W}x${H}|${dark ? "d" : "l"}`;

/** How many softened pictures of this size fit the budget (at least one: the one showing). */
export function softRoom(W: number, H: number): number {
  return Math.max(1, Math.min(SOFT_KEEP, Math.floor(SOFT_BUDGET / Math.max(1, W * H * 4))));
}

/** Kept, the most recent last; the oldest go while over the budget (never the newest). */
function keep(key: string, p: Promise<HTMLCanvasElement>, bytes: number) {
  made.delete(key);
  made.set(key, { p, bytes });
  let total = 0;
  for (const x of made.values()) total += x.bytes;
  for (const [k, x] of made) {
    if ((total <= SOFT_BUDGET && made.size <= SOFT_KEEP) || made.size <= 1) break;
    made.delete(k);
    total -= x.bytes;
  }
  p.catch(() => made.get(key)?.p === p && made.delete(key));
}

async function soften(path: string, W: number, H: number, dark: boolean): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = store.src(path);
  await img.decode();
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const s = Math.max((W + 40) / img.naturalWidth, (H + 40) / img.naturalHeight);
  const iw = img.naturalWidth * s;
  const ih = img.naturalHeight * s;
  g.filter = "blur(7px) saturate(0.85)";
  g.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
  g.filter = "none";
  g.fillStyle = dark ? "rgba(22,21,25,0.5)" : "rgba(250,248,243,0.38)";
  g.fillRect(0, 0, W, H);
  return c;
}

/** Whether this one is made already (or on its way). */
export function softMade(path: string, W: number, H: number, dark: boolean): boolean {
  return made.has(keyOf(path, W, H, dark));
}

/** Your picture softened at this size (made once; the last few kept). Each call gets a canvas of
 * its own (a layer fading out keeps its own while the same picture fades in again). A picture
 * that can't be read rejects, and isn't kept. */
export async function softPicture(path: string, W: number, H: number, dark: boolean): Promise<HTMLCanvasElement> {
  const key = keyOf(path, W, H, dark);
  const p = made.get(key)?.p ?? soften(path, W, H, dark);
  keep(key, p, W * H * 4);
  const c = await p;
  const copy = document.createElement("canvas");
  copy.width = c.width;
  copy.height = c.height;
  copy.getContext("2d")!.drawImage(c, 0, 0);
  return copy;
}

/** Made ready ahead (warm.ts): nothing comes back. */
export async function prepareSoftPicture(path: string, W: number, H: number, dark: boolean): Promise<void> {
  if (softMade(path, W, H, dark)) return;
  const p = soften(path, W, H, dark);
  keep(keyOf(path, W, H, dark), p, W * H * 4);
  await p.catch(() => {});
}
