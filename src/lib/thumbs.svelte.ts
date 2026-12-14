// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The notes' pictures on the board come from their thumbs (thumbs.rs): a board-size copy, made
// once, so a photo of 4000 × 3000 shown in a box of 300 × 150 never costs its whole file and 48
// MB decoded. The viewer shows the picture itself.
//
// A picture without a thumb yet (just added, or from before thumbs) shows itself meanwhile: its
// thumb is made at once when it is added, else in calm moments, a few at a time; it replaces the
// picture once it is loaded and decoded, so the swap is never seen (same shape, same place).
// A box bigger than the thumb (a wide note on a 200% screen) shows the picture itself.
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { calmMoment } from "./calm";
import type { Picture, Thumb } from "./types";
import { NOT_OURS } from "./ownFiles";

export interface ThumbMaker {
  makeThumb(path: string): Promise<Thumb | null>;
  fileSrc(path: string): string;
}

/** How many thumbs are made in one calm moment. */
const FEW = 2;

/** A file of the pictures folder (not a drawn sample, nor a picture in memory). */
const ownFile = (path: string) => !!path && !/^(data|blob|https?):/i.test(path);

/** Its file loaded and decoded, so showing it is instant. */
function preload(url: string): Promise<void> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  return img.decode();
}

/** Whether a picture's file shows now (loaded and decoded, out of sight): a picture seen failing
 * is tried again with it, never shown broken meanwhile. */
export async function canShow(url: string): Promise<boolean> {
  try {
    await preload(url);
    return true;
  } catch {
    return false;
  }
}

/** How long a picture tried again may take to show (`inTime`). */
export const PROBE_LIMIT = 10_000;

/** A picture tried again (`probe`), given up after `PROBE_LIMIT`: one load that hangs (a drive
 * half there) counts as not back, so the next try is never held up by it. */
export function inTime(probe: () => Promise<boolean>, ms = PROBE_LIMIT): Promise<boolean> {
  return new Promise((resolve) => {
    const late = setTimeout(() => resolve(false), ms);
    const done = (ok: boolean) => {
      clearTimeout(late);
      resolve(ok);
    };
    Promise.resolve()
      .then(probe)
      .then(done, () => done(false));
  });
}

class Thumbs {
  /** Thumbs made since Dobo opened, by picture file; null: the picture shows itself (small
   * enough, or its thumb couldn't be made or shown). */
  private made = new SvelteMap<string, Thumb | null>();
  private asked = new Set<string>();
  private now: string[] = [];
  private later: string[] = [];
  private running = false;
  private api: ThumbMaker | null = null;

  /** The picture's thumb, if it has one (null: show the picture itself). */
  of(p: Picture): Thumb | null {
    const m = this.made.get(p.path);
    return m !== undefined ? m : (p.thumb ?? null);
  }

  /** The thumb when it is sharp in a box of `box` device pixels (unknown yet: assumed), else
   * null. */
  sharpIn(p: Picture, box: { w: number; h: number } | null): Thumb | null {
    const t = this.of(p);
    // (Half a pixel of rounding in the box's measure.)
    return t && (!box || (t.w + 0.5 >= box.w && t.h + 0.5 >= box.h)) ? t : null;
  }

  /** What an `<img>` shows for a small box (a strip, a row): the thumb, else the picture; for a
   * picture that can't be shown (`unreadable`), `NOT_OURS`: its calm place (`.pic-ph`), never a
   * broken picture. */
  src(p: Picture, fileSrc: (path: string) => string): string {
    return this.broken.has(p.path) ? NOT_OURS : fileSrc(this.of(p)?.path ?? p.path);
  }

  /** Pictures whose own file couldn't be shown (gone, damaged), by picture file. */
  private broken = new SvelteSet<string>();
  /** The picture's own file couldn't be shown: its place shows instead, and the viewer can't copy
   * it nor open it in Photos. */
  unreadable(p: Picture): boolean {
    return this.broken.has(p.path);
  }

  /** A file shown for `p` couldn't be (`path`: the one shown, by default as `src` picks it): its
   * thumb (gone) → the picture itself from now on; the picture itself → `unreadable`. */
  failed(p: Picture, path: string = this.of(p)?.path ?? p.path) {
    if (path !== p.path) {
      if (this.of(p)) this.made.set(p.path, null);
    } else if (!this.broken.has(p.path)) this.broken.add(p.path);
  }

