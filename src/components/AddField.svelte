<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A note's "+ Add" once opened (AddLine): the field, and under it Task · Idea, the kind of the
  // line being written (owner's design, 2026-12-17: design/vault/ARCHITECTURE.md §9, frames 12-add
  // and 12-addhere). Enter adds a task, Shift+Enter an idea, as in the entry line; Task or Idea,
  // picked, says what Enter adds for that line, then it is a task again. A time, a repeat and a
  // "!" deadline are read as there. It stays open for the next line; Esc or the keyboard leaving
  // it (a click away) closes it, and what was typed is added, never lost. Dobo's window left
  // (another app, the docked panel sliding away) closes it too, adding nothing half-typed: the
  // words wait for its next opening. Made only while open: the board's notes carry none of it.
  import { tick, untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import { store } from "../lib/store.svelte";
  import { parseCapture } from "../lib/capture";
  import { formatDueLong } from "../lib/time";
  import { repeatLabel } from "../lib/repeat";
  import { arrive, fadeQuick, fold, widen } from "../lib/motion";
  import { keysText, t } from "../lib/i18n.svelte";
  import { composing } from "../lib/compose";
  import { roving } from "../lib/gridkeys";
  import { Changing } from "../lib/changing.svelte";
  import { ROOMY_PX, addKey, afterAdd, forgetWords, keepWords, keptWords, kindsKey } from "../lib/addField";
  import type { Kind } from "../lib/types";

  let {
    noteId,
    name,
    ask = 0,
    onShow = null,
    onClose,
  }: {
    noteId: number;
    /** The note's name as it shows (for screen readers). */
    name: string;
    /** Asked to open again (its note's menu, "Add"): the keyboard comes back to it. */
    ask?: number;
    /** Brings it into view (the board scrolls, or a Wall's camera moves): NoteCard's `show`. */
    onShow?: ((el: Element) => void) | null;
    /** Closed: by Esc (`byKey`: the keyboard goes back to "+ Add") or the keyboard leaving it. */
    onClose: (byKey: boolean) => void;
  } = $props();

  // (What couldn't go in when it last closed comes back in it: lib/addField.ts `keepWords`.)
  const was = untrack(() => keptWords(noteId));
  /** The kept words this field took in, until they are its own (a line made, emptied by hand,
   * kept again): only those are let go, never words kept since (audit H L1). */
  let took = was;
  function letGo() {
    forgetWords(noteId, took);
    took = null;
  }
  let draft = $state(was?.text ?? "");
  let busy = $state(false);
  /** The kind picked for the line being written (Task or Idea). */
  let kind = $state<Kind>(was?.kind ?? "task");
  /** Shift+Enter: Idea lit for a moment as the idea goes in, then the kind picked again. Only
   * the kinds' ground shows it: the words, what Enter adds and a close add as `kind` (audit A L4). */
  let lit = $state<Kind | null>(null);
  let shown = $derived(lit ?? kind);
  let fieldEl = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let fieldW = $state(0);
  /** Room for each key beside its word (a wide note, a wide column); else they show on pointing. */
  let roomy = $derived(fieldW >= ROOMY_PX);
  // (Their widths as laid out, to the fraction of a pixel: the ground lands exactly on each.)
  let taskBox = $state<ResizeObserverSize[]>();
  let ideaBox = $state<ResizeObserverSize[]>();
  let taskW = $derived(taskBox?.[0]?.inlineSize ?? 0);
  let ideaW = $derived(ideaBox?.[0]?.inlineSize ?? 0);
  let parsed = $derived(draft.trim() ? parseCapture(draft, kind, store.now, { tags: false }) : null);
  let due = $derived(parsed?.due ? { at: parsed.due.getTime(), deadline: parsed.deadline, repeat: parsed.repeat } : null);
  // (The lit kind's ground glides to the other one and the words' colours cross with it, only as
  // the kind changes: a look change eases none of it. As the rows' colours, smooth round S4.)
  const switching = new Changing(() => shown);

  // The field takes the keys as it opens, and again when asked (its note's menu, "Add"). It is
  // brought into view by the note's own way, never by the focus's scroll: on a Wall that would
  // move the Wall's paper under its camera.
  $effect(() => {
    void ask;
    if (!input || document.activeElement === input) return;
    input.focus({ preventScroll: true });
    // (Words kept from its last closing: the caret after them, to go on.)
    const end = untrack(() => draft.length);
    input.setSelectionRange(end, end);
    if (fieldEl) onShow?.(fieldEl);
  });
  let litTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => () => {
    if (litTimer) clearTimeout(litTimer);
  });

  /** The line being saved (one at a time): a close while it is under way adds after it. */
  let saving: Promise<void> = Promise.resolve();
  let closing = false;
  function add(as: Kind): Promise<void> {
    const raw = draft;
    if (!raw.trim() || busy) return saving;
    busy = true;
    draft = "";
    kind = afterAdd(kind);
    letGo();
    saving = (async () => {
      try {
        const made = await store.addLine(noteId, raw, as);
        // (Nothing made, a time alone or a note not saved yet: the words stay to be fixed.)
        if (!made) giveBack(raw, as);
      } catch (e) {
        // (Not saved: the words come back rather than being lost.)
        giveBack(raw, as);
        throw e;
      } finally {
        busy = false;
      }
    })();
    return saving;
  }
  /** Words that didn't go in: back in the field (in front of what was typed since, the caret on
   * the same letters), or kept for its next opening once it has closed. */
  function giveBack(raw: string, as: Kind) {
    if (closing) return keepWords(noteId, raw, as);
    if (!draft) return void (draft = raw);
    const at = input && document.activeElement === input ? [input.selectionStart ?? 0, input.selectionEnd ?? 0] : null;
    draft = `${raw} ${draft}`;
    if (at) void tick().then(() => input?.setSelectionRange(at[0] + raw.length + 1, at[1] + raw.length + 1));
  }
  /** What is typed waits for the field's next opening, added to nothing (left in it as it fades). */
  function keepDraft(as: Kind) {
    letGo();
    keepWords(noteId, draft, as);
  }
  /** Closes the field; what was typed is added first (as the kind picked), never thrown away:
   * after the line still being saved, if one is (audit A L5). `away`: Dobo's window left, so the
   * words are kept for the next opening instead, nothing half-typed added (audit H M1, M2). */
  function close(byKey: boolean, away = false) {
    if (closing) return;
    closing = true;
    const as = kind;
    onClose(byKey);
    // (Emptied by hand: words kept from before are let go too.)
    if (!draft.trim()) return letGo();
    const end = away ? () => keepDraft(as) : () => add(as);
    if (!busy) void end();
    else
      void saving
        .catch(() => {})
        .then(end);
  }
  function pick(k: Kind, fromKeys: boolean) {
    kind = k;
    lit = null;
    // (Picked from the keyboard: it goes back to the words, to go on typing.)
    if (fromKeys) input?.focus({ preventScroll: true });
  }
  function unlight() {
    if (litTimer) clearTimeout(litTimer);
    litTimer = null;
    lit = null;
  }
  function onKey(e: KeyboardEvent) {
    // (A key that finishes a composed character, a dead key's accent or an IME's word, isn't ours.)
    if (composing(e)) return;
    const as = addKey(e, kind);
    if (!as) return;
    e.preventDefault();
    if (!draft.trim()) return;
    if (as === "idea" && kind === "task") {
      // (A flash as the idea goes in, over by the time the thumb is back; the next line typed
      // ends it at once: oninput.)
      lit = "idea";
      if (litTimer) clearTimeout(litTimer);
      litTimer = setTimeout(unlight, 460);
    }
    void add(as);
  }
  /** Task · Idea from the keyboard: the arrows go between them, never the Wall's view (its keys
   * come first on the page: App.svelte), and the choice takes the keyboard without a scroll that
   * would move a Wall's paper under its camera. As the app's radios, Space or Enter picks. */
  function onKindsKey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // (Shift+Tab goes back up to the words, as on the board; a Wall's own Tab would walk on to
    // its things and close the field.)
    if (e.key === "Tab" && e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      input?.focus({ preventScroll: true });
      return;
    }
    if (e.shiftKey) return;
    const to = kindsKey(e.key);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    fieldEl?.querySelectorAll<HTMLButtonElement>(".kind")[to]?.focus({ preventScroll: true });
  }
  /** The time come after the words, with too little room left for all of them: the words go on
   * showing their end, where the caret is (a field only scrolls to it as it moves). */
  function reveal() {
    if (input && document.activeElement === input && input.selectionEnd === input.value.length) input.scrollLeft = input.scrollWidth;
  }
  /** A press anywhere in the box but the words (the "+", the blank by the kinds, the gaps of the
   * pill) leaves the keyboard where it is: the field stays open (audit A H1). On the words' line,
   * it goes to the words' end, as a press past them in a full-width field did. */
  function press(e: MouseEvent) {
    if (!input || e.target === input) return;
    e.preventDefault();
    if (!(e.target as Element).closest(".line")) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }
  function onFieldKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || composing(e)) return;
    // (Esc closes the field, not what is under it.)
    e.stopPropagation();
    e.preventDefault();
    close(true);
  }
  /** Closed once the keyboard has left it (to a choice under it, Task or Idea, it stays open).
   * Dobo's window left (Alt+Tab, a click in another app, the docked panel sliding away; Chromium
   * unfocuses the page before the words' blur): closed too, the words kept for the next opening,
   * never added half-typed. Left open, it would wait without the keyboard: the panel's return puts
   * it in the entry line, and the field would then add the half line, or stay open beside a
   * second one (audit H M1, M2). */
  function left(e: FocusEvent) {
    const to = e.relatedTarget;
    if (to instanceof Node && fieldEl?.contains(to)) return;
    close(false, !document.hasFocus());
  }
  /** The window left with the keyboard in the field, even if its blur never came. */
  function windowLeft() {
    if (fieldEl?.isConnected && fieldEl.contains(document.activeElement)) close(false, true);
  }
