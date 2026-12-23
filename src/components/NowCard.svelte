<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Now card: what is ringing, with its answers (Fold v2 / Reminder rhythm boards).
  // Reminders ring in every space, so this shows whatever space is on screen.
  // After them, the Up next reminders (the Wall W3b): a "Then" thread that says "Remind me when
  // it's next", whose card woke (lib/wake.ts). Worked out, never stored: unticked, it goes by
  // itself; only Open it, × and a time set by "Later…" (the When card, on its first open task) put
  // it away, its key kept in `wall_seen`.
  import { composing } from "../lib/compose";
  import Icon from "./Icon.svelte";
  import { store } from "../lib/store.svelte";
  import { dayWord, formatDueLong, hhmm } from "../lib/time";
  import { laterChoices, laterPick } from "../lib/plan";
  import { parseCapture } from "../lib/capture";
  import { pushLayer } from "../lib/layers";
  import { closeOnLeave, modal } from "../lib/modal";
  import type { Item, RingAction } from "../lib/types";
  import type { NowEntry } from "../lib/store.svelte";
  import WhenCard from "./WhenCard.svelte";
  import { dismissUpNext, laterStart, laterTask, openUpNext, setUpNextLater, whenStill } from "../lib/upNext";
  import type { Box } from "../lib/dayDrop";
  import { arrive, card, easeHeight, fadeQuick, glideTo, leave, pop, widen } from "../lib/motion";
  import { around, duration, i18n, ordinal, t, type Key } from "../lib/i18n.svelte";
  import { noteTitle } from "../lib/names";
  import { lineWords } from "../lib/lineWords";
  import { sameEntries } from "../lib/nextLine";
  import { untrack } from "svelte";
  import { holdUnder } from "../lib/roomHold";
  import { holdCornerOver } from "../lib/cornerAside.svelte";
  import { underView } from "../lib/underView.svelte";

  let index = $state(0);
  // (What rings, taken at the start of the next frame: its buttons are measured for their glide
  // then, the page already laid out, not in the middle of the write that changed it.)
  let list = $state(untrack(() => store.nowList));
  $effect(() => {
    const now = store.nowList;
    if (sameEntries(now, untrack(() => list))) return;
    const f = requestAnimationFrame(() => (list = now));
    return () => cancelAnimationFrame(f);
  });
  const keyOf = (e: NowEntry) => (e.kind === "ring" ? `ring:${e.item.id}` : e.key);
  // For screen readers: said once when a reminder starts ringing (not the card's minutes going by).
  // Emptied first, then the words a frame later: the same reminder ringing again (after
  // "Later…", a repeat) is said again too.
  let rang = $state("");
  let heard = new Set<string>();
  let sayFrame = 0;
  $effect(() => {
    const now = new Set(list.map(keyOf));
    const fresh = list.find((e) => !heard.has(keyOf(e)));
    heard = now;
    if (!fresh) return;
    const text = fresh.kind === "ring" ? t("Reminder: {text}", { text: lineWords(fresh.item) }) : t("Up next: {note}", { note: noteTitle(fresh.note) });
    rang = "";
    cancelAnimationFrame(sayFrame);
    sayFrame = requestAnimationFrame(() => (rang = text));
  });
  $effect(() => () => cancelAnimationFrame(sayFrame));
  let entry = $derived<NowEntry | undefined>(list[Math.min(index, Math.max(0, list.length - 1))]);
  /** The reminder ringing shown (none: an Up next entry). */
  let it = $derived<Item | undefined>(entry?.kind === "ring" ? entry.item : undefined);
  let note = $derived(it ? store.noteOf(it) : undefined);
  let shownKey = $derived(entry ? keyOf(entry) : "");

  // "Later…": 1 hour, this evening, tomorrow morning, next Monday, or a time you type.
  let laterOpen = $derived(!!it && store.laterFor === it.id);
  let pick = $state("");
  let choices = $derived(laterChoices(store.now.getTime(), store.day));
  // (Words that name a choice above, "tomorrow morning": that choice's time, never another.)
  let picked = $derived.by(() => {
    if (!pick.trim()) return null;
    const named = laterPick(pick, choices);
    return named != null ? new Date(named) : parseCapture(`x ${pick}`, "task", store.now, { span: true }).due;
  });
  $effect(() => {
    // A "Later…" from a notification: show that item and its choices.
    const want = store.laterFor;
    if (want == null) return;
    const i = list.findIndex((x) => x.kind === "ring" && x.item.id === want);
    if (i >= 0) index = i;
  });
  $effect(() => {
    if (!laterOpen) return;
    return pushLayer(() => (store.laterFor = null), undefined, { beside: true });
  });
  function later(at: number) {
    if (it) store.answer(it, `until:${Math.round(at)}`);
    pick = "";
  }

  /** The label in capitals, but not what fills it: in French "3ᵉ" and "1 h 30" keep their
   * small letters ("MAINTENANT · 3ᵉ RAPPEL", "BIENTÔT · DANS 1 h 30"). */
  interface Label {
    pre: string;
    val: string;
    sup: string;
    post: string;
  }
  function upper(key: Key, fill?: { mark: string; val: string; nth?: number }): Label {
    const up = (s: string) => s.toLocaleUpperCase(i18n.locale);
    if (!fill) return { pre: up(t(key)), val: "", sup: "", post: "" };
    const [pre, post] = around(t(key), `{${fill.mark}}`);
    if (i18n.lang !== "fr") return { pre: up(pre), val: up(fill.val), sup: "", post: up(post) };
    if (fill.nth != null) return { pre: up(pre), val: String(fill.nth), sup: fill.nth === 1 ? "er" : "e", post: up(post) };
    return { pre: up(pre), val: fill.val, sup: "", post: up(post) };
  }

  function left(due: number, now: number): string {
    return duration(Math.max(1, Math.round((due - now) / 60000)));
  }

  /** "From Marquetry order": the words given with their first letter as a line starts. */
  const capital = (s: string) => s.charAt(0).toLocaleUpperCase(i18n.locale) + s.slice(1);

  // ---- An Up next entry ----
  /** Its "Later…": the When card on the woken note's first open task (the key of the entry it is
   * open for). Setting a time there is the When path's own step, and puts the entry away. */
  let whenFor = $state<string | null>(null);
  let whenNear = $state.raw<Box | null>(null);
  /** The task it opened on, taken once as it opened: a task ticked meanwhile (a notification's
   * Done, the Wall) never turns the card onto the next one under the person's hands; that task
   * done or gone, the card closes (W3b fix round, audit L3). */
  let whenTask = $state.raw<Item | null>(null);
  let whenLive = $derived(whenStill(whenTask, store.itemsByNote));
  let whenOpen = $derived(entry?.kind === "next" && whenFor === entry.key && whenLive);
  $effect(() => {
    if (whenFor != null && !whenLive) whenFor = null;
  });
  // (Open, the note sizes' corner steps aside: the card reaches down over the board to it at a
  // narrow window, its Set under the corner otherwise. Only while it is open, never at mount.)
  $effect(() => {
    if (whenOpen) return holdCornerOver();
  });
  function toggleWhen(e: MouseEvent) {
    if (entry?.kind !== "next") return;
    if (whenOpen) return void (whenFor = null);
    const task = laterTask(entry);
    if (!task) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    whenNear = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    whenTask = task;
    whenFor = entry.key;
  }
  function openNext() {
    if (entry?.kind === "next") openUpNext(entry);
  }
  function dismiss() {
    if (entry?.kind === "next") void dismissUpNext(entry);
  }

  type Act = RingAction | "open";
  let view = $derived.by(() => {
    if (entry?.kind === "next")
      return {
        tone: "next",
        label: upper("Up next"),
        title: noteTitle(entry.note),
        meta: capital(t("from {note}", { note: noteTitle(entry.from) })),
        buttons: [[t("Open it"), "open", true]] as [string, Act, boolean][],
      };
    if (!it) return null;
    const now = store.now.getTime();
    const due = it.due_at ?? now;
    const where = note ? noteTitle(note) : "";
    const deadline = it.alarm === "deadline";
    if (it.ring_state === "check") {
      return {
        tone: "check",
        label: upper("Checking in"),
        title: t("Is “{text}” really done?", { text: lineWords(it) }),
        meta: it.on_it_at ? t("You said you were on it at {time} · {where}", { time: hhmm(new Date(it.on_it_at)), where }) : t("You said you were on it · {where}", { where }),
        buttons: [
          [t("Yes, done"), "done", true],
          [t("Not yet"), "notyet", false],
        ] as [string, Act, boolean][],
      };
    }
    const early = it.ring_state === "early" || due > now;
    const label = early
      ? upper("Soon · in {left}", { mark: "left", val: left(due, now) })
      : it.rings > 1
        ? upper("Now · {nth} reminder", { mark: "nth", val: ordinal(it.rings), nth: it.rings })
        : upper("Now");
    const time = hhmm(new Date(due));
    // (Another day than today says which: a reminder missed overnight rings "Was due yesterday".)
    const day = dayWord(due, store.now);
    const meta = early
      ? day
        ? t("Due {day} at {time} · {where}", { day, time, where })
        : t("Due at {time} · {where}", { time, where })
      : now - due > 60000
        ? day
          ? t("Was due {day} at {time} · {where}", { day, time, where })
          : t("Was due {time} · {where}", { time, where })
        : t("Due now · {where}", { where });
    const buttons: [string, Act, boolean][] = deadline
      ? [
          [t("I’m on it"), "onit", true],
          [t("Done"), "done", false],
          [duration(10), "snooze:10", false],
        ]
      : [
          [t("Done"), "done", true],
          [duration(10), "snooze:10", false],
          [duration(60), "snooze:60", false],
        ];
    return { tone: early ? "early" : "now", label, title: lineWords(it), meta, buttons, deadline };
  });
  // (The same buttons stay the same list: they are measured for their glide only when they change,
  // never at each clock tick, a setting written, the look or the language switched (their words
  // are read apart, by action). App audit speed M10 / words M7, fixer F.)
  type Buttons = [Act, boolean][];
  let buttonsWas: Buttons = [];
  let buttons = $derived.by((): Buttons => {
    const b = (view?.buttons ?? []) as [string, Act, boolean][];
    const same = b.length === buttonsWas.length && b.every((x, i) => x[1] === buttonsWas[i][0] && x[2] === buttonsWas[i][1]);
    return same ? buttonsWas : (buttonsWas = b.map(([, a, p]) => [a, p]));
  });
  // (A button on its way out keeps its words while it fades.)
  let wordsWas = new Map<Act, string>();
  let buttonWords = $derived.by(() => {
    const m = new Map(wordsWas);
    for (const [w, a] of (view?.buttons ?? []) as [string, Act, boolean][]) m.set(a, w);
    return (wordsWas = m);
  });

  // The card's room opens and closes as it always did, but the board under it only slides: laid
  // out once for the room's end and held by a transform meanwhile (lib/roomHold), never laid out
  // again each frame (every big note was painted again: 67 ms frames at 1440, CPU 4×). Reduced
  // motion: the room comes and goes at once, nothing to hold.
  let letGo: (() => void) | null = null;
  function nowCard(node: Element, p: { duration?: number }, o?: { direction?: "in" | "out" | "both" }) {
    const c = card(node, p, o);
    if (typeof c !== "function") return c;
    // (Asked once the page is written. The hold comes in a frame of its own, after the one that
    // draws the press: the card's room is all there or still nothing then, its motion starting
    // after. Closing, two frames on: the card's own motion is given a frame to start in, and the
    // board's one step taller is painted alone.)
    return (way?: { direction?: "in" | "out" }) => {
      const played = c();
      const room = node.parentElement;
      if (room && played.duration) letGo = holdUnder(room, played.duration, way?.direction === "out" ? 2 : 1);
      return played;
    };
  }
  const settled = () => (letGo?.(), (letGo = null));

  /** The buttons' width once they settle: those on their way out (Svelte makes them inert while
   * they fade) left out, so "1 more" goes straight to its new place, never there and back. Read
   * when the row's size changes (its observer's moment, after layout, never a layout of its
   * own); nothing written. */
  let actsW = $state(0);
  function actsWidth(node: HTMLElement) {
    const ro = new ResizeObserver(() => {
      const kids = [...node.children].filter((el) => !(el as HTMLElement).inert) as HTMLElement[];
      const gap = parseFloat(getComputedStyle(node).columnGap) || 0;
      actsW = kids.reduce((w, el) => w + el.offsetWidth, 0) + gap * Math.max(0, kids.length - 1);
    });
    ro.observe(node);
    return { destroy: () => ro.disconnect() };
  }
  $effect(() => settled);

  async function act(a: Act) {
    if (a === "open") return openNext();
    if (!it) return;
    await store.answer(it, a);
  }
