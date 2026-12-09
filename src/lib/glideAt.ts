// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where a gliding note is now, from its glide (Board.svelte; smoothness round S7 a).
//
// A placing round starts each moving note's glide from where it is seen. A note still gliding
// was looked at on the page (`getBoundingClientRect`), which laid out everything changed since
// the last frame (the notes a space switch had just made: 55–180 ms at a slow CPU) in the middle
// of the change. Its glide knows where it is: the places its keyframes go through, and the
// animation's eased progress (`getComputedTiming().progress`, after its easing).

/** The places a glide goes through, at their keyframe offsets (0 to 1, in order). */
export type Track = { o: number; x: number; y: number }[];

/** A straight glide from `a` to `b`. */
export const line = (a: { x: number; y: number }, b: { x: number; y: number }): Track => [
  { o: 0, x: a.x, y: a.y },
  { o: 1, x: b.x, y: b.y },
];

/** Where the glide is at this progress (between its keyframes, straight: their easing is linear). */
export function trackAt(track: Track, p: number): { x: number; y: number } {
  if (p <= track[0].o) return { x: track[0].x, y: track[0].y };
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1];
    const b = track[i];
    if (p <= b.o) {
      const k = b.o > a.o ? (p - a.o) / (b.o - a.o) : 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
  }
  const z = track[track.length - 1];
  return { x: z.x, y: z.y };
}
