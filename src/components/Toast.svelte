<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The short message at the bottom: "Deleted · Undo", "Undone · Redo", "Saved as a picture",
  // "Archived · Undo · See archive".
  import { untrack } from "svelte";
  import { words } from "../lib/i18n.svelte";
  import { store } from "../lib/store.svelte";
  import { reduced, rise } from "../lib/motion";
  import { toastRoom } from "../lib/toastroom.svelte";
  import { keyboardLost, PASS_ON_MS, reaching } from "../lib/toastReach";
  import { wallTour } from "../lib/wallTour.svelte";

  // A toast replacing another: the old words step aside and fade first, the new ones arrive just
  // after (never both strong at once).
  let prevId: number | null = null;
  let replacing = $state(false);
  $effect.pre(() => {
    const id = store.toast?.id ?? null;
    replacing = prevId != null && id != null && id !== prevId;
    prevId = id;
  });
  // What screen readers hear: emptied, then the words a frame later, so the same words coming
  // again (two toasts alike in a row) are said again too.
  let said = $state("");
  $effect(() => {
    const toast = store.toast;
    said = "";
    if (!toast) return;
    const f = requestAnimationFrame(() => (said = words(toast.text)));
    return () => cancelAnimationFrame(f);
  });
  // Held (the pointer on it, or the keyboard in it): it waits, a new one replacing it too, and
  // goes a little after it is let go (store `holdToast` / `releaseToast`).
  let pointerIn = false;
  let focusIn = false;
  const held = () => pointerIn || focusIn;
  const hold = (pointer: boolean | null, focus: boolean | null) => {
    const was = held();
    if (pointer != null) pointerIn = pointer;
    if (focus != null) focusIn = focus;
    if (held() && !was) store.holdToast();
    else if (!held() && was) store.releaseToast();
  };
  $effect(() => {
    // (Gone, by its button or its time: nothing holds it any more.)
    if (store.toast?.id == null) pointerIn = focusIn = false;
    else if (held()) store.holdToast();
  });

  // A button pressed from the keyboard (Undo, Show): the keyboard is never left on nothing as the
  // toast goes. The next toast's first button takes it (Redo, where Undo was); with none within
  // PASS_ON_MS, it goes back where it was before it came to the toast. Wherever the button's own
  // action put it (a note shown, the Archive), it stays.
  let cameFrom: HTMLElement | null = null;
  let passOn: { back: HTMLElement | null; timer: ReturnType<typeof setTimeout> } | null = null;
  function pressed(byKey: boolean) {
    if (passOn) clearTimeout(passOn.timer);
    passOn = null;
    if (!byKey) return;
    passOn = { back: cameFrom, timer: setTimeout(giveBack, PASS_ON_MS) };
  }
  /** No button to take it (no toast, or one without any: "Nothing to undo"): back where it was. */
  function giveBack() {
    if (!passOn) return;
    const { back, timer } = passOn;
    clearTimeout(timer);
    passOn = null;
    if (back?.isConnected && keyboardLost(document.activeElement, document.body)) back.focus();
  }
  $effect(() => {
    const toast = store.toast;
    if (toast && !toast.action && !toast.more) untrack(giveBack);
  });
  /** On a new toast's first button: takes the keyboard passed on. */
  function takeKeyboard(node: HTMLElement, first: boolean) {
    if (!first || !passOn) return;
    clearTimeout(passOn.timer);
    passOn = null;
    if (keyboardLost(document.activeElement, document.body)) node.focus();
  }
  $effect(() => () => passOn && clearTimeout(passOn.timer));

  function swapOut(_n: Element) {
    if (reduced()) return { duration: 80, css: (t: number) => `position:absolute;opacity:${t}` };
    return { duration: 120, css: (t: number) => `position:absolute;opacity:${t};transform:translateY(${(-(1 - t) * 6).toFixed(2)}px)` };
  }
</script>

<!-- What it says, for screen readers: one region that is always there (one made with its words is
     often not heard). -->
