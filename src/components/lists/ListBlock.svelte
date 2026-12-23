<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A list in a page: its head (its name, how many, Sort, Filter, Table | Cards), its lines, its foot. The
  // frame alone: each piece is a file of its own, given the same things (listParts.ts). Drawn in the list's
  // element by drawList.ts, which tells it its settings as they change.
  // A board's notes are short beside the board and docked (8-narrow); a kind's things stay a table there, which
  // slides sideways under their names. On a Wall nothing scrolls: short, always.
  import { onDestroy, untrack } from "svelte";
  import { desk } from "../../lib/desk.svelte";
  import "../kinds/cells.css";
  import ListHead from "./ListHead.svelte";
  import Table from "./Table.svelte";
  import Cards from "./Cards.svelte";
  import ShortList from "./ShortList.svelte";
  import { aloneIn } from "../../lib/listPage";
  import { several } from "../../lib/kindNames";
  import { i18n } from "../../lib/i18n.svelte";
  import { latinKey } from "../../lib/keyboard";
  import { store } from "../../lib/store.svelte";
  import { ListData } from "../../lib/lists.svelte";
  import { columnName } from "./sortWords";
  import { lineWords } from "./listRow";
  import { SHORT_UNDER, spotOf, type ListParts, type ListRoom } from "./listParts";
  import type { ListSettings, ListTools } from "../../lib/writing";

  let { list: given, tools, onReady }: { list: ListSettings; tools: ListTools; /** Its first lines are drawn: the quiet place kept for it can go. */ onReady: () => void } = $props();

  let now = $state.raw(untrack(() => given));
  /** As its page has them. */
  let said = untrack(() => given);
  /** Changed here, on their way to the page: shown at once. */
  let root = $state<HTMLElement>();
  let asked: Partial<ListSettings>[] = [];
  /** Its table gives way to its cards, or back. The one that goes says where one was before the other is made
   * (Svelte tells it a frame too late), and is out of the flow at once: the other opens at its own place. */
  function giveWay() {
    const out = ["position", "top", "left", "width"] as const;
    const bodies = [...(root?.querySelectorAll<HTMLElement>(":scope > [data-body]") ?? [])];
    const goes = bodies.find((b) => !b.inert);
    // (Come back to before it was gone: in the flow again.)
    for (const b of bodies) for (const p of out) b.style.removeProperty(p);
    if (!goes) return;
    goes.dispatchEvent(new CustomEvent("outrostart"));
    const at = [goes.offsetTop, goes.offsetLeft, goes.offsetWidth];
    goes.style.position = "absolute";
    out.slice(1).forEach((p, i) => goes.style.setProperty(p, `${at[i]}px`));
  }
  const show = () => {
    const next: ListSettings = Object.assign({}, said, ...asked);
    if (next.view !== now.view) giveWay();
    now = next;
    if (asked.length) return;
    release();
    for (const f of told.splice(0)) f();
  };
  /** Undo waits for what was just asked here: pressed at once, it takes that back, never the step before. */
  let unhold: (() => void) | null = null;
  const told: (() => void)[] = [];
  const release = () => (unhold?.(), (unhold = null));
  async function kept() {
    send();
    if (asked.length) await new Promise<void>((r) => told.push(r));
    await desk.flush();
  }
  const like = (p: Partial<ListSettings>) => Object.entries(p).every(([k, v]) => JSON.stringify(v) === JSON.stringify(said[k as keyof ListSettings]));
  /** Its settings changed, by its page (one kept, Undo, a save elsewhere). */
  export function update(list: ListSettings) {
    said = list;
    asked = asked.filter((p) => !like(p));
    show();
  }
  /** Not given to the page yet: the list shows it first, the page is saved in the moment after. */
  let toSend: Partial<ListSettings>[] = [];
  function drop(patch: Partial<ListSettings>) {
    if (!asked.includes(patch)) return;
    asked = asked.filter((p) => p !== patch);
    show();
  }
  function send() {
    for (const patch of toSend.splice(0)) {
      if (!tools.set(patch)) drop(patch);
      // (Not kept, and said by the page: as it was.)
      else setTimeout(() => drop(patch), 3000);
    }
  }
  function set(patch: Partial<ListSettings>) {
    if (tools.readOnly || (!asked.length && like(patch))) return;
    unhold ??= store.holdForUndo(kept);
    asked = [...asked, patch];
    toSend.push(patch);
    show();
    requestAnimationFrame(() => setTimeout(send));
  }
  // (Its page going meanwhile: kept all the same.)
  onDestroy(() => (send(), release(), told.splice(0).forEach((f) => f())));
  /** Enter on the list chosen whole: the keyboard goes into it. */
  export function enter() {
    body?.focusIn();
  }
  /** As words, its heads first (a copy as text); null: not read yet. */
  export function table(): string[][] | null {
    if (!data.ready) return null;
    const cols = data.columns(now).map((c) => ({ ...c, name: columnName(data, c.col) }));
    return [cols.map((c) => c.name), ...data.shown(now).map((l) => cols.map((c) => lineWords(l, c, data)))];
  }
  let body = $state<{ focusIn: () => void }>();

  /** What it gathers: the same one as long as it says the same, whatever else is set (its lines are read
   * again only for another). */
  const ofWords = $derived(JSON.stringify(now.of));
  const of = $derived(JSON.parse(ofWords) as ListSettings["of"]);
  const data = new ListData(() => of);
  $effect(() => data.start());
  $effect(() => {
    if (data.ready || data.failed || data.gone) untrack(onReady);
  });

  let width = $state(0);
  let room = $derived.by((): ListRoom => {
    const spot = root ? spotOf(root) : "full";
    return { spot, width, short: spot === "wall" || ("board" in of && (spot !== "full" || (width > 0 && width < SHORT_UNDER))) };
  });
  /** All there is in its page: decided as it comes, so words written under it later never fold it. */
  let alone = $state(true);
  let pageName = $state<string | null>(null);
  $effect(() => {
    if (!root) return;
    alone = aloneIn(root.closest(".list-block"));
    pageName = root.closest(".sheet")?.querySelector("h1")?.textContent?.trim() ?? null;
  });
  /** What it gathers, where nothing else says it. */
  let title = $derived.by(() => {
    if (now.name || !data.kind) return now.name;
    const k = data.kind;
    const is = store.places.find((p) => p.id === k.place_id)?.name ?? several(k.name, i18n.lang);
    return is === pageName ? "" : is;
  });
  /** Its lines, filtered and sorted again only when what does that changed: never for another view, a
   * column's width, a name. */
  const how = $derived(JSON.stringify([now.sort, now.where, now.archived]));
  const lines = $derived.by(() => {
    const [sort, where, archived] = JSON.parse(how) as [ListSettings["sort"], ListSettings["where"], ListSettings["archived"]];
    return data.shown({ sort, where, archived });
  });
  let parts = $derived<ListParts>({
    list: now,
    data,
    lines,
    readOnly: tools.readOnly,
    set,
    leave: () => tools.leave(),
  });

  /** In the writing, Ctrl+Z is the writing's: from a list it is the board's, which has its sorts, its widths
   * and what is typed in its cells. Esc: back to the words. (A field's keys are the field's.) */
  function keys(e: KeyboardEvent) {
    if (e.defaultPrevented || (e.target as Element).closest("input, textarea")) return;
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const k = ctrl ? latinKey(e) : e.key;
    if (ctrl && (k === "z" || k === "y")) void (k === "y" || e.shiftKey ? store.redo() : store.undo());
    else if (k === "Escape") tools.leave();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="list" bind:this={root} bind:clientWidth={width} onkeydown={keys}>
  {#if data.ready || data.gone || data.failed}
    <ListHead {...parts} {room} {title} />
    {#if room.short}
      <ShortList bind:this={body} {...parts} {room} />
    {:else if now.view === "cards"}
      {#if width > 0}<Cards bind:this={body} {...parts} {room} />{/if}
    {:else}
      {#if width > 0}<Table bind:this={body} {...parts} {room} {alone} />{/if}
    {/if}
  {/if}
</div>

<style>
  .list {
    position: relative;
    font-family: var(--sans);
    color: var(--soft);
    white-space: normal;
  }
</style>