  /** The pictures seen failing tried again, calmly (a restore brought them back, a drive is back):
   * each once, out of sight; those that show again are shown, the others stay as they are. */
  private retrying = false;
  async retry(fileSrc: (path: string) => string, probe: (url: string) => Promise<boolean> = canShow) {
    if (this.retrying || !this.broken.size) return;
    this.retrying = true;
    try {
      const paths = [...this.broken];
      const back = await Promise.all(paths.map((path) => inTime(() => probe(fileSrc(path)))));
      paths.forEach((path, k) => back[k] && this.broken.delete(path));
    } finally {
      this.retrying = false;
    }
  }

  /** The notes' pictures: those without a thumb get one, in calm moments, a few at a time. */
  fill(api: ThumbMaker, pictures: Picture[]) {
    this.api = api;
    // (Pictures seen failing that the notes no longer have, after a restore: forgotten.)
    if (this.broken.size) {
      const now = new Set(pictures.map((p) => p.path));
      for (const path of [...this.broken]) if (!now.has(path)) this.broken.delete(path);
    }
    for (const p of pictures) {
      if (p.thumb || this.asked.has(p.path) || !ownFile(p.path)) continue;
      this.asked.add(p.path);
      this.later.push(p.path);
    }
    void this.pump();
  }

  /** A picture just added: its thumb made now, before any other. */
  soon(api: ThumbMaker, p: Picture) {
    this.api = api;
    if (p.thumb || this.asked.has(p.path) || !ownFile(p.path)) return;
    this.asked.add(p.path);
    this.now.push(p.path);
    void this.pump();
  }

  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.now.length || this.later.length) {
        if (this.now.length) {
          await this.make(this.now.shift()!);
          continue;
        }
        await calmMoment(() => this.now.length > 0);
        for (let k = 0; k < FEW && this.later.length && !this.now.length; k++) await this.make(this.later.shift()!);
      }
    } finally {
      this.running = false;
    }
  }

  private async make(path: string) {
    const api = this.api;
    if (!api) return;
    let t: Thumb | null = null;
    try {
      t = await api.makeThumb(path);
      if (t) await preload(api.fileSrc(t.path));
    } catch {
      t = null;
    }
    this.made.set(path, t);
  }
}

export const thumbs = new Thumbs();

// ---- The Wall's ladder (W2b) ----
// A picture on a wall shows a copy of a few sizes (thumbs.rs `LADDER`: 256, 512, 1024, 2048 on its
// long side), the one its box takes on screen, picked once a gesture settles. Rust makes a rung
// when it is first asked for (`wallThumb` waits until it is made, on the thumbs' thread): at most
// `LADDER_CALLS` asks are out at once, those nearest the view's middle first, and an answer no
// longer wanted (the view moved on, the zoom changed again) is kept for next time but told to no
// one. Each file is decoded before it shows (`Decodes`: at most `DECODES` at once), so the swap
// from a smaller one is never seen half drawn. Whether a picture moves (a GIF…) is asked once,
// for the files that may (`moving`).

/** What the ladder uses of the backend. */
export interface LadderApi {
  wallThumb(path: string, long: number): Promise<string | null>;
  wallMoving(path: string): Promise<number | null>;
}

/** The most `wallThumb` asks out at once, and `wallMoving` asks. */
export const LADDER_CALLS = 2;
/** The most pictures decoded at once. */
export const DECODES = 4;

/** At most `max` at once: a slot taken, waited for, and handed on as it is let go. */
class Slots {
  running = 0;
  /** The most seen at once (tests, the speed log). */
  peak = 0;
  private queue: (() => void)[] = [];
  constructor(readonly max: number) {}
  take(): Promise<void> {
    if (this.running < this.max) {
      this.running++;
      this.peak = Math.max(this.peak, this.running);
      return Promise.resolve();
    }
    return new Promise((r) => this.queue.push(r));
  }
  /** (Handed straight to the next one waiting: never more than `max`.) */
  free() {
    const next = this.queue.shift();
    if (next) next();
    else this.running--;
  }
}

