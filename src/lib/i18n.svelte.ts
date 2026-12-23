// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The app's words in English and French. A string is written in English where it is used,
// `t("Done")`, and that English is its key: the French dictionary (./i18n/fr.ts) must have every
// key used, so a missing translation is a type error. Plurals: an entry can be { one, other },
// picked by `n` ("{n} task" → "1 tâche", "3 tâches"); English plurals live in ./i18n/en.ts.
// Placeholders: "{name}". The language follows the setting (Follow Windows · English ·
// Français) and is reactive: anything that calls t() in a template or $derived updates live.
import { fr } from "./i18n/fr";
import { en } from "./i18n/en";
import { calmMoment } from "./calm";
import { isUnreachable } from "./shield";

export type Lang = "en" | "fr";
export type LangChoice = "system" | Lang;
export type Key = keyof typeof fr;
export interface Plural {
  one: string;
  other: string;
}
export type Entry = string | Plural;
type Params = Record<string, string | number>;

/** French typography: a non-breaking space before : and », after «; a thin one before ; ? !. And the names
 * that must never break: « À trier » (the Inbox), « menu ⋯ ». */
export function frType(s: string): string {
  // (« first: a key quoted on its own, « ! », keeps its quotes' spaces, never a thin one.)
  return s
    .replace(/À trier/g, "À trier")
    .replace(/menu ⋯/g, "menu ⋯")
    .replace(/« /g, "« ")
    .replace(/ :/g, " :")
    .replace(/ ([;?!])/g, " $1")
    .replace(/ »/g, " »");
}

class Lingo {
  /** What Settings says. */
  choice = $state<LangChoice>("system");
  /** What Windows speaks. */
  system = $state<Lang>(guessSystem());
  lang = $derived<Lang>(this.choice === "system" ? this.system : this.choice);
  /** For Intl: dates, numbers, plurals. */
  locale = $derived(this.lang === "fr" ? "fr-FR" : "en-GB");
  /** Times show on a 12-hour clock ("3:00 PM"), in either language: Settings › Appearance ›
   * Clock (`isHour12`; the 24-hour clock until chosen). Rust keeps the same (clock.rs), for the
   * notifications and the other window. */
  hour12 = $state(false);
}
export const i18n = new Lingo();

/** The clock setting ("12" or "24") read as "a 12-hour clock?": anything else, nothing saved
 * included (every install from before the setting), is the 24-hour clock. As clock.rs reads it. */
export function isHour12(v: unknown): boolean {
  return v === "12";
}

function guessSystem(): Lang {
  // Unit tests speak English whatever this computer speaks (they set French themselves).
  if ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITEST) return "en";
  const langs = typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  return /^fr\b/i.test(langs[0] ?? "") ? "fr" : "en";
}

export function readChoice(v: unknown): LangChoice {
  return v === "en" || v === "fr" ? v : "system";
}

const frCache = new Map<string, Entry>();
function french(key: Key): Entry {
  let e = frCache.get(key);
  if (e === undefined) {
    const raw = fr[key] as Entry;
    e = typeof raw === "string" ? frType(raw) : { one: frType(raw.one), other: frType(raw.other) };
    frCache.set(key, e);
  }
  return e;
}

const rules = new Map<string, Intl.PluralRules>();
function plural(lang: Lang, n: number): "one" | "other" {
  let r = rules.get(lang);
  if (!r) rules.set(lang, (r = new Intl.PluralRules(lang === "fr" ? "fr-FR" : "en-GB")));
  return r.select(n) === "one" ? "one" : "other";
}

function fill(s: string, p?: Params): string {
  if (!p) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));
}

/** Words on screen that may outlive a language switch (a toast, a status line): a function
 * gives them again in the language of the moment. */
export type Words = string | (() => string);
export const words = (w: Words): string => (typeof w === "function" ? w() : w);

/** The words for `key` in the current language, placeholders filled. */
export function t(key: Key, params?: Params): string {
  return tIn(i18n.lang, key, params);
}

