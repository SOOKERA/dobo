<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // What comes in when you move to another board or folder, once the place you leave has started
  // sliding away (`started`: its slide's first frame is on screen, 150 ms at most): mounting a
  // big board takes a moment on a slower computer, and the slide never waits for it (the
  // compositor keeps it moving; the new place's own slide in waits longer than that anyway:
  // placeIn). `now`: at once (the first place shown).
  import { onMount, type Snippet } from "svelte";

  let { now, started, children }: { now: boolean; started?: () => Promise<unknown>; children: Snippet } = $props();
  let ready = $state((() => now)());
  onMount(() => {
    if (ready) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // (A frame first: the leaving place's slide is made by then.)
    const f = requestAnimationFrame(() => {
      const most = new Promise((r) => (timer = setTimeout(r, 150)));
      void Promise.race([started?.() ?? Promise.resolve(), most]).then(() => live && (ready = true));
    });
    return () => {
      live = false;
      cancelAnimationFrame(f);
      clearTimeout(timer);
    };
  });
</script>

{#if ready}{@render children()}{/if}
