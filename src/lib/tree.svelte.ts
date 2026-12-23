// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The tree of boards and folders at the board's left (TreePanel.svelte). With room, it pushes the
// board aside, and whether it is open is remembered (`tree_open`); when the board would be left
// too narrow (under MIN_BOARD, the docked panel), it opens over the board instead, for a moment:
// a pick, a click away or Esc closes it, and that isn't remembered (it would cover the board at
// the next start). The folders open are remembered too: each folded by itself (`tree_folded`), then,
// once a first page exists, one way down in each space (`tree_way`).
import { store } from "./store.svelte";
import { LIVE } from "./keys";
import { foldersAbove } from "./placeNav";
import { firstWay, hiddenIn, wayNow, wayTo } from "./treeShort";
import type { Place, Space } from "./types";

/** The tree's width. */
export const TREE_W = 256;
/** Narrower than this left for the board, the tree opens over it instead of pushing it. */
export const MIN_BOARD = 520;
/** How long the push takes (both ways). */
export const PUSH_MS = 340;

/** Not room enough to push the board for a stage this wide (0: not measured yet: neither). */
export const overFor = (room: number): boolean => room > 0 && room - TREE_W < MIN_BOARD;

/** The two Boards buttons that open the tree: the header's, and the chip at the head of the Inbox
 * strip (InboxStrip.svelte). */
export type Opener = "header" | "strip";
export const OPENERS: Record<Opener, string> = { header: ".boards-btn", strip: "[data-boards-chip]" };
/** The Boards button the keyboard goes back to: the one that opened the tree, else the header's
 * (the strip's can be out of sight, under a view). `find` skips a copy on its way out (keys.ts
 * `LIVE`), as the strip's Tab does. */
export function openerEl(by: Opener, find: (sel: string) => HTMLElement | null): HTMLElement | null {
  return (by === "strip" ? find(OPENERS.strip) : null) ?? find(OPENERS.header);
}

class Tree {
  /** The board's stage width, as measured (0: not yet, at launch). */
  room = $state(0);
  /** Not room enough to push: the tree opens over the board. */
  over = $derived(overFor(this.room));
  /** Room to push, measured (never on the first frame, before the stage is laid out). */
  canPush = $derived(this.room > 0 && !this.over);
  /** Open over the board (only while `over`; forgotten as soon as there's room to push again,
   * so it never comes back by itself when the window narrows again). */
  overOpen = $state(false);
  /** Opened from the keyboard (Ctrl+Shift+B), when: the tree takes the keyboard as it shows. */
  keysAt = $state(0);
  /** Open beside the board only for a name field (New board, Rename from the path): it stays
   * for the session, never remembered (`tree_open` is the user's own choice). */
  private pushFor = $state(false);
  /** Opened only for a name field: over the board, it closes again when the field is done. */
  forField = false;
  /** Used with the keyboard since it opened (a key pressed in it; a click in it says no): over
   * the board, closing gives the keyboard back to the Boards button only then. */
  keyed = false;
  /** The Boards button that opened it last (Ctrl+Shift+B, a carried note, a name field: the
   * header's), where the keyboard goes back to. */
  by: Opener = "header";

  /** The stage's width, measured: pushing or over the board. */
  setRoom(w: number) {
    const was = this.over;
    this.room = w;
    if (overFor(w) !== was) {
      this.overOpen = false;
      this.pushFor = false;
      this.forField = false;
    }
  }

  /** Pushing, as remembered. */
  get pref(): boolean {
    return store.settings.tree_open === true;
  }

  get open(): boolean {
    return this.over ? this.overOpen : this.pref || this.pushFor;
  }

  /** Opens or closes it (`keys`: the keyboard goes into it; `keyed`: it was asked for with the
   * keyboard, not a click; `by`: the Boards button pressed, if one was). */
  toggle(keys = false, keyed = keys, by: Opener = "header") {
    const opening = !this.open;
    this.forField = false;
    if (opening) this.by = by;
    if (this.over) {
      if (!opening) this.keysBack(!keyed);
      else this.keyed = keyed;
      this.overOpen = opening;
    } else {
      this.pushFor = false;
      void store.setSetting("tree_open", opening);
    }
    if (opening && keys) this.keysAt = performance.now();
  }

