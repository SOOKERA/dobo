<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Where something is, quiet and on one line: "Work › Clients › Acme › Website". When it doesn't
  // fit, the folders above go first, whole, for a "…" ("… › Website"; never half a word, never
  // "Work › …"); the last part shortens only when it can't fit even alone. It takes its colour and size from where
  // it sits.
  let { parts }: { parts: readonly string[] } = $props();

  let up = $derived(parts.slice(0, -1).join(" › "));
  let last = $derived(parts[parts.length - 1] ?? "");

  /** The folders above, whole when they fit, else "…" (tried whole again each time the room
   * changes). */
  function fit(node: HTMLElement, _words: string) {
    const check = () => {
      const u = node.querySelector<HTMLElement>(".up");
      if (!u) return;
      node.classList.remove("cut");
      // (No pixel of slack: a folder short of 1.9 px read 37 / 36 and showed "Travai › Clients".
      // Fixes audit, board-places, seen in Search.)
      if (u.scrollWidth > u.clientWidth) node.classList.add("cut");
    };
    const room = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    room?.observe(node);
    if (node.parentElement) room?.observe(node.parentElement);
    queueMicrotask(check);
    return { update: () => queueMicrotask(check), destroy: () => room?.disconnect() };
  }
</script>

<span class="path" use:fit={parts.join("\u0000")}
  >{#if up}<span class="up">{up}</span><span class="dots" aria-hidden="true">…</span><span class="sep">›</span>{/if}<span class="last">{last}</span></span
>

<style>
  .path {
    display: inline-flex;
    align-items: baseline;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
  }
  .up {
    flex: 0 1000 auto;
    min-width: 0;
    overflow: hidden;
  }
  .dots {
    display: none;
    flex: none;
  }
  .path:global(.cut) .up {
    flex: 0 0 0;
    width: 0;
  }
  .path:global(.cut) .dots {
    display: inline;
  }
  .sep {
    flex: none;
    padding: 0 0.32em;
  }
  /* (Whole while it fits at all: never cut mid-word for its folders' sake. Alone and still too
     long, it shortens with its own "…", never cut off by the line's end.) */
  .last {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
