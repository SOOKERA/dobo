// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What a picture on the Wall shows, and how a sharper copy comes in (W2b; its rules moved here
// from WallPicture.svelte in the fix round, so they are tested as they behave: audit M6). Given
// the size wanted (wallPics `pictureShows`), it asks the ladder for that copy (a copy made already
// a little bigger does instead), decodes it out of sight, and shows it: at once when nothing shows,
// else faded in over what shows, which stays until it is there. While nothing shows and the copy
// wanted isn't made yet, a smaller copy made already stands in (never one that would land over the
// copy wanted: audit L6). A copy that can't be made (null) or a file that can't be decoded: the
// plain tile. Not just now (Rust's passing fault, audit M1): what shows stays, and the copy is
// owed: asked again each time the view settles (`settled`, extra round L1), and by nothing else.
import type { RungPick } from "./wallGeo";
import { madeInstead, maybeMoving, smallCopy, standIn } from "./wallPics";
import type { LadderApi, RungAnswer } from "./thumbs.svelte";
import { NOT_OURS } from "./ownFiles";
import type { WallItem } from "./types";

/** A copy's size: a rung (its long side) or the picture itself. */
export type CopySize = number | "original";
export interface Copy {
  url: string;
  size: CopySize;
}

/** What the show uses: the backend's ladder calls, the files' addresses, the ladder and the
 * decodes (thumbs.svelte.ts `ladder`, `decodes`). */
export interface ShowKit {
  api: LadderApi;
  fileSrc(path: string): string;
  ladder: {
    ask(api: LadderApi, path: string, long: number, rank: () => number, then: (file: RungAnswer) => void): () => void;
    made(path: string, ladder?: readonly number[]): number[];
  };
  decodes: { run(url: string, wanted?: () => boolean): Promise<boolean> };
}

export class PictureShow {
  /** The copy shown, and the sharper one coming in over it (faded in once decoded). */
  shown: Copy | null = null;
  incoming: Copy | null = null;
  /** A file of it couldn't be shown, or no copy can be made: the tile. */
  failed = false;
  /** The copy wanted was answered "not just now": asked again as the view settles next. */
  owed = false;
  /** Asks the copy wanted again (while it is wanted). */
  private again: (() => void) | null = null;

  constructor(
    private kit: ShowKit,
    /** Told after each change (WallPicture copies the three into its state). */
    private told: () => void = () => {},
    /** Reduced motion: a copy coming in shows at once, never faded. */
    private reduce: () => boolean = () => false,
  ) {}

  /** `want` shown for the picture at `path` (`rungs`: its row's ladder, the sizes made already),
   * its asks ranked by `rank` (lower first). What it asks for is let go by the function it
   * answers (the view moved on, the picture went). */
  want(want: RungPick, path: string, rungs: readonly number[], rank: () => number): () => void {
    if (this.failed || want === "tile" || want === "none") return () => {};
    if (this.shown?.size === want && !this.incoming) return () => {};
    if (this.incoming?.size === want) return () => {};
    let alive = true;
    const stops: (() => void)[] = [];
    const show = (file: string, size: CopySize, meanwhile = false) => {
      const url = this.kit.fileSrc(file);
      void this.kit.decodes.run(url, () => alive).then((ok) => {
        if (!alive) return;
        // (A stand-in decoded once the copy wanted shows or is coming in: it never takes its
        // place.)
        if (meanwhile && (this.shown || this.incoming)) return;
        if (ok) this.arrive(url, size);
        else this.fail();
      });
    };
    if (want === "original") show(path, "original");
    else {
      const made = this.kit.ladder.made(path, rungs);
      // (A copy made already a little bigger does: none is made for it.)
      const long = madeInstead(want, made) ?? want;
      // (Meanwhile a smaller copy made already, when nothing shows yet and the one wanted isn't
      // made: one that is shows at once by itself.)
      const meanwhile = !this.shown && !made.includes(long) ? standIn(long, made) : null;
      if (meanwhile != null)
        stops.push(
          this.kit.ladder.ask(this.kit.api, path, meanwhile, rank, (f) => {
            if (alive && f && !this.shown && !this.incoming) show(f, meanwhile, true);
          }),
        );
      const ask = () =>
        stops.push(
          this.kit.ladder.ask(this.kit.api, path, long, rank, (f) => {
            if (!alive) return;
            this.owed = f === undefined;
            if (f) show(f, long);
            // (No copy can be made: the picture is too big or can't be read.)
            else if (f === null) this.fail();
            // (undefined, not just now: what shows stays; it is asked again as the view settles.)
          }),
        );
      this.again = ask;
      ask();
    }
    return () => {
      alive = false;
      if (this.again) this.owed = false;
      this.again = null;
      for (const stop of stops) stop();
    };
  }

  /** The view settled: a copy owed ("not just now") is asked again; nothing else is. */
  settled() {
    if (!this.owed || !this.again) return;
    this.owed = false;
    this.again();
  }

  /** A copy decoded: shown at once when nothing shows (or motion is reduced), else coming in. */
  private arrive(url: string, size: CopySize) {
    if (!this.shown || this.reduce()) {
      this.shown = { url, size };
      this.incoming = null;
    } else this.incoming = { url, size };
    this.told();
  }

  /** The copy coming in has faded in: it is the one shown. */
  landed() {
    if (this.incoming) this.shown = this.incoming;
    this.incoming = null;
    this.told();
  }

  /** The copy coming in couldn't be drawn: the one shown stays. */
  dropIncoming() {
    this.incoming = null;
    this.told();
  }

  fail() {
    this.failed = true;
    this.told();
  }
}

/** What the small places use (the count's card, the Viewer's strip): the backend's ladder calls,
 * the files' addresses (store `src`: `NOT_OURS` for one not Dobo's own), and the ladder. */
export interface SmallKit {
  api: LadderApi;
  src(path: string): string;
  ladder: {
    ask(api: LadderApi, path: string, long: number, rank: () => number, then: (file: RungAnswer) => void): () => void;
    moving(api: LadderApi, path: string): Promise<number | null | undefined>;
  };
}

/** A wall picture's place in a small place (WallCount's card, the Viewer's strip; W2b fix round,
 * audit M4): its smallest copy asked for (made if it isn't yet; `rank`: lower first), whether it
 * moves asked when it may; `told` its address as it is known (wallPics `smallCopy`: the copy; the
 * picture itself only when it is that small and still), or "none" (a quiet stand-in: never a big
 * original decoded in a thumb, never a file not Dobo's own). Nothing told until it is known. What
 * it asks is let go by the function it answers. */
export function askSmall(kit: SmallKit, row: Pick<WallItem, "path" | "px_w" | "px_h">, rank: () => number, told: (url: string) => void): () => void {
  const path = row.path;
  if (!path) return () => {};
  let alive = true;
  let rung: RungAnswer = undefined;
  let moving: number | null | undefined = maybeMoving(path) ? undefined : null;
  const decide = () => {
    if (!alive) return;
    const s = smallCopy(row, rung, moving);
    const url = s.show === "rung" ? kit.src(s.file) : s.show === "original" ? kit.src(path) : rung === undefined ? "" : "none";
    if (url) told(url === NOT_OURS ? "none" : url);
  };
  if (moving === undefined) void kit.ladder.moving(kit.api, path).then((v) => ((moving = v), decide()));
  const stop = kit.ladder.ask(kit.api, path, 256, rank, (f) => ((rung = f), decide()));
  return () => {
    alive = false;
    stop();
  };
}
