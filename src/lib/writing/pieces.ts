// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The two pieces that show something kept elsewhere: a `thing`, a link to a page or a board in a
// line, and a `list`, the notes of a kind or of a board as a block. What they name is always said
// as it is now: its name, its sign, how many there are come from outside (setup.ts `thing`,
// `listNow`), never from the page and never from the store here. No ProseMirror.
import { setup } from "./setup";
import { ADDRESS, LIST_COLUMNS, LIST_FOOT, LIST_IS, type ListSettings, type NodeJSON, type PageDoc } from "./types";

type Attrs = Record<string, unknown>;
const str = (v: unknown): v is string => typeof v === "string";
const isObj = (v: unknown): v is Attrs => !!v && typeof v === "object" && !Array.isArray(v);
export const address = (v: unknown): v is string => str(v) && ADDRESS.test(v);

// ---- What can be read (dom.ts `readable`) ----
/** A column: a detail's id, or one of a list's own. */
const column = (v: unknown) => address(v) || LIST_COLUMNS.includes(v as never);
const only = (o: Attrs, ...keys: string[]) => Object.keys(o).every((k) => keys.includes(k));
const all = (v: unknown, ok: (o: Attrs) => boolean) => v === undefined || (Array.isArray(v) && v.every((x) => isObj(x) && ok(x)));

/** A list's attributes, each checked. What would change what the list shows if it were passed over
 * (a filter, a view or a total of a newer Dobo's) makes it a piece this one can't read, kept whole. */
export const LIST_RULES: Record<string, (v: unknown) => boolean> = {
  of: (v) => isObj(v) && Object.keys(v).length === 1 && (address(v.kind) || address(v.board)),
  name: (v) => v === undefined || str(v),
  view: (v) => v === undefined || v === "table" || v === "cards",
  sort: (v) => all(v, (o) => only(o, "by", "down") && column(o.by) && (o.down === undefined || typeof o.down === "boolean")),
  where: (v) => all(v, (o) => only(o, "col", "is", "to") && column(o.col) && LIST_IS.includes(o.is as never) && (o.to === undefined || str(o.to) || (typeof o.to === "number" && Number.isFinite(o.to)))),
  columns: (v) => v === null || all(v, (o) => column(o.col) && (o.w === undefined || (typeof o.w === "number" && o.w > 0 && o.w < 1e4))),
  foot: (v) => v === undefined || (isObj(v) && Object.entries(v).every(([c, how]) => column(c) && LIST_FOOT.includes(how as never))),
  archived: (v) => v === undefined || typeof v === "boolean",
};

/** A list's settings, whole, from its saved attributes. */
export function listSettings(a: Attrs): ListSettings {
  return {
    id: str(a.id) ? a.id : "",
    of: a.of as ListSettings["of"],
    name: str(a.name) ? a.name : "",
    view: a.view === "cards" ? "cards" : "table",
    sort: (a.sort as ListSettings["sort"]) ?? [],
    where: (a.where as ListSettings["where"]) ?? [],
    columns: (a.columns as ListSettings["columns"]) ?? null,
    foot: (a.foot as ListSettings["foot"]) ?? {},
    archived: a.archived === true,
  };
}

/** Settings changed on an open page or a still one: only a list's own, and only what can be read
 * back (else null). */
export function listPatch(p: Partial<ListSettings>): Attrs | null {
  const { id: _id, ...rest } = p;
  return Object.entries(rest).every(([k, v]) => Object.hasOwn(LIST_RULES, k) && LIST_RULES[k](v)) ? rest : null;
}

// ---- A link to a thing ----

/** The name a link shows: the thing's own now; the one last seen once it is gone. */
export const thingName = (a: Attrs): string => setup.thing(String(a.to))?.name.trim() || String(a.name ?? "").trim() || "…";

/** The name saved with a link: the thing's now, while it's there. */
export const thingSaved = (a: Attrs): string => setup.thing(String(a.to))?.name.trim() || String(a.name ?? "");

