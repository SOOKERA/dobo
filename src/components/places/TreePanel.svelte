<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The tree of boards and folders, at the board's left (lib/tree.svelte.ts): each space's main
  // board first, then its boards, then its folders; inside every folder its boards before its
  // folders, a faint guide line for each level, a board's note count at its right. In All, Work's
  // tree, then Personal's. A click opens a board or a folder (a main board's row in All shows that
  // space); a folder's chevron folds it. The keyboard: a WAI-ARIA tree (arrows, Home / End,
  // Enter), F2 renames, Alt+↑ / Alt+↓ move a row among its kind, Shift+F10 its menu. Over the
  // board (no room to push it), a pick, a click away or Esc closes it.
  // Above the boards, the Calendar: a row of its own that opens it (lit while it is open; a board
  // picked then closes it and opens that board). Once a first page exists, Recent under it, which
  // opens the same way, and what is pinned: shortcuts to boards and notes, in their own order (drag
  // them, or Alt+↑ / Alt+↓). The folders are then kept short (lib/treeShort.ts): one open at a time,
  // and round one opened inside another, the last two things opened there and "2 more in Studio".
  // Making and tidying (lib/placeUi, lib/placeEdit): "New board" and "New folder" at its foot, a
  // new one's name typed in its row; a double-click renames; a right-click gives a row's menu;
  // rows are dragged to reorder them or put them in a folder (a thin line where it lands, the rows
  // making room); a note carried from the board lights the board it would go to, or the folder it
  // would become a board in (lib/noteDrop.ts).
  import { tick, untrack } from "svelte";
  import { flip } from "svelte/animate";
  import Icon from "../Icon.svelte";
  import NameField from "./NameField.svelte";
  import { openCalendar as openIt } from "../../lib/calendarUi.svelte";
  import ThingSign from "../page/ThingSign.svelte";
  import BoardSign from "./BoardSign.svelte";
  import LookSwatch from "../style/LookSwatch.svelte";
  import { look } from "../../lib/look.svelte";
  import { store } from "../../lib/store.svelte";
  import { tree } from "../../lib/tree.svelte";
  import { askBeforeDelete, placeUi } from "../../lib/placeUi.svelte";
  import { movePin, pinnedRows, recent, thingMenu, type ThingRow } from "../../lib/recent.svelte";
  import { folderKey } from "../../lib/noteDrop";
  import { endBoard, ends, openCard } from "../../lib/things.svelte";
  import { page } from "../../lib/page.svelte";
  import { pushLayer } from "../../lib/layers";
  import { mainBoardName } from "../../lib/places";
  import { depthIn, draftIndex, newPlaceParent, nudge, treeDrop, type TreeDrop } from "../../lib/placeEdit";
  import { foldersAbove, mainKey, placeKey, treeHeadDrop, treeKey, treeRows, upToCalendar, type TreeRow } from "../../lib/placeNav";
  import { heldBy } from "../../lib/looks";
  import { holdHand } from "../../lib/dragHand";
  import { isMenuKey, openedByKey } from "../../lib/rightclick.svelte";
  import { reduced, GLIDE, glide, fold as foldIn, fadeQuick } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import { wall } from "../../lib/wall.svelte";
  import { wallMarked } from "../../lib/wallView";
  import type { Space } from "../../lib/types";

  let { over = false }: { over?: boolean } = $props();
  // The head level with the board's top row: the path bar's Back, or on a main board the Inbox
  // strip's head (placeNav `treeHead`).
  let drop = $derived(treeHeadDrop(!!store.openPlace || store.calendar.open, heldBy(look.showActive) !== "none", store.zoom));
  const uid = $props.id();

  let spaces = $derived<Space[]>(store.view === "all" ? ["work", "personal"] : [store.view]);
  let rows = $derived(treeRows(store.places, spaces, tree.folded, store.shown, tree.hidden));
  /** The rows of what is open (in All at its top, both main boards; none while the Calendar or Recent
   * is). */
  let openKeys = $derived.by(() => {
    if (store.calendar.open || recent.open) return [];
    const id = store.openPlace?.id ?? null;
    if (id != null) return [placeKey(id)];
    return spaces.map(mainKey);
  });
  /** The Calendar's row is lit (Recent shows over it). */
  let calOpen = $derived(store.calendar.open && !recent.open);

  // ---- A new one's name field, among the rows ----
  let draft = $derived(placeUi.draft?.at === "tree" && spaces.includes(placeUi.draft.space) ? placeUi.draft : null);
  let draftAt = $derived(draft ? draftIndex(rows, draft.space, draft.parent, draft.kind) : -1);
  type Shown = { r: TreeRow; key: string } | { r: null; key: string; depth: number };
  let shown = $derived.by((): Shown[] => {
    const list: Shown[] = rows.map((r) => ({ r, key: r.key }));
    if (draft && draftAt >= 0) list.splice(draftAt, 0, { r: null, key: `new:${draft.n}`, depth: depthIn(rows, draft.parent) });
    return list;
  });
  let problem = $state("");
  // (The field's own words: a new board's, a new folder's, a rename's.)
  let renaming = $derived(placeUi.renaming?.at === "tree" ? placeUi.renaming.id : null);
  $effect.pre(() => {
    void renaming;
    void draft?.n;
    problem = "";
  });

  // ---- Rows that come and go: grown in or folded away when something was made, deleted, moved,
  // folded or unfolded here; at once when the tree shows another space. ----
  let moveUntil = 0;
  const soon = () => (moveUntil = performance.now() + 600);
  let placesSeen = untrack(() => store.places);
  $effect.pre(() => {
    const p = store.places;
    if (p !== placesSeen) {
      placesSeen = p;
      soon();
    }
  });
  // (Kept short, or the folders as they first are then: the rows that go and come do it in sight; not
  // as another space's tree takes this one's place.)
  const shortNow = () => `${spaces}|${[...tree.folded]}|${[...tree.hidden].map(([id, gone]) => `${id}:${[...gone]}`)}`;
  let shortSeen = untrack(shortNow);
  $effect.pre(() => {
    const now = shortNow();
    if (now === shortSeen) return;
    const same = shortSeen.split("|")[0] === `${spaces}`;
    shortSeen = now;
    if (same && untrack(() => store.begun)) soon();
  });
  // (Whether a name field shows among the rows, as a plain value: read by the rows' motion, also
  // while the tree leaves.)
  let fieldShown = false;
  $effect.pre(() => void (fieldShown = draftAt >= 0));
  function rowMotion(node: Element, { key }: { key: string }, opts?: { direction?: "in" | "out" | "both" }) {
    // (A place just made from its name field comes in where the field was: no second growing.)
    // (Made while its field still shows, or just after: the same.)
    const fromField = opts?.direction !== "out" && (key === placeUi.made || fieldShown);
    if (reduced() || performance.now() > moveUntil || fromField) return { duration: 0 };
    // (Kept short, rows go as others come: in step, so what is under them glides once, never down then
    // up again. `fold` plays its way out a fifth shorter.)
    if (store.begun) return foldIn(node, { duration: opts?.direction === "out" ? 325 : 260, y: -2, room: 1, show: 0.3 }, opts);
    return foldIn(node, { duration: 240, y: -2, room: 0.8, show: 0.3 }, opts);
  }
  function fieldMotion(node: Element, _p: unknown, opts?: { direction?: "in" | "out" | "both" }) {
    // (Saved, the field gives its place to the new row at once.)
    if (reduced() || (opts?.direction === "out" && placeUi.made)) return { duration: 0 };
    return foldIn(node, { duration: 240, y: -2, room: 0.8, show: 0.3 }, opts);
  }

  // ---- What is pinned ----
  let pins = $derived(store.begun ? pinnedRows() : []);
  /** Pins come and go in sight, but not as another space's take their place. */
  let pinsUntil = 0;
  let pinsSeen = untrack(() => `${spaces}|${pins.map((p) => p.address)}`);
  $effect.pre(() => {
    const now = `${spaces}|${pins.map((p) => p.address)}`;
    if (now !== pinsSeen && now.split("|")[0] === pinsSeen.split("|")[0]) pinsUntil = performance.now() + 600;
    pinsSeen = now;
  });
  function pinMotion(node: Element, _p: unknown, opts?: { direction?: "in" | "out" | "both" }) {
    if (reduced() || performance.now() > pinsUntil) return { duration: 0 };
    return foldIn(node, { duration: 240, y: -2, room: 0.8, show: 0.3 }, opts);
  }
  /** A board or folder picked. The board open already, on its Page side under a note's page, the Calendar
   * or Recent: as it was left, not its columns. */
  function goPlace(id: number) {
    if (store.openPlace?.id !== id || page.side !== id) return store.goPlace(id);
    void page.leave(true);
    store.closeCalendar();
  }
  function openPin(r: ThingRow) {
    if (justDragged) return;
    recent.close();
    if (r.place) goPlace(r.place.id);
    else openCard(r.note!.id, "menu");
    if (over) tree.close();
  }
  function pinMenu(e: MouseEvent | KeyboardEvent, r: ThingRow) {
    e.preventDefault();
    e.stopPropagation();
    let at = "clientX" in e ? { x: e.clientX, y: e.clientY } : null;
    if (!at) {
      const b = (e.currentTarget as HTMLElement).querySelector(".name")!.getBoundingClientRect();
      at = { x: b.left, y: b.bottom + 4 };
      openedByKey();
    }
    thingMenu(r, at, !("clientX" in e));
  }

  // The rows above the tree (the Calendar, Recent, the pins): ↑ / ↓ go from one to the next, and into
  // the tree under them.
  let aside = $state<HTMLElement>();
  const topRows = () => [...(aside?.querySelectorAll<HTMLElement>("[data-top-row]") ?? [])];
  let pinTab = $state<string | null>(null);
  let pinTabKey = $derived(pins.some((p) => p.address === pinTab) ? pinTab : (pins[0]?.address ?? null));
  function topKey(e: KeyboardEvent, pin?: ThingRow) {
    if (pin && isMenuKey(e)) return e.type === "keydown" ? pinMenu(e, pin) : e.preventDefault();
    const up = e.key === "ArrowUp";
    if ((!up && e.key !== "ArrowDown") || e.ctrlKey || e.metaKey || e.shiftKey || (e.altKey && !pin)) return;
    e.preventDefault();
    e.stopPropagation();
    if (pin && e.altKey) {
      const el = e.currentTarget as HTMLElement;
      void movePin(pin.address, pins.findIndex((p) => p.address === pin.address) + (up ? -1 : 1)).then(tick).then(() => el.isConnected && el.focus());
      return;
    }
    const all = topRows();
    const to = all.indexOf(e.currentTarget as HTMLElement) + (up ? -1 : 1);
    if (to >= all.length) focusRow(tabKey);
    else all[Math.max(0, to)]?.focus();
  }

  // A pin dragged among the others: a thin line where it lands.
  const PIN_H = 32;
  let pinsEl = $state<HTMLElement>();
  let pinDrag = $state<{ address: string; gap: number } | null>(null);
  function pressPin(e: PointerEvent, r: ThingRow) {
    if (e.button !== 0 || pins.length < 2) return;
    const [sx, sy] = [e.clientX, e.clientY];
    const from = pins.findIndex((p) => p.address === r.address);
    const row = e.currentTarget as HTMLElement;
    let letHand: (() => void) | null = null;
    const move = (ev: PointerEvent) => {
      if (!letHand) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        letHand = holdHand();
        store.carrying = true;
      }
      placeUi.chip = { kind: r.place ? "board" : "note", label: r.look.name, x: ev.clientX, y: ev.clientY, tilt: -1.5 };
      const b = pinsEl?.getBoundingClientRect();
      const gap = b && ev.clientY > b.top - 20 && ev.clientY < b.bottom + 20 ? Math.max(0, Math.min(pins.length, Math.round((ev.clientY - b.top + pinsEl!.scrollTop) / PIN_H))) : -1;
      pinDrag = { address: r.address, gap: gap === from || gap === from + 1 ? -1 : gap };
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      window.removeEventListener("keydown", key, true);
      if (!letHand) return;
      letHand();
      store.carrying = false;
      justDragged = true;
      setTimeout(() => (justDragged = false));
    };
    const up = () => {
      stop();
      const gap = pinDrag?.gap ?? -1;
      pinDrag = null;
      if (!letHand) return;
      const home = row.querySelector(".name")?.getBoundingClientRect();
      if (gap < 0) return land(home, false);
      void movePin(r.address, gap > from ? gap - 1 : gap)
        .then(tick)
        .then(() => {
          // (The others glide to their places: flip. It lies down in its own.)
          const b = pinsEl?.getBoundingClientRect();
          land(home && b ? new DOMRect(home.left, b.top - pinsEl!.scrollTop + pins.findIndex((p) => p.address === r.address) * PIN_H + (PIN_H - home.height) / 2, home.width, home.height) : home, false);
        });
    };
    const off = () => {
      if (pinDrag) pinDrag.gap = -1;
      up();
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !letHand) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      off();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
    window.addEventListener("keydown", key, true);
  }

  // ---- The keyboard: one row takes Tab (the one it was last on, else the open one) ----
  let listEl = $state<HTMLElement>();
  let rowsEl = $state<HTMLElement>();
  let active = $state<string | null>(null);
  let tabKey = $derived(active != null && rows.some((r) => r.key === active) ? active : (openKeys.find((k) => rows.some((r) => r.key === k)) ?? rows[0]?.key ?? null));
  const rowEl = (key: string) => listEl?.querySelector<HTMLElement>(`[data-key="${key}"]`) ?? null;
  function focusRow(key: string | null) {
    if (key == null) return;
    active = key;
    void tick().then(() => rowEl(key)?.focus({ preventScroll: false }));
  }
  // Opened by Ctrl+Shift+B: the keyboard comes into the tree, on what is open (once, as it shows):
  // the Calendar's row while the Calendar shows.
  let keysDone = 0;
  $effect(() => {
    const at = tree.keysAt;
    if (!at || at === keysDone || performance.now() - at > 1500) return;
    keysDone = at;
    // (Two frames: one for it to be in place, and the push's first frame laid out by the page
    // itself; the focus then reads a page already laid out, not the whole board pushed at once.
    // Smooth round S11.)
    requestAnimationFrame(() => requestAnimationFrame(() => (recent.open && recEl ? recEl.focus() : store.calendar.open && calEl ? calEl.focus() : focusRow(untrack(() => tabKey)))));
  });
  // A row deleted while the keyboard was on it or on its menu (the Delete key, its menu's
  // Delete): the keyboard goes to the row open now, else the one above it (never left on nothing).
  let deleting: { key: string; at: number; asks?: boolean } | null = null;
  // (Asked first, from its menu: however long the answer takes, then as any other.)
  let asked = false;
  $effect(() => {
    const b = ends.ask?.board.id;
    untrack(() => {
      const d = deleting;
      if (d && b != null && d.key === placeKey(b)) d.asks = asked = true;
      else if (asked) {
        asked = false;
        if (d) deleting = { key: d.key, at: performance.now() };
      }
    });
  });
  let rowsSeen = untrack(() => rows);
  $effect(() => {
    const now = rows;
    untrack(() => {
      const before = rowsSeen;
      rowsSeen = now;
      const d = deleting;
      if (!d || now.some((r) => r.key === d.key)) return;
      deleting = null;
      // (A board that asks first goes once it is answered: however long that took.)
      if (performance.now() - d.at > 5000 && !d.asks) return;
      const i = before.findIndex((r) => r.key === d.key);
      const above = before.slice(0, Math.max(0, i)).reverse().find((r) => now.some((x) => x.key === r.key))?.key;
      const to = openKeys.find((k) => now.some((r) => r.key === k)) ?? above ?? now[0]?.key ?? null;
      // (Decided once the row has gone: until then the keyboard may still be on it, leaving.)
      requestAnimationFrame(() => {
        const a = document.activeElement as HTMLElement | null;
        const row = a?.closest<HTMLElement>("[role=treeitem]");
        // (On nothing, on the row leaving, or still on the menu that deleted it, closing.)
        const lost = !a || a === document.body || !a.isConnected || (!!row && !rows.some((r) => r.key === row.dataset.key)) || !!a.closest(".ctx");
        if (lost) focusRow(to);
      });
    });
  });

  // A rename or a new one done: the keyboard back on its row (when it was in the field).
  let hadField = false;
  $effect(() => {
    const field = renaming != null || !!draft;
    untrack(() => {
      if (hadField && !field && (document.activeElement === document.body || !document.activeElement)) {
        const k = placeUi.focusKey ?? active;
        placeUi.focusKey = null;
        if (k && rows.some((r) => r.key === k)) focusRow(k);
      }
      hadField = field;
    });
  });

  function open(r: TreeRow) {
    if (justDragged) return;
    if (r.more) {
      // (What it stood for shows in its place, the keyboard on the first of them.)
      const first = treeRows(store.places, spaces, tree.folded, store.shown).find((x) => x.parent === r.parent && tree.hidden.get(r.more!.folder.id)?.has(x.place!.id));
      tree.showAll(r.more.folder.id);
      if (first && rowEl(r.key)?.contains(document.activeElement)) focusRow(first.key);
      return;
    }
    recent.close();
    if (r.kind === "main") {
      // In All, a main board's row shows that space (at its main board); in a space, its main board.
      if (store.view === "all") store.openMainOf(r.space);
      else store.goPlace(null);
    } else {
      goPlace(r.place!.id);
      // (An opened folder shows what it holds in the tree too.)
      if (r.kind === "folder" && !r.expanded && r.hasChildren) {
        soon();
        tree.setFolded([r.place!.id], false);
      }
    }
    active = r.key;
    if (over) tree.close();
  }
  let calEl = $state<HTMLElement>();
  let recEl = $state<HTMLElement>();
  function openCalendar(e: MouseEvent) {
    recent.close();
    openIt(e);
    if (over) tree.close();
  }
  function openRecent(e: MouseEvent) {
    recent.show(e.detail === 0, recEl ?? null);
    if (over) tree.close();
  }
  function fold(r: TreeRow, open: boolean) {
    if (!r.place) return;
    soon();
    tree.setFolded([r.place.id], !open);
    // (Folded with the keyboard on something in it: up to it.)
    if (!open && active != null && !rows.some((x) => x.key === active)) active = r.key;
  }
  /** A row's menu: at the pointer, or (from the keyboard) under its name. */
  function menuOf(r: TreeRow, at: { x: number; y: number } | null) {
    if (r.more) return;
    let p = at;
    if (!p) {
      const b = rowEl(r.key)?.querySelector(".name")?.getBoundingClientRect();
      if (!b) return;
      p = { x: b.left, y: b.bottom + 4 };
      openedByKey();
    }
    active = r.key;
    deleting = { key: r.key, at: performance.now() };
    placeUi.openMenu(p, r.kind === "main" ? { kind: "main", space: r.space } : { kind: "place", place: r.place!, at: "tree" }, !at);
  }
  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const at = rows.findIndex((r) => r.key === (document.activeElement as HTMLElement | null)?.dataset?.key);
    const r = rows[at];
    if (r && isMenuKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === "keydown") menuOf(r, null);
      return;
    }
    // Alt+↑ / Alt+↓: the row one up or down among its kind, in its folder.
    if (r?.place && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      e.stopPropagation();
      const { id, parent_id } = r.place;
      const to = nudge(store.places, id, e.key === "ArrowUp" ? -1 : 1);
      // (Among all that its folder holds, in sight.)
      if (to && parent_id != null) tree.showAll(parent_id);
      if (to) void tick().then(() => moveRow(r.key, id, to.parent, to.sort)).then(() => focusRow(r.key));
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // Delete: the same as its menu's Delete… (asked first when something is in it).
    if (r?.place && e.key === "Delete" && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      const p = r.place;
      deleting = { key: r.key, at: performance.now() };
      // (Once a first page exists, a board's question is the one it asks everywhere: EndAsk.)
      if (store.begun && p.kind === "board") {
        deleting.asks = true;
        const d = deleting;
        return void endBoard(p, "trash").then((gone) => !gone && deleting === d && ((deleting = null), focusRow(r.key)));
      }
      // (Nothing in it: deleted at once, as from the menu; Undo brings it back.)
      if (!askBeforeDelete(p)) return void store.deletePlace(p);
      const b = rowEl(r.key)?.querySelector(".name")?.getBoundingClientRect();
      if (b) placeUi.openMenu({ x: b.left, y: b.bottom + 4 }, { kind: "place", place: p, at: "tree" }, true, true);
      return;
    }
    if (r?.place && e.key === "F2") {
      e.preventDefault();
      e.stopPropagation();
      placeUi.startRename(r.place);
      return;
    }
    // Esc beside the board (pushed): the keyboard goes back to the board, the tree stays open (and
    // a docked panel never hides from here). Over the board, Esc closes it (its layer).
    if (e.key === "Escape" && !over) {
      e.preventDefault();
      e.stopPropagation();
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    // (↑ on the first row: up to the last row above the tree, as ↓ comes down from it; Home: to the
    // first of them, the Calendar's.)
    if (!e.shiftKey && upToCalendar(at, e.key) && calEl) {
      e.preventDefault();
      e.stopPropagation();
      (e.key === "Home" ? calEl : topRows().at(-1))?.focus();
      return;
    }
    const a = treeKey(rows, at < 0 ? 0 : at, e.key);
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    if ("focus" in a) focusRow(rows[a.focus]?.key ?? null);
    else if ("fold" in a) {
      const f = rows.find((x) => x.key === a.fold);
      if (f) fold(f, a.open);
    } else open(rows[a.go]);
  }

  // Over the board, the tree is a drawer: Tab and Shift+Tab stay inside it (Esc, a pick or a
  // click away closes it, the keyboard going back to the Boards button).
  function trap(e: KeyboardEvent) {
    // (Used with the keyboard: closing gives the keyboard back to the Boards button.)
    if ((e.target as HTMLElement).tagName !== "INPUT") tree.keyed = true;
    if (!over || e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
    const aside = e.currentTarget as HTMLElement;
    const all = [...aside.querySelectorAll<HTMLElement>('button:not([disabled]), input, [tabindex="0"]')].filter((x) => x.getClientRects().length);
    if (!all.length) return;
    const i = all.indexOf(document.activeElement as HTMLElement);
    const to = e.shiftKey ? (i <= 0 ? all.length - 1 : null) : i === all.length - 1 || i < 0 ? 0 : null;
    if (to == null) return;
    e.preventDefault();
    all[to].focus();
  }

  // What is open shows in the tree: the folders above it unfold.
  $effect(() => {
    const id = store.openPlace?.id ?? null;
    untrack(() => {
      const above = foldersAbove(store.places, id).filter((f) => tree.folded.has(f));
      if (above.length) (soon(), tree.setFolded(above, false));
    });
  });

  // (And in sight in the list, once the first page exists: in a long tree, what is open from elsewhere
  // could be rows away. Once the rows have moved.)
  let scrolledIn = false;
  $effect(() => {
    const key = openKeys.length === 1 ? openKeys[0] : null;
    if (key == null || !store.begun) return;
    const go = (behavior: ScrollBehavior) => rowEl(key)?.scrollIntoView({ block: "nearest", behavior });
    if (!scrolledIn) {
      scrolledIn = true;
      return go("instant");
    }
    const t = setTimeout(() => !store.carrying && go(reduced() ? "instant" : "smooth"), 260);
    return () => clearTimeout(t);
  });

  // ---- The highlight glides from the row that was open to the one opened ----
  // (Only within the same tree: from another space's, the rows changed at once, and the highlight
  // shows at once too, never gliding out of an empty spot.)
  let was: DOMRect | null = null;
  let wasSpaces = "";
  $effect.pre(() => {
    void [openKeys, calOpen, recent.open];
    untrack(() => {
      // (From the Calendar's row and Recent's too, and into them.)
      const el = aside?.querySelector<HTMLElement>(".cal .hl") ?? listEl?.querySelector<HTMLElement>(".row.open .hl");
      was = el && (openKeys.length === 1 || calOpen || recent.open) ? el.getBoundingClientRect() : null;
    });
  });
  $effect(() => {
    const keys = openKeys;
    void [calOpen, recent.open];
    const now = spaces.join();
    untrack(() => {
      const from = was;
      const same = wasSpaces === now;
      was = null;
      wasSpaces = now;
      const top = calOpen ? calEl : recent.open ? recEl : null;
      if (!from || !same || (keys.length !== 1 && !top) || reduced()) return;
      const el = (top ?? rowEl(keys[0]))?.querySelector<HTMLElement>(".hl");
      const to = el?.getBoundingClientRect();
      if (!el || !to || !to.height) return;
      const dy = from.top - to.top;
      if (Math.abs(dy) < 1) return;
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 300, easing: GLIDE });
    });
  });

  // ---- Over the board: Esc, and a click away, close it ----
  $effect(() => {
    if (!over) return;
    return pushLayer(() => tree.close());
  });

  // ---- A row dragged: a thin line where it lands (the rows after it making room), or a folder
  // lit to go inside it. Never into itself or one inside it; the main boards stay. ----
  /** The room the rows make where the line is. */
  const ROOM = 8;
  let drag = $state<{ key: string; id: number; drop: TreeDrop } | null>(null);
  let justDragged = false;
  let line = $derived.by(() => {
    const d = drag?.drop;
    if (!d || !("line" in d) || !rowsEl) return null;
    const at = rows[d.line];
    const prev = rows[d.line - 1];
    const sameGroup = at && at.kind !== "main";
    const el = sameGroup ? rowEl(at.key) : prev ? rowEl(prev.key) : null;
    if (!el) return null;
    const top = sameGroup ? el.offsetTop + (ROOM - 2) / 2 : el.offsetTop + el.offsetHeight + (ROOM - 2) / 2;
    return { top, depth: d.depth, from: sameGroup ? d.line : -1 };
  });
  /** How far a row moves down to make room for the line. */
  function roomFor(i: number): number {
    if (!line || line.from < 0 || i < line.from) return 0;
    const r = rows[i];
    const first = rows[line.from];
    return r && first && r.space === first.space ? ROOM : 0;
  }
  let intoKey = $derived(drag?.drop && "into" in drag.drop ? placeKey(drag.drop.into) : null);

  /** The row under a point of the window, and how far down it (0 to 1): by the rows' own places,
   * never their moving room. */
  function rowAt(y: number): { i: number; frac: number } | null {
    if (!rowsEl || !rows.length) return null;
    const top = rowsEl.getBoundingClientRect().top;
    const yy = y - top;
    let best: { i: number; frac: number } | null = null;
    let bestD = Infinity;
    rows.forEach((r, i) => {
      const el = rowEl(r.key);
      if (!el) return;
      const a = el.offsetTop;
      const b = a + el.offsetHeight;
      const d = yy < a ? a - yy : yy > b ? yy - b : 0;
      if (d < bestD) {
        bestD = d;
        best = { i, frac: Math.max(0, Math.min(1, (yy - a) / (b - a))) };
      }
    });
    return best;
  }

  function press(e: PointerEvent, r: TreeRow) {
    if (e.button !== 0 || !r.place || renaming != null) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, .chev")) return;
    const sx = e.clientX;
    const sy = e.clientY;
    const p = r.place;
    let started = false;
    let lastY = sy;
    let springKey: string | null = null;
    let springTimer: ReturnType<typeof setTimeout> | null = null;
    let scroll: ReturnType<typeof setInterval> | null = null;
    // (The hand on a layer of its own, not on <body>: the whole page isn't restyled. App audit
    // speed M1.)
    let letHand: (() => void) | null = null;
    const ghost = (x: number, y: number) => {
      placeUi.chip = { kind: p.kind, label: p.name, x, y, tilt: -1.5 };
    };
    const retarget = (y: number) => {
      const at = rowAt(y);
      const drop = at ? treeDrop(rows, store.places, p.id, at.i, at.frac) : null;
      drag = { key: r.key, id: p.id, drop };
      // Held over a folded folder: it unfolds. Over "2 more in Studio": they show.
      const more = at ? rows[at.i].more?.folder.id : undefined;
      const k = more ?? (drop && "into" in drop && tree.folded.has(drop.into) ? drop.into : null);
      const sk = k == null ? null : String(k);
      if (sk !== springKey) {
        springKey = sk;
        if (springTimer) clearTimeout(springTimer);
        springTimer = k == null ? null : setTimeout(() => (soon(), tree.setFolded([k], false)), 600);
      }
    };
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        started = true;
        store.carrying = true;
        placeUi.draft = null;
        // (Used now: a tree opened only for that field stays open.)
        tree.forField = false;
        letHand = holdHand();
        scroll = setInterval(() => {
          if (!listEl) return;
          const b = listEl.getBoundingClientRect();
          const edge = 28;
          const dy = lastY < b.top + edge ? -Math.ceil((b.top + edge - lastY) / 3) : lastY > b.bottom - edge ? Math.ceil((lastY - (b.bottom - edge)) / 3) : 0;
          if (dy) {
            listEl.scrollTop += dy;
            retarget(lastY);
          }
        }, 16);
      }
      lastY = ev.clientY;
      ghost(ev.clientX, ev.clientY);
      retarget(ev.clientY);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      if (springTimer) clearTimeout(springTimer);
      if (scroll) clearInterval(scroll);
      letHand?.();
      letHand = null;
      if (started) store.carrying = false;
    };
    const end = () => {
      justDragged = true;
      setTimeout(() => (justDragged = false));
    };
    const up = async () => {
      stop();
      if (!started) return;
      end();
      const drop = drag?.drop ?? null;
      if (!drop) return callOff();
      if ("into" in drop) {
        const folder = placeKey(drop.into);
        const to = rowEl(folder)?.querySelector(".name")?.getBoundingClientRect();
        const home = rowEl(r.key)?.querySelector(".name")?.getBoundingClientRect();
        const before = rects();
        // (Landing only once it's in: refused, the ghost goes back home.)
        const moved = await store.movePlace(p, drop.into);
        drag = null;
        land(moved ? to : home, moved);
        await tick();
        settle(before);
        if (moved) placeUi.lit(folder);
      } else await moveRow(r.key, p.id, drop.parent, drop.sort, true);
    };
    const callOff = () => {
      // Back where it was: the ghost glides home, the rows close their room.
      const home = rowEl(r.key)?.querySelector(".name")?.getBoundingClientRect();
      const before = rects();
      drag = null;
      land(home, false);
      void tick().then(() => settle(before));
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !started) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      stop();
      end();
      callOff();
    };
    const cancel = () => {
      stop();
      if (started) (end(), callOff());
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  }
  /** The ghost settles onto a row (into it: it goes in; home: it lies down there). */
  function land(to: DOMRect | undefined, into = true) {
    const c = placeUi.chip;
    if (!c) return;
    if (!to || reduced()) return void (placeUi.chip = null);
    placeUi.chip = { ...c, land: { x: to.left, y: to.top + to.height / 2, into } };
  }

  /** A row moved (dragged, or Alt+arrows): the rows glide from where they were to their new
   * places, the line's room closing in the same moment. */
  async function moveRow(key: string, id: number, parent: number | null, sort: number, dragged = false) {
    const p = store.places.find((x) => x.id === id);
    if (!p) return;
    const before = rects();
    const home = rowEl(key)?.querySelector(".name")?.getBoundingClientRect();
    const moved = await store.movePlace(p, parent, sort);
    drag = null;
    // (Unfolded to show where it went.)
    if (moved) placeUi.landed = parent;
    if (moved && store.begun) tree.reveal(id);
    else if (moved && parent != null && tree.folded.has(parent)) tree.setFolded([parent], false);
    await tick();
    const to = rowEl(key)?.querySelector(".name")?.getBoundingClientRect();
    if (dragged) land(moved ? to : home, false);
    settle(before);
  }
  /** Where each row is on screen now (with the room it makes). */
  function rects(): Map<string, DOMRect> {
    const out = new Map<string, DOMRect>();
    for (const el of rowsEl?.querySelectorAll<HTMLElement>("[data-key]") ?? []) out.set(el.dataset.key!, el.getBoundingClientRect());
    return out;
  }
  /** The rows glide from where they were to where they are. */
  function settle(before: Map<string, DOMRect>) {
    if (reduced()) return;
    for (const el of rowsEl?.querySelectorAll<HTMLElement>("[data-key]") ?? []) {
      const a = before.get(el.dataset.key!);
      if (!a) continue;
      const dy = a.top - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 280, easing: GLIDE });
    }
  }

  /** A name field (and what's wrong with its name) kept in sight in the list, once it has grown in. */
  function reveal(node: HTMLElement) {
    const t = setTimeout(() => node.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" }), 250);
    return { destroy: () => clearTimeout(t) };
  }

  /** A row's place in its level, for screen readers. */
  function posOf(r: TreeRow): { pos: number; size: number } {
    const sibs = rows.filter((x) => x.space === r.space && x.parent === r.parent && x.depth === r.depth);
    return { pos: sibs.indexOf(r) + 1, size: sibs.length };
  }
  const nameOf = (r: TreeRow) => (r.kind === "main" ? mainBoardName(r.space) : r.more ? t("{n} more in {folder}", { n: r.more.n, folder: r.more.folder.name }) : r.place!.name);
  /** Where a carried note would go, for a row it can be dropped on (a folder: a board there). */
  const noteKey = (r: TreeRow) => (r.kind === "main" ? `main:${r.space}` : r.kind === "board" ? `board:${r.place!.id}` : r.kind === "folder" ? folderKey(r.place!.id) : null);

  /** The tree's empty space: New board / New folder where the foot's buttons make them. */
  function emptyMenu(e: MouseEvent) {
    if (e.defaultPrevented || (e.target as HTMLElement).closest("[data-key], input")) return;
    e.preventDefault();
    const open = store.openPlace;
    placeUi.openMenu({ x: e.clientX, y: e.clientY }, { kind: "empty", space: open?.space ?? store.space, parent: newPlaceParent(open), at: "tree" });
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Tab stays inside, over the board) -->
<aside class="tree" class:over bind:this={aside} id="boards-tree" aria-label={t("Boards and folders")} data-tree onkeydown={trap} onpointerdown={() => (tree.keyed = false)}>
  <!-- What a board's chip says (the rows with one are described by it). -->
  <span class="visually-hidden" id="{uid}-own">{t("Its own look")}</span>
  <span class="visually-hidden" id="{uid}-wall">{t("Opens on its wall")}</span>
  <div class="head" style:--drop="{drop}px">
    <span class="title">{t("Boards")}</span>
    <button class="close" aria-label={t("Hide the boards")} data-tip={t("Hide the boards")} data-tip-keys={over ? "Esc|Ctrl+Shift+B" : "Ctrl+Shift+B"} onclick={() => tree.close()}><Icon name="hide-left" size={16} stroke={2} /></button>
  </div>
  <div class="cal">
    <button
      class="row cal-row"
      class:open={calOpen}
      bind:this={calEl}
      data-top-row
      aria-current={calOpen ? "page" : undefined}
      onclick={openCalendar}
      onkeydown={(e) => topKey(e)}
    >
      {#if calOpen}<span class="hl" aria-hidden="true"></span>{/if}
      <span class="chev" aria-hidden="true"></span>
      <span class="ico"><Icon name="calendar" size={16} stroke={1.6} /></span>
      <span class="name">{t("Calendar")}</span>
    </button>
    {#if store.begun}
      <button class="row cal-row" class:open={recent.open} bind:this={recEl} data-top-row aria-current={recent.open ? "page" : undefined} onclick={openRecent} onkeydown={(e) => topKey(e)} transition:foldIn={{ duration: 240 }}>
        {#if recent.open}<span class="hl" aria-hidden="true"></span>{/if}
        <span class="chev" aria-hidden="true"></span>
        <span class="ico"><Icon name="clock" size={16} stroke={1.7} /></span>
        <span class="name">{t("Recent")}</span>
      </button>
    {/if}
  </div>
  {#if pins.length}
    <div class="pins" role="group" aria-labelledby="{uid}-pins" transition:pinMotion>
      <p class="pins-title" id="{uid}-pins">{t("Pinned")}</p>
      <div class="pins-list" class:dragging={!!pinDrag} bind:this={pinsEl}>
        {#each pins as p (p.address)}
          {@const n = p.place ? (store.boardCounts.get(placeKey(p.place.id)) ?? 0) : 0}
          {@const nk = p.place ? `board:${p.place.id}` : undefined}
          <div class="pin-cell" animate:flip={{ duration: reduced() ? 0 : 280, easing: glide }} transition:pinMotion>
            <button
              class="row cal-row"
              class:lifted={pinDrag?.address === p.address}
              class:drop={nk != null && placeUi.carry?.over === nk}
              data-top-row
              data-note-drop={nk}
              tabindex={p.address === pinTabKey ? 0 : -1}
              onfocus={() => (pinTab = p.address)}
              onclick={() => openPin(p)}
              onpointerdown={(e) => pressPin(e, p)}
              oncontextmenu={(e) => pinMenu(e, p)}
              onkeydown={(e) => topKey(e, p)}
            >
              <span class="chev" aria-hidden="true"></span>
              <span class="ico">{#if p.place}<BoardSign place={p.place.id} />{:else}<ThingSign look={p.look} />{/if}</span>
              <span class="name" data-tip={p.look.name} data-tip-cut>{p.look.name}</span>
              {#if n}<span class="count"><span aria-hidden="true">{n}</span><span class="visually-hidden">, {t("{n} notes", { n })}</span></span>{/if}
            </button>
          </div>
        {/each}
        {#if pinDrag && pinDrag.gap >= 0}<span class="line" style:top="{Math.max(0, pinDrag.gap * PIN_H - 1)}px" style:--d={0} aria-hidden="true"></span>{/if}
      </div>
    </div>
  {/if}
  <!-- (Cut at its foot, and its foot kept at the panel's, while the board is held under the Now
       card's room opening or closing: lib/roomHold.) -->
  <div class="list" bind:this={listEl} onkeydown={onKey} oncontextmenu={emptyMenu} role="presentation" data-held-clip>
    <!-- (In All, each space's main board heads its own group: Work's, then a gap, Personal's.) -->
    <div class="rows" role="tree" aria-label={t("Boards and folders")} bind:this={rowsEl} class:dragging={!!drag} class:short={store.begun}>
      {#each shown as s, i (s.key)}
        {#if s.r}
          {@const r = s.r}
          {@const ri = rows.indexOf(r)}
          {@const isOpen = openKeys.includes(r.key)}
          {@const p = posOf(r)}
          <!-- (An empty board's 0 goes with the first page: a long tree reads calmer.) -->
          {@const n = store.boardCounts.get(r.key) ?? 0}
          {@const count = r.kind === "folder" || r.more || (store.begun && !n) ? null : n}
          {@const nk = noteKey(r)}
          {@const editing = r.place != null && renaming === r.place.id}
          {@const own = r.kind !== "folder" && !r.more && look.hasOwn(r.key) ? look.boardLooks[r.key] : undefined}
          {@const onWall = r.kind !== "more" && wallMarked({ kind: r.kind, key: r.key }, (k) => wall.opensOn(k))}
          <!-- svelte-ignore a11y_click_events_have_key_events (the tree takes its keys: onKey) -->
          <div
            class="row {r.kind}"
            class:open={isOpen}
            class:group={r.kind === "main" && i > 0}
            class:lifted={drag?.key === r.key}
            class:drop={(nk != null && placeUi.carry?.over === nk) || intoKey === r.key}
            class:lit={placeUi.flash?.key === r.key}
            class:editing
            role="treeitem"
            data-key={r.key}
            data-note-drop={nk}
            data-spring={r.kind === "folder" && r.hasChildren && !r.expanded ? `fold:${r.place!.id}` : r.more ? `fold:${r.more.folder.id}` : undefined}
            tabindex={r.key === tabKey ? 0 : -1}
            aria-level={r.depth + 1}
            aria-posinset={p.pos}
            aria-setsize={p.size}
            aria-current={isOpen ? "page" : undefined}
            aria-describedby={[own ? `${uid}-own` : "", onWall ? `${uid}-wall` : ""].filter(Boolean).join(" ") || undefined}
            aria-selected={r.key === tabKey}
            aria-expanded={r.kind === "folder" && r.hasChildren ? r.expanded : undefined}
            style:--d={r.depth}
            style:translate={drag && roomFor(ri) ? `0 ${roomFor(ri)}px` : null}
            onclick={() => !editing && open(r)}
            ondblclick={() => r.place && !editing && placeUi.startRename(r.place)}
            onpointerdown={(e) => press(e, r)}
            oncontextmenu={(e) => {
              if (e.defaultPrevented || editing) return;
              e.preventDefault();
              menuOf(r, { x: e.clientX, y: e.clientY });
            }}
            onfocus={() => (active = r.key)}
            transition:rowMotion|global={{ key: r.key }}
          >
            {#each { length: r.depth } as _, l (l)}<span class="guide" style:--l={l} aria-hidden="true"></span>{/each}
            {#if isOpen}<span class="hl" aria-hidden="true"></span>{/if}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the keyboard folds with Left / Right) -->
            <span
              class="chev"
              class:shut={!r.expanded}
              aria-hidden="true"
              onclick={(e) => {
                if (r.kind !== "folder" || !r.hasChildren) return;
                e.stopPropagation();
                fold(r, !r.expanded);
              }}>{#if r.kind === "folder" && r.hasChildren}<Icon name="chev-down" size={12} stroke={2.2} />{/if}</span
            >
            <span class="ico">{#if r.kind === "board" && r.place}<BoardSign place={r.place.id} />{:else}<Icon name={r.more ? "more" : r.kind === "folder" ? "folder" : "board"} size={16} stroke={r.kind === "folder" ? 1.7 : 1.6} />{/if}</span>
            {#if editing}
              <NameField
                value={r.place!.name}
                placeholder={r.kind === "folder" ? t("Folder name") : t("Board name")}
                label={r.kind === "folder" ? t("Folder name") : t("Board name")}
                problem={(n) => placeUi.renameProblem(r.place!.id, n)}
                onProblem={(w) => (problem = w)}
                onSave={(n) => placeUi.saveRename(n)}
                onCancel={() => placeUi.cancelRename()}
                describedby="{uid}-problem"
              />
            {:else}
              <span class="name" data-tip={nameOf(r)} data-tip-cut>{nameOf(r)}</span>
              <!-- (Said with its name: a folder isn't a board, though both can be empty.) -->
              {#if r.kind === "folder"}<span class="visually-hidden">, {t("folder (in the tree)")}</span>{/if}
              <!-- A board with its own look: a tiny chip of it (the real texture), in the mode showing. -->
              {#if own}
                <!-- (Said as the row's description, never in its name: "Workshops, 1".) -->
                <span class="own" aria-hidden="true" data-tip={t("Its own look")} transition:fadeQuick={{ duration: 180 }}>
                  <LookSwatch look={look.dark && own.dark ? own.dark : own.light} w={16} h={11} />
                </span>
              {/if}
              <!-- A board that opens on its Wall: the Wall's mark, before its count (X-tree). (Said as
                   the row's description, as its own look.) -->
              {#if onWall}
                <span class="wall-mark" aria-hidden="true" data-tip={t("Opens on its wall")} transition:fadeQuick={{ duration: 180 }}><Icon name="wall" size={12} stroke={1.7} /></span>
              {/if}
              {#if count != null}<span class="count"><span aria-hidden="true">{count}</span><span class="visually-hidden">, {t("{n} notes", { n: count })}</span></span>{/if}
            {/if}
          </div>
          {#if editing && problem}
            <p class="problem" id="{uid}-problem" style:--d={r.depth} transition:foldIn={{ duration: 200 }} use:reveal>{problem}</p>
          {/if}
        {:else if draft}
          {@const d = draft}
          <div class="row new {d.kind}" style:--d={s.depth} transition:fieldMotion use:reveal>
            {#each { length: s.depth } as _, l (l)}<span class="guide" style:--l={l} aria-hidden="true"></span>{/each}
            <span class="chev" aria-hidden="true"></span>
            <span class="ico"><Icon name={d.kind === "folder" ? "folder" : "board"} size={16} stroke={d.kind === "folder" ? 1.7 : 1.6} /></span>
            {#key d.n}
              <NameField
                placeholder={d.kind === "folder" ? t("Folder name") : t("Board name")}
                label={d.kind === "folder" ? t("New folder") : t("New board")}
                problem={(n) => placeUi.draftProblem(n)}
                onProblem={(w) => (problem = w)}
                onSave={(n) => placeUi.saveDraft(n)}
                onCancel={() => placeUi.cancelDraft()}
                describedby="{uid}-problem"
              />
            {/key}
          </div>
          {#if problem}
            <p class="problem" id="{uid}-problem" style:--d={s.depth} transition:foldIn={{ duration: 200 }} use:reveal>{problem}</p>
          {/if}
        {/if}
      {/each}
      {#if line}
        <span class="line" style:top="{line.top}px" style:--d={line.depth} aria-hidden="true"></span>
      {/if}
    </div>
  </div>
  <!-- Making: in the folder open (on a board, its folder; else the top level). -->
  <div class="foot" data-held-foot>
    <button class="make" onclick={() => placeUi.startNew("board")}><span class="ico"><Icon name="plus" size={15} stroke={1.9} /></span><span>{t("New board")}</span></button>
    <button class="make" onclick={() => placeUi.startNew("folder")}><span class="ico"><Icon name="plus" size={15} stroke={1.9} /></span><span>{t("New folder")}</span></button>
  </div>
</aside>

<style>
  .tree {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 256px;
    display: flex;
    flex-direction: column;
    background: color-mix(in srgb, var(--ground) 94%, transparent);
    box-shadow: inset -1px 0 0 color-mix(in srgb, var(--ink) 7%, transparent);
  }
  /* Over the board: on the app's paper, lifted off the board by a soft shadow. */
  .tree.over {
    right: auto;
    left: 0;
    z-index: 21;
    background: var(--ground);
    box-shadow:
      1px 0 0 color-mix(in srgb, var(--ink) 7%, transparent),
      12px 0 32px rgba(30, 20, 10, 0.16);
  }
  :global([data-mode="dark"]) .tree.over {
    box-shadow:
      1px 0 0 rgba(255, 255, 255, 0.06),
      12px 0 32px rgba(0, 0, 0, 0.45);
  }
  /* On the app's 24 px column; its middle level with the Back and path beside it (the board's
     20 px top, then 34 px), or on a main board with the Inbox strip's head, a little lower
     (`--drop`: placeNav `treeHeadDrop`; it glides there with the board's own change, the rows
     with it); the close button over the counts. */
  .head {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    height: calc(54px + var(--drop, 0px));
    padding: calc(var(--s5) + var(--drop, 0px)) 18px 0 var(--s6);
    transition:
      height 0.3s var(--ease-glide),
      padding 0.3s var(--ease-glide);
  }
  @media (prefers-reduced-motion: reduce) {
    .head {
      transition: none;
    }
  }
  .title {
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .close {
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;
  }
  .close:hover {
    background: var(--hover);
    color: var(--ink);
  }
  /* The Calendar's row, above the boards (apart from them by a hairline), in line with them (the
     list's padding and its scroll bar's room). */
  .cal {
    flex: none;
    margin: 0 var(--s2) var(--s1);
    padding: var(--s1) 10px var(--s2) 0;
    box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .cal-row {
    /* (Level 0, as a space's main board.) */
    --d: 0;
    width: 100%;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
  }
  /* What is pinned: its word in the titles' hand, then its rows, apart from the tree by a hairline as
     the Calendar is. Many pins scroll among themselves: the tree keeps its room. */
  .pins {
    flex: none;
    margin: 0 var(--s2) var(--s1);
    padding-bottom: var(--s2);
    box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .pins-title {
    display: flex;
    align-items: center;
    height: 29px;
    margin: 0;
    padding: 4px 0 0 var(--s4);
    box-sizing: border-box;
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-base);
    color: var(--muted);
  }
  .pins-list {
    position: relative;
    max-height: 208px;
    overflow: hidden auto;
    scrollbar-gutter: stable;
  }
  .pins-list.dragging .row:hover {
    background: transparent;
    color: var(--soft);
  }
  /* What a folder kept short doesn't show: quieter than what it does. */
  /* (Brought into sight with the next row showing: a long tree says it goes on.) */
  .rows.short .row {
    scroll-margin-block: 36px;
  }
  .row.more:not(:hover),
  .row.more .ico {
    color: var(--muted);
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: var(--s1) var(--s2) var(--s5);
    scrollbar-gutter: stable;
  }
  .rows {
    display: flex;
    flex-direction: column;
  }
  /* A row: the guide lines of the levels above it, the chevron (folders), the icon, the name, the
     count. 18 px a level. */
  .row {
    --ind: 18px;
    /* (The chevrons on the app's 24 px column.) */
    --pad: 14px;
    position: relative;
    display: flex;
    align-items: center;
    height: 32px;
    padding: 0 var(--s3) 0 calc(var(--pad) + var(--d) * var(--ind));
    border-radius: var(--r-md);
    color: var(--soft);
    font-size: var(--t-md);
    cursor: pointer;
    user-select: none;
    outline: none;
    transition: background-color 0.15s, color 0.15s;
  }
  .row:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .row:focus-visible {
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  /* What is open: a soft fill (it glides from the row that was open) and the name in ink. */
  .hl {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: color-mix(in srgb, var(--ink) 8%, transparent);
    pointer-events: none;
  }
  .row.open {
    color: var(--ink);
  }
  .row.open .name {
    font-weight: 600;
  }
  /* The main board sits apart from the boards and folders below it; in All, the second space's
     main board starts its own group. */
  .row.main {
    margin-bottom: var(--s2);
  }
  .row.main.group {
    margin-top: var(--s5);
  }
  .guide {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--pad) + var(--l) * var(--ind) + 8px);
    width: 1px;
    background: color-mix(in srgb, var(--ink) 10%, transparent);
    pointer-events: none;
  }
  .chev {
    position: relative;
    flex: none;
    width: 16px;
    height: 16px;
    margin-right: 2px;
    display: grid;
    place-items: center;
    color: var(--muted);
    border-radius: 4px;
    transition: transform 0.22s var(--ease-glide), color 0.15s;
  }
  .chev.shut {
    transform: rotate(-90deg);
  }
  .row:hover .chev {
    color: var(--ink);
  }
  .ico {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    margin-right: var(--s2);
    color: var(--icon);
  }
  .row.open .ico {
    color: var(--ink);
  }
  .name {
    position: relative;
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* A board's own look: a tiny chip of it, beside its count. */
  .own {
    position: relative;
    flex: none;
    display: flex;
    margin-left: var(--s2);
    border-radius: 3px;
    overflow: hidden;
  }
  /* (Its edge over the picture, so a pale look still shows on the tree's paper.) */
  .own::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 14%, transparent);
    pointer-events: none;
  }
  /* A board that opens on its Wall: the Wall's mark in a small chip, before its count. */
  .wall-mark {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin-left: var(--s2);
    border-radius: 5px;
    background: var(--chip);
    color: var(--muted);
  }
  .row.open .wall-mark {
    color: var(--soft);
    background: color-mix(in srgb, var(--card) 70%, transparent);
  }
  .count {
    position: relative;
    flex: none;
    margin-left: var(--s2);
    min-width: 14px;
    text-align: right;
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  @media (prefers-reduced-motion: reduce) {
    .chev {
      transition: none;
    }
  }
  /* ---- Making and tidying ---- */
  .rows {
    position: relative;
  }
  /* While a row is dragged, the others make room smoothly where the line is. */
  .rows.dragging .row {
    transition:
      translate 0.18s var(--ease-glide),
      background-color 0.15s,
      color 0.15s;
  }
  .rows.dragging .row:hover {
    background: transparent;
  }
  .row.lifted {
    opacity: 0.38;
  }
  /* A drop target (a note over a board, a row over a folder): the accent's soft wash and ring. */
  .row.drop,
  .rows.dragging .row.drop {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--ink);
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .row.drop .ico {
    color: var(--accent);
  }
  /* Just made, moved or received: lit, then calm again. */
  .row.lit::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    pointer-events: none;
    animation: lit 1.3s var(--ease-glide) forwards;
  }
  @keyframes lit {
    0%,
    35% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  .row.editing,
  .row.new {
    cursor: default;
    color: var(--ink);
  }
  .row.editing:hover,
  .row.new:hover {
    background: transparent;
  }
  /* Where a dragged row lands: a thin line in the accent, at its level, a ring at its start. */
  .line {
    position: absolute;
    left: calc(14px + var(--d) * 18px + 20px);
    right: var(--s2);
    height: 2px;
    border-radius: 1px;
    background: var(--accent);
    pointer-events: none;
    animation: line-in 0.14s var(--ease-out);
  }
  .line::before {
    content: "";
    position: absolute;
    left: -6px;
    top: -2px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--accent);
    background: var(--ground);
  }
  @keyframes line-in {
    from {
      opacity: 0;
      transform: scaleX(0.92);
    }
  }
  /* What's wrong with a name, quietly, under its field. */
  .problem {
    margin: 2px 0 6px;
    padding: 0 var(--s3) 0 calc(14px + var(--d) * 18px + 42px);
    font-size: var(--t-sm);
    line-height: 1.35;
    color: var(--late-ink);
  }
  /* The foot: New board, New folder (quiet rows, a + where the rows have their icon). */
  .foot {
    flex: none;
    display: flex;
    flex-direction: column;
    /* (Its right edge where the rows' is: the list keeps its 10 px scrollbar's room.) */
    padding: var(--s2) calc(var(--s2) + 10px) var(--s3) var(--s2);
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .make {
    display: flex;
    align-items: center;
    height: 30px;
    padding: 0 var(--s3) 0 32px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--muted);
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;
  }
  .make .ico {
    color: var(--muted);
  }
  .make:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .make:hover .ico {
    color: var(--ink);
  }
  .make:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  @media (prefers-reduced-motion: reduce) {
    .rows.dragging .row {
      transition: none;
    }
    .row.lit::after,
    .line {
      animation: none;
    }
  }
</style>
