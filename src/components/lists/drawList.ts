// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where a page's writing and the lists in it meet: the writing keeps a quiet place for each list
// (lib/writing/pieces.ts) and asks for it to be drawn there; ListBlock.svelte is put in that place, its
// file fetched at the first list (never before the first paint), the quiet place kept until it has its
// first lines. Given to the writing by components/page/writingSetup.ts.
import { mount, unmount } from "svelte";
import { calmMoment } from "../../lib/calm";
import { thingsOf } from "../../lib/kinds.svelte";
import { store } from "../../lib/store.svelte";
import { several } from "../../lib/kindNames";
import { i18n } from "../../lib/i18n.svelte";
import type { DrawList, ListSettings, WritingSetup } from "../../lib/writing";

type Block = typeof import("./ListBlock.svelte");
let block: Block | null = null;
let coming: Promise<Block> | null = null;
/** The lists' own file, once. */
const load = (): Promise<Block> => (coming ??= import("./ListBlock.svelte").then((m) => (block = m), (e: unknown) => ((coming = null), Promise.reject(e))));
/** Fetched in a calm moment, once a page with a list, or a kind, exists. */
export function warmLists(stop?: () => boolean): void {
  if (!block) void calmMoment(stop, 20).then(() => (stop?.() ? null : load()), () => {});
}

/** The lists drawn now, by their block's id: a copy as text asks them their words. */
const drawn = new Map<string, { table(): string[][] | null }>();

/** Its first lines drawn, over the quiet ones kept for them: those go once the words have come up. */
function over(quiet: HTMLElement | null) {
  if (!quiet?.isConnected) return;
  Object.assign(quiet.style, { position: "absolute", inset: "0", height: "auto", pointerEvents: "none" });
  setTimeout(() => quiet.remove(), 200);
}

const draw: DrawList = (el, list, tools) => {
  const quiet = el.querySelector<HTMLElement>(":scope > .list-place");
  let [now, gone]: [ListSettings, boolean] = [list, false];
  let made: ReturnType<typeof mount> | null = null;
  const put = (m: Block) => {
    if (gone || made) return;
    made = mount(m.default, { target: el, props: { list: now, tools, onReady: () => over(quiet) } });
    // (Its own name is there from now on: never the two of them, one on the other.)
    quiet?.querySelector<HTMLElement>(":scope > .list-name")?.style.setProperty("visibility", "hidden");
    drawn.set(now.id, made as unknown as { table(): string[][] | null });
  };
  if (block) put(block);
  else void load().then(put, () => {});
  const on = () => made as null | { update(l: ListSettings): void; enter(): void };
  return {
    update(l) {
      now = l;
      on()?.update(l);
    },
    enter: () => on()?.enter(),
    destroy() {
      gone = true;
      if (made && drawn.get(now.id) === (made as unknown)) drawn.delete(now.id);
      if (made) void unmount(made);
      made = null;
    },
  };
};

/** What a list is of, and how many lines it has: the quiet place is as tall as it will be. */
const listNow: WritingSetup["listNow"] = (l) => {
  if ("kind" in l.of) {
    const k = store.kindById(l.of.kind);
    if (!k || k.gone_at != null) return null;
    return { name: store.places.find((p) => p.id === k.place_id)?.name ?? several(k.name, i18n.lang), rows: thingsOf(k.id, l.archived).length };
  }
  const id = store.thingAt(l.of.board)?.place_id;
  const board = id == null ? undefined : store.places.find((p) => p.id === id);
  return board ? { name: board.name, rows: store.notesOn(board.id).filter((n) => n.id !== store.noteOfBoard(board.id)?.id).length } : null;
};

/** What the writing is told of lists (writingSetup.ts). */
export const listSetup: Partial<WritingSetup> = { drawList: draw, listNow, listTable: (l) => drawn.get(l.id)?.table() ?? null };
