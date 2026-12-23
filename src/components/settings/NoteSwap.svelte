<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A note whose words follow a choice: the old words fade out of the way, the new ones fade in,
  // and the room eases to the new height.
  import { arrive, easeHeight, leave } from "../../lib/motion";

  let { key, text }: { key: unknown; text: string } = $props();
</script>

<div class="note-room" use:easeHeight>
  <div class="note-stack">
    {#key key}
      <p class="note" in:arrive={{ delay: 90, duration: 220, y: 0 }} out:leave={{ duration: 110, y: 0 }}>{text}</p>
    {/key}
  </div>
</div>
