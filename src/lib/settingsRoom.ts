// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings opens laying out only what shows: a section out of sight is neither laid out nor
// painted until it nears (`content-visibility: auto` in Settings.svelte; Keyboard alone is 3 800 px
// of rows in a docked panel). Until a section has been drawn, the page still needs its height, so
// the scroll, a jump to a section and the path's scroll-spy land where they would: the height it
// had the last time Settings showed it at this width and in this language, else a guess from its
// usual heights. (Once drawn, the page keeps its real height itself: `contain-intrinsic-size:
// auto`.) Smooth round S12.

/** Each section's usual height (px) in a window 380 (floating), 420 (docked), 560, 760 and 1000+
 * px wide, in English and in French (its words are longer: up to a tenth taller), with the
 * sample's backups, as the built app draws it. Only a first guess: corrected as soon as it
 * shows. (Measured again in both languages for covers fix M1: a guess too short left End short
 * of the end; The Wall and Help again for the Wall's own tour, its row in each, and Help once more
 * for the room round its two tours' rows, 1.5.1 audit B8; Archive for its Trash line, the Trash's
 * fix round.) */
const GUESS: Record<"en" | "fr", Record<string, [number, number, number, number, number]>> = {
  en: {
    Appearance: [332, 332, 289, 247, 247],
    Updates: [255, 255, 202, 197, 197],
    Window: [310, 430, 272, 254, 254],
    Notes: [298, 298, 229, 196, 181],
    Archive: [176, 161, 161, 151, 151],
    Calendar: [397, 392, 372, 357, 357],
    "The Wall": [353, 333, 318, 313, 313],
    "My day": [177, 177, 159, 141, 141],
    Screen: [297, 297, 254, 254, 254],
    "Work hours": [107, 107, 107, 107, 107],
    Reminders: [391, 373, 373, 337, 337],
    Keyboard: [3840, 3737, 2384, 2255, 2223],
    Backups: [238, 238, 233, 215, 215],
    Start: [112, 112, 107, 107, 107],
    Help: [1975, 1960, 1244, 1169, 1169],
    About: [338, 320, 269, 251, 243],
  },
  fr: {
    Appearance: [350, 332, 289, 247, 247],
    Updates: [302, 255, 217, 202, 202],
    Window: [328, 473, 289, 272, 272],
    Notes: [298, 298, 244, 196, 196],
    Archive: [206, 176, 161, 151, 151],
    Calendar: [397, 397, 372, 357, 357],
    "The Wall": [368, 353, 333, 313, 313],
    "My day": [195, 177, 159, 141, 141],
    Screen: [297, 297, 254, 254, 254],
    "Work hours": [107, 107, 107, 107, 107],
    Reminders: [414, 391, 373, 337, 337],
    Keyboard: [3936, 3835, 2510, 2271, 2231],
    Backups: [256, 238, 233, 215, 215],
    Start: [112, 112, 112, 107, 107],
    Help: [1990, 1990, 1444, 1184, 1169],
    About: [389, 338, 287, 269, 269],
  },
};
const WIDTHS = [380, 420, 560, 760, 1000] as const;
/** A section not in the table (a new one): a plain guess. */
const PLAIN = 240;

/** The usual height of `key` in a window `width` px wide, in `lang` (between the table's widths:
 * in proportion; another language: as French, the longer). */
export function guessRoom(key: string, width: number, lang = "en"): number {
  const g = GUESS[lang === "en" ? "en" : "fr"][key];
  if (!g) return PLAIN;
  const last = WIDTHS.length - 1;
  const w = Math.min(WIDTHS[last], Math.max(WIDTHS[0], width));
  let i = 0;
  while (i < last - 1 && w > WIDTHS[i + 1]) i++;
  const p = (w - WIDTHS[i]) / (WIDTHS[i + 1] - WIDTHS[i]);
  return Math.round(g[i] + (g[i + 1] - g[i]) * p);
}

/** Heights seen this session, by section, width and language. */
const seen = new Map<string, number>();
const at = (key: string, width: number, lang: string) => `${key}|${Math.round(width)}|${lang}`;

/** The height to keep for `key` while it isn't drawn: as last seen here, else the guess. */
export function room(key: string, width: number, lang: string): number {
  return seen.get(at(key, width, lang)) ?? guessRoom(key, width, lang);
}

/** A section's height as the page gives it (a hidden one, 0 while a search sets it aside, is
 * not a height). */
