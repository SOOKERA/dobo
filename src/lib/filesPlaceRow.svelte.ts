// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Settings › Your notes › Pictures and files, and the search index's row (On this computer): where
// the pictures and files are (FilesPlace, src-tauri/src/filesplace.rs), the question before a
// move, a move under way, a folder away, a move that stopped, a folder that isn't this Dobo's, and
// a refusal, said by the row itself (filesPlaceWords.ts; never the store's "couldn't be saved"
// toast: backend.ts WRITES leaves these out). One for the app: Rust's "files-place" and
// "search-ready" are heard from the first `load()` (Settings opening, from its shell's `$effect`),
// never at import nor at mount (views are rehearsed off the page).
import { store } from "./store.svelte";
import { i18n, t } from "./i18n.svelte";
import type { FilesPlace } from "./types";

/** The question before a move: what moves, where to (null: back to the data folder, named by its
 * path), and the room there. */
export interface Ask {
  to: string | null;
  path: string;
  bytes: number;
  free: number | null;
  /** Copied, not moved: the folder they are in keeps them, as another Dobo may need them. */
  copies?: boolean;
}

/** A size as the help says it ("3.2 GB", « 3,2 Go »), a no-break space before its unit (as
 * writing/setup.ts `sizeWords`, but in the language of the moment). */
export function placeSize(bytes: number): string {
  const n = Math.max(0, Math.round(bytes) || 0);
  const nf = (v: number, digits: number) => new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: digits }).format(v);
  const said =
    n < 1024
      ? t("{n} bytes", { n })
      : n < 1024 ** 2
        ? t("{n} KB", { n: nf(n / 1024, 0) })
        : n < 1024 ** 3
          ? t("{n} MB", { n: nf(n / 1024 ** 2, n < 10 * 1024 ** 2 ? 1 : 0) })
          : t("{n} GB", { n: nf(n / 1024 ** 3, 1) });
  return said.replace(/ (?=\S+$)/, "\u00a0");
}

/** The drive a folder is on, as Windows names it ("D:"; a share: "\\server\share"). */
export function driveOf(path: string): string {
  const d = /^([A-Za-z]):/.exec(path);
  if (d) return `${d[1].toUpperCase()}:`;
  const unc = /^\\\\[^\\]+\\[^\\]+/.exec(path);
  return unc ? unc[0] : path;
}

/** What the row shows, by what matters most: a move under way, one that stopped, the folder there
 * but no Dobo's of these notes, one that hasn't answered yet, the folder away, else the folder
 * alone. */
export type PlaceState = "none" | "moving" | "stuck" | "lost" | "looking" | "away";
export function placeState(p: FilesPlace | null): PlaceState {
  if (!p) return "none";
  if (p.moving) return "moving";
  if (p.stuck) return "stuck";
  if (!p.default && !p.reachable) return p.lost ? "lost" : p.looking ? "looking" : "away";
  return "none";
}

/** How far a move is (0 to 1), by its bytes (by its files when it has no bytes to count). */
export function movedShare(m: NonNullable<FilesPlace["moving"]>): number {
  const f = m.bytes_total > 0 ? m.bytes_done / m.bytes_total : m.total > 0 ? m.done / m.total : 0;
  return Math.min(1, Math.max(0, f));
}

/** How long a rebuild of the search index may take before its button comes back anyway. */
const REBUILD_GIVE_UP = 120_000;

/** Where the keyboard goes once the question closes: Choose… or Back to the default folder (the
 * one that asked; Cancel, Esc), or the row's state (Move: how far it is). */
export type Land = "choose" | "back" | "state";

class FilesPlaceRow {
  place = $state<FilesPlace | null>(null);
  ask = $state<Ask | null>(null);
  /** The last refusal (Rust's code or words), said until the next action: under the folder for
   * Choose… and Back to the default folder ("top"), under the state for Try again, Cancel and
   * Forget that folder ("state"), beside the button that was pressed. */
  refused = $state<unknown>(null);
  refusedAt = $state<"top" | "state">("top");
  /** The folder picker is open, or the question is being worked out. */
  busy = $state(false);
  rebuilding = $state(false);
  /** Where the keyboard goes next (NotesPage puts it there, then clears it). */
  land = $state<Land | null>(null);
  state = $derived(placeState(this.place));
  #heard = false;
  #giveUp: ReturnType<typeof setTimeout> | undefined;
  /** Rust's "files-place" words heard so far: an answer older than one of them is never shown
   * over it (a command's answer and an event aren't ordered: a move with nothing to carry can
   * end, and say so, before the command that started it answers). */
  #events = 0;
  /** Bumped as Settings closes: a question worked out for the Settings that closed is dropped. */
  #gen = 0;

