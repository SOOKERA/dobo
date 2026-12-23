<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Inbox: a strip across the top of the board, not a note. Folded, it says how many lines
  // wait ("Inbox · 3 waiting"), with Tidy, its pin and its chevron; a click (or Enter) unfolds it
  // downwards and the notes glide down to make room. Its lines show in two columns when there is
  // room. They are dragged out onto the note they belong to (or the hours, or a task); lines can
  // be dropped into it too. After them, the notes waiting there, one row each, counted as one each
  // (WaitingRow): opened, or dragged to a board. The pin keeps it open (remembered); unpinned, it folds only when
  // asked (a click, Esc). It can't be moved, archived, deleted or renamed, and has no colour or
  // paper of its own. Each space has its own Inbox: with All, both show, Work first.
  // Its head starts with the Boards chip, behind a thin divider: it opens and closes the tree of
  // boards and folders, as the header's Boards button does ("Boards | Inbox": one strip; the
  // open lines take the full width under both). With All, the one strip holds both Inboxes, so
  // the chip shows once.
  // The main board's switch, "Columns · Wall", sits at the right of its head, before Tidy, while
  // the main board shows its columns (the way to its Wall). On a Wall, folded, the strip is two
  // chips at the right of the bar, Boards and Inbox (none under 760 px: the header's Inbox
  // stays); opened there, it is the strip again, under the bar, taking no more than its share.
  // Open in the columns (or pinned), it is still folded as the board turns to its Wall, where it
  // would hide what is on it, and open again back in the columns (`store.inboxWall`); so no pin
  // there.
  import Icon from "./Icon.svelte";
  import WallSwitch from "./wall/WallSwitch.svelte";
  import { mainKey } from "../lib/placeNav";
  import { wallUi } from "../lib/wallUi.svelte";
  import { stripSwitch } from "../lib/wallView";
  import ItemRow from "./ItemRow.svelte";
  import IdeaRow from "./IdeaRow.svelte";
  import NotePictures from "./NotePictures.svelte";
  import WaitingRow from "./WaitingRow.svelte";
  import { waitCarry } from "../lib/waiting.svelte";
  import { store } from "../lib/store.svelte";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import { inboxGroups, inboxLines, keysBack } from "../lib/inbox";
  import { STRIP, isStrip, isWaiting } from "../lib/keys";
  import { tick, untrack } from "svelte";
  import { pushLayer } from "../lib/layers";
  import { swatchOf } from "../lib/palette";
  import { look } from "../lib/look.svelte";
  import { crumbIn, crumbOut, easeShare, fadeQuick, fold, gridGlide, reduced, widen } from "../lib/motion";
  import { i18n, keysText, t } from "../lib/i18n.svelte";
  import { tree } from "../lib/tree.svelte";

  let shown = $derived(store.inboxShown);
  let ids = $derived(new Set(store.stripNotes.map((n) => n.id)));
  let groups = $derived(inboxGroups());
  // With All, each space's lines go under its name: both, or the one there is when it isn't the
  // space new lines go to (Personal's lines alone, while new lines go to Work).
  let labelled = $derived(store.view === "all" && (groups.length > 1 || (groups.length === 1 && groups[0].space !== store.space)));
  // (As the header's badge: the tour's sample counts, as if just dumped.)
  let waiting = $derived(store.inboxCount);
  let focused = $derived(!!store.focus && store.focus.item == null && isStrip(store.focus.note));
  let dropHere = $derived(itemDrag.target?.kind === "inbox");
  // Ideas sit on a slip of butter paper, as they would in a note.
  let tone = $derived(swatchOf({ palette: "soft", color: "Butter" }, store.custom)[look.dark ? "dark" : "light"]);
  let pinned = $derived(store.inboxPinned);
  let onWall = $derived(wallUi.shows);
  /** The board is on its Wall side, the Calendar over it or not: the Inbox is the Wall's own. */
  let wallSide = $derived(!!wallUi.on);
  /** On a Wall, folded: the Boards and Inbox chips. */
  let chips = $derived(onWall && !shown);
  /** The main board's way to its Wall, on its columns only (lib/wallView `stripSwitch`). */
  let mainSwitch = $derived(stripSwitch({ view: store.view, open: !!store.openPlace, wall: onWall, calendar: store.calendar.open }));

  // Opened by hand (not pinned): Esc folds it, as it closes anything open beside the board.
  $effect(() => {
    if (store.inboxTour) return;
    if (wallSide) {
      if (store.inboxWall) return pushLayer(() => (store.inboxWall = false), undefined, { beside: true });
    } else if (store.inboxOpen && !store.inboxPinned) return pushLayer(() => (store.inboxOpen = false), undefined, { beside: true });
  });

  // Folded while the keyboard was on one of its lines: the keyboard stays on the strip's head
  // (not on a line no longer shown). On a Wall, whose keys know nothing of the strip (docked, it
  // isn't even shown), it lets go instead (1.5.3 audit B-L2); let go by the board turning to it,
  // it is back where it was once the columns show again (`keysBack`), unless it went elsewhere
  // meanwhile (a press, a thing on the Wall, a button, another space's Inbox).
  let keysKept: { note: number; item: number | null } | null = null;
  let sideWas: boolean | null = null;
  $effect(() => {
    const f = store.focus;
    const open = shown;
    const onSide = wallSide;
    untrack(() => {
      const turned = sideWas !== null && sideWas !== onSide;
      sideWas = onSide;
      if (onSide) {
        if (f && (isStrip(f.note) || isWaiting(f.note)) && (!open || f.item == null)) {
          if (turned) keysKept = f;
          store.focus = null;
        } else if (f) keysKept = null;
        return;
      }
      const k = keysKept;
      keysKept = null;
      if (k && !f && stripNow(k.note)) store.focus = keysBack(k, inboxLines());
      else if (!open && f && f.item != null && isStrip(f.note)) store.focus = { note: f.note, item: null };
      else if (!open && f && f.item == null && isWaiting(f.note)) store.focus = { note: store.stripNotes[0]?.id ?? STRIP, item: null };
    });
  });
  /** The strip shows this note's lines (an empty one, its space without an Inbox yet: any). */
  const stripNow = (note: number) => (ids.size ? ids.has(note) : isStrip(note));

  // The keyboard on Tidy, the pin or the chevron as the board turns to its Wall, where they go
  // (docked, the Inbox and Boards chips too: 1.5.3 audit G-L4): on the Inbox chip there, and back on them in the columns if it is still there (docked, with no
  // chip, on nothing). It fell on the page, and stayed there (1.5.3 audit B-L3). (As the main
  // board's switch, App.svelte `switchFollows`.)
  let endKept: string | null = null;
  let endSide: boolean | null = null;
  $effect.pre(() => {
    const onSide = wallSide;
    untrack(() => {
      const turned = endSide !== null && endSide !== onSide;
      endSide = onSide;
      if (!turned) return;
      // (Read before the page changes: what goes lets go of the keyboard.)
      const had = document.activeElement;
      const strip = el;
      const back = endKept;
      endKept = onSide && had && strip?.contains(had) ? ([".tidy", ".pin", ".chev", ".opener", ".boards"].find((c) => had.matches(c)) ?? null) : null;
      const to = onSide ? endKept && ".opener" : back && (!had || had === document.body || had === strip?.querySelector(".opener")) ? back : null;
      if (!to || !strip) return;
      void tick().then(() => {
        const now = document.activeElement;
        // (Still there, the Inbox open over the Wall; or taken by something else.)
        if (now && now !== document.body && (now !== had || (onSide && now.getClientRects().length))) return;
        strip.querySelector<HTMLElement>(to)?.focus({ preventScroll: true });
      });
    });
  });
  // (A press anywhere while the Wall shows: neither goes back; nor the first, once anything there
  // has taken the keyboard.)
  $effect(() => {
    if (!wallSide) return;
    const pressed = () => void (keysKept = endKept = null);
    const taken = () => void (keysKept = null);
    window.addEventListener("pointerdown", pressed, true);
    window.addEventListener("focusin", taken, true);
    return () => {
      window.removeEventListener("pointerdown", pressed, true);
      window.removeEventListener("focusin", taken, true);
    };
  });

  function toggle() {
    store.toggleInbox();
  }
  /** A click on the strip's head, outside its buttons, opens or folds it too. */
  function headClick(e: MouseEvent) {
    if (!(e.target as HTMLElement).closest("button")) toggle();
  }

  // Jumped to (search, a notification): it shows, and glows a moment.
  let el: HTMLElement;
  $effect(() => {
    const g = store.glow;
    if (!g || !ids.has(g.id) || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
    el.animate(
      [
        { boxShadow: "0 0 0 0 rgba(233,196,106,0)" },
        { boxShadow: "0 0 0 4px rgba(233,196,106,0.75)", offset: 0.25 },
        { boxShadow: "0 0 0 4px rgba(233,196,106,0.6)", offset: 0.7 },
        { boxShadow: "0 0 0 0 rgba(233,196,106,0)" },
      ],
      { duration: 1600, easing: "ease-out" },
    );
  });

  // Open over the Calendar, its lines take no more than their share of the board (and scroll);
  // the share eases in and out with the swap, never cut or given back in one frame. (Back, it is
  // let go within the Calendar's own slide away, so the board comes back to an Inbox at rest:
  // App.svelte `settleTop`.)
  let body = $state<HTMLElement>();
  let capped = $derived(store.calendar.open || onWall);
  let shareFrom: number | null = null;
  $effect.pre(() => {
    void capped;
    untrack(() => (shareFrom = body?.isConnected && !reduced() ? body.getBoundingClientRect().height : null));
  });
  $effect(() => {
    void capped;
    const el = body;
    const from = shareFrom;
    shareFrom = null;
    // (Not as the board turns: the notes go to where they are once it has its whole height.)
    if (el && from != null && !turning()) untrack(() => easeShare(el, from, capped ? 240 : 150));
  });

  // (Between the bar's chips and the strip, the Wall turning back to the columns or over: it
  // settles into its new shape, never snaps.)
  let chipsWas: boolean | null = null;
  $effect(() => {
    const now = chips;
    const was = chipsWas;
    chipsWas = now;
    if (was === null || was === now || !el || reduced()) return;
    el.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.3, 0.8, 0.25, 1)" });
  });

  /** The board turns to its Wall or back, or another place comes showing its other side. */
  const turning = () => untrack(() => wallUi.gliding) || wallUi.swaps;
  /** Its lines then: their room comes and goes at once (as the Wall's bar does), so the notes glide
   * to where they really go, and places slide past each other level, never on a board still moving. */
  const linesIn = (node: Element, _: unknown, o?: Way) => atOnce(node, () => fold(node, { y: -6, duration: 340, room: 1, show: 0.15 }, o));
  /** A space's lines, another space's coming in their place: the same. */
  const spaceIn = (node: Element, _: unknown, o?: Way) => atOnce(node, () => fold(node, {}, o));
  type Way = { direction?: "in" | "out" | "both" };
  /** (Asked again each time they come or go, never once for both: the board turned while they were
   * still opening, they would fold over what was left of that.) */
  function atOnce(node: Element, eased: () => ReturnType<typeof fold>) {
    let own: ReturnType<typeof fold> | null = null;
    return () => {
      if (!turning()) {
        own ??= eased();
        return typeof own === "function" ? own() : own;
      }
      for (const a of node.getAnimations()) a.cancel();
      return { duration: 0 };
    };
  }

  /** Over the board's room, whatever it is in: in the window's own layer, out of the notes' size and
   * of what the strip cuts. */
  function overBoard(node: HTMLElement) {
    const r = document.querySelector("[data-board-col] .board-box")?.getBoundingClientRect();
    (document.querySelector(".shell") ?? document.body).append(node);
    if (r) Object.assign(node.style, { left: `${r.left + 8}px`, top: `${r.top + 4}px`, width: `${r.width - 16}px`, height: `${r.height - 12}px` });
    // (A shell that is moved or clipped would be what "fixed" is fixed to: put right by what shows.)
    const is = node.getBoundingClientRect();
    if (r) Object.assign(node.style, { left: `${2 * (r.left + 8) - is.left}px`, top: `${2 * (r.top + 4) - is.top}px` });
    return { destroy: () => node.remove() };
  }

  let count = $derived(waiting ? t("{n} waiting", { n: waiting }) : t("empty"));
  // (A narrow strip says only the number: "Inbox · 4".)
  let short = $derived(waiting ? String(waiting) : count);
  let treeTip = $derived(tree.open ? t("Hide the boards") : t("Show the boards"));
  let tip = $derived(shown ? t("Fold the Inbox") : t("Open the Inbox"));