export function sawRoom(key: string, width: number, lang: string, h: number) {
  if (!(h >= 20)) return;
  seen.set(at(key, width, lang), Math.round(h));
}

/** The sections Settings makes as it opens (the rest a frame or so later, out of sight): from
 * the one it opens on (else the first), as many as fill a window `height` px tall, their
 * heights as kept or guessed, with a little to spare (a guess a little too tall). Covers fix M2. */
export function firstSections<K extends string>(keys: readonly K[], at: K | null, width: number, lang: string, height: number): K[] {
  const from = Math.max(0, at ? keys.indexOf(at) : 0);
  const out: K[] = [];
  let h = 0;
  for (let i = from; i < keys.length && h < height + SPARE; i++) {
    out.push(keys[i]);
    h += room(keys[i], width, lang);
  }
  return out;
}
/** (What a guess may be short by.) */
const SPARE = 160;

/** Whether Settings is held at its end after a scroll from `last` to `top` (of a page `height`
 * tall in a window `client` tall), `on` before: a scroll that went *down* to the very bottom
 * holds it (a scrollbar drag, the wheel). A smooth scroll that starts at the end moves only a
 * pixel or two in its first frame: still "at the bottom", but on its way up, so it doesn't turn
 * the hold back on (F1 › Help, "See them", the "Settings" crumb were pulled back to the end).
 * End holds it, a scroll the page starts itself, a press, a scroll up or another key let it go
 * (Settings.svelte). Break fix, covers M1. */
export function holdsEnd(on: boolean, last: number, top: number, height: number, client: number): boolean {
  return on || (top > last && top + client >= height - 2);
}

/** What the hold at the end needs of Settings' page (its sheet). */
export interface Scroller {
  scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  scrollTo(o: ScrollToOptions): void;
}
/** Settings kept at its end (covers M1, break fix M1): held by End (`on = true`) or by a scroll
 * that went down to the very bottom (`holdsEnd`), let go (`on = false`) by a scroll up, a press,
 * another key and any scroll the page starts itself. While held, the sections drawn there for the
 * first time take their real height and the page stays at its end, never left short of it.
 * (Apart from the page, so a test can play a scroll on a page of its own.) */
export class EndHold {
  on = false;
  /** Where the last scroll left the page. */
  private last = 0;
  /** A scroll on its way (until `settled`). */
  private scrolling = false;
  private short(el: Scroller) {
    return el.scrollTop < el.scrollHeight - el.clientHeight - 2;
  }
  /** A scroll (the page's `scroll` event): held if it went down to the very bottom. */
  scrolled(el: Scroller) {
    this.on = holdsEnd(this.on, this.last, el.scrollTop, el.scrollHeight, el.clientHeight);
    this.last = el.scrollTop;
  }
  /** A scroll is on its way. */
  moving() {
    this.scrolling = true;
  }
  /** A section took its real height: held and short of the end, the page is put back at its end
   * (at once; on a glide still under way, once it stops: `settled`). Whether it was held there. */
  grew(el: Scroller): boolean {
    if (!this.on || !this.short(el)) return false;
    if (!this.scrolling) el.scrollTop = el.scrollHeight;
    return true;
  }
  /** The scroll stopped: held and short of the end (End's glide, sections grown under it), it
   * glides on to the real end. */
  settled(el: Scroller, smooth: boolean) {
    this.scrolling = false;
    if (this.on && this.short(el)) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }
}

/** Settings' kept sections (`.kept`, drawn for good) wholly out of sight and not holding the
 * keyboard, given back to `auto` before a language switch writes the new words or the window's
 * width changes: each keeps its height as last drawn (`contain-intrinsic-size: auto`), so what is
 * laid out anew is only what shows, not all fifteen (a switch to English from Settings went from
 * ~83 to ~117 ms at a slow CPU once every section was kept). The page drawn whole (`.whole`, for a
 * search or a smooth way to a section, over by then) goes back to drawing what shows. Kept again
 * in calm moments (Settings.svelte). Whether any was given back. Fixes 2, covers L1. */
export function setAside(sheet: ParentNode & { classList: DOMTokenList }, inSight: ReadonlySet<Element>, focus: Element | null): boolean {
  sheet.classList.remove("whole");
  let any = false;
  for (const sec of sheet.querySelectorAll<HTMLElement>("section.kept")) {
    if (inSight.has(sec) || (focus && sec.contains(focus))) continue;
    sec.classList.remove("kept");
    any = true;
  }
  return any;
}

/** Tests only. */
export function forgetRooms() {
  seen.clear();
}
