<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // What a board's list says beside its name (6-project): "Notes of Website · 8 of 18 done"; with little room
  // "8 of 18 done" (8-a). Worked out from the tasks of the notes it shows, nothing set by hand.
  import { t } from "../../lib/i18n.svelte";
  import type { ListParts, ListRoom } from "./listParts";

  let { data, lines, list, room }: ListParts & { room?: ListRoom } = $props();

  let tasks = $derived.by(() => {
    let [done, all] = [0, 0];
    for (const l of lines) {
      const f = data.facts(l);
      done += f.done;
      all += f.all;
    }
    return { done, all };
  });
  /** Its name and its buttons need the room: the count alone, rather than words cut on both sides. (Short of
   * room before that, "Notes of Website" gives way first, never the list's name.) */
  let tight = $derived(!!room?.width && room.width < 680);
  // (Named as its board: not said twice.)
  let of = $derived(data.board && !room?.short && !tight && (list.name.trim() || data.board.name) !== t("Notes of {name} (board)", { name: data.board.name }) ? t("Notes of {name} (board)", { name: data.board.name }) : "");
  let says = $derived(tasks.all ? t("{a} of {b} done", { a: tasks.done, b: tasks.all }) : t("{n} in all", { n: lines.length }));
</script>

{#if data.board}<p class="says" aria-live="polite">{#if of}<span class="of">{of}</span><span aria-hidden="true">&nbsp;·&#32;</span>{/if}<span class="n">{says}</span></p>{/if}

<style>
  .says {
    display: flex;
    flex: 0 100 auto;
    min-width: 0;
    margin: 0;
    padding-top: 3px;
    font-size: var(--t-md);
    line-height: 20px;
    color: var(--muted);
    white-space: pre;
  }
  .of {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .n {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
</style>