/** The words for `key` in a given language (tests, the language picker's own names). */
export function tIn(lang: Lang, key: Key, params?: Params): string {
  const e: Entry = lang === "fr" ? french(key) : (en[key] ?? key);
  if (typeof e === "string") return fill(e, params);
  const n = Number(params?.n ?? 0);
  return fill(plural(lang, n) === "one" ? e.one : e.other, params);
}

/** A string that may or may not be one of ours (our style names, a note called "Inbox"): ours
 * are translated, anything else (the person's own names) stays as written. */
export function tMaybe(s: string): string {
  if (i18n.lang === "en" || !(s in fr)) return s;
  return t(s as Key);
}
export function isKey(s: string): s is Key {
  return s in fr;
}

// ---- Keys on the keyboard, as Windows names them in each language ----

const FR_KEYS: Record<string, string> = {
  Shift: "Maj",
  Esc: "Échap",
  Escape: "Échap",
  Enter: "Entrée",
  Delete: "Suppr",
  Del: "Suppr",
  Backspace: "Retour arrière",
  Space: "Espace",
  "Page Up": "Pg préc",
  "Page Down": "Pg suiv",
  PageUp: "Pg préc",
  PageDown: "Pg suiv",
  Home: "Début",
  End: "Fin",
  Up: "Haut",
  Down: "Bas",
  Left: "Gauche",
  Right: "Droite",
  Insert: "Inser",
  Comma: ",",
  "Mouse back": "Bouton Précédent",
  Wheel: "Molette",
  Drag: "Glisser",
  click: "clic",
  "Mouse forward": "Bouton Suivant",
};

/** One key's name ("Shift" → "Maj" in French). */
export function keyName(k: string): string {
  if (i18n.lang !== "fr") return k === "Comma" ? "," : k;
  return FR_KEYS[k] ?? k;
}

/** A shortcut as written ("Ctrl+Shift+Space") in the current language ("Ctrl+Maj+Espace"). */
export function keysText(accel: string): string {
  if (i18n.lang !== "fr") return accel.replace(/\+Comma$/, "+,");
  // Keep "Ctrl++" (the + key) whole.
  const parts = accel.split(/\+(?!$)/);
  return parts.map((p) => keyName(p.trim())).join("+");
}

// ---- Dates and times ----

const fmts = new Map<string, Intl.DateTimeFormat>();
/** A cached Intl.DateTimeFormat for the current language, for dates (times: `clockTime`). */
export function dateFmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return makeDateFmt(i18n.locale, opts);
}
function makeDateFmt(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const id = `${locale}|${JSON.stringify(opts)}`;
  let f = fmts.get(id);
  if (!f) fmts.set(id, (f = new Intl.DateTimeFormat(locale, { hourCycle: "h23", ...opts })));
  return f;
}

/** A time as shown: "15:00", or "3:00 PM" on the 12-hour clock (the same in French: the language
 * is the app's, the clock is the Clock setting's). The space before AM/PM never breaks. */
export function clockTime(h: number, m: number): string {
  const mm = String(m).padStart(2, "0");
  if (!i18n.hour12) return `${String(h).padStart(2, "0")}:${mm}`;
  return `${h % 12 || 12}:${mm}\u00a0${h < 12 ? "AM" : "PM"}`;
}

/** An hour on the drag ruler: "14" in English, « 14h » in French, or "2 PM" on a 12-hour clock. */
export function hourMark(h: number): string {
  if (i18n.hour12) return `${h % 12 || 12}\u00a0${h < 12 ? "AM" : "PM"}`;
  return i18n.lang === "fr" ? `${h}h` : String(h);
}

/** A day and its time: "Thu 19 Nov, 15:05" (long: "Thursday 19 November at 15:05"); French
 * « jeu. 19 nov., 15:05 », « jeudi 19 novembre à 15:05 ». */