// ---- A list, before it is drawn ----
// (As the tables and cards are drawn: 5-table, 5-cards, 6-project.)
const TOP = 40, HEAD = 38, ROW = 46, CARDS = 278, ACROSS = 3;
/** A list inside a page shows its first rows, then "Show all". */
const FIRST = 25;

/** How tall a list will be, roughly: what its place keeps until it is drawn. */
export function listHeight(l: ListSettings, rows = setup.listNow(l)?.rows ?? 0): number {
  const n = rows > FIRST + 2 ? FIRST : rows, more = rows > FIRST + 2 ? ROW : 0;
  // (Its name and its buttons; its heads; its lines; "Add"; its totals.)
  return TOP + (l.view === "cards" ? Math.ceil(n / ACROSS) * CARDS : HEAD + n * ROW + (Object.keys(l.foot).length ? ROW : 0)) + ROW + more;
}

/** What a list's words are where a list can't be (a copy as text): its table, else its name. */
export function listText(a: Attrs): string {
  const l = listSettings(a), table = setup.listTable?.(l);
  if (!table?.length) return listName(l);
  const cell = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
  const line = (r: string[]) => `| ${r.map(cell).join(" | ")} |`;
  return [line(table[0]), `| ${table[0].map(() => "---").join(" | ")} |`, ...table.slice(1).map(line)].join("\n");
}
export const listName = (l: ListSettings): string => l.name || setup.listNow(l)?.name || "";

// ---- A list drawn by its own code (setup.ts `drawList`) ----

/** What a drawn list asks of the page it is in. */
export interface ListTools {
  /** Read only (an archived note's page, a newer Dobo's): its settings can't be saved. */
  readonly readOnly: boolean;
  /** Its settings changed ("Sort", a column's width): saved in the page, one Undo step where the
   * page is open to write. False: they can't be. */
  set(patch: Partial<ListSettings>): boolean;
  /** Esc: the keyboard goes back to the words, on this list. */
  leave(): void;
}
/** A list once drawn. Its element stays the same from the still page to the editor and back. */
export interface ListDrawn {
  /** Its settings changed (by itself, Undo, a save elsewhere). */
  update(list: ListSettings): void;
  /** Enter on the list chosen whole: the keyboard goes into it. */
  enter?(): void;
  destroy(): void;
}
/** Draws a list in `el`, which holds the quiet place kept for it. */
export type DrawList = (el: HTMLElement, list: ListSettings, tools: ListTools) => ListDrawn;

interface Live {
  drawn: ListDrawn;
  said: string;
  tools: ListTools;
}
const live = new WeakMap<HTMLElement, Live>();
const NO_TOOLS: ListTools = { readOnly: true, set: () => false, leave: () => {} };

/** Draws the list in its element, or tells the one drawn there its settings and its page now.
 * Nothing when lists aren't drawn yet. */
export function drawListIn(el: HTMLElement, a: Attrs, tools: ListTools): ListDrawn | null {
  const l = listSettings(a), said = JSON.stringify(l), was = live.get(el);
  if (was) {
    was.tools = tools;
    if (was.said !== said) was.drawn.update(l);
    was.said = said;
    return was.drawn;
  }
  if (!setup.drawList) return null;
  const now: Live = { drawn: null as unknown as ListDrawn, said, tools };
  live.set(el, now);
  // (The page under it changes hands, still, then open to write: the list asks whichever has it.)
  now.drawn = setup.drawList(el, l, {
    get readOnly() {
      return now.tools.readOnly;
    },
    set: (p) => now.tools.set(p),
    leave: () => now.tools.leave(),
  });
  return now.drawn;
}
export const drawnIn = (el: HTMLElement): ListDrawn | undefined => live.get(el)?.drawn;
export function dropListIn(el: HTMLElement): void {
  const l = live.get(el);
  live.delete(el);
  l?.drawn.destroy();
}
/** The page that held it is being closed: it stays drawn, and asks nothing of it any more. */
export function restListIn(el: HTMLElement): void {
  const l = live.get(el);
  if (l) l.tools = NO_TOOLS;
}

