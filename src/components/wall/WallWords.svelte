<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // Words on the Wall (W2a): a heading (serif), an aside (italic serif) or plain (sans), S, M or L,
  // at their spot (world px), as wide as they are given (their lines wrap; none given: as wide as
  // what is written, to 640, then they wrap), as tall as what is written. A press moves them (a
  // click selects them, Shift adds); a double-click types in them again, the caret where it was
  // clicked. Typed in (`editing`), their own box takes the keys: Enter ends a heading, Shift+Enter
  // is a new line (Enter too in an aside or plain words), Ctrl+Enter and Esc end any, and so does
  // a click away. WallView decides what an end does (wall.svelte.ts `endWords`).
  import WallSelection from "./WallSelection.svelte";
  import { wallUi } from "../../lib/wallUi.svelte";
  import { t } from "../../lib/i18n.svelte";
  import { WORDS_AUTO_MAX, typingEnds, wordsFont, wordsStyle } from "../../lib/wallLoose";
  import type { Point } from "../../lib/wallGeo";
  import type { Action } from "svelte/action";

  let {
    id,
    x,
    y,
    w,
    text,
    style,
    z,
    selected = false,
    editing = false,
    caret = null,
    floor = 0,
    zoom,
    edge,
    track,
    onGrab,
    onEdit,
    onEnd,
    onTyping,
    onWidth,
    onMenu,
  }: {
    /** Its row's id ("" for new words not written yet). */
    id: string;
    x: number;
    y: number;
    /** Its width (world px); 0: as wide as what is written. */
    w: number;
    text: string;
    style: Record<string, unknown>;
    /** Its place in the stack (with the notes). */
    z: number;
    selected?: boolean;
    /** Typed in now. */
    editing?: boolean;
    /** Where the caret goes as typing starts (the window's px; null: at the end, all selected
     * when there are words). */
    caret?: Point | null;
    /** Far away (under 50 %): a heading's letters never under this (world px: the far cards'
     * title size, so it reads at 25 % as they do); asides and plain words keep theirs (W4). */
    floor?: number;
    zoom: number;
    /** The band round it that moves it too (world px: 6 on screen). */
    edge: number;
    track: Action<HTMLElement, string>;
    onGrab: (e: PointerEvent) => void;
    onEdit: (at: Point | null) => void;
    /** Typing ended, with what is written now. */
    onEnd: (text: string) => void;
    /** Typing started: how it is ended from outside (the Wall going), written as it is. */
    onTyping?: (end: () => void) => void;
    onWidth: (e: PointerEvent, side: "left" | "right") => void;
    onMenu: (e: MouseEvent) => void;
  } = $props();

  let s = $derived(wordsStyle(style));
  let font = $derived(wordsFont(s, floor));

  /** The box typed in: what is written put in once, the caret placed, the keyboard taken; the
   * keys that end it, a click away, and the Wall going with it end it, once (wallLoose
   * `typingEnds`: never lost, audit H1). */
  function editable(node: HTMLElement) {
    node.textContent = text;
    node.focus({ preventScroll: true });
    const sel = window.getSelection();
    const range = document.createRange();
    const at = caret ? (document.caretRangeFromPoint?.(caret.x, caret.y) ?? null) : null;
    if (at && node.contains(at.startContainer)) range.setStart(at.startContainer, at.startOffset);
    else if (text && !caret) range.selectNodeContents(node);
    else {
      range.selectNodeContents(node);
      range.collapse(false);
    }
    sel?.removeAllRanges();
    sel?.addRange(range);
    const typing = typingEnds(node, {
      kind: () => s.kind,
      read: () => written(node).replace(/\n$/, ""),
      onEnd: (t) => onEnd(t),
      windowHasFocus: () => document.hasFocus(),
    });
    onTyping?.(typing.end);
    return typing;
  }
  /** What is written in the box, its lines as typed (laid out: as shown; taken off the page
   * already: its line breaks read from its nodes). */
  function written(node: HTMLElement): string {
    if (node.isConnected) return node.innerText;
    let out = "";
    const walk = (n: Node) => {
      for (const c of n.childNodes) {
        if (c.nodeType === Node.TEXT_NODE) out += c.textContent ?? "";
        else if (c.nodeName === "BR") out += "\n";
        else {
          if (c.nodeName === "DIV" && out && !out.endsWith("\n")) out += "\n";
          walk(c);
        }
      }
    };
    walk(node);
    return out;
  }

  function down(e: PointerEvent) {
    if (editing || e.button !== 0) return;
    onGrab(e);
  }

  // A jump to it (Search): it glows, as a note does.
  let glowing = $state(false);
  $effect(() => {
    const g = wallUi.glow;
    if (!g || g.id !== id || Date.now() - g.at > 3000) return;
    glowing = false;
    queueMicrotask(() => (glowing = true));
    const off = setTimeout(() => (glowing = false), 1700);
    return () => clearTimeout(off);
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (moved by the keyboard too: the arrows) -->
<div
  class="words on-paper k-{s.kind}"
  class:auto={w <= 0}
  class:editing
  data-wall-thing={id || "new"}
  use:track={id}
  style:transform="translate({x}px, {y}px)"
  style:width={w > 0 ? `${w}px` : null}
  style:--auto-max="{WORDS_AUTO_MAX}px"
  style:font-size="{font.px}px"
  style:line-height={font.line}
  style:z-index={z}
  onpointerdown={down}
  ondblclick={(e) => !editing && onEdit({ x: e.clientX, y: e.clientY })}
  oncontextmenu={(e) => {
    if (editing) return;
    e.preventDefault();
    onMenu(e);
  }}
>
  <div class="edge" style:--edge="{edge}px" aria-hidden="true"></div>
  {#if editing}
    <div class="text" contenteditable="plaintext-only" role="textbox" tabindex="0" aria-multiline="true" aria-label={t("Words")} spellcheck="true" data-placeholder={t("Write here")} use:editable></div>
  {:else}
    <div class="text">{text}</div>
  {/if}
  {#if glowing}<span class="glow" style:--inv={1 / zoom} aria-hidden="true"></span>{/if}
  {#if selected}<WallSelection {zoom} {onWidth} handles={!editing} radius="4px" />{/if}
</div>

<style>
  /* (Written on the paper itself: its inks are the paper's, not the mode's (WallView's
     `.on-paper` block, wallInk.ts). W4 fix round.) */
  .words {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    font-family: var(--serif);
    color: var(--ink);
    cursor: default;
  }
  /* (No width of its own: as wide as what is written, then it wraps.) */
  .words.auto {
    width: max-content;
    max-width: var(--auto-max);
  }
  .k-heading {
    font-weight: 520;
    letter-spacing: -0.01em;
  }
  .k-note {
    font-style: italic;
    color: var(--soft);
  }
  .k-plain {
    font-family: var(--sans);
    color: var(--soft);
  }
  /* (Its lines as written, wrapped at its width: on the words alone, never on the space between
     the parts round them.) */
  .text {
    position: relative;
    min-height: 1lh;
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }
  .text[contenteditable] {
    min-width: 1ch;
    outline: none;
    cursor: text;
    user-select: text;
    caret-color: var(--ink);
  }
  /* (New words, nothing written yet: what to do, quietly.) */
  .text[contenteditable]:empty::before {
    content: attr(data-placeholder);
    color: var(--muted);
    opacity: 0.7;
    pointer-events: none;
  }
  /* Its edge: a thin band round it that moves it too (6 px on screen at the zoom it settled at). */
  .edge {
    position: absolute;
    inset: calc(-1 * var(--edge, 6px));
    border-radius: calc(4px + var(--edge, 6px));
  }
  .editing .edge {
    display: none;
  }
  /* A jump to it: the notes' glow, round its words (its ring 4 px on screen at any zoom: `--inv`,
     audit L4). */
  .glow {
    position: absolute;
    inset: calc(-6px * var(--inv, 1)) calc(-8px * var(--inv, 1));
    border-radius: calc(8px * var(--inv, 1));
    pointer-events: none;
    animation: glow 1.6s ease-out both;
  }
  @keyframes glow {
    0% {
      box-shadow: 0 0 0 0 rgba(233, 196, 106, 0);
    }
    25% {
      box-shadow: 0 0 0 calc(4px * var(--inv, 1)) rgba(233, 196, 106, 0.75);
    }
    70% {
      box-shadow: 0 0 0 calc(4px * var(--inv, 1)) rgba(233, 196, 106, 0.6);
    }
    100% {
      box-shadow: 0 0 0 0 rgba(233, 196, 106, 0);
    }
  }
</style>
