<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // A task's menu: its time, Reminder or Deadline (and the deadline's rhythm), add a step,
  // make it an idea, delete.
  import { composing } from "../lib/compose";
  import { roving } from "../lib/gridkeys";
  import { untrack } from "svelte";
  import Icon from "./Icon.svelte";
  import RhythmFields from "./RhythmFields.svelte";
  import RepeatFields from "./RepeatFields.svelte";
  import { store } from "../lib/store.svelte";
  import { parseCapture } from "../lib/capture";
  import { formatDueLong } from "../lib/time";
  import { knownPresets, presetOf, rhythmPresets } from "../lib/rhythm";
  import { repeatLabel } from "../lib/repeat";
  import { pushLayer } from "../lib/layers";
  import { closeOnLeave, keepInView, modal } from "../lib/modal";
  import { raiseSlot } from "../lib/raiseSlot";
  import { settling } from "../lib/cardPlace";
  import type { Item, PresetName, Rhythm } from "../lib/types";
  import { fadeQuick, fold, popSwap, widen } from "../lib/motion";
  import { keysText, t } from "../lib/i18n.svelte";
  import { atPointer, type Point } from "../lib/rightclick.svelte";
  import { lineText } from "../lib/astext";
  import { itemDrag } from "../lib/itemdrag.svelte";
  import { inMemory } from "../lib/sample";
  import { lineMenuLines } from "../lib/links.svelte";

  const PRESET_NAME = { gentle: "Gentle", normal: "Normal", insistent: "Insistent", custom: "Custom" } as const;
  // (`at`: opened by a right-click, at the pointer; else under its ⋯.)
  // (`onHistory`: a repeating task's History card, `onCalendar`: the When calendar, each opened
  // in the menu's place; `swap`: which way they are taking each other's place, for its motion;
  // `backFrom`: which of the two it is coming back from.)
  // (`onShow`, Calendar K2b-a: a line of the Calendar's "Show on its board", first. There, the
  // board's hints for "Add steps" and "Make it an idea" aren't shown: a drop on a Calendar line
  // moves it to that day, and Backspace means Back. "Make it an idea" says so in a message, with
  // Undo: the line leaves the Calendar.)
  // (`onWall`, the Wall W1c: the Calendar's "Put its note on a wall…", under "Show on its board".)
  // (`onStepBelow`: a task's step not done, on the board: its task's steps' field right under it,
  // first in its menu. Owner, 2026-12-21. Its key is in its button's tip, as "Add steps"'s: beside
  // it, « Ajouter une étape en dessous » took two lines.)
  let { item, onClose, onAddStep, onStepBelow, onHistory, onCalendar, onShow, onWall, swap, backFrom = null, at = null }: { item: Item; onClose: () => void; onAddStep: () => void; onStepBelow?: () => void; onHistory?: () => void; onCalendar?: () => void; onShow?: () => void; onWall?: () => void; swap?: () => number; backFrom?: "history" | "calendar" | null; at?: Point | null } = $props();
  /** How it comes in: from above, or from below when it opens above the pointer. */
  const motion = { y: -4 };

  let menuEl: HTMLDivElement;
  /** Back from its History or its calendar: it comes in where their Back was, so for its swap-in
   * (~250 ms) a press is nobody's (the second click of a double-click on Back never opens the
   * calendar, never deletes the line); and the keyboard goes back where it left: History…, or
   * the When button. */
  const cameBack = untrack(() => swap?.() === -1);
  const backTo = untrack(() => (!cameBack ? "input" : backFrom === "history" && onHistory ? ".history-btn" : onCalendar ? ".when-btn" : "input"));
  $effect(() => (cameBack ? settling(menuEl) : undefined));
  let when = $state("");
  let whenError = $state(false);
  let preset = $state<PresetName>(untrack(() => presetOf(item, store.settings)));
  let custom = $state<Rhythm | null>(null);
  let presets = $state<Record<string, Rhythm> | null>(knownPresets());
  let repeatOpen = $state(untrack(() => !!item.repeat));

  $effect(() => {
    rhythmPresets().then((p) => {
      presets = p;
      const own = item.rhythm?.preset === "custom" ? (item.rhythm as Rhythm & { preset: "custom" }) : null;
      custom = own ? { start: own.start, pre: own.pre, every: own.every, max: own.max, checkin: own.checkin, notyet: own.notyet } : { ...((store.settings.deadline_custom as Rhythm) ?? p.normal) };
    });
  });

  $effect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (menuEl.contains(t) || t.closest(`[data-item-menu="${item.id}"]`)) return;
      onClose();
    };
    const pop = pushLayer(onClose);
    window.addEventListener("pointerdown", away, true);
    return () => {
      pop();
      window.removeEventListener("pointerdown", away, true);
    };
  });

  /** "Link to…", "Remove its link" (once a first page exists): the picker in the menu's place. */
  let linkLines = $derived(lineMenuLines(item.id));

  let doneCount = $derived(store.logOf(item.id).length);

  let parsed = $derived(when.trim() ? parseCapture(`x ${when}`, "task", store.now, { span: true }).due : null);

  async function setWhen() {
    if (!parsed) {
      whenError = !!when.trim();
      return;
    }
    await store.setDue(item, parsed.getTime());
    when = "";
    whenError = false;
  }

  async function pick(p: PresetName) {
    preset = p;
    if (p !== "custom") await store.setAlarm(item, "deadline", { preset: p });
  }

  async function saveCustom(r: Rhythm) {
    custom = r;
    await store.setAlarm(item, "deadline", { preset: "custom", ...r });
  }