/** A rung asked for, waiting its turn: who still wants it, and how near the view's middle it is
 * (`rank`, lower first, read as its turn comes). */
interface Ask {
  path: string;
  long: number;
  rank: () => number;
  wants: Set<(file: RungAnswer) => void>;
}

/** A rung's answer: its file; null: it can't be made (the picture itself is that rung, too big,
 * unreadable, or not one of Dobo's own); undefined: not just now (Rust couldn't open the picture
 * or write the rung: a file held a moment by another program, a full disk). Only the first two are
 * kept: the third is tried again (W2b fix round, audit M1). */
export type RungAnswer = string | null | undefined;

/** How long a rung refused for a passing reason waits before it is asked again, each time (ms);
 * past the last, those who wanted it are told "not just now" and it is asked again only when
 * someone asks for it next (a picture owed it asks again each time the view settles:
 * wallPicShow `PictureShow.settled`). */
export const LATER_MS = [1500, 6000];

export class Ladder {
  /** Rungs answered, by `path|long`: their file, or null (it can't be made: the picture itself is
   * that rung, too big, unreadable, or not one of Dobo's own). Made rungs are only ever added while
   * Dobo runs, so one known stays true. A refusal (Rust's error: "tried again next time") is never
   * kept here. */
  private got = new Map<string, string | null>();
  private waiting = new Map<string, Ask>();
  private flying = new Map<string, Ask>();
  /** Rungs refused for a passing reason, waiting out their back-off: one asked for meanwhile joins
   * the same ask (never a second one beside it, whose wants would never be told: extra round L2). */
  private resting = new Map<string, Ask>();
  /** How many times each rung was refused in a row (its back-off). */
  private tries = new Map<string, number>();
  /** How many asks are out now, and the most at once (tests, the speed log). */
  out = 0;
  peak = 0;
  /** A gesture under way on the Wall (W2b fix round, audit M3): only the smallest rungs go out
   * meanwhile; the bigger ones wait for the view to settle (`hold(false)`). */
  private held = false;
  private api: LadderApi | null = null;

  constructor(
    private max = LADDER_CALLS,
    private later = LATER_MS,
  ) {}

  /** A rung answered already: its file, null (can't be), or undefined (not asked yet, or refused
   * for a passing reason). */
  known(path: string, long: number): string | null | undefined {
    return this.got.get(`${path}|${long}`);
  }

  /** The sizes of a picture known made (its row's `ladder`, and those answered since). */
  made(path: string, ladder: readonly number[] = []): number[] {
    const out = new Set(ladder);
    for (const long of [256, 512, 1024, 2048]) if (this.got.get(`${path}|${long}`)) out.add(long);
    return [...out].sort((a, b) => a - b);
  }

  /** Bigger rungs held back while a gesture is under way (true), let go as it settles (false). */
  hold(on: boolean) {
    if (this.held === on) return;
    this.held = on;
    if (!on && this.api) this.pump(this.api);
  }

  /** A rung of `path` asked for: `then` gets its file (null: it can't be made; undefined: not just
   * now). Answered already: told at once. The way to say it isn't wanted any more: once nobody
   * wants it, it leaves the queue; out already, its answer is kept and told to no one. */
  ask(api: LadderApi, path: string, long: number, rank: () => number, then: (file: RungAnswer) => void): () => void {
    this.api = api;
    const key = `${path}|${long}`;
    const was = this.got.get(key);
    if (was !== undefined) {
      then(was);
      return () => {};
    }
    const a = this.flying.get(key) ?? this.waiting.get(key) ?? this.resting.get(key) ?? { path, long, rank, wants: new Set() };
    a.rank = rank;
    a.wants.add(then);
    if (!this.flying.has(key) && !this.resting.has(key)) this.waiting.set(key, a);
    this.pump(api);
    return () => {
      a.wants.delete(then);
      // (Only this very ask leaves the queue: never a newer one of the same rung.)
      if (!a.wants.size && this.waiting.get(key) === a) this.waiting.delete(key);
    };
  }

