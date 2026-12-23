<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The writing of a note pulled longer on the Wall, under its lines (7-wall): the same words as on its
  // page, drawn still, and only as many as fit: fifty long notes are fifty small drawings. There one
  // reads, ticks and follows links; a double-click writes in it, right there (WallWriter, 7-write).
  // Drawn in the card itself (NoteCard's), as its last part, in the room its lines leave.
  import "../../lib/writing/page.css";
  import { untrack } from "svelte";
  import WallWriter, { type WriterHands } from "./WallWriter.svelte";
  import { setUpWriting } from "../page/writingSetup";
  import { knowPictures } from "../page/pictures";
  import { desk, parsePage, type DeskView } from "../../lib/desk.svelte";
  import { clicked, fitting } from "../../lib/wallWriting";
  import { drawAgain, refreshPieces, render, safeHref, startLists, stopLists, type PageDoc } from "../../lib/writing";
  import { followThing } from "../../lib/links.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { store, type WritingSpell } from "../../lib/store.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";

  let {
    note,
    w,
    h,
    live,
    at,
    zoom,
    onWrite,
    onHands,
    onDone,
    onAsk,
  }: {
    note: number;
    /** The note's width and height (world px): its words never need more room. */
    w: number;
    h: number;
    /** Being written in, from where it was double-clicked (the window's px). */
    live: boolean;
    at: { x: number; y: number } | null;
    zoom: number;
    onWrite: (at: { x: number; y: number }) => void;
    onHands: (hands: WriterHands | null) => void;
    onDone: (esc: boolean) => void;
    onAsk: (q: { title: string; body: string; yes: string; no: string }) => Promise<boolean | null>;
  } = $props();

  // ---- Its words, as the desk has them ----
  /** (Null: not read yet. "": nothing written.) */
  let text = $state.raw<string | null>(null);
  let failed = $state<string | null>(null);
  const of = untrack(() => ({ note }));
  const view: DeskView = {
    where: "wall",
    draw: (words) => {
      failed = null;
      text = words;
    },
    take: () => null,
    rest: () => {},
  };
  $effect(() => {
    setUpWriting();
    let gone = false;
    const { page, leave } = desk.show(of, view);
    void page
      .then(async (words) => {
        await knowPictures(parsePage(words)).catch(() => {});
        // (Drawn already by a save answered meanwhile: that is the later.)
        if (!gone) text ??= words;
      })
      .catch((e: unknown) => void (gone || (failed = String(e))));
    return () => {
      gone = true;
      void leave();
    };
  });
  let newer = $derived(!!desk.pageOf(of)?.newer);

  // ---- Only what fits, drawn ----
  /** (As the note is pulled, more of it at a time, never at each step.) */
  let tall = $derived(Math.ceil(h / 240) * 240);
  let doc = $derived<PageDoc | null>(text == null ? null : parsePage(text));
  let empty = $derived(!!doc && isEmpty(doc));
  /** Written in, its still words wait as they were. */
  let part = $derived.by((was?: { doc: PageDoc; cut: boolean } | null) => (live && was ? was : doc && fitting(doc, w - 60, tall)));
  function isEmpty(d: PageDoc): boolean {
    const c = d.content;
    return !Array.isArray(c) || !c.length || (c.length === 1 && c[0]?.type === "paragraph" && !c[0].content?.length);
  }
  let words = $state<HTMLElement>();
  $effect(() => {
    void i18n.lang;
    const el = words;
    if (!el) return;
    // (A list drawn stays, put back in its place, and follows its things by itself.)
    drawAgain(el, part ? render(part.doc) : "");
    if (part) startLists(el, part.doc);
  });
  $effect(() => {
    const el = words;
    return () => void (el && stopLists(el));
  });
  // (What its links name, as that is now.)
  $effect(() => {
    void part;
    if (words) refreshPieces(words);
  });

  // ---- The room it has: its words fade out when there are more ----
  let box = $state<HTMLElement>();
  let room = $state.raw({ w: 0, h: 0 });
  let full = $state(0);
  $effect(() => {
    if (!box || !words) return;
    const seen = new ResizeObserver((es) => {
      for (const e of es) {
        if (e.target === words) full = e.contentRect.height;
        else room = { w: e.contentRect.width, h: e.contentRect.height };
      }
      // (How tall its lines are: the big check of a note all done stays over them.)
      const mine = box?.parentElement;
      mine?.closest<HTMLElement>(".card")?.style.setProperty("--lines-h", `${mine.offsetTop}px`);
    });
    seen.observe(box);
    seen.observe(words);
    return () => seen.disconnect();
  });
  let over = $derived(!!part && room.h > 0 && (part.cut || full > room.h + 1));
  let up = $state(false);
  let scrolled = $state(false);
  $effect(() => {
    if (live) return;
    untrack(() => {
      // (Written in further down: its beginning comes back softly, never at one go.)
      if (up && scrolled && !matchMedia("(prefers-reduced-motion: reduce)").matches) words?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
      up = scrolled = false;
    });
  });

  // ---- Read, ticked, followed without opening it ----
  const PIECES = ".box, .arrow, a, .file, .bookmark, .thing[role=link]";
  let from: { x: number; y: number } | null = null;
  function press(e: PointerEvent) {
    from = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  }
  function keepWords(e: MouseEvent) {
    // (A press on a tick, or the second of a double-click, selects no words.)
    if (e.button === 0 && (e.detail > 1 || (e.target as Element).closest(".box, .arrow"))) e.preventDefault();
  }
  function click(e: MouseEvent) {
    const p = from;
    from = null;
    const el = e.target as HTMLElement;
    if (el.closest("a")) e.preventDefault();
    if (wallUi.tool !== "select" || !p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 4) return;
    const piece = el.closest<HTMLElement>(PIECES);
    if (!piece) {
      // ("Write here…" asks for it: one click.)
      if (empty && !newer && e.detail === 1) onWrite({ x: e.clientX, y: e.clientY });
      return;
    }
    if (piece.matches(".box, .arrow")) return void change((piece.parentElement as HTMLElement).dataset.id ?? "", piece.matches(".box") ? "tick" : "toggle");
    if (e.detail > 1) return;
    if (piece.matches(".thing")) return void (piece.dataset.to && followThing(piece.dataset.to));
    const href = safeHref(piece.matches("a") ? piece.getAttribute("href") : piece.dataset.href);
    if (href) return void store.backend.openUrl(href).catch((err) => say(t("Couldn’t open the link: {error}", { error: String(err) })));
    if (piece.matches(".file")) void openFile(piece);
  }
  /** With a tool in hand, a press on a list's line is the tool's, as on the words'. (By the keys, its line has the
   * keyboard: it opens.) */
  function tooled(e: MouseEvent) {
    if (wallUi.tool === "select" || !e.detail || !(e.target as Element).closest(".list-block")) return;
    e.preventDefault();
    e.stopPropagation();
  }
  async function openFile(f: HTMLElement) {
    try {
      if (f.dataset.file) await store.backend.pageFileOpen(f.dataset.file, f.querySelector(".name")?.textContent ?? "");
      else if (f.dataset.path) await store.backend.openPath(f.dataset.path);
    } catch (e) {
      // (A computer never allowed yet: asked on the page, where its card opens it.)
      const said = String(e);
      say(said.startsWith("ask-host:") ? t("Open the page to allow files from {host}", { host: said.slice("ask-host:".length) }) : said);
    }
  }
  const say = (line: string) => store.showToast(() => line, undefined, 6000);
  /** One tick, one step of Undo. (A toggle folded is none, as in the writing.) */
  function change(id: string, what: "tick" | "toggle") {
    // (Its step at its place in the list of Undo from now.)
    return store.writingPlaced((writingStep, here) => changed(id, what, writingStep, here));
  }
  async function changed(id: string, what: "tick" | "toggle", writingStep: (spell: WritingSpell) => void, here: () => void) {
    let before = "";
    let after = "";
    const a = await desk
      .edit(of, (d) => {
        before = JSON.stringify(d);
        const next = clicked(d, id, what);
        after = next ? JSON.stringify(next) : "";
        return next;
      }, here)
      ?.catch((e: unknown) => ({ ok: false as const, why: String(e) }));
    if (!a || !after) return;
    if (!a.ok && a.why === "newer") return say(t("Written by a newer Dobo. You can read it here; update Dobo to write in it."));
    if (!a.ok) return say(t("Couldn’t save the page: {error}", { error: a.why }));
    if (what === "tick") writingStep({ note, before, after });
  }
  function twice(e: MouseEvent) {
    e.stopPropagation();
    if (live || newer || wallUi.tool !== "select" || (e.target as Element).closest(PIECES)) return;
    window.getSelection()?.removeAllRanges();
    onWrite({ x: e.clientX, y: e.clientY });
  }

  /** Moved into the card, after its lines (it is taken out of it as it goes). */
  function inCard(node: HTMLElement) {
    node.closest(".near")?.querySelector(":scope > .card")?.append(node);
    return { destroy: () => node.remove() };
  }
