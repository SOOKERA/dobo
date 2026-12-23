<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Linked from", at the foot of a page (3-page): what links to it, from the writing, a line or a
  // detail, each with the sentence it is in; pressed, it opens there (a line: gone to where it is, lit:
  // lib/goToLine). Several in one page are under its name once. Archived ones are marked; what is in the Trash isn't here. Nothing links: nothing
  // shows. `of`: the page's note, or its board while it has none.
  import { untrack } from "svelte";
  import ThingSign from "./ThingSign.svelte";
  import { awayWords, linkedFrom, thingLook } from "../../lib/links.svelte";
  import { goToLine } from "../../lib/goToLine";
  import { openThing } from "../../lib/trail.svelte";
  import { noteTitle } from "../../lib/names";
  import { look } from "../../lib/look.svelte";
  import { swatchOf } from "../../lib/palette";
  import { store } from "../../lib/store.svelte";
  import { fadeQuick, fold } from "../../lib/motion";
  import { t } from "../../lib/i18n.svelte";
  import type { LinkedFrom, Ref } from "../../lib/types";
  import type { ThingLook } from "../../lib/writing/setup";

  let { of }: { of: Ref } = $props();

  let all = $state.raw<LinkedFrom[]>([]);
  let me = $derived(store.thingOf(of)?.address ?? null);

  // ---- Asked again when what links may have changed ----
  /** A number that moves as a row of `rows` changes, this page's own apart: writing here changes
   * nothing of what links here. */
  function othersAt(rows: () => readonly { address: string }[]): () => number {
    let was: readonly unknown[] = [];
    let at = 0;
    return () => {
      const next = rows().filter((r) => r.address !== me);
      if (next.length !== was.length || next.some((r, i) => r !== was[i])) at++;
      was = next;
      return at;
    };
  }
  let pagesAt = $derived.by(othersAt(() => store.pages));
  let thingsAt = $derived.by(othersAt(() => store.things));
  /** The words of the lines that link here. */
  let linesAt = $derived.by(() => {
    const here = store.lineLinks.filter((l) => l.dst === me);
    if (!here.length) return "";
    const ids = new Set(here.map((l) => l.item_id));
    return store.items.filter((i) => ids.has(i.id)).map((i) => `${i.id} ${i.note_id} ${i.text}`).join("\n");
  });
  /** A number that moves as one of the pages here says something else (a thing its sentence links to was
   * renamed: this one, or another). */
  let saidAt = $derived.by(
    ((n) => () => {
      const said = store.saidAgain;
      return untrack(() => all.some((l) => l.src && said.has(l.src))) ? ++n : n;
    })(0),
  );
  let turn = 0;
  $effect(() => {
    void [pagesAt, thingsAt, linesAt, saidAt];
    const address = me;
    // (What was found isn't read here: asked again for what it found, it would never stop asking.)
    const had = untrack(() => all.length > 0);
    if (!address) return void (had && (all = []));
    const mine = ++turn;
    // (A moment after the first time: several changes at once are one question.)
    const wait = setTimeout(() => {
      void linkedFrom({ address }).then(
        (got) => mine === turn && (all = got),
        () => {},
      );
    }, had ? 120 : 0);
    return () => clearTimeout(wait);
  });

  interface Row {
    key: string;
    look: ThingLook;
    /** The first of its thing: its name shows. */
    first: boolean;
    words: string;
    open: () => void;
  }
  const own = $derived(me ? (thingLook(me)?.name ?? "") : "");
  let rows = $derived.by((): Row[] => {
    const out: Row[] = [];
    let last = -1;
    // (A page, its lines and its details together, where the first of them is.)
    const order = new Map<number, number>();
    for (const l of all) if (!order.has(l.note)) order.set(l.note, order.size);
    for (const l of [...all].sort((a, b) => order.get(a.note)! - order.get(b.note)!)) {
      const n = store.noteById(l.note);
      if (!n) continue;
      const s = swatchOf(n, store.custom);
      const is: ThingLook = (l.src && thingLook(l.src)) || { name: noteTitle(n), sign: "note", colour: look.dark ? s.dark.dot : s.light.dot, away: l.away };
      // (Put in the Trash a moment ago: not here any more.)
      if (is.away === "trash") continue;
      const words = l.from === "line" ? `${l.words} ${own}`.trim() : l.from === "detail" ? (store.fields.find((f) => f.id === l.block)?.name ?? "") : l.words;
      const ref: Ref = l.src ? { address: l.src } : { note: l.note };
      out.push({ key: `${l.note} ${l.from} ${l.block}`, look: is, first: l.note !== last, words, open: () => void (l.from === "line" ? goToLine(Number(l.block)) : openThing(ref, "link", l.from === "page" ? { block: l.block } : {})) });
      last = l.note;
    }
    return out;
  });
</script>

{#if rows.length}
  <section class="linked" aria-label={t("Linked from")} transition:fadeQuick={{ duration: 200 }}>
    <h2 class="linked-title">{t("Linked from")}</h2>
    <ul>
      {#each rows as r (r.key)}
        <li transition:fold>
          <button class="row" onclick={r.open}>
            {#if r.first}
              <span class="who"><ThingSign look={r.look} /><span class="name" class:away={!!r.look.away}>{r.look.name}</span>{#if r.look.away}<span class="put-away">{awayWords(r.look.away)}</span>{/if}</span>
            {:else}<span class="who same"><span class="visually-hidden">{r.look.name}</span></span>{/if}
            <span class="words">{r.words}</span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .linked {
    container: linked / inline-size;
    padding-top: 18px;
    border-top: 1px solid var(--line);
  }
  .linked-title {
    margin: 0 0 8px;
    font-family: var(--serif);
    font-style: italic;
    font-size: 17px;
    font-weight: 400;
    line-height: 1.3;
    color: var(--muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  /* (Pressed, its ground reaches 10 px past the words on each side: they stay on the page's line.) */
  .row {
    display: grid;
    grid-template-columns: 216px minmax(0, 1fr);
    column-gap: 10px;
    align-items: start;
    width: calc(100% + 20px);
    min-height: 36px;
    margin: 0 -10px;
    padding: 8px 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    font: inherit;
    font-size: var(--t-base);
    line-height: 20px;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    transition: background-color 0.12s;
  }
  .row:hover {
    background: var(--hover);
  }
  .who {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 8px;
    min-width: 0;
  }
  .name {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .name.away {
    color: var(--soft);
  }
  .put-away {
    flex-basis: 100%;
    padding-left: 26px;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .words {
    color: var(--soft);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  /* Narrow (docked): the sentence under the name. */
  @container linked (max-width: 480px) {
    .row {
      grid-template-columns: minmax(0, 1fr);
      row-gap: 2px;
    }
    .words {
      padding-left: 26px;
    }
    .who.same {
      display: none;
    }
  }
</style>
