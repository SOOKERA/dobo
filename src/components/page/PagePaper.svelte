<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A page's paper, wherever it shows (full: PageView; beside the board: the sheet): its scroller and
  // the sheet in it (2-a, 9-first): its name, its tasks on the left and ideas on the right, its
  // pictures under the tasks, then the writing (still text first, the editor taking it over:
  // WritingHost), what links to it at its foot. A note's page, or a board's own: the board's name,
  // and the tasks of the note it has of its own, made with its first words or its first task.
  // Saving is invisible (D3, Data): at each 400 ms pause, as the writing is left, on Back and every
  // way out (lib/page.svelte.ts `leave`), as Dobo hides, and when Rust asks before it quits,
  // restores or backs up; all of it the desk's (lib/desk.svelte.ts), which has every page on screen
  // whichever views show it. A refusal never loses what was typed: the page shows what is saved, and
  // what was typed waits under "Not saved", to copy or put back. Read only (D10, D14): an archived or
  // trashed note's page, a page a newer Dobo wrote, never saved over.
  // Built off the page to be ready (rehearse.ts): nothing here reads a page, writes, scrolls or
  // takes the keyboard as it is made (all of it waits for its effects, which a rehearsal never runs).
  import "../../lib/writing/page.css";
  import { untrack } from "svelte";
  import PageHead from "./PageHead.svelte";
  import PageLines from "./PageLines.svelte";
  import WritingHost from "./WritingHost.svelte";
  import PageAsk from "./PageAsk.svelte";
  import LinkedFrom from "./LinkedFrom.svelte";
  import Details from "../kinds/Details.svelte";
  import Icon from "../Icon.svelte";
  import { PageWriting } from "./pageWriting.svelte";
  import { store, NO_ITEMS, NO_PICTURES } from "../../lib/store.svelte";
  import { PAGE_TOP, page, readingWords, type PageCaret, type Reading } from "../../lib/page.svelte";
  import { placeOf, putPlace } from "./pagePlace";
  import { look } from "../../lib/look.svelte";
  import { swatchOf } from "../../lib/palette";
  import { allDone } from "../../lib/allDone";
  import { copyText } from "../../lib/contextmenu";
  import { configureWriting, render, textOf } from "../../lib/writing";
  import { parsePage, type DeskSpot, type Unsaved } from "../../lib/desk.svelte";
  import { ahead, spelling } from "../../lib/typedAhead.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { widePage } from "../../lib/listPage";
  import { fadeQuick, fold } from "../../lib/motion";
  import type { Item, Kind, Note, Place } from "../../lib/types";

  let {
    note,
    place = null,
    real,
    where,
    settled,
    still = false,
    asleep = false,
    reading = $bindable(false),
    onEscape,
    onName,
  }: {
    /** Its note. A board's with none of its own yet: one that stands for it (`real` false). */
    note: Note;
    /** The board whose page it is. */
    place?: Place | null;
    /** The note is there (a rehearsal's isn't, nor a board's before its first words). */
    real: boolean;
    where: DeskSpot;
    /** It has come in: its editor takes the still page over. */
    settled: boolean;
    /** Still until it is clicked (beside the board). */
    still?: boolean;
    /** Out of sight for now (the sheet under the page shown whole): drawn again as it wakes. */
    asleep?: boolean;
    /** Only to read, and why (given back). */
    reading?: Reading;
    /** Esc in the writing: the keyboard out of it. */
    onEscape: () => void;
    /** Its name has gone up out of sight (`true`), or is back. */
    onName?: (up: boolean) => void;
  } = $props();
  /** Scrolled so far, its name (one line of it) is no more to be read (px). */
  const NAME_OUT = 52;

  /** To be read, written, saved (a rehearsal is only built). */
  const live = untrack(() => real || (place?.id ?? -1) >= 0);

  let room = $state<HTMLElement>();
  let scroller = $state<HTMLElement>();
  let host = $state<ReturnType<typeof WritingHost>>();

  // ---- Its lines, as its card shows them ----
  let items = $derived(real ? (store.itemsByNote.get(note.id) ?? NO_ITEMS) : NO_ITEMS);
  let tasks = $derived.by(() => {
    const all = items.filter((i) => i.kind === "task");
    return note.done_last ? [...all.filter((i) => i.done_at == null), ...all.filter((i) => i.done_at != null)] : all;
  });
  let ideas = $derived(items.filter((i) => i.kind === "idea"));
  let pictures = $derived(real ? (store.picturesByNote.get(note.id) ?? NO_PICTURES) : NO_PICTURES);
  let tone = $derived(look.dark ? swatchOf(note, store.custom).dark : swatchOf(note, store.custom).light);
  let open = $derived(tasks.filter((i) => i.done_at == null).length);
  let done = $derived(tasks.length > 0 && allDone(tasks, false));
  let meta = $derived([done ? t("All done") : tasks.length ? t("{n} to do", { n: open }) : "", ideas.length ? t("{n} ideas", { n: ideas.length }) : ""].filter(Boolean).join(" · "));
  /** "+ Task" asked: the tasks' field opens (D6). */
  let adding = $state(false);
  let hasLines = $derived(tasks.length > 0 || ideas.length > 0 || pictures.length > 0 || adding);
  /** A line typed here: on its note, or (a board's first) on the note made with it. */
  const add = (text: string, kind: Kind): Promise<Item | null> => (place ? store.placeLine(place.id, text, kind) : store.addLine(note.id, text, kind));
  const rename = (name: string) => void (place ? store.renamePlace(place, name) : store.rename(note, name));

  // ---- The page itself ----
  /** (A board's page stays the same page as it is given its note.) */
  const of = () => (place ? { place: place.id } : { note: note.id });
  const writing = new PageWriting(
    of,
    untrack(() => where),
    () => host,
  );
  $effect(() => {
    const r: Reading = real && store.inTrash(note.id) ? "trash" : note.archived ? "archive" : writing.page?.newer ? "newer" : false;
    // (First: its writing hands its words over while it is still there. Audit 2, D7.)
    untrack(() => (writing.reading = !!r));
    reading = r;
  });
  $effect(() => {
    if (!live) return;
    const leave = untrack(() => writing.open());
    return () => void leave();
  });

  /** First of all a list ("Books"): its sheet is wider, decided as it is about to be drawn. */
  let wide = $derived(where === "full" && writing.ready && untrack(() => widePage(writing.doc())));

  $effect(() => {
    if (asleep) untrack(() => writing.sleep());
    else untrack(() => writing.wake());
  });
  /** About to show again, in this very moment: its words as they are now, where the page was left. */
  export function wake() {
    writing.wake();
    const s = scroller;
    if (s && real) putPlace(s, s.querySelector(".page-writing > .writing"), page.scrollOf(note.id));
  }

  let notice = $state<string | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(noticeTimer));
  function say(words: string) {
    notice = words;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = null), 5000);
  }
  let trouble = $derived.by(() => {
    if (writing.failed) return t("Couldn’t read the page: {error}", { error: writing.failed });
    const tr = writing.page?.trouble;
    if (tr?.why === "too-big") return t("This page is too big to save. Move some of it to another note.");
    if (tr?.why === "error") return t("Couldn’t save the page: {error}", { error: tr.error });
    return null;
  });

  let ask = $state<{ title: string; body: string; yes: string; no: string; answer: (a: boolean | null) => void } | null>(null);
  function askNow(q: { title: string; body: string; yes: string; no: string }): Promise<boolean | null> {
    ask?.answer(null);
    return new Promise((res) => (ask = { ...q, answer: (a) => ((ask = null), res(a)) }));
  }

  /** Files dropped on it. (Read only: said, nothing put in. Before the page is read: put in once it
   * is. Audit F11.) */
  export function drop(paths: string[], x: number, y: number): boolean {
    const put = () => (reading ? say(readingWords(reading)) : void host?.dropFiles(paths, x, y));
    if (host) put();
    else whenWriting.push(put);
    return true;
  }
  /** What waits for the writing to be there. */
  let whenWriting: (() => void)[] = [];
  $effect(() => {
    if (host && whenWriting.length) untrack(() => whenWriting.splice(0).forEach((f) => f()));
  });

  // ---- A Search hit in this page while it shows (audit F6) ----
  /** What was asked of the page opening here: whole, or beside the board (a card's: the board's own, nothing). */
  const asks = untrack(() => (where === "full" ? page : where === "beside" && !place ? page.asideAsks : null));
  /** Whether it is of this page that it is asked. (Two pages are in the sheet as they change places.) */
  const mine = () => where === "full" || page.aside === note.id;
  /** The block asked as the page opened (WritingHost opens on it). */
  const firstBlock = untrack(() => asks?.block ?? null);
  /** Where one was writing in it, as it turned whole or beside: there again. */
  const firstCaret = untrack(() => {
    if (!live || !asks) return null;
    const c = page.caret;
    page.caret = null;
    return c;
  });
  /** One asked before the writing was there: it opens on it instead. */
  let laterBlock = $state<string | null>(null);
  let firstTaken = false;
  $effect(() => {
    if (!asks) return;
    const b = asks.block;
    if (!live || b == null || !mine()) return;
    untrack(() => {
      asks.block = null;
      if (!firstTaken && b === firstBlock) return void (firstTaken = true);
      firstTaken = true;
      if (host) void host.show(b);
      else laterBlock = b;
    });
  });

  // ---- Opened to go on writing in it ----
  /** As it opened: the caret after its last words (WritingHost opens so). */
  const endFirst = untrack(() => !!asks?.toEnd);
  $effect(() => {
    if (!asks || !live || !asks.toEnd || !mine()) return;
    untrack(() => {
      asks.toEnd = false;
      // (Asked while it shows: there, once its editor is.)
      if (host && !endFirst) void host.toEnd();
    });
  });
  // (Only to read after all: the keyboard is the page's, and what was typed for it goes into it, or
  // under "Not saved".)
  $effect(() => {
    if (!reading || !ahead.on) return;
    untrack(() => {
      if (!ahead.isFor(of())) return;
      void ahead.leave(of());
      onEscape();
    });
  });

  // ---- Where it is scrolled to, kept by its words (pagePlace.ts, audit F7) ----
  /** Its last words in sight. */
  const PAGE_END = { ...PAGE_TOP, top: 1e7 };
  /** Being put back where it was (WritingHost): that scrolling isn't kept. */
  let placing = false;
  // (Kept once the scroll rests, never at each of its frames: finding the block at the top reads the
  // page's layout, about 200 ms over one fast scroll of a long list at full speed. Closing, or giving
  // way to another page, keeps it at once (`keep`); a scroll still settling as it goes is kept then.)
  let scrollRest: ReturnType<typeof setTimeout> | undefined;
  $effect(() => keepSoon);
  /** Its name has gone up out of sight. */
  let past = false;
  function scrolled() {
    if (onName && scroller) {
      const now = scroller.scrollTop > NAME_OUT;
      if (now !== past) onName((past = now));
    }
    if (placing) return;
    clearTimeout(scrollRest);
    scrollRest = setTimeout(keepRested, 120);
  }
  /** A scroll not rested yet, kept at once (the page beside, as the whole one comes over it). */
  export function keepSoon() {
    if (scrollRest === undefined) return;
    clearTimeout(scrollRest);
    keepRested();
  }
  function keepRested() {
    scrollRest = undefined;
    // (Not as it goes: what the tour puts back then is where you had it.)
    if (where !== "full" ? !asleep : page.open && page.noteId === note.id) keepPlace();
  }
  /** Its words are there: it can be drawn, and measured. */
  export const ready = (): boolean => !!host;
  /** Where one is writing in it (null: nowhere). */
  export const caret = (): PageCaret | null => host?.caret() ?? null;
  /** The keyboard into its writing. (Only to read: on the page.) */
  export const enter = (): void => void (reading ? onEscape() : host?.enter());
  /** Its editor opens there next. */
  export const startAt = (c: PageCaret): void => host?.startAt(c);
  /** Kept now: it closes, or gives way to another page. */
  export function keepPlace() {
    const s = scroller;
    if (placing || !s?.isConnected || !real) return;
    page.keepScroll(note.id, placeOf(s, s.querySelector(".page-writing > .writing")));
  }
  // (Its words follow a language switch.)
  $effect(() => {
    void i18n.lang;
    if (live) untrack(() => configureWriting({ lang: i18n.lang }));
  });

  // ---- "Not saved" ----
  let notSaved = $derived(writing.unsaved.map((u) => ({ ...u, doc: parsePage(u.text) })));
  async function putBack(ns: Unsaved) {
    const { id, text } = ns;
    await writing.putBack({ id, text }).catch((e: unknown) => {
      if (!writing.page?.trouble) say(t("Couldn’t save the page: {error}", { error: String(e) }));
    });
  }
  async function copy(ns: { text: string }) {
    if (!(await copyText(textOf(parsePage(ns.text))))) say(t("Couldn’t copy"));
  }

  /** The first page of a session wakes the spelling as it slides in (TECH: the first word typed
   * otherwise pauses once while it wakes): a word typed out of sight in a field of its own, gone
   * before the writing takes the keyboard. Only a help: nothing else depends on it. */
  export function wakeSpelling(root: HTMLElement) {
    if (spelling.woken || reading || !room) return;
    spelling.woken = true;
    const el = document.createElement("div");
    const done = () => {
      clearTimeout(end);
      const had = document.activeElement === el;
      el.remove();
      if (had) root.focus({ preventScroll: true });
    };
    const end = setTimeout(done, 250);
    // (A key pressed meanwhile is the page's: it goes on to it, the field out of its way. Audit 2, D8.)
    el.addEventListener("keydown", done);
    el.contentEditable = "true";
    el.spellcheck = true;
    el.tabIndex = -1;
    el.setAttribute("aria-hidden", "true");
    Object.assign(el.style, { position: "fixed", left: "-9999px", top: "0", width: "240px", opacity: "0", pointerEvents: "none" });
    room.appendChild(el);
    el.focus({ preventScroll: true });
    document.execCommand("insertText", false, "Dobo wakes the spelling ");
  }

  /** Esc in the writing: the keyboard comes out of it (the next Esc is Back). */
  function escaped() {
    onEscape();
    writing.onLeave();
  }