</script>

<div class="hold">
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (by the keys: Enter on the note, or O: its page) -->
  <div class="wall-writing" class:over={over && !live} class:live use:inCard onpointerdown={press} onmousedown={live ? undefined : keepWords} onclickcapture={tooled} onclick={live ? undefined : click} ondblclick={live ? undefined : twice}>
    <div class="box-room" data-spot="wall" class:empty={empty && !up} bind:this={box} style:--ph={JSON.stringify(t("Write here…"))}>
      <div class="writing ProseMirror" class:away={up} bind:this={words}></div>
      {#if failed}<p class="failed">{t("Couldn’t read the page: {error}", { error: failed })}</p>{/if}
    </div>
    {#if live && room.w > 0}
      <WallWriter {note} {at} {zoom} w={room.w} h={room.h} bind:up bind:scrolled {onHands} {onDone} {onAsk} />
    {/if}
  </div>
</div>

<style>
  .hold {
    display: contents;
  }
  /* The room its lines leave it, its words under the note's title. */
  .wall-writing {
    position: relative;
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 6px 18px 24px 42px;
    border-radius: 0 0 11px 11px;
    cursor: text;
  }
  .box-room {
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
  }
  /* (More than fits: its last words fade out, on any paper.) */
  .over > .box-room {
    mask-image: linear-gradient(to top, transparent, #000 44px);
  }
  .away {
    visibility: hidden;
  }
  .empty > :global(.writing > p:only-child::before) {
    content: var(--ph);
    float: left;
    height: 0;
    color: var(--muted);
    pointer-events: none;
  }
  .failed {
    margin: 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
</style>
