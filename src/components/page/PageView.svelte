<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A page shown whole, over the board's column (App.svelte; the board waits under it as it was
  // left): its bar (a note's: ‹ Back and its path; a board's Page side: the board's own bar, its
  // switch on Page), then its paper (PagePaper). The editor takes the still page over once it has
  // slid in.
  // Built off the page to be ready (rehearse.ts): nothing here reads a page, writes, scrolls or
  // takes the keyboard as it is made (all of it waits for its effects, which a rehearsal never runs).
  import { untrack } from "svelte";
  import PageBar from "./PageBar.svelte";
  import PagePaper from "./PagePaper.svelte";
  import PageTour from "./PageTour.svelte";
  import PlaceBar from "../places/PlaceBar.svelte";
  import { desk, type PageOf } from "../../lib/desk.svelte";
  import { ahead } from "../../lib/typedAhead.svelte";
  import { FORMAT } from "../../lib/writing/types";
  import { page, type PageCaret, type Reading } from "../../lib/page.svelte";
  import { store } from "../../lib/store.svelte";
  import { t } from "../../lib/i18n.svelte";
  import type { Note, Place } from "../../lib/types";

  let {
    of,
    place = null,
    settled = false,
    onBack,
    onAside = null,
  }: {
    /** A note's page (a rehearsal's note is nowhere: -1). */
    of?: Note;
    /** The open board's own page. */
    place?: Place | null;
    settled?: boolean;
    onBack: () => void;
    /** Beside the board again (null: no room, or nothing to be beside of). */
    onAside?: (() => void) | null;
  } = $props();
  /** Where one is writing in it (null: nowhere). */
  export const caret = () => paper?.caret() ?? null;
  /** Come back to before it had gone: written in from `at`, and what is typed until it has landed waits for it. */
  export function take(at: PageCaret): void {
    paper?.startAt(at);
    ahead.begin(whose, () => root?.focus({ preventScroll: true }));
  }

  /** A board's own note, once it has one. */
  let own = $derived(place ? store.noteById(store.thingOfPlace(place.id)?.note_id ?? -1) : undefined);
  let real = $derived(place ? own != null : (of?.id ?? -1) >= 0);
  /** (A board with no note of its own yet: one that stands for it.) */
  let note = $derived<Note>(
    of ?? own ?? { id: -1, title: place?.name ?? "", space: place?.space ?? "work", palette: "soft", color: "", sort: 0, archived: false, created_at: 0, wide: false, folded: false, paper: "plain" },
  );
  const live = untrack(() => (place?.id ?? of?.id ?? -1) >= 0);

  const whose = untrack((): PageOf => (place ? { place: place.id } : { note: of?.id ?? -1 }));

  /** It opens ready to write in: nothing is written yet, or a block, or its end, was asked for. What is
   * typed until its editor is there waits for it (lib/typedAhead). */
  const writes = untrack(() => {
    const info = place ? store.pageOf(store.thingOfPlace(place.id)?.note_id ?? -1) : of && store.pageOf(of);
    if (!live || page.from === "tour" || of?.archived || (of && store.inTrash(of.id)) || (info && info.format > FORMAT)) return false;
    return page.block != null || page.toEnd || page.caret != null || !info?.holds || ahead.isFor(whose);
  });

  let root = $state<HTMLElement>();
  let paper = $state<ReturnType<typeof PagePaper>>();
  let reading = $state<Reading>(false);
  $effect(() => {
    if (live) page.reading = reading;
  });

  // (Once it shows: never in a rehearsal.)
  $effect(() => {
    if (!live) return;
    let stop = false;
    const off = page.attach({
      // (Where it is as it goes, laid out as seen: a jump a frame ago may have moved its words
      // since its last scroll was kept. Audit F7.)
      keep: () => {
        paper?.keepPlace();
        void ahead.leave(whose);
      },
      drop: (paths, x, y) => paper?.drop(paths, x, y) ?? false,
    });
    // (The keyboard comes into the page: Esc, Back and the page's own keys are its. A board turned to
    // its page by its switch: on the switch still, App's `sideKeys`.)
    if (writes) untrack(() => ahead.begin(whose, () => root?.focus({ preventScroll: true })));
    else if (!document.activeElement?.closest?.(".switch")) root?.focus({ preventScroll: true });
    // (A frame after the page's first is on screen, never in the frame that shows its words; and only
    // while the keyboard is still on the page, never taken from where it went meanwhile.)
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => !stop && root && (document.activeElement === root ? untrack(() => paper?.wakeSpelling(root!)) : ahead.wakeSpelling()))));
    return () => {
      stop = true;
      off();
    };
  });
  // (The board's Undo and Redo of writing, and of a task made from a tick, go through the open
  // writing while this page shows: one writer, no spell of writing made of them.)
  let noteId = $derived(real ? note.id : null);
  $effect(() => {
    const id = noteId;
    if (!live || id == null) return;
    return store.hostWriting({ note: id, put: (doc, from) => desk.put({ note: id }, doc, from) });
  });

  async function restore() {
    if (reading === "trash") await store.putBackNote(note);
    else if (reading === "archive") await store.unarchive(note);
  }
</script>

<section class="page-view" data-page={note.id} aria-label={t("Page")} tabindex="-1" bind:this={root}>
  <div class="page-top">
    {#if place}<PlaceBar {place} onPage />{:else}<PageBar {note} {reading} {onBack} {onAside} onRestore={() => void restore()} />{/if}
  </div>
  <PagePaper bind:this={paper} {note} {place} {real} where="full" {settled} bind:reading onEscape={() => root?.focus({ preventScroll: true })} />
  <!-- The tour of writing (PageTour*.svelte), over the page it points at. -->
  <div class="page-tour-point" data-page-tour><PageTour {note} {settled} {reading} /></div>
</section>

<style>
  .page-view {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
    outline: 0;
  }
  /* The bar where the path bar is over a board (App's .top): level with it, nothing moves. Over the
     paper: its menu opens on it. */
  .page-top {
    position: relative;
    z-index: 2;
    flex: none;
    padding: var(--s5) calc(var(--s6) + var(--gutter)) 0 var(--s6);
  }
  .page-tour-point {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }
</style>