  /** Closes it (`mouse`: by a click, such as on the veil: the keyboard never goes to the Boards
   * button then). */
  close(mouse = false) {
    this.forField = false;
    if (this.over) {
      if (this.overOpen) this.keysBack(mouse);
      this.overOpen = false;
    } else {
      this.pushFor = false;
      if (this.pref) void store.setSetting("tree_open", false);
    }
  }

  /** Opens it for a name field (New board, Rename from the path), never remembered. */
  openForField() {
    if (this.open) return;
    this.keyed = false;
    this.by = "header";
    if (this.over) this.overOpen = true;
    else this.pushFor = true;
    this.forField = true;
  }

  /** A name field done (saved or not): opened over the board only for it, the tree closes again;
   * beside the board, it stays. */
  fieldDone() {
    if (this.forField && this.over && this.overOpen) this.close();
    this.forField = false;
  }

  /** Closing over the board with the keyboard in it. Used with the keyboard (a row picked with
   * Enter, Esc, Ctrl+Shift+B), the keyboard goes back to the Boards button that opened it (the
   * header's or the Inbox strip's); after
   * a click (a row, the veil), a new board's name or a rename, it leaves the tree for the board
   * (nothing has it: the board's own keys work). */
  private keysBack(mouse: boolean) {
    if (typeof document === "undefined") return;
    const a = document.activeElement as HTMLElement | null;
    if (!a?.closest("[data-tree]")) return;
    const keys = !mouse && a.tagName !== "INPUT" && (this.keyed || a.matches(":focus-visible"));
    this.keyed = false;
    if (!keys) return void a.blur();
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (!now || now === document.body || !now.isConnected || now.closest("[data-tree]")) openerEl(this.by, (sel) => document.querySelector<HTMLElement>(sel + LIVE))?.focus({ preventScroll: true });
    });
  }

  // ---- The folders open ----
  // Until a first page exists, each folder folds by itself (`tree_folded`). Then the tree keeps short
  // (treeShort.ts): in each space one way down, `tree_way`. Nothing folds during a drag: the folders
  // held over open beside the way (`#held`) until it is over (`settle`).

  /** Folders opened by being held over in a drag, beside the way. */
  #held = $state.raw<ReadonlySet<number>>(new Set());
  /** Folders of a way that show everything in them (their "2 more" pressed), until the way changes. */
  #whole = $state.raw<ReadonlySet<number>>(new Set());
  /** Those of them a drag asked for. */
  #wholeHeld: number[] = [];
  /** When each folder was last opened (this session: a folder has no mark of its own). */
  #openedAt = new Map<number, number>();

  /** The way down in a space, once a first page exists. */
  way(space: Space): number[] {
    const kept = store.settings.tree_way;
    const mine = kept && typeof kept === "object" ? (kept as Record<string, unknown>)[space] : undefined;
    return Array.isArray(mine) ? wayNow(store.places, space, mine, store.shown) : firstWay(store.places, space, this.foldedBefore, store.here[store.view], store.shown);
  }
  /** Whether a way was ever kept (else it is still the one the first page came with). */
  get wayKept(): boolean {
    return store.settings.tree_way != null;
  }
  /** Keeps the way the first page came with, so going elsewhere changes nothing by itself. */
  keepWay() {
    if (store.begun && !this.wayKept) void store.setSetting("tree_way", { work: this.way("work"), personal: this.way("personal") });
  }

  /** Folded by hand, each by itself (`tree_folded`). */
  private get foldedBefore(): Set<number> {
    const v = store.settings.tree_folded;
    return new Set(Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : []);
  }
  #open = $derived.by((): ReadonlySet<number> | null => (store.begun ? new Set([...this.way("work"), ...this.way("personal"), ...this.#held]) : null));
  /** The folders shown folded. */
  folded = $derived.by((): ReadonlySet<number> => {
    const open = this.#open;
    return open ? new Set(store.places.filter((p) => p.kind === "folder" && !open.has(p.id)).map((p) => p.id)) : this.foldedBefore;
  });

  // (As one string first: a board opened rewrites its mark each time, and the rows are drawn anew only
  // when what they hide changes.)
  #hiddenKey = $derived.by((): string => {
    if (!store.begun) return "";
    const opened = (p: Place): number => {
      if (Object.values(store.here).includes(p.id)) return Infinity;
      const at = store.thingOfPlace(p.id)?.address;
      return (p.kind === "folder" ? this.#openedAt.get(p.id) : at == null ? 0 : store.markOf(at)?.opened_at) ?? 0;
    };
    const all = (["work", "personal"] as const).flatMap((space) => [...hiddenIn(store.places, space, this.way(space), store.shown, opened, this.#whole)]);
    return JSON.stringify(all.map(([id, gone]) => [id, [...gone]]));
  });
  /** What each folder kept short doesn't show (treeRows' `hidden`). */
  hidden = $derived.by((): ReadonlyMap<number, ReadonlySet<number>> => new Map((JSON.parse(this.#hiddenKey || "[]") as [number, number[]][]).map(([id, gone]) => [id, new Set(gone)])));

  /** Folds or unfolds folders (the ids of places that are gone are let go). */
  setFolded(ids: number[], fold: boolean) {
    if (store.begun) return this.setWay(ids, fold);
    const now = this.foldedBefore;
    const known = new Set(store.places.map((p) => p.id));
    for (const id of ids) {
      if (fold) now.add(id);
      else now.delete(id);
    }
    const next = [...now].filter((id) => known.has(id)).sort((a, b) => a - b);
    const was = [...this.foldedBefore].sort((a, b) => a - b);
    if (next.join() !== was.join()) void store.setSetting("tree_folded", next);
  }
  private setWay(ids: number[], fold: boolean) {
    const ways = { work: this.way("work"), personal: this.way("personal") };
    if (!fold && store.carrying) {
      // (Held over a folder in a drag: it opens beside what is open. One open already, held over its
      // "2 more": they show.)
      for (const id of ids) {
        if (!this.folded.has(id)) this.showAll(id, true);
        else this.#held = new Set([...this.#held, id]);
      }
      return;
    }
    for (const id of ids) {
      const p = store.places.find((x) => x.id === id);
      if (!p) continue;
      const way = ways[p.space];
      if (fold) {
        const at = way.indexOf(id);
        if (at >= 0) ways[p.space] = way.slice(0, at);
        if (this.#held.has(id)) this.#held = new Set([...this.#held].filter((x) => x !== id));
      } else {
        const to = wayTo(store.places, id);
        // (Asked for with the folders above it, in any order: the deepest is the way.)
        if (ids.every((x) => x === id || to.includes(x) || store.places.find((y) => y.id === x)?.space !== p.space)) ways[p.space] = to;
        this.#openedAt.set(id, Date.now());
      }
    }
    this.putWays(ways);
  }
  private putWays(ways: Record<Space, number[]>) {
    const was = { work: this.way("work"), personal: this.way("personal") };
    const moved = (["work", "personal"] as const).filter((s) => ways[s].join() !== was[s].join());
    if (!moved.length) return;
    // (Another way: its folders keep short again.)
    const stay = new Set([...this.#whole].filter((id) => !moved.some((s) => store.places.find((p) => p.id === id)?.space === s)));
    if (stay.size !== this.#whole.size) this.#whole = stay;
    void store.setSetting("tree_way", ways);
  }

  /** A folder kept short shows everything in it ("2 more in Studio" pressed), until another is opened. */
  showAll(folder: number, held = false) {
    if (this.#whole.has(folder)) return;
    this.#whole = new Set([...this.#whole, folder]);
    if (held) this.#wholeHeld.push(folder);
  }
  /** A board or folder to be seen in the tree (renamed, moved): the folders above it open, and none of
   * them hides it. */
  reveal(id: number) {
    const above = foldersAbove(store.places, id);
    if (above.some((f) => this.folded.has(f))) this.setFolded(above, false);
    for (const f of above) if (this.hidden.get(f)?.has(id)) this.showAll(f);
  }

  /** What a drag opened is to be put right (`settle`). */
  get held(): boolean {
    return this.#held.size > 0 || this.#wholeHeld.length > 0;
  }
  /** A drag is over: the folder what it carried went into stays open (`to`), the others it opened fold
   * again. */
  settle(to: number | null) {
    const way = to == null ? [] : wayTo(store.places, to);
    const keep = way.some((id) => this.#held.has(id));
    const back = this.#wholeHeld.filter((id) => !way.includes(id));
    this.#wholeHeld = [];
    if (this.#held.size) this.#held = new Set();
    if (back.length) this.#whole = new Set([...this.#whole].filter((id) => !back.includes(id)));
    if (keep) this.setWay([to!], false);
  }
}

export const tree = new Tree();