</script>

<div class="paper" class:beside={where === "beside"} bind:this={room}>
  <div class="page-scroll writing-scroll" bind:this={scroller} onscroll={scrolled}>
    <article class="sheet" class:reading={!!reading} class:wide>
      {#if reading}
        <p class="reading-line" transition:fold>
          <Icon name={reading === "newer" ? "sparkle" : reading === "trash" ? "trash" : "archive"} size={14} />
          <span>{readingWords(reading)}</span>
        </p>
      {/if}
      <PageHead {note} board={place} dot={place ? null : tone.dot} {meta} readOnly={!!reading} noTasks={!tasks.length && !adding} onTask={() => (adding = true)} onRename={rename} />
      <Details of={place && !real ? { place: place.id } : { note: note.id }} readOnly={!!reading} />
      {#if hasLines}
        <div class="lines-room">
          <PageLines {note} {tasks} {ideas} {tone} readOnly={!!reading} {add} bind:adding />
        </div>
        <!-- (Only to read, with nothing written: nothing under its lines to set apart.) -->
        {#if !reading || store.pageOf(note.id)?.holds}<hr class="rule" />{/if}
      {:else}
        <div class="no-lines"></div>
      {/if}
      {#if writing.ready}
        {#key !!reading}
          <WritingHost
            bind:this={host}
            note={note.id}
            doc={untrack(() => writing.doc())}
            readOnly={!!reading}
            {settled}
            {still}
            block={untrack(() => laterBlock ?? firstBlock)}
            end={endFirst}
            caret={firstCaret}
            scrollTop={untrack(() => (!real ? PAGE_TOP : endFirst && !reading ? PAGE_END : page.scrollOf(note.id)))}
            onPlacing={(p) => (placing = p)}
            onCaret={(c) => real && page.keepCaret(note.id, c)}
            {...writing.props}
            onWrite={reading ? undefined : writing.onWrite}
            onEscape={escaped}
            onNotice={say}
            onAsk={askNow}
          />
        {/key}
      {:else}
        <div class="writing-room"></div>
      {/if}
      {#each notSaved as ns (ns.id)}
        <section class="not-saved" aria-label={t("Not saved")} transition:fold>
          <header>
            <p class="ns-title">{t("Not saved")}</p>
            <button class="ns-close" aria-label={t("Close")} data-tip={t("Close")} onclick={() => writing.forget(ns.id)}><Icon name="close" size={14} /></button>
          </header>
          <p class="ns-why">{t("This page changed elsewhere (a backup was restored, say). What you typed is below: copy it or keep it.")}</p>
          <div class="ns-words writing">{@html render(ns.doc)}</div>
          <div class="ns-acts">
            <button onclick={() => void copy(ns)}><Icon name="copy" size={14} />{t("Copy")}</button>
            {#if !reading}<button onclick={() => void putBack(ns)}>{t("Put it back in the page")}</button>{/if}
          </div>
        </section>
      {/each}
      <LinkedFrom of={place && !real ? { place: place.id } : { note: note.id }} />
    </article>
  </div>
  {#if trouble || notice}
    <p class="notice" role="status" transition:fadeQuick>{trouble ?? notice}</p>
  {/if}
  {#if ask}
    <PageAsk title={ask.title} body={ask.body} yes={ask.yes} no={ask.no} onAnswer={(a) => ask?.answer(a)} />
  {/if}
</div>

<style>
  .paper {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    container: page / inline-size;
  }
  /* (A block, not a flex column: a long page's words are laid out once, never measured first.) */
  .page-scroll {
    flex: 1;
    min-height: 0;
    padding: var(--s6) var(--s6) 0;
  }
  /* The sheet (2-a): 694 px of words with 72 px of paper each side, to the window's foot. */
  .sheet {
    box-sizing: border-box;
    min-height: 100%;
    width: 100%;
    max-width: 838px;
    margin: 0 auto;
    padding: 36px clamp(28px, 6.5cqw, 72px) 56px;
    background: var(--card);
    border: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
    border-bottom: 0;
    border-radius: var(--r-xl) var(--r-xl) 0 0;
    box-shadow: var(--card-shadow);
    --plus-room: min(30px, calc(clamp(28px, 6.5cqw, 72px) - 2px));
  }
  .sheet.wide {
    max-width: 1078px;
  }
  .reading-line {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin: -12px 0 var(--s5);
    padding: 8px 12px;
    border-radius: var(--r-md);
    background: var(--chip);
    color: var(--soft);
    font-size: var(--t-md);
    line-height: 1.4;
  }
  .reading-line :global(svg) {
    flex: none;
    color: var(--muted);
  }
  /* A long page draws only what's in sight: each block out of sight is skipped (laid out and painted
     once it comes near), at the height it last had (`auto`), so a 6,000-word page shows at once.
     The still page and the editor alike: opening still moves nothing. Never the block the caret
     is in (`here`): a block just made would skip its first frame, and a key typed into it then
     landed before the one typed. It keeps what skipping keeps in, so the caret coming into a
     quote moves nothing. (Lists: WritingHost's rule.) */
  .sheet :global(.writing > :is(p, h2, h3, h4, blockquote, .toggle, .divider, figure, .file, .bookmark, .unknown):not(.here)) {
    content-visibility: auto;
    contain-intrinsic-size: auto 26px;
  }
  .sheet :global(.writing > :is(p, h2, h3, h4, blockquote, .toggle, .divider, figure, .file, .bookmark, .unknown).here) {
    contain: layout style paint;
  }
  .lines-room {
    margin-top: 22px;
  }
  .rule {
    height: 1px;
    margin: 20px 0 22px;
    border: 0;
    background: var(--line);
  }
  .no-lines {
    height: 22px;
  }
  .writing-room {
    min-height: 120px;
  }
  .not-saved {
    margin: var(--s6) 0;
    padding: var(--s4) var(--s4) var(--s3);
    border: 1px dashed color-mix(in srgb, var(--late-ink) 45%, var(--line));
    border-radius: var(--r-lg);
    background: color-mix(in srgb, var(--late-ink) 4%, var(--card));
  }
  .not-saved header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .ns-title {
    margin: 0;
    font-size: var(--t-sm);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--late-ink);
  }
  .ns-close {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }
  .ns-close:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .ns-why {
    margin: 4px 0 var(--s3);
    font-size: var(--t-md);
    line-height: 1.5;
    color: var(--soft);
  }
  .ns-words {
    max-height: 320px;
    overflow-y: auto;
    padding: var(--s3) var(--s4);
    border-radius: var(--r-md);
    background: var(--card);
  }
  .ns-acts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-top: var(--s3);
  }
  .ns-acts button {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
  }
  .ns-acts button:hover {
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .notice {
    position: absolute;
    z-index: 35;
    left: 50%;
    bottom: var(--s5);
    max-width: calc(100% - 48px);
    translate: -50% 0;
    margin: 0;
    padding: 8px 14px;
    border-radius: var(--r-md);
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-md);
    box-shadow: var(--pop-shadow);
  }
  /* Narrow (docked, 2-a-dock): the sheet nearly to the edges, 20 px of paper, the note's colour
     standing over the tasks' boxes, its name with their words. */
  @container page (max-width: 560px) {
    .page-scroll {
      padding: var(--s4) 12px 0;
    }
    .sheet {
      padding: 26px 20px 40px;
      --plus-room: 18px;
      --plus-size: 16px;
      --dot-x: 2px;
      --title-size: 27px;
    }
    /* (A board's page has no colour to make room for: its name at the words' edge, 8-narrow.) */
    .sheet :global(.head:not(.bare)) {
      padding-left: 26px;
    }
    .sheet :global(.head .dot) {
      top: 11px;
    }
  }
  /* Beside the board (8-a): the sheet around it is its paper. */
  .beside > .page-scroll {
    padding: 0;
  }
  .beside .sheet {
    padding: 24px 32px 48px;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
    /* (As far from the words as from the sheet's edge, where the pull is.) */
    --plus-room: 24px;
    --plus-size: 16px;
    --title-size: 32px;
  }
  /* (It comes in from outside the window, where nothing skipped is drawn until it is near: its first
     blocks are always drawn, never a page without its beginning for a moment. The same while it opens
     to the whole page: lib/pageMoves.ts.) */
  .beside .sheet :global(.writing > :nth-child(-n + 24):is(p, h2, h3, h4, blockquote, .toggle, .divider, figure, .file, .bookmark, .unknown, ul, ol):not(.here)),
  .sheet:global([data-moving] .writing > :nth-child(-n + 24):is(p, h2, h3, h4, blockquote, .toggle, .divider, figure, .file, .bookmark, .unknown, ul, ol):not(.here)) {
    content-visibility: visible;
  }
</style>
