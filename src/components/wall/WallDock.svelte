<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Wall's tools, at the bottom in the middle. Wide: Select, Hand | Note, Words, Zone,
  // Thread, Picture | Undo. The note tool makes a new note where the Wall is clicked next (N: one in
  // the middle of the view at once); the words tool, words typed where it is clicked next (T: in
  // the middle at once); the zone tool, a zone drawn from where it is pressed next (a click: one
  // of the usual size there; Z: one round what is selected, else in the view, at once); the thread
  // tool, two things clicked one after the other joined by a thread (L; W3a); the pencil, strokes
  // drawn on pictures (D; W9): while it or its eraser (E) is in hand, a small tray over the dock
  // holds its colours (ink, then the notes' nine) and the eraser, and says where it draws when it
  // is pressed off any picture. Narrow
  // (under 760 px): the short dock, Select | Note, Words, Thread, Pencil, Picture | the zoom (its % opens a
  // small menu: Back to 100 %, Fit everything in view (W5; W1a audit L14); Space + drag still moves
  // the view; Z still makes a zone). The Picture
  // tool opens the system's picker (W2b): the pictures picked come in a row in the middle of the
  // view. The tools still to come are drawn, not pressable yet. Its middle lines up with the corner's
  // controls, and it stays clear of them when the Wall is just wide enough.
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { penciling, wallUi, type WallTool } from "../../lib/wallUi.svelte";
  import { PENCIL_COLOURS, inkColour, missToSay, pickTool, type PencilColour } from "../../lib/wallPencil";
  import { keysText, t, type Key } from "../../lib/i18n.svelte";
  import { pushLayer } from "../../lib/layers";
  import { toastAbove } from "../../lib/toastroom.svelte";
  import { fadeQuick, pop } from "../../lib/motion";
  import { untrack } from "svelte";

  /** On its way out (the notes gliding back to the columns): it fades. */
  let { going = false }: { going?: boolean } = $props();

  interface Tool {
    icon: string;
    label: Key;
    tool?: WallTool;
    keys?: string;
    /** Not in the short dock. */
    wide?: boolean;
    sep?: boolean;
    /** Done at once (no tool held): the Picture tool's picker. */
    act?: () => void;
  }
  const TOOLS: Tool[] = [
    { icon: "cursor", label: "Select", tool: "select", keys: "V" },
    { icon: "hand", label: "Move the view", tool: "hand", keys: "H|Space+Drag", wide: true },
    { icon: "sticky", label: "New note", tool: "note", keys: "N", sep: true },
    { icon: "words", label: "Words", tool: "words", keys: "T" },
    { icon: "zone", label: "Zone", tool: "zone", keys: "Z", wide: true },
    // (Two things clicked are joined, or drag from a dot on a thing's side: W3a.)
    { icon: "thread", label: "Thread", tool: "thread", keys: "L" },
    // (Strokes drawn on pictures; its eraser is in its tray: W9.)
    { icon: "pencil", label: "Pencil", tool: "pencil", keys: "D" },
    // (Pictures picked on this computer, in a row in the middle of the view: W2b.)
    { icon: "image", label: "Add pictures…", keys: "P", act: () => void wallUi.hands?.pickPictures() },
  ];
  let narrow = $derived(wallUi.narrow);
  let tools = $derived(narrow ? TOOLS.filter((x) => !x.wide) : TOOLS);
  let pc = $derived(Math.round(wallUi.cam.zoom * 100));
  /** What the thread tool does now, said over the dock while it is in hand (or a thing is picked). */
  let threadTip = $derived(wallUi.threadPicked ? t("Now click the thing it goes to") : wallUi.tool === "thread" ? t("Click two things to join them") : null);
  /** The pencil or its eraser in hand: its tray shows. */
  let inked = $derived(penciling(wallUi.tool));
  /** A press of the pencil off any picture: the tray says where it draws, a moment. */
  let missed = $state(false);
  /** The press off any picture already known as it mounted: never said again (a dock made anew,
   * docked or floating, says nothing at mount; W9 fix round, audit L8). */
  const seenMiss = untrack(() => wallUi.pencilMiss);
  $effect(() => {
    const at = wallUi.pencilMiss;
    if (!missToSay(at, seenMiss)) return;
    missed = true;
    const off = setTimeout(() => (missed = false), 2400);
    return () => clearTimeout(off);
  });
  $effect(() => {
    if (!inked) missed = false;
  });
  /** A colour picked: the pencil, in that colour (from the eraser too). */
  function pickColour(c: PencilColour) {
    wallUi.pencil = c;
    wallUi.tool = "pencil";
  }
  /** The colours' arrows, as a radio group's: ← → (and ↑ ↓) to the next, Home and End. */
  function colourKeys(e: KeyboardEvent) {
    const i = PENCIL_COLOURS.indexOf(wallUi.pencil);
    const n = PENCIL_COLOURS.length;
    const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % n : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    e.stopPropagation();
    pickColour(PENCIL_COLOURS[to]);
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[role=radio]")[to]?.focus();
  }
  const colourName = (c: PencilColour): Key => (c === "ink" ? "Ink" : c);

  // The short dock's %: a small menu above it, Back to 100 % and Fit (the arrows go between them;
  // Esc, a click away or a pick closes it, the keyboard back on the %; Tab away closes it too).
  let zoomOpen = $state(false);
  let pcEl = $state<HTMLButtonElement>();
  let zoomEl = $state<HTMLElement>();
  function shut(back = true) {
    zoomOpen = false;
    if (back) pcEl?.focus({ preventScroll: true });
  }
  $effect(() => {
    if (!zoomOpen) return;
    const away = (e: PointerEvent) => {
      if (!zoomEl?.contains(e.target as Node) && !pcEl?.contains(e.target as Node)) shut(false);
    };
    const popLayer = pushLayer(() => shut());
    window.addEventListener("pointerdown", away, true);
    queueMicrotask(() => zoomEl?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }));
    return () => {
      popLayer();
      window.removeEventListener("pointerdown", away, true);
    };
  });
  // (Wide again, or leaving: it goes.)
  $effect(() => {
    if ((!narrow || going) && zoomOpen) zoomOpen = false;
  });
  function zoomKeys(e: KeyboardEvent) {
    // (Tab or Shift+Tab leave it: it closes, and the keyboard goes on its way. Audit L5.)
    if (e.key === "Tab") return shut(false);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const list = [...(zoomEl?.querySelectorAll<HTMLElement>("button") ?? [])];
    const i = list.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
    e.preventDefault();
    e.stopPropagation();
    list[to]?.focus();
  }
  const pick = (f: () => void) => () => {
    shut();
    f();
  };

  // (Clear of the corner's controls: moved left as much as it needs, never past the left edge.)
  let dock = $state<HTMLElement>();
  let shift = $state(0);
  $effect(() => {
    const d = dock;
    const stage = d?.parentElement;
    const corner = d?.closest(".shell")?.querySelector<HTMLElement>(".corner");
    if (!d || !stage || !corner) return;
    const look = () => {
      const s = stage.getBoundingClientRect();
      const c = corner.getBoundingClientRect();
      const w = d.offsetWidth;
      const centred = s.left + s.width / 2 - w / 2;
      const room = c.width ? c.left - 16 - w : Infinity;
      shift = Math.max(Math.min(0, room - centred), s.left + 16 - centred);
    };
    // (Looked at as the sizes come, after the layout: never a layout of its own.)
    const ro = new ResizeObserver(look);
    ro.observe(stage);
    ro.observe(corner);
    ro.observe(d);
    return () => ro.disconnect();
  });
