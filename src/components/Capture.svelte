<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import { store } from "../lib/store.svelte";
  import { boardTag, spaceCompletes, completeBoard, completeTag, findNoteForTag, normalize, suggestBoards, suggestNotes, tagAt, tagOf, titleFromTag, type BoardRef } from "../lib/capture";
  import { pathParts } from "../lib/places";
  import PathText from "./places/PathText.svelte";
  import type { BoardPick } from "../lib/store.svelte";
  import { swatchOf } from "../lib/palette";
  import { look } from "../lib/look.svelte";
  import { clockDate, formatDueLong } from "../lib/time";
  import { repeatLabel } from "../lib/repeat";
  import type { Kind, Note } from "../lib/types";
  import { i18n, keysText, t } from "../lib/i18n.svelte";
  import { noteTitle } from "../lib/names";
  import { arrive, crumbIn, crumbOut, easeHeight, leave, pop, widen } from "../lib/motion";
  import { composing } from "../lib/compose";

  let { input = $bindable() }: { input?: HTMLInputElement } = $props();

  let text = $state("");
  let busy = $state(false);

  /** The board picked from the @ list, for the @word it wrote (two boards may share a name: the
   * one picked is the one meant while that word is in the line). */
  let pinned = $state<BoardPick | null>(null);

  /** A board's name as the reading says it (its own; a main board's, its space's). */
  const boardName = (space: Note["space"], board: number | null) => pathParts(store.places, board, space).pop() ?? "";
  /** Is a note on the board as it shows now (in All at its top, both main boards)? */
  const inSight = (n: Note) => store.visibleNotes.some((x) => x.id === n.id);

  let preview = $derived.by(() => {
    if (!text.trim()) return null;
    const { p, to } = store.readCapture(text, "task", pinned, store.now);
    // (No words left once the time, the #note and the @board are read: Enter makes nothing, and
    // the reading says so rather than promise a place.)
    if (!p.text) return { due: p.due, into: null, deadline: p.deadline && !!p.due, board: to, repeat: p.due ? p.repeat : null };
    let into: string;
    if (to) {
      // (@board: its note there, or a new note there.)
      const where = store.boardTarget(p, to);
      if ("note" in where) into = store.inboxIds.has(where.note.id) ? noteTitle(where.note) : `${to.name} › ${noteTitle(where.note)}`;
      else into = p.tag ? t("New note “{name}” on {board}", { name: where.title, board: to.name }) : t("New note on {board}", { board: to.name });
    } else if (p.tag) {
      const tagged = findNoteForTag(p.tag, store.notes, store.space, (n) => store.onOpenBoard(n));
      // (On another board of the space showing than the one open: its board's name before it.)
      const away = !!tagged && store.hasBoards && !store.inboxIds.has(tagged.id) && !inSight(tagged) && (store.view === "all" || tagged.space === store.view);
      into = tagged ? (away ? `${boardName(tagged.space, store.noteBoard(tagged))} › ${noteTitle(tagged)}` : noteTitle(tagged)) : t("New note “{name}”", { name: titleFromTag(p.tag) });
    } else into = noteTitle(store.notes.find((n) => n.id === store.target && !n.archived) ?? null);
    return { due: p.due, into, deadline: p.deadline && !!p.due, board: to, repeat: p.due ? p.repeat : null };
  });

  let targetNote = $derived(store.notes.find((n) => n.id === store.target && !n.archived) ?? null);
  // What the line under the field shows: the reading of what's typed, the note it goes into,
  // or the hint. Each one crossfades into the next.
  let mode = $derived(preview ? "preview" : targetNote ? "target" : "hint");
  let previewHint = $derived(preview?.into == null ? "" : preview?.deadline ? "deadline" : preview?.due ? "due" : "");
  /** The field's placeholder, whole when it fits, else its short form ("Jot it down" /
   * « À noter… »), never cut mid-word in a narrow window: measured against the field's width
   * each time that changes (and with the language). App audit board L2. */
  let pen: CanvasRenderingContext2D | null = null;
  function fitPlaceholder(node: HTMLInputElement, words: [string, string]) {
    let [whole, brief] = words;
    const check = () => {
      pen ??= document.createElement("canvas").getContext("2d");
      if (!pen) return void (node.placeholder = whole);
      const cs = getComputedStyle(node);
      pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      // (Its text box: the field less its own padding, Chromium's 2 px each side. App audit
      // fixes, board-places L3: "- 2" let the last letter touch the end at a few widths.)
      const box = node.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      node.placeholder = pen.measureText(whole).width <= box ? whole : brief;
    };
    const room = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    room?.observe(node);
    node.placeholder = whole;
    // (New words, the language switched: measured a frame later, the page laid out by then, never
    // in the middle of the switch writing every word, where the read laid the page out for it
    // (~100 ms at a slow CPU). The words are faded out meanwhile. App audit words M7, fixer F.)
    let soon = 0;
    return {
      update: (next: [string, string]) => {
        [whole, brief] = next;
        soon ||= requestAnimationFrame(() => ((soon = 0), node.isConnected && check()));
      },
      destroy: () => (room?.disconnect(), cancelAnimationFrame(soon)),
    };
  }
  /** The time's hint, whole when it fits beside the reading, else its short form ("Deadline: end
   * with !"); when even that doesn't fit, it goes whole onto the line that never shows (`.set`).
   * Tried whole first each time the room changes (the window, the reading's chips, the language). */
  function fitHint(node: HTMLElement, _lang: string) {
    const set = node.closest<HTMLElement>(".set");
    const check = () => {
      if (!set || !node.querySelector(".due-full")) return;
      node.classList.remove("brief");
      if (node.offsetTop - set.offsetTop >= set.clientHeight - 1) node.classList.add("brief");
    };
    const room = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    const chips = node.closest(".chips");
    const pair = set?.querySelector(".pair");
    if (chips) room?.observe(chips);
    if (pair) room?.observe(pair);
    return {
      update: check,
      destroy: () => room?.disconnect(),
    };
  }
  let clock = $derived(clockDate(store.now));
  // For screen readers, what the line will do (its time, its note), once typing pauses and only
  // when that changes: not every key, never the clock.
  let reading = $derived(preview ? [preview.due ? formatDueLong(preview.due.getTime(), store.now) : "", preview.repeat ? repeatLabel(preview.repeat) : "", preview.into ?? t("Add some words")].filter(Boolean).join(" · ") : "");
  let spoken = $state("");
  $effect(() => {
    const r = reading;
    const id = setTimeout(() => (spoken = r), 700);
    return () => clearTimeout(id);
  });

  // ---- # suggestions (and @ ones) ----
  // As soon as a "#" is typed, the notes it may mean show under the field, narrowing as you type
  // (the same matching as filing: whole name, starts with, contains; the open board's notes, then
  // the space new lines go to, first). The best one is lit; Up / Down move; Space completes the lit
  // note's tag (Tab and Enter too once Up / Down have been used); Esc closes the list and keeps the
  // text. Ignored, nothing changes: Enter files the line as it always did (a new note when nothing
  // matches). An "@" (while the space has boards) offers the boards the same way, each with its
  // path; after an @board, the "#" list offers that board's notes.
  let caret = $state(0);
  let focused = $state(false);
  /** The #word the list was closed on (Esc): it stays closed until another one is typed. */
  let closedAt = $state<number | null>(null);
  let sel = $state(0);
  /** Up / Down were used: the list has the keys (Tab and Enter pick from it too). */
  let engaged = $state(false);
  // (While a character is being composed, a dead key's "^" before its "ê", the list holds still
  // on the #word as it was, rather than closing on the "^" and opening again.)
  let composingNow = $state(false);
  type At = { start: number; end: number; query: string; sigil: "#" | "@" };
  let heldAt: At | null = null;
  let at = $derived.by((): At | null => {
    if (!focused) return (heldAt = null);
    if (composingNow && heldAt) return heldAt;
    const hash = tagAt(text, caret, "#");
    const board = !hash && store.atBoards.length ? tagAt(text, caret, "@") : null;
    return (heldAt = hash ? { ...hash, sigil: "#" } : board ? { ...board, sigil: "@" } : null);
  });
  type Hit = { key: string; note: Note; board?: undefined } | { key: string; board: BoardRef; note?: undefined };
  const boardKey = (r: BoardRef) => `board-${r.space}-${r.id ?? "main"}`;
  /** The notes a #word may mean: after an @board in the line, that board's. */
  let tagNotes = $derived.by(() => {
    const to = preview?.board;
    if (!to) return store.notes;
    return store.notes.filter((n) => n.space === to.space && !store.inboxIds.has(n.id) && store.noteBoard(n) === to.id);
  });
  let hits = $derived.by((): Hit[] => {
    if (!at) return [];
    if (at.sigil === "@") return suggestBoards(at.query, store.atBoards, store.near, 6).map((r) => ({ key: boardKey(r), board: r }));
    return suggestNotes(at.query, tagNotes, store.space, 6, (n) => store.onOpenBoard(n)).map((n) => ({ key: `tag-${n.id}`, note: n }));
  });
  let listOpen = $derived(!!at && hits.length > 0 && closedAt !== at.start);
  let lit = $derived(Math.min(sel, Math.max(0, hits.length - 1)));
  /** Space completes the lit note once something follows the "#" (or Up / Down chose one). */
  // (An @word: only once it clearly starts the lit board's name; an @handle stays as typed.)
  let spacePicks = $derived(engaged || (!!at?.query && (at.sigil === "#" || (!!hits[lit]?.board && spaceCompletes(at.query, hits[lit].board!)))));
  // A new #word, or other notes in the list: the best match is lit again.
  let sig = $derived(at ? `${at.start}|${hits.map((h) => h.key).join(",")}` : "");
  $effect(() => {
    void sig;
    sel = 0;
    engaged = false;
  });
  $effect(() => {
    if (!at || (closedAt != null && closedAt !== at.start)) closedAt = null;
  });

  // A board picked from the @ list holds only while its @word is in the line: cleared (or typed
  // again by hand), the @word finds its board as typed (`findBoard`).
  $effect(() => {
    const s = text;
    untrack(() => {
      const p = pinned;
      if (p && !s.split(/\s+/).some((w) => w.startsWith("@") && normalize(w.slice(1)) === normalize(p.word))) pinned = null;
    });
  });
  function track() {
    if (input) caret = input.selectionStart ?? text.length;
  }
  function pick(i: number) {
    const h = hits[i];
    if (!at || !h || !input) return;
    const done = h.board ? completeBoard(text, at, h.board) : completeTag(text, at, h.note);
    if (h.board) pinned = { word: boardTag(h.board), board: { id: h.board.id, space: h.board.space } };
    text = done.text;
    caret = done.caret;
    // (The field shows the new text first, then the caret goes after the tag.)
    queueMicrotask(() => {
      input?.setSelectionRange(done.caret, done.caret);
      track();
    });
  }
  /** The keys the list takes while it shows; true when one was used. */
  function listKey(e: KeyboardEvent): boolean {
    // (Not while a character is being composed: a dead key's accent, an IME's word.)
    if (!listOpen || !at || composing(e)) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const d = e.key === "ArrowDown" ? 1 : -1;
      sel = (lit + d + hits.length) % hits.length;
      engaged = true;
    } else if (e.key === " " && !e.ctrlKey && !e.altKey && !e.metaKey && spacePicks) pick(lit);
    // (A bare "#" then Space, as in "# 5": just a space, unless a note was chosen with Up / Down.)
    else if ((e.key === "Tab" || e.key === "Enter") && engaged && !e.shiftKey) pick(lit);
    else if (e.key === "Escape") {
      // (The list closes, not the panel; the text stays.)
      e.stopPropagation();
      closedAt = at.start;
    } else return false;
    e.preventDefault();
    return true;
  }
  const toneOf = (n: { id: number; palette: Note["palette"]; color: string }) =>
    store.inboxIds.has(n.id) ? "var(--box)" : swatchOf(n, store.custom)[look.dark ? "dark" : "light"].dot;
  const SPACE_NAME = { work: "Work", personal: "Personal" } as const;
  /** Where a note in the # list is, quiet after its name: with boards, its path when it isn't on
   * the board open (the Inbox: its space, when another); else its space when another, as before
   * boards. */
  function whereOf(n: Note): string[] {
    const other = store.view === "all" || n.space !== store.view;
    if (!store.hasBoards || store.inboxIds.has(n.id)) return other ? [t(SPACE_NAME[n.space])] : [];
    // (In All at its top, both main boards show: a note on one says its space, as before.)
    return inSight(n) && !(store.view === "all" && !store.openPlace) ? [] : pathParts(store.places, store.noteBoard(n), n.space);
  }

  async function submit(kind: Kind) {
    if (!text.trim() || busy) return;
    busy = true;
    try {
      const made = await store.capture(text, kind, pinned);
      if (made) {
        text = "";
        pinned = null;
      }
    } finally {
      busy = false;
      input?.focus();
    }
  }

  function onKey(e: KeyboardEvent) {
    if (listKey(e)) return;
    if (e.key === "Enter" && !composing(e)) {
      e.preventDefault();
      submit(e.shiftKey ? "idea" : "task");
    }
  }