</script>

<svelte:window onblur={windowLeft} />

<!-- (A repeat read in it shows too, as on the line's own pill: app audit board L9.) -->
{#snippet chip(d: NonNullable<typeof due>)}
  <span class="chip" class:deadline={d.deadline} transition:widen={{ gap: 6 }} onintroend={reveal} data-tip={d.repeat ? repeatLabel(d.repeat) : null}
    ><Icon name={d.deadline ? "hourglass" : "clock"} size={11} stroke={2.2} /><span class="when">{formatDueLong(d.at, store.now)}</span>{#if d.repeat}<Icon name="repeat" size={11} stroke={2.2} /><span class="visually-hidden">{repeatLabel(d.repeat)}</span>{/if}</span
  >
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions (its Esc: the field and its choices; a press in it keeps it open) -->
<div
  class="field"
  class:idea={kind === "idea"}
  bind:this={fieldEl}
  bind:clientWidth={fieldW}
  in:arrive={{ delay: 40, duration: 200, y: 0 }}
  out:fadeQuick={{ duration: 145 }}
  onfocusout={left}
  onkeydown={onFieldKey}
  onmousedown={press}
>
  <!-- (With room, the time read sits right after the words, as the owner drew it (12-add, a wide
       note): the words as wide as they are. Narrower, it waits on the kinds' row, so the words keep
       their whole line in sight. Audit A M3, L1.) -->
  <span class="line">
    <span class="mark"><Icon name="plus" size={14} stroke={2} /></span>
    <!-- (The words' room: as wide as the words while a time follows them (their unseen copy
         sizes it), the field over it a plain one, scrolled to the caret once they fill it.) -->
    <span class="words" class:fit={!!due && roomy}>
      <span class="mirror" aria-hidden="true">{draft}</span>
      <input
        bind:this={input}
        bind:value={draft}
        type="text"
        autocomplete="off"
        spellcheck="true"
        placeholder={kind === "idea" ? t("An idea") : t("{keys} for an idea", { keys: keysText("Shift+Enter") })}
        aria-label={t("Add a line to {name}", { name })}
        onkeydown={onKey}
        oninput={unlight}
      />
    </span>
    {#if due && roomy}{@render chip(due)}{/if}
  </span>
  <!-- (Its room opens under the words as the field comes, and closes as it goes: the note grows
       and the notes under it glide, never a jump.) -->
  <div class="under" transition:fold={{ y: -3, duration: 260 }} onintroend={() => fieldEl && onShow?.(fieldEl)}>
    <!-- (Pressed, a choice leaves the keyboard in the words, as the whole box does: what is typed
         goes on.) -->
    <!-- svelte-ignore a11y_interactive_supports_focus (its choices take the keyboard, one Tab stop: use:roving) -->
    <div class="kinds" class:switching={switching.on} role="radiogroup" aria-label={t("Add as")} use:roving onkeydown={onKindsKey}>
      <span class="thumb" class:idea={shown === "idea"} class:measured={taskW > 0 && ideaW > 0} style:--task-w="{taskW}px" style:--idea-w="{ideaW}px" aria-hidden="true"></span>
      <button
        class="kind task"
        class:on={shown === "task"}
        role="radio"
        aria-checked={kind === "task"}
        data-tip-key={roomy ? null : "Add as a task"}
        data-tip-keys={roomy ? null : "Enter"}
        bind:borderBoxSize={taskBox}
        onclick={(e) => pick("task", e.detail === 0)}>{t("Task")}{#if roomy}<span class="key" aria-hidden="true">{keysText("Enter")}</span>{/if}</button
      >
      <button
        class="kind idea"
        class:on={shown === "idea"}
        role="radio"
        aria-checked={kind === "idea"}
        data-tip-key={roomy ? null : "Add as an idea"}
        data-tip-keys={roomy ? null : "Shift+Enter"}
        bind:borderBoxSize={ideaBox}
        onclick={(e) => pick("idea", e.detail === 0)}><span class="word">{t("Idea")}</span>{#if roomy}<span class="key" aria-hidden="true">{keysText("Shift+Enter")}</span>{/if}</button
      >
    </div>
    {#if due && !roomy}{@render chip(due)}{/if}
  </div>
</div>

<style>
  /* The box the owner drew: the words on top, as "+ Add" had them; the kinds under them. */
  .field {
    display: flex;
    flex-direction: column;
    border-radius: var(--r-sm);
    color: var(--muted);
    background: var(--card);
    box-shadow: inset 0 0 0 1px var(--line);
    /* (Opened near the board's foot, it is brought clear of the note sizes' corner, its kinds
       included, never left under it. App audit board M4.) */
    scroll-margin-bottom: 64px;
  }
  :global(.add-row.tinted) .field {
    background: color-mix(in srgb, var(--card) 70%, var(--add-tint));
  }
  .field:focus-within {
    box-shadow: inset 0 0 0 1px var(--box);
  }
  .line {
    height: 30px;
    padding: 0 var(--s2);
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: text;
  }
  :global(.add-row.lined) .line {
    height: 24px;
  }
  .mark {
    flex-shrink: 0;
    width: 16px;
    display: grid;
    place-items: center;
  }
  .words {
    position: relative;
    flex: 1;
    min-width: 0;
    align-self: stretch;
  }
  /* (The time a little clear of the words, as drawn: 12-add.) */
  .words.fit {
    flex: 0 1 auto;
    margin-right: 6px;
  }
  /* (The words' unseen copy, the size of what is typed (and a hair for an italic's lean).) */
  .mirror {
    display: block;
    height: 0;
    padding-right: 2px;
    overflow: hidden;
    visibility: hidden;
    white-space: pre;
    font-size: var(--t-base);
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
  }
  /* An idea is written as ideas are shown: in italics. */
  .idea input,
  .idea .mirror {
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
  }
  input::placeholder {
    color: var(--muted);
  }
  .chip {
    flex-shrink: 0;
    min-width: 0;
    height: 20px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border-radius: 5px;
    background: var(--chip);
    color: var(--soft);
    font-size: var(--t-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .chip > :global(svg) {
    flex-shrink: 0;
  }
  .when {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .under {
    padding: 2px var(--s2) var(--s2);
    display: flex;
    align-items: center;
    gap: 8px;
  }
  /* (On the kinds' row, the time sits at its right end, and gives way before the kinds do.) */
  .under .chip {
    flex-shrink: 1;
    margin-left: auto;
  }
  /* Task · Idea: the chosen one on a dark ground that glides between them. */
  .kinds {
    position: relative;
    flex-shrink: 0;
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: var(--r-sm);
    background: var(--chip);
  }
  .thumb {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 2px;
    width: var(--task-w);
    border-radius: 5px;
    background: var(--ink);
    opacity: 0;
  }
  .thumb.measured {
    opacity: 1;
  }
  .thumb.idea {
    width: var(--idea-w);
    transform: translateX(calc(var(--task-w) + 2px));
  }
  .kind {
    position: relative;
    height: 22px;
    padding: 0 9px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--soft);
    white-space: nowrap;
    cursor: pointer;
  }
  .kind.task {
    font-size: var(--t-sm);
    font-weight: 600;
  }
  .kind.idea {
    font-family: var(--serif);
    font-style: italic;
    font-size: 14.5px;
  }
  /* (The italic's letters sit high in their line: a pixel lower, on the same line as Task's. The
     word only: its key stays on the line of Task's. Audit A L3.) */
  .word {
    position: relative;
    top: 1px;
  }
  .kind:not(.on):hover {
    color: var(--ink);
  }
  .kind.on {
    color: var(--card);
  }
  /* (Its ground glides and the words' colours cross only while the kind changes: S4.) */
  .switching .thumb {
    transition:
      transform 0.22s var(--ease-out),
      width 0.22s var(--ease-out);
  }
  .switching .kind {
    transition: color 0.18s;
  }
  .key {
    font-family: var(--sans);
    font-style: normal;
    font-size: var(--t-xs);
    font-weight: 400;
    opacity: 0.75;
  }
  @media (prefers-reduced-motion: reduce) {
    .switching .thumb {
      transition: none;
    }
  }
</style>
