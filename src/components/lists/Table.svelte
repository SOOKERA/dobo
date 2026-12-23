<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A list as a table (5-table, 5-sums): its columns, their order and widths; a cell changed in place
  // (CellEdit); "Add"; the foot's totals. A real grid for the keyboard and a screen reader: one Tab stop, the
  // arrows from cell to cell, its heads and its totals included; Enter writes in a cell (on a name, opens its
  // page; F2 renames), Esc gives the keyboard back to the words. Only the rows in view are made
  // (lib/inView.svelte.ts), each as plain HTML written once (listRow.ts).
  // While a cell is written in, every line stays where it is; a value that puts its line elsewhere moves it
  // once it is kept, and the keyboard goes on from where it was.
  import { flushSync, onDestroy, untrack } from "svelte";
  import "./list.css";
  import Foot from "./Foot.svelte";
  import Icon from "../Icon.svelte";
  import CellEdit from "../kinds/CellEdit.svelte";
  import ListMenu, { type MenuLine } from "./ListMenu.svelte";
  import { pressOf } from "../../lib/cellHtml";
  import { isTyped, sortOf } from "../../lib/cells";
  import type { Left } from "../../lib/cellWriting";
  import { composing } from "../../lib/compose";
  import { copyText } from "../../lib/contextmenu";
  import { holdCorner } from "../../lib/cornerAside.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { InView, scrollerOf } from "../../lib/inView.svelte";
  import { chord } from "../../lib/keyboard";
  import { setCell } from "../../lib/kinds.svelte";
  import { kindsUi, under } from "../../lib/kindsUi.svelte";
  import { followThing } from "../../lib/links.svelte";
  import { columnMoved, columnShown, ownWidth, widened, widths, type Columns } from "../../lib/listColumns";
  import { counted } from "../../lib/listFoot";
  import { FIRST_ROWS } from "../../lib/listPage";
  import { holdKeys } from "../../lib/holdKeys";
  import { focusSelect, types } from "../../lib/modal";
  import { GLIDE, reduced } from "../../lib/motion";
  import { noteTitle } from "../../lib/names";
  import { keptAtFlush } from "../../lib/openFields";
  import { afterPress } from "../../lib/noteAdd";
  import { quietOut } from "../../lib/shield";
  import { store } from "../../lib/store.svelte";
  import { openThing } from "../../lib/trail.svelte";
  import { addLine } from "./addLine";
  import { leftByHand, nextTo, nowhere } from "./keyboard";
  import { bodyIn, bodyOut, glideUnder, placeOf } from "./listMotion";
  import NoLines from "./NoLines.svelte";
  import { askOf, forgetWidths, lineWords, ROW, rowHtml, type TableColumn } from "./listRow";
  import { allColumns, columnName, sortedBy, sortWays } from "./sortWords";
  import type { ListParts, ListRoom } from "./listParts";
  import type { ListLine } from "../../lib/lists.svelte";
  import type { Cell } from "../../lib/types";

  let { room, alone, ...parts }: ListParts & { room: ListRoom; /** All there is in its page: every line shows. */ alone: boolean } = $props();
  const set: ListParts["set"] = (patch) => parts.set(patch);

  let root = $state<HTMLElement>();
  let body = $state<HTMLElement>();
  const HEAD = 38;
  /** The corner the note sizes and the way to the Archive take (px). */
  const CORNER = { w: 280, h: 64 };

  // ---- Its columns ----
  let cols = $derived.by((): TableColumn[] => {
    const all = parts.data.columns(parts.list).map((c): TableColumn => ({ ...c, name: columnName(parts.data, c.col), right: !!c.field && sortOf(c.field) === "number" }));
    // (The names first, whatever the page says: they say whose line it is.)
    const name = all.find((c) => c.col === "name") ?? { col: "name", name: columnName(parts.data, "name"), right: false };
    return [name, ...all.filter((c) => c.col !== "name")];
  });
  const columnsNow = (): Columns => cols.map((c) => (c.w == null ? { col: c.col } : { col: c.col, w: c.w }));
  /** The fonts came. */
  let fonts = $state(0);
  $effect(() => {
    if (document.fonts.status === "loaded") return;
    let over = false;
    void document.fonts.ready.then(() => over || (forgetWidths(), fonts++));
    return () => void (over = true);
  });
  let asks = $derived.by(() => {
    void fonts;
    void i18n.lang;
    // (Of all it holds, whatever their order: a sort moves no column.)
    return cols.map((c) => askOf(c, parts.data.lines));
  });
  /** An edge in the hand: the columns before it as they were, its own as it is pulled. */
  let pulled = $state.raw<{ i: number; w: number; now: readonly number[] } | null>(null);
  let sizes = $derived.by(() => {
    const p = pulled;
    return widths(p ? asks.map((a, j) => (j < p.i ? { ...a, w: p.now[j] } : j === p.i ? { ...a, w: p.w } : a)) : asks, room.width);
  });
  let wide = $derived(sizes.reduce((a, b) => a + b, 0));
  let far = $derived(Math.max(0, wide - room.width));
  const startOf = (i: number) => sizes.slice(0, i).reduce((a, b) => a + b, 0);

  // ---- Its lines ----
  let drawn = $state.raw<readonly ListLine[]>(untrack(() => parts.lines));
  let whole = $state(false);
  /** (One or two over, they show: "Show all" would take the room of one.) */
  let cut = $derived(!alone && drawn.length > FIRST_ROWS + 2);
  let count = $derived(cut && !whole ? FIRST_ROWS : drawn.length);

  type Row = number | "head" | "foot";
  /** The cell the keyboard is in, or was last. */
  let at = $state.raw<{ row: Row; col: string } | null>(null);
  let edit = $state.raw<{ id: number; col: string; first: string | null } | null>(null);
  /** The keyboard is in it: its one Tab stop steps aside. */
  let inside = $state(false);
  const rows = new InView({
    body: () => body,
    count: () => count,
    guess: () => ROW,
    key: (i) => String(drawn[i].id),
    pin: () => {
      const id = edit?.id ?? at?.row;
      const i = typeof id === "number" ? drawn.findIndex((l) => l.id === id) : -1;
      return i < count ? i : -1;
    },
    head: () => HEAD,
  });
  /** Where one was, kept from its cards to its table and back. */
  const place = untrack(() => placeOf(parts.data));
  $effect(() => {
    if (!body) return;
    return untrack(() => {
      // (From the cards: the line that was on top is on top here, the keyboard on its own.)
      const i = place.top == null ? -1 : drawn.findIndex((l) => l.id === place.top);
      if (i >= count) whole = true;
      const stop = rows.start();
      if (i > 0) rows.bring(i, 0, true);
      const line = drawn.find((l) => l.id === place.line) ?? drawn[0];
      if (place.keys && line) go(line.id, "name");
      place.keys = false;
      return stop;
    });
  });
  $effect(() => {
    if (typeof at?.row === "number") place.line = at.row;
  });
  /** It gives way to its cards: what they need to take its place. */
  function leaves() {
    place.keys = focused();
    place.top = null;
    // (On a head or a total: the line it goes to is one in sight, never where it was long before.)
    if (place.keys && typeof at?.row !== "number") place.line = null;
    if (!root || !body) return;
    const edge = scrollerOf(body)?.getBoundingClientRect().top ?? 0;
    if (root.getBoundingClientRect().top >= edge) return;
    const top = rowEls().find((e) => e.getBoundingClientRect().bottom > edge + HEAD);
    if (top) place.top = Number(top.dataset.id);
    if (place.keys) place.line ??= place.top;
  }

  let gone = false;
  onDestroy(() => void (gone = true));
  /** Asked by its own buttons: its head is what stays. */
  let byHand = false;
  let waiting = false;
  /** The keyboard was in it as it was told of a change. ("Take them off", where no line shows, goes before the
   * lines come.) */
  let had = false;
  $effect.pre(() => {
    void parts.lines;
    void parts.list;
    had = untrack(() => !!root?.contains(document.activeElement));
  });
  $effect(() => {
    void parts.lines;
    void parts.list;
    void edit;
    if (waiting) return;
    waiting = true;
    // (After this moment's other changes, before anything is drawn.)
    queueMicrotask(() => {
      waiting = false;
      // (Never under a button held down: a press that ends a cell's edit is heard where it was made.)
      if (!gone) afterPress(taking);
    });
  });
  const taking = () => {
    if (!gone) take(had || !!root?.contains(document.activeElement));
    had = false;
  };
  function take(had: boolean) {
    let next = parts.lines;
    const on = edit;
    if (on) {
      // (Written in: the lines keep their places, each as it is now; new ones at the end.)
      const now = new Map(next.map((l) => [l.id, l]));
      const stay = drawn.flatMap((l) => now.get(l.id) ?? (l.id === on.id ? l : []));
      const had = new Set(stay.map((l) => l.id));
      next = [...stay, ...next.filter((l) => !had.has(l.id))];
    }
    if (next.length === drawn.length && next.every((l, i) => l.id === drawn[i].id)) {
      if (next.some((l, i) => l !== drawn[i])) drawn = next;
      return;
    }
    const hand = byHand;
    byHand = false;
    const was = drawn;
    const before = reduced() ? null : tops();
    const foot = root?.querySelector(":scope > .lt-under, :scope > .lt-foot")?.getBoundingClientRect().top;
    // (As many lines as before, in another order: nothing round them moves, the same stretch is in view.)
    if (next.length === drawn.length) rows.still(() => (drawn = next));
    else rows.change(() => (drawn = next), { hand });
    if (before) glideFrom(before);
    // (Fewer or more of them: "Add", the totals and what is under the list glide to their places with the
    // rows, as a sort does, never in one frame.)
    const now = root?.querySelector(":scope > .lt-under, :scope > .lt-foot")?.getBoundingClientRect().top;
    if (before && foot != null && now != null && Math.abs(foot - now) >= 1 && root) {
      const dy = foot - now;
      for (const e of root.querySelectorAll<HTMLElement>(":scope > .lt-under, :scope > .lt-foot")) e.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 260, easing: GLIDE });
      glideUnder(root.closest(".list-block") ?? root, dy);
    }
    if (had && !edit && nowhere()) stay(was);
    if (adding && document.activeElement === newField) seeNew();
  }
  /** What had the keyboard isn't drawn any more, or further down than what shows: the line now in its place. */
  function stay(was: readonly ListLine[]) {
    const shown = drawn.slice(0, count).map((l) => l.id);
    if (typeof at?.row !== "number") return at && (at.row === "head" || count) ? go(at.row, at.col) : focusIn();
    if (shown.includes(at.row)) return go(at.row, at.col);
    const id = nextTo(was.map((l) => l.id), shown, at.row);
    go(id ?? "head", at.col);
  }
  const rowEls = () => [...(body?.querySelectorAll<HTMLElement>(":scope > .lt-r") ?? [])];
  const tops = () => new Map(rowEls().map((e) => [e.dataset.id, e.getBoundingClientRect().top]));
  /** Every row goes from where it was to where it is; one that wasn't in sight comes up in its place. */
  function glideFrom(before: Map<string | undefined, number>) {
    for (const [e, top] of rowEls().map((e) => [e, e.getBoundingClientRect().top] as const)) {
      if (top > innerHeight || top < -ROW) continue;
      const was = before.get(e.dataset.id);
      // (A row that comes waits for "Add" to glide past it.)
      if (was === undefined) e.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 90, duration: 200, easing: "ease-out", fill: "backwards" });
      else if (Math.abs(was - top) > 1) e.animate([{ transform: `translateY(${was - top}px)` }, { transform: "none" }], { duration: 260, easing: GLIDE });
    }
  }
  const showAll = (on: boolean) => rows.change(() => (whole = on), { hand: true });

  // ---- A value typed, shown until it has come back ----
  let kept = $state.raw<ReadonlyMap<string, { was: ListLine["cells"]; value: Cell | null }>>(new Map());
  /** The function given back: it was refused, what is there shows again. */
  function keep(l: ListLine, field: string, value: Cell | null): () => void {
    const key = `${l.id} ${field}`;
    const mine = { was: l.cells, value };
    kept = new Map(kept).set(key, mine);
    const off = () => {
      if (gone || kept.get(key) !== mine) return;
      const next = new Map(kept);
      next.delete(key);
      kept = next;
    };
    setTimeout(off, 2500);
    return off;
  }
  function cellsOf(l: ListLine): Readonly<Record<string, Cell>> {
    if (!kept.size) return l.cells;
    let out: Record<string, Cell> | null = null;
    for (const c of cols) {
      const k = c.field && kept.get(`${l.id} ${c.field.id}`);
      if (!c.field || !k || k.was !== l.cells) continue;
      out ??= { ...l.cells };
      if (k.value == null) delete out[c.field.id];
      else out[c.field.id] = k.value;
    }
    return out ?? l.cells;
  }

  /** A row's cells, made again only when what they say changed; the keyboard stays in its cell. */
  function put(node: HTMLElement, html: string) {
    let was = html;
    node.innerHTML = html;
    return {
      update(next: string) {
        if (next === was) return;
        was = next;
        const on = node.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>("[data-c]")?.dataset.c : undefined;
        node.innerHTML = next;
        // (Its column hidden meanwhile: on the line's name.)
        if (on !== undefined) (node.querySelector<HTMLElement>(`[data-c="${on}"]`) ?? node.querySelector<HTMLElement>("[data-c]"))?.focus({ preventScroll: true });
      },
    };
  }

  // ---- The keyboard ----
  /** The cell, the head or the total an element is in; null: none ("Add", "Show all", a field, a menu's line). */
  function placeIn(el: Element | null): { row: Row; col: string } | null {
    const on = el?.closest<HTMLElement>("[data-c], .lt-h, .lt-f");
    if (!on) return null;
    const line = on.dataset.c === undefined ? undefined : on.closest<HTMLElement>("[data-id]")?.dataset.id;
    if (line !== undefined) return { row: Number(line), col: on.dataset.c! };
    const [head, foot] = [on.querySelector<HTMLElement>("[data-h]")?.dataset.h, on.querySelector<HTMLElement>("[data-f]")?.dataset.f];
    return head !== undefined ? { row: "head", col: head } : foot !== undefined ? { row: "foot", col: foot } : null;
  }
  const focused = () => !!root?.contains(document.activeElement) && !!placeIn(document.activeElement);
  /** In what the table's one Tab stop goes to: its places, "Columns", a cell's field. ("Add" and "Show all" have
   * their own, after it.) */
  const within = (el: Element | null) => !!root?.contains(el) && !!el?.closest("[data-c], .lt-h, .lt-f, .lt-all, .lt-edit");
  function elAt(): HTMLElement | null | undefined {
    if (!at) return null;
    if (at.row === "head") return root?.querySelector<HTMLElement>(`[data-h="${at.col}"]`);
    if (at.row === "foot") return root?.querySelector<HTMLElement>(`[data-f="${at.col}"]`);
    return body?.querySelector<HTMLElement>(`:scope > [data-id="${at.row}"] [data-c="${at.col}"]`);
  }
  const focusAt = () => elAt()?.focus({ preventScroll: true });
  /** No total asked: their places share "Add"'s line, and say so only where one points. */
  let quiet = $derived(!cols.some((c) => parts.list.foot[c.col]));
  let dots = $derived(!parts.data.kind && parts.data.lines.every((l) => !store.kindOf(l.note)));
  let footTall = $derived(quiet ? 0 : ROW);
  /** The keyboard goes to a cell, in sight, clear of the head, the foot and the names. */
  function go(row: Row, col: string) {
    if (!cols.some((c) => c.col === col)) col = "name";
    const was = at;
    if (typeof row === "number") {
      const i = drawn.findIndex((l) => l.id === row);
      if (i < 0) return;
      if (i >= count) showAll(true);
      at = { row, col };
      rows.bring(i, footTall + 6);
    } else {
      // (The names' total has no place while "Add" has it.)
      if (row === "foot" && quiet && col === "name") col = cols[1]?.col ?? col;
      at = { row, col };
    }
    flushSync();
    focusAt();
    // (Nothing there to go to, as with no total to choose: it stays where it shows.)
    if (document.activeElement !== elAt()) return void (at = was);
    if (row === "foot") elAt()?.scrollIntoView({ block: "nearest" });
    seeColumn(cols.findIndex((c) => c.col === col));
  }
  function seeColumn(i: number) {
    if (!body || i < 1 || !far) return;
    const [from, to] = [startOf(i), startOf(i) + sizes[i]];
    const x = body.scrollLeft;
    if (from < x + sizes[0]) body.scrollLeft = from - sizes[0];
    else if (to > x + room.width) body.scrollLeft = Math.min(to - room.width, from - sizes[0]);
  }
  /** The keyboard comes into it (Enter on the list, Tab): where it was last, else its first line in view. */
  export function focusIn() {
    if (!count) return go("head", "name");
    const last = at;
    if (last && (typeof last.row !== "number" || drawn.slice(0, count).some((l) => l.id === last.row))) return go(last.row, last.col);
    go(drawn[Math.min(count - 1, rows.firstSeen())].id, "name");
  }
  /** A cell given the keyboard by anything (a screen reader, a press, the arrows): that is where it is. */
  function cameIn(e: FocusEvent) {
    const on = e.target as HTMLElement;
    if (on === root) return;
    inside = within(on);
    const now = placeIn(on);
    if (now && (now.row !== at?.row || now.col !== at.col)) at = now;
  }
  function wentOut() {
    resized();
    // (A row made again drops the keyboard for an instant: looked at once that is over.)
    queueMicrotask(() => {
      if (!gone) inside = within(document.activeElement);
    });
  }

  function keys(e: KeyboardEvent) {
    // (Where the keyboard is now, never where it was last. "Columns" goes on from the last head.)
    const on = e.target as Element;
    const here = placeIn(on) ?? (on === allBy ? { row: "head" as const, col: cols[cols.length - 1].col } : null);
    if (composing(e) || !here) return;
    const { row } = here;
    const c = cols.findIndex((x) => x.col === here.col);
    const col = cols[c];
    if (!col) return;
    const i = typeof row === "number" ? drawn.findIndex((l) => l.id === row) : -1;
    const line = drawn[i];
    const toCol = (to: number) => go(row, cols[Math.max(0, Math.min(cols.length - 1, to))].col);
    const toRow = (to: number) => void (count && go(drawn[Math.max(0, Math.min(count - 1, to))].id, col.col));
    const page = Math.max(1, Math.floor(((body && scrollerOf(body)?.clientHeight) || 600) / ROW) - 3);
    const k = chord(e);
    const by = e.key === "ArrowLeft" ? -1 : 1;
    if (e.key !== "Shift" && !/^Shift\+Arrow(Left|Right)$/.test(k)) resized();
    if (row === "head" && !parts.readOnly && (k === "Shift+ArrowLeft" || k === "Shift+ArrowRight")) resize(c, by * 16);
    else if (row === "head" && !parts.readOnly && (k === "Ctrl+Shift+ArrowLeft" || k === "Ctrl+Shift+ArrowRight")) move(col.col, c + by);
    // (Past the last head: "Columns".)
    else if (k === "ArrowLeft") toCol(document.activeElement === allBy ? c : c - 1);
    else if (k === "ArrowRight" && row === "head" && c === cols.length - 1) allBy?.focus({ preventScroll: true });
    else if (k === "ArrowRight") toCol(c + 1);
    else if (k === "Home") toCol(0);
    else if (k === "End") toCol(cols.length - 1);
    else if (k === "ArrowDown") {
      if (row === "head" && count) toRow(0);
      else if (row !== "foot" && i + 1 < count) toRow(i + 1);
      else if (row !== "foot" && !parts.readOnly && count) go("foot", col.col);
    } else if (k === "ArrowUp") {
      if (row === "foot") toRow(count - 1);
      else if (i > 0) toRow(i - 1);
      else if (i === 0) go("head", col.col);
    } else if (k === "PageDown") {
      if (row !== "foot") toRow(Math.max(0, i) + page);
    } else if (k === "PageUp") {
      if (row !== "head") toRow((row === "foot" ? count : i) - page);
    } else if (k === "Ctrl+Home") {
      if (count) go(drawn[0].id, cols[0].col);
    } else if (k === "Ctrl+End") {
      if (count) go(drawn[count - 1].id, cols[cols.length - 1].col);
    } else if (k === "Escape") parts.leave();
    // (On a head, Enter orders by it; on a total, it opens its choices: their own buttons.)
    else if (!line) return;
    else if (k === "Enter") {
      if (col.col === "name") openLine(line);
      else start(line, col);
    } else if (k === "F2") start(line, col);
    else if (k === " ") {
      if (col.field?.type === "tick") turn(line, col);
    } else if (k === "Delete" || k === "Backspace") empty(line, col);
    else if (k === "Ctrl+c") void copyText(lineWords(line, col, parts.data, cellsOf(line)));
    else if (types(e) && e.key.length === 1) {
      // (Never one of the board's own keys while a cell has the keyboard.)
      if (col.field && isTyped(col.field) && col.field.type !== "tick") start(line, col, e.key);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // ---- A cell written in, turned, followed ----
  const openLine = (l: ListLine) => void openThing({ note: l.id }, "link");
  function start(l: ListLine, c: TableColumn, first: string | null = null) {
    if (c.field?.type === "tick") return turn(l, c);
    if (c.field ? !isTyped(c.field) : c.col !== "name") return;
    at = { row: l.id, col: c.col };
    rows.bring(
      drawn.findIndex((x) => x.id === l.id),
      footTall + 6,
    );
    seeColumn(cols.indexOf(c));
    edit = { id: l.id, col: c.col, first };
  }
  function turn(l: ListLine, c: TableColumn) {
    const field = c.field!.id;
    const on = cellsOf(l)[field] ? null : 1;
    const off = keep(l, field, on);
    void setCell({ note: l.id }, field, on).then((ok) => ok || off());
  }
  function empty(l: ListLine, c: TableColumn) {
    if (!c.field || !isTyped(c.field) || cellsOf(l)[c.field.id] == null) return;
    const off = keep(l, c.field.id, null);
    void setCell({ note: l.id }, c.field.id, null).then((ok) => ok || off());
  }
  /** What the field of that cell calls as it is left. (Said by the cell, never by what is being written in by
   * then: one gone late can't speak for the next.) */
  const leftAt = (id: number, col: string) => (how: Left, value?: Cell | null) => left(id, col, how, value);
  function left(id: number, col: string, how: Left, value?: Cell | null) {
    const i = drawn.findIndex((x) => x.id === id);
    const j = cols.findIndex((x) => x.col === col);
    const [l, c] = [drawn[i], cols[j]];
    if (l && value !== undefined && c?.field) keep(l, c.field.id, value);
    if (!edit || edit.id !== id || edit.col !== col) return;
    edit = null;
    if (how === "away" || !l || !c) return;
    const last = i + 1 >= count;
    if (how === "enter") go(last ? l.id : drawn[i + 1].id, c.col);
    else if (how === "tab" && cols[j + 1]) go(l.id, cols[j + 1].col);
    else if (how === "tab" && !last) go(drawn[i + 1].id, cols[0].col);
    else if (how === "back-tab" && cols[j - 1]) go(l.id, cols[j - 1].col);
    else if (how === "back-tab" && i > 0) go(drawn[i - 1].id, cols[cols.length - 1].col);
    else go(l.id, c.col);
  }
  function rename(id: number, to: string): Promise<unknown> | void {
    const l = drawn.find((x) => x.id === id);
    if (l && to.trim() && to.trim() !== l.note.title) return store.rename(l.note, to);
  }
  function nameKeys(e: KeyboardEvent, id: number) {
    if (composing(e)) return;
    e.stopPropagation();
    const how: Left | null = e.key === "Enter" ? "enter" : e.key === "Escape" ? "esc" : e.key === "Tab" ? (e.shiftKey ? "back-tab" : "tab") : null;
    if (!how) return;
    e.preventDefault();
    if (how !== "esc") void rename(id, (e.currentTarget as HTMLInputElement).value);
    // (A name kept with Enter: the keyboard stays on it.)
    left(id, "name", how === "enter" ? "esc" : how);
  }
  /** The name being written, left: it goes to the line it was opened on. */
  function nameLeft(id: number, to: string | undefined): Promise<unknown> | void {
    if (to === undefined || edit?.id !== id || edit.col !== "name") return;
    const saving = rename(id, to);
    left(id, "name", "away");
    return saving;
  }
  function press(e: MouseEvent) {
    const on = e.target as Element;
    const cell = on.closest<HTMLElement>("[data-c]");
    const id = Number(on.closest<HTMLElement>("[data-id]")?.dataset.id);
    const line = drawn.find((l) => l.id === id);
    const c = cols.find((x) => x.col === cell?.dataset.c);
    if (!cell || !line || !c) return;
    at = { row: line.id, col: c.col };
    if (on.closest("[data-open]")) return openLine(line);
    const board = on.closest<HTMLElement>("[data-board]");
    if (board) return void openThing({ place: Number(board.dataset.board) }, "link");
    const what = pressOf(on);
    if (what && "href" in what) return void store.backend.openUrl(what.href).catch((err: unknown) => store.showToast(() => t("Couldn’t open the link: {error}", { error: String(err) })));
    if (what && "to" in what) return void followThing(what.to);
    if (c.field && isTyped(c.field)) start(line, c);
  }
  /** Words cut short say all of them where one points. */
  function pointed(e: PointerEvent) {
    const el = (e.target as Element).closest<HTMLElement>(".dc-t, .dc-choice");
    if (!el || el.matches(".lt-where")) return;
    if (el.scrollWidth > el.clientWidth) el.dataset.tip = el.textContent ?? "";
    else delete el.dataset.tip;
  }

  // ---- Its heads: the order, a width, a place ----
  let menu = $state.raw<{ col: string; by: HTMLElement } | null>(null);
  let all = $state(false);
  let allBy = $state<HTMLElement>();
  let carried = $state.raw<{ i: number; x: number; to: number } | null>(null);
  /** (The press that carried a column isn't one on its name.) */
  let swallow = false;
  function sortNow(col: string) {
    if (parts.readOnly) return;
    if (swallow) return void (swallow = false);
    byHand = true;
    set({ sort: sortedBy(parts.list.sort, col, parts.data) });
  }
  /** By the keys: kept once Shift is let go, so however many steps wide, it is one to undo. */
  let byKeys = false;
  function resize(i: number, dx: number) {
    const now = byKeys && pulled?.i === i ? pulled.now : sizes;
    if (pulled?.i !== i) resized();
    byKeys = true;
    pulled = { i, now, w: widened(columnsNow(), i, sizes[i] + dx, now)[i].w! };
  }
  const resized = () => {
    if (byKeys) keepWidth(true);
  };
  function keepWidth(ok: boolean) {
    const to = pulled;
    // (Drawn no wider than it was, for want of room: as it was kept.)
    const same = !to || sizes[to.i] === to.now[to.i];
    byKeys = false;
    pulled = null;
    if (ok && to && !same) set({ columns: widened(columnsNow(), to.i, to.w, to.now) });
  }
  function move(col: string, to: number) {
    const next = columnMoved(columnsNow(), col, to);
    if (next.every((c, i) => c.col === cols[i].col)) return;
    const had = focused();
    set({ columns: next });
    if (had) queueMicrotask(() => gone || go("head", col));
  }
  /** A press held and moved: how far, until it is let go, lost, or called off by Esc. */
  function follow(e: PointerEvent, moving: (x: number) => void, done: (ok: boolean) => void) {
    const el = e.currentTarget as HTMLElement;
    const x0 = e.clientX;
    el.setPointerCapture(e.pointerId);
    const go = (m: PointerEvent) => moving(m.clientX - x0);
    let over = false;
    const finish = (ok: boolean) => {
      if (over) return;
      over = true;
      el.removeEventListener("pointermove", go);
      removeEventListener("keydown", esc, true);
      done(ok);
    };
    const esc = (k: KeyboardEvent) => {
      if (k.key !== "Escape") return;
      k.preventDefault();
      k.stopImmediatePropagation();
      finish(false);
    };
    const end = (m: PointerEvent) => {
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      finish(m.type === "pointerup");
      // (Let go elsewhere than on its name, no click comes: the next one is a real one.)
      setTimeout(() => (swallow = false));
    };
    addEventListener("keydown", esc, true);
    el.addEventListener("pointermove", go);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }
  function pullEdge(e: PointerEvent, i: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    resized();
    const now = sizes;
    follow(
      e,
      (x) => {
        if (pulled || Math.abs(x) >= 2) pulled = { i, now, w: widened(columnsNow(), i, now[i] + x, now)[i].w! };
      },
      keepWidth,
    );
  }
  function carry(e: PointerEvent, i: number) {
    swallow = false;
    if (e.button !== 0 || i === 0 || parts.readOnly) return;
    const x0 = startOf(i);
    const from = e.clientX - (root?.getBoundingClientRect().left ?? 0) + (body?.scrollLeft ?? 0);
    follow(
      e,
      (x) => {
        if (!carried && Math.abs(x) < 6) return;
        swallow = true;
        let to = 1;
        while (to < cols.length && from + x > startOf(to) + sizes[to] / 2) to++;
        carried = { i, x: Math.max(sizes[0] - x0, x), to };
      },
      (ok) => {
        const was = carried;
        carried = null;
        if (ok && was) move(cols[was.i].col, was.to > was.i ? was.to - 1 : was.to);
      },
    );
  }
  /** What opened the last menu: where what it opens stands. */
  let menuBy: HTMLElement | null = null;
  function headMenu(e: MouseEvent, c: TableColumn) {
    if (parts.readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    menuBy = (e.currentTarget as HTMLElement).closest<HTMLElement>(".lt-h");
    menu = menu?.col === c.col || !menuBy ? null : { col: c.col, by: menuBy };
  }
  const linesOf = (c: TableColumn): MenuLine[] => {
    const i = cols.findIndex((x) => x.col === c.col);
    const [up, down] = sortWays(c.col, parts.data);
    const now = parts.list.sort[0];
    const by = (d: boolean) => () => {
      byHand = true;
      set({ sort: [d ? { by: c.col, down: true } : { by: c.col }] });
    };
    const out: MenuLine[] = [
      { label: up, on: now?.by === c.col && !now.down, act: by(false) },
      { label: down, on: now?.by === c.col && !!now.down, act: by(true) },
    ];
    const rest: MenuLine[] = [];
    if (i > 1) rest.push({ label: t("Move left"), act: () => move(c.col, i - 1) });
    if (i > 0 && i < cols.length - 1) rest.push({ label: t("Move right"), act: () => move(c.col, i + 1) });
    if (c.w != null) rest.push({ label: t("As wide as its words"), act: () => set({ columns: ownWidth(columnsNow(), c.col) }) });
    if (i > 0) rest.push({ label: t("Hide this column"), act: () => hide(c.col) });
    if (rest.length) out.push({ ...rest[0], apart: true }, ...rest.slice(1));
    const [kind, field] = [parts.data.kind, c.field];
    if (kind && field) out.push({ label: t("Change “{name}”…", { name: c.name }), apart: true, act: () => menuBy && (kindsUi.change = { kind: kind.id, field: field.id, at: under(menuBy) }) });
    return out;
  };
  function hide(col: string) {
    const i = cols.findIndex((c) => c.col === col);
    // (The keyboard, on its way back to that head, goes to the one before it. An order by a column that is
    // hidden stays: "Sort" still says it.)
    if (at?.col === col) at = { row: at.row, col: cols[Math.max(0, i - 1)].col };
    set({ columns: columnShown(columnsNow(), col, false, allColumns(parts.data)) });
  }
  let allLines = $derived.by((): MenuLine[] => {
    const order = [...new Set([...cols.map((c) => c.col), ...allColumns(parts.data)])];
    const out: MenuLine[] = order.slice(1).map((col) => {
      const on = cols.some((c) => c.col === col);
      return { label: columnName(parts.data, col), on, stay: true, act: () => set({ columns: columnShown(columnsNow(), col, !on, allColumns(parts.data)) }) };
    });
    if (cols.some((c) => c.w != null)) out.push({ label: t("Each as wide as its words"), apart: true, act: () => set({ columns: ownWidth(columnsNow()) }) });
    const kind = parts.data.kind;
    if (kind) out.push({ label: t("Add a detail"), apart: true, act: () => allBy && (kindsUi.change = { kind: kind.id, field: "new", at: under(allBy) }) });
    return out;
  });
  // (Columns come, go or change places: what they hold comes up in its new place.)
  let colsWere = untrack(() => cols.map((c) => c.col).join());
  let hadCols = false;
  $effect.pre(() => {
    void cols;
    hadCols = untrack(() => !!root?.contains(document.activeElement));
  });
  $effect(() => {
    const now = cols.map((c) => c.col).join();
    if (now === colsWere) return;
    colsWere = now;
    // (The head the keyboard was on, or its total, gone with its column.)
    untrack(() => hadCols && at && !edit && nowhere() && go(at.row, at.col));
    if (reduced()) return;
    for (const e of root?.querySelectorAll<HTMLElement>(".lt-cols, .lt-body") ?? []) e.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
  });

  // ---- Sideways ----
  let slid = $state(false);
  let more = $state(false);
  function sideways() {
    const x = body?.scrollLeft ?? 0;
    slid = far > 0 && x > 0.5;
    more = x < far - 0.5;
  }
  $effect(() => {
    void far;
    untrack(sideways);
  });
  let pulling = $state(false);
  function pullThumb(e: PointerEvent) {
    const b = body;
    if (e.button !== 0 || !b) return;
    e.preventDefault();
    const from = b.scrollLeft;
    pulling = true;
    follow(
      e,
      (x) => void (b.scrollLeft = from + (x * wide) / room.width),
      () => (pulling = false),
    );
  }
  let part = $derived(far ? (room.width * room.width) / wide : 0);
  /** The page's own room over its first line: a head that stays stands at the view's very top. */
  let above = $state(0);
  $effect(() => {
    void room.width;
    const s = body && scrollerOf(body);
    above = s ? parseFloat(getComputedStyle(s).paddingTop) || 0 : 0;
  });

  // Its totals, at the foot of the view, reach under the note sizes at the corner where the page is as wide
  // as the window: those step aside meanwhile, as for a menu.
  $effect(() => {
    const s = body && scrollerOf(body);
    if (!s || quiet || !root || room.spot !== "full") return;
    const el = root;
    let off: (() => void) | null = null;
    let frame = 0;
    const see = () => {
      frame = 0;
      const foot = el.querySelector(".lt-foot")?.getBoundingClientRect();
      const [v, shell] = [s.getBoundingClientRect(), (el.closest(".shell") ?? document.body).getBoundingClientRect()];
      const over = !!foot && foot.bottom > v.bottom - CORNER.h && foot.top < v.bottom && foot.right > shell.right - CORNER.w;
      if (over && !off) off = holdCorner(el);
      else if (!over && off) off = (off(), null);
    };
    const soon = () => (frame ||= requestAnimationFrame(see));
    s.addEventListener("scroll", soon, { passive: true });
    const sized = new ResizeObserver(soon);
    sized.observe(s);
    sized.observe(el);
    return () => {
      s.removeEventListener("scroll", soon);
      sized.disconnect();
      cancelAnimationFrame(frame);
      off?.();
    };
  });

  /** The first total asked, or the last one gone: its line opens under "Add", and closes the same way. */
  function footGrows(node: HTMLElement, was: boolean) {
    return {
      update(now: boolean) {
        if (now === was) return;
        was = now;
        if (reduced()) return;
        if (!now) node.animate([{ height: "0px", opacity: 0 }, { height: `${ROW}px`, opacity: 1 }], { duration: 220, easing: GLIDE });
        else node.animate([{ marginBottom: `${ROW}px` }, { marginBottom: "0px" }], { duration: 200, easing: GLIDE });
      },
    };
  }

  // ---- "Add" ----
  let adding = $state(false);
  let newName = $state("");
  let newField = $state<HTMLInputElement>();
  let nameField = $state<HTMLInputElement>();
  let canAdd = $derived(!parts.readOnly && !parts.data.gone);
  function seeNew() {
    const s = body && scrollerOf(body);
    if (!s || !newField) return;
    const past = newField.getBoundingClientRect().bottom + 8 - (s.getBoundingClientRect().bottom - footTall);
    if (past > 0) s.scrollTop += past;
  }
  async function add() {
    const name = newName.trim();
    if (!name) return void (adding = false);
    newName = "";
    const id = await addLine(parts.data, name);
    if (gone) return;
    if (id == null) {
      // (Not made, and said: its words are there again.)
      newName ||= name;
      adding = true;
      return;
    }
    const i = parts.lines.findIndex((l) => l.id === id);
    if (i >= 0 && (!cut || whole || i < count)) return;
    if (i < 0) store.showToast(() => t("“{name}” is added. A filter keeps it out of this list.", { name }));
    else store.showToast(() => t("“{name}” is added, further down.", { name }), { label: () => t("Show"), run: () => gone || go(id, "name") });
  }
  function addKeys(e: KeyboardEvent) {
    if (composing(e)) return;
    e.stopPropagation();
    if (e.key === "Enter") void add();
    // (Kept, and the keyboard goes on from there.)
    else if (e.key === "Tab") return addLeft();
    else if (e.key === "Escape") {
      newName = "";
      adding = false;
      flushSync();
      root?.querySelector<HTMLElement>(".lt-add")?.focus({ preventScroll: true });
    } else return;
    e.preventDefault();
  }
  function addLeft(): Promise<void> | void {
    if (!adding) return;
    adding = false;
    if (newName.trim()) return add();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="lt"
  data-body
  use:quietOut
  in:bodyIn|global
  out:bodyOut|global
  onoutrostart={leaves}
  class:dots
  class:slid
  class:on={more}
  role="grid"
  aria-label={parts.list.name || (parts.data.board ?? parts.data.kind)?.name}
  aria-rowcount={drawn.length + 2}
  aria-colcount={cols.length}
  tabindex={inside ? -1 : 0}
  bind:this={root}
  style:--cols={sizes.map((w) => `${w}px`).join(" ")}
  style:--wide="{wide}px"
  style:--far="{far}px"
  style:--part="{part}px"
  style:--run="{far ? room.width - part : 0}px"
  style:--above="{above}px"
  onfocus={(e) => e.target === root && focusIn()}
  onfocusin={cameIn}
  onfocusout={wentOut}
  onkeydown={keys}
  onkeyup={(e) => e.key === "Shift" && resized()}
>
  <div class="lt-head">
    <div class="lt-line">
      <div class="lt-cols" class:lt-slides={far > 0} role="row" tabindex="-1" aria-rowindex={1}>
        {#each cols as c, i (c.col)}
          {@const by = parts.list.sort[0]?.by === c.col ? parts.list.sort[0] : null}
          <!-- svelte-ignore a11y_interactive_supports_focus (its button does) -->
          <div
            class="lt-h"
            class:right={c.right}
            class:on={!!by}
            class:calc={c.field?.type === "calc"}
            class:carried={carried?.i === i}
            role="columnheader"
            aria-label={c.name}
            aria-colindex={i + 1}
            aria-sort={by ? (by.down ? "descending" : "ascending") : "none"}
            style:transform={carried?.i === i ? `translateX(${carried.x}px)` : undefined}
            oncontextmenu={(e) => headMenu(e, c)}
          >
            <button class="by" data-h={c.col} tabindex="-1" aria-disabled={parts.readOnly || undefined} onpointerdown={(e) => carry(e, i)} onclick={() => sortNow(c.col)}
              ><span class="says" data-tip={c.name} data-tip-cut>{#if c.field?.type === "calc"}<i aria-hidden="true">ƒ</i>{/if}{c.name}</span>{#if by}<Icon name={by.down ? "chev-down" : "chev-up"} size={13} stroke={2.2} />{/if}</button
            >
            {#if !parts.readOnly}
              <button class="menu" class:open={menu?.col === c.col} tabindex="-1" aria-label={t("More about “{name}”", { name: c.name })} aria-haspopup="menu" aria-expanded={menu?.col === c.col} onclick={(e) => headMenu(e, c)}><Icon name="more" size={15} /></button>
              <!-- svelte-ignore a11y_no_static_element_interactions (by the keys: Shift and an arrow on its head) -->
              <span class="lt-edge" class:held={pulled?.i === i} onpointerdown={(e) => pullEdge(e, i)} ondblclick={() => c.w != null && set({ columns: ownWidth(columnsNow(), c.col) })}></span>
            {/if}
            {#if menu?.col === c.col}
              <ListMenu by={menu.by} label={c.name} lines={linesOf(c)} onClose={(byKey) => ((menu = null), byKey && go("head", at?.row === "head" ? at.col : c.col))} />
            {/if}
          </div>
        {/each}
      </div>
      {#if carried && carried.to !== carried.i && carried.to !== carried.i + 1}
        <span class="lt-mark" style:left="{startOf(carried.to) - (body?.scrollLeft ?? 0) + 9}px"></span>
      {/if}
    </div>
    {#if !parts.readOnly}
      <button class="lt-all" class:open={all} bind:this={allBy} tabindex="-1" aria-label={t("Columns")} data-tip={t("Columns")} aria-haspopup="menu" aria-expanded={all} onclick={() => (all = !all)}><Icon name="plus" size={15} stroke={1.9} /></button>
      {#if all && allBy}<ListMenu by={allBy} label={t("Columns")} lines={allLines} onClose={(byKey) => ((all = false), byKey && allBy?.focus({ preventScroll: true }))} />{/if}
    {/if}
    {#if far > 0}
      <span class="lt-thumb" class:held={pulling} aria-hidden="true" onpointerdown={pullThumb}></span>
    {/if}
  </div>

  {#if !drawn.length}<NoLines {...parts} />{/if}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (its keys: `keys`) -->
  <div class="lt-body" role="rowgroup" bind:this={body} onscroll={sideways} onclick={press} onpointerover={pointed}>
    {#each rows.pieces as p (p.key)}
      {#if p.i < 0}
        <div class="lt-gap" role="presentation" style:height="{p.gap}px"></div>
      {:else}
        {@const line = drawn[p.i]}
        <div class="lt-r" role="row" aria-rowindex={p.i + 2} data-id={line.id}>
          <div class="lt-cells" role="presentation" use:put={rowHtml(line, cols, sizes, parts.data, cellsOf(line))}></div>
          {#if edit?.id === line.id}
            {@const i = cols.findIndex((x) => x.col === edit!.col)}
            {@const c = cols[i]}
            {#key edit.col}{#if c?.field}
              <div class="lt-edit" class:right={c.right} role="gridcell" aria-colindex={i + 1} style:left="{startOf(i) + 3}px" style:width="{sizes[i] + (i === cols.length - 1 ? 6 : -6)}px">
                <CellEdit of={{ note: line.id }} field={c.field} cell={cellsOf(line)[c.field.id]} first={edit.first} onLeave={leftAt(line.id, c.col)} />
              </div>
            {:else if c}
              <div class="lt-edit name" role="rowheader" style:left="17px" style:width="{sizes[0] - 20}px">
                <input bind:this={nameField} value={noteTitle(line.note)} use:focusSelect use:keptAtFlush={() => nameLeft(line.id, nameField?.value)} maxlength="200" autocomplete="off" spellcheck="false" aria-label={t("Name")} onkeydown={(e) => nameKeys(e, line.id)} use:holdKeys={() => !!edit} onblur={(e) => leftByHand(e) && void nameLeft(line.id, e.currentTarget.value)} />
              </div>
            {/if}{/key}
          {/if}
        </div>
      {/if}
    {/each}
  </div>

  {#if cut}
    <div class="lt-under all" role="row">
      <div role="gridcell" style:display="contents">
        <button onclick={() => showAll(!whole)}><span class="sign"><Icon name={whole ? "chev-up" : "chev-down"} size={14} stroke={2} /></span>{whole ? t("Show the first {n}", { n: FIRST_ROWS }) : t("Show all {n}", { n: counted(drawn.length) })}</button>
      </div>
    </div>
  {/if}
  {#if canAdd}
    <div class="lt-under" role="row">
      <div role="gridcell" style:display="contents">
        {#if adding}
          <label class="lt-new"
            ><span class="sign"><Icon name="plus" size={14} stroke={1.9} /></span><input bind:this={newField} bind:value={newName} use:focusSelect use:keptAtFlush={addLeft} maxlength="200" autocomplete="off" spellcheck="false" placeholder={t("Its name")} aria-label={t("Add: its name")} onkeydown={addKeys} use:holdKeys={() => adding} onblur={(e) => leftByHand(e) && void addLeft()} /></label
          >
        {:else}
          <button class="lt-add" onclick={() => (adding = true)}><span class="sign"><Icon name="plus" size={14} stroke={1.9} /></span>{t("Add")}</button>
        {/if}
      </div>
    </div>
  {/if}
  {#if count && (!quiet || (!parts.readOnly && !adding))}
    <div
      class="lt-foot"
      class:quiet
      role="row"
      tabindex="-1"
      aria-rowindex={drawn.length + 2}
      use:footGrows={quiet}
    >
      <div class="lt-line"><div class="lt-cols" class:lt-slides={far > 0} role="presentation"><Foot {...parts} {cols} /></div></div>
    </div>
  {/if}
  <span class="lt-on" aria-hidden="true"></span>
</div>