/** Every list block of a page, however deep, by its id. */
export function listsOf(doc: PageDoc): Map<string, Attrs> {
  const out = new Map<string, Attrs>();
  const walk = (n: NodeJSON) => {
    if (!isObj(n)) return;
    if (n.type === "list" && isObj(n.attrs) && str(n.attrs.id)) out.set(n.attrs.id, n.attrs);
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  if (Array.isArray(doc?.content)) doc.content.forEach(walk);
  return out;
}
/** Who keeps the settings of the lists in a host: told by its still page, asked by the editor that takes it
 * over, so a sort is one of the board's steps either way, undone where the keyboard is: in the list, never
 * in the words. */
const savers = new WeakMap<HTMLElement, (id: string, patch: Partial<ListSettings>) => void>();
export const listSaver = (host: HTMLElement) => savers.get(host);
const listEls = (host: ParentNode) => [...host.querySelectorAll<HTMLElement>(".list-block[data-id]")];

/** Draws the lists of a still page (`render` in `host`), each in its place. `onSet`: one's
 * settings changed there (no editor has the page): saved by the caller, with `withList`. Again
 * after each new drawing; an open editor does it by itself. */
export function startLists(host: HTMLElement, doc: PageDoc, opts: { readOnly?: boolean; onSet?: (id: string, patch: Partial<ListSettings>) => void } = {}): void {
  if (opts.onSet && !opts.readOnly) savers.set(host, opts.onSet);
  else savers.delete(host);
  const els = listEls(host);
  if (!els.length) return;
  const all = listsOf(doc);
  for (const el of els) {
    const id = el.dataset.id as string, a = all.get(id);
    if (!a) continue;
    const set = opts.onSet;
    drawListIn(el, a, {
      readOnly: !!opts.readOnly || !set,
      set: (p) => !opts.readOnly && !!set && !!listPatch(p) && (set(id, p), true),
      leave: () => el.contains(document.activeElement) && (document.activeElement as HTMLElement).blur(),
    });
  }
}
/** A still page drawn again in `host` (its words saved elsewhere, another language): the lists drawn in
 * it stay, each put back in its place, those gone from the page stopped. `startLists` after it gives each
 * its settings as they are now. */
export function drawAgain(host: HTMLElement, html: string): void {
  const had = listEls(host).filter((el) => drawnIn(el));
  host.innerHTML = html;
  if (!had.length) return;
  const places = new Map(listEls(host).map((el) => [el.dataset.id, el]));
  for (const el of had) {
    const place = places.get(el.dataset.id);
    // (Another list under that id, or none: it goes.)
    if (place && place.dataset.of === el.dataset.of) place.replaceWith(el);
    else dropListIn(el);
  }
}
/** The still page goes: what drew its lists stops. */
export function stopLists(host: HTMLElement): void {
  for (const el of listEls(host)) dropListIn(el);
}

/** The page with one list's settings changed, everything else as it was (null: no such list, or
 * settings that couldn't be read back). */
export function withList(doc: PageDoc, id: string, patch: Partial<ListSettings>): PageDoc | null {
  const p = listPatch(patch);
  if (!p) return null;
  let done = false;
  const walk = (n: NodeJSON): NodeJSON => {
    if (done || !isObj(n)) return n;
    if (n.type === "list" && n.attrs?.id === id) {
      done = true;
      return { ...n, attrs: { ...n.attrs, ...p } };
    }
    if (!Array.isArray(n.content)) return n;
    const content = n.content.map(walk);
    return done ? { ...n, content } : n;
  };
  const content = doc.content.map(walk);
  return done ? { ...doc, content } : null;
}
