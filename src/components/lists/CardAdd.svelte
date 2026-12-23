<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // "Add" under the cards, as under the table and with its looks (list.css): a name, Enter makes it and the
  // field is ready for the next; Esc closes it, a click elsewhere keeps what was typed.
  import { onDestroy, tick } from "svelte";
  import Icon from "../Icon.svelte";
  import "./list.css";
  import { addLine } from "./addLine";
  import { leftByHand } from "./keyboard";
  import { composing } from "../../lib/compose";
  import { holdKeys } from "../../lib/holdKeys";
  import { t } from "../../lib/i18n.svelte";
  import { focusSelect } from "../../lib/modal";
  import { keptAtFlush } from "../../lib/openFields";
  import { store } from "../../lib/store.svelte";
  import type { ListData, ListLine } from "../../lib/lists.svelte";

  let { data, lines, onSee }: { data: ListData; lines: readonly ListLine[]; /** Shows the line asked for. */ onSee: (id: number) => void } = $props();

  let adding = $state(false);
  let name = $state("");
  let row = $state<HTMLElement>();
  let gone = false;
  onDestroy(() => void (gone = true));

  async function add() {
    const is = name.trim();
    if (!is) return void (adding = false);
    name = "";
    const id = await addLine(data, is);
    if (gone) return;
    if (id == null) {
      // (Not made, and said: its words are there again.)
      name ||= is;
      adding = true;
      return;
    }
    await tick();
    const i = lines.findIndex((l) => l.id === id);
    if (i < 0) store.showToast(() => t("“{name}” is added. A filter keeps it out of this list.", { name: is }));
    else if (lines.length - i > 12) store.showToast(() => t("“{name}” is added, further down.", { name: is }), { label: () => t("Show"), run: () => gone || onSee(id) });
    row?.scrollIntoView({ block: "nearest" });
  }
  function keys(e: KeyboardEvent) {
    if (composing(e)) return;
    e.stopPropagation();
    if (e.key === "Enter") void add();
    // (Kept, and the keyboard goes on.)
    else if (e.key === "Tab") return left();
    else if (e.key === "Escape") {
      name = "";
      adding = false;
      void tick().then(() => row?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }));
    } else return;
    e.preventDefault();
  }
  function left(): Promise<void> | void {
    if (!adding) return;
    adding = false;
    if (name.trim()) return add();
  }
</script>

<div class="lt-under" style:--row="46px" bind:this={row}>
  {#if adding}
    <label class="lt-new"><span class="sign"><Icon name="plus" size={14} stroke={1.9} /></span><input bind:value={name} use:focusSelect use:keptAtFlush={left} maxlength="200" autocomplete="off" spellcheck="false" placeholder={t("Its name")} aria-label={t("Add: its name")} onkeydown={keys} use:holdKeys={() => adding} onblur={(e) => leftByHand(e) && void left()} /></label>
  {:else}
    <button class="lt-add" onclick={() => (adding = true)}><span class="sign"><Icon name="plus" size={14} stroke={1.9} /></span>{t("Add")}</button>
  {/if}
</div>
