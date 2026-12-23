<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The right-click menu of a board or a folder (a row of the tree, a card in a folder, the path's
  // last part), of a main board's row, and of the empty space of the tree or of a folder: Open,
  // Customise this board… (and Use the main look, when it has its own), New board here, New
  // folder here, Rename, Move to…, Delete…, as each one allows (lib/placeUi). A board's has "Open as
  // a page", the one new line of a tree with no page; once a first page exists, Pin, "Make it a note
  // again" (when it has a note of its own) and Archive board too, and its Delete asks as everywhere
  // (EndAsk). A note pinned, or in Recent, has a short one. Shift+F10 or the
  // Menu key opens it too. Delete asks first when something is in it, saying plainly what happens
  // to it (placeEdit.ts `deleteAsk`); an empty one goes at once. Undo brings either back.
  // The board's menu look: at the pointer, arrows and Home / End move, Esc or a click away close
  // it and the keyboard goes back where it was. Between the list and the question, the card itself
  // grows or shrinks to the other's size (never folding to nothing, never taller than both),
  // staying whole inside the window. The Delete key opens it on the question (`ask`).
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { isPinned, recent, togglePin } from "../../lib/recent.svelte";
  import { endBoard, isKindBoard, openCard, unmakeBoard } from "../../lib/things.svelte";
  import { openBoard } from "../../lib/trail.svelte";
  import type { Ref } from "../../lib/types";
  import { kindLines } from "../../lib/kindLines.svelte";
  import { tree } from "../../lib/tree.svelte";
  import { look } from "../../lib/look.svelte";
  import { mainKey, placeKey } from "../../lib/placeNav";
  import { askBeforeDelete, placeUi, type MenuFor } from "../../lib/placeUi.svelte";
  import { atPointer, type Point } from "../../lib/rightclick.svelte";
  import { pushLayer } from "../../lib/layers";
  import { openedFrom, takeFocus } from "../../lib/modal";
  import { pop, reduced, GLIDE } from "../../lib/motion";
  import { keysText, t } from "../../lib/i18n.svelte";

  let { at, what, ask = false }: { at: Point; what: MenuFor; ask?: boolean } = $props();
  const motion = { y: -4, duration: 160 };

  interface Line {
    label: string;
    run: () => void;
    hint?: string;
    icon?: string;
    sep?: boolean;
    danger?: boolean;
    /** A danger with no rule of its own: the line before it begins that group. */
    joined?: boolean;
  }

  let el = $state<HTMLElement>();
  /** Delete's question, while it asks (from the Delete key: from the start). */
  let asking = $state<string | null>(untrack(() => (ask && what.kind === "place" ? askBeforeDelete(what.place) : null)));
  const askId = `place-ask-${Math.random().toString(36).slice(2, 8)}`;

  /** Closes this one (never another opened since). */
  const close = () => {
    if (placeUi.menu?.for === what) placeUi.menu = null;
  };
  /** Over the board, a pick closes the tree too. */
  const picked = () => {
    if (tree.over && what.kind !== "empty") tree.close();
  };

  const pinLine = (of: Ref): Line => ({ label: isPinned(of) ? t("Unpin") : t("Pin"), run: () => void togglePin(of) });

  /** "This is a…": in the menu's place. */
  const isLines = (of: Ref): Line[] => kindLines(of).map((l) => ({ label: l.label, icon: l.icon, run: () => l.run(at) }));

  /** A board's look: Customise this board… opens it and the Style panel on "This board"; Use the
   * main look takes its own look away (when it has one). */
  const lookLines = (key: string, go: () => void | Promise<void>): Line[] => [
    { label: t("Customise this board…"), run: () => (void look.customise(key, go), picked()) },
    ...(look.hasOwn(key) ? [{ label: t("Use the main look"), run: () => void look.useMainLook(key) }] : []),
  ];

  let lines = $derived.by((): Line[] => {
    const w = what;
    if (w.kind === "main") {
      const open = () => (store.view === "all" ? store.openMainOf(w.space) : store.goPlace(null));
      return [
        { label: t("Open"), run: () => (void open(), picked()) },
        ...lookLines(mainKey(w.space), open),
        { label: t("New board"), sep: true, run: () => placeUi.startNew("board", { parent: null, space: w.space }) },
        { label: t("New folder"), run: () => placeUi.startNew("folder", { parent: null, space: w.space }) },
      ];
    }
    if (w.kind === "empty")
      return [
        { label: t("New board"), run: () => placeUi.startNew("board", { parent: w.parent, space: w.space, at: w.at }) },
        { label: t("New folder"), run: () => placeUi.startNew("folder", { parent: w.parent, space: w.space, at: w.at }) },
      ];
    if (w.kind === "note") {
      const id = w.note;
      const n = store.noteById(id);
      return [
        { label: t("Open"), icon: "page", run: () => (openCard(id, "menu"), picked()) },
        ...(n && store.whereOf(n).at !== "inbox" ? [{ label: t("Show on its board"), run: () => (store.focusNote(id), picked()) }] : []),
        { ...pinLine({ note: id }), sep: true },
        ...isLines({ note: id }),
      ];
    }
    const p = w.place;
    const mine = store.begun && p.kind === "board";
    const tail: Line[] = [
      { label: t("Rename"), hint: w.at === "tree" && !w.path ? "F2" : undefined, sep: true, run: () => placeUi.startRename(p, w.at) },
      { label: t("Move to…"), run: () => placeUi.openPicker(at, { place: p.id }) },
      ...(mine ? [pinLine({ place: p.id }), ...isLines({ place: p.id })] : []),
      ...(mine && store.noteOfBoard(p.id) && !isKindBoard(p) ? [{ label: t("Make it a note again"), run: () => void unmakeBoard(p) }] : []),
      ...(mine ? [{ label: t("Archive board"), sep: true, run: () => void endBoard(p, "archive") }] : []),
      { label: t("Delete…"), danger: true, joined: mine, run: () => void remove() },
    ];
    // (From the path, the board already open: no Open, it would do nothing.)
    const here = w.path && store.openPlace?.id === p.id && !recent.open;
    if (p.kind === "board") return [...(here ? [] : [{ label: t("Open"), run: () => (recent.close(), store.goPlace(p.id), picked()) }]), { label: t("Open as a page"), icon: "page", run: () => (recent.close(), void openBoard(p.id, "page"), picked()) }, ...lookLines(placeKey(p.id), () => store.goPlace(p.id)), ...tail];
    return [
      ...(w.at === "cards" ? [{ label: t("Open"), run: () => store.goPlace(p.id) }] : []),
      { label: t("New board here"), sep: w.at === "cards", run: () => placeUi.startNew("board", { parent: p.id, space: p.space }) },
      { label: t("New folder here"), run: () => placeUi.startNew("folder", { parent: p.id, space: p.space }) },
      ...tail,
    ];
  });

  /** Delete…: at once when it holds nothing; else asked first, in its own words. */
  async function remove() {
    if (what.kind !== "place") return;
    const p = what.place;
    if (store.begun && p.kind === "board") {
      close();
      return void endBoard(p, "trash");
    }
    const ask = askBeforeDelete(p);
    if (!ask) {
      close();
      await store.deletePlace(p);
      return;
    }
    await swap(ask);
  }
  async function keep() {
    // (Asked by the Delete key: Keep is the end of it.)
    if (ask) return close();
    await swap(null);
    // (Not scrolled to while the card is still growing back: it would cut off its first line.)
    el?.querySelector<HTMLElement>(".danger")?.focus({ preventScroll: true });
  }

  /** From the list to the question, or back: the card goes from its size to the other's, the new
   * words fading in, and moves in when it would run out of the window. */
  async function swap(to: string | null) {
    const node = el;
    if (!node) return void (asking = to);
    const a = node.getBoundingClientRect();
    // (Opened above the pointer, for want of room below: it keeps its foot by the pointer, so
    // the question stays by the row it is about, growing and shrinking upward.)
    const up = motion.y > 0;
    asking = to;
    await tick();
    // (Its new words from their first line, whatever the old ones were scrolled to.)
    node.scrollTop = 0;
    if (up) {
      const r = node.getBoundingClientRect();
      // (In its host's own px: a menu among a folder's cards is at the notes' size.)
      const z = node.offsetHeight ? r.height / node.offsetHeight : 1;
      const dy = (a.bottom - r.bottom) / z;
      if (Math.abs(dy) > 0.5) node.style.top = `${(parseFloat(node.style.top || "0") + dy).toFixed(1)}px`;
    }
    fit(node);
    const b = node.getBoundingClientRect();
    if (reduced()) return;
    node.classList.add("sizing");
    const grow = node.animate(
      [
        { width: `${a.width}px`, height: `${a.height}px`, translate: `${(a.left - b.left).toFixed(1)}px ${(a.top - b.top).toFixed(1)}px` },
        { width: `${b.width}px`, height: `${b.height}px`, translate: "0px 0px" },
      ],
      { duration: 240, easing: GLIDE },
    );
    node.querySelector(".body")?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    const done = () => {
      node.classList.remove("sizing");
      node.scrollTop = 0;
    };
    void grow.finished.then(done, done);
  }
  /** Whole inside the window (the app's frame): moved left or up as much as it runs out. */
  function fit(node: HTMLElement): { dx: number; dy: number } {
    const r = node.getBoundingClientRect();
    const f = (node.closest(".shell") ?? document.documentElement).getBoundingClientRect();
    const right = Math.min(window.innerWidth, f.right) - 8;
    const bottom = Math.min(window.innerHeight, f.bottom) - 8;
    const left = Math.max(0, f.left) + 8;
    const top = Math.max(0, f.top) + 8;
    const dx = r.right > right ? Math.max(left - r.left, right - r.right) : r.left < left ? left - r.left : 0;
    const dy = r.bottom > bottom ? Math.max(top - r.top, bottom - r.bottom) : 0;
    if (dx) node.style.left = `${(parseFloat(node.style.left || "0") + dx).toFixed(1)}px`;
    if (dy) node.style.top = `${(parseFloat(node.style.top || "0") + dy).toFixed(1)}px`;
    return { dx, dy };
  }
  // Opened on the question (the Delete key): whole inside the window too, once laid out.
  $effect(() => {
    if (ask && el) fit(el);
  });

  // Esc (or Back) closes just it; a click away too; the keyboard goes back where it was.
  $effect(() => pushLayer(close));
  $effect(() => {
    const was = document.activeElement as HTMLElement | null;
    // (A question opened from one of its lines gives the keyboard back there too: the menu is gone by then.)
    if (el) openedFrom(el, was);
    const away = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) close();
    };
    setTimeout(() => window.addEventListener("pointerdown", away, true));
    el?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("pointerdown", away, true);
      const a = document.activeElement;
      if (was?.isConnected && was !== document.body && (!a || a === document.body || el?.contains(a))) was.focus({ preventScroll: true });
    };
  });
  function keys(e: KeyboardEvent) {
    const list = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
    const i = list.indexOf(document.activeElement as HTMLElement);
    // The question: Tab, Shift+Tab, ← and → go between Keep and Delete, never out of it.
    if (asking && (e.key === "Tab" || e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const back = e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey);
      list[(i + (back ? -1 : 1) + list.length) % list.length]?.focus();
      e.preventDefault();
      return;
    }
    // The list: Tab closes it, the keyboard going back where it was (not on to the next control).
    if (e.key === "Tab") {
      e.preventDefault();
      return close();
    }
    if (e.key === "ArrowDown") list[(i + 1) % list.length]?.focus();
    else if (e.key === "ArrowUp") list[(i - 1 + list.length) % list.length]?.focus();
    else if (e.key === "Home") list[0]?.focus();
    else if (e.key === "End") list[list.length - 1]?.focus();
    else return;
    e.preventDefault();
  }
  const label = $derived(what.kind === "place" ? (what.place.kind === "folder" ? t("Folder options") : t("Board options")) : what.kind === "note" ? t("Note options") : t("Boards and folders"));
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="ctx"
  class:asking={!!asking}
  role={asking ? "alertdialog" : "menu"}
  tabindex="-1"
  aria-label={label}
  aria-describedby={asking ? askId : undefined}
  bind:this={el} use:atPointer={{ at, motion }} transition:pop|global={motion} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  {#if asking}
    <div class="body ask">
      <p id={askId}>{asking}</p>
      <div class="actions">
        <!-- (The keyboard comes to the safe choice.) -->
        <button class="small" use:takeFocus onclick={keep}>{t("Keep")}</button>
        <button
          class="small del"
          onclick={() => {
            const w = what;
            close();
            if (w.kind === "place") void store.deletePlace(w.place);
          }}>{t("Delete")}</button
        >
      </div>
    </div>
  {:else}
    <div class="body">
    {#each lines as l, i (l.label)}
      {#if (l.sep || (l.danger && !l.joined)) && i > 0}<hr />{/if}
      <button
        role="menuitem"
        class:danger={l.danger}
        onclick={() => {
          if (l.danger) return l.run();
          close();
          l.run();
        }}><span class="label">{l.label}</span>{#if l.icon}<span class="hint"><Icon name={l.icon} size={14} /></span>{:else if l.hint}<span class="hint">{keysText(l.hint)}</span>{/if}</button
      >
    {/each}
    </div>
  {/if}
</div>

<style>
  .ctx {
    position: absolute;
    z-index: 61;
    min-width: 190px;
    max-width: min(300px, calc(100% - 16px));
    padding: 6px;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
    display: flex;
    flex-direction: column;
  }
  .ctx.asking {
    width: 272px;
  }
  /* (While it changes size, what doesn't fit yet stays inside it.) */
  .ctx:global(.sizing) {
    overflow: hidden;
    overflow-anchor: none;
  }
  .body {
    display: flex;
    flex-direction: column;
  }
  [role="menuitem"] {
    flex-shrink: 0;
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font-size: var(--t-md);
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    cursor: pointer;
  }
  [role="menuitem"]:hover,
  [role="menuitem"]:focus-visible {
    background: var(--hover);
    outline: none;
  }
  [role="menuitem"]:focus-visible {
    box-shadow: inset 0 0 0 2px var(--focus-ring);
  }
  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hint {
    margin-left: auto;
    padding-left: 6px;
    flex-shrink: 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .danger {
    color: var(--late-ink);
  }
  hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 4px 6px;
  }
  /* Delete's question: its words, then Keep (the keyboard's) and Delete. */
  .ask {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    padding: 4px 6px;
  }
  .ask p {
    margin: 0 2px;
    font-size: var(--t-md);
    line-height: 1.45;
    color: var(--ink);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  .small {
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: var(--chip);
    color: var(--ink);
    font-size: var(--t-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .small:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
  .small.del {
    background: var(--danger-fill);
    color: #fff;
  }
</style>
