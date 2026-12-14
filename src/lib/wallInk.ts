// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The inks of what is drawn on the Wall's paper itself: words, threads (and the one being drawn),
// zones' names and bands, the bare Wall's hint. The paper decides, not the mode: a dark board in
// the light mode (blueprint, felt, a dark cork) takes the dark mode's inks, and a light board in
// the dark mode (a plaster or a paper with no dark look of its own, shown as it is at night) the
// light mode's, so they read on it as they would on that board in its own mode. The cards keep
// the mode's (they are cards, not the paper). W4 fix round, audit M1, M2, L1, L5.
import { lookIsDark, type Look } from "./looks";

export type PaperInk = "dark" | "light";

/** Which mode's inks the paper's own marks take; null: the mode's own (the paper agrees with it,
 * or a picture of yours, whose lightness isn't known). */
export function paperInk(l: Look, modeDark: boolean): PaperInk | null {
  if (l.bg === "picture") return null;
  const dark = lookIsDark(l);
  if (dark === modeDark) return null;
  return dark ? "dark" : "light";
}

/** The paper is drawn on as a dark one: its zones' bands are the dark mode's (a faint tint of
 * their colour, never the light mode's pale wash under light words). */
export const paperDark = (ink: PaperInk | null, modeDark: boolean): boolean => (ink ? ink === "dark" : modeDark);

/** Each mode's inks, as app.css has them (`:root` and `:root[data-mode="dark"]`; a test keeps
 * them the same). `text`: what words and names are written with; `marks`: the rest a thread and
 * a zone's far name use (their rings' paper, the chip under a far name, the colours of a thread
 * lit, woken, selected or drawn). */
export const PAPER_INKS: Record<PaperInk, { text: Record<string, string>; marks: Record<string, string> }> = {
  light: {
    text: { "--ink": "#1f1d1a", "--soft": "#47443f", "--muted": "#6e6a62" },
    marks: { "--box": "#9a968d", "--card": "#fffefb", "--accent": "#5d8bc2", "--focus-ring": "#4774ae", "--up-next": "#a5530f" },
  },
  dark: {
    text: { "--ink": "#eeebe5", "--soft": "#cfcbc3", "--muted": "#a39f97" },
    marks: { "--box": "#7c7871", "--card": "#201f24", "--accent": "#7ea6d8", "--focus-ring": "#7ea6d8", "--up-next": "#e9a25a" },
  },
};

/** The stage's own variables for them (`--p-ink`…), read by the paper's marks (WallView's one
 * block); none when the mode's own inks are the paper's. */
export function paperInkVars(ink: PaperInk | null): string {
  if (!ink) return "";
  const { text, marks } = PAPER_INKS[ink];
  return Object.entries({ ...text, ...marks })
    .map(([k, v]) => `--p-${k.slice(2)}: ${v}`)
    .join("; ");
}
