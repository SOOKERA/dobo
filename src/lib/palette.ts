// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The three note palettes. Each colour has a light and a dark version of:
// bg (the ideas area tint), ink (idea text on it), corner (the folded corner), dot (title dot).
import type { Note, PaletteName } from "./types";

export interface Tone {
  bg: string;
  ink: string;
  corner: string;
  dot: string;
}
export interface Swatch {
  key: string;
  name: string;
  light: Tone;
  dark: Tone;
}

// name, light bg, light ink, light corner, dot, dark bg, dark ink, dark corner (Fold v3 board)
const SOFT: [string, string, string, string, string, string, string, string][] = [
  ["Paper", "#F5F3EE", "#3A3732", "#E0DCD2", "#B5B0A5", "rgba(255,255,255,0.04)", "#D9D5CE", "#3A383E"],
  ["Butter", "#FBF4DF", "#4A3C14", "#EADBA9", "#D9A928", "rgba(217,169,40,0.12)", "#EAD9A0", "#5E4B19"],
  ["Peach", "#FCEFE6", "#5C3418", "#F0CDB5", "#E08A55", "rgba(224,138,85,0.14)", "#F0CBB3", "#6A3E22"],
  ["Rose", "#FAEEEE", "#5A2A2E", "#EBC8CA", "#C9727A", "rgba(201,114,122,0.14)", "#EFC6C9", "#6A3238"],
  ["Lilac", "#F2EFFA", "#3D3262", "#D5CCEE", "#8D7BCB", "rgba(141,123,203,0.15)", "#D6CDF2", "#463A70"],
  ["Sky", "#ECF2F9", "#223E5D", "#C4D6EC", "#5D8BC2", "rgba(93,139,194,0.15)", "#C3D6EF", "#2C4A6D"],
  ["Ocean", "#E8F2F3", "#1D4650", "#BED8DE", "#4F98A6", "rgba(79,152,166,0.15)", "#BEDDE3", "#24535E"],
  ["Sage", "#EDF3EA", "#2D452B", "#C8DAC2", "#6F9C67", "rgba(111,156,103,0.14)", "#C6DCBF", "#3A5536"],
  ["Sand", "#F7F0E6", "#533F28", "#E3D1B9", "#B48A57", "rgba(180,138,87,0.14)", "#E5D2B8", "#5E4830"],
  ["Stone", "#EFF1F1", "#2E4243", "#CBD5D5", "#7E9596", "rgba(126,149,150,0.15)", "#CCD8D8", "#384E50"],
];

// name, light bg, light ink, light corner, dot (Colour menu board)
const VIVID: [string, string, string, string, string][] = [
  ["Lemon", "#FFF0A8", "#3D3200", "#F0D65A", "#E8C21A"],
  ["Tangerine", "#FFD8B0", "#4A2300", "#F5B67A", "#F08A2C"],
  ["Coral", "#FFC9C4", "#4D1512", "#F2A29B", "#E85D52"],
  ["Pink", "#FFC8E4", "#4A1233", "#F09ACB", "#E0559E"],
  ["Violet", "#DCCBFF", "#2A1660", "#BBA0F5", "#8457E6"],
  ["Blue", "#C4DCFF", "#0F2D5C", "#93BDF5", "#3D7FE0"],
  ["Teal", "#B8ECE6", "#0B3D38", "#86D6CC", "#1FA595"],
  ["Lime", "#D8F2A8", "#253D05", "#B5DE72", "#79B825"],
  ["Kraft", "#E8D3B4", "#3D2A10", "#D4B58A", "#A97B3F"],
  ["Graphite", "#DADCE0", "#1E2126", "#B9BDC4", "#5F6672"],
];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}

const hsl = (h: number, s: number, l: number) => `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(0)}%)`;
const rgba = (hex: string, a: number) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

/** A full light + dark tone from one chosen colour, keeping text readable. */
export function toneFromDot(dot: string): { light: Tone; dark: Tone } {
  const [h, s] = rgbToHsl(hexToRgb(dot));
  return {
    light: { bg: hsl(h, Math.min(s, 62), 95), ink: hsl(h, Math.min(s, 55), 20), corner: hsl(h, Math.min(s, 50), 83), dot },
    dark: { bg: rgba(dot, 0.15), ink: hsl(h, Math.min(s, 60) * 0.8, 84), corner: hsl(h, Math.min(s, 45), 26), dot },
  };
}

