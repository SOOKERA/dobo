<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Move to…, a small picker: a note's "Move to board…" (a tree of both spaces, Work › folder ›
  // board, each folder opened or shut by a click or ← / →; another space's board takes the note
  // there; once a first page exists, each space's Inbox first under it: placeEdit `boardTree`),
  // or a board's or folder's "Move to…" (the top level, then the folders it can go into, and for a board, once a first page
  // exists, the other space), or a
  // note's "Put on a wall…" (the walls of its space, never its own board's: the Wall W1c). A field
  // narrows it to what matches, each with its path. Where it is now is marked. ↑ / ↓ move, Enter
  // picks, Esc or a click away closes it (placeEdit.ts `boardChoices`, `folderChoices`).
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { placeUi, type PickFor } from "../../lib/placeUi.svelte";
  import { boardTree, firstPick, fold as plain, folderChoices, nextPick, treeOpen, wallChoices, type PickRow } from "../../lib/placeEdit";
  import { signOfBoard } from "../../lib/kindSigns.svelte";
  import { putOnWall } from "../../lib/wallTrip.svelte";
  import { boardToSpace } from "../../lib/things.svelte";
  import { wall } from "../../lib/wall.svelte";
  import { atPointer, menuRoom, type Point } from "../../lib/rightclick.svelte";
  import { zoomOf } from "../../lib/cardPlace";
  import { pushLayer } from "../../lib/layers";
  import { composing } from "../../lib/compose";
  import { fold, pop } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { Note } from "../../lib/types";

  let { at, what }: { at: Point; what: PickFor } = $props();
  const motion = { y: -4, duration: 170 };

  let filter = $state("");
  /** The words looked for (a field of spaces alone: none, the tree as it was). 1.5.7 audit L1. */
  let words = $derived(plain(filter));
  let el = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let listEl = $state<HTMLElement>();

  let note = $derived("note" in what ? store.notes.find((n) => n.id === what.note) : undefined);
  /** A note to put on a wall ("Put on a wall…"). */
  let onWall = $derived("wall" in what ? store.notes.find((n) => n.id === what.wall) : undefined);
  let place = $derived("place" in what ? store.places.find((p) => p.id === what.place) : undefined);
  /** The tree's spaces and folders open (their keys): the way to the note's board, at first. */
  let open = $state(untrack(() => (note ? treeOpen(store.places, whereNow(note)) : new Set<string>())));
  let rows = $derived<PickRow[]>(
    note
      ? boardTree(store.places, store.shown, whereNow(note), open, filter, { inbox: store.begun }).map((r) => (r.kind === "inbox" && ownBoard ? { ...r, name: t("On no board"), current: r.space === note!.space && store.whereOf(note!).at === "home" } : r))
      : place
        ? folderChoices(store.places, store.shown, place.id, filter, { spaces: store.begun })
        : onWall
          ? // (Waiting in the Inbox, it has no wall yet, nor any to visit.)
            store.whereOf(onWall).at === "inbox"
            ? []
            : wallChoices(store.places, store.shown, whereNow(onWall), wallsOf(onWall.id), filter)
          : [],
  );
  /** Where a note is now, for what it can go to. */
  function whereNow(n: Note) {
    return { space: n.space, board: store.boardFor(n), where: store.whereOf(n).at };
  }
  /** (A card that is a board never waits in the Inbox: off its board, its own stays in the sidebar.) */
  let ownBoard = $derived(note ? store.boardOfNote(note) : undefined);
  /** The walls a note is on (their keys). */
  function wallsOf(id: number): Set<string> {
    return new Set(wall.items.filter((r) => r.kind === "note" && r.note_id === id).map((r) => r.board));
  }
  let active = $state(-1);
  // A new list (the words changed): the first it can go to. (A folder opened or shut: the same row
  // stays lit.)
  let lit: { key: string | null; words: string } = { key: null, words: "" };
  $effect.pre(() => {
    const was = untrack(() => lit);
    const same = was.words === words && was.key != null ? rows.findIndex((r) => r.key === was.key) : -1;
    // (The tree at first: on the note's own board, where the eye goes, its way there open.)
    const here = was.key == null && !words && note ? rows.findIndex((r) => r.current) : -1;
    active = same >= 0 ? same : here >= 0 ? here : firstPick(rows);
  });
  $effect.pre(() => {
    lit = { key: rows[active]?.key ?? null, words };
  });
  /** A tree (a note's "Move to board…", nothing typed). */
  let tree = $derived(!!note && !words);
  /** Just typed: the rows change without folding (none while typing, nor as the field is emptied).
   * Set in the same write as the words (the field's binding), so the rows they bring never start a
   * fold first: Svelte updates them between the field's own listener and a delegated `oninput`.
   * 1.5.7 audit M3. */
  let quiet = $state(false);
  let quietFrame = 0;
  function typing() {
    quiet = true;
    cancelAnimationFrame(quietFrame);
    quietFrame = requestAnimationFrame(() => requestAnimationFrame(() => (quiet = false)));
  }
  /** Opens or shuts a space or folder of the tree. */
  function toggle(r: PickRow, to = r.fold !== "open") {
    if (!r.fold || (r.fold === "open") === to) return;
    const next = new Set(open);
    if (to) next.add(r.key);
    else next.delete(r.key);
    open = next;
  }

  /** Where it opened, it stays: its top never moves as a folder opens or shuts or words are typed
   * (above its point too: the title, the field and a row just clicked stay under the eye and the
   * pointer, so a second click never lands on another row), and it grows down. It moves up only by
   * what would pass the window's foot (8 px inside), frame by frame with the fold, so its foot never
   * passes the window's and it never leaps to the point's other side; shrinking, it stays where it
   * is. (Its size read as it changes, before each frame is drawn. On the board's zoom: its own
   * pixels.) 1.5.7 audit M1, second audit F1 and F2. */
  function stay(node: HTMLElement) {
    const s = node.style;
    const host = node.offsetParent as HTMLElement | null;
    let top = parseFloat(s.top);
    if (!host || !Number.isFinite(top) || typeof ResizeObserver === "undefined") return;
    const ox = s.transformOrigin.split(" ")[0] || "0px";
    let was = node.offsetHeight;
    const fit = () => {
      const tall = node.offsetHeight;
      if (Math.abs(tall - was) < 0.5) return;
      was = tall;
      const h = host.getBoundingClientRect();
      const z = zoomOf(host, h);
      const { room } = menuRoom(node);
      // (8 px clear of the room's edges, as `atPointer` keeps it.)
      const lo = (room.top + 8 - h.top) / z;
      const hi = (room.bottom - 8 - h.top) / z;
      top = Math.max(lo, Math.min(top, hi - tall));
      s.top = `${top.toFixed(1)}px`;
      // (It goes back into its point as it came out of it.)
      const py = (at.y - h.top) / z;
      s.transformOrigin = `${ox} ${Math.max(0, Math.min(py - top, tall)).toFixed(1)}px`;
    };
    const sized = new ResizeObserver(fit);
    sized.observe(node);
    return { destroy: () => sized.disconnect() };
  }

  /** The row lit, always in sight in the list: at first (the note's own board, shown at once in
   * the middle, with what is round it), and once it moves (↑ / ↓, ← / →, a folder opened, words
   * typed), gliding just enough to show it. In the tree its place is where it will be once the
   * folds are done (each row 32 px), so it never aims where a row folding in still is. 1.5.7
   * audit M4. */
  let shownOnce = false;
  $effect(() => {
    const i = active;
    const inTree = tree;
    void rows;
    if (i < 0) return;
    untrack(() => void tick().then(() => reveal(i, inTree)));
  });
  function reveal(i: number, inTree: boolean, late = false) {
    const list = listEl;
    const row = list?.querySelector<HTMLElement>(".opt.active");
    if (!list || !el || !row || rows[i]?.key !== row.id.slice(5)) return;
    const first = !shownOnce;
    shownOnce = true;
    let top = row.offsetTop;
    let room = list.clientHeight;
    const tall = row.offsetHeight || 32;
    if (inTree && !late) {
      // (The rows' places once folded: 32 px each, and the room before a space after the first.)
      const gap = parseFloat(getComputedStyle(list.querySelector(".opt.group") ?? list).marginTop) || 0;
      const y = (j: number) => j * 32 + rows.slice(1, j + 1).filter((r) => r.kind === "main").length * gap;
      top = y(i);
      const whole = y(rows.length);
      const max = parseFloat(getComputedStyle(list).maxHeight) || Infinity;
      const cap = parseFloat(el.style.maxHeight) || Infinity;
      room = Math.min(max, whole, cap - (el.offsetHeight - list.offsetHeight));
    }
    const from = list.scrollTop;
    const to = first ? top + tall / 2 - room / 2 : top < from ? top : top + tall > from + room ? top + tall - room : from;
    if (Math.abs(to - from) < 0.5 && !first) return;
    const still = first || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top: Math.max(0, to), behavior: still ? "instant" : "smooth" });
    // (Still growing as a folder opens: past where it can scroll yet. Looked at again once the
    // fold is done.)
    if (!late && to > list.scrollHeight - list.clientHeight + 0.5) setTimeout(() => reveal(i, inTree, true), 220);
  }
  // (Gone meanwhile, an undo say: nothing to move.)
  $effect(() => {
    if (!note && !place && !onWall) close();
  });

  /** Closes this one (never another opened since). */
  const close = () => {
    if (placeUi.picker?.for === what) placeUi.picker = null;
  };

  async function pick(r: PickRow) {
    if (!r.pick) return void toggle(r);
    close();
    if (r.current) return;
    if (note) {
      await store.moveNoteTo(note, { space: r.space, board: r.id, ...(r.kind === "inbox" ? { inbox: true } : {}) });
    } else if (place && r.kind === "space") {
      await boardToSpace(place, r.space);
    } else if (place) {
      // (Where it went shows, lit there a moment, and is said, with Undo.)
      await placeUi.movePlace(place, r.id);
    } else if (onWall) {
      await putOnWall(r.key, onWall.id);
    }
  }

  $effect(() => pushLayer(close));
  // (What was held for it, let go once it has gone: the room under the notes, NoteMenu.)
  const keep = untrack(() => (placeUi.picker?.for === what ? placeUi.picker.keep : undefined));
  $effect(() => () => keep?.());
  $effect(() => {
    const was = document.activeElement as HTMLElement | null;
    const away = (e: PointerEvent) => {
      if (!el?.contains(e.target as Node)) close();
    };
    setTimeout(() => window.addEventListener("pointerdown", away, true));
    requestAnimationFrame(() => input?.focus({ preventScroll: true }));
    return () => {
      window.removeEventListener("pointerdown", away, true);
      const a = document.activeElement;
      if (was?.isConnected && was !== document.body && (!a || a === document.body || el?.contains(a))) was.focus({ preventScroll: true });
    };
  });
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = nextPick(rows, active, e.key === "ArrowDown" ? 1 : -1);
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && rows[active]?.fold && !words) {
      // (A tree: → opens it, then goes into it; ← shuts it, else goes up to what it is in.)
      const r = rows[active];
      const into = e.key === "ArrowRight";
      if (input && input.value && input.selectionStart !== input.value.length) return;
      e.preventDefault();
      if (into && r.fold === "open") active = nextPick(rows, active, 1);
      else if (!into && r.fold !== "open") active = upFrom(active);
      else toggle(r, into);
    } else if (e.key === "ArrowLeft" && note && !words && active >= 0 && rows[active]?.depth) {
      e.preventDefault();
      active = upFrom(active);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = rows[active];
      if (r) void pick(r);
    } else if (e.key === "Tab") {
      e.preventDefault();
    }
  }
  /** The row a row is in (a folder or its space), else itself. */
  function upFrom(i: number): number {
    const d = rows[i]?.depth ?? 0;
    for (let j = i - 1; j >= 0; j--) if (rows[j].depth < d) return j;
    return i;
  }
  const title = $derived(note ? t("Move to a board") : onWall ? t("Put on a wall") : t("Move to a folder"));
  const finding = $derived(note || onWall ? t("Find a board") : t("Find a folder"));
  /** A row marked where it is: the note's board, the folder it is in, or a wall it is on. */
  const hereWords = $derived(onWall ? t("On this wall already") : t("Where it is now"));
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="picker" role="dialog" tabindex="-1" aria-label={title} bind:this={el} use:atPointer={{ at, motion }} use:stay transition:pop|global={motion} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  <p class="title">{title}</p>
  <label class="find">
    <Icon name="search" size={14} stroke={2} />
    <input
      bind:this={input}
      bind:value={() => filter, (v) => (typing(), (filter = v))}
      type="text"
      spellcheck="false"
      autocomplete="off"
      placeholder={finding}
      aria-label={finding}
      role="combobox"
      aria-expanded="true"
      aria-haspopup={tree ? "tree" : "listbox"}
      aria-autocomplete="list"
      aria-controls="place-picks"
      aria-activedescendant={rows[active] ? `pick-${rows[active].key}` : undefined}
    />
  </label>
  <div class="list" id="place-picks" role={tree ? "tree" : "listbox"} aria-label={title} bind:this={listEl}>
    {#each rows as r, i (r.key)}
      {@const stop = r.pick || !!r.why || (tree && !!r.fold)}
      <!-- (One element per row, so it folds in and out as a folder opens or shuts. A folder of
           the tree opens or shuts by a click, ← / → or Enter; a space by its arrow, its row taking
           the note to its main board. A folder that has one of its name already: shown, not
           picked, with why. A folder among boards, elsewhere: a quiet heading.) -->
      <!-- svelte-ignore a11y_click_events_have_key_events (the field takes the keys) -->
      <!-- svelte-ignore a11y_interactive_supports_focus, a11y_no_noninteractive_tabindex (a heading: no tabindex) -->
      <div
        class="opt {r.kind}"
        class:head={!stop}
        class:tree
        class:active={stop && i === active}
        class:current={r.current}
        class:off={!r.pick && !!r.why}
        class:group={i > 0 && (r.kind === "space" || (tree ? r.kind === "main" : r.kind === "inbox" || (r.kind === "main" && rows[i - 1].kind !== "inbox")))}
        id="pick-{r.key}"
        role={!stop ? "presentation" : tree ? "treeitem" : "option"}
        tabindex={stop ? -1 : undefined}
        aria-selected={stop ? i === active : undefined}
        aria-disabled={stop && !r.pick && !r.fold ? true : undefined}
        aria-level={tree && stop ? r.depth + 1 : undefined}
        aria-expanded={tree && r.fold ? r.fold === "open" : undefined}
        aria-label={stop ? [r.name, r.path, r.why, r.current ? hereWords : ""].filter(Boolean).join(", ") : undefined}
        style:--d={r.depth}
        transition:fold={{ duration: quiet || !tree ? 0 : 200 }}
        onpointerdown={(e) => tree && e.preventDefault()}
        onpointermove={() => stop && (r.pick || r.fold) && (active = i)}
        onclick={() => stop && pick(r)}
      >
        {#if tree}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <span class="chev" class:open={r.fold === "open"} class:hit={r.fold && r.pick} aria-hidden="true" onclick={(e) => r.fold && r.pick && (e.stopPropagation(), toggle(r))}
            >{#if r.fold}<Icon name="chev-right" size={12} stroke={2.2} />{/if}</span
          >
        {/if}
        <span class="ico"><Icon name={r.kind === "inbox" && !ownBoard ? "inbox" : r.kind === "folder" ? "folder" : r.kind === "top" || r.kind === "inbox" || r.kind === "space" || (r.kind === "main" && tree) ? "boards" : ((r.kind === "board" && r.id != null && signOfBoard(r.id)) || "board")} size={stop ? 15 : 14} stroke={1.6} /></span>
        <span class="words">
          <span class="name">{r.name}</span>
          {#if r.why}<span class="path">{r.why}</span>{:else if (words || r.kind === "space") && r.path}<span class="path">{r.path}</span>{/if}
        </span>
        {#if r.current}<span class="here" aria-label={hereWords} data-tip={hereWords}><Icon name="check" size={14} stroke={2.2} /></span>{/if}
      </div>
    {:else}
      <p class="none">{t("Nothing by that name.")}</p>
    {/each}
  </div>
</div>

<style>
  .picker {
    position: absolute;
    z-index: 62;
    width: 288px;
    max-width: calc(100% - 16px);
    display: flex;
    flex-direction: column;
    padding: 6px;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow), 0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
  }
  .title {
    margin: 6px 8px 8px 10px;
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .find {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s2);
    height: 34px;
    margin: 0 2px 6px;
    padding: 0 10px 0 7px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--ground);
    color: var(--muted);
  }
  .find:focus-within {
    border-color: color-mix(in srgb, var(--ink) 22%, var(--line));
  }
  .find input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    outline: none;
  }
  .find input::placeholder {
    color: var(--muted);
  }
  .list {
    /* (Its rows' places read from it: `reveal`.) */
    position: relative;
    min-height: 0;
    max-height: 300px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }
  /* A board (or folder) to pick: indented by its level, as in the tree. */
  .opt,
  .head {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: 32px;
    padding: 0 10px 0 calc(10px + var(--d) * 16px);
    border-radius: var(--r-md);
    font-size: var(--t-md);
  }
  .opt {
    color: var(--ink);
    cursor: pointer;
  }
  .opt.head {
    cursor: default;
  }
  .opt.active {
    background: var(--hover);
  }
  .opt.current {
    color: var(--soft);
  }
  .opt.off {
    color: var(--muted);
    cursor: default;
  }
  .opt.off .ico {
    opacity: 0.6;
  }
  .opt.group {
    margin-top: var(--s2);
  }
  /* The tree: each level 16 px in, an arrow before what opens, the same room before a board, so
     icons line up level by level. */
  .opt.tree {
    /* (A height, not a least one: folding in, its room opens from nothing.) */
    min-height: 0;
    height: 32px;
    padding-left: calc(10px + var(--d) * 16px);
  }
  /* (The tree's folders: quieter than its boards. Not a board's or folder's "Move to…", where the
     folders are what is picked. 1.5.7 audit L2.) */
  .opt.tree.folder:not(.current) {
    color: var(--soft);
  }
  /* Its arrow: 12 px, in line with the title and the field's icon above at the first level. */
  .chev {
    flex: none;
    display: grid;
    place-items: center;
    width: 12px;
    height: 20px;
    margin-right: -2px;
    color: var(--muted);
    transition: color 120ms ease;
  }
  .chev.hit {
    position: relative;
    cursor: pointer;
  }
  /* (A space's arrow takes a press from the row's left edge to its icon, the row's whole height:
     a near miss opens the space, never moves the note. Drawn as it was. 1.5.7 audit L3.) */
  .chev.hit::before {
    content: "";
    position: absolute;
    inset: -6px -6px -6px -10px;
  }
  .chev.hit:hover,
  .opt.folder:hover .chev {
    color: var(--ink);
  }
  .chev :global(svg) {
    transition: transform 180ms var(--ease, ease);
  }
  .chev.open :global(svg) {
    transform: rotate(90deg);
  }
  @media (prefers-reduced-motion: reduce) {
    .chev :global(svg) {
      transition: none;
    }
  }
  /* A folder among the boards: a quiet heading. */
  .opt.head {
    color: var(--muted);
    font-size: var(--t-sm);
    cursor: default;
  }
  .ico {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    color: var(--icon);
  }
  .head .ico {
    color: var(--muted);
  }
  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 5px 0;
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .here {
    flex: none;
    display: grid;
    place-items: center;
    color: var(--accent);
  }
  .none {
    margin: 6px 10px 8px;
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
    color: var(--muted);
  }
</style>
