<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A line's link, after its words (3-link): the other's sign and name as they are now, followed by
  // a click, or Enter once the keyboard is on it. It flows with the words and wraps as they do.
  // Archived, it is quieter and still opens; in the Trash, grey, it opens the Trash on it; gone, its
  // last name in plain words. (A press on it can still carry its line away.)
  import { followThing, thingLook, whereWords } from "../../lib/links.svelte";
  import { itemDrag } from "../../lib/itemdrag.svelte";
  import type { LineLink } from "../../lib/types";

  let { link }: { link: LineLink } = $props();
  let now = $derived(thingLook(link.dst));
  let name = $derived(now?.name.trim() || link.name.trim() || "…");
  let first = $derived(/^\S{1,16}/u.exec(name)?.[0] ?? "");
  // (A kind's own board, "Books": that kind's symbol in the square's place.)
  let kindBoard = $derived(now?.sign === "board" && !!now?.symbol);
  let sign = $derived(kindBoard ? "kind-board" : now?.sign === "board" || now?.sign === "note" ? now.sign : "symbol");

  function follow(e: Event) {
    e.stopPropagation();
    e.preventDefault();
    // (Let go here after its line was carried: not a click.)
    if (itemDrag.item || performance.now() - itemDrag.carryEnded < 250) return;
    void followThing(link.dst);
  }
</script>

{#if now}
  <span
    class="thing"
    role="link"
    tabindex="0"
    data-away={now.away || null}
    data-tip={whereWords(link.dst) || null}
    onclick={follow}
    ondblclick={(e) => e.stopPropagation()}
    onkeydown={(e) => {
      if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) follow(e);
    }}><span class="first"><span class="sign {sign}" data-sign={kindBoard ? now.symbol : now.sign} style:--sign={now.colour} aria-hidden="true"></span>{first}</span>{name.slice(first.length)}</span
  >
{:else}<span>{name}</span>{/if}

<style>
  .thing {
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 60%, transparent);
    font-weight: 500;
    cursor: pointer;
  }
  .thing:hover {
    border-bottom-color: var(--accent);
  }
  .first {
    white-space: nowrap;
  }
  .sign {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin: 0 5px 0 1px;
    border-radius: 50%;
    background: var(--sign, var(--accent));
  }
  /* (Its kind's symbol, white in its colour: `--symbol`, kinds/symbols.css.) */
  .sign.symbol {
    position: relative;
    width: 15px;
    height: 15px;
    vertical-align: -3px;
  }
  .sign.symbol::after {
    position: absolute;
    inset: 2.5px;
    background: var(--card);
    content: "";
    mask: var(--symbol, linear-gradient(transparent, transparent)) center / contain no-repeat;
  }
  /* (The little square of the sidebar, as the writing's links have it: lib/writing/page.css.) */
  .sign.board {
    width: 13px;
    height: 13px;
    vertical-align: -2px;
    border-radius: 0;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='2.5 2.5 19 19'%3E%3Crect x='3.5' y='3.5' width='17' height='17' rx='3' fill='none' stroke='%23000' stroke-width='1.8'/%3E%3Crect x='7.3' y='7.3' width='3.9' height='4.2' rx='.9'/%3E%3Crect x='12.8' y='7.3' width='3.9' height='6.6' rx='.9'/%3E%3Crect x='7.3' y='13.1' width='3.9' height='3.6' rx='.9'/%3E%3C/svg%3E") center / contain no-repeat;
  }
  /* (A kind's own board: its symbol where the square is, drawn as the square is.) */
  .sign.kind-board {
    width: 13px;
    height: 13px;
    vertical-align: -2px;
    border-radius: 0;
    mask: var(--symbol, linear-gradient(transparent, transparent)) center / contain no-repeat;
  }
  .thing[data-away] {
    color: var(--muted);
    border-bottom-color: var(--line);
  }
  .thing[data-away="archive"] {
    border-bottom-style: dashed;
    border-bottom-color: color-mix(in srgb, var(--muted) 55%, transparent);
  }
  .thing[data-away="trash"] .sign {
    background: var(--muted);
    opacity: 0.6;
  }
</style>