  /** What Settings fetches as it opens (and Rust's word on each change from then on). */
  load() {
    if (!this.#heard) {
      this.#heard = true;
      store.backend.onEvent("files-place", (p) => {
        if (p && typeof p === "object") {
          this.#events++;
          this.place = p as FilesPlace;
        }
      });
      store.backend.onEvent("search-ready", () => this.#rebuilt());
    }
    void this.#take(() => store.backend.filesPlaceGet()).catch(() => {});
  }

  /** `call`'s answer shown, unless Rust said something newer meanwhile: then it's asked again
   * (once: what it says then is at least as new as that word). */
  async #take(call: () => Promise<FilesPlace>) {
    const seen = this.#events;
    const p = await call();
    if (this.#events === seen) this.place = p;
    else {
      const again = this.#events;
      const now = await store.backend.filesPlaceGet().catch(() => null);
      if (now && this.#events === again) this.place = now;
    }
  }

  /** Choose…: the folder picker, then the question (straight on when nothing would move). */
  async choose() {
    await this.#asking("choose", async () => {
      const path = await store.backend.filesPlacePick();
      return path ? { to: path, path } : null;
    });
  }
  /** Back to the default folder (`dataDir`: the data folder, named in the question). */
  async back(dataDir: string) {
    await this.#asking("back", async () => ({ to: null, path: dataDir }));
  }
  #from: Land = "choose";
  async #asking(from: Land, where: () => Promise<{ to: string | null; path: string } | null>) {
    if (this.busy || this.state !== "none") return;
    const gen = this.#gen;
    this.refused = null;
    this.ask = null;
    this.busy = true;
    this.#from = from;
    try {
      const w = await where();
      if (!w || gen !== this.#gen) return;
      const size = await store.backend.filesPlaceSize(w.to);
      if (gen !== this.#gen) return;
      if (size.bytes > 0) this.ask = { ...w, ...size };
      else await this.#move(w.to);
    } catch (e) {
      if (gen === this.#gen) this.#refuse(e, "top");
    } finally {
      this.busy = false;
    }
  }
  /** The question answered Move (once: a second click finds no question). */
  async go() {
    const a = this.ask;
    if (!a) return;
    this.ask = null;
    await this.#move(a.to);
    this.land = this.refused != null ? this.#from : "state";
  }
  /** The question answered Cancel (its button, or Esc): nothing moves, the keyboard goes back to
   * the button that asked. */
  dismiss() {
    if (!this.ask) return;
    this.ask = null;
    this.land = this.#from;
  }
  async #move(to: string | null) {
    await this.#run(() => (to == null ? store.backend.filesPlaceDefault() : store.backend.filesPlaceChoose(to)), "top");
  }
  retry() {
    return this.#run(() => store.backend.filesPlaceRetry(), "state");
  }
  cancel() {
    return this.#run(() => store.backend.filesPlaceCancel(), "state");
  }
  forget() {
    return this.#run(() => store.backend.filesPlaceForget(), "state");
  }
  async #run(call: () => Promise<FilesPlace>, at: "top" | "state") {
    this.refused = null;
    try {
      await this.#take(call);
    } catch (e) {
      this.#refuse(e, at);
    }
  }
  #refuse(e: unknown, at: "top" | "state") {
    this.refusedAt = at;
    this.refused = e;
  }

  /** Settings closed: no question nor refusal left for the next time it opens (a question asked
   * then would show an old size and room). */
  reset() {
    this.#gen++;
    this.ask = null;
    this.refused = null;
    this.land = null;
  }

  /** Rebuild the search index: "Rebuilding…" until Rust says it's ready. */
  rebuild() {
    if (this.rebuilding) return;
    this.rebuilding = true;
    clearTimeout(this.#giveUp);
    this.#giveUp = setTimeout(() => this.#rebuilt(), REBUILD_GIVE_UP);
    store.backend.searchRebuild().catch(() => this.#rebuilt());
  }
  #rebuilt() {
    clearTimeout(this.#giveUp);
    this.rebuilding = false;
  }
}

export const filesPlaceRow = new FilesPlaceRow();
