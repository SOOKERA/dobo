<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  // Every path waiting to be fitted, done together: all shown whole, all read, then those short of room
  // cut. (Each on its own, a list of 50 cut paths laid the whole window out 50 times. P3.)
  const waiting = new Set<HTMLElement>();
  function fitAll() {
    const all = [...waiting].filter((node) => node.isConnected);
    waiting.clear();
    for (const node of all) node.classList.remove("cut");
    // (No pixel of slack: a folder short of 1.9 px read 37 / 36 and showed "Travai › Clients".
    // Fixes audit, board-places, seen in Search.)
    const short = all.filter((node) => {
      const u = node.querySelector<HTMLElement>(".up");
      return u && u.scrollWidth > u.clientWidth;
    });
    for (const node of short) node.classList.add("cut");
  }
  /** In this moment, with the others that ask in it. */
  function soon(node: HTMLElement) {
    if (!waiting.size) queueMicrotask(fitAll);
    waiting.add(node);
  }
  // One watcher for them all: it tells of every one whose room changed at once.
  const paths = new Map<Element, Set<HTMLElement>>();
  const rooms =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((seen) => {
          for (const e of seen) for (const node of paths.get(e.target) ?? []) waiting.add(node);
          fitAll();
        });
  function watch(el: Element, node: HTMLElement) {
    const of = paths.get(el);
    if (of) return void of.add(node);
    paths.set(el, new Set([node]));
    rooms?.observe(el);
  }
  function unwatch(el: Element, node: HTMLElement) {
    const of = paths.get(el);
    if (!of?.delete(node) || of.size) return;
    paths.delete(el);
    rooms?.unobserve(el);
  }
</script>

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
    const on = [node, node.parentElement].filter((el): el is HTMLElement => !!el);
    for (const el of on) watch(el, node);
    soon(node);
    return {
      update: () => soon(node),
      destroy: () => {
        waiting.delete(node);
        for (const el of on) unwatch(el, node);
      },
    };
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
