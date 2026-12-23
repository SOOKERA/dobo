<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  /** What the small bar over a note being written in asks of its writing. */
  export interface WriterHands {
    /** The writing's element, once its editor is there. */
    el: () => HTMLElement | null;
    /** Bold, italic, a title, a list, a link (false: not from here). */
    run: (what: "bold" | "italic" | "title" | "list" | "link") => boolean;
    /** Whether it can make a title or a list. */
    blocks: boolean;
    /** Whether a list or a menu of the writing is open: the bar steps aside. */
    readonly menu: boolean;
  }
</script>

<script lang="ts">
  // A note of the Wall being written in, right there: the very writing of its page (WritingHost, with
  // its "/" and "@" menus, its bar over selected words), over the still words it takes the place of,
  // nothing moving. Its words, its Undo and its saving are the desk's (page/pageWriting.svelte.ts), as
  // the page view's and the sheet's are: while it is written in here, every other view of it is still.
  //
  // It sits in the world, so in the camera's scale; but its menus and bars are placed and drawn in
  // the window's own pixels. So the room round its words undoes that scale (`1 / zoom`) and the words
  // alone take it again: the menus show at 100 %, just where they belong, at any zoom.
  import { untrack } from "svelte";
  import WritingHost from "../page/WritingHost.svelte";
  import { PageWriting } from "../page/pageWriting.svelte";
  import { desk } from "../../lib/desk.svelte";
  import { ahead } from "../../lib/typedAhead.svelte";
  import { emptyPage } from "../../lib/writing";
  import { store } from "../../lib/store.svelte";
  import { openCard } from "../../lib/things.svelte";
  import { t } from "../../lib/i18n.svelte";

  let {
    note,
    at,
    zoom,
    w,
    h,
    up = $bindable(false),
    scrolled = $bindable(false),
    onHands,
    onDone,
    onAsk,
  }: {
    note: number;
    /** Where it was double-clicked (the window's px); null: from the keys, or a note seen from far. */
    at: { x: number; y: number } | null;
    /** The camera's zoom. */
    zoom: number;
    /** The room its words have (world px), as the still words had it. */
    w: number;
    h: number;
    /** Its words are drawn: the still ones give way. */
    up?: boolean;
    /** Scrolled past its beginning. */
    scrolled?: boolean;
    onHands: (hands: WriterHands | null) => void;
    /** It is over: Esc (`esc`), or its page is written in elsewhere now. */
    onDone: (esc: boolean) => void;
    onAsk: (q: { title: string; body: string; yes: string; no: string }) => Promise<boolean | null>;
  } = $props();

  let host = $state<ReturnType<typeof WritingHost>>();
  /** (The writing's own way to run what the bar asks; without it, by its keys.) */
  const runs = () => (host as { run?: (what: string) => boolean } | undefined)?.run;
  let root = $state<HTMLElement>();
  const of = untrack(() => ({ note }));
  const writing = new PageWriting(
    () => of,
    "wall",
    () => host,
  );
  $effect(() => {
    const leave = untrack(() => writing.open());
    return () => void leave();
  });
  const el = () => root?.querySelector<HTMLElement>(".writing") ?? null;

  /** The room round the words in the window's px, the words in the world's. (By hand, never through a
   * variable they would all inherit: a zoom while it is written in would work every word out again.) */
  function scaled() {
    const words = el();
    const wrap = words?.parentElement;
    if (!words || !wrap) return;
    // (The menus and the bar have room for their words, however narrow the note is.)
    Object.assign(wrap.style, { transform: `scale(${1 / zoom})`, width: `${Math.max(w * zoom + 140, 330)}px` });
    Object.assign(words.style, { transform: `scale(${zoom})`, width: `${w}px`, height: `${h}px` });
  }
  $effect(() => {
    if (!host) return;
    scaled();
  });

  /** Longer than its room, its words fade at the edge they go past. */
  function edges() {
    const s = el();
    if (!s) return;
    const top = s.scrollTop > 1;
    const bottom = s.scrollTop + s.clientHeight < s.scrollHeight - 1;
    s.style.maskImage = top || bottom ? `linear-gradient(to bottom, ${top ? "transparent, #000 14px" : "#000"}, ${bottom ? "#000 calc(100% - 14px), transparent" : "#000"})` : "";
    scrolled = top;
  }
  $effect(() => {
    const words = host && el();
    if (!words) return;
    const seen = new ResizeObserver(edges);
    // (Its last line typed past the room, or its room changed.)
    const typed = new MutationObserver(edges);
    seen.observe(words);
    typed.observe(words, { childList: true, characterData: true, subtree: true });
    words.addEventListener("scroll", edges, { passive: true });
    return () => {
      seen.disconnect();
      typed.disconnect();
      words.removeEventListener("scroll", edges);
    };
  });

  /** Its menus and its bar stay in the Wall's view: never past its sides (a note near the edge, a
   * docked window), nor under the dock or the board's bar. (They know only the window's room.) */
  let menuUp = $state(false);
  /** The stage's top the board's bar fades over (as WallView's). */
  const BAR_TOP = 30;
  function inSight(menu: HTMLElement) {
    const wrap = menu.parentElement;
    const stage = wrap?.closest("[data-wall]");
    if (!wrap || !stage || !menu.offsetWidth) return;
    const w = wrap.getBoundingClientRect();
    const r = stage.getBoundingClientRect();
    const dock = stage.querySelector(".wall-dock")?.getBoundingClientRect();
    const x = w.left + menu.offsetLeft;
    const dx = Math.max(r.left + 8 - x, Math.min(0, r.right - 8 - x - menu.offsetWidth));
    const head = r.top + BAR_TOP;
    const floor = (dock?.height ? dock.top : r.bottom) - 8;
    let dy = 0;
    const sel = window.getSelection();
    const line = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
    if (menu.matches("[role=listbox]") && line?.height) {
      // (Under its line when it fits there, else on the side with more room, scrolling in itself.)
      const under = floor - line.bottom - 6;
      const over = line.top - 6 - head;
      const whole = Math.min(menu.scrollHeight + 2, 360);
      const below = whole <= under || under >= over;
      const most = `${Math.round(Math.max(96, below ? under : over))}px`;
      if (menu.style.getPropertyValue("max-height") !== most || !menu.style.getPropertyPriority("max-height")) menu.style.setProperty("max-height", most, "important");
      dy = (below ? line.bottom + 6 : line.top - 6 - menu.offsetHeight) - (w.top + menu.offsetTop);
    } else {
      const y = w.top + menu.offsetTop;
      dy = Math.max(head - y, Math.min(0, floor - y - menu.offsetHeight));
    }
    const to = dx || dy ? `${Math.round(dx)}px ${Math.round(dy)}px` : "";
    if (menu.style.translate !== to) menu.style.translate = to;
  }
  $effect(() => {
    const wrap = host && el()?.parentElement;
    if (!wrap) return;
    // (The note's own bar at its foot steps aside too.)
    const slot = wrap.closest("[data-wall-note]");
    const open = () => slot?.toggleAttribute("data-list", (menuUp = !!wrap.querySelector(":scope > :is([role=listbox], [role=menu])")));
    const isMenu = (n: Node): n is HTMLElement => n instanceof HTMLElement && n.matches("[role=listbox], [role=menu], [role=toolbar], .as-card");
    // (Before they are painted; again as their line moves, or they have more or fewer rows.)
    const sizes = new ResizeObserver((es) => es.forEach((e) => inSight(e.target as HTMLElement)));
    const moves = new MutationObserver((ms) => new Set(ms.map((m) => m.target as HTMLElement)).forEach(inSight));
    const comes = new MutationObserver((ms) => {
      for (const m of ms) {
        for (const n of m.removedNodes) if (isMenu(n)) sizes.unobserve(n);
        for (const n of m.addedNodes) {
          if (!isMenu(n)) continue;
          inSight(n);
          sizes.observe(n);
          moves.observe(n, { attributes: true, attributeFilter: ["style"] });
        }
      }
      open();
    });
    comes.observe(wrap, { childList: true });
    return () => {
      [sizes, moves, comes].forEach((o) => o.disconnect());
      slot?.removeAttribute("data-list");
    };
  });

  // Its words there, the press that asked for it goes to them: the editor comes with the caret on the
  // letter aimed at, in the same words, in the same place.
  let pressed = false;
  $effect(() => {
    if (!host || pressed) return;
    pressed = true;
    up = true;
    // (The keyboard and the caret a frame after the words themselves.)
    const soon = requestAnimationFrame(press);
    return () => cancelAnimationFrame(soon);
  });
  function press() {
    const words = el();
    if (!words) return;
    const p = at ? aimed(words, at) : start(words);
    // (Never the caret of what is typed meanwhile.)
    if (!ahead.on) window.getSelection()?.removeAllRanges();
    const o = { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0, pointerId: 1, pointerType: "mouse" };
    words.dispatchEvent(new PointerEvent("pointerdown", { ...o, buttons: 1 }));
    words.dispatchEvent(new PointerEvent("pointerup", o));
  }
  /** The very start of the words. */
  function start(words: HTMLElement) {
    const r = words.firstElementChild?.getBoundingClientRect() ?? words.getBoundingClientRect();
    return { x: r.left + 1, y: r.top + Math.min(r.height / 2, 10 * zoom) };
  }
  /** Where a press lands: under the last words, at the end of them. */
  function aimed(words: HTMLElement, p: { x: number; y: number }) {
    const last = words.lastElementChild?.getBoundingClientRect();
    return last && p.y > last.bottom ? { x: last.right - 2, y: last.bottom - 6 * zoom } : p;
  }

  // Given to another view (the page opened over the Wall), or never this one's (a newer Dobo's page).
  let mine = false;
  $effect(() => {
    const where = writing.page?.writing;
    if (where === "wall") mine = true;
    else if (mine) untrack(() => onDone(false));
  });
  // What was typed and isn't in the page waits under "Not saved" on it: said, with the way there.
  const unsavedAtFirst = untrack(() => writing.unsaved.length);
  let saidUnsaved = false;
  $effect(() => {
    if (writing.unsaved.length <= unsavedAtFirst || saidUnsaved) return;
    saidUnsaved = true;
    untrack(() => store.showToast(() => t("This page changed elsewhere. What you typed is on it, under “Not saved”"), { label: () => t("Open"), run: () => openCard(note, "wall", "page") }, 9000));
  });
  $effect(() => {
    const tr = writing.page?.trouble;
    if (!tr) return;
    untrack(() => store.showToast(() => (tr.why === "too-big" ? t("This page is too big to save. Move some of it to another note.") : tr.why === "error" ? t("Couldn’t save the page: {error}", { error: tr.error }) : t("Couldn’t save the page: {error}", { error: tr.why })), undefined, 8000));
  });

  // ---- The small bar's buttons ----
  const key = (k: string) => {
    const words = el();
    if (!words) return false;
    return !words.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: `Key${k.toUpperCase()}`, ctrlKey: true, bubbles: true, cancelable: true }));
  };
  $effect(() => {
    if (!host) return;
    const own = runs();
    const hands: WriterHands = {
      el,
      blocks: !!own,
      get menu() {
        return menuUp;
      },
      run: (what) => {
        if (own) return own(what);
        return what === "bold" ? key("b") : what === "italic" ? key("i") : what === "link" ? key("k") : false;
      },
    };
    untrack(() => onHands(hands));
    return () => onHands(null);
  });
