<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A search result's page: its icon, its name and a chevron, over what matched on it. A click
  // opens the page at its first part that matched (Pages.svelte works out which, then the shell
  // goes there and the search is cleared).
  import Icon from "../Icon.svelte";
  import { iconOf, nameOf, type PagePlace } from "../../lib/settingsNav";
  import { t } from "../../lib/i18n.svelte";

  let { page, onOpen }: { page: PagePlace; onOpen: (page: PagePlace) => void } = $props();
  let name = $derived(t(nameOf(page)));
</script>

<button class="found-label" aria-label={t("Go to {label}", { label: name })} onclick={() => onOpen(page)}>
  <Icon name={iconOf(page)} size={14} stroke={2} />
  <span>{name}</span>
  <span class="chev" aria-hidden="true"><Icon name="chev-right" size={12} stroke={2.2} /></span>
</button>

<style>
  /* (A quiet label, the first row of what matched right under it.) */
  .found-label {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 20px;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
    transition: color 0.15s var(--ease-out);
  }
  .found-label:hover {
    color: var(--soft);
  }
  .found-label :global(svg) {
    flex: none;
  }
  .chev {
    display: grid;
    place-items: center;
    margin-left: -2px;
  }
  /* The results (Pages.svelte's found mode) as A-search draws them: each page's results one part,
     the rule over its label, and the first part that matched going on under the label with no
     rule or room of its own (a part that `cont`inues has none to give back either). */
  :global(.settings-sheet .pages.finding .found) {
    border-top: 1px solid var(--line);
    padding-top: var(--s4);
  }
  :global(.settings-sheet .pages.finding .part:not(.gone):not(.part:not(.gone) ~ .part)) {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }
  /* (Its title, when it has one, a little below the label: as far as a row's words sit.) */
  :global(.settings-sheet .pages.finding .part:not(.gone):not(.part:not(.gone) ~ .part) > h3) {
    margin-top: var(--s2);
  }
  /* B: the first page's label on the search field's middle line (as a page's first row), no rule
     over it: the field is 38 px, the label 20. */
  :global(.settings-sheet .pages[data-layout="B"].finding .page:not(.gone):not(.page:not(.gone) ~ .page) > .found) {
    padding-top: 9px;
    border-top: 0;
  }
</style>