  private pump(api: LadderApi) {
    while (this.out < this.max && this.waiting.size) {
      // (The nearest the view's middle first; while a gesture is under way, only the smallest.)
      let best: [string, Ask] | null = null;
      for (const e of this.waiting) if ((!this.held || e[1].long <= 256) && (!best || e[1].rank() < best[1].rank())) best = e;
      if (!best) return;
      const [key, a] = best;
      this.waiting.delete(key);
      this.flying.set(key, a);
      this.out++;
      this.peak = Math.max(this.peak, this.out);
      const done = () => {
        this.flying.delete(key);
        this.out--;
      };
      void api.wallThumb(a.path, a.long).then(
        (file) => {
          this.got.set(key, file);
          this.tries.delete(key);
          done();
          for (const w of a.wants) w(file);
          this.pump(api);
        },
        () => {
          // (A passing fault: never kept. Asked again after a moment while someone still wants
          // it; past the last try, those who do are told "not just now".)
          done();
          const n = (this.tries.get(key) ?? 0) + 1;
          if (n <= this.later.length && a.wants.size) {
            this.tries.set(key, n);
            this.resting.set(key, a);
            setTimeout(() => {
              if (this.resting.get(key) !== a) return;
              this.resting.delete(key);
              // (Nobody wants it any more: its tries start again with the next ask.)
              if (!a.wants.size) return void this.tries.delete(key);
              this.waiting.set(key, a);
              this.pump(api);
            }, this.later[n - 1]);
          } else {
            this.tries.delete(key);
            for (const w of a.wants) w(undefined);
          }
          this.pump(api);
        },
      );
    }
  }

  /** Whether each picture moves, by file: its size when it does, null when it is still,
   * undefined: not known (asked, or it couldn't say: held still). */
  private moves = new Map<string, Promise<number | null | undefined>>();
  private movingSlots = new Slots(LADDER_CALLS);
  /** Whether a picture that may move does (wallPics `maybeMoving`), asked once a session. */
  moving(api: LadderApi, path: string): Promise<number | null | undefined> {
    let p = this.moves.get(path);
    if (!p) {
      p = this.movingSlots
        .take()
        .then(() => api.wallMoving(path))
        .then(
          (v) => v,
          () => undefined,
        )
        .finally(() => this.movingSlots.free());
      this.moves.set(path, p);
    }
    return p;
  }
}

/** Pictures decoded before they show: at most `max` at once (the rest wait their turn), each one
 * still wanted as its turn comes (else it passes it on, nothing decoded). */
export class Decodes {
  private slots: Slots;
  constructor(
    max = DECODES,
    private decode: (url: string) => Promise<void> = preload,
  ) {
    this.slots = new Slots(max);
  }
  get running(): number {
    return this.slots.running;
  }
  get peak(): number {
    return this.slots.peak;
  }
  /** `url` loaded and decoded: true; it can't be, or it isn't wanted any more: false. */
  async run(url: string, wanted: () => boolean = () => true): Promise<boolean> {
    await this.slots.take();
    try {
      if (!wanted()) return false;
      await this.decode(url);
      return true;
    } catch {
      return false;
    } finally {
      this.slots.free();
    }
  }
}

export const ladder = new Ladder();
export const decodes = new Decodes();

/** The screen's scale (2 on a 200% screen), followed when the window moves to another screen. */
export class Screen {
  scale = $state(1);
  /** `win`: the window followed (tests give their own). */
  constructor(win: Pick<Window, "devicePixelRatio" | "matchMedia"> | null = typeof window === "undefined" ? null : window) {
    this.scale = win?.devicePixelRatio || 1;
    if (!win?.matchMedia) return;
    const follow = () => {
      this.scale = win.devicePixelRatio || 1;
      win.matchMedia(`(resolution: ${this.scale}dppx)`).addEventListener("change", follow, { once: true });
    };
    win.matchMedia(`(resolution: ${this.scale}dppx)`).addEventListener("change", follow, { once: true });
  }
}
const screen = new Screen();

/** The screen's scale now (followed: read in a derived, it changes as the window moves to
 * another screen; W2b fix round, audit L7). */
export const screenScale = (): number => screen.scale;

/** A note's picture box in device pixels, from the note's width (before the note size's zoom:
 * its layout width, a little more than the box's) and the box's height. */
export function inDevicePixels(css: [number, number], zoom: number, scale = screen.scale): { w: number; h: number } {
  const r = scale * zoom;
  return { w: css[0] * r, h: css[1] * r };
}
