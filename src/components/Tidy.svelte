<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Tidying the inbox, one card at a time (Tidy board): task or idea, an optional time, which
  // note (one is suggested), and where in it — a new task, a step of a task, or the first step
  // of an idea. Keys: T / I, 1–9, Up/Down, Enter, D (delete), L (keep for later).
  // After the lines, the notes waiting in the Inbox: the same cards, read and not typed in, with
  // one question, "On which board?". Put somewhere, a note is one Undo away from coming back here.
  import { composing } from "../lib/compose";
  import { roving } from "../lib/gridkeys";
  import { untrack } from "svelte";
  import ViewHeader from "./ViewHeader.svelte";
  import LinkCard from "./LinkCard.svelte";
  import FileCard from "./FileCard.svelte";
  import { store } from "../lib/store.svelte";
  import { thumbs } from "../lib/thumbs.svelte";
  import { NOT_OURS } from "../lib/ownFiles";
  import Icon from "./Icon.svelte";
  import { normalize, parseCapture } from "../lib/capture";
  import { formatDueLong, hhmm } from "../lib/time";
  import { pushLayer } from "../lib/layers";
  import { digitKey, latinKey } from "../lib/keyboard";
  import { isTopModal, modal } from "../lib/modal";
  import { quietOut } from "../lib/shield";
  import { arrive, crumbIn, crumbOut, fadeQuick, fold, sheet, widen } from "../lib/motion";
  import { groundFor, swatchOf } from "../lib/palette";
  import { firstWords } from "../lib/wayIn";
  import { toastAbove } from "../lib/toastroom.svelte";
  import { look } from "../lib/look.svelte";
  import type { Item, Kind, Note, Space } from "../lib/types";
  import { keysText, t } from "../lib/i18n.svelte";
  import { noteTitle } from "../lib/names";
  import { flatTree, pathParts } from "../lib/places";
  import { noteLanding } from "../lib/placeEdit";
  import PathText from "./places/PathText.svelte";
  import ThingSign from "./page/ThingSign.svelte";
  import { signOfBoard, signOfNote } from "../lib/kindSigns.svelte";
  import { thingLook } from "../lib/links.svelte";

  let { onClose }: { onClose: () => void } = $props();

  $effect(() => pushLayer(onClose));
  let tidyEl = $state<HTMLElement>();

  // The queue is taken when tidying starts; "later" sends a card to the end.
  /** A waiting note is on its way to its board. */
  let busy = $state(false);
  // (A note waiting is kept as its id below zero: lines' and notes' ids are each their own.)
  let queue = $state<number[]>(untrack(() => [...store.inboxWaiting.map((i) => i.id), ...store.waitingNotes.map((n) => -n.id)]));
  let done = $state(0);
  let total = untrack(() => queue.length);
  let item = $derived(store.items.find((i) => i.id === queue[0]) as Item | undefined);
  /** The waiting note on the card (undefined: a line's, or nothing left). */
  // (On its way out of the Inbox, it stays the card in front until the next one comes.)
  let wait = $derived(queue[0] < 0 ? (store.waitingNotes.find((n) => n.id === -queue[0]) ?? (busy ? store.noteById(-queue[0]) : undefined)) : undefined);
  /** What the line on the card links to, and how that looks now. */
  let linked = $derived(item ? store.linkOfLine(item.id) : undefined);
  let linkLook = $derived(linked ? thingLook(linked.dst) : null);
  /** The waiting notes put somewhere from here. */
  const placed = new Set<number>();
  // (One no longer waiting, whatever took it: its card goes. One put somewhere and brought back by
  // Undo: its card comes first again, never left out of the count.)
  $effect(() => {
    const ids = new Set(store.waitingNotes.map((n) => n.id));
    untrack(() => {
      if (busy) return;
      const back = [...placed].filter((id) => ids.has(id));
      for (const id of back) placed.delete(id);
      const kept = queue.filter((q) => q > 0 || ids.has(-q));
      if (!back.length && kept.length === queue.length) return;
      queue = [...back.map((id) => -id), ...kept];
      done = total - queue.length;
    });
  });

  let kind = $state<Kind>("task");
  let text = $state("");
  let when = $state("");
  let noteId = $state<number | null>(null);
  let place = $state(0);
  let naming = $state(false);
  let newName = $state("");
  let flying = $state(false);
  let landed = $state<{ title: string; dot: string; at: number } | null>(null);

  // Words that say little about where a line belongs.
  const STOP = new Set(
    "the and for with from this that what when your have will about into just some more pour dans avec sans plus moins faire tout tous cette mais comme".split(" "),
  );
  const words = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 4 && !STOP.has(w));
  /** Same word, give or take an ending ("hallway" and "hallways"). */
  const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 2);

  let live = $derived(store.notes.filter((n) => !n.archived && !store.inboxIds.has(n.id) && (store.view === "all" || n.space === store.view)));
  /** The notes it can go into, by board while the space has boards: the open board's first (a
   * folder open: the boards inside it), then the others in the tree's order, the main board
   * first; each board's path over its notes. Without boards, one list, as before. */
  let groups = $derived.by((): { key: string; path: string[]; notes: Note[] }[] => {
    if (!store.hasBoards) return [{ key: "all", path: [], notes: live.filter((n) => isOn(n, null)) }];
    const spaces: Space[] = store.view === "all" ? [store.space, store.space === "work" ? "personal" : "work"] : [store.view];
    const boards = spaces.flatMap((space) => [
      { space, board: null as number | null },
      ...flatTree(store.places, space)
        .filter((r) => r.place.kind === "board" && store.shown.has(r.place.id))
        .map((r) => ({ space, board: r.place.id as number | null })),
    ]);
    const open = store.openPlace;
    const inside = open?.kind === "folder" ? new Set(store.inside(open.id).map((p) => p.id)) : null;
    const here = (b: { space: Space; board: number | null }) =>
      !open ? b.board == null && (store.view === "all" || b.space === store.view) : open.kind === "board" ? b.board === open.id : b.board != null && !!inside?.has(b.board);
    return [...boards.filter(here), ...boards.filter((b) => !here(b))]
      .map((b) => ({
        key: `${b.space}:${b.board ?? "main"}`,
        path: pathParts(store.places, b.board, b.space),
        notes: live.filter((n) => n.space === b.space && isOn(n, b.board)),
      }))
      .filter((g) => g.notes.length);
  });
  /** On that board (null: its space's main board): never one waiting in the Inbox, nor a board's own. */
  function isOn(n: Note, board: number | null): boolean {
    const w = store.whereOf(n);
    return board == null ? w.at === "main" : w.at === "board" && w.id === board;
  }
  let notes = $derived(groups.flatMap((g) => g.notes));
  /** Where "+ New note" makes its note (the board open; a folder open: the main board): its chip
   * sits with that board's notes, or on its own under that board's path. */
  let landing = $derived.by(() => {
    if (!store.hasBoards) return { key: "all", path: [] as string[] };
    const l = noteLanding(store.openPlace, store.space, store.begun);
    // (In a folder, once a first page exists: the new note waits in the Inbox.)
    if (l.inbox) return { key: "inbox", path: [t("Inbox")] };
    return { key: `${l.space}:${l.board ?? "main"}`, path: pathParts(store.places, l.board, l.space) };
  });
  let addAlone = $derived(!groups.some((g) => g.key === landing.key));

  // Each text's words worked out once (the same lines come back card after card), and each
  // note's words with how often they come, gathered in one pass over the lines.
  const wordCache = new Map<string, string[]>();
  const wordsOf = (s: string) => {
    let w = wordCache.get(s);
    if (!w) wordCache.set(s, (w = words(s)));
    return w;
  };
  let noteWords = $derived.by(() => {
    const by = new Map<number, Map<string, number>>();
    for (const it of store.items) {
      let m = by.get(it.note_id);
      if (!m) by.set(it.note_id, (m = new Map()));
      for (const w of wordsOf(it.text)) m.set(w, (m.get(w) ?? 0) + 1);
    }
    return by;
  });

  /** The note whose title (counts most) or lines share words with the card. */
  let suggestion = $derived.by(() => {
    if (!item) return null;
    const mine = wordsOf(item.text);
    let best: { note: Note; word: string; score: number } | null = null;
    for (const n of notes) {
      let score = 0;
      let word = "";
      const hit = (w: string, weight: number) => {
        const m = mine.find((x) => same(x, w));
        if (!m) return;
        score += weight;
        if (m.length > word.length) word = m;
      };
      for (const w of wordsOf(n.title)) hit(w, 4);
      // (A word that comes back in several lines counts each time, as before: its count.)
      for (const [w, times] of noteWords.get(n.id) ?? []) hit(w, times);
      if (score > (best?.score ?? 0)) best = { note: n, word, score };
    }
    if (!best) return null;
    const original = item.text.split(/\s+/).find((w) => normalize(w) === best.word || normalize(w).startsWith(best.word)) ?? best.word;
    return { note: best.note, word: original.replace(/[^\p{L}\p{N}-]/gu, "") };
  });

  // Each new card: its own text, suggested note; one kept for later, as it was left.
  /** What was chosen on a card kept for later (its words and its time are the line's by then). */
  const left = new Map<number, { kind: Kind; when: string; noteId: number | null; place: number }>();
  /** The card in front is being put away. */
  let taking = false;
  /** The card's words as it came: others are typed ones. */
  let cameWith = "";
  $effect(() => {
    const it = item;
    untrack(() => {
      if (!it) return;
      const was = left.get(it.id);
      kind = was?.kind ?? it.kind;
      text = cameWith = it.text;
      when = was?.when ?? "";
      naming = false;
      noteId = (notes.some((n) => n.id === was?.noteId) ? was?.noteId : null) ?? suggestion?.note.id ?? notes[0]?.id ?? null;
      place = was && noteId === was.noteId ? was.place : 0;
    });
  });
  /** What was typed in the card in front goes to its line, where it is: it is kept for later, or Tidy is
   * left. (A time said: as putting it away would set it.) */
  async function keepTyped() {
    const it = item;
    // (On its way to its note already, with all of it.)
    if (!it || taking) return;
    const words = text.trim();
    const at = due?.due;
    if (at && at.getTime() !== it.due_at) await store.moveItem(it, { noteId: it.note_id, parentId: it.parent_id, kind, text, dueAt: at.getTime(), alarm: due?.deadline ? "deadline" : it.alarm });
    else if (words && words !== cameWith.trim()) await store.editItem(it, words);
  }
  $effect(() => () => untrack(() => void keepTyped()));

  // ---- A waiting note: on which board? ----
  interface Home {
    key: string;
    space: Space;
    board: number | null;
    name: string;
    /** Its folders, when another board offered has its name. */
    up: string[];
  }
  /** The boards it can go to, its space's first (in All, the other space's after): its main board,
   * then its boards in the tree's order. */
  let homes = $derived.by((): Home[] => {
    if (!wait) return [];
    const spaces: Space[] = store.view === "all" ? [wait.space, wait.space === "work" ? "personal" : "work"] : [wait.space];
    const all = spaces.flatMap((space) =>
      [null, ...flatTree(store.places, space).filter((r) => r.place.kind === "board" && store.shown.has(r.place.id)).map((r) => r.place.id)].map((board) => {
        const path = pathParts(store.places, board, space);
        return { key: `${space}:${board ?? "main"}`, space, board, name: path[path.length - 1], up: path.slice(0, -1) };
      }),
    );
    return all.map((h) => (all.some((x) => x !== h && x.name === h.name) ? h : { ...h, up: [] }));
  });
  let homeKey = $state("");
  let home = $derived(homes.find((h) => h.key === homeKey) ?? homes[0]);
  /** The board whose name, or the notes on it, share words with the note's. */
  let homeHint = $derived.by(() => {
    if (!wait) return null;
    const mine = [...new Set([...words(wait.title), ...words(store.pageOf(wait)?.summary ?? ""), ...(noteWords.get(wait.id)?.keys() ?? [])])];
    let best: { key: string; name: string; word: string; score: number } | null = null;
    for (const h of homes) {
      const on = live.filter((n) => n.space === h.space && isOn(n, h.board));
      const theirs = [...(h.board == null ? [] : words(h.name).map((w) => [w, 4] as const)), ...on.flatMap((n) => words(n.title).map((w) => [w, 1] as const))];
      let score = 0;
      let word = "";
      for (const [w, weight] of theirs) {
        const m = mine.find((x) => same(x, w));
        if (!m) continue;
        score += weight;
        if (m.length > word.length) word = m;
      }
      if (score > (best?.score ?? 0)) best = { key: h.key, name: h.name, word, score };
    }
    if (!best) return null;
    const said = `${wait.title} ${store.pageOf(wait)?.summary ?? ""} ${(store.itemsByNote.get(wait.id) ?? []).map((i) => i.text).join(" ")}`.split(/[^\p{L}\p{N}-]+/u).find((w) => normalize(w).startsWith(best.word)) ?? best.word;
    return { key: best.key, name: best.name, word: said };
  });
  // Each new card: the board suggested, else the one open, else its main board.
  $effect(() => {
    const id = wait?.id;
    untrack(() => {
      if (id == null) return;
      naming = false;
      newName = "";
      const open = store.openPlace?.kind === "board" ? `${store.openPlace.space}:${store.openPlace.id}` : "";
      homeKey = homeHint?.key ?? homes.find((h) => h.key === open)?.key ?? homes[0]?.key ?? "";
    });
  });
  /** What the note's card says under its name. */
  // (Nothing written: its first lines, which say what it is about as well.)
  let waitWords = $derived(wait ? firstWords(store.pageOf(wait), true, 0) || (store.itemsByNote.get(wait.id) ?? []).slice(0, 3).map((i) => i.text).join(" · ") : "");
  let waitHolds = $derived.by(() => {
    if (!wait) return "";
    const lines = store.itemsByNote.get(wait.id) ?? [];
    const tasks = lines.filter((i) => i.kind === "task" && i.done_at == null).length;
    const ideas = lines.filter((i) => i.kind === "idea").length;
    return [tasks ? t("{n} to do", { n: tasks }) : "", ideas ? t("{n} ideas", { n: ideas }) : ""].filter(Boolean).join(" · ");
  });

  /** The note in front goes to the board picked, or to a new one named here: one step, said with its
   * Undo by the toast. */
  async function putOn() {
    const n = wait;
    if (!n || busy) return;
    busy = true;
    try {
      let to = home ? { space: home.space, board: home.board } : null;
      if (naming && newName.trim()) {
        const made = await store.createPlace(n.space, "board", null, newName.trim());
        // (Refused, and said: the name stays to be changed.)
        if (!made) return;
        to = { space: n.space, board: made.id };
      }
      if (!to) return;
      await fly();
      if (!(await store.moveNoteTo(n, to))) return void (flying = false);
      placed.add(n.id);
      next();
    } finally {
      busy = false;
      flying = false;
    }
  }
  async function removeNote() {
    const n = wait;
    if (!n || busy) return;
    busy = true;
    try {
      await store.deleteNote(n);
      placed.add(n.id);
      next();
    } finally {
      busy = false;
    }
  }
  /** "Keep for later": its card goes under the others; it waits on. */
  function laterNote() {
    if (wait && queue.length > 1) queue = [...queue.slice(1), queue[0]];
  }

  let chosen = $derived(notes.find((n) => n.id === noteId) ?? null);
  let due = $derived(kind === "task" && when.trim() ? parseCapture(`x ${when}`, "task", store.now, { span: true }) : null);

  /** The words of "When?" that say no time, as they were when the line was to be put away: it stays, and says
   * so, until they change (they were dropped without a word). */
  let unread = $state("");
  let noTime = $derived(!!unread && unread === when);

  interface Place {
    how: string;
    target: string;
    parentId: number | null;
  }
  let places = $derived.by(() => {
    if (!chosen) return [] as Place[];
    const top = store.itemsByNote.get(chosen.id) ?? [];
    const list: Place[] = [{ how: kind === "idea" ? t("A new idea in the note") : t("A new task in the note"), target: noteTitle(chosen), parentId: null }];
    if (kind === "task") {
      for (const x of top.filter((i) => i.kind === "task" && i.done_at == null && i.id !== item?.id).slice(0, 6)) list.push({ how: t("A step of the task"), target: x.text, parentId: x.id });
      for (const x of top.filter((i) => i.kind === "idea").slice(0, 4)) list.push({ how: t("The first step of the idea"), target: x.text, parentId: x.id });
    }
    return list;
  });
  let at = $derived(places[Math.min(place, Math.max(0, places.length - 1))]);

  let ageText = $derived.by(() => {
    const at = item?.created_at ?? wait?.created_at;
    if (at == null) return "";
    const d = new Date(at);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
    const time = hhmm(d);
    if (!item) return diff <= 0 ? t("Written today at {time}", { time }) : diff === 1 ? t("Written yesterday at {time}", { time }) : t("Written {n} days ago at {time}", { n: diff, time });
    return diff <= 0 ? t("Dumped today at {time}", { time }) : diff === 1 ? t("Dumped yesterday at {time}", { time }) : t("Dumped {n} days ago at {time}", { n: diff, time });
  });

  function next(title?: string, dot?: string) {
    if (title) landed = { title, dot: dot ?? "", at: Date.now() };
    queue = queue.slice(1);
    done += 1;
    flying = false;
  }

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  async function fly() {
    if (reduce.matches) return;
    flying = true;
    await new Promise((r) => setTimeout(r, 300));
  }

  async function putAway() {
    if (!item) return;
    if (kind === "task" && when.trim() && !due?.due) {
      unread = when;
      tidyEl?.querySelector<HTMLInputElement>("#tidy-when")?.focus();
      return;
    }
    const title = naming ? newName.trim() : "";
    let target = chosen;
    if (!target && !title) return;
    const it = item;
    taking = true;
    try {
      await fly();
      const to = {
        kind,
        text,
        dueAt: due?.due ? due.due.getTime() : kind === "task" ? it.due_at : null,
        alarm: due?.deadline && due.due ? ("deadline" as const) : it.alarm,
      };
      if (title) {
        // (The note and the line in it: one step.)
        target = await store.moveToNewNote(it, title, to);
        naming = false;
        newName = "";
      } else if (target) await store.moveItem(it, { ...to, noteId: target.id, parentId: at?.parentId ?? null });
    } finally {
      taking = false;
    }
    if (!target) return;
    next(noteTitle(target), swatchOf(target, store.custom).light.dot);
  }

  async function remove() {
    if (!item) return;
    const it = item;
    await store.deleteItem(it);
    next();
  }

  async function later() {
    if (!item) return;
    const it = item;
    left.set(it.id, { kind, when, noteId, place });
    // (Pressed once: what is typed in it is saved first, the next card comes after.)
    const kept = keepTyped();
    cameWith = text;
    await kept;
    await store.later(it);
    if (queue[0] === it.id) queue = [...queue.slice(1), it.id];
  }

  function typing(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    return el.tagName === "INPUT" || el.tagName === "TEXTAREA";
  }

  function onKey(e: KeyboardEvent) {
    // (A key that finishes a composed character, a dead key's accent or an IME's word, isn't ours.)
    // (Nor while something opened over Tidy has the keyboard: its keys are that view's.)
    // (Nor a key already used: the arrows of a row of choices with the keyboard on it.)
    if ((!item && !wait) || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || composing(e) || !isTopModal(tidyEl)) return;
    if (e.key === "Enter") {
      // (On a button or a choice, Enter presses that one: Close, Delete, another note.)
      if ((e.target as Element).closest?.("button, a[href], [role=button], [role=radio]")) return;
      e.preventDefault();
      if (wait) void putOn();
      else putAway();
      return;
    }
    if (typing(e)) return;
    const k = latinKey(e);
    const digit = digitKey(e);
    if (wait) {
      const i = homes.findIndex((h) => h.key === home?.key);
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (k === "d") void removeNote();
      else if (k === "l") laterNote();
      else if (step) pickHome(homes[Math.max(0, Math.min(homes.length - 1, i + step))]);
      else if (digit) pickHome(homes[digit - 1]);
      else return;
      return e.preventDefault();
    }
    if (k === "t") kind = "task";
    else if (k === "i") kind = "idea";
    else if (k === "d") remove();
    else if (k === "l") later();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      place = Math.min(places.length - 1, place + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      place = Math.max(0, place - 1);
    } else if (digit) {
      const n = notes[digit - 1];
      if (n) {
        noteId = n.id;
        place = 0;
      }
    } else return;
    e.preventDefault();
  }
  function pickHome(h: Home | undefined) {
    if (!h) return;
    homeKey = h.key;
    naming = false;
  }
  // The main button's words follow the choice; they crossfade when it changes.
  let goText = $derived(
    wait
      ? t("Put it on {board}", { board: naming && newName.trim() ? newName.trim() : (home?.name ?? "…") })
      : naming && newName.trim()
      ? t("Put it in {name}", { name: newName.trim() })
      : at && at.parentId != null
        ? t("Put it under {name}", { name: at.target })
        : t("Put it in {name}", { name: chosen ? noteTitle(chosen) : "…" }),
  );
  // What the words are about (a new note being named, the line it goes under, the note picked):
  // a change of that crossfades; typing the new note's name just updates the words in place.
  let goKey = $derived(naming && newName.trim() ? "new" : wait ? `on:${home?.key}` : at && at.parentId != null ? `under:${at.parentId}` : `in:${chosen?.id ?? ""}`);