export const softSwatches: Swatch[] = SOFT.map(([name, lb, li, lc, dot, db, di, dc]) => ({
  key: name,
  name,
  light: { bg: lb, ink: li, corner: lc, dot },
  dark: { bg: db, ink: di, corner: dc, dot },
}));

export const vividSwatches: Swatch[] = VIVID.map(([name, lb, li, lc, dot]) => {
  const [h, s] = rgbToHsl(hexToRgb(dot));
  return {
    key: name,
    name,
    light: { bg: lb, ink: li, corner: lc, dot },
    dark: { bg: rgba(dot, 0.2), ink: lb, corner: hsl(h, Math.min(s, 55), 28), dot },
  };
});

export interface CustomColour {
  name: string;
  dot: string;
}

export const defaultCustom: CustomColour[] = SOFT.map(([name, , , , dot]) => ({ name, dot }));

export function customSwatches(list: CustomColour[]): Swatch[] {
  return list.map((c, i) => ({ key: String(i), name: c.name, ...toneFromDot(c.dot) }));
}

export function swatchesFor(p: PaletteName, custom: CustomColour[]): Swatch[] {
  return p === "vivid" ? vividSwatches : p === "custom" ? customSwatches(custom) : softSwatches;
}

export function swatchOf(note: Pick<Note, "palette" | "color">, custom: CustomColour[]): Swatch {
  const list = swatchesFor(note.palette, custom);
  return list.find((s) => s.key === note.color) ?? softSwatches[0];
}

/** A card colour's swatch ("palette:key", `Note.ground`); null: none, or one that isn't there (a
 * newer Dobo's palette): the card keeps its paper's own colour. */
export function groundSwatch(ground: string | null | undefined, custom: CustomColour[]): Swatch | null {
  // (Not a string: a template's from a damaged settings file. Drawn as none.)
  if (typeof ground !== "string") return null;
  const at = ground.indexOf(":");
  if (!ground || at < 0) return null;
  const p = ground.slice(0, at);
  if (p !== "soft" && p !== "vivid" && p !== "custom") return null;
  // (Soft's Paper is the card's own paper: no card colour, as the menu says.)
  if (ground === "soft:Paper") return null;
  return swatchesFor(p, custom).find((s) => s.key === ground.slice(at + 1)) ?? null;
}

/** A card colour's key for `Note.ground`. */
export const groundKey = (palette: PaletteName, key: string) => `${palette}:${key}`;

/** The card's ground for a card colour: a pastel wash of its colour over the card's own (light: 18 %;
 * dark: 12 %), never the full swatch tint: a whole card in it stays calm next to the others, yet
 * reads as its colour at a glance (owner, 2026-12-21: "more pastel, because it's a background").
 * `--card-plain`: the card's own colour, app.css. */
export const GROUND_LIGHT = 18;
export const GROUND_DARK = 12;
/** In dark, the bright warm colours (Lemon, Butter, Tangerine, Lime, Peach) turn olive or brown on
 * the dark card at 12 %: they take 8 % (release 1.6.0 audit, looks 4). */
export const GROUND_DARK_WARM = 8;
const warm = (dot: string) => {
  const [h, s] = rgbToHsl(hexToRgb(dot));
  // (The saturated ones only: Sand, Kraft and the like at 8 % would read as no colour.)
  return s > 55 && h >= 20 && h <= 100;
};
/** In dark, how much of a colour's usual strength it takes: the warm ones less, ground, lines and
 * ideas alike, so their steps stay those of every other colour. */
const darkScale = (s: Swatch, dark: boolean) => (dark && warm(s.light.dot) ? GROUND_DARK_WARM / GROUND_DARK : 1);
export function groundOf(s: Swatch | null, dark: boolean): string | null {
  if (!s) return null;
  const pct = !dark ? GROUND_LIGHT : warm(s.light.dot) ? GROUND_DARK_WARM : GROUND_DARK;
  return `color-mix(in srgb, ${s.light.dot} ${pct}%, var(--card-plain))`;
}

