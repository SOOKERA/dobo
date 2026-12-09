<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The rows' fixed words, once for the whole app, in the language of the moment: rows point at
  // them by id (`aria-labelledby={wordId(…)}`), lib/wordLabels.ts. Hidden: screen readers still
  // read a hidden label named by `aria-labelledby`. Smooth round, S6 a. And the words said round a
  // line's own (FRAMES), each in its two parts, before the name and after it (breakage fix round,
  // board L2).
  import { t } from "../lib/i18n.svelte";
  import { FRAMES, NAME_MARK, WORDS, frameIds, frameParts, wordId } from "../lib/wordLabels";
</script>

<div class="word-labels" hidden>
  {#each WORDS as word (word)}<span id={wordId(word)}>{t(word)}</span>{/each}
  {#each FRAMES as frame (frame)}
    {@const [a, b] = frameParts(t(frame, { name: NAME_MARK }))}
    {@const [aId, bId] = frameIds(frame)}
    <span id={aId}>{a}</span><span id={bId}>{b}</span>
  {/each}
</div>
