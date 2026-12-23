<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // What opens over the board about what things are (lib/kindsUi.svelte.ts), mounted once by App over
  // everything but the views: the word's card, "This is a…", "Change…", a calculation being made. Each
  // opened is its own: asked again elsewhere, a new one comes where it was asked, the old one leaving as it
  // came.
  import "./symbols.css";
  import WordCard from "./WordCard.svelte";
  import KindPick from "./KindPick.svelte";
  import KindChange from "./KindChange.svelte";
  import CalcCard from "../lists/CalcCard.svelte";
  import { kindsUi } from "../../lib/kindsUi.svelte";
  import { store } from "../../lib/store.svelte";

  // (A view came over the board: Settings, Search, Tidy…)
  $effect(() => {
    if (store.over) kindsUi.close();
  });
</script>

{#each kindsUi.card ? [kindsUi.card] : [] as m (m)}
  <WordCard ask={m} />
{/each}
{#each kindsUi.pick ? [kindsUi.pick] : [] as m (m)}
  <KindPick ask={m} />
{/each}
{#each kindsUi.change ? [kindsUi.change] : [] as m (m)}
  <KindChange ask={m} />
{/each}
{#each kindsUi.calc ? [kindsUi.calc] : [] as m (m)}
  <CalcCard ask={m} />
{/each}