/** The lines and folded corner of a card in a card colour: its colour a little stronger than the
 * ground, as a plain card's lines are to it. */
export function groundRuleOf(s: Swatch, dark: boolean): string {
  return `color-mix(in srgb, ${s.light.dot} ${Math.round((dark ? 30 : 28) * darkScale(s, dark))}%, var(--card-plain))`;
}

/** A card in a card colour, whole: its ground, its lines and folded corners, its ideas' slip (in
 * light paler than the card, in dark lighter: either way apart from it, and in its colour, never
 * the dot's laid over it) and its ideas' words (that colour's own ink). */
export interface GroundLook {
  ground: string;
  rule: string;
  ideas: string;
  ink: string;
}
export function groundLook(s: Swatch | null, dark: boolean): GroundLook | null {
  if (!s) return null;
  return {
    ground: groundOf(s, dark)!,
    rule: groundRuleOf(s, dark),
    ideas: `color-mix(in srgb, ${s.light.dot} ${Math.round((dark ? 20 : 7) * darkScale(s, dark))}%, var(--card-plain))`,
    ink: (dark ? s.dark : s.light).ink,
  };
}

/** A note's card ground as CSS, or null (`groundOf` of its `ground`). */
export const groundFor = (n: Pick<Note, "ground">, custom: CustomColour[], dark: boolean) => groundOf(groundSwatch(n.ground, custom), dark);

/** Colours given to new notes in turn (not Paper). */
export const rotation = ["Butter", "Sage", "Rose", "Sky", "Lilac", "Peach", "Ocean", "Sand", "Stone"];

// ---- A note's dot as a page (NoteCard): read at a glance on its card ----
/** The cards' own colours (app.css `--card-plain`), and antique paper's (`--antique`, where its title is). */
export const CARD_LIGHT = "#fffefb";
export const CARD_DARK = "#201f24";
const ANTIQUE_LIGHT = "#f3e7cb";
const ANTIQUE_DARK = "#24211b";

type Rgb = [number, number, number];
const linear = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const light = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
/** How far apart two colours are to the eye (WCAG: 1 to 21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [light(hexToRgb(a)), light(hexToRgb(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function toOklch(rgb: Rgb): [number, number, number] {
  const [r, g, b] = rgb.map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), Math.atan2(y, x)];
}
function fromOklch(L: number, C: number, h: number): Rgb {
  const [a, b] = [C * Math.cos(h), C * Math.sin(h)];
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => gamma(Math.max(0, v))) as Rgb;
}
const hex = (c: Rgb) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
/** `dot`, or, less than 3 to 1 on `on`, the same hue deeper (on a dark card, lighter) until it is. */
export function readable(dot: string, on: string): string {
  if (contrast(dot, on) >= 3) return dot;
  const [L, C, h] = toOklch(hexToRgb(dot));
  const way = light(hexToRgb(on)) > 0.18 ? -0.005 : 0.005;
  for (let l = L + way; l > 0 && l < 1; l += way) {
    // (As strong a colour as there is at that depth.)
    let c = C;
    while (c > 0 && fromOklch(l, c, h).some((v) => v > 255.5)) c -= 0.002;
    const deep = hex(fromOklch(l, Math.max(0, c), h));
    if (contrast(deep, on) >= 3) return deep;
  }
  return way < 0 ? "#000000" : "#ffffff";
}
/** The colour of a note's dot once it is a page, on its card: plain, antique, or in a card colour. */
export function markTone(dot: string, ground: Swatch | null, dark: boolean, antique = false): string {
  const plain = hexToRgb(dark ? CARD_DARK : CARD_LIGHT);
  let on = antique ? (dark ? ANTIQUE_DARK : ANTIQUE_LIGHT) : dark ? CARD_DARK : CARD_LIGHT;
  if (ground) {
    const pct = (!dark ? GROUND_LIGHT : warm(ground.light.dot) ? GROUND_DARK_WARM : GROUND_DARK) / 100;
    on = hex(hexToRgb(ground.light.dot).map((v, i) => v * pct + plain[i] * (1 - pct)) as Rgb);
  }
  return readable(dot, on);
}