<span class="visually-hidden" role="status" aria-live="polite">{said}</span>
{#if store.toast}
  <!-- The holder leaves the way the toast came (down and out); a new toast replacing one only
       swaps what's inside. -->
  <!-- svelte-ignore a11y_no_static_element_interactions (only keeps it while it is being reached for) -->
  <div
    class="holder"
    class:lifted={toastRoom.lift > 0}
    style:--lift="{toastRoom.lift}px"
    data-lang-fade
    data-modal-also
    data-toast
    onpointermove={(e) => !pointerIn && reaching(e) && hold(true, null)}
    onpointerleave={() => hold(false, null)}
    onfocusin={(e) => {
      const from = e.relatedTarget as HTMLElement | null;
      if (!from || !(e.currentTarget as HTMLElement).contains(from)) cameFrom = from;
      hold(null, true);
    }}
    onfocusout={(e) => hold(null, !!(e.relatedTarget && (e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)))}
    out:rise|global={{ y: 8, scale: 1, duration: 280 }}
  >
  {#key store.toast.id}
    <div class="toast" class:replacing class:two={!!store.toast.action && !!store.toast.more} out:swapOut>
      <span class="text">{words(store.toast.text)}</span>
      {#if store.toast.action || store.toast.more}
        <span class="acts">
          {#each [store.toast.action, store.toast.more] as a, i (i)}
            {#if a}
              <button
                class:more={i === 1}
                use:takeKeyboard={i === 0 || !store.toast.action}
                onclick={(e) => {
                  // (Taken first: once the toast is gone, `a` reads nothing.)
                  const run = a.run;
                  store.toast = null;
                  pressed(e.detail === 0);
                  // (The Wall's own tour gives way first, its view put back: an Undo, a Show
                  // pressed under it is yours, never made from the tour's camera. Audit H2.)
                  wallTour.close("covered");
                  run();
                }}>{words(a.label)}</button
              >
            {/if}
          {/each}
        </span>
      {/if}
    </div>
  {/key}
  </div>
{/if}

<style>
  /* Clear of the note sizes and "?" at the board's corner; in a narrow panel, just above them.
     Centred on the panel while it fits between two corners' worth of room (the spacer on the
     left mirrors the corner on the right); a longer one gives up the left room first, its
     right end staying clear of the corner. */
  .holder {
    --base: 18px;
    position: absolute;
    left: 16px;
    right: 168px;
    bottom: var(--base);
    z-index: 60;
    display: flex;
    justify-content: center;
    pointer-events: none;
    /* (Moved, never laid out again: only its translate glides.) */
    transition: translate 0.32s var(--ease-glide);
  }
  /* A view with buttons along its bottom (Tidy, New note): just above them. */
  .holder.lifted {
    translate: 0 calc(var(--base) - var(--lift) - 12px);
  }
  .holder::before {
    content: "";
    flex: 0 1 152px;
  }
  .toast {
    pointer-events: auto;
    flex-shrink: 0;
    max-width: 100%;
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: 6px 6px 6px 14px;
    border-radius: 11px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-md);
    box-shadow: var(--pop-shadow);
    animation: toast-in 0.28s cubic-bezier(0.2, 0.85, 0.25, 1) backwards;
  }
  /* (Words alone: as much room on the right as on the left.) */
  .toast:not(:has(.acts)) {
    padding-right: 14px;
  }
  .toast.replacing {
    animation-delay: 0.1s;
  }
  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
  @container shell (max-width: 620px) {
    .holder {
      --base: 62px;
      right: 16px;
    }
    .holder::before {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .holder {
      transition: none;
    }
    .toast {
      animation: none;
    }
  }
  .text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* A narrow panel: the words may take two lines rather than be cut short beside the buttons. */
  @container shell (max-width: 620px) {
    .text {
      white-space: normal;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      line-height: 1.35;
      padding: 2px 0;
    }
  }
  /* The buttons stay together (wrapped, they move as one). */
  .acts {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 4px;
  }
  button {
    flex-shrink: 0;
    height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: color-mix(in srgb, var(--card) 16%, transparent);
    color: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover {
    background: color-mix(in srgb, var(--card) 26%, transparent);
  }
  /* Two buttons in a narrow panel ("« Chenby Co order » archivée · Annuler · Voir les
     archives"): when the words don't fit beside them, the words keep the first row (the name
     whole when it can be) and the buttons go to a row of their own, at the right. */
  .toast.two {
    flex-wrap: wrap;
    row-gap: 2px;
  }
  .toast.two .text {
    flex: 1 1 auto;
    padding: 4px 8px 4px 0;
  }
  .toast.two .acts {
    margin-left: auto;
  }
  /* A second button ("See archive") sits right after the first, quieter. */
  button.more {
    background: transparent;
    font-weight: 500;
  }
  button.more:hover {
    background: color-mix(in srgb, var(--card) 16%, transparent);
  }
</style>