</script>

<section
  class="inbox"
  class:fr={i18n.lang === "fr"}
  class:open={shown}
  class:chips
  class:with-wall={mainSwitch}
  class:focused
  class:drop={dropHere}
  bind:this={el}
  aria-label={t("Inbox")}
  data-inbox-strip
  data-drop-inbox={store.space}
  style:--tint={tone.bg}
  style:--idea-ink={tone.ink}
  style:--corner={tone.corner}
>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the strip's button below takes the keys) -->
  <div class="head" onclick={headClick}>
    <!-- (A click is the mouse's: the keyboard goes into the tree only when it's over the board, a
         drawer, or when the chip was pressed with the keys; closing it with the keys brings the
         keyboard back here: lib/tree.) -->
    <button
      class="boards"
      class:on={tree.open}
      data-boards-chip
      aria-expanded={tree.open}
      aria-controls={tree.open ? "boards-tree" : undefined}
      data-tip={treeTip}
      data-tip-keys="Ctrl+Shift+B"
      data-spring={tree.open || !store.hasBoards ? undefined : "tree"}
      onclick={(e) => tree.toggle(e.detail === 0 || tree.over, e.detail === 0, "strip")}
      ><Icon name="boards" size={16} /><span class="boards-word">{t("Boards")}</span><span class="arrow"><Icon name="chev-right" size={12} stroke={2.2} /></span></button
    >
    <span class="split" aria-hidden="true"></span>
    <button class="opener" aria-expanded={shown} aria-controls="inbox-lines" data-tip={tip} onclick={toggle}>
      <span class="tray"><Icon name="inbox" size={17} /></span>
      <span class="words">
        <span class="name">{t("Inbox")}</span>
        <span class="count" aria-live="polite">
          {#key count}<span in:crumbIn out:crumbOut
              ><span class="long">· {count}</span><span class="short" aria-hidden="true">· {short}</span></span
            >{/key}
        </span>
      </span>
    </button>
    {#if !waiting && !shown}
      <span class="hint" transition:widen={{ gap: 0 }}>{t("Type above, or {keys} from anywhere", { keys: keysText(store.shortcuts.dump) })}</span>
    {/if}
    <span class="end">
      {#if mainSwitch}
        <span class="to-wall" data-tour="wall" transition:widen={{ gap: 8 }}><WallSwitch on={false} level={1} small board={store.view === "all" ? null : mainKey(store.view)} /></span>
      {/if}
      {#if waiting}
        <button class="tidy" data-tour="tidy" transition:widen={{ gap: 8 }} data-tip={t("Tidy the Inbox, one card at a time")} onclick={() => window.dispatchEvent(new CustomEvent("dobo-tidy"))}>{t("Tidy")}</button>
      {/if}
      {#if !wallSide}
        <button
          class="small pin"
          class:on={pinned}
          aria-label={t("Keep the Inbox open")}
          aria-pressed={pinned}
          data-tip={pinned ? t("Keep the Inbox open · on") : t("Keep the Inbox open · off")}
          onclick={() => store.setInboxPinned(!pinned)}><Icon name="pin" size={15} /></button
        >
      {/if}
      <button class="small chev" class:up={shown} aria-label={tip} aria-expanded={shown} aria-controls="inbox-lines" data-tip={tip} data-tip-keys={shown && (wallSide || !pinned) ? "Esc" : null} onclick={toggle}
        ><Icon name="chev-down" size={15} stroke={2.2} /></button
      >
    </span>
  </div>

  {#if shown}
    <!-- (Open over the Calendar, it takes no more than its share of the board, and scrolls.) -->
    <div class="body" bind:this={body} class:capped data-capped={capped || undefined} id="inbox-lines" transition:linesIn>
      {#each groups as g (g.space)}
        <!-- (A line dropped over a space's lines goes to that space's Inbox.) -->
        <div class="group" transition:spaceIn data-drop-inbox={g.space}>
          {#if labelled}<span class="space" transition:fold>{g.space === "work" ? t("Work") : t("Personal")}</span>{/if}
          <ul class="lines" use:gridGlide>
            {#each g.tasks as it (it.id)}
              <ItemRow item={it} />
            {/each}
            {#each g.ideas as it (it.id)}
              <IdeaRow item={it} as="li" gap={0} />
            {/each}
            {#each g.waits as n (n.id)}
              <WaitingRow note={n} />
            {/each}
          </ul>
          {#if g.pictures.length}<div class="pics"><NotePictures pictures={g.pictures} /></div>{/if}
        </div>
      {:else}
        <p class="empty" transition:fold>{t("Nothing waiting. Lines typed without a #note land here, and so do quick dumps ({keys}).", { keys: keysText(store.shortcuts.dump) })}</p>
      {/each}
    </div>
  {/if}
</section>

{#if waitCarry.over != null}
  <!-- (A waiting note carried over the board shown: it says it takes it, and which it is.) -->
  <div class="takes" use:overBoard transition:fadeQuick={{ duration: 150 }} aria-hidden="true"><span>{t("Put it on {board}", { board: waitCarry.over })}</span></div>
{/if}

<style>
  .inbox {
    position: relative;
    z-index: 3;
    margin-bottom: 18px;
    container: inbox / inline-size;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--card-shadow);
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }
  /* A line's menu opens over the notes under the strip. */
  .inbox:has(:global(.menu-open)) {
    z-index: 30;
  }
  .inbox.drop {
    border-color: var(--ink);
    box-shadow: var(--card-shadow), 0 0 0 1px var(--ink);
  }
  .inbox.focused {
    box-shadow: var(--card-shadow), 0 0 0 3px var(--ground), 0 0 0 5px var(--focus-ring);
  }

  /* ---- The head: the Boards chip | tray, name, count; then Tidy, the pin and the chevron ---- */
  /* (Its spacing, trimmed step by step in a narrow strip: the end of this style.) */
  .head {
    --gap: 7px;
    --pad: 0 8px 0 7px;
    --chip-pad: 0 7px 0 8px;
    --chip-gap: 5px;
    --chip-icon: block;
    --chip-arrow: grid;
    --split: 0 2px 0 3px;
    --opener-at: -4px;
    --opener-pad: 0 6px 0 4px;
    --tray: 24px;
    --tray-shown: grid;
    --words-gap: var(--s2);
    --count-shown: grid;
    --end-gap: 2px;
    --tidy-pad: 0 10px;
    --tidy-at: 6px;
    --small: 28px;
    display: flex;
    align-items: center;
    gap: var(--gap);
    min-height: 46px;
    padding: var(--pad);
    cursor: pointer;
    user-select: none;
  }
  /* The Boards chip: a soft grey chip with a thin edge (a button at a glance, still calm), its
     edge full on hover; filled with the ink while the tree is open (dark in the light look, light
     in the dark one), whichever Boards button opened it. Its arrow
     says it opens something at the left (›), and closes it again (‹). */
  .boards {
    flex: none;
    height: 34px;
    padding: var(--chip-pad);
    border: 0;
    border-radius: 9px;
    background: var(--chip);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--box) 70%, transparent);
    color: var(--ink);
    display: flex;
    align-items: center;
    gap: var(--chip-gap);
    font-size: 13.5px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.22s var(--ease-out),
      color 0.22s var(--ease-out),
      box-shadow 0.22s var(--ease-out);
  }
  .boards:hover {
    background: color-mix(in srgb, var(--ink) 6%, var(--chip));
    box-shadow: inset 0 0 0 1px var(--box);
  }
  .boards.on {
    background: var(--ink);
    box-shadow: inset 0 0 0 1px var(--ink);
    color: var(--ground);
  }
  .boards.on:hover {
    background: color-mix(in srgb, var(--ink) 86%, var(--ground));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 86%, var(--ground));
  }
  .boards > :global(svg) {
    flex: none;
    display: var(--chip-icon);
  }
  .boards.on > :global(svg) {
    animation: pin-press 0.32s var(--ease-out);
  }
  .arrow {
    display: var(--chip-arrow);
    margin-left: -1px;
    color: var(--muted);
    transition: color 0.22s var(--ease-out);
  }
  .boards.on .arrow {
    color: var(--ground);
  }
  .arrow > :global(svg) {
    transition: transform 0.34s var(--ease-glide);
  }
  .boards.on .arrow > :global(svg) {
    transform: rotate(180deg);
  }
  /* (Between the chip and the Inbox: a hairline, "Boards | Inbox".) */
  .split {
    flex: none;
    width: 1px;
    height: 24px;
    margin: var(--split);
    background: var(--line);
  }
  .opener {
    flex: 0 1 auto;
    min-width: 0;
    height: 34px;
    margin-left: var(--opener-at);
    padding: var(--opener-pad);
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    display: flex;
    align-items: center;
    gap: var(--words-gap);
    cursor: pointer;
    transition: background-color 0.15s;
  }
  .opener:hover {
    background: var(--hover);
  }
  .tray {
    flex-shrink: 0;
    width: var(--tray);
    display: var(--tray-shown);
    place-items: center;
    color: var(--icon);
  }
  /* The name and its count on one baseline. */
  .words {
    display: flex;
    align-items: baseline;
    gap: var(--words-gap);
    min-width: 0;
  }
  .name {
    flex-shrink: 0;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: -0.005em;
  }
  .count {
    display: var(--count-shown);
    min-width: 0;
    font-size: var(--t-sm);
    color: var(--muted);
    white-space: nowrap;
  }
  .count > span {
    grid-area: 1 / 1;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .short {
    display: none;
  }
  .hint {
    flex: 1 1 0;
    min-width: 0;
    font-size: var(--t-sm);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .end {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: var(--end-gap);
    flex-shrink: 0;
  }
  .tidy {
    flex-shrink: 0;
    height: 24px;
    margin-right: var(--tidy-at);
    padding: var(--tidy-pad);
    border: 0;
    border-radius: 7px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-sm);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: opacity 0.15s;
  }
  .tidy:hover {
    opacity: 0.88;
  }
  .small {
    flex-shrink: 0;
    width: var(--small);
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition:
      background-color 0.2s var(--ease-out),
      color 0.2s var(--ease-out);
  }
  .small:hover {
    background: var(--chip);
    color: var(--ink);
  }
  /* The pin, on: filled with the ink, as the header's switches. */
  .pin.on {
    background: var(--ink);
    color: var(--card);
  }
  .pin.on:hover {
    background: color-mix(in srgb, var(--ink) 86%, var(--ground));
    color: var(--card);
  }
  .pin.on > :global(svg) {
    animation: pin-press 0.32s var(--ease-out);
  }
  @keyframes pin-press {
    0% {
      transform: scale(0.82);
    }
    55% {
      transform: scale(1.06);
    }
    100% {
      transform: none;
    }
  }
  .chev > :global(svg) {
    transition: transform 0.34s var(--ease-glide);
  }
  .chev.up > :global(svg) {
    transform: rotate(180deg);
  }
  @media (prefers-reduced-motion: reduce) {
    .pin.on > :global(svg),
    .boards.on > :global(svg) {
      animation: none;
    }
    .chev > :global(svg),
    .arrow > :global(svg) {
      transition: none;
    }
  }
  /* A narrow strip keeps the name, the count and its buttons; the hint gives way. */
  @container inbox (max-width: 460px) {
    .hint {
      display: none;
    }
  }
  /* Narrower (the docked panel from 420 px, the floating window down to 380, a bigger note
     size), "Boards › | Inbox · 4 | Tidy" stays on one row, never wrapped. The Inbox gives way
     first, the chip last: its word and its arrow always stay (it must look like a button). Step by
     step: the count says only its number (its words stay for screen readers) and the Inbox's tray
     icon goes; the spacing tightens; the count's number goes (the header's Tidy still says it);
     at the very narrowest, the chip's own icon, the spacing at its tightest. French words are
     longer: each step comes sooner there. (Each step leaves room for a count of two digits.) */
  .long {
    white-space: nowrap;
  }
  @container inbox (max-width: 410px) {
    .inbox:not(.fr) .long {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .inbox:not(.fr) .short {
      display: inline;
    }
    .head {
      --tray-shown: none;
    }
  }
  @container inbox (max-width: 447px) {
    .fr .long {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .fr .short {
      display: inline;
    }
    .fr .head {
      --tray-shown: none;
    }
  }
  @container inbox (max-width: 333px) {
    .head {
      --gap: 5px;
      --pad: 0 6px;
      --chip-pad: 0 6px 0 7px;
      --chip-gap: 4px;
      --split: 0 1px;
      --opener-at: -2px;
      --opener-pad: 0 4px 0 3px;
      --words-gap: 5px;
      --end-gap: 0px;
      --tidy-pad: 0 8px;
      --tidy-at: 4px;
      --small: 26px;
    }
  }
  @container inbox (max-width: 354px) {
    .fr .head {
      --gap: 5px;
      --pad: 0 6px;
      --chip-pad: 0 6px 0 7px;
      --chip-gap: 4px;
      --split: 0 1px;
      --opener-at: -2px;
      --opener-pad: 0 4px 0 3px;
      --words-gap: 5px;
      --end-gap: 0px;
      --tidy-pad: 0 8px;
      --tidy-at: 4px;
      --small: 26px;
    }
  }
  @container inbox (max-width: 299px) {
    .head {
      --count-shown: none;
    }
  }
  @container inbox (max-width: 320px) {
    .fr .head {
      --count-shown: none;
    }
  }
  /* (The spacing at its tightest first; the chip's icon only once even that leaves no room for
     it, measured with Tidy showing: full audit F8, at Large notes a 380 px window kept it in
     English, a docked 420 one in French. Without it, the chip's word sits a little further in; it
     still stays highlighted while the tree is open, its arrow turned.) */
  @container inbox (max-width: 275px) {
    .head {
      --gap: 3px;
      --pad: 0 4px;
      --split: 0 1px;
      --opener-pad: 0 3px;
      --tidy-pad: 0 6px;
      --tidy-at: 3px;
      --small: 24px;
    }
  }
  @container inbox (max-width: 295px) {
    .fr .head {
      --gap: 3px;
      --pad: 0 4px;
      --split: 0 1px;
      --opener-pad: 0 3px;
      --tidy-pad: 0 6px;
      --tidy-at: 3px;
      --small: 24px;
    }
  }
  @container inbox (max-width: 249px) {
    .head {
      --chip-icon: none;
      --chip-pad: 0 5px 0 8px;
    }
  }
  @container inbox (max-width: 270px) {
    .fr .head {
      --chip-icon: none;
      --chip-pad: 0 5px 0 8px;
    }
  }

  /* ---- The main board's switch, at the right of its head ---- */
  /* (Narrower than 640 px, it is the Wall's icon alone, the way in (its name in its tip); every
     step of the ladder above then comes 38 px sooner, the switch's room: the same steps, measured
     at 380 and 420 px, English and French, the three note sizes.) */
  @container inbox (max-width: 448px) {
    .inbox.with-wall:not(.fr) .long {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .inbox.with-wall:not(.fr) .short {
      display: inline;
    }
    .with-wall .head {
      --tray-shown: none;
    }
  }
  @container inbox (max-width: 485px) {
    .with-wall.fr .long {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .with-wall.fr .short {
      display: inline;
    }
    .with-wall.fr .head {
      --tray-shown: none;
    }
  }
  @container inbox (max-width: 371px) {
    .with-wall .head {
      --gap: 5px;
      --pad: 0 6px;
      --chip-pad: 0 6px 0 7px;
      --chip-gap: 4px;
      --split: 0 1px;
      --opener-at: -2px;
      --opener-pad: 0 4px 0 3px;
      --words-gap: 5px;
      --end-gap: 0px;
      --tidy-pad: 0 8px;
      --tidy-at: 4px;
      --small: 26px;
    }
  }
  @container inbox (max-width: 392px) {
    .with-wall.fr .head {
      --gap: 5px;
      --pad: 0 6px;
      --chip-pad: 0 6px 0 7px;
      --chip-gap: 4px;
      --split: 0 1px;
      --opener-at: -2px;
      --opener-pad: 0 4px 0 3px;
      --words-gap: 5px;
      --end-gap: 0px;
      --tidy-pad: 0 8px;
      --tidy-at: 4px;
      --small: 26px;
    }
  }
  @container inbox (max-width: 337px) {
    .with-wall .head {
      --count-shown: none;
    }
  }
  @container inbox (max-width: 358px) {
    .with-wall.fr .head {
      --count-shown: none;
    }
  }
  @container inbox (max-width: 313px) {
    .with-wall .head {
      --gap: 3px;
      --pad: 0 4px;
      --split: 0 1px;
      --opener-pad: 0 3px;
      --tidy-pad: 0 6px;
      --tidy-at: 3px;
      --small: 24px;
    }
  }
  @container inbox (max-width: 333px) {
    .with-wall.fr .head {
      --gap: 3px;
      --pad: 0 4px;
      --split: 0 1px;
      --opener-pad: 0 3px;
      --tidy-pad: 0 6px;
      --tidy-at: 3px;
      --small: 24px;
    }
  }
  @container inbox (max-width: 287px) {
    .with-wall .head {
      --chip-icon: none;
      --chip-pad: 0 5px 0 8px;
    }
  }
  @container inbox (max-width: 308px) {
    .with-wall.fr .head {
      --chip-icon: none;
      --chip-pad: 0 5px 0 8px;
    }
  }

  .to-wall {
    flex: none;
    display: flex;
    margin-right: var(--tidy-at);
  }
  @container inbox (max-width: 640px) {
    .to-wall :global(button:first-child) {
      display: none;
    }
    /* (Its count too, W2b: the ladder above was measured with the icon alone; hovered, the
       count's card still says what is on the Wall.) */
    .to-wall :global(.count) {
      display: none;
    }
    .to-wall :global(button.bare.counted) {
      width: 26px;
      padding: 0;
    }
  }

  /* ---- On a Wall, folded: the Boards chip and the Inbox, two chips at the bar's right ---- */
  .inbox.chips {
    container-type: normal;
    margin-bottom: 0;
    background: none;
    border-color: transparent;
    box-shadow: none;
  }
  .chips .head {
    /* (At the bar's own size, as Back and Columns · Wall beside them, whatever the notes' size.) */
    zoom: calc(1 / var(--zoom, 1));
    min-height: 0;
    padding: 0;
    gap: 8px;
    cursor: default;
  }
  .chips .split,
  .chips .hint,
  .chips .end {
    display: none;
  }
  .chips .boards {
    height: 30px;
  }
  .chips .opener {
    height: 30px;
    margin-left: 0;
    padding: 0 12px 0 8px;
    border: 1px solid var(--line);
    background: var(--card);
    box-shadow: var(--card-shadow);
    transition: border-color 0.15s;
  }
  .chips .opener:hover {
    background: var(--card);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .chips .tray {
    width: 20px;
  }
  .chips .long {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .chips .short {
    display: inline;
  }
  .chips .name {
    font-family: inherit;
    font-size: 13.5px;
    font-weight: 500;
    line-height: 1;
  }

  /* ---- The board under it, taking a waiting note ---- */
  .takes {
    position: fixed;
    z-index: 190;
    border-radius: var(--r-lg);
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--ink) 55%, transparent);
    background: color-mix(in srgb, var(--ink) 4%, transparent);
    display: flex;
    justify-content: center;
    align-items: flex-end;
    pointer-events: none;
  }
  .takes span {
    max-width: calc(100% - 32px);
    /* (Clear of the board's corner, its note sizes and its Archive.) */
    margin-bottom: 64px;
    padding: 7px 14px;
    border-radius: var(--r-md);
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-md);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ---- Its lines: two columns when there is room ---- */
  .body {
    padding: 0 var(--s2) 10px;
  }
  /* (Its share: the top that stays takes 55 % of the board at most, its head included; the
     board's height and the notes' size come from App.svelte; `--held-by`: what the Now card's
     room still takes of it while the board is held under it, lib/roomHold.) */
  .body.capped {
    --cap-pad-bottom: 10px;
    max-height: max(120px, calc((var(--board-h, 600px) - var(--held-by, 0px)) * 0.55 / var(--zoom, 1) - 48px));
  }
  .group + .group {
    margin-top: var(--s2);
  }
  .space {
    display: block;
    padding: 4px var(--s2) 2px;
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--soft);
  }
  .lines {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 2px 0 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    column-gap: var(--s4);
    align-items: start;
  }
  @container inbox (min-width: 514px) {
    .lines {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  /* An idea: a slip of butter paper among the tasks. */
  .lines > :global(li.idea-wrap) {
    margin: 3px 0;
    padding: 6px 12px 7px;
    border-radius: var(--r-md);
    background: var(--tint);
  }
  .pics {
    max-width: 360px;
    padding: var(--s2) var(--s2) 0;
  }
  .empty {
    margin: 0;
    padding: 2px var(--s2) 6px 34px;
    font-size: var(--t-sm);
    color: var(--muted);
  }
</style>