</script>

<!-- (The toast rises above it while its Wall is the one showing: never over its tools. W1c fix
     round, audit M5.) -->
<div class="wall-dock" class:narrow class:going role="toolbar" aria-label={t("Wall tools")} bind:this={dock} style:translate="{shift}px 0" use:toastAbove={!going && wallUi.shows}>
  {#if threadTip && !going}
    {#key threadTip}<p class="hint" role="status" transition:fadeQuick>{threadTip}</p>{/key}
  {/if}
  {#each tools as x (x.icon)}
    {#if x.sep}<span class="sep" aria-hidden="true"></span>{/if}
    {#if x.tool}
      {@const tool = x.tool}
      <!-- (The pencil is "on" with its eraser in hand too: the eraser is its own. Pressed, it does
           what D does: with the eraser in hand, the pencil back; with the pencil, Select.) -->
      {@const on = wallUi.tool === tool || (tool === "pencil" && inked)}
      <button class="tool" class:on aria-label={t(x.label)} aria-pressed={on} data-tip={t(x.label)} data-tip-keys={x.keys ?? null} onclick={() => (wallUi.tool = tool === "pencil" ? pickTool(wallUi.tool, tool) : tool)}><Icon name={x.icon} size={narrow ? 17 : 18} /></button>
    {:else if x.act}
      <button class="tool" aria-label={t(x.label)} data-tip={t(x.label)} data-tip-keys={x.keys ?? null} onclick={x.act}><Icon name={x.icon} size={narrow ? 17 : 18} /></button>
    {:else}
      <button class="tool" aria-label={t(x.label)} disabled><Icon name={x.icon} size={narrow ? 17 : 18} /></button>
    {/if}
  {/each}
  <span class="sep" aria-hidden="true"></span>
  {#if narrow}
    <button class="pc" bind:this={pcEl} aria-label={t("Zoom: {n}%", { n: pc })} aria-haspopup="menu" aria-expanded={zoomOpen} data-tip={zoomOpen ? null : t("Zoom")} data-tip-keys={zoomOpen ? null : "Ctrl+−|Ctrl++|Ctrl+Wheel"} onclick={() => (zoomOpen ? shut() : (zoomOpen = true))}>{t("{n}%", { n: pc })}</button>
    {#if zoomOpen}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions (its arrows) -->
      <div class="zoom-menu" role="menu" aria-label={t("Zoom")} tabindex="-1" bind:this={zoomEl} onkeydown={zoomKeys} transition:pop={{ y: 4 }}>
        <button class="item" role="menuitem" onclick={pick(() => wallUi.hands?.actual())}><span>{t("Back to 100%")}</span><span class="keys">{keysText("Ctrl+0")}</span></button>
        <button class="item" role="menuitem" onclick={pick(() => wallUi.hands?.fit())}><span>{t("Fit everything in view")}</span><span class="keys">{keysText("Shift+1")}</span></button>
      </div>
    {/if}
  {:else}
    <button class="tool" aria-label={t("Undo")} data-tip={t("Undo")} data-tip-keys="Ctrl+Z" onclick={() => void store.undo()}><Icon name="undo" size={18} /></button>
  {/if}
  {#if inked && !going}
    <!-- The pencil's tray: its colours and its eraser, over the dock (W9). Last in the dock's
         order, so Tab comes to the tools first, as without it. -->
    <!-- (The toast rises above it too: never over its colours.) -->
    <div class="tray" role="group" aria-label={t("Draw on a picture")} transition:pop={{ y: 4 }} use:toastAbove={wallUi.shows}>
      {#if missed}
        <p class="hint tray-hint" role="status" transition:fadeQuick>{t("The pencil draws on pictures")}</p>
      {/if}
      <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the keyboard) -->
      <div class="inks" role="radiogroup" aria-label={t("Pencil colour")} tabindex="-1" onkeydown={colourKeys}>
        {#each PENCIL_COLOURS as c (c)}
          {@const on = wallUi.tool === "pencil" && wallUi.pencil === c}
          <!-- (The eraser in hand: the colour kept, ringed quietly, is what the pencil comes back
               in; it stays the checked one. W9 fix round, audit L5.) -->
          <button role="radio" class="ink-dot" class:on class:kept={!on && wallUi.pencil === c} aria-checked={wallUi.pencil === c} tabindex={wallUi.pencil === c ? 0 : -1} aria-label={t(colourName(c))} data-tip={t(colourName(c))} onclick={() => pickColour(c)}>
            <span style:background={inkColour(c)}></span>
          </button>
        {/each}
      </div>
      <span class="sep" aria-hidden="true"></span>
      <button class="tool eraser" class:on={wallUi.tool === "eraser"} aria-label={t("Eraser")} aria-pressed={wallUi.tool === "eraser"} data-tip={t("Click or drag over a stroke to erase it")} data-tip-keys="E" onclick={() => (wallUi.tool = wallUi.tool === "eraser" ? "pencil" : "eraser")}><Icon name="eraser" size={narrow ? 17 : 18} /></button>
    </div>
  {/if}
</div>

<style>
  /* (Its middle at the corner's: 16 px up, 36 px tall there; 44 px tall here.) */
  .wall-dock {
    position: absolute;
    left: 50%;
    bottom: 12px;
    z-index: 14;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 5px;
    border-radius: 13px;
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transition: opacity 0.16s var(--ease-out);
  }
  /* What the thread tool does now: a quiet line over the dock, on its middle. */
  .hint {
    position: absolute;
    left: 50%;
    bottom: calc(100% + 8px);
    translate: -50% 0;
    margin: 0;
    padding: 5px 10px;
    border-radius: 8px;
    background: var(--card);
    box-shadow: var(--card-shadow);
    font-size: var(--t-sm);
    color: var(--soft);
    white-space: nowrap;
    pointer-events: none;
  }
  /* The pencil's tray: a small card over the dock, on its middle (its hint over it). */
  .tray {
    position: absolute;
    left: 50%;
    bottom: calc(100% + 8px);
    translate: -50% 0;
    display: flex;
    align-items: center;
    gap: 2px;
    /* (The ringed colour as far from the left edge as from the top and the bottom, 9.5 px; the
       eraser, pressed, as far from the right as from the top, 4 px. W9 fix round, audit L6.) */
    padding: 4px 4px 4px 8px;
    border-radius: 12px;
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transform-origin: 50% 100%;
  }
  .tray-hint {
    bottom: calc(100% + 6px);
  }
  .inks {
    display: flex;
    align-items: center;
    gap: 0;
    outline: none;
  }
  .ink-dot {
    width: 26px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  /* (Each dot's own faint edge, so ink reads on a dark card too.) */
  .ink-dot span {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--ink) 22%, transparent),
      0 0 0 2px var(--card),
      0 0 0 2px transparent;
    transition:
      box-shadow 0.16s var(--ease-out),
      transform 0.16s var(--ease-out);
  }
  .ink-dot:hover span {
    transform: scale(1.12);
  }
  /* (The colour in hand: ringed, the paper's own gap between.) */
  .ink-dot.on span {
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--ink) 22%, transparent),
      0 0 0 2px var(--card),
      0 0 0 3.5px var(--ink);
  }
  .ink-dot.kept span {
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--ink) 22%, transparent),
      0 0 0 2px var(--card),
      0 0 0 3.5px color-mix(in srgb, var(--ink) 30%, transparent);
  }
  .ink-dot:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }
  .narrow .ink-dot {
    width: 24px;
  }
  .narrow .ink-dot span {
    width: 14px;
    height: 14px;
  }
  .tray .sep {
    margin: 0 3px;
  }
  .wall-dock.going {
    opacity: 0;
    pointer-events: none;
  }
  .tool {
    width: 38px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition:
      background-color 0.18s var(--ease-out),
      color 0.18s var(--ease-out);
  }
  .tool:hover:not(:disabled):not(.on) {
    color: var(--ink);
    background: var(--hover);
  }
  .tool.on {
    background: var(--ink);
    color: var(--ground);
  }
  .tool:disabled {
    cursor: default;
    opacity: 0.38;
  }
  .narrow .tool {
    width: 36px;
    height: 32px;
  }
  .sep {
    width: 1px;
    height: 20px;
    margin: 0 4px;
    background: var(--line);
  }
  .pc {
    height: 32px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: 12.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: pointer;
  }
  .pc:hover {
    color: var(--ink);
    background: var(--hover);
  }
  .pc[aria-expanded="true"] {
    color: var(--ink);
    background: var(--hover);
  }
  /* The %'s menu: above the dock, its right edge on the dock's. */
  .zoom-menu {
    position: absolute;
    right: 0;
    bottom: calc(100% + 8px);
    min-width: 236px;
    padding: var(--s2);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 100% 100%;
    outline: none;
  }
  .item {
    width: 100%;
    height: 36px;
    padding: 0 var(--s2);
    border: 0;
    border-radius: 7px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s4);
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
    white-space: nowrap;
    cursor: pointer;
  }
  .item:hover,
  .item:focus-visible {
    background: var(--hover);
  }
  .item:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }
  .keys {
    font-size: var(--t-sm);
    color: var(--muted);
  }
</style>
