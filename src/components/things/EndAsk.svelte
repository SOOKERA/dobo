<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The question a board asks as it goes (lib/things.svelte.ts `ends`): keep its notes, or they go
  // with it; or, made a note again, what its wall holds goes to the Trash. Each choice says under it
  // where the notes end up, so nothing is left to guess: what is kept, what goes, and for how long.
  // Mounted by App while there is one to ask. Esc, Cancel or a click beside it: nothing done.
  import { ends, type EndQuestion } from "../../lib/things.svelte";
  import { pushLayer } from "../../lib/layers";
  import { modal } from "../../lib/modal";
  import { rise, veil } from "../../lib/motion";
  import { isUnreachable, quietOut } from "../../lib/shield";
  import { t } from "../../lib/i18n.svelte";

  let { ask }: { ask: EndQuestion } = $props();

  const no = () => ends.ask === ask && ends.answer(null);
  const yes = (withNotes: boolean) => ends.ask === ask && ends.answer(withNotes);
  $effect(() => pushLayer(no));
  $effect(() => {
    ends.drawn = true;
    return () => (ends.drawn = false);
  });

  // (Asked from a menu, gone since, that gives the keyboard back to nothing else: nowhere, as the board's
  // keys want it (the tree then puts it on a row), never in the entry line, where Ctrl+Z undoes nothing.)
  const restore = (was: Element | null) => !!was?.isConnected && !isUnreachable(was);

  let name = $derived(ask.board.name);
  let title = $derived(ask.how === "note" ? t("Make “{name}” a note again?", { name }) : t("Delete the board “{name}”?", { name }));
  let goes = $derived(
    ask.page && ask.wall
      ? t("It goes to the Trash for 30 days, with its page and its wall.")
      : ask.page
        ? t("It goes to the Trash for 30 days, with its page.")
        : ask.wall
          ? t("It goes to the Trash for 30 days, with its wall.")
          : t("It goes to the Trash for 30 days."),
  );
  let stay = $derived(
    !ask.stay.length
      ? ""
      : ask.stay.length === 1
        ? t("“{name}”, on it, is a board too: it stays in the boards’ tree.", { name: ask.stay[0] })
        : t("{n} of its notes are boards too: they stay in the boards’ tree.", { n: ask.stay.length }),
  );
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="veil" data-drag-through onclick={no} oncontextmenu={(e) => (e.preventDefault(), no())} transition:veil|global={{ duration: 180 }}></div>
<div class="place">
  <div class="ask" role="alertdialog" aria-modal="true" aria-labelledby="end-ask-title" aria-describedby="end-ask-words" tabindex="-1" transition:rise|global={{ y: -6 }} use:quietOut use:modal={{ initial: ".first", restore }}>
    <h2 id="end-ask-title">{title}</h2>
    <div id="end-ask-words">
      {#if ask.how === "note"}
        {#if ask.notes}<p>{t("Its {n} notes go to the board {board}.", { n: ask.notes, board: ask.to })}</p>{/if}
        <p>{t("What is on its wall besides notes (pictures, words, zones, threads) has no place on a note. It waits in the Trash for 30 days, then it’s gone for good.")}</p>
      {:else}
        <p>{ask.card ? `${t("This note is also a board.")} ${goes}` : goes} {t("Then it’s gone for good.")}</p>
        {#if stay}<p>{stay}</p>{/if}
      {/if}
    </div>

    {#if ask.how === "note"}
      <button class="big dark first" onclick={() => yes(false)}>{t("Make it a note again")}</button>
    {:else if !ask.notes}
      <button class="big red first" onclick={() => yes(true)}>{t("Delete the board")}</button>
    {:else}
      <button class="big dark first" aria-describedby="end-ask-keep" onclick={() => yes(false)}>{ask.both ? t("Keep its {n} notes", { n: ask.notes }) : t("Delete it and keep its {n} notes", { n: ask.notes })}</button>
      <p class="under" id="end-ask-keep">{ask.both ? t("They go to the board {board}.", { n: ask.notes, board: ask.to }) : t("They go to the Inbox.", { n: ask.notes })}</p>
      {#if ask.both}
        <button class="big red" aria-describedby="end-ask-too" onclick={() => yes(true)}>{t("Delete them too", { n: ask.notes })}</button>
        <p class="under" id="end-ask-too">{t("They go to the Trash with it, for the same 30 days, and come back with it.", { n: ask.notes })}</p>
      {/if}
    {/if}
    <button class="cancel" onclick={no}>{t("Cancel")}</button>
  </div>
</div>

<style>
  .veil {
    position: absolute;
    inset: 0;
    z-index: 70;
    background: rgba(20, 16, 10, 0.18);
  }
  :global(:root[data-mode="dark"]) .veil {
    background: rgba(0, 0, 0, 0.36);
  }
  /* (In the middle of the window: its own box is never moved by a translate of its own, which its
     coming in plays.) */
  .place {
    position: absolute;
    inset: 0;
    z-index: 71;
    display: grid;
    place-items: center;
    padding: var(--s4);
    pointer-events: none;
  }
  .ask {
    pointer-events: auto;
    box-sizing: border-box;
    width: min(360px, 100%);
    max-height: 100%;
    overflow-y: auto;
    padding: 26px 26px var(--s4);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-xl);
    box-shadow: var(--pop-shadow);
    outline: 0;
  }
  h2 {
    margin: 0;
    font-family: var(--serif);
    font-size: 20px;
    font-weight: 600;
    line-height: 1.3;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  p {
    margin: 10px 0 0;
    font-size: var(--t-md);
    line-height: 1.5;
    color: var(--soft);
    overflow-wrap: break-word;
  }
  .big {
    display: block;
    width: 100%;
    min-height: 42px;
    margin-top: 18px;
    padding: 9px 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    font: inherit;
    font-size: var(--t-base);
    font-weight: 600;
    line-height: 1.35;
    cursor: pointer;
  }
  .under + .big {
    margin-top: 16px;
  }
  .dark {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--card);
  }
  .dark:hover {
    opacity: 0.92;
  }
  .red {
    color: var(--late-ink);
  }
  .red:hover {
    border-color: color-mix(in srgb, var(--late-ink) 40%, var(--line));
  }
  .under {
    margin-top: 7px;
    font-size: var(--t-sm);
    line-height: 1.45;
    text-align: center;
    color: var(--muted);
    text-wrap: balance;
  }
  .cancel {
    display: block;
    height: 36px;
    margin: 12px auto 0;
    padding: 0 18px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 600;
    cursor: pointer;
  }
  .cancel:hover {
    background: var(--hover);
  }
  button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
</style>