</script>

<div class="capture">
  <div class="field" data-tour="capture">
    <Icon name="plus" size={16} stroke={2} />
    <label for="capture" class="visually-hidden">{t("New task or idea")}</label>
    <input
      id="capture"
      bind:this={input}
      bind:value={text}
      onkeydown={onKey}
      oninput={track}
      onkeyup={track}
      onclick={track}
      onselect={track}
      onfocus={() => ((focused = true), track())}
      onblur={() => ((focused = false), (composingNow = false))}
      oncompositionstart={() => (composingNow = true)}
      oncompositionend={() => ((composingNow = false), track())}
      type="text"
      autocomplete="off"
      spellcheck="true"
      use:fitPlaceholder={[t("Jot something down"), t("Jot it down")]}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={listOpen}
      aria-controls="tag-list"
      aria-activedescendant={listOpen && hits[lit] ? hits[lit].key : undefined}
    />
    <div class="kinds">
      <button class="kind task" onclick={() => submit("task")} disabled={!text.trim()}>{t("Task")} <span class="key">{keysText("Enter")}</span></button>
      <button class="kind idea" onclick={() => submit("idea")} disabled={!text.trim()}>{t("Idea")} <span class="key">{keysText("Shift+Enter")}</span></button>
    </div>
  </div>
  {#if listOpen}
    <!-- Under the field (never over what is typed), over the hint line. -->
    <div class="tags" class:roomy={store.hasBoards} transition:pop={{ duration: 160 }}>
      <div class="room" use:easeHeight={{ grow: 200, shrink: 180 }}>
        <div>
          <ul id="tag-list" role="listbox" aria-label={at?.sigil === "@" ? t("Boards for @{board}", { board: at?.query ?? "" }) : t("Notes for #{tag}", { tag: at?.query ?? "" })}>
            <span class="lit" aria-hidden="true" style:transform="translateY({lit * 34}px)"></span>
            {#each hits as h, i (h.key)}
              <!-- svelte-ignore a11y_click_events_have_key_events (the field keeps the keys: Up / Down, Space) -->
              <li id={h.key} role="option" aria-selected={i === lit} class:on={i === lit} onpointerdown={(e) => (e.preventDefault(), pick(i))} onpointermove={() => (sel = i)}>
                {#if h.board}
                  {@const r = h.board}
                  <span class="nico" aria-hidden="true"><Icon name="board" size={14} stroke={1.6} /></span>
                  <span class="nname">{r.name}</span>
                  {#if r.up.length}<span class="npath"><PathText parts={r.up} /></span>{/if}
                  <span class="ntag">@{boardTag(r)}</span>
                {:else}
                  {@const n = h.note}
                  {@const where = whereOf(n)}
                  <span class="ndot" style:background={toneOf(n)}></span>
                  <span class="nname">{noteTitle(n)}</span>
                  {#if !store.hasBoards}{#if where.length}<span class="nspace">{where[0]}</span>{/if}{:else if where.length}<span class="npath"><PathText parts={where} /></span>{/if}
                  <span class="ntag">#{tagOf(n)}</span>
                {/if}
              </li>
            {/each}
          </ul>
          <!-- (After a bare "#", Space is just a space until a note is chosen with Up / Down.) -->
          <p class="keys" aria-hidden="true">
            {#key spacePicks}<span class="keys-words" in:crumbIn out:crumbOut
                >{spacePicks
                  ? t("{space} picks · {arrows} move · {esc} closes", { space: keysText("Space"), arrows: "↑↓", esc: keysText("Esc") })
                  : t("{arrows} to choose · {esc} closes", { arrows: "↑↓", esc: keysText("Esc") })}</span
              >{/key}
          </p>
        </div>
      </div>
      <span class="visually-hidden" aria-live="polite">{at?.sigil === "@" ? t("{n} boards match", { n: hits.length }) : t("{n} notes match", { n: hits.length })}</span>
    </div>
  {/if}
  <span class="visually-hidden" aria-live="polite">{spoken}</span>
  <div class="chips" data-tour="capture-hints">
    <span class="what">
      {#key mode}
        <span class="set" in:arrive={{ delay: 70, duration: 200, y: 0 }} out:leave={{ duration: 110, y: 0 }}>
          {#if mode === "preview" && preview}
            <span class="pair">
              {#if preview.due}
                <!-- (A repeat read in it: its sign after the time, as on the line's own pill; its rule
                     on hover. App audit board L9.) -->
                <span class="chip" transition:widen data-tip={preview.repeat ? repeatLabel(preview.repeat) : null}><Icon name={preview.deadline ? "hourglass" : "clock"} size={12} stroke={2.2} /><span class="label">{formatDueLong(preview.due.getTime(), store.now)}</span>{#if preview.repeat}<Icon name="repeat" size={12} stroke={2.2} />{/if}</span>
              {/if}
              {#if preview.into != null}<span class="chip into"><span class="label">{preview.into}</span></span>{:else}<span class="hint">{t("Add some words")}</span>{/if}
            </span>
            <span class="hints">
              {#key previewHint}
                <span class="hint" in:crumbIn out:crumbOut use:fitHint={i18n.lang}
                  >{#if previewHint === "due"}<span class="due-full">{t("Reminds you at the time · end with\u00a0! for a deadline")}</span><span class="due-brief"
                      >{t("Deadline: end with\u00a0!")}</span
                    >{:else if previewHint === "deadline"}{t("Deadline: rings early, then more often")}{/if}</span
                >
              {/key}
            </span>
          {:else if mode === "target" && targetNote}
            <span class="chip into"><span class="label">{t("Into {title}", { title: noteTitle(targetNote) })}</span><button class="unchip" aria-label={t("Back to the Inbox")} onclick={() => (store.target = null)}><Icon name="close" size={12} stroke={2.2} /></button></span>
          {:else}
            <!-- The whole hint, or at narrow widths the same three examples alone (never cut, never wrapped). -->
            <!-- (Once there's a board besides the main ones, it names @board too.) -->
            {#if store.anyBoards}
              <span class="hint"><span class="full">{t("Add a time like “3pm” or “tomorrow 9am”, and #note or @board to pick where it goes")}</span><span class="brief">{t("“3pm”, “tomorrow 9am”, #note, @board")}</span><span class="tiny">{t("“3pm”, #note, @board")}</span></span>
            {:else}
              <span class="hint"><span class="full">{t("Add a time like “3pm” or “tomorrow 9am”, and #note to pick where it goes")}</span><span class="brief">{t("“3pm”, “tomorrow 9am”, #note")}</span><span class="tiny">{t("“3pm”, “tomorrow 9am”, #note")}</span></span>
            {/if}
          {/if}
        </span>
      {/key}
    </span>
    <span class="clock" aria-label={t("Now")}>
      {#key clock}
        <span class="tick" in:crumbIn out:crumbOut><span class="long">{clock}</span><span class="short">{clockDate(store.now, true)}</span></span>
      {/key}
    </span>
  </div>
</div>

<style>
  .capture {
    position: relative;
    z-index: 5;
    padding: 0 var(--s6);
    flex-shrink: 0;
  }

  /* ---- # suggestions: a small list under the field ---- */
  .tags {
    position: absolute;
    top: 56px;
    left: calc(var(--s6) + 30px);
    z-index: 50;
    width: min(400px, calc(100% - 2 * var(--s6) - 30px));
    padding: 6px;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
    transform-origin: 24px 0;
  }
  /* With boards, a row also says where its note is: the list takes more room on a wide window,
     and when room is short, a row with a path gives up its tag first (the path takes its place at
     the right). */
  .tags.roomy {
    width: min(540px, calc(100% - 2 * var(--s6) - 30px));
    container: taglist / inline-size;
  }
  .roomy .nname {
    min-width: 0;
    flex-shrink: 0.2;
  }
  @container taglist (max-width: 440px) {
    .npath + .ntag {
      display: none;
    }
    .npath {
      margin-left: auto;
      padding-left: var(--s2);
      max-width: 55%;
    }
  }
  .tags ul {
    position: relative;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  /* The lit row: it travels from one to the next. */
  .lit {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 34px;
    border-radius: var(--r-md);
    background: var(--hover);
    box-shadow: inset 0 0 0 1px var(--line);
    transition: transform 0.14s var(--ease-out);
    pointer-events: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .lit {
      transition: none;
    }
  }
  .tags li {
    position: relative;
    height: 34px;
    padding: 0 10px;
    display: flex;
    align-items: center;
    gap: 10px;
    border-radius: var(--r-md);
    font-size: var(--t-base);
    color: var(--soft);
    cursor: pointer;
  }
  .tags li.on {
    color: var(--ink);
  }
  .ndot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  /* The name keeps its room; the tag gives way first. */
  .nname {
    flex: 0 1 auto;
    min-width: 3em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nspace {
    flex-shrink: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  /* A board's icon, in the room a note's dot has (its name lines up with the notes' names). */
  .nico {
    flex-shrink: 0;
    width: 8px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  .tags li.on .nico {
    color: var(--soft);
  }
  /* Where it is, quiet: it gives way before the name does, its folders before its own board. */
  .npath {
    flex: 0 4 auto;
    min-width: 2.5em;
    max-width: 42%;
    display: flex;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .ntag {
    flex: 1 1 0;
    min-width: 0;
    text-align: right;
    padding-left: var(--s2);
    font-size: var(--t-sm);
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .keys {
    display: grid;
    margin: 4px 10px 2px;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .keys-words {
    grid-area: 1 / 1;
  }
  .field {
    height: 52px;
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: 0 6px 0 var(--s4);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--card-shadow);
    color: var(--muted);
    transition: border-color 0.2s, box-shadow 0.2s;
  }
  .field:focus-within {
    border-color: var(--box);
    box-shadow: var(--card-shadow), 0 0 0 3px rgba(233, 196, 106, 0.35);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-lg);
    color: var(--ink);
  }
  input::placeholder {
    color: var(--muted);
  }
  .kinds {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 9px;
    background: var(--chip);
    flex-shrink: 0;
  }
  .kind {
    height: 34px;
    padding: 0 var(--s3);
    border: 0;
    border-radius: 7px;
    display: flex;
    align-items: center;
    gap: var(--s2);
    cursor: pointer;
    transition: opacity 0.15s, background-color 0.15s;
  }
  .kind:disabled {
    cursor: default;
  }
  .kind.task {
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-md);
    font-weight: 500;
  }
  .kind.task:disabled {
    opacity: 0.55;
  }
  .kind.idea {
    background: transparent;
    color: var(--soft);
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
  }
  .kind.idea:not(:disabled):hover {
    background: var(--hover);
  }
  .key {
    font-family: var(--sans);
    font-style: normal;
    font-size: var(--t-sm);
    opacity: 0.7;
  }
  .chips {
    min-height: 24px;
    margin-top: var(--s2);
    display: flex;
    align-items: center;
    gap: var(--s2);
    font-size: var(--t-sm);
    color: var(--soft);
    overflow: hidden;
    white-space: nowrap;
  }
  /* The reading, the target or the hint: one place; the one leaving steps out of the flow. */
  .what {
    position: relative;
    display: flex;
    min-width: 0;
    flex: 0 1 auto;
  }
  /* In a narrow line the reading's hint goes whole rather than cut short: it wraps onto a second
     line that never shows. The time and the note stay; only a long note name shortens. */
  .set {
    height: 24px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: var(--s2);
    min-width: 0;
    overflow: hidden;
  }
  .pair {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }
  .hints {
    display: grid;
  }
  .hints > .hint {
    grid-area: 1 / 1;
  }
  .chip {
    height: 24px;
    padding: 0 var(--s2);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: var(--r-sm);
    background: var(--card);
    border: 1px solid var(--line);
    max-width: 260px;
    flex-shrink: 0;
  }
  .chip.into {
    flex-shrink: 1;
    min-width: 3.5em;
  }
  .chip .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .unchip {
    width: 18px;
    height: 18px;
    margin-right: -4px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--muted);
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .unchip:hover {
    background: var(--hover);
  }
  /* The time's hint whole, or its short form when that doesn't fit (`fitHint`). */
  .hint .due-brief,
  .hint:global(.brief) .due-full {
    display: none;
  }
  .hint:global(.brief) .due-brief {
    display: inline;
  }
  .hint {
    min-width: 0;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* The date and time, quiet at the end of the line; the hint gives way before it does. */
  .clock {
    display: grid;
    justify-items: end;
    flex-shrink: 0;
    margin-left: auto;
    padding-left: var(--s2);
    font-family: var(--serif);
    font-style: italic;
    font-size: 14px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .clock > .tick {
    grid-area: 1 / 1;
  }
  .clock .short,
  .hint .brief,
  .hint .tiny {
    display: none;
  }
  /* The whole hint needs about 620 px beside the date and a 12-hour time, with room to spare: below that, its three examples alone. */
  @container shell (max-width: 640px) {
    .hint .full {
      display: none;
    }
    .hint .brief {
      display: inline;
    }
  }
  /* (Narrower still, 380 floating or a narrow docked panel: two examples and the @board, never
     cut. App audit board L2 / words L5.) */
  @container shell (max-width: 390px) {
    .hint .brief {
      display: none;
    }
    .hint .tiny {
      display: inline;
    }
  }
  @container shell (max-width: 520px) {
    .key {
      display: none;
    }
    .clock .long {
      display: none;
    }
    .clock .short {
      display: inline;
    }
  }
</style>
