<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A page's lines (2-a): its note's tasks on the left (the same rows as on its card: ticked,
  // edited, timed, carried), its pictures under them, its ideas on the right on their sticky
  // corner. Narrow (docked, under about 560 px), the ideas go under the tasks (2-a-dock). Read
  // only (the Archive, the Trash, a newer Dobo's page): shown, out of reach.
  import ItemRow from "../ItemRow.svelte";
  import IdeaRow from "../IdeaRow.svelte";
  import NotePictures from "../NotePictures.svelte";
  import AddRow from "./AddRow.svelte";
  import { store, NO_ITEMS, NO_PICTURES } from "../../lib/store.svelte";
  import type { Item, Kind, Note } from "../../lib/types";
  import type { Tone } from "../../lib/palette";

  let {
    note,
    tasks,
    ideas,
    tone,
    readOnly,
    add,
    adding = $bindable(false),
  }: {
    note: Note;
    tasks: Item[];
    ideas: Item[];
    tone: Tone;
    readOnly: boolean;
    /** A line typed here. */
    add: (text: string, kind: Kind) => Promise<unknown>;
    adding?: boolean;
  } = $props();

  let pictures = $derived(store.picturesByNote.get(note.id) ?? NO_PICTURES);
  let lined = $derived(note.paper === "ruled" || note.paper === "grid");
  let leftW = $state(0);
  let addingIdea = $state(false);
</script>

<div class="lines" class:solo={!ideas.length} inert={readOnly || undefined}>
  <div class="left" bind:clientWidth={leftW}>
    {#if tasks.length || adding}
      <ul class="tasks">
        {#each tasks as it (it.id)}
          <ItemRow item={it} {lined} steps={store.stepsOf.get(it.id) ?? NO_ITEMS} doneLast={!!note.done_last} />
        {/each}
      </ul>
      {#if !readOnly}<div class="add-task"><AddRow {add} kind="task" bind:open={adding} /></div>{/if}
    {/if}
    {#if pictures.length}
      <div class="pictures"><NotePictures {pictures} width={leftW} /></div>
    {/if}
  </div>
  {#if ideas.length}
    <div class="ideas" style:--tint={tone.bg} style:--idea-ink={tone.ink} style:--corner={tone.corner}>
      <span class="fold" aria-hidden="true"></span>
      {#each ideas as it (it.id)}
        <IdeaRow item={it} {lined} gap={7} steps={store.stepsOf.get(it.id) ?? NO_ITEMS} doneLast={!!note.done_last} />
      {/each}
      {#if !readOnly}<div class="add-idea"><AddRow {add} kind="idea" bind:open={addingIdea} /></div>{/if}
    </div>
  {/if}
</div>

<style>
  /* Tasks and ideas side by side: the tasks take what the ideas' card leaves (2-a: 404 and 250
     px, 40 apart). */
  .lines {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(200px, 250px);
    column-gap: 40px;
    row-gap: var(--s5);
    align-items: start;
  }
  .lines.solo {
    grid-template-columns: minmax(0, 1fr);
  }
  .left {
    min-width: 0;
  }
  /* (The rows are the card's own, with their 8 px of room each side for their hover: on the page
     their boxes stand at the words' edge, under the name, 2-a.) */
  .tasks {
    list-style: none;
    margin: 0 -8px;
    padding: 0;
  }
  .add-task {
    padding-top: 2px;
  }
  .pictures {
    margin-top: var(--s4);
    border-radius: var(--r-md);
    overflow: hidden;
  }
  .ideas {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-height: 120px;
    padding: 14px 18px 12px;
    background: var(--tint);
    border-radius: var(--r-md);
  }
  .fold {
    position: absolute;
    top: 0;
    right: 0;
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 0 16px 16px 0;
    border-color: transparent var(--card) var(--corner) transparent;
    border-top-right-radius: var(--r-md);
  }
  .add-idea {
    margin-top: auto;
    padding-top: var(--s2);
  }
  /* Narrow: the ideas under the tasks, the whole width. */
  /* (Side by side only where a task of a few words keeps to one line.) */
  @container page (max-width: 559px) {
    .lines {
      grid-template-columns: minmax(0, 1fr);
    }
    .ideas {
      min-height: 0;
    }
  }
</style>