</script>

<svelte:window onkeydown={onKey} />

<!-- (The keyboard comes in, on the view itself: its letter keys work at once, Tab goes to the card.) -->
<div class="tidy" role="dialog" aria-label={t("Tidy the Inbox")} tabindex="-1" bind:this={tidyEl} transition:sheet|global={{ y: 8 }} use:quietOut use:modal={{ initial: "self" }}>
  <div class="top" data-drag-area={store.win.mode === "floating" || undefined}>
    <ViewHeader crumbs={[{ label: t("Tidy the Inbox") }]} big={24} fit onBack={onClose} {onClose}>
      <span class="count">{t("{a} of {b}", { a: Math.min(done + 1, total), b: total })}</span>
      <div class="bar" aria-hidden="true"><div style:width="{total ? (done / total) * 100 : 100}%"></div></div>
    </ViewHeader>
  </div>

  <span class="visually-hidden" aria-live="polite">{landed ? t("Landed in {title}", { title: landed.title }) : ""}</span>
  {#if landed}
    {#key landed.at}
      <div class="landed" aria-hidden="true"><span style:background={landed.dot}></span>{t("Landed in {title}", { title: landed.title })}</div>
    {/key}
  {/if}

  {#if item || wait}
    <div class="scroll">
      <div class="stack">
        {#if queue.length > 2}<div class="back b2" aria-hidden="true" transition:fadeQuick={{ duration: 220 }}></div>{/if}
        {#if queue.length > 1}<div class="back b1" aria-hidden="true" transition:fadeQuick={{ duration: 220 }}></div>{/if}
        {#key queue[0]}
          {#if wait}
            <!-- (In its card's colour, as on its board: NoteCard.) -->
            {@const ground = groundFor(wait, store.custom, look.dark)}
            <div class="front held" class:flying class:tinted={!!ground} style:--tint-ground={ground}>
              <div class="title">{#if signOfNote(wait.id)}{@const sign = signOfNote(wait.id)!}<span class="wsym"><ThingSign look={sign} /></span>{:else}<span class="wdot" style:background={swatchOf(wait, store.custom)[look.dark ? "dark" : "light"].dot} aria-hidden="true"></span>{/if}<h3>{noteTitle(wait)}</h3></div>
              {#if waitWords}<p class="written">{waitWords}</p>{/if}
              {#if store.picturesByNote.get(wait.id)?.length}
                <div class="pics">
                  {#each (store.picturesByNote.get(wait.id) ?? []).slice(0, 4) as p (p.id)}{@const src = store.thumbSrc(p)}{#if src === NOT_OURS}<span class="pic-ph"><Icon name="image" size={20} stroke={1.6} /></span>{:else}<img {src} alt="" loading="lazy" decoding="async" onerror={() => thumbs.failed(p)} />{/if}{/each}
                </div>
              {/if}
              <span class="age">{[waitHolds, ageText].filter(Boolean).join(" · ")}</span>
            </div>
          {:else if item}
          <div class="front" class:flying>
            <label class="visually-hidden" for="tidy-text">{t("The line")}</label>
            <textarea id="tidy-text" class:idea={kind === "idea"} bind:value={text} rows="2"></textarea>
            {#if linked}
              <!-- (The line's link, named as wherever a line shows alone; followed from its note.) -->
              <p class="linked-to">{#if linkLook}<ThingSign look={linkLook} />{/if}<span>{linkLook?.name || linked.name}</span></p>
            {/if}
            {#if item.link}<LinkCard link={item.link} wide />{/if}
            {#if item.file}<FileCard path={item.file} />{/if}
            {#if store.picturesByItem.get(item.id)?.length}
              <div class="pics">
                {#each store.picturesByItem.get(item.id) ?? [] as p (p.id)}{@const src = store.thumbSrc(p)}{#if src === NOT_OURS}<span class="pic-ph"><Icon name="image" size={20} stroke={1.6} /></span>{:else}<img {src} alt="" loading="lazy" decoding="async" onerror={() => thumbs.failed(p)} />{/if}{/each}
              </div>
            {/if}
            <span class="age">{ageText}</span>
          </div>
          {/if}
        {/key}
      </div>

      <div class="form">
        {#if wait}
          <div class="field">
            <div class="lab-row">
              <span class="lab" id="tidy-board">{t("On which board?")}</span>
              {#if homeHint}<span class="hint" transition:fadeQuick={{ duration: 180 }}>{t("Suggested: {note}, it mentions {word}", { note: homeHint.name, word: homeHint.word })}</span>{/if}
            </div>
            <div class="notes" role="group" aria-labelledby="tidy-board">
              {#each homes as h, k (h.key)}
                {@const on = home?.key === h.key && !naming}
                <button class="note board" class:on aria-pressed={on} onclick={() => pickHome(h)}>
                  {#if k < 9}<span class="num">{k + 1}</span>{/if}
                  <span class="bico"><Icon name={(h.board != null && signOfBoard(h.board)) || "board"} size={14} stroke={1.6} /></span>{#if h.up.length}<span class="up"><PathText parts={h.up} /></span>{/if}<span class="bname">{h.name}</span>
                </button>
              {/each}
              {#if naming}
                <!-- svelte-ignore a11y_autofocus (asked for by the press on it) -->
                <input class="new-name" autofocus in:fadeQuick={{ duration: 180 }} bind:value={newName} placeholder={t("Board name")} aria-label={t("Board name")} />
              {:else}
                <button class="note add" in:fadeQuick={{ duration: 180 }} onclick={() => (naming = true)}>+ {t("New board")}</button>
              {/if}
            </div>
          </div>
        {:else}
        <div class="field">
          <span class="lab">{t("It’s")}</span>
          <div class="kinds" role="radiogroup" use:roving aria-label={t("Kind")}>
            <button role="radio" aria-checked={kind === "task"} class:on={kind === "task"} onclick={() => (kind = "task")}
              ><span class="box" aria-hidden="true"></span>{t("A task")}<span class="key">T</span></button
            >
            <button role="radio" aria-checked={kind === "idea"} class:on={kind === "idea"} onclick={() => (kind = "idea")}><span class="it">{t("An idea")}</span><span class="key">I</span></button>
          </div>
        </div>

        {#if kind === "task"}
          <div class="field" transition:fold={{ gap: 20 }}>
            <label class="lab" for="tidy-when">{t("When?")} {#if noTime}<span class="soft bad" id="tidy-no-time" role="alert">{t("Dobo reads no time here: change it or clear it")}</span>{:else}<span class="soft">{t("optional · end with\u00a0! for a deadline")}</span>{/if}</label>
            <div class="when">
              <input id="tidy-when" class:bad={noTime} aria-invalid={noTime || undefined} bind:value={when} placeholder={t("tomorrow 10am, Friday 3pm…")} autocomplete="off" />
              {#if due?.due}<span class="chip" transition:widen={{ gap: 10 }}>{formatDueLong(due.due.getTime(), store.now)} · {due.deadline ? t("deadline") : t("reminds you")}</span>{/if}
            </div>
          </div>
        {/if}

        <div class="field">
          <div class="lab-row">
            <span class="lab">{t("Into which note?")}</span>
            {#if suggestion}<span class="hint" transition:fadeQuick={{ duration: 180 }}>{t("Suggested: {note}, it mentions {word}", { note: noteTitle(suggestion.note), word: suggestion.word })}</span>{/if}
          </div>
          <div class="notes">
            {#each groups as g, gi (g.key)}
              <!-- (With boards: each board's path over its notes.) -->
              {#if g.path.length}<span class="group" class:first={gi === 0}><PathText parts={g.path} /></span>{/if}
              {#each g.notes as n (n.id)}
                <!-- (The note's own paper; in dark mode its dark one, so the light ink stays readable on it.) -->
                {@const sw = swatchOf(n, store.custom)[look.dark ? "dark" : "light"]}
                {@const k = notes.indexOf(n)}
                <button class="note" class:on={noteId === n.id && !naming} aria-pressed={noteId === n.id && !naming} style:--tint={sw.bg} onclick={() => ((noteId = n.id), (naming = false), (place = 0))}>
                  {#if k < 9}<span class="num">{k + 1}</span>{/if}
                  <span class="ndot" style:background={sw.dot}></span>{noteTitle(n)}
                </button>
              {/each}
              {#if g.key === landing.key}{@render add()}{/if}
            {/each}
            {#if addAlone}
              {#if landing.path.length}<span class="group" class:first={!groups.length}><PathText parts={landing.path} /></span>{/if}
              {@render add()}
            {/if}
            {#snippet add()}
              {#if naming}
                <input class="new-name" in:fadeQuick={{ duration: 180 }} bind:value={newName} placeholder={t("New note’s name")} aria-label={t("New note’s name")} />
              {:else}
                <button class="note add" in:fadeQuick={{ duration: 180 }} onclick={() => (naming = true)}>+ {t("New note")}</button>
              {/if}
            {/snippet}
          </div>
        </div>

        {#if chosen && !naming && places.length > 1}
          <div class="field" transition:fold={{ gap: 20 }}>
            <span class="lab">{t("Where in {title}?", { title: noteTitle(chosen) })} <span class="soft">{t("Up / Down to choose")}</span></span>
            <div class="places" role="radiogroup" use:roving aria-label={t("Place in the note")}>
              {#each places as p, k (k)}
                <button role="radio" aria-checked={k === place} class:on={k === place} onclick={() => (place = k)}>
                  <span class="radio" aria-hidden="true"></span>
                  <span class="how">{p.how}</span>
                  <span class="target" class:serif={k > 0}>{p.target}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}
        {/if}
      </div>
    </div>

    <div class="foot" use:toastAbove>
      <button class="ghost" onclick={wait ? removeNote : remove}>{t("Delete")} <span class="key">D</span></button>
      <button class="ghost" onclick={wait ? laterNote : later} disabled={queue.length < 2}>{t("Keep for later")} <span class="key">L</span></button>
      <span class="grow"></span>
      <button class="go" onclick={wait ? putOn : putAway} disabled={wait ? naming && !newName.trim() : !chosen && !(naming && newName.trim())}>
        <span class="go-swap">
          {#key goKey}<span class="go-text" in:crumbIn out:crumbOut>{goText}</span>{/key}
        </span>
        <span class="key light">{keysText("Enter")}</span>
      </button>
    </div>
  {:else}
    <div class="clear" in:arrive={{ delay: 120, duration: 320, y: 8 }}>
      <span class="big">{t("Inbox clear.")}</span>
      <span class="soft">{t("Everything has a place. Nothing more to tidy.")}</span>
      <button class="go" onclick={onClose}>{t("Back to the board")}</button>
    </div>
  {/if}
</div>

<style>
  .tidy {
    position: absolute;
    inset: 0;
    z-index: 42;
    display: flex;
    flex-direction: column;
    background: var(--ground);
  }
  /* (The same box as Settings' and the Archive's header: Back, the title and × sit exactly
     where they do there, so nothing jumps from one view to the other.) */
  .top {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    padding: var(--s3) var(--s6);
  }
  .top > :global(.vh) {
    flex: 1;
  }
  .count {
    margin-left: 10px;
    font-size: var(--t-md);
    color: var(--muted);
    white-space: nowrap;
  }
  .bar {
    flex: 1;
    margin: 0 10px;
    height: 4px;
    border-radius: 2px;
    background: var(--edge);
    overflow: hidden;
  }
  .bar div {
    height: 100%;
    background: var(--ink);
    border-radius: 2px;
    transition: width 0.4s var(--ease-out);
  }
  .landed {
    position: absolute;
    right: 40px;
    top: 78px;
    z-index: 3;
    padding: 8px 12px;
    border-radius: var(--r-md);
    background: var(--card);
    border: 1px solid var(--line);
    font-size: var(--t-sm);
    box-shadow: var(--card-shadow);
    display: flex;
    align-items: center;
    gap: 6px;
    animation: landed 1.8s var(--ease-out) forwards;
    pointer-events: none;
  }
  .landed span {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  @keyframes landed {
    0% {
      opacity: 0;
      transform: translateY(6px) rotate(0deg);
    }
    15% {
      opacity: 1;
      transform: rotate(6deg);
    }
    75% {
      opacity: 0.8;
    }
    100% {
      opacity: 0;
      transform: rotate(6deg) translateY(-4px);
    }
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 18px 40px 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .stack {
    position: relative;
    width: min(600px, 100%);
  }
  .back {
    position: absolute;
    inset: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--card);
  }
  .b2 {
    transform: translate(10px, 12px) rotate(2.2deg);
    opacity: 0.6;
  }
  .b1 {
    transform: translate(-6px, 6px) rotate(-1.4deg);
    opacity: 0.85;
  }
  .front {
    position: relative;
    min-height: 150px;
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    padding: 22px 26px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow: 0 14px 32px rgba(60, 50, 30, 0.12);
    animation: deal 0.36s var(--ease-out);
    transition: transform 0.3s cubic-bezier(0.5, 0, 0.75, 0), opacity 0.3s;
  }
  @keyframes deal {
    from {
      transform: translate(-6px, 6px) rotate(-1.4deg);
    }
  }
  .front.tinted {
    --card: var(--tint-ground);
  }
  :global(:root:not([data-mode="dark"])) .front.tinted {
    --muted: var(--muted-tinted);
  }
  .front.flying {
    transform: translate(240px, -180px) rotate(9deg) scale(0.55);
    opacity: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .front,
    .tidy,
    .landed {
      animation: none;
      transition: none;
    }
  }
  textarea {
    width: 100%;
    border: 0;
    outline: 0;
    resize: none;
    background: transparent;
    font-family: var(--serif);
    font-size: 26px;
    font-weight: 500;
    line-height: 1.25;
    color: var(--ink);
    padding: 0;
    field-sizing: content;
    min-height: 34px;
  }
  textarea.idea {
    font-style: italic;
    font-weight: 400;
  }
  /* A waiting note's card: its name after its dot, its first words, read and not typed in. */
  .title {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }
  .wdot {
    flex: none;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    translate: 0 -2px;
  }
  /* (What it is: its symbol where the dot is, a little wider, as on its card.) */
  .wsym {
    flex: none;
    display: grid;
    margin: 0 -3px;
    translate: 0 -1px;
  }
  .title h3 {
    margin: 0;
    min-width: 0;
    font-family: var(--serif);
    font-size: 26px;
    font-weight: 500;
    line-height: 1.25;
    color: var(--ink);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }
  .held > :not(.title) {
    margin-left: 24px;
  }
  .written {
    margin-top: 0;
    margin-bottom: 0;
    font-size: var(--t-lg);
    line-height: 1.5;
    color: var(--soft);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
  }
  .note.board {
    max-width: 100%;
    font-weight: 500;
  }
  .note.board.on {
    background: var(--card);
    font-weight: 600;
  }
  .bico {
    flex: none;
    display: grid;
    color: var(--icon);
  }
  .bname {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .up {
    display: flex;
    min-width: 0;
    max-width: 120px;
    font-size: var(--t-xs);
    font-weight: 400;
    color: var(--muted);
  }
  .pics {
    display: flex;
    gap: 6px;
  }
  .pics img,
  .pics .pic-ph {
    width: 96px;
    height: 64px;
    object-fit: cover;
    border-radius: 6px;
  }
  .linked-to {
    display: flex;
    align-items: flex-start;
    gap: var(--s2);
    margin: 0;
    font-size: var(--t-base);
    font-weight: 500;
    line-height: 18px;
    color: var(--soft);
  }
  .linked-to span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .age {
    font-size: var(--t-md);
    color: var(--muted);
  }
  .form {
    width: min(600px, 100%);
    margin-top: 28px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .lab {
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--soft);
  }
  .lab .soft {
    font-weight: 400;
    color: var(--muted);
  }
  .lab-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--s3);
  }
  /* (The label stays on one line: a long suggestion beside it wraps, never the label.) */
  .lab-row > .lab {
    flex: none;
    white-space: nowrap;
  }
  .hint {
    min-width: 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-base);
    color: var(--muted);
    text-align: right;
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .kinds button {
    height: 52px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: var(--t-lg);
    color: var(--soft);
    cursor: pointer;
  }
  .kinds button.on {
    border: 2px solid var(--ink);
    color: var(--ink);
    font-weight: 600;
  }
  .kinds .box {
    width: 16px;
    height: 16px;
    border: 1.5px solid currentColor;
    border-radius: 4px;
  }
  .kinds .it {
    font-family: var(--serif);
    font-style: italic;
    font-size: 18px;
  }
  .key {
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--muted);
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    padding: 1px 6px;
  }
  .key.light {
    color: inherit;
    opacity: 0.7;
    border-color: rgba(255, 255, 255, 0.3);
  }
  .when {
    height: 44px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 var(--s2) 0 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
  }
  .when input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-lg);
    color: var(--ink);
  }
  .when input.bad,
  .soft.bad {
    color: var(--late-ink);
  }
  .chip {
    flex-shrink: 0;
    font-size: var(--t-sm);
    font-weight: 500;
    color: #7a4d00;
    background: #fbf1da;
    border-radius: 6px;
    padding: 3px 8px;
  }
  .notes {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
  .note {
    height: 38px;
    padding: 0 var(--s3);
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    display: flex;
    align-items: center;
    gap: var(--s2);
    font-size: var(--t-md);
    color: var(--ink);
    cursor: pointer;
  }
  /* A board's path over its notes: quiet, on its own line, close to the notes it names. */
  .group {
    flex: 0 0 100%;
    display: flex;
    min-width: 0;
    margin: var(--s2) 0 -2px 2px;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .group.first {
    margin-top: 0;
  }
  .note.on {
    border: 2px solid var(--ink);
    padding: 0 11px;
    background: var(--tint);
    font-weight: 600;
  }
  .note.add {
    border-style: dashed;
    border-color: var(--box);
    background: transparent;
    color: var(--soft);
  }
  .num {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .ndot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .new-name {
    height: 38px;
    padding: 0 var(--s3);
    border: 2px solid var(--ink);
    border-radius: 10px;
    background: var(--card);
    font: inherit;
    font-size: var(--t-md);
    color: var(--ink);
    outline: 0;
  }
  .places {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    background: var(--card);
  }
  .places button {
    min-height: 40px;
    padding: 6px 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: left;
    color: var(--ink);
    cursor: pointer;
  }
  .places button.on {
    background: var(--chip);
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  .radio {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    border: 1.5px solid var(--box);
    border-radius: 50%;
  }
  .on .radio {
    border: 5px solid var(--ink);
  }
  .how {
    flex-shrink: 0;
    font-size: var(--t-md);
    color: var(--soft);
  }
  .target {
    font-size: var(--t-base);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .target.serif {
    font-family: var(--serif);
    font-style: italic;
    font-size: 15px;
  }
  .foot {
    height: 76px;
    flex-shrink: 0;
    padding: 0 var(--s6);
    border-top: 1px solid var(--line);
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .grow {
    flex: 1;
  }
  .ghost {
    height: 44px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    display: flex;
    align-items: center;
    gap: var(--s2);
    font-size: var(--t-base);
    cursor: pointer;
  }
  .ghost {
    white-space: nowrap;
  }
  .go-swap {
    display: grid;
    grid-template-columns: minmax(0, max-content);
    min-width: 0;
  }
  .go-swap > .go-text {
    grid-area: 1 / 1;
  }
  .go-text {
    /* A long note name ends in "…"; the Enter key stays whole. */
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .go .key {
    flex-shrink: 0;
  }
  .ghost:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .go {
    height: 44px;
    max-width: 60%;
    padding: 0 20px;
    border: 0;
    border-radius: 10px;
    background: var(--ink);
    color: var(--card);
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: var(--t-base);
    font-weight: 600;
    cursor: pointer;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .go:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .clear {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--s3);
  }
  .clear .big {
    font-family: var(--serif);
    font-size: 30px;
    font-weight: 500;
  }
  .clear .soft {
    font-family: var(--serif);
    font-style: italic;
    font-size: 17px;
    color: var(--muted);
  }
  @container shell (max-width: 560px) {
    .scroll {
      padding: 14px 20px 20px;
    }
    /* Narrow: Delete and Keep for later share the first row, the main button has the whole
       second one (beside them its words were cut down to "R…"). */
    .foot {
      height: auto;
      flex-wrap: wrap;
      row-gap: var(--s2);
      padding: var(--s3) var(--s4);
    }
    .ghost {
      flex: 1 1 0;
      justify-content: center;
    }
    .ghost .key {
      display: none;
    }
    .grow {
      display: none;
    }
    .go {
      flex: 1 0 100%;
      max-width: none;
      justify-content: center;
    }
  }
  /* (It takes the keyboard itself when it opens: no ring round the whole view.) */
  .tidy:focus {
    outline: none;
  }
</style>