</script>

<div class="writer" bind:this={root} data-wall-writer>
  {#if writing.ready}
    <WritingHost
      bind:this={host}
      {note}
      doc={untrack(() => (desk.textOf(of) ? writing.doc() : emptyPage()))}
      readOnly={false}
      settled
      still
      {...writing.props}
      onEscape={() => onDone(true)}
      onNotice={(words) => store.showToast(() => words, undefined, 6000)}
      {onAsk}
    />
  {/if}
</div>

<style>
  /* (No place of its own: just where the still words begin.) */
  .writer {
    position: absolute;
    z-index: 2;
  }
  /* (Its words and its menus are what is pressed: never the room they share, wider than the note.) */
  .writer :global(.page-writing) {
    transform-origin: 0 0;
    min-height: 0;
    pointer-events: none;
    --plus-room: 28px;
  }
  .writer :global(.page-writing > *) {
    pointer-events: auto;
  }
  /* (Its scroll bar takes no room, or its words would wrap anew.) */
  .writer :global(.page-writing > .writing) {
    box-sizing: border-box;
    min-height: 0;
    padding-bottom: 0;
    transform-origin: 0 0;
    overflow: hidden auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
  }
  /* (Laid out in the very frame they are made: the press that opened it is aimed at them.) */
  .writer :global(.page-writing > .writing > *) {
    content-visibility: visible !important;
  }
</style>
