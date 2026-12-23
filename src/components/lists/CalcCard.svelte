<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  // A calculation being made is a file of its own (CalcMaker), fetched only when it may be asked for: as
  // "Change…" opens, the one way there is to it, so that it is there by the time it is.
  import { kindsUi } from "../../lib/kindsUi.svelte";

  let Maker = $state.raw<typeof import("./CalcMaker.svelte").default | null>(null);
  let coming: Promise<void> | null = null;
  function fetchIt(): void {
    coming ??= import("./CalcMaker.svelte").then(
      (m) => void (Maker = m.default),
      // (Asked again the next time.)
      () => void (coming = null),
    );
  }
  $effect.root(() => {
    $effect(() => {
      if (kindsUi.change || kindsUi.calc) fetchIt();
    });
  });
</script>

<script lang="ts">
  import type { CalcAsk } from "../../lib/kindsUi.svelte";

  let { ask }: { ask: CalcAsk } = $props();
</script>

{#if Maker}<Maker {ask} />{/if}