export function dateAndTime(d: Date, long = false): string {
  const day = dateFmt(long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" }).format(d);
  const time = clockTime(d.getHours(), d.getMinutes());
  return long ? `${day} ${i18n.lang === "fr" ? "à" : "at"} ${time}` : `${day}, ${time}`;
}

/** "Thu" / "jeu." */
export const weekdayShort = (d: Date) => dateFmt({ weekday: "short" }).format(d);
/** "Thursday" / "jeudi" */
export const weekdayLong = (d: Date) => dateFmt({ weekday: "long" }).format(d);
/** "Nov" / "nov." */
export const monthShort = (d: Date) => dateFmt({ month: "short" }).format(d);
/** "19 Nov" / "19 nov." */
export const dayMonth = (d: Date) => dateFmt({ day: "numeric", month: "short" }).format(d);
/** "19 Nov 2025" / "19 nov. 2025" */
export const dayMonthYear = (d: Date) => dateFmt({ day: "numeric", month: "short", year: "numeric" }).format(d);
/** "19 November" / "19 novembre" */
export const dayMonthLong = (d: Date) => dateFmt({ day: "numeric", month: "long" }).format(d);

/** A weekday by number (0 = Sunday): "Mon" / "lun.", or whole: "Monday" / "lundi". */
export function dayName(i: number, long = false): string {
  const d = new Date(2023, 0, 1 + i);
  return long ? weekdayLong(d) : weekdayShort(d);
}

const numFmts = new Map<string, Intl.NumberFormat>();
/** A number the way the language writes it ("1.5" / "1,5"). (Its formatter made once per language
 * and digits, as `dateFmt`'s: a Month of repeats asks for hundreds. Calendar fix F3.) */
export function num(n: number, digits = 0): string {
  return makeNumFmt(i18n.locale, digits).format(n);
}
function makeNumFmt(locale: string, digits: number): Intl.NumberFormat {
  const id = `${locale}|${digits}`;
  let f = numFmts.get(id);
  if (!f) numFmts.set(id, (f = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f;
}

/** A file size: "820 KB", "1.4 MB" / "820 Ko", "1,4 Mo". */
export function fileSize(b: number): string {
  const fr = i18n.lang === "fr";
  return b > 1_048_576 ? `${num(b / 1_048_576, 1)} ${fr ? "Mo" : "MB"}` : `${Math.max(1, Math.round(b / 1024))} ${fr ? "Ko" : "KB"}`;
}

/** A capital first letter ("jeudi" → "Jeudi") for the start of a line. */
export const cap = (s: string) => (s ? s.charAt(0).toLocaleUpperCase(i18n.locale) + s.slice(1) : s);

/** "3rd" / "3e". */
export function ordinal(n: number): string {
  if (i18n.lang === "fr") return n === 1 ? "1er" : `${n}e`;
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}

/** "10 min", "1 h", "1 h 30" (French) / "10 min", "1 h", "1 h 30 min" (English). */
export function duration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!r) return `${h} h`;
  return i18n.lang === "fr" ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h ${r} min`;
}

/** A sentence around a mark ("Empty. Type {tag} above…") as [before, after], to put something
 * styled in the middle. */
export function around(s: string, mark: string): [string, string] {
  const i = s.indexOf(mark);
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + mark.length)];
}

const listFmts = new Map<string, Intl.ListFormat>();
/** A list joined the way each language does ("a, b and c" / "a, b et c"). (One formatter per
 * language, kept: every repeat's label asks for one. Calendar fix F3.) */
export function list(items: string[]): string {
  let f = listFmts.get(i18n.locale);
  if (!f) listFmts.set(i18n.locale, (f = new Intl.ListFormat(i18n.locale, { type: "conjunction" })));
  return f.format(items);
}

/** A window without the board (the quick dump bar): its language as the setting says, and again
 * whenever the setting changes. */
export function followLanguage(b: {
  languageNow(): Promise<{ choice: string; system: Lang; hour12?: boolean }>;
  onEvent(name: "language", cb: (payload: unknown) => void): void;
}) {
  const ask = () =>
    b.languageNow().then((l) => {
      i18n.system = l.system;
      i18n.choice = readChoice(l.choice);
      i18n.hour12 = !!l.hour12;
      document.documentElement.lang = i18n.lang;
    });
  b.onEvent("language", () => void ask().catch(() => {}));
  void ask().catch(() => {});
}

// ---- Switching, live and smooth ----

/** The words on screen fade out, change, and fade back in: the old and the new words are never
 * both showing (only the text fades; cards, colours and the board stay as they are). Only what
 * can be seen fades: `scope` (the view the switch is made in, which covers the rest) and what
 * floats over it (`data-lang-fade`: a toast, the tooltip). Fading the whole page restyled every
 * element of it each frame. */
export function switchLanguage(choice: LangChoice, apply: () => void | Promise<void> = () => {}, scope?: Element | null): Promise<void> {
  // One after the other: a second pick while the first still fades (a quick Space, Enter again)
  // waits for it, so neither cuts the other's fade short or tidies up under it, and the last
  // pick is the one that stays.
  asked = choice;
  const run = switching.then(() => switchNow(choice, apply, scope));
  switching = run.catch(() => {});
  void switching.then(() => {
    if (asked === choice) asked = null;
  });
  return run;
}
let switching: Promise<void> = Promise.resolve();
let asked: LangChoice | null = null;

/** The language last picked while a switch is still under way (null when none is): what a new
 * pick is compared with, since the setting changes only once the words have faded out. */
export function askedLanguage(): LangChoice | null {
  return asked;
}

async function switchNow(choice: LangChoice, apply: () => void | Promise<void>, scope?: Element | null) {
  const before = i18n.lang;
  const nextLang: Lang = choice === "system" ? i18n.system : choice;
  if (before === nextLang || typeof document === "undefined") {
    i18n.choice = choice;
    await apply();
    return;
  }
  const root = document.documentElement;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const parts = [...new Set<Element>([scope ?? document.body, ...document.querySelectorAll("[data-lang-fade]")])];
  // (While the words fade out the page has nothing else to do: the new language's typography and
  // formats are made then, a few at a time, instead of in the switch.)
  const warming = warmLanguage(nextLang);
  await fadeWords(parts, "out", reduced ? 60 : 120);
  warming.stop();
  // What the view covers (`data-lang-later`: the board) takes its new words now, but is laid out
  // again only once the new words have faded in: the whole board laid out anew made a pause
  // between the fade out and the fade in. (Held at its size meanwhile, so nothing moves; let go
  // at once if the view starts to close.)
  const held = scope ? [...document.querySelectorAll<HTMLElement>("[data-lang-later]")].filter((el) => !scope.contains(el)) : [];
  // (Held at its own content's size: the board's has room under its notes (padding), and a hold
  // at its outer size grew it by that room, which woke the board's size watch: it measured the
  // held board, laying all of it out in the middle of the switch (~100 ms on a big board).
  // Smooth round G8.)
  const sizes = held.map(innerSize);
  // (And each note in it, its size now, read while it is still laid out, and the lines of each
  // note that is drawn (never one skipped as far out of sight: reading in it would lay it out):
  // let go a few at a time later, `letGo`.)
  const pieces = held.flatMap((el) => [...el.querySelectorAll<HTMLElement>("[data-measure]")]);
  // (A part the last switch still holds: the size it was held at, never read in it.)
  const pieceSizes = pieces.map((p) => heldSize(p) ?? innerSize(p));
  const lines = pieces.map((p) => linesOf(p));
  const lineSizes = lines.map((ls) => ls.map((l) => heldSize(l) ?? innerSize(l)));
  // (A switch made while the last one's board is still being let go takes it over: what the last
  // one still held is let go now, in this task, under this one's hold (nothing laid out), and its
  // let-go no longer runs. Before the hold: the last one lets go of the board too.)
  if (held.length) {
    unfinished?.();
    unfinished = null;
  }
  held.forEach((el, i) => {
    el.style.containIntrinsicSize = `${sizes[i][0]}px ${sizes[i][1]}px`;
    el.style.contentVisibility = "hidden";
  });
  const hold = held.length ? ++holds : holds;
  let done = false;
  /** Each part held for the let-go, to let go of whatever happens. */
  let touched: HTMLElement[] = [];
  const free = (el: HTMLElement) => void (el.style.contentVisibility = el.style.containIntrinsicSize = el.style.contain = "");
  /** Not let go yet (a part let go as the view left is never laid out again for nothing). */
  const stillHeld = (el: HTMLElement) => !!(el.style.contentVisibility || el.style.containIntrinsicSize || el.style.contain);
  const holdAt = (el: HTMLElement, [w, h]: [number, number]) => {
    el.style.containIntrinsicSize = `${w}px ${h}px`;
    el.style.contentVisibility = "hidden";
    touched.push(el);
  };
  /** All of it at once (the view leaving: the board must be whole as it shows). */
  const letGoAll = () => {
    done = true;
    held.forEach(free);
    touched.forEach(free);
    touched = [];
    if (unfinished === letGoAll) unfinished = null;
  };
  if (held.length) unfinished = letGoAll;
  /** Each note held for the let-go, its lines held with it, and what is left to do for it. */
  let queue: { el: HTMLElement; mine: HTMLElement[]; jobs: (() => void)[] }[] = [];
  /** The let-go has started (its notes held, the board let go). */
  let started = false;
  /** The view has left: the board shows (`leave`). */
  let shown = false;
  /** The new words are written: what is laid out now is laid out in them. */
  let wordsIn = false;
  /** Each note held at its size, its lines with it, and what is left to do for each: laid out in
   * its new words with its lines still held (its size kept, so the board doesn't place its notes
   * again; not once the board shows: `leave`), each of its lines, and the note let go at its new
   * size. Then the board itself let go (laying out the board only). */
  const start = () => {
    started = true;
    pieces.forEach((el, i) => {
      if (!el.isConnected) return;
      holdAt(el, pieceSizes[i]);
      const mine = lines[i].filter((l, j) => l.isConnected && (holdAt(l, lineSizes[i][j]), true));
      const jobs: (() => void)[] = [];
      if (mine.length) {
        jobs.push(() => {
          if (shown) return;
          settle(el, () => {
            el.style.contentVisibility = "";
            el.style.contain = "size";
          });
        });
        for (const l of mine) jobs.push(() => void (stillHeld(l) && settle(l, () => free(l))));
      }
      jobs.push(() => void (stillHeld(el) && settle(el, () => free(el))));
      queue.push({ el, mine, jobs });
    });
    held.forEach(free);
    requestAnimationFrame(step);
  };
  /** A few at a time, as many as fit in `SLICE_MS` a frame. */
  const step = () => {
    if (done || hold !== holds) return;
    // (The view left before the new words were written: they're laid out in those.)
    if (!wordsIn) return void requestAnimationFrame(step);
    const end = performance.now() + SLICE_MS;
    do {
      while (queue.length && !queue[0].jobs.length) queue.shift();
      const job = queue[0]?.jobs.shift();
      if (!job) {
        done = true;
        touched = [];
        if (unfinished === letGoAll) unfinished = null;
        return;
      }
      job();
    } while (performance.now() < end);
    requestAnimationFrame(step);
  };
  /** In a calm moment, the view still open: the let-go (`start`), out of sight under the view. All
   * at once, a big board at 1440 px took one 350–450 ms piece at a slow CPU; a note at a time, a
   * note of 50 lines still took 80–150 ms (smooth round G9). */
  const letGo = () => {
    if (done || started) return;
    start();
  };
  /** The view leaving: the board must be whole as it shows, but only what can be seen is laid out
   * at once: the board, each note in sight or above it, and the lines of those in sight or above.
   * Each note below, and each line below the window, keeps its size, `auto` (drawn by the browser
   * as it nears the view), and the let-go goes on for them, a few at a time. (The board keeps its
   * columns once a note has changed height: a note below the window moves only those under it; a
   * line, only the lines under it and the notes under its note.) All at once, as the view left a
   * big board at 1440 px took one ~190 ms frame at a slow CPU. Smoothness round, last fixes. */
  const leave = () => {
    if (done) return;
    shown = true;
    if (!started) start();
    // (Where each note is: the board laid out with each of them held, nothing inside them.)
    const bottom = window.innerHeight;
    const near = new Set(queue.filter((p) => p.el.isConnected && p.el.getBoundingClientRect().top < bottom));
    for (const p of queue) {
      if (near.has(p)) free(p.el);
      else {
        p.el.style.contain = "";
        p.el.style.contentVisibility = "auto";
      }
    }
    // In a note in sight, the same for each of its lines (a tall note reaches far below the
    // window: its lines down there keep their size, let go after): where each one is, the note
    // laid out with its lines still held.
    const tops = [...near].map((p) => p.mine.map((l) => (l.isConnected && l.style.contentVisibility ? l.getBoundingClientRect().top : null)));
    [...near].forEach((p, i) =>
      p.mine.forEach((l, j) => {
        const top = tops[i][j];
        if (top != null && top < bottom) free(l);
      }),
    );
    for (const p of queue) for (const l of p.mine) if (l.style.contentVisibility === "hidden") l.style.contentVisibility = "auto";
  };
  if (held.length && scope) {
    const watch = () => {
      if (done || shown || hold !== holds) return;
      // (The view going: on its way out it is `data-leaving` rather than inert, lib/shield.ts.)
      if (!scope.isConnected || isUnreachable(scope)) leave();
      else requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  }
  // (What would take its new words for nothing gives them up first, each in a task and a frame of
  // its own: the warm, closed Calendar, made again in a calm moment. Smooth round G9.)
  // (One that fails gives nothing up: the switch goes on. And whatever stops the switch before the
  // new words are in lets the board go and shows the words again: the board stayed held, and its
  // let-go asked for a frame forever. Breakage fix round, looks L7.)
  try {
    for (const fn of [...asides]) {
      await nextTask();
      let gave = false;
      try {
        gave = fn();
      } catch (e) {
        console.error(e);
      }
      if (gave) await frame();
    }
    // (The new words written in a task of their own, the page laid out in them in the next frame,
    // then what reads the setting: shorter pieces with frames between them while no words show,
    // not one long one.)
    await nextTask();
    i18n.choice = choice;
    root.lang = nextLang;
  } catch (e) {
    letGoAll();
    await fadeWords(parts, "in", reduced ? 80 : 200);
    throw e;
  } finally {
    wordsIn = true;
  }
  await frame();
  await nextTask();
  await apply();
  // Two frames: Svelte has written the new words and the browser has laid them out.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // What isn't drawn by Svelte (the tooltip showing now) takes its new words too.
  window.dispatchEvent(new Event("dobo-language"));
  await fadeWords(parts, "in", reduced ? 80 : 200);
  // (The board held meanwhile is laid out with its new words in a calm moment after the words
  // have faded in: never in the same moment as the fade's own tidying, nor while you go on in the
  // view (on a big board that layout is the longest piece of the switch: smooth round S6 c). Not
  // waited for: a next pick never waits for it. At once if the view starts to close: the watch.)
  if (!held.length) return;
  void calmMoment(() => hold !== holds || done || started, LET_GO_ROOM).then(() => hold === holds && letGo());
}
/** What a switch asks of the page once the old words are out, before the new ones are written:
 * `fn` gives up what would take the new words for nothing (out of sight, made again later) and
 * says whether it did (true: a frame is given to it). Returns the way to stop asking. (The warm,
 * closed Calendar's ~370 lines were a third of the one long piece of a switch: App.svelte.) */
export function beforeNewWords(fn: () => boolean): () => void {
  asides.add(fn);
  return () => void asides.delete(fn);
}
const asides = new Set<() => boolean>();
/** `el` is in a part of the page a language switch holds (`data-lang-later`, not drawn until it
 * is let go): reading its place would lay all of it out. */
export function heldForLanguage(el: Element): boolean {
  return !!el.closest<HTMLElement>("[data-lang-later]")?.style.contentVisibility;
}
/** The switches made so far: the last one's hold is the one let go. */
let holds = 0;
/** The spare time a calm moment needs to lay the held board out in (ms). */
const LET_GO_ROOM = 12;
/** The time a frame gives the let-go's pieces (ms, laid out included): a few lines of a note. */
const SLICE_MS = 8;
/** A line of a note (its top level: a step is in its task's line). */
const LINE = "[data-line]";
/** The last switch's let-go, while it still holds parts of the board. */
let unfinished: (() => void) | null = null;
/** No switch under way and nothing of the last one's still held: work kept for a calm moment
 * (App: the Calendar made again) waits for this, never landing in the frames of the let-go. */
export function languageAtRest(): boolean {
  return asked === null && unfinished === null;
}
/** `el` changed by `change`, then laid out now (in this frame's slice, counted in its time). */
function settle(el: HTMLElement, change: () => void) {
  change();
  if (el.isConnected) void el.offsetHeight;
}
/** `el` laid out now: not in a part held or skipped as far out of sight (reading in it would
 * lay that part out). */
function laidOut(el: HTMLElement): boolean {
  const kid = el.firstElementChild;
  return !kid || typeof kid.checkVisibility !== "function" || kid.checkVisibility({ contentVisibilityAuto: true } as CheckVisibilityOptions);
}
/** The lines of note `p` that can be held at a size known without laying anything out: all of
 * them if it is laid out; in a note the last switch still holds whole, those it held too (their
 * held size); none in a note skipped far out of sight. */
function linesOf(p: HTMLElement): HTMLElement[] {
  const shut = !!p.style.contentVisibility;
  if (!shut && !laidOut(p)) return [];
  const all = [...p.querySelectorAll<HTMLElement>(LINE)].filter((l) => !l.parentElement?.closest(LINE));
  return shut ? all.filter((l) => heldSize(l)) : all;
}
/** The size `el` is held at by a let-go still under way (null: not held). */
function heldSize(el: HTMLElement): [number, number] | null {
  const m = /^([\d.]+)px ([\d.]+)px$/.exec(el.style.containIntrinsicSize ?? "");
  return m ? [+m[1], +m[2]] : null;
}

// ---- The fades: the words in sight, each on its own (smooth round S6 d, fixer G8) ----

/** The words of `parts` fade out (then stay clear: `lang-off`, inherited) or back in. Only the
 * elements with words of their own in sight fade, each its own text colour to clear and back
 * (`data-lang-w`: `--lang-w`, not inherited, animated on each; app.css), never their borders,
 * icons or grounds: a fade of one inherited value on the whole view restyled each of its ~700
 * elements at every frame (20–40 ms a frame at a slow CPU). The rest of the view goes clear, or
 * back, at once, out of sight. Ease-in-out, as before. */
async function fadeWords(parts: Element[], dir: "out" | "in", ms: number) {
  const words = wordsInSight(parts);
  const [from, to] = dir === "out" ? [1, 0] : [0, 1];
  const fades = words.map((el) => {
    el.setAttribute("data-lang-w", "");
    // (A field's hint too: `--lang-p`, app.css.)
    const field = el.matches("input, textarea");
    const frames = [field ? { "--lang-w": from, "--lang-p": from } : { "--lang-w": from }, field ? { "--lang-w": to, "--lang-p": to } : { "--lang-w": to }];
    return el.animate(frames as Keyframe[], { duration: ms, easing: "ease-in-out", fill: "both" });
  });
  const done = () => {
    for (const a of fades) a.cancel();
    for (const el of words) el.removeAttribute("data-lang-w");
  };
  if (dir === "in") {
    // (Held clear while the rest of the view's words come back, a frame each: the view restyled
    // once, apart from the fade's first frame.)
    for (const a of fades) a.pause();
    await frame();
    for (const p of parts) p.classList.remove("lang-off");
    await frame();
    for (const a of fades) a.play();
  }
  await Promise.all(fades.map((a) => a.finished.catch(() => {})));
  if (dir === "out") {
    for (const p of parts) p.classList.add("lang-off");
    done();
    // (The view restyled clear in a frame of its own.)
    await frame();
  } else done();
}
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
/** The elements of `parts` with words of their own (or a field) in sight now. Never a look inside
 * what is out of sight or not drawn (`display: none`, `content-visibility: hidden`, or skipped by
 * `content-visibility: auto`, which is off screen): reading a place there would lay it out. */
export function wordsInSight(parts: Element[]): Element[] {
  const found = new Set<Element>();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  for (const p of parts) {
    const s = p.getBoundingClientRect();
    const top = Math.max(0, s.top);
    const bottom = Math.min(vh, s.bottom);
    const left = Math.max(0, s.left);
    const right = Math.min(vw, s.right);
    if (bottom <= top || right <= left) continue;
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === Node.TEXT_NODE) {
          if (n.parentElement && (n as Text).data.trim()) found.add(n.parentElement);
          return NodeFilter.FILTER_REJECT;
        }
        const el = n as Element;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.contentVisibility === "hidden") return NodeFilter.FILTER_REJECT;
        const q = el.getBoundingClientRect();
        // (`display: contents` has no box of its own: what is in it may show.)
        if (!q.width && !q.height) return NodeFilter.FILTER_SKIP;
        if (q.bottom < top || q.top > bottom || q.right < left || q.left > right) return NodeFilter.FILTER_REJECT;
        // (A field's words, and words drawn by the styles before or after an element: "›".)
        if (el.matches("input, textarea") || drawnWords(el, "::before") || drawnWords(el, "::after")) found.add(el);
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (walk.nextNode());
  }
  return [...found];
}
function drawnWords(el: Element, pseudo: string): boolean {
  const c = getComputedStyle(el, pseudo).content;
  return !!c && c !== "none" && c !== "normal" && c !== '""' && !c.startsWith("url(");
}
/** The next task (a frame may come first). */
export function nextTask(): Promise<void> {
  return new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      r();
    };
    c.port2.postMessage(0);
  });
}
/** An element's content size, in its own CSS px (what `contain-intrinsic-size` gives). */
export function innerSize(el: HTMLElement): [number, number] {
  const cs = getComputedStyle(el);
  const n = (v: string) => parseFloat(v) || 0;
  let w = n(cs.width);
  let h = n(cs.height);
  if (cs.boxSizing === "border-box") {
    w -= n(cs.paddingLeft) + n(cs.paddingRight) + n(cs.borderLeftWidth) + n(cs.borderRightWidth);
    h -= n(cs.paddingTop) + n(cs.paddingBottom) + n(cs.borderTopWidth) + n(cs.borderBottomWidth);
  }
  return [Math.max(0, w), Math.max(0, h)];
}

/** What a switch to `lang` would make on its first use (French typography for every key, the
 * date, number and list formats the page uses now, its plural rules), made a few at a time (~4 ms
 * a task) until `stop`: anything not made by then is made when first needed, as before. */
export function warmLanguage(lang: Lang): { stop(): void } {
  let stopped = false;
  const locale = lang === "fr" ? "fr-FR" : "en-GB";
  const from = i18n.locale;
  const jobs: (() => void)[] = [
    () => void plural(lang, 1),
    () => {
      if (!listFmts.has(locale)) listFmts.set(locale, new Intl.ListFormat(locale, { type: "conjunction" }));
    },
  ];
  if (from !== locale) {
    for (const id of fmts.keys()) {
      const opts = id.startsWith(from + "|") ? id.slice(from.length + 1) : null;
      if (opts !== null) jobs.push(() => void makeDateFmt(locale, JSON.parse(opts) as Intl.DateTimeFormatOptions));
    }
    for (const id of numFmts.keys()) if (id.startsWith(from + "|")) jobs.push(() => void makeNumFmt(locale, Number(id.slice(from.length + 1))));
  }
  if (lang === "fr") {
    const keys = Object.keys(fr) as Key[];
    for (let i = 0; i < keys.length; i += 25) jobs.push(() => keys.slice(i, i + 25).forEach((k) => void french(k)));
  }
  void (async () => {
    let i = 0;
    while (!stopped && i < jobs.length) {
      const end = performance.now() + 4;
      while (i < jobs.length && performance.now() < end) jobs[i++]();
      await nextTask();
    }
  })();
  return { stop: () => void (stopped = true) };
}