</script>

<!-- (The keyboard comes in, to When, and goes back to the line's button when it closes.) -->
<div class="menu" use:atPointer={{ at, motion }} transition:popSwap|global={{ motion, swap }} bind:this={menuEl} role="dialog" aria-label={item.parent_id == null ? t("Task options") : t("Step options")} use:modal={{ initial: backTo, trap: false }} use:closeOnLeave={onClose} use:raiseSlot use:keepInView={[repeatOpen, item.due_at != null, item.alarm, preset]}>
  <!-- (In the Calendar: its board first, where it lives.) -->
  {#if onShow}
    <button class="item show-btn" onclick={onShow}><span>{t("Show on its board")}</span><Icon name="chev-right" size={14} stroke={2.2} /></button>
    {#if onWall}<button class="item show-btn wall-btn" onclick={onWall}><span>{t("Put its note on a wall…")}</span><Icon name="wall" size={14} /></button>{/if}
    <div class="divider show-div"></div>
  {/if}
  <!-- (Its time, or "No time", opens the When calendar in the menu's place: a calendar beside it,
       as Repeat's chevron beside its rule.) -->
  {#if onCalendar}
    <button class="head head-btn when-btn" aria-haspopup="dialog" data-tip={t("Pick a date and time")} onclick={onCalendar}>
      <span class="label">{t("When")}</span>
      <span class="current">{item.due_at != null ? formatDueLong(item.due_at, store.now) : t("No time")}<Icon name="calendar" size={13} stroke={2} /><span class="visually-hidden">{t("Pick a date and time")}</span></span>
    </button>
  {:else}
    <div class="head">
      <span class="label">{t("When")}</span>
      <span class="current">{item.due_at != null ? formatDueLong(item.due_at, store.now) : t("No time")}</span>
    </div>
  {/if}
  <div class="when">
    <label class="visually-hidden" for="when-{item.id}">{t("New time")}</label>
    <input
      id="when-{item.id}"
      bind:value={when}
      class:bad={whenError}
      placeholder={t("tomorrow 10am, 3pm, Friday…")}
      autocomplete="off"
      onkeydown={(e) => {
        if (e.key === "Enter" && !composing(e)) {
          e.preventDefault();
          setWhen();
        }
      }}
    />
    {#if parsed}<span class="chip" transition:widen={{ gap: 6 }}>{formatDueLong(parsed.getTime(), store.now)}</span>{/if}
    <button class="small strong" onclick={setWhen} disabled={!when.trim()}>{t("Set")}</button>
  </div>
  <div class="links">
    <button
      class="link"
      onclick={() => {
        onClose();
        store.ruler = { item, mode: "click" };
      }}>{t("Pick on today’s hours")}</button
    >
    {#if item.due_at != null}
      <button class="link" transition:fadeQuick onclick={() => store.setDue(item, null)}>{t("Remove the time")}</button>
    {/if}
  </div>

  <div class="divider"></div>
  <button class="head head-btn" aria-expanded={repeatOpen} onclick={() => (repeatOpen = !repeatOpen)}>
    <span class="label">{t("Repeat")}</span>
    <span class="current">{item.repeat ? repeatLabel(item.repeat) : t("Never")}<Icon name={repeatOpen ? "chev-up" : "chev-down"} size={13} stroke={2.2} /></span>
  </button>
  {#if repeatOpen}<div transition:fold><RepeatFields {item} /></div>{/if}

  {#if item.due_at != null}
    <div class="span" transition:fold>
    <div class="divider"></div>
    <div class="head">
      <span class="label">{t("Reminder")}</span>
      <span class="keys">{t("end a line with\u00a0! for a deadline")}</span>
    </div>
    <div class="kinds" role="radiogroup" use:roving aria-label={t("Kind of reminder")}>
      <button role="radio" aria-checked={item.alarm !== "deadline"} class:on={item.alarm !== "deadline"} onclick={() => store.setAlarm(item, "reminder")}>
        <Icon name="bell" size={15} />
        <span><b>{t("Reminder")}</b><small>{t("Rings at the time")}</small></span>
      </button>
      <button
        role="radio"
        aria-checked={item.alarm === "deadline"}
        class:on={item.alarm === "deadline"}
        onclick={() => store.setAlarm(item, "deadline", item.rhythm ?? (preset === "custom" && custom ? { preset: "custom", ...custom } : { preset: preset as "normal" }))}
      >
        <Icon name="hourglass" size={15} />
        <span><b>{t("Deadline")}</b><small>{t("The rhythm")}</small></span>
      </button>
    </div>
    {#if item.alarm === "deadline"}
      <div transition:fold>
      <div class="tabs" role="radiogroup" aria-label={t("Rhythm")} use:roving>
        {#each ["gentle", "normal", "insistent", "custom"] as const as p (p)}
          <button role="radio" class:on={preset === p} aria-checked={preset === p} onclick={() => pick(p as PresetName)} data-label={t(PRESET_NAME[p])}>{t(PRESET_NAME[p])}</button>
        {/each}
      </div>
      {#if preset === "custom" && custom}
        <div transition:fold><RhythmFields value={custom} onSave={saveCustom} compact /></div>
      {:else if presets}
        {@const r = presets[preset]}
        <p class="summary" transition:fold>
          {t("Starts {start} min before, again at {pre} min before, then every {every} min (at most {max}). “Really done?” {checkin} min after “I’m on it”.", { start: r.start, pre: r.pre.join(" · "), every: r.every, max: r.max, checkin: r.checkin })}
        </p>
      {/if}
      </div>
    {/if}
    </div>
  {/if}

  <div class="divider"></div>
  {#if item.repeat && item.kind === "task" && onHistory && !inMemory(item.id)}
    <button class="item history-btn" transition:fold onclick={onHistory}><span>{t("History…")}</span><span class="keys">{doneCount ? t("Done {n} times", { n: doneCount }) : ""}</span></button>
  {/if}
  {#if item.parent_id == null}
    <button
      class="item"
      onclick={() => {
        onClose();
        onAddStep();
      }}><span>{t("Add steps")}</span>{#if !onShow}<span class="keys">{t("or drop a line on it")}</span>{/if}</button
    >
  {/if}
  {#if onStepBelow && item.parent_id != null}
    <button
      class="item"
      onclick={() => {
        onClose();
        onStepBelow();
      }}><span>{t("Add a step below")}</span></button
    >
  {/if}
  <button
    class="item"
    onclick={() => {
      void store.copy(lineText(item));
      onClose();
    }}><span>{t("Copy text")}</span></button
  >
  {#if linkLines.length}
    <div class="divider"></div>
    {#each linkLines as l (l.label)}
      <button
        class="item"
        onclick={() => {
          const r = menuEl.getBoundingClientRect();
          l.run({ x: r.left, y: r.top });
          onClose();
        }}><span>{l.label}</span></button
      >
    {/each}
    <div class="divider"></div>
  {/if}
  <!-- (Only a line of its own becomes an idea: a step stays a step, drawn as a task under its
       task; the board's Backspace already refuses it. App audit board M1.) -->
  {#if item.parent_id == null}
  <button
    class="item"
    onclick={() => {
      // (From the Calendar, the line goes: an idea has no time. A message says what became of it,
      // with Undo; on the board it stays in sight. Agenda L9, Calendar fix F3. Read before the menu
      // closes: closed, it holds no line.)
      const calendar = !!onShow;
      const text = item.text.length > 40 ? item.text.slice(0, 38) + "…" : item.text;
      const made = store.flipKind(item);
      onClose();
      if (calendar) {
        void made.then(() => store.showToast(() => t("{what}: “{text}”", { what: t("Made an idea"), text }), { label: () => t("Undo"), run: () => void store.undo() }));
      }
    }}><span>{t("Make it an idea")}</span>{#if !onShow}<span class="keys">{keysText("Backspace")}</span>{/if}</button
  >
  {/if}
  {#if !inMemory(item.id)}
    <button
      class="item"
      onclick={() => {
        onClose();
        void itemDrag.toNewNote(item);
      }}><span>{t("Make a new note of it")}</span></button
    >
  {/if}
  <button
    class="item danger"
    onclick={() => {
      store.deleteItem(item);
      onClose();
    }}><span>{t("Delete")}</span><span class="keys">{keysText("Del")}</span></button
  >
</div>

<style>
  .menu {
    position: absolute;
    top: 30px;
    right: 0;
    width: 300px;
    /* (By the window, never `cqw`: the nearest container is the note, and the menu was squeezed to
       its width.) */
    max-width: calc(100vw - 40px);
    z-index: 40;
    padding: var(--s3);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 90% 0;
    cursor: default;
    text-align: left;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--s3);
    padding: 0 2px var(--s2);
  }
  /* (The Reminder's hint, longer in French: it goes to a second line rather than past the edge.) */
  .head > .keys {
    white-space: normal;
    text-wrap: balance;
    text-align: right;
  }
  .label {
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--soft);
  }
  .current {
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-base);
    color: var(--muted);
  }
  .when {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 4px 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--ground);
  }
  .when input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-base);
    color: var(--ink);
  }
  .when input::placeholder {
    color: var(--muted);
  }
  .when input.bad {
    color: var(--late-ink);
  }
  .chip {
    flex-shrink: 0;
    font-size: var(--t-xs);
    font-weight: 600;
    color: var(--soft);
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--chip);
  }
  .small {
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font-size: var(--t-sm);
    font-weight: 500;
    cursor: pointer;
  }
  .small.strong {
    background: var(--ink);
    color: var(--card);
    border-color: var(--ink);
  }
  .small:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .link {
    margin-top: 6px;
    padding: 2px;
    border: 0;
    background: transparent;
    font-size: var(--t-sm);
    color: var(--soft);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .kinds button {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: 48px;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    text-align: left;
    color: var(--soft);
    cursor: pointer;
  }
  .kinds button.on {
    border-color: var(--ink);
    box-shadow: 0 0 0 1px var(--ink);
    color: var(--ink);
  }
  .kinds span {
    display: flex;
    flex-direction: column;
  }
  .kinds b {
    font-size: var(--t-md);
    font-weight: 600;
  }
  .kinds small {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .tabs {
    display: grid;
    /* (By its words, so « Sur mesure » stays on one line.) */
    grid-template-columns: repeat(4, auto);
    gap: 2px;
    margin-top: var(--s2);
    padding: 3px;
    border-radius: var(--r-md);
    background: var(--chip);
  }
  .tabs button {
    height: 28px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    font-size: var(--t-sm);
    color: var(--soft);
    cursor: pointer;
    padding: 0 6px;
    white-space: nowrap;
    display: grid;
    place-items: center;
    /* (Its two rows, the word and the unseen bold one, held together in the middle.) */
    align-content: center;
  }
  /* (Room for the word in bold, so picking one doesn't nudge its neighbours, as RepeatFields.) */
  .tabs button::after {
    content: attr(data-label);
    height: 0;
    font-weight: 600;
    visibility: hidden;
    overflow: hidden;
  }
  .tabs button.on {
    background: var(--card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  .summary {
    margin: var(--s2) 2px 0;
    font-size: var(--t-sm);
    line-height: 1.5;
    color: var(--muted);
  }
  /* A section that folds in and out: as wide as the menu, so its divider isn't cut while it moves. */
  .span {
    margin: 0 calc(-1 * var(--s3));
    padding: 0 var(--s3);
  }
  .divider {
    height: 1px;
    margin: var(--s3) calc(-1 * var(--s3)) 6px;
    background: var(--line);
  }
  .item {
    width: 100%;
    height: 34px;
    padding: 0 var(--s2);
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: var(--t-base);
    color: var(--ink);
    cursor: pointer;
  }
  .item:hover {
    background: var(--hover);
  }
  .item.danger {
    color: var(--late-ink);
  }
  .item > span:first-child {
    white-space: nowrap;
    text-align: left;
  }
  .keys {
    font-size: var(--t-sm);
    color: var(--muted);
    white-space: nowrap;
  }
  .item.danger .keys {
    color: inherit;
    opacity: 0.75;
  }
  /* (The two links wrap as whole links: « Retirer l’heure » goes under the other rather than each
     breaking over two lines, at 380 in French. App audit board L6.) */
  .links {
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--s3);
  }
  .links .link {
    white-space: nowrap;
  }
  .head-btn {
    width: 100%;
    border: 0;
    background: transparent;
    cursor: pointer;
    text-align: left;
    padding: 2px 2px var(--s2);
  }
  .head-btn .current {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  /* (The menu's first line: its words where the head's always were, not Repeat's 2 px lower, and
     as much room taken; 2 px above them keep the keyboard's ring off its words, as Repeat's.
     Moved up, not pulled by a margin: the menu's top fade, app.css, would swallow that.) */
  .when-btn {
    position: relative;
    top: -2px;
    padding-bottom: calc(var(--s2) - 2px);
  }
  /* (The Calendar's "Show on its board", first: from the menu's top as its other lines are from
     its foot; its arrow as quiet as Repeat's chevron. When's head, under it, as under any divider.) */
  .show-btn {
    margin-top: -4px;
  }
  .show-btn.wall-btn {
    margin-top: 0;
  }
  /* (Its arrow's ink handed down by the button, not `.show-btn:hover svg`: a `:hover` rule's
     parts are looked for in everything the pointer comes into, every icon of a note on entering
     it. Smooth round, S13.) */
  .show-btn :global(svg) {
    color: var(--show-ink, var(--muted));
    transition: color 0.12s ease;
  }
  .show-btn:hover {
    --show-ink: var(--ink);
  }
  .show-div {
    margin-top: 6px;
    margin-bottom: var(--s3);
  }
  .show-div + .when-btn {
    top: 0;
    padding-bottom: var(--s2);
  }
  /* (The time's calendar: quiet as Repeat's chevron, in ink once pointed at.) */
  .when-btn :global(svg) {
    color: var(--when-ink, currentColor);
    transition: color 0.12s ease;
  }
  .when-btn:hover {
    --when-ink: var(--ink);
  }
</style>
