<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A page's details, under its name and what it is (PagePaper; 4-type; the word itself is PageHead's). They
  // open as it is told what it is, the first of them ready to type, and close as it isn't any more, what
  // is under them gliding. Nothing typed is ever asked for.
  import DetailRows from "./DetailRows.svelte";
  import { kindOfRef } from "../../lib/kinds.svelte";
  import { kindsUi, under } from "../../lib/kindsUi.svelte";
  import { fold } from "../../lib/motion";
  import { store } from "../../lib/store.svelte";
  import type { Ref } from "../../lib/types";

  let {
    of,
    readOnly,
  }: {
    /** A board's page whose board has no note yet: the board. Its note is made with its first kind. */
    of: Ref;
    /** Archived, in the Trash, or a newer Dobo's. */
    readOnly: boolean;
  } = $props();

  let kind = $derived(kindOfRef(of));
  /** Another thing's details are drawn anew: what is being typed is never carried over to them. */
  let whose = $derived(store.thingOf(of)?.address);
</script>

{#if kind}
  {@const is = kind}
  <div class="details" transition:fold={{ y: 0 }}>
    {#key `${whose} ${is.id}`}<DetailRows {of} kind={is} {readOnly} onAdd={(from) => (kindsUi.change = { kind: is.id, at: under(from), field: "new", of })} />{/key}
  </div>
{/if}

<style>
  .details {
    margin-top: 10px;
  }
</style>
