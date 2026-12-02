<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Move to…, a small picker: a note's "Move to board…" (each main board, then the boards with
  // their folders as headings; in All, both spaces; another space's board takes the note there),
  // or a board's or folder's "Move to…" (the top level, then the folders it can go into). A field
  // narrows it to what matches, each with its path. Where it is now is marked. ↑ / ↓ move, Enter
  // picks, Esc or a click away closes it (placeEdit.ts `boardChoices`, `folderChoices`).
  import { tick } from "svelte";
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { tree } from "../../lib/tree.svelte";
  import { placeUi, type PickFor } from "../../lib/placeUi.svelte";
  import { boardChoices, firstPick, folderChoices, nextPick, type PickRow } from "../../lib/placeEdit";
  import { placeKey } from "../../lib/placeNav";
  import { atPointer, type Point } from "../../lib/rightclick.svelte";
  import { pushLayer } from "../../lib/layers";
  import { composing } from "../../lib/compose";
  import { pop } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { Space } from "../../lib/types";

  let { at, what }: { at: Point; what: PickFor } = $props();
  const motion = { y: -4, duration: 170 };

  let filter = $state("");
  let el = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let listEl = $state<HTMLElement>();

  let note = $derived("note" in what ? store.notes.find((n) => n.id === what.note) : undefined);
  let place = $derived("place" in what ? store.places.find((p) => p.id === what.place) : undefined);
  let spaces = $derived<Space[]>(note ? (store.view === "all" ? ["work", "personal"] : [note.space]) : []);
  let rows = $derived<PickRow[]>(
    note ? boardChoices(store.places, spaces, store.shown, { space: note.space, board: store.noteBoard(note) }, filter) : place ? folderChoices(store.places, store.shown, place.id, filter) : [],
  );
  let active = $state(-1);
  // A new list (the words changed): the first it can go to.
  $effect.pre(() => {
    active = firstPick(rows);
  });
  // (Gone meanwhile, an undo say: nothing to move.)
  $effect(() => {
    if (!note && !place) close();
  });

  /** Closes this one (never another opened since). */
  const close = () => {
    if (placeUi.picker?.for === what) placeUi.picker = null;
  };

  async function pick(r: PickRow) {
    if (!r.pick) return;
    close();
    if (r.current) return;
    if (note) {
      await store.moveNoteTo(note, { space: r.space, board: r.id });
    } else if (place) {
      const p = place;
      if (await store.movePlace(p, r.id)) {
        // (Where it went shows, and it is lit there a moment.)
        if (r.id != null && tree.folded.has(r.id)) tree.setFolded([r.id], false);
        placeUi.lit(placeKey(p.id));
      }
    }
  }

  $effect(() => pushLayer(close));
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
      void tick().then(() => listEl?.querySelector<HTMLElement>(".opt.active")?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = rows[active];
      if (r) void pick(r);
    } else if (e.key === "Tab") {
      e.preventDefault();
    }
  }
  const title = $derived(note ? t("Move to a board") : t("Move to a folder"));
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="picker" role="dialog" tabindex="-1" aria-label={title} bind:this={el} use:atPointer={{ at, motion }} transition:pop|global={motion} onkeydown={keys} oncontextmenu={(e) => e.preventDefault()}>
  <p class="title">{title}</p>
  <label class="find">
    <Icon name="search" size={14} stroke={2} />
    <input
      bind:this={input}
      bind:value={filter}
      type="text"
      spellcheck="false"
      autocomplete="off"
      placeholder={note ? t("Find a board") : t("Find a folder")}
      aria-label={note ? t("Find a board") : t("Find a folder")}
      role="combobox"
      aria-expanded="true"
      aria-controls="place-picks"
      aria-activedescendant={rows[active] ? `pick-${rows[active].key}` : undefined}
    />
  </label>
  <div class="list" id="place-picks" role="listbox" aria-label={title} bind:this={listEl}>
    {#each rows as r, i (r.key)}
      {#if r.pick || r.why}
        <!-- (A folder that has one of its name already: shown, not picked, with why.) -->
        <!-- svelte-ignore a11y_click_events_have_key_events (the field takes the keys) -->
        <div
          class="opt {r.kind}"
          class:active={i === active}
          class:current={r.current}
          class:off={!r.pick}
          class:group={r.kind === "main" && i > 0}
          id="pick-{r.key}"
          role="option"
          tabindex="-1"
          aria-selected={i === active}
          aria-disabled={!r.pick || undefined}
          aria-label={[r.name, r.path, r.why, r.current ? t("Where it is now") : ""].filter(Boolean).join(", ")}
          style:--d={r.depth}
          onpointermove={() => r.pick && (active = i)}
          onclick={() => pick(r)}
        >
          <span class="ico"><Icon name={r.kind === "folder" ? "folder" : r.kind === "top" ? "boards" : "board"} size={15} stroke={1.6} /></span>
          <span class="words">
            <span class="name">{r.name}</span>
            {#if r.why}<span class="path">{r.why}</span>{:else if filter && r.path}<span class="path">{r.path}</span>{/if}
          </span>
          {#if r.current}<span class="here" aria-label={t("Where it is now")} data-tip={t("Where it is now")}><Icon name="check" size={14} stroke={2.2} /></span>{/if}
        </div>
      {:else}
        <div class="head" style:--d={r.depth} role="presentation">
          <span class="ico"><Icon name="folder" size={14} stroke={1.6} /></span><span class="name">{r.name}</span>
        </div>
      {/if}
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
  /* A folder among the boards: a quiet heading. */
  .head {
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