</script>

<span class="visually-hidden" aria-live="polite">{rang}</span>
{#if entry && view}
  <!-- (The card's box also eases when the window's width moves its buttons under the words.) -->
  <div class="now-room" use:easeHeight={{ still: () => underView.hidden }}>
  <section class="now {view.tone}" aria-label={view.tone === "next" ? t("Up next") : t("Ringing now")} transition:nowCard|global={{ duration: 400 }} onintroend={settled} onoutroend={settled}>
    <!-- Another reminder in its place (the next one, or after an answer): the words crossfade
         and the card eases to its new height. -->
    <div class="bodies" use:easeHeight={{ still: () => underView.hidden }}>
      <div class="stack">
        {#key shownKey}
          <div class="body" in:arrive={{ delay: 100, duration: 260, y: 4 }} out:leave={{ duration: 120, y: -4 }}>
            <div class="label">
              {#if view.tone === "next"}<span class="spark" aria-hidden="true"><Icon name="sparkle" size={13} stroke={2.2} /></span>{:else}<span class="beat" aria-hidden="true"></span>{/if}
              <span>{view.label.pre}{view.label.val}{#if view.label.sup}<sup class="nth">{view.label.sup}</sup>{/if}{view.label.post}</span>
              {#if "deadline" in view && view.deadline}<Icon name="hourglass" size={13} stroke={2} />{/if}
            </div>
            <div class="title">{view.title}</div>
            <div class="meta">{view.meta}</div>
          </div>
        {/key}
      </div>
    </div>
    <div class="acts" use:actsWidth>
      {#each buttons as [action, primary] (action)}
        <button class:primary animate:glideTo in:fadeQuick={{ delay: 100, duration: 200 }} out:fadeQuick={{ duration: 140 }} onclick={() => act(action)}>
          {#if primary && action === "done"}<Icon name="check" size={14} stroke={3} />{/if}
          {buttonWords.get(action)}
        </button>
      {/each}
      {#if view.tone === "next"}
        <button class:on={whenOpen} aria-haspopup="dialog" aria-expanded={whenOpen} data-now-when transition:fadeQuick={{ duration: 180 }} onclick={toggleWhen}>{t("Later…")}</button>
        <button class="x" aria-label={t("Dismiss")} data-tip={t("Dismiss")} transition:fadeQuick={{ duration: 180 }} onclick={dismiss}><Icon name="close" size={14} stroke={2} /></button>
      {:else if view.tone !== "check"}
        <button class:on={laterOpen} aria-expanded={laterOpen} transition:fadeQuick={{ duration: 180 }} onclick={() => (store.laterFor = laterOpen ? null : (it?.id ?? null))}>{t("Later…")}</button>
      {/if}
    </div>
    <!-- (At the end of the label row, left of the buttons, so the buttons stay in the card's
         middle. It stays put while the entries crossfade under it, so it keeps the focus, and it
         glides when the new entry's buttons need more or less room.) -->
    {#if list.length > 1}
      <button class="more" style:--acts-w="{actsW}px" transition:fadeQuick={{ duration: 180 }} onclick={() => (index = (index + 1) % list.length)} data-tip={t("Show the next one")}>{t("{n} more", { n: list.length - 1 })}</button>
    {/if}
    {#if whenOpen && whenTask && entry.kind === "next"}
      {@const e = entry}
      {@const task = whenTask}
      <WhenCard item={task} text={lineWords(task)} start={laterStart(task, store.now.getTime())} near={whenNear} opener="[data-now-when]" onSet={(w) => setUpNextLater(e, task, w)} onClose={() => (whenFor = null)} />
    {/if}
    {#if laterOpen}
      <!-- Opened by its button, the keyboard comes in (to the first choice) and goes back to it;
           opened from a notification, it stays where it is. -->
      <div
        class="later"
        role="dialog"
        aria-label={t("Remind me later")}
        transition:pop|global
        use:modal={{ initial: document.activeElement?.closest(".now") ? ".choice" : "none", trap: false, restore: () => !!document.activeElement?.closest(".later") }}
        use:closeOnLeave={() => (store.laterFor = null)}
      >
        {#each choices as c (c.label)}
          <button class="choice" onclick={() => later(c.at)}><span>{t(c.label)}</span><span class="when">{formatDueLong(c.at, store.now)}</span></button>
        {/each}
        <div class="pick">
          <label class="visually-hidden" for="later-pick">{t("Pick a time")}</label>
          <input
            id="later-pick"
            bind:value={pick}
            placeholder={t("Pick a time… (tomorrow 2pm)")}
            autocomplete="off"
            onkeydown={(e) => {
              if (e.key === "Enter" && picked && !composing(e)) later(picked.getTime());
            }}
          />
          {#if picked}<button class="set" transition:widen={{ gap: 6 }} onclick={() => picked && later(picked.getTime())}>{formatDueLong(picked.getTime(), store.now)}</button>{/if}
        </div>
      </div>
    {/if}
  </section>
  </div>
{/if}

<style>
  .now-room {
    flex-shrink: 0;
  }
  .now {
    position: relative;
    margin: var(--s4) var(--s6) 0;
    padding: var(--s4) 18px;
    border-radius: 14px;
    background: var(--now-bg);
    color: var(--now-ink);
    display: flex;
    align-items: center;
    gap: 18px;
    flex-shrink: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .now {
      animation: none;
    }
    .beat {
      animation: none !important;
    }
  }
  .bodies {
    flex: 1;
    min-width: 0;
  }
  .stack {
    position: relative;
    display: grid;
  }
  .stack > .body {
    grid-area: 1 / 1;
  }
  .body {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .label {
    display: flex;
    align-items: center;
    gap: var(--s2);
    font-size: var(--t-sm);
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--now-accent);
  }
  .nth {
    /* "3ᵉ": a small raised e that doesn't push the line height. */
    font-size: 0.72em;
    line-height: 0;
    vertical-align: 0.42em;
    letter-spacing: 0;
  }
  .check .label {
    color: var(--now-check);
  }
  .beat {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
    box-shadow: 0 0 0 4px var(--now-halo);
    animation: beat 1.6s ease-in-out infinite;
  }
  .spark {
    display: inline-flex;
  }
  .early .beat {
    animation: none;
    opacity: 0.8;
  }
  @keyframes beat {
    50% {
      transform: scale(0.75);
      opacity: 0.7;
    }
  }
  .title {
    font-family: var(--serif);
    font-size: 21px;
    font-weight: 500;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }
  .meta {
    font-size: var(--t-md);
    color: var(--now-muted);
  }
  .acts {
    display: flex;
    gap: var(--s2);
    flex-shrink: 0;
  }
  .acts button {
    height: 40px;
    padding: 0 14px;
    border: 1px solid var(--now-line);
    border-radius: 9px;
    background: transparent;
    color: var(--now-ink);
    font-size: var(--t-base);
    display: flex;
    align-items: center;
    gap: var(--s2);
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 0.15s, transform 0.12s;
  }
  .acts button:hover {
    background: rgba(255, 255, 255, 0.08);
  }
  .acts button:active {
    transform: scale(0.97);
  }
  /* (×: square, its mark alone.) */
  .acts button.x {
    width: 40px;
    padding: 0;
    justify-content: center;
    flex: none;
  }
  .acts button.primary {
    border-color: transparent;
    background: var(--now-btn);
    color: var(--now-btn-ink);
    font-weight: 600;
  }
  /* (At the label row's end, left of the buttons by the card's own 18 px: centred on the label's
     15 px row, clear of the title.) */
  .more {
    position: absolute;
    top: calc(var(--s4) - 3px);
    right: calc(18px + var(--acts-w) + 18px);
    transition: right 0.26s var(--ease-out);
    height: 21px;
    padding: 0 8px;
    border: 0;
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.1);
    color: var(--now-muted);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  @media (prefers-reduced-motion: reduce) {
    .more {
      transition: none;
    }
  }
  .acts button.on {
    background: rgba(255, 255, 255, 0.12);
  }
  .later {
    position: absolute;
    right: 14px;
    top: calc(100% - 6px);
    z-index: 30;
    width: 290px;
    padding: 6px;
    border-radius: var(--r-lg);
    background: var(--card);
    color: var(--ink);
    border: 1px solid var(--line);
    box-shadow: var(--pop-shadow);
  }
  .choice {
    width: 100%;
    height: 36px;
    padding: 0 var(--s2);
    border: 0;
    border-radius: 7px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: var(--t-base);
    color: var(--ink);
    cursor: pointer;
  }
  .choice:hover {
    background: var(--hover);
  }
  .when {
    font-size: var(--t-sm);
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 2px 2px;
    padding: 0 4px 0 10px;
    height: 36px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--ground);
  }
  .pick input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font: inherit;
    font-size: var(--t-md);
    color: var(--ink);
  }
  .pick input::placeholder {
    color: var(--muted);
  }
  .set {
    flex-shrink: 0;
    height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-sm);
    font-weight: 600;
    cursor: pointer;
  }
  @container shell (max-width: 600px) {
    .now {
      flex-direction: column;
      align-items: stretch;
    }
    /* Longer words (French) wrap onto a second row of equal buttons rather than spill out. */
    .acts {
      flex-wrap: wrap;
    }
    /* (The words above the buttons: the label row's end is the card's.) */
    .more {
      right: 18px;
      transition: none;
    }
    .acts button {
      flex: 1 1 auto;
      justify-content: center;
    }
  }
</style>
