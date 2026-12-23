<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The small bar over a note being written in on the Wall (7-write): bold, italic, a title, a list, a
  // link. At 100 % whatever the zoom; its buttons never take the keyboard from the words, and say what
  // the words at the caret are.
  import { t } from "../../lib/i18n.svelte";
  import type { WriterHands } from "./WallWriter.svelte";

  let { hands }: { hands: WriterHands } = $props();

  /** What the words at the caret are. */
  let on = $state({ bold: false, italic: false, title: false, list: false, link: false });
  function look() {
    // (Going, its writing is gone before it has faded.)
    const words = hands?.el();
    const n = window.getSelection()?.focusNode;
    const el = n ? (n.nodeType === 1 ? (n as Element) : n.parentElement) : null;
    if (!words || !el || !words.contains(el)) return;
    const is = (s: string) => {
      const x = el.closest(s);
      return !!x && words.contains(x) && x !== words;
    };
    const now = { bold: is("strong"), italic: is("em"), title: is("h2, h3, h4"), list: is("ul:not(.ticks)"), link: is("a") };
    if (JSON.stringify(now) !== JSON.stringify(on)) on = now;
  }
  let frame = 0;
  const soon = () => void (frame ||= requestAnimationFrame(() => ((frame = 0), look())));
  $effect(() => {
    soon();
    document.addEventListener("selectionchange", soon);
    return () => {
      document.removeEventListener("selectionchange", soon);
      cancelAnimationFrame(frame);
    };
  });
  function run(what: Parameters<WriterHands["run"]>[0]) {
    hands.run(what);
    soon();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (each button has its own name; a press here keeps the keyboard in the words) -->
<div class="bar" role="toolbar" tabindex="-1" aria-label={t("Writing")} onmousedown={(e) => e.preventDefault()}>
  <button class="b" class:on={on.bold} aria-pressed={on.bold} aria-label={t("Bold")} data-tip={t("Bold")} data-tip-keys="Ctrl+B" tabindex="-1" onclick={() => run("bold")}>B</button>
  <button class="i" class:on={on.italic} aria-pressed={on.italic} aria-label={t("Italic")} data-tip={t("Italic")} data-tip-keys="Ctrl+I" tabindex="-1" onclick={() => run("italic")}>I</button>
  {#if hands.blocks}
    <button class="title" class:on={on.title} aria-pressed={on.title} tabindex="-1" onclick={() => run("title")}>{t("Title")}</button>
    <button class:on={on.list} aria-pressed={on.list} tabindex="-1" onclick={() => run("list")}>{t("List")}</button>
  {/if}
  <button class:on={on.link} aria-pressed={on.link} data-tip={t("Link the words selected")} data-tip-keys="Ctrl+K" tabindex="-1" onclick={() => run("link")}>{t("Link")}</button>
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: 11px;
    background: var(--card);
    box-shadow: var(--pop-shadow);
    outline: 0;
  }
  button {
    min-width: 30px;
    height: 28px;
    padding: 0 9px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
  }
  button:hover {
    background: var(--hover);
  }
  button.on {
    background: var(--chip);
  }
  .b {
    font-weight: 700;
  }
  .i {
    font-family: var(--serif);
    font-size: 17px;
    font-style: italic;
  }
  .title {
    font-family: var(--serif);
    font-size: 16px;
    font-weight: 600;
  }
</style>
