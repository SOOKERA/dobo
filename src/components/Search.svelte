<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Jump to / search (Find board): notes, tasks and ideas, in all spaces or this one.
  // Up/Down move, Enter jumps to the note and makes it glow, Esc closes. Over a Wall, a note of its
  // space that isn't on it yet can be put on it ("Put on this wall": its small button, Alt+Enter):
  // back at its old spot there, else in the view's middle (the Wall W1c). Words and zone names on
  // a wall are found too ("On the wall · Chenby Co"): Enter opens that wall, which goes to them,
  // and they glow (W2a). Words in the writing of a page ("In the writing", 12-search: the note's
  // dot and name, the words around what was found, marked, its path), by beginnings of words:
  // Enter opens the page at that block. What's put away (in the Archive or the Trash) is one
  // folded line under the rest, for names, lines and writing together ("2 in the Archive · 1 in
  // the Trash"): Enter unfolds it, and Enter on a name or a line shows it there; on words in a
  // page's writing, it opens that page to read at their block (D10: Restore or Put back on its bar).
  // A board and its card are one result, with the board's square; put away, its card in the Archive.
  // A note waiting in the Inbox says so, and its page opens. A line with a link is found by its
  // link's name too (lineWords.ts), a book by what its details say ("Author · Frank Herbert").
  import { composing } from "../lib/compose";
  import { tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import ViewHeader from "./ViewHeader.svelte";
  import { fadeQuick, pop, reduced, veil } from "../lib/motion";
  import { store } from "../lib/store.svelte";
  import { normalize } from "../lib/capture";
  import { pushLayer } from "../lib/layers";
  import { modal } from "../lib/modal";
  import { quietOut } from "../lib/shield";
  import { isWindowDrag } from "../lib/windrag";
  import { groundFor, swatchOf } from "../lib/palette";
  import { look } from "../lib/look.svelte";
  import type { Item, Note } from "../lib/types";
  import { keysText, t } from "../lib/i18n.svelte";
  import { noteTitle } from "../lib/names";
  import { childrenOf, pathParts, sameName } from "../lib/places";
  import { notePath } from "../lib/links.svelte";
  import { lineWords } from "../lib/lineWords";
  import { boardAround, showAwayBoard } from "../lib/awayCards.svelte";
  import { holdsWords, placeKey } from "../lib/placeNav";
  import PathText from "./places/PathText.svelte";
  import ThingSign from "./page/ThingSign.svelte";
  import BoardSign from "./places/BoardSign.svelte";
  import { signOfNote } from "../lib/kindSigns.svelte";
  import { scopeBrief } from "../lib/scopeFit";
  import { wall } from "../lib/wall.svelte";
  import { wallUi } from "../lib/wallUi.svelte";
  import { putOnWall, showThing, wallName } from "../lib/wallTrip.svelte";
  import { wallHits, wordsStyle } from "../lib/wallLoose";
  import { openAtWords } from "../lib/things.svelte";
  import { awayCounts, awayWords, detailOf, enterGoes, nearFirst, oneEach, snippetParts, toldApart, type Away } from "../lib/searchWriting";
  import type { WritingHit } from "../lib/types";

  let { onClose }: { onClose: () => void } = $props();

  let q = $state("");
  let scope = $state<"all" | "this">("all");
  let sel = $state(0);
  let input: HTMLInputElement;

  $effect(() => pushLayer(onClose));

  interface Hit {
    key: string;
    kind: "note" | "task" | "idea" | "board" | "folder" | "words" | "zone" | "writing" | "away";
    text: string;
    /** Where it is (a path, quiet: its folders give way first), then the rest after a "·". */
    path: string[];
    /** Its note is on a board (not its space's main board): narrow, the path alone shows. */
    boarded?: boolean;
    where: string;
    dot: string;
    /** A note's card colour (`Note.ground`), behind its dot. */
    ground?: string | null;
    /** A note's (its own, or the note a line is in); a board's or folder's own id. */
    noteId: number;
    done: boolean;
    /** The note that can be put on the Wall showing (one of its space, not on it yet; a board's: its
     * card). */
    put?: number;
    /** On no board (it waits in the Inbox, or is a board's own): its page opens. */
    page?: boolean;
    /** Words or a zone on a wall: its row, and its wall's board key. Words' kind, drawn as on
     * their wall: a heading in the serif, an aside in the italic. */
    row?: string;
    look?: "heading" | "aside";
    wall?: string;
    /** Words found in its writing: the words around them, those found marked, and the block. */
    snippet?: { text: string; mark: boolean }[];
    block?: string;
    /** Put away: in the Archive or the Trash (shown there by Enter). */
    away?: Away;
  }

  const names = { work: "Work", personal: "Personal" } as const;
  /** The Wall under Search (its board's key), if one shows. */
  const wallHere = untrack(() => (wallUi.shows ? wallUi.on : null));

  const ownNote = (place: number): Note | undefined => store.noteOfBoard(place);
  const mayPut = (n: Note | undefined): number | undefined => (n && wallHere && wall.mayPut(wallHere, n) ? n.id : undefined);

  /** A note's counts, as the Archive's cards say them: only what it has ("3 to do", "2 ideas"),
   * "Empty" when it has neither. */
  function noteCounts(open: number, ideas: number, tasks: number): string {
    const parts = [tasks ? t("{n} to do", { n: open }) : "", ideas ? t("{n} ideas", { n: ideas }) : ""].filter(Boolean);
    return parts.length ? parts.join(" · ") : t("Empty");
  }

  function inScope(n: Note | undefined): n is Note {
    if (!n || n.archived) return false;
    return scope === "all" || store.view === "all" || n.space === store.view;
  }
  /** Put away (in the Archive or the Trash), of the spaces searched. */
  function awayInScope(n: Note | undefined): n is Note {
    if (!n?.archived || store.isDropped(n.id)) return false;
    return scope === "all" || store.view === "all" || n.space === store.view;
  }

  // Words in the writing: asked of the index once typing pauses (two letters at least: beginnings
  // of words), and again when the index was rebuilt. An answer for words since changed is let go.
  let found = $state.raw<WritingHit[]>([]);
  let asking = 0;
  $effect(() => {
    const w = q.trim();
    void store.searchReady;
    const n = ++asking;
    if ([...w].length < 2) return void (found = []);
    const id = setTimeout(async () => {
      const hits = await store.searchWriting(w, 40);
      if (n === asking) found = hits;
    }, 90);
    return () => clearTimeout(id);
  });
  const noteById = $derived(new Map(store.notes.map((n) => [n.id, n] as const)));
  /** What's put away unfolded under its line (folded again as the words change). */
  let unfolded = $state(false);

  /** A note's board as a path ("Work › Clients › Acme › Website"; on its main board, "Work"; waiting in
   * the Inbox, "Work › Inbox"). */
  const pathOfNote = (n: Note): string[] => (store.inboxIds.has(n.id) ? pathParts(store.places, null, n.space) : notePath(n));
  /** A board's own note: what is found in it is the board's, its card and its board one result. */
  const boardOf = (n: Note) => store.boardOfNote(n);
  const atHome = (n: Note) => store.whereOf(n).at === "home";
  const onNoBoard = (n: Note) => !store.inboxIds.has(n.id) && ["inbox", "home"].includes(store.whereOf(n).at);
  /** Its card colour, behind its dot (the Inbox has none). */
  const groundHere = (n: Note) => (store.inboxIds.has(n.id) ? null : groundFor(n, store.custom, look.dark));
  const named = (n: Note, w: string) => normalize(n.title).includes(w) || normalize(noteTitle(n)).includes(w);
  /** How wide Search is: narrow (docked), a quote starts a few words before what was found. */
  let findW = $state(0);
  /** The words found round a hit in the writing; in a detail, its name first ("Author · Frank Herbert"). */
  function foundIn(h: WritingHit): Pick<Hit, "snippet" | "block"> {
    const snippet = snippetParts(h.snippet, h.marks);
    const field = detailOf(h.block);
    if (field == null) return { snippet, block: h.block };
    const name = store.fields.find((f) => f.id === field)?.name;
    return { snippet: name ? [{ text: `${name} · `, mark: false }, ...snippet] : snippet };
  }

  let groups = $derived.by(() => {
    const w = normalize(q);
    if (!w) return [] as { label: string; hits: Hit[] }[];
    // (The Inbox has no colour of its own: a quiet grey.)
    const dotOf = (n: Note) => (store.inboxIds.has(n.id) ? "var(--box)" : swatchOf(n, store.custom).light.dot);
    // Boards and folders by their name, each with the folders above it (a main board's name is its
    // space's: never one of these).
    const places: Hit[] = store.places
      .filter((p) => store.shown.has(p.id) && (scope === "all" || store.view === "all" || p.space === store.view) && (normalize(p.name).includes(w) || (p.kind === "board" && !!ownNote(p.id) && named(ownNote(p.id)!, w))))
      .sort((a, b) => Number(!normalize(a.name).startsWith(w)) - Number(!normalize(b.name).startsWith(w)) || Number(a.space !== store.space) - Number(b.space !== store.space))
      .slice(0, 4)
      .map((p) => {
        const up = pathParts(store.places, p.parent_id, p.space);
        const count = store.boardCounts.get(placeKey(p.id)) ?? 0;
        const inside = p.kind === "folder" ? childrenOf(store.places, p.space, p.id).filter((c) => store.shown.has(c.id)) : [];
        const where = p.kind === "board" ? (count ? t("{n} notes", { n: count }) : t("no notes")) : holdsWords(inside.filter((c) => c.kind === "board").length, inside.filter((c) => c.kind === "folder").length);
        return { key: `p${p.id}`, kind: p.kind === "board" ? "board" : "folder", text: p.name, path: up, boarded: store.begun && up.length > 1, where, dot: "", noteId: p.id, done: false, put: p.kind === "board" ? mayPut(ownNote(p.id)) : undefined };
      });
    const notes: Hit[] = store.notes
      // (One that is a board is found as that board, above.)
      .filter((n) => inScope(n) && named(n, w) && !boardOf(n))
      .slice(0, 6)
      .map((n) => {
        const its = store.itemsByNote.get(n.id) ?? [];
        const tasks = its.filter((i) => i.kind === "task");
        const open = tasks.filter((i) => i.done_at == null).length;
        const ideas = its.filter((i) => i.kind === "idea").length;
        return { key: `n${n.id}`, kind: "note", text: noteTitle(n), path: pathOfNote(n), boarded: pathOfNote(n).length > 1, where: noteCounts(open, ideas, tasks.length), dot: dotOf(n), ground: groundHere(n), noteId: n.id, done: false, put: mayPut(n), page: onNoBoard(n) };
      });
    const lines = (kind: "task" | "idea") =>
      store.items
        .filter((i: Item) => i.kind === kind && normalize(lineWords(i)).includes(w))
        .map((i) => ({ i, n: store.notes.find((n) => n.id === i.note_id) }))
        .filter((x): x is { i: Item; n: Note } => inScope(x.n))
        .sort((a, b) => Number(a.i.done_at != null) - Number(b.i.done_at != null))
        .slice(0, 8)
        .map(({ i, n }): Hit => {
          // (Its note's board when it isn't its space's main board; its space when another, as
          // before boards.)
          const path = pathOfNote(n);
          const other = store.view === "all" || n.space !== store.view;
          return {
            key: `i${i.id}`,
            kind,
            text: lineWords(i),
            path: path.length > 1 ? (other ? path : path.slice(1)) : other ? [t(names[n.space])] : [],
            boarded: path.length > 1,
            // (A board's own line: its board's name ends the path already.)
            where: atHome(n) ? "" : noteTitle(n),
            dot: dotOf(n),
            noteId: n.id,
            done: i.done_at != null,
            page: onNoBoard(n),
          };
        });
    // Words and zone names on a wall (its board there, in scope), headings and zones first.
    const marks: Hit[] = wallHits(wall.items, w, normalize, (r) => {
      const space = wall.spaceOf(r.board);
      return !!space && (scope === "all" || store.view === "all" || space === store.view);
    }).map(({ row, text }) => ({
      key: `w${row.id}`,
      kind: row.kind === "zone" ? "zone" : "words",
      text,
      path: [],
      where: t("On the wall · {board}", { board: wallName(row.board) }),
      dot: "",
      noteId: 0,
      done: false,
      row: row.id,
      wall: row.board,
      look: row.kind !== "words" ? undefined : ({ heading: "heading", note: "aside", plain: undefined } as const)[wordsStyle(row.style).kind],
    }));
    // A note's page, its words found (one row a note, never the Inbox's: it has no page).
    const writing = (h: WritingHit, n: Note): Hit => ({
      key: `g${n.id}`,
      kind: "writing",
      text: noteTitle(n),
      // (A board's page: where the board is.)
      path: boardOf(n) ? pathParts(store.places, boardOf(n)!.parent_id, n.space) : notePath(n),
      where: "",
      dot: boardOf(n) ? "" : dotOf(n),
      ground: boardOf(n) ? null : groundHere(n),
      noteId: n.id,
      done: false,
      ...foundIn(h),
    });
    const pages = oneEach(found)
      .map((h) => ({ h, n: noteById.get(h.note) }))
      .filter((x): x is { h: WritingHit; n: Note } => inScope(x.n) && !store.inboxIds.has(x.n.id))
      .slice(0, 6)
      .map(({ h, n }) => writing(h, n));
    return [
      { label: t("Boards").toLocaleUpperCase(), hits: places },
      { label: t("Jump to note").toLocaleUpperCase(), hits: notes },
      { label: t("Tasks").toLocaleUpperCase(), hits: lines("task") },
      { label: t("Ideas").toLocaleUpperCase(), hits: lines("idea") },
      { label: t("In the writing").toLocaleUpperCase(), hits: pages },
      { label: t("On the wall").toLocaleUpperCase(), hits: marks },
    ].flatMap((g) => (g.hits.length ? [{ ...g, hits: toldApart(g.hits) }] : []));
  });

  /** The notes that are boards put away. */
  const ownAway = $derived(new Set(store.awayBoards.flatMap((b) => (b.note ? [b.note.id] : []))));
  /** What's put away and found, by name, by a line or in the writing: the Archive's first, then
   * the Trash's, each said where it is. */
  let away = $derived.by((): Hit[] => {
    const w = normalize(q);
    if (!w) return [];
    const placeWords = (a: Away) => (a === "trash" ? t("Trash") : t("Archive"));
    const dotOf = (n: Note) => (ownAway.has(n.id) ? "" : swatchOf(n, store.custom).light.dot);
    // (One that left with its board says which: "Archive › Spring catalogue".)
    const whereAway = (n: Note): Pick<Hit, "path" | "where"> => {
      const place = placeWords(store.awayOf(n.id));
      const board = ownAway.has(n.id) ? undefined : boardAround(n.id);
      return board ? { path: [place, board.place.name], where: "" } : { path: [], where: place };
    };
    // (A whole board put away, its own note in it: one result, shown by the card it has there.)
    const boards: Hit[] = store.awayBoards
      .filter((b) => (scope === "all" || store.view === "all" || b.place.space === store.view) && (normalize(b.place.name).includes(w) || (!!b.note && named(b.note, w))))
      .slice(0, 4)
      .map((b) => ({ key: `ab${b.place.id}`, kind: "board", text: b.place.name, path: [], where: placeWords(b.how), dot: "", noteId: b.place.id, done: false, away: b.how }));
    const names: Hit[] = store.notes
      .filter((n) => awayInScope(n) && named(n, w) && !ownAway.has(n.id))
      .slice(0, 6)
      .map((n) => ({ key: `an${n.id}`, kind: "note", text: noteTitle(n), ...whereAway(n), dot: dotOf(n), ground: groundHere(n), noteId: n.id, done: false, away: store.awayOf(n.id) }));
    // (Two of one name: where each was, before where it is now.)
    for (const h of names) {
      const n = noteById.get(h.noteId);
      if (n && !h.path.length && names.some((x) => x !== h && sameName(x.text, h.text))) h.path = notePath(n);
    }
    const lined: Hit[] = store.items
      .filter((i: Item) => (i.kind === "task" || i.kind === "idea") && normalize(lineWords(i)).includes(w))
      .map((i) => ({ i, n: noteById.get(i.note_id) }))
      .filter((x): x is { i: Item; n: Note } => awayInScope(x.n))
      .slice(0, 8)
      .map(({ i, n }) => ({ key: `ai${i.id}`, kind: i.kind as "task" | "idea", text: lineWords(i), path: whereAway(n).path.length ? whereAway(n).path : [placeWords(store.awayOf(n.id))], boarded: true, where: noteTitle(n), dot: dotOf(n), noteId: n.id, done: i.done_at != null, away: store.awayOf(n.id) }));
    const written: Hit[] = oneEach(found)
      .map((h) => ({ h, n: noteById.get(h.note) }))
      .filter((x): x is { h: WritingHit; n: Note } => awayInScope(x.n))
      .slice(0, 6)
      .map(({ h, n }) => ({ key: `ag${n.id}`, kind: "writing", text: noteTitle(n), ...whereAway(n), dot: dotOf(n), ground: ownAway.has(n.id) ? null : groundHere(n), noteId: n.id, done: false, ...foundIn(h), away: store.awayOf(n.id) }));
    const all = [...boards, ...names, ...lined, ...written];
    return [...all.filter((h) => h.away === "archive"), ...all.filter((h) => h.away === "trash")];
  });
  /** The folded line, while something put away was found. */
  let fold = $derived<Hit | null>(away.length ? { key: "away", kind: "away", text: awayWords(awayCounts(away.map((h) => h.away ?? ""))), path: [], where: "", dot: "", noteId: 0, done: false } : null);
  let flat = $derived([...groups.flatMap((g) => g.hits), ...(fold ? [fold] : []), ...(fold && unfolded ? away : [])]);

  /** "This space" whenever the title stays whole beside it; its short name ("Here" / « Ici », the
   * full one as its tooltip) only when it doesn't. Decided from the title's own width and both
   * names' (the one not shown is laid out unseen), the same answer whichever shows: nothing flips.
   * The button is named by the words it shows. (Owner call, app audit fixes board-places L1.) */
  let brief = $state(false);
  function fitScope(node: HTMLElement, _words: string) {
    const check = () => {
      const title = node.querySelector<HTMLElement>("nav .crumb.now");
      const room = node.querySelector<HTMLElement>(".where");
      const full = node.querySelector<HTMLElement>(".seg .full");
      const short = node.querySelector<HTMLElement>(".seg .brief");
      if (!title || !room || !full || !short) return;
      brief = scopeBrief(title.scrollWidth, room.clientWidth, full.offsetWidth, short.offsetWidth, untrack(() => brief));
    };
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    ro?.observe(node);
    const where = node.querySelector(".where");
    if (where) ro?.observe(where);
    check();
    // (Other words, the language switched: looked at again once they are laid out.)
    let soon = 0;
    return {
      update: () => void (soon ||= requestAnimationFrame(() => ((soon = 0), node.isConnected && check()))),
      destroy: () => (ro?.disconnect(), cancelAnimationFrame(soon)),
    };
  }

  $effect(() => {
    void q;
    void scope;
    sel = 0;
    unfolded = false;
  });

  /** Text with the match marked (accents and case ignored when possible). */
  function parts(text: string): [string, string, string] {
    const lower = text.toLowerCase();
    const needle = q.trim().toLowerCase();
    let i = needle ? lower.indexOf(needle) : -1;
    if (i < 0 && needle) {
      const plain = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      const n2 = needle.normalize("NFD").replace(/\p{M}/gu, "");
      i = plain.indexOf(n2);
      if (i >= 0 && plain.length === text.length) return [text.slice(0, i), text.slice(i, i + n2.length), text.slice(i + n2.length)];
      return [text, "", ""];
    }
    return i < 0 ? [text, "", ""] : [text.slice(0, i), text.slice(i, i + needle.length), text.slice(i + needle.length)];
  }

  /** Jumped: the keyboard goes onto the board, on what was found (its Up / Down go on from there),
   * not back to what had it before. */
  let jumped = false;
  function jump(h: Hit | undefined) {
    if (!h) return;
    // (The folded line unfolds, or folds again: Search stays.)
    const goes = enterGoes(h);
    if (goes === "fold") {
      unfolded = !unfolded;
      if (unfolded) void showFold();
      return;
    }
    jumped = true;
    onClose();
    // (Words in a page's writing: the page opens at their block; read only when put away.)
    if (goes === "page") {
      (document.activeElement as HTMLElement | null)?.blur();
      openAtWords(h.noteId, h.block);
      return;
    }
    // (A name or a line put away: the Archive or the Trash opens, on it.)
    if (goes === "archive" || goes === "trash") {
      (document.activeElement as HTMLElement | null)?.blur();
      const board = h.kind === "board" ? store.awayBoards.find((b) => b.place.id === h.noteId) : undefined;
      if (board) return showAwayBoard(board);
      store.openArchive("board", goes, h.noteId);
      return;
    }
    // (Words or a zone on a wall: that wall opens, goes to it, and it glows.)
    if (h.row && h.wall) {
      (document.activeElement as HTMLElement | null)?.blur();
      showThing(h.wall, h.row);
      return;
    }
    // (A board or a folder: it opens, in its space.)
    if (h.kind === "board" || h.kind === "folder") {
      void store.goToPlace(h.noteId);
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    // (On no board: its page opens.)
    if (h.page) {
      (document.activeElement as HTMLElement | null)?.blur();
      store.focusNote(h.noteId);
      return;
    }
    store.focusNote(h.noteId);
    const line = h.kind === "note" ? null : Number(h.key.slice(1));
    // (The line goes into the glow too, as the Calendar's "Show on its board" does: every aim of
    // the jump centres the line, not the whole note. Breakage fix round, board M1.)
    if (line != null && store.glow?.id === h.noteId) store.glow = { ...store.glow, line };
    // (A line in a folded note: the note opens to show it.)
    const n = store.notes.find((x) => x.id === h.noteId);
    if (line != null && n?.folded && !store.inboxIds.has(n.id)) void store.setFolded(n, false);
    store.focus = { note: h.noteId, item: line };
    (document.activeElement as HTMLElement | null)?.blur();
  }

  /** "Put on this wall": the note on the Wall under Search, which closes; there it glows. */
  function put(h: Hit | undefined) {
    if (h?.put == null || !wallHere) return;
    jumped = true;
    onClose();
    (document.activeElement as HTMLElement | null)?.blur();
    void putOnWall(wallHere, h.put);
  }

  /** What Enter does on the result selected, said in the foot. */
  function footEnter(h: Hit | undefined): string {
    const goes = h ? enterGoes(h) : "board";
    if (goes === "fold") return t("Enter shows them");
    if (goes === "page" || (goes === "board" && h?.page)) return t("Enter opens its page");
    if (goes === "trash" || goes === "archive") return goes === "trash" ? t("Enter shows it in the Trash") : t("Enter shows it in the Archive");
    return h?.kind === "board" || h?.kind === "folder" ? t("Enter opens it") : t("Enter jumps to it and makes it glow");
  }

  // For screen readers: how many were found, once typing pauses.
  let count = $state("");
  $effect(() => {
    const n = flat.length;
    const said = q.trim() ? t("{n} results", { n }) : "";
    const id = setTimeout(() => (count = said), 500);
    return () => clearTimeout(id);
  });

  function onKey(e: KeyboardEvent) {
    // (A key that finishes a composed character, a dead key's accent or an IME's word, isn't ours.)
    if (composing(e)) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      byKey = true;
      sel = Math.min(flat.length - 1, sel + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      byKey = true;
      sel = Math.max(0, sel - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.altKey) put(flat[sel]);
      else jump(flat[sel]);
    }
  }

  // The selection is one soft block that glides from line to line (fast), instead of jumping.
  let resultsEl = $state<HTMLDivElement>();
  let hl = $state<{ y: number; h: number; glide: boolean } | null>(null);
  let byKey = false;
  /** Unfolded at the end of a long list, what's put away comes into sight, its line at the top. */
  async function showFold() {
    await tick();
    const line = resultsEl?.querySelector<HTMLElement>(".hit.away");
    if (line && resultsEl) resultsEl.scrollTo({ top: line.offsetTop - 8, behavior: reduced() ? "auto" : "smooth" });
  }
  $effect(() => {
    void sel;
    void flat;
    const el = resultsEl?.querySelector<HTMLElement>(".hit.sel");
    if (!el) return void (hl = null);
    const had = untrack(() => !!hl);
    // (Moved by the keyboard, it stays in sight in a list longer than its room.)
    if (byKey) el.scrollIntoView({ block: "nearest" });
    byKey = false;
    hl = { y: el.offsetTop, h: el.offsetHeight, glide: had && !reduced() };
    // The window resized, a line wrapped differently: the block follows at once (no glide).
    const ro = new ResizeObserver(() => {
      if (!el.isConnected) return;
      const y = el.offsetTop;
      const h = el.offsetHeight;
      const now = untrack(() => hl);
      if (now && (now.y !== y || now.h !== h)) hl = { y, h, glide: false };
    });
    ro.observe(el);
    if (resultsEl) ro.observe(resultsEl);
    return () => ro.disconnect();
  });
</script>

<!-- (Floating, a press on the veil over the top bar moves the window and keeps the search open.
     A right-click closes it too, as its menu would open: nothing's menu under it opens then.
     Fading out, it is out of reach as every leaving view is: a press is swallowed, the wheel
     goes on to the board (`quietOut`; break fix, covers L1).) -->
<div class="veil" aria-hidden="true" data-drag-through onpointerdown={(e) => e.button !== 2 && !isWindowDrag(e) && onClose()} oncontextmenu={(e) => (e.preventDefault(), onClose())} transition:veil|global use:quietOut></div>
<div class="find" role="dialog" aria-modal="true" aria-label={t("Search")} transition:pop|global={{ y: -8, scale: 0.99, duration: 260 }} use:quietOut use:modal={{ initial: "#find", restore: () => !jumped }} bind:clientWidth={findW}>
  <div class="head" use:fitScope={t("Search") + t("This space") + t("Here (search scope)")}>
    <ViewHeader crumbs={[{ label: t("Search") }]} big={20} onBack={onClose} {onClose}>
      <div class="seg" class:brief role="group" aria-label={t("Search in")}>
        <button class:on={scope === "all"} aria-pressed={scope === "all"} onclick={() => (scope = "all")}>{t("All spaces")}</button>
        <!-- (Its short name only when the title couldn't stay whole beside the full one: fitScope.
             Named by the words it shows; the other ones are laid out unseen, never read.) -->
        <button class:on={scope === "this"} aria-pressed={scope === "this"} data-tip={brief ? t("This space") : null} onclick={() => (scope = "this")} disabled={store.view === "all"}
          ><span class="full">{t("This space")}</span><span class="brief">{t("Here (search scope)")}</span></button
        >
      </div>
    </ViewHeader>
  </div>
  <div class="top">
    <Icon name="search" />
    <label for="find" class="visually-hidden">{t("Jump to a note or find a line")}</label>
    <input
      id="find"
      bind:this={input}
      bind:value={q}
      onkeydown={onKey}
      placeholder={t("Find a note, a task, an idea")}
      autocomplete="off"
      spellcheck="false"
      role="combobox"
      aria-expanded={flat.length > 0}
      aria-controls="find-results"
      aria-autocomplete="list"
      aria-activedescendant={flat[sel] ? `hit-${flat[sel].key}` : undefined}
    />
    <span class="visually-hidden" aria-live="polite">{count}</span>
  </div>

  <div class="results" id="find-results" role="listbox" aria-label={t("Results")} bind:this={resultsEl}>
    {#if hl}<span class="hl" class:glide={hl.glide} style:transform="translateY({hl.y}px)" style:height="{hl.h}px" aria-hidden="true" transition:fadeQuick={{ duration: 120 }}></span>{/if}
    {#if q.trim() && !flat.length}
      <p class="none" in:fadeQuick={{ delay: 60, duration: 180 }}>{t("Nothing matches “{q}”.", { q: q.trim() })}</p>
    {/if}
    {#each groups as g (g.label)}
      <div class="label" role="presentation" in:fadeQuick={{ duration: 140 }}>{g.label}</div>
      {#each g.hits as h (h.key)}
        {@render row(h)}
      {/each}
    {/each}
    {#if fold}
      <!-- (What's put away: one folded line under the rest, its results under it once unfolded.) -->
      {#if groups.length}<div class="away-line" role="presentation" in:fadeQuick={{ duration: 140 }}></div>{/if}
      {@render row(fold)}
      {#if unfolded}
        {#each away as h (h.key)}
          {@render row(h)}
        {/each}
      {/if}
    {/if}
  </div>

  {#snippet row(h: Hit)}
    {@const k = flat.indexOf(h)}
    {@const [a, b, c] = parts(h.text)}
    <!-- (Options of the search field: Up / Down move through them, the keyboard stays in the field.
         Over a Wall, a note it can take has "Put on this wall" beside it, on the line selected.) -->
    <div class="row">
      <button
        class="hit {h.kind}"
        id="hit-{h.key}"
        role="option"
        aria-selected={k === sel}
        tabindex="-1"
        in:fadeQuick={{ duration: 140 }}
        class:sel={k === sel}
        class:done={h.done}
        class:heading={h.look === "heading"}
        class:aside={h.look === "aside"}
        class:put-away={!!h.away}
        onclick={() => jump(h)}
        onpointermove={() => (sel = k)}
      >
        {#if h.kind === "board" || h.kind === "folder"}
          <span class="pico" aria-hidden="true">{#if h.kind === "board"}<BoardSign place={h.noteId} />{:else}<Icon name={h.kind} size={16} stroke={1.7} />{/if}</span>
        {:else if h.kind === "words" || h.kind === "zone"}
          <span class="pico" aria-hidden="true"><Icon name={h.kind} size={15} stroke={1.7} /></span>
        {:else if h.kind === "away"}
          <span class="pico chev" class:open={unfolded} aria-hidden="true"><Icon name="chev-right" size={14} stroke={1.8} /></span>
        {:else if h.kind === "writing" && !h.dot}
          {@const board = store.boardOfNote({ id: h.noteId })}
          <span class="pico" aria-hidden="true">{#if board}<BoardSign place={board.id} />{:else}<Icon name="board" size={16} stroke={1.6} />{/if}</span>
        {:else if h.kind === "note" || h.kind === "writing"}
          {@const sign = signOfNote(h.noteId)}
          <span class="nchip" class:tinted={!!h.ground} class:signed={!!sign} style:background={h.ground}>{#if sign}<span class="symbol"><ThingSign look={sign} /></span>{:else}<span class="ndot" style:background={h.dot}></span>{/if}</span>
        {:else if h.kind === "task"}
          <span class="box"></span>
        {:else}
          <span class="dash"></span>
        {/if}
        {#if h.kind === "writing"}
          <span class="text"
            ><span class="name">{h.text}</span><span class="snip">{#each (findW > 0 && findW < 560 ? nearFirst(h.snippet ?? [], 18) : (h.snippet ?? [])) as part, i (i)}{#if part.mark}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</span></span
          >
        {:else if h.kind === "away"}
          <span class="text"><Icon name="archive" size={15} stroke={1.7} /><span>{h.text}</span></span>
        {:else}
          <span class="text">{a}<mark>{b}</mark>{c}</span>
        {/if}
        {#if h.kind !== "away"}
          <span class="where" class:boarded={h.boarded}>
            {#if (h.kind === "task" || h.kind === "idea") && h.dot}<span class="wdot" style:background={h.dot}></span>{/if}{#if h.path.length}<span class="wtext"
                ><span class="wpath"><PathText parts={h.path} /></span>{#if h.where}<span class="wdiv" aria-hidden="true">{" · "}</span><span class="wrest">{h.where}</span>{/if}</span
              >{:else}{h.where}{/if}
          </span>
        {/if}
        {#if k === sel}<span class="enter" in:fadeQuick={{ duration: 120 }}>{keysText("Enter")}</span>{/if}
      </button>
      {#if h.put != null && k === sel}
        <button class="put" tabindex="-1" aria-label={t("Put on this wall")} data-tip={t("Put on this wall")} data-tip-keys="Alt+Enter" onclick={() => put(h)} onpointermove={() => (sel = k)} in:fadeQuick={{ duration: 120 }}
          ><Icon name="wall" size={14} /><span class="put-words">{t("Put on this wall")}</span></button
        >
      {/if}
    </div>
  {/snippet}

  <div class="foot">
    <span>{flat[sel]?.put != null ? t("Alt+Enter puts it on this wall") : t("Up / Down to move")}</span>
    <span>{footEnter(flat[sel])}</span>
    <span>{t("Esc closes")}</span>
    <span class="push">{t("Open with")} <b>{keysText(store.shortcuts.search)}</b> {t("or")} <b>/</b> {t("on the board")}</span>
  </div>
</div>

<style>
  .veil {
    position: absolute;
    inset: 0;
    z-index: 44;
    background: color-mix(in srgb, var(--ground) 55%, transparent);
  }
  .find {
    position: absolute;
    /* (920 px at most, in the middle: wider, a line and the note it's in are too far apart to read
       as one.) */
    left: max(var(--s6), calc((100% - 920px) / 2));
    right: max(var(--s6), calc((100% - 920px) / 2));
    top: var(--head-h, 60px);
    z-index: 45;
    /* (Sized from its own top, whatever the header's height (two rows, narrow): it always ends
       24 px above the window's edge, its foot whole.) */
    max-height: calc(100% - var(--head-h, 60px) - var(--s6));
    display: flex;
    flex-direction: column;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: 0 24px 60px rgba(40, 32, 20, 0.18), 0 4px 12px rgba(40, 32, 20, 0.08);
    overflow: hidden;
    transform-origin: 50% 0;
    container: find / inline-size;
  }
  .head {
    flex-shrink: 0;
    padding: var(--s2) var(--s3) 0 var(--s5);
    color: var(--ink);
  }
  .top {
    height: 52px;
    flex-shrink: 0;
    padding: 0 var(--s4) 0 var(--s5);
    display: flex;
    align-items: center;
    gap: var(--s3);
    border-bottom: 1px solid var(--line);
    color: var(--ink);
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: 18px;
    color: var(--ink);
  }
  input::placeholder {
    color: var(--muted);
  }
  .seg {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--r-md);
    background: var(--chip);
    flex-shrink: 0;
  }
  .seg button {
    height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    font-size: var(--t-sm);
    color: var(--soft);
    cursor: pointer;
  }
  /* "This space" by its short name only when the title couldn't stay whole beside it (« Rechercher »
     in the smallest window): fitScope. The name not shown is laid out unseen (its width known,
     never read out, no room taken). */
  .seg button {
    position: relative;
    white-space: nowrap;
  }
  .seg .brief,
  .seg.brief .full {
    position: absolute;
    left: 0;
    visibility: hidden;
  }
  .seg.brief .brief {
    position: static;
    visibility: inherit;
  }
  .seg button.on {
    background: var(--card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  .seg button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .results {
    position: relative;
    overflow-y: auto;
    padding: var(--s2) var(--s2) var(--s1);
  }
  .none {
    margin: var(--s4) var(--s3);
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    color: var(--muted);
  }
  .label {
    padding: 10px var(--s3) 4px;
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--muted);
    letter-spacing: 0.03em;
  }
  .hit {
    width: 100%;
    min-height: 40px;
    padding: var(--s2) var(--s3);
    border: 0;
    border-radius: 9px;
    background: transparent;
    display: flex;
    align-items: center;
    gap: var(--s3);
    text-align: left;
    color: var(--ink);
    cursor: pointer;
  }
  .hl {
    position: absolute;
    left: var(--s2);
    right: var(--s2);
    top: 0;
    border-radius: 9px;
    background: var(--chip);
    pointer-events: none;
  }
  .hl.glide {
    transition: transform 0.14s var(--ease-out), height 0.14s var(--ease-out);
  }
  .hit {
    position: relative;
  }
  /* (A hit and, over a Wall, its "Put on this wall" beside it: never positioned, so the hits still
     place the selection from the list's top.) */
  .row {
    display: flex;
    align-items: center;
    gap: var(--s1);
  }
  .row .hit {
    flex: 1;
    min-width: 0;
  }
  .put {
    position: relative;
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    margin-right: var(--s1);
    padding: 0 10px 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--soft);
    font-size: var(--t-sm);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      color 0.15s,
      border-color 0.15s;
  }
  .put:hover {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .hit.note {
    min-height: 44px;
  }
  /* (Its dot, on a little card of its card colour when it has one.) */
  .nchip {
    display: grid;
    place-items: center;
    width: 18px;
    height: 20px;
    margin: 0 -4px;
    flex-shrink: 0;
    border-radius: 5px;
  }
  .nchip.tinted {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 8%, transparent);
  }
  /* (Round the symbol of what it is, a little wider: its colour shows on every side.) */
  .nchip.tinted.signed {
    width: 24px;
    height: 24px;
    margin: 0 -7px;
    border-radius: 7px;
  }
  .ndot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .box {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    border: 1.5px solid var(--box);
    border-radius: 4px;
  }
  .dash {
    width: 14px;
    height: 1.5px;
    flex-shrink: 0;
    background: var(--box);
  }
  /* Its words keep at least 7em of the row (half of it at most): where it is gives way first, so
     a name such as « Photographies » stays whole in the smallest window; only a word longer than
     that (a link) breaks. */
  .text {
    flex: 1;
    min-width: min(7em, 50%);
    font-size: var(--t-base);
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
  .note .text {
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
  }
  .idea .text {
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
  }
  /* (A zone's name and a heading in the serif, an aside in the italic, as on their wall. Audit
     L5.) */
  .zone .text,
  .heading .text {
    font-family: var(--serif);
    font-size: 16px;
    font-weight: 600;
  }
  .aside .text {
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
  }
  .done .text {
    color: var(--done-ink);
    text-decoration: line-through;
  }
  mark {
    background: rgba(233, 196, 106, 0.55);
    color: inherit;
    border-radius: 3px;
  }
  /* (A softer amber on the dark card, and a done line's match in readable ink.) */
  :global(:root[data-mode="dark"]) mark {
    background: rgba(233, 196, 106, 0.28);
  }
  .done mark {
    color: var(--soft);
  }
  .where {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--t-sm);
    color: var(--muted);
    white-space: nowrap;
    flex-shrink: 1;
    min-width: 0;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* Where it is: its folders give way first, then the counts (or a line's note), its board last.
     (The " · " keeps its spaces, as in a row written whole.) */
  .wtext {
    display: flex;
    min-width: 0;
  }
  .wpath {
    flex: 0 1 auto;
    min-width: 2.5em;
    display: flex;
  }
  .wdiv {
    flex: none;
    white-space: pre;
  }
  .wrest {
    flex: 0 6 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* A board's or a folder's icon, in a line's room (its name lines up with theirs). */
  /* (Round the place of a plain note's dot: the names line up.) */
  .symbol {
    display: grid;
  }
  .pico {
    width: 14px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    color: var(--soft);
  }
  .board .text,
  .folder .text {
    font-weight: 500;
  }
  /* Words in a page's writing (12-search): its note's name, then the words around what was found
     on a quieter line under it; the dot and the path centred beside the two. */
  .hit.writing {
    min-height: 52px;
  }
  /* (Its dot in a line's room, so its name starts where the lines' words do, as in 12-search.) */
  .writing .nchip {
    margin: 0 -2px;
  }
  .writing .nchip.tinted.signed {
    margin: 0 -5px;
  }
  .writing .text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  .writing .name {
    font-weight: 600;
    line-height: 1.35;
  }
  .writing .snip {
    font-size: var(--t-sm);
    line-height: 1.45;
    color: var(--soft);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .writing .snip mark {
    color: var(--ink);
  }
  /* What's put away: one folded line under a quiet rule, its chevron in the dots' column, turning
     as it unfolds. */
  .away-line {
    height: 1px;
    margin: var(--s2) var(--s3) var(--s1);
    background: var(--line);
  }
  .hit.away .text {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    color: var(--soft);
    font-size: var(--t-base);
  }
  .chev :global(svg) {
    transition: transform 0.2s var(--ease-out);
  }
  .chev.open :global(svg) {
    transform: rotate(90deg);
  }
  .wdot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .enter {
    flex-shrink: 0;
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--soft);
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    padding: 1px 6px;
  }
  .foot {
    height: 44px;
    flex-shrink: 0;
    padding: 0 var(--s5);
    border-top: 1px solid var(--line);
    display: flex;
    align-items: center;
    gap: 18px;
    font-size: var(--t-sm);
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
  }
  .push {
    margin-left: auto;
  }
  .foot b {
    color: var(--soft);
    font-weight: 600;
  }
  @container shell (max-width: 640px) {
    .foot span:not(.push) {
      display: none;
    }
    /* (Narrow: "Put on this wall" is its icon, its words in its tip.) */
    .put-words {
      display: none;
    }
    .put {
      width: 30px;
      padding: 0;
      justify-content: center;
    }
    /* (Narrow, a note on a board, or a line in one, says where it is: not its counts, not its note.) */
    .where.boarded .wdiv,
    .where.boarded .wrest {
      display: none;
    }
  }
  /* (The smallest window: a note says its space alone, its name whole beside it; a cut " · 2…"
     said nothing.) */
  @container shell (max-width: 400px) {
    .note .wdiv,
    .note .wrest {
      display: none;
    }
  }
  /* Docked narrow: the title stays whole (« Rechercher » too); the choice of spaces and the
     margins give a little room instead. */
  @container shell (max-width: 460px) {
    .head {
      padding-left: var(--s4);
      padding-right: var(--s2);
    }
    .head :global(.vh) {
      --big: 18px !important;
    }
    .seg button {
      padding: 0 7px;
    }
  }
</style>
