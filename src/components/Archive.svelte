<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Archive and the Trash, two tabs of one page ("Archive · 6", "Trash · 2", each count only
  // while it holds some). The Archive: notes put away with "Archive note". The Trash: deleted
  // notes, kept 30 days with their lines and pictures, their reminders quiet, then gone for good
  // (src-tauri/src/things.rs; counted on the Trash's own clock, so a wrong PC date never empties
  // it at once). Each note shows as a small card in its own look (colour dot, paper, its first
  // lines): in the Archive with when it went in, Restore (back on the board at its place: its
  // card settles in there once this page has gone) and Delete (into the Trash, no question: Undo
  // or Put back bring it back); in the Trash with how long it has left and Put back (where it
  // was: on its board at its place, its board gone, its space's main board; or the Archive, when
  // it was deleted from there). "Empty archive…" asks first and moves
  // them all into the Trash, never touching what is there already; "Empty the Trash…" asks first
  // and deletes them for good, one step Undo takes back whole until Dobo closes. Switching tabs
  // slides the page the way the tabs go (and back), the chosen tab's pill gliding under it.
  // Opened from the board's right-click menu, the "See archive" of an Archived toast, the "See the
  // Trash" of a deleted note's toast (on the Trash), or Settings › Archive (then Back goes to
  // Settings); on the Trash while only the Trash holds notes (store `openArchive`). From Search, on
  // a note put away that it found (`store.archiveSpot`): scrolled to, glowing once, the keyboard on
  // its button. A card whose note holds only writing shows its first words.
  // A board put away is one card, the notes that left with it inside (12-end; awayCards.svelte.ts):
  // Restore and Put back bring them back together, and 30 days in the Trash take them together.
  import { doneOrder } from "../lib/doneOrder";
  import Icon from "./Icon.svelte";
  import StepTrace from "./StepTrace.svelte";
  import ViewHeader from "./ViewHeader.svelte";
  import { store, type AwayBoard } from "../lib/store.svelte";
  import { awayCards, awayCount, awaySpot, boardAround, boardPath, insideWords, keptWords, trashAwayBoard, type AwayCard } from "../lib/awayCards.svelte";
  import { boardBack } from "../lib/things.svelte";
  import { notePath } from "../lib/links.svelte";
  import { lineWords } from "../lib/lineWords";
  import { thumbs } from "../lib/thumbs.svelte";
  import { NOT_OURS } from "../lib/ownFiles";
  import { groundLook, groundSwatch, swatchOf } from "../lib/palette";
  import { look } from "../lib/look.svelte";
  import { pushLayer } from "../lib/layers";
  import { modal, takeFocus } from "../lib/modal";
  import { isUnreachable, quietOut } from "../lib/shield";
  import { tick, untrack } from "svelte";
  import { noteTitle } from "../lib/names";
  import { APP_NAME } from "../lib/app";
  import { arrive, easeHeight, fadeQuick, fold, glide, glideTo, imgFade, leave, reduced, sheet } from "../lib/motion";
  import { dayMonth, dayMonthYear, i18n, t } from "../lib/i18n.svelte";
  import type { Item, Note } from "../lib/types";
  import PathText from "./places/PathText.svelte";

  // (`from`: where it was opened from; App.svelte's Back goes there.)
  let { onBack, onClose }: { from: "board" | "settings"; onBack: () => void; onClose: () => void } = $props();

  // Esc: straight to the board; Back (mouse back, Alt+Left, Backspace): where it was opened from.
  $effect(() => pushLayer(onClose, { back: () => onBack() }));

  type Tab = "archive" | "trash";
  const TABS: Tab[] = ["archive", "trash"];
  let tab = $derived<Tab>(store.archiveTab);
  let inTrash = $derived(tab === "trash");
  let cards = $derived(awayCards(tab));
  /** Boards can be put away (once a first page exists), and one is here now: the words say so. */
  let boards = $derived(store.begun || store.awayBoards.length > 0);
  let boardHere = $derived(cards.some((c) => c.board));
  let dark = $derived(look.dark);
  let confirmEmpty = $state(false);
  // (Nothing left to empty, or the other tab: the question goes.)
  $effect(() => {
    if (!cards.length) confirmEmpty = false;
  });
  // While it asks, Esc (or Back) answers "Keep them" first.
  $effect(() => {
    if (!confirmEmpty) return;
    return pushLayer(keepAll);
  });
  /** "Keep them" (or Esc): the keyboard goes back to "Empty archive…" / "Empty the Trash…". */
  let kept = $state(false);
  function keepAll() {
    kept = true;
    confirmEmpty = false;
  }

  // ---- The tabs ----
  /** Which way the page slides as the tab changes: toward the tab chosen (1: to the Trash, on the
   * right), and back the other way. */
  let way = $state(1);
  let tabEls = $state<Record<Tab, HTMLElement | undefined>>({ archive: undefined, trash: undefined });
  function choose(next: Tab, keys = false) {
    if (next !== tab) {
      const a = tabEls[tab];
      const b = tabEls[next];
      pill = a && b && !reduced() ? { x0: a.offsetLeft, w0: a.offsetWidth, x1: b.offsetLeft, w1: b.offsetWidth, y: b.offsetTop, h: b.offsetHeight } : null;
      way = next === "trash" ? 1 : -1;
      switched = true;
      confirmEmpty = false;
      kept = false;
      store.archiveTab = next;
      // (The new tab's page from its top: the old one's place means nothing there.)
      sheetEl?.scrollTo({ top: 0 });
    }
    if (keys) tabEls[next]?.focus();
  }
  // A tab asked for while the page is open ("See the Trash" in the toast of a note deleted here):
  // as a click on that tab, sliding there with its pill, its page from the top, the keyboard on
  // the tab (the toast's button it was on is gone). Audit U M1. (Only an ask made after the page
  // opened: nothing at its opening.)
  let asked = untrack(() => store.archiveAsk?.n ?? 0);
  $effect(() => {
    const ask = store.archiveAsk;
    if (!ask || ask.n === asked) return;
    asked = ask.n;
    untrack(() => choose(ask.tab, true));
  });
  /** Left / Right (Home / End) between the tabs, as tabs go. */
  function tabKeys(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const i = TABS.indexOf(tab);
    const to = e.key === "ArrowRight" ? TABS[Math.min(i + 1, 1)] : e.key === "ArrowLeft" ? TABS[Math.max(i - 1, 0)] : e.key === "Home" ? TABS[0] : e.key === "End" ? TABS[1] : null;
    if (!to) return;
    e.preventDefault();
    choose(to, true);
  }
  // The chosen tab sits on ink (CSS alone: nothing measured as the page opens). Choosing the other
  // one, a pill glides from the old one to it, under its words (measured then, from the two
  // buttons), and the new tab's own ink shows once it has arrived.
  let pill = $state<{ x0: number; w0: number; x1: number; w1: number; y: number; h: number } | null>(null);
  function pillGlide(node: HTMLElement, g: NonNullable<typeof pill>) {
    const a = node.animate(
      [
        { transform: `translateX(${g.x0}px)`, width: `${g.w0}px` },
        { transform: `translateX(${g.x1}px)`, width: `${g.w1}px` },
      ],
      { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
    );
    a.onfinish = () => (pill = null);
    return { destroy: () => a.cancel() };
  }
  /** A tab was chosen here (the page's own opening slides nothing: the sheet comes in whole). */
  let switched = false;
  /** The page sliding in and out as the tab changes (a fade alone with reduced motion). */
  function slide(_node: Element, { dir, out }: { dir: number; out: boolean }) {
    if (!switched) return { duration: 0 };
    if (reduced()) return { duration: out ? 90 : 140, css: (t: number) => `opacity:${t}` };
    const dx = (out ? -dir : dir) * 18;
    return out
      ? { duration: 150, easing: (x: number) => x, css: (t: number) => `opacity:${Math.pow(t, 1.5).toFixed(3)};transform:translateX(${((1 - t) * dx).toFixed(2)}px)` }
      : { delay: 70, duration: 280, easing: glide, css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateX(${(u * dx).toFixed(2)}px)` };
  }

  /** A tab's count coming or going ("· 2"): its width eases with its fade, so the tab beside it
   * glides rather than jumps (audit U L2). */
  function countWidth(node: HTMLElement) {
    if (reduced()) return { duration: 120, css: (t: number) => `opacity:${t}` };
    const w = node.offsetWidth;
    // (The gap before it too: the tab's own `gap` is 5px.)
    return {
      duration: 240,
      easing: glide,
      css: (t: number) => `opacity:${Math.pow(t, 2).toFixed(3)};max-width:${(t * w).toFixed(2)}px;margin-left:${((t - 1) * 5).toFixed(2)}px;clip-path:inset(0)`,
    };
  }

  /** The first lines, as the note shows them: its tasks (done ones last only when it puts them
   * there), then its ideas. */
  function preview(n: Note): { tasks: Item[]; ideas: Item[]; more: number } {
    const lines = store.itemsByNote.get(n.id) ?? [];
    const ideas = lines.filter((i) => i.kind === "idea");
    const tasks = doneOrder(lines.filter((i) => i.kind === "task"), n.done_last).slice(0, 3);
    const shownIdeas = ideas.slice(0, Math.max(0, 4 - tasks.length));
    return { tasks, ideas: shownIdeas, more: lines.length - tasks.length - shownIdeas.length };
  }

  function meta(n: Note): string {
    const lines = store.itemsByNote.get(n.id) ?? [];
    const tasks = lines.filter((i) => i.kind === "task");
    const ideas = lines.filter((i) => i.kind === "idea").length;
    const pics = store.picturesByNote.get(n.id)?.length ?? 0;
    const parts = [
      tasks.length ? t("{n} to do", { n: tasks.filter((i) => i.done_at == null).length }) : "",
      ideas ? t("{n} ideas", { n: ideas }) : "",
      pics ? t("{n} pictures", { n: pics }) : "",
    ].filter(Boolean);
    // (Only writing: its first words show under it, so it's never "Empty".)
    return parts.length ? parts.join(" · ") : store.written(n) ? "" : t("Empty");
  }

  /** "Archived today", "Archived 3 days ago", "Archived on 12 Oct" (with the year when it isn't
   * this one). Archived before the time was kept: "Archived a while ago" (they sort last). */
  function when(at: number | null | undefined, board = false): string {
    if (!at) return t("Archived a while ago");
    const d = new Date(at);
    const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((start(store.now) - start(d)) / 86_400_000);
    if (days >= 0 && days < 7) {
      // (Kept whole on a line: in a narrow card it wraps after "Archived", « Archivée ».)
      const rel = new Intl.RelativeTimeFormat(i18n.locale, { numeric: "auto" }).format(-days, "day").replace(/ /g, "\u00a0");
      return t(board ? "Archived {when} (board)" : "Archived {when}", { when: rel });
    }
    return t(board ? "Archived on {date} (board)" : "Archived on {date}", { date: d.getFullYear() === store.now.getFullYear() ? dayMonth(d) : dayMonthYear(d) });
  }

  const DAY = 86_400_000;
  /** "Gone in 12 days": its 30 days counted on the Trash's clock (things.rs), whole days left,
   * rounded up (put in just now: 30). Past them it goes when the day turns (or at the next start,
   * Dobo closed by then: things.rs `tick`): "Gone tonight". */
  function goneIn(since: number | undefined, board = false): string {
    const at = since ?? store.trashClock;
    const left = Math.ceil((at + 30 * DAY - store.trashClock) / DAY);
    const n = Math.min(left, 30);
    if (board) return left >= 1 ? t("Gone in {n} days (board)", { n }) : t("Gone tonight (board)");
    return left >= 1 ? t("Gone in {n} days", { n }) : t("Gone tonight");
  }

  // A card leaving: restored or put back, it rises a little toward the board; deleted, it sinks.
  // Out of the flow at once (Svelte holds it in place), so the others glide into its room.
  let leaving = new Map<string, "restore" | "delete">();
  function out(_node: Element, { id }: { id: string }) {
    const how = leaving.get(id) ?? "delete";
    leaving.delete(id);
    if (reduced()) return { duration: 120, css: (t: number) => `opacity:${t}` };
    const dy = how === "restore" ? -14 : 8;
    // (Under the cards gliding into its room, and mostly gone before they get there.)
    return {
      duration: 220,
      easing: (x: number) => x,
      css: (t: number, u: number) => {
        const e = glide(u);
        return `z-index:0;opacity:${Math.pow(t, 1.6).toFixed(3)};transform:translateY(${(e * dy).toFixed(2)}px) scale(${(1 - e * 0.05).toFixed(4)})`;
      },
    };
  }
  function cardIn(_node: Element, { i = 0 }: { i?: number } = {}) {
    if (reduced()) return { duration: 140, css: (t: number) => `opacity:${t}` };
    return {
      delay: 60 + Math.min(i, 8) * 40,
      duration: 320,
      easing: glide,
      css: (t: number, u: number) => `opacity:${t.toFixed(3)};transform:translateY(${(u * 10).toFixed(2)}px) scale(${(0.97 + 0.03 * t).toFixed(4)})`,
    };
  }

  const placeOf = (c: AwayCard) => cards.findIndex((x) => x.key === c.key);
  async function restore(c: AwayCard) {
    leaving.set(c.key, "restore");
    const i = placeOf(c);
    if (c.board) await boardBack(c.board.place);
    else if (c.note && inTrash) await store.putBackNote(c.note);
    else if (c.note) await store.unarchive(c.note);
    await nextCard(i);
  }
  async function remove(c: AwayCard) {
    leaving.set(c.key, "delete");
    const i = placeOf(c);
    if (c.board) await trashAwayBoard(c.board);
    else if (c.note) await store.deleteNote(c.note);
    await nextCard(i);
  }
  /** A card gone (restored, deleted) with the keyboard on it: the keyboard goes to the card now at
   * its place (its Restore or Put back), else the one before, else the page itself. */
  async function nextCard(i: number) {
    await tick();
    const a = document.activeElement;
    if (a && a !== document.body && !isUnreachable(a) && sheetEl?.contains(a) && a !== sheetEl) return;
    const cards = [...(sheetEl?.querySelectorAll<HTMLElement>(".panel:not(.leaving) .list > article") ?? [])].filter((c) => !c.inert);
    const to = cards[Math.min(i, cards.length - 1)]?.querySelector<HTMLElement>(".foot .strong");
    (to ?? sheetEl)?.focus({ preventScroll: true });
  }
  async function emptyAll() {
    confirmEmpty = false;
    for (const c of cards) leaving.set(c.key, "delete");
    if (inTrash) await store.emptyTrash();
    else await store.emptyArchive();
  }

  let sheetEl = $state<HTMLElement>();
  // Once a toast has shown here ("Restored · Undo"), the page keeps room under its last row, so
  // it can scroll clear of the toast (kept until the view closes: nothing jumps as it goes).
  let toastRoom = $state(false);
  $effect.pre(() => {
    if (store.toast) toastRoom = true;
  });

  // A note asked for (a Search result put away): once its tab and cards are in, scrolled to,
  // glowing once, the keyboard on its button. Taken once.
  let spot = $state<string | null>(null);
  $effect(() => {
    const ask = store.archiveSpot;
    if (!ask) return;
    untrack(() => {
      store.archiveSpot = null;
      // (One put away with its board: that board's card.)
      const around = boardAround(ask.id);
      void showSpot(around ? `b${around.place.id}` : `n${ask.id}`);
    });
  });
  $effect(() => {
    const board = awaySpot.board;
    if (board == null) return;
    untrack(() => {
      awaySpot.board = null;
      void showSpot(`b${board}`);
    });
  });
  async function showSpot(key: string) {
    await tick();
    // (After the tab's slide and the cards' arrival: never aimed at a card still moving.)
    await new Promise((r) => setTimeout(r, reduced() ? 60 : 360));
    const card = sheetEl?.querySelector<HTMLElement>(`.panel:not(.leaving) article[data-card="${key}"]`);
    if (!card) return;
    card.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
    card.querySelector<HTMLElement>(".foot .strong")?.focus({ preventScroll: true });
    spot = key;
    setTimeout(() => spot === key && (spot = null), 1800);
  }

  // Opening: the list fades in a card at a time; a card that comes back (Undo) just arrives.
  let opened = $state(false);
  $effect(() => {
    const id = setTimeout(() => (opened = true), 600);
    return () => clearTimeout(id);
  });
  const lined = (n: Note) => n.paper === "ruled" || n.paper === "grid";
  /** Where it goes back to: its board's path when it was on a board ("Work › Clients › Website"),
   * else its space, as before boards; one that waited in the Inbox, there. */
  const whereOf = (n: Note): string[] => notePath(n);
  /** Its card colour, as on its board (null: its paper's own). */
  const groundOf = (n: Note) => groundLook(groundSwatch(n.ground, store.custom), dark);
  const toneOf = (n: Note) => (dark ? swatchOf(n, store.custom).dark : swatchOf(n, store.custom).light);
  const counts = $derived<Record<Tab, number>>({ archive: awayCount("archive"), trash: awayCount("trash") });
  const names: Record<Tab, () => string> = { archive: () => t("Archive"), trash: () => t("Trash") };
</script>

<!-- A note's card: its dot and name, what it holds, where it goes back to, its first lines. -->
{#snippet noteCard(n: Note)}
  {@const tone = toneOf(n)}
  {@const gl = groundOf(n)}
  {@const p = preview(n)}
  {@const pics = store.picturesByNote.get(n.id) ?? []}
  {@const counts = meta(n)}
  <div class="head">
    <span class="dot" style:background={tone.dot}></span>
    <h3 class="title">{noteTitle(n)}</h3>
  </div>
  <div class="meta">
    {#if counts}<span class="counts">{counts}</span>{/if}
    <span class="space"><PathText parts={whereOf(n)} /></span>
  </div>
  {#if p.tasks.length || p.ideas.length}
    <div class="lines" aria-hidden="true">
      {#each p.tasks as it (it.id)}
        {@const steps = store.stepsOf.get(it.id) ?? []}
        {@const stepsDone = steps.filter((x) => x.done_at != null).length}
        <div class="task" class:done={it.done_at != null}
          ><span class="box" class:all={it.done_at == null && steps.length > 0 && stepsDone === steps.length}
            >{#if it.done_at != null}<Icon name="check" size={10} stroke={2.6} />{/if}{#if steps.length && it.done_at == null}<span class="trace"><StepTrace done={stepsDone} total={steps.length} size={18} radius={6} stroke={1.2} /></span>{/if}</span
          ><span class="txt">{lineWords(it)}</span>{#if steps.length}<span class="count">{stepsDone}/{steps.length}</span>{/if}</div
        >
      {/each}
      {#if p.ideas.length}
        <div class="ideas" style:--tint={gl?.ideas ?? tone.bg} style:--idea-ink={gl?.ink ?? tone.ink}>
          {#each p.ideas as it (it.id)}<span class="txt">{lineWords(it)}</span>{/each}
        </div>
      {/if}
      {#if p.more > 0}<span class="more-lines">{t("and {n} more lines", { n: p.more })}</span>{/if}
    </div>
  {/if}
  {#if !p.tasks.length && !p.ideas.length && store.written(n)}
    <p class="first-words" aria-hidden="true">{store.pageOf(n)?.summary}</p>
  {/if}
  {#if pics.length}
    <div class="pics" aria-hidden="true">
      {#each pics.slice(0, 4) as pic (pic.id)}{@const src = store.thumbSrc(pic)}{#if src === NOT_OURS}<span class="pic-ph"><Icon name="image" size={14} stroke={1.7} /></span>{:else}<img {src} alt="" loading="lazy" decoding="async" draggable="false" use:imgFade onerror={() => thumbs.failed(pic)} />{/if}{/each}
      {#if pics.length > 4}<span class="pics-more">+{pics.length - 4}</span>{/if}
    </div>
  {/if}
  <div class="foot">
    {#if inTrash}
      <span class="when">{goneIn(store.trash.get(n.id))}</span>
      <span class="acts">
        <button class="small strong" aria-label={t("Put back “{name}”", { name: noteTitle(n) })} data-tip={store.fromArchive(n.id) ? t("Back in the archive, where it was") : t("Back on its board, at its place")} onclick={() => restore({ note: n, key: `n${n.id}` })}>{t("Put back")}</button>
      </span>
    {:else}
      <span class="when">{when(n.archived_at)}</span>
      <span class="acts">
        <button class="act del" aria-label={t("Delete “{name}”", { name: noteTitle(n) })} data-tip={t("Delete: it waits 30 days in the Trash")} onclick={() => remove({ note: n, key: `n${n.id}` })}><Icon name="trash" size={15} /></button>
        <button class="small strong" aria-label={t("Restore “{name}”", { name: noteTitle(n) })} data-tip={t("Back on the board, at its place")} onclick={() => restore({ note: n, key: `n${n.id}` })}>{t("Restore")}</button>
      </span>
    {/if}
  </div>
{/snippet}
<!-- A whole board's (12-end): its square and name, the notes that left with it, where it goes back to,
     then what is kept in it. -->
{#snippet boardCard(b: AwayBoard)}
  {@const name = b.place.name}
  {@const card = { board: b, key: `b${b.place.id}` }}
  <div class="head">
    <span class="square" aria-hidden="true"><Icon name="board" size={16} stroke={1.6} /></span>
    <h3 class="title">{name}</h3>
  </div>
  <div class="meta">
    <span class="counts">{insideWords(b)}</span>
    <span class="space"><PathText parts={boardPath(b)} /></span>
  </div>
  <p class="first-words kept">{keptWords(b)}</p>
  <div class="foot">
    {#if b.how === "trash"}
      <span class="when">{goneIn(b.at, true)}</span>
      <span class="acts">
        <button class="small strong" aria-label={t("Put back “{name}”", { name })} data-tip={b.filed ? t("Back in the archive, where it was (board)") : t("Back among your boards, at its place")} onclick={() => restore(card)}>{t("Put back")}</button>
      </span>
    {:else}
      <span class="when">{when(b.at, true)}</span>
      <span class="acts">
        <button class="act del" aria-label={t("Delete “{name}”", { name })} data-tip={t("Delete: it waits 30 days in the Trash (board)")} onclick={() => remove(card)}><Icon name="trash" size={15} /></button>
        <button class="small strong" aria-label={t("Restore “{name}”", { name })} data-tip={t("Back among your boards, at its place")} onclick={() => restore(card)}>{t("Restore")}</button>
      </span>
    {/if}
  </div>
{/snippet}

<!-- (Focused when it opens, so the keyboard is in it: Backspace / Alt+Left go back from here.) -->
<div class="sheet" class:toast-room={toastRoom} role="dialog" aria-label={t("Archive and Trash")} tabindex="-1" bind:this={sheetEl} transition:sheet|global use:quietOut use:modal={{ initial: "self" }}>
  <div class="top" data-drag-area={store.win.mode === "floating" || undefined}>
    <ViewHeader crumbs={[]} {onBack} {onClose}>
      <div class="tabs-row">
      <!-- (The keyboard is on a tab, never on the list: Left / Right reach it from either.) -->
      <!-- svelte-ignore a11y_interactive_supports_focus -->
      <div class="tabs" class:gliding={!!pill} role="tablist" aria-label={t("Archive and Trash")} onkeydown={tabKeys}>
        {#if pill}{#key pill}<span class="pill" style:top="{pill.y}px" style:height="{pill.h}px" use:pillGlide={pill} aria-hidden="true"></span>{/key}{/if}
        {#each TABS as k (k)}
          <button
            role="tab"
            id="archive-tab-{k}"
            class="tab"
            class:on={tab === k}
            aria-selected={tab === k}
            aria-controls={tab === k ? `archive-panel-${k}` : undefined}
            tabindex={tab === k ? 0 : -1}
            bind:this={tabEls[k]}
            onclick={() => choose(k)}
            ><span class="w" data-text={names[k]()}>{names[k]()}</span>{#if counts[k]}<span class="n" transition:countWidth>· {counts[k]}</span>{/if}</button
          >
        {/each}
      </div>
      </div>
    </ViewHeader>
  </div>

  <div class="panels">
    {#key tab}
      <div class="panel" id="archive-panel-{tab}" role="tabpanel" aria-labelledby="archive-tab-{tab}" in:slide={{ dir: way, out: false }} out:slide={{ dir: way, out: true }} onoutrostart={(e) => e.currentTarget.classList.add("leaving")}>
        <!-- (The row eases to its new height when the question takes the button's place.) -->
        <div class="intro-room" use:easeHeight>
          <div class="intro-row">
            <p class="intro">{inTrash ? t(boards ? "Nothing in here rings. After 30 days, it’s gone for good. (boards too)" : "Nothing in here rings. After 30 days, it’s gone for good.") : boards ? t("What you’re done with. Search still finds it.") : t("Notes you put away, with their lines and pictures. Their reminders stay quiet until they come back.")}</p>
            {#if cards.length}
              <span class="empty-swap" transition:fadeQuick>
                {#if confirmEmpty}
                  <span class="confirm" in:arrive={{ delay: 80, duration: 220, y: 0 }} out:leave={{ duration: 110, y: 0 }}>
                    <span class="ask">{boardHere
                        ? t(inTrash ? "Delete everything for good?" : "Move everything to the Trash?")
                        : inTrash
                          ? t("Delete these {n} notes for good?", { n: cards.length })
                          : t("Move all {n} archived notes to the Trash?", { n: cards.length })}</span>
                    <span class="btns">
                      <!-- (The keyboard comes to the safe choice.) -->
                      <button class="small" use:takeFocus onclick={keepAll}>{t("Keep them")}</button>
                      <button class="small" class:danger={inTrash} class:strong={!inTrash} onclick={emptyAll}>{inTrash ? t("Delete all") : t("Move to the Trash")}</button>
                    </span>
                  </span>
                {:else}
                  <span class="confirm" in:arrive={{ delay: 80, duration: 220, y: 0 }} out:leave={{ duration: 110, y: 0 }}>
                    <button class="small" use:takeFocus={kept} onfocus={() => (kept = false)} onclick={() => (confirmEmpty = true)}><Icon name="trash" size={14} />{inTrash ? t("Empty the Trash…") : t("Empty archive…")}</button>
                  </span>
                {/if}
              </span>
            {/if}
          </div>
        </div>
        {#if confirmEmpty}
          <p class="undo-note" transition:fold={{ duration: 240 }}>{inTrash ? t("Undo can bring them back until {app} closes.", { app: APP_NAME }) : t(boardHere ? "It all waits 30 days in the Trash, then it’s gone for good." : "They wait 30 days in the Trash, then they’re gone for good.")}</p>
        {/if}

        <div class="list" data-grid>
          {#each cards as c, i (c.key)}
            {@const n = c.note}
            {@const b = c.board}
            {@const tone = n ? toneOf(n) : null}
            {@const own = n ?? b?.note}
            {@const gl = own ? groundOf(own) : null}
            <article
              class="card paper-{n?.paper ?? 'plain'}"
              class:lined={n && lined(n)}
              class:spot={spot === c.key}
              data-card={c.key}
              data-note={n?.id}
              style:--rule={gl?.rule ?? tone?.corner}
              class:tinted={!!gl}
              style:--tint-ground={gl?.ground}
              style:--spot={tone?.dot ?? "var(--accent)"}
              aria-label={n ? noteTitle(n) : b?.place.name}
              in:cardIn={{ i: opened ? 0 : i }}
              out:out={{ id: c.key }}
              animate:glideTo={{ duration: 300 }}
            >
              {#if b}
                {@render boardCard(b)}
              {:else if n}
                {@render noteCard(n)}
              {/if}
            </article>
          {/each}
        </div>

        {#if !cards.length}
          <div class="nothing" in:arrive={{ delay: opened ? 260 : 120, duration: 320, y: 8 }} out:fadeQuick={{ duration: 120 }}>
            <div class="tray" aria-hidden="true"><span class="c1"></span><span class="c2"></span><span class="c3"></span></div>
            {#if inTrash}
              <p class="big">{t("Nothing in the Trash")}</p>
              <p class="soft">{t(boards ? "What you delete waits here for 30 days, so you can put it back. Then it’s gone for good." : "Deleted notes wait here for 30 days, so you can put them back. Then they’re gone for good.")}</p>
            {:else}
              <p class="big">{t("Nothing in the archive")}</p>
              <p class="soft">{t(boards ? "Archive a note or a board from its menu to put it away without deleting it. It waits here, quiet, until you need it again." : "Archive a note from its ⋯ menu to put it away without deleting it. It waits here, quiet, until you need it again.")}</p>
            {/if}
            <button class="small" onclick={onClose}>{t("Back to the board")}</button>
          </div>
        {/if}
      </div>
    {/key}
  </div>
</div>

<style>
  .sheet {
    position: absolute;
    inset: 0;
    z-index: 41;
    outline: none;
    overflow-y: auto;
    padding: 0 var(--s6) var(--s6);
    background: var(--ground);
  }
  .sheet.toast-room {
    padding-bottom: calc(var(--s6) + 60px);
  }
  .top {
    position: sticky;
    top: 0;
    z-index: 3;
    margin: 0 calc(-1 * var(--s6));
    padding: var(--s3) var(--s6);
    background: var(--ground);
  }
  /* The tabs, where the path would be: a card holding the two, the chosen one on ink (its pill
     glides to the other as it is chosen). */
  .tabs-row {
    flex: 1 1 auto;
    display: flex;
    min-width: 0;
  }
  .tabs {
    position: relative;
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--card);
  }
  .tab {
    position: relative;
    z-index: 1;
    flex: none;
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--soft);
    font-size: var(--t-md);
    line-height: 26px;
    white-space: nowrap;
    cursor: pointer;
    transition: color 0.32s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .tab:hover {
    color: var(--ink);
  }
  .tab.on {
    background: var(--ink);
    color: var(--card);
    font-weight: 600;
  }
  /* (While the pill glides to it, the chosen tab's own ink waits for it.) */
  .tabs.gliding .tab.on {
    background: transparent;
  }
  /* (As wide as its words in bold, chosen or not: the tabs never shift as the choice moves.) */
  .tab .w {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
  }
  .tab .w::after {
    content: attr(data-text);
    height: 0;
    overflow: hidden;
    visibility: hidden;
    font-weight: 600;
    pointer-events: none;
  }
  .tab .n {
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    opacity: 0.72;
  }
  .tab:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .pill {
    position: absolute;
    left: 0;
    border-radius: 7px;
    background: var(--ink);
  }
  /* The two tabs' pages on one spot, so the one leaving and the one coming cross there. */
  .panels {
    display: grid;
  }
  .panel {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .panel:global(.leaving) {
    pointer-events: none;
  }
  .intro-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2) var(--s4);
    padding: var(--s1) 0 var(--s3);
    border-bottom: 1px solid var(--line);
  }
  .intro {
    flex: 1 1 260px;
    margin: 0;
    font-size: var(--t-sm);
    line-height: 1.5;
    color: var(--muted);
  }
  /* (Positioned: what leaves steps out of the flow in place, not at the top of the page.) */
  .empty-swap {
    position: relative;
    display: grid;
    justify-items: end;
    margin-left: auto;
  }
  .empty-swap > * {
    grid-area: 1 / 1;
  }
  .confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--s2) var(--s3);
  }
  .ask {
    font-size: var(--t-md);
    font-weight: 600;
  }
  .btns {
    display: flex;
    gap: var(--s2);
  }
  .undo-note {
    margin: var(--s2) 0 0;
    text-align: right;
    text-wrap: balance;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .small {
    height: 30px;
    padding: 0 var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--t-md);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.15s, border-color 0.15s;
  }
  .small:hover {
    background: var(--hover);
  }
  .small.strong {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--card);
  }
  .small.strong:hover {
    background: color-mix(in srgb, var(--ink) 86%, var(--card));
  }
  .small.danger {
    background: var(--danger-fill);
    border-color: var(--danger-fill);
    color: #fff;
  }
  .small.danger:hover {
    background: color-mix(in srgb, var(--danger-fill) 88%, #000);
  }

  /* The cards: a grid that fills the width (one column in a narrow panel). */
  .list {
    position: relative;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(232px, 1fr));
    gap: var(--s4);
    margin-top: var(--s4);
    align-items: start;
  }
  .card {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 10px 12px 10px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--card-shadow);
  }
  .card.paper-antique {
    background: var(--antique);
  }
  /* (Its card colour, as on its board: NoteCard.) */
  .card.tinted {
    --card: var(--tint-ground);
  }
  /* (In light, its grey words and boxes a little darker: on a coloured card they keep their
     contrast, AA. UI audit 8.) */
  :global(:root:not([data-mode="dark"])) .card.tinted {
    --muted: var(--muted-tinted);
    --box: var(--box-tinted);
    --done-ink: var(--done-ink-tinted);
  }
  .card.tinted.paper-antique {
    background: radial-gradient(120% 90% at 30% 15%, color-mix(in srgb, var(--tint-ground), #fff 30%), var(--tint-ground) 70%, color-mix(in srgb, var(--tint-ground), #000 8%));
  }
  :global(:root[data-mode="dark"]) .card.tinted.paper-antique {
    background: radial-gradient(120% 90% at 30% 15%, color-mix(in srgb, var(--tint-ground), #fff 5%), var(--tint-ground) 70%, color-mix(in srgb, var(--tint-ground), #000 14%));
  }
  .card.lined {
    background-image: repeating-linear-gradient(to bottom, transparent 0 19px, color-mix(in srgb, var(--rule) 70%, transparent) 19px 20px, transparent 20px 24px);
    background-position: 0 12px;
  }
  .card.paper-grid {
    background-image: repeating-linear-gradient(to bottom, transparent 0 19px, color-mix(in srgb, var(--rule) 65%, transparent) 19px 20px, transparent 20px 24px),
      repeating-linear-gradient(to right, transparent 0 23px, color-mix(in srgb, var(--rule) 40%, transparent) 23px 24px);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    margin-left: 2px;
    border-radius: 50%;
  }
  /* (A board's square, in the dot's place: its name starts where the notes' do.) */
  .square {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    margin: 0 -3px 0 -1px;
    color: var(--icon);
  }
  .title {
    min-width: 0;
    margin: 0;
    font-family: var(--serif);
    font-size: 17px;
    font-weight: 600;
    line-height: 1.25;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    display: flex;
    justify-content: space-between;
    gap: var(--s2);
    margin: 3px 0 0 21px;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  /* The counts (short): whole beside the path; they give way only when the path has folded to
     its last few letters (5.5em kept for it: "… › Website" shortened, never gone). App audit
     fixes, board-places M1: a fixed half of the line cut them beside a one-word space. */
  .meta > .counts {
    flex: none;
    min-width: 0;
    max-width: calc(100% - var(--s2) - 5.5em);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Its space, or its board's path: all the rest of the line, whole when it fits, else its
     folders give way first, then its last part (with its own "…"). */
  .space {
    flex: 0 1 auto;
    min-width: 0;
    display: flex;
  }
  .lines {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 8px 0 0 21px;
    font-size: var(--t-md);
    color: var(--ink);
  }
  .task {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    line-height: 21px;
  }
  .box {
    flex: none;
    width: 12px;
    height: 12px;
    border: 1.5px solid var(--box);
    border-radius: 3px;
    display: grid;
    place-items: center;
    color: var(--card);
  }
  /* A task's steps: their progress in a thin ring round its box, as on the board. */
  .box {
    position: relative;
  }
  .trace {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 18px;
    height: 18px;
    margin: -9px;
  }
  .box.all {
    border-color: var(--ink);
  }
  /* At the line's right end, as on the board (the counts line up down the card). */
  .count {
    flex: none;
    margin-left: auto;
    font-size: var(--t-xs);
    font-weight: 600;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .task.done .box {
    background: var(--box);
  }
  .task.done .txt {
    color: var(--muted);
    text-decoration: line-through;
    text-decoration-color: color-mix(in srgb, var(--muted) 60%, transparent);
  }
  .txt {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ideas {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 2px 0 0 -6px;
    padding: 5px 8px;
    border-radius: 8px;
    background: var(--tint);
    color: var(--idea-ink);
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
    line-height: 1.35;
  }
  .pics {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 8px 0 0 21px;
  }
  .pics .pic-ph {
    width: 44px;
    height: 34px;
    border-radius: 6px;
    border: 1px solid var(--line);
  }
  .pics img {
    width: 44px;
    height: 34px;
    border-radius: 6px;
    object-fit: cover;
    background: color-mix(in srgb, var(--ink) 6%, transparent);
    border: 1px solid var(--line);
    opacity: 0;
    transition: opacity 0.2s;
  }
  .pics img:global(.loaded) {
    opacity: 1;
  }
  .pics img:global(.instant) {
    transition: none;
  }
  .pics-more {
    font-size: var(--t-sm);
    color: var(--muted);
  }
  /* A note holding only writing: its first words, three lines at most, in the lines' place. */
  .first-words {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    margin: 8px 0 0 21px;
    font-size: var(--t-md);
    line-height: 21px;
    color: var(--soft);
    overflow-wrap: anywhere;
  }
  /* (A board's: all of it.) */
  .first-words.kept {
    -webkit-line-clamp: none;
    line-clamp: none;
  }
  /* The note asked for from Search: a ring in its colour, once. */
  .card.spot {
    animation: spot 1.8s var(--ease-out);
  }
  @keyframes spot {
    0%,
    35% {
      box-shadow: var(--card-shadow), 0 0 0 3px color-mix(in srgb, var(--spot) 55%, transparent);
    }
    100% {
      box-shadow: var(--card-shadow), 0 0 0 3px transparent;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .card.spot {
      animation-duration: 2.4s;
    }
  }
  .more-lines {
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid color-mix(in srgb, var(--line) 80%, transparent);
  }
  /* (Beside the bin and Restore in a narrow card, "Archived 3 days ago" / « Archivée il y a 3
     jours » takes two even lines rather than being cut: audit U L7.) */
  .when {
    min-width: 0;
    font-size: var(--t-sm);
    /* (Two lines as tall as the buttons beside them: the foot keeps its height.) */
    line-height: 1.25;
    color: var(--muted);
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    text-wrap: balance;
  }
  .acts {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .act {
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;
  }
  .act.del:hover,
  .act.del:focus-visible {
    background: color-mix(in srgb, var(--late-ink) 12%, transparent);
    color: var(--late-ink);
  }

  /* Nothing archived: a quiet tray of three blank cards. */
  .nothing {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s2);
    max-width: 360px;
    margin: 56px auto 0;
    text-align: center;
  }
  .tray {
    position: relative;
    width: 108px;
    height: 74px;
    margin-bottom: var(--s3);
  }
  .tray span {
    position: absolute;
    left: 50%;
    top: 0;
    width: 68px;
    height: 54px;
    margin-left: -34px;
    border: 1.5px dashed color-mix(in srgb, var(--ink) 22%, transparent);
    border-radius: 10px;
    background: var(--card);
  }
  .tray .c1 {
    transform: translate(-16px, 10px) rotate(-8deg);
  }
  .tray .c2 {
    transform: translate(16px, 12px) rotate(7deg);
  }
  .tray .c3 {
    transform: translateY(18px);
    border-style: solid;
    border-color: var(--line);
    box-shadow: var(--card-shadow);
  }
  .big {
    margin: 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: 19px;
    color: var(--ink);
  }
  .soft {
    margin: 0 0 var(--s3);
    font-size: var(--t-md);
    line-height: 1.5;
    color: var(--muted);
  }
</style>
