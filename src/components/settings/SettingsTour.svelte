<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Settings tour: a soft veil over the sheet with a lit window on what each of
  // its five steps is about, and a bubble beside it, in the quick tour's look (Tour.svelte). It
  // moves Settings for real: A slides Window in, then back to its list for Keyboard; B drifts to
  // Window; the third step types its sample word in the search, a letter at a time, and the
  // results show (Back erases it). The window and the bubble glide from one place to the next, both
  // ways, and follow the sheet as it resizes (a switch between A and B included).
  // Keys: → or Enter next; ←, Backspace, Alt+Left and the mouse's back button the step before; Esc
  // closes the tour only; Settings' own keys (Ctrl+Shift+P, Ctrl+,) close Settings. No other key
  // reaches Settings while it shows.
  // `rehearse`: built off the page with Settings (its warm-up, `whole`): nothing runs at mount.
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { store } from "../../lib/store.svelte";
  import { settingsTour } from "../../lib/settingsTour.svelte";
  import { SAMPLE, SAYS, STEPS, bubbleAt, capped, placeOf, snapped, targetOf, wordsOf, type SettingsStepId } from "../../lib/settingsTourPlan";
  import { clip, fadePlan, fadeWay, straightPlan, straightWay, union, type Fade, type Pose } from "../../lib/tourPlan";
  import { pushLayer } from "../../lib/layers";
  import { latinKey } from "../../lib/keyboard";
  import { easeHeight, glide, reduced, rise, stepIn, stepOut, veil, type Box4 } from "../../lib/motion";
  import { APP_NAME } from "../../lib/app";
  import { around, keysText, t } from "../../lib/i18n.svelte";
  import type { Layout } from "../../lib/settingsNav";

  let { rehearse = false }: { rehearse?: boolean } = $props();

  const handle = () => settingsTour.handle;
  let step = $derived<SettingsStepId>(rehearse ? STEPS[0] : settingsTour.step);
  let i = $derived(rehearse ? 0 : settingsTour.i);
  let last = $derived(i === STEPS.length - 1);
  let layout = $derived<Layout>(rehearse ? "A" : (handle()?.layout() ?? "A"));
  let words = $derived(wordsOf(step, layout));
  const MARK = "⁣";
  let parts = $derived(around(t(words.text, { keys: MARK, app: APP_NAME }), MARK));
  let hasKeys = $derived(words.text.includes("{keys}"));
  /** The punctuation right after the keys: it stays with the keycap, on its line. */
  let glue = $derived(parts[1].match(/^[  ]?[.,;:!?…»)]*/)?.[0] ?? "");

  let rootEl = $state<HTMLElement>();
  let bubbleEl = $state<HTMLElement>();
  let roomEl = $state<HTMLElement>();
  let stackEl = $state<HTMLElement>();
  let nextEl = $state<HTMLButtonElement>();
  let cutA = $state<SVGRectElement>();
  let cutB = $state<SVGRectElement>();
  let ringA = $state<SVGRectElement>();
  let ringB = $state<SVGRectElement>();
  let glowA = $state<SVGRectElement>();
  let glowB = $state<SVGRectElement>();
  let ringsEl = $state<SVGGElement>();
  // (Where the window was, fading out, with less motion.)
  let cutWasA = $state<SVGRectElement>();
  let cutWasB = $state<SVGRectElement>();
  let ringWasA = $state<SVGRectElement>();
  let ringWasB = $state<SVGRectElement>();
  let glowWasA = $state<SVGRectElement>();
  let glowWasB = $state<SVGRectElement>();
  let ringsWasEl = $state<SVGGElement>();
  // The veil darkens in by a plain colour transition.
  let veilOn = $state(false);
  $effect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => (veilOn = true)));
    return () => cancelAnimationFrame(id);
  });

  /** `stop`, run once: when the tour closes (at once, not when its fade-out ends) or when what
   * started it ends, whichever comes first. */
  function whenLeft(stop: () => void): () => void {
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      off();
      stop();
    };
    const off = settingsTour.onClose(run);
    return run;
  }

  // ---- Settings closing under it (its handle detaches too: either way, "gone") ----
  $effect(() => () => settingsTour.close("gone"));

  // ---- Esc, Back / Forward (the app's own: Alt+Left, Backspace, the mouse's back) ----
  // (Its layer is over Settings': Esc closes the tour only. Forward on the last step stays.)
  // (Taken off as soon as it closes, not once its fade-out has ended: the next Esc is Settings'.)
  $effect(() => {
    if (!settingsTour.open) return;
    return whenLeft(pushLayer(() => settingsTour.close("esc"), { back: () => settingsTour.back(), forward: () => void (!settingsTour.last && settingsTour.next()) }));
  });

  $effect(() => {
    const key = (e: KeyboardEvent) => {
      if (!settingsTour.open) return;
      const a = document.activeElement as HTMLElement | null;
      const onButton = !!a && !!bubbleEl?.contains(a) && a.tagName === "BUTTON";
      const ctrl = e.ctrlKey || e.metaKey;
      // Alt+Left / Alt+Right, Backspace and the Browser Back / Forward keys go through the app's
      // own Back / Forward (one press, one step), which lands on this tour's layer.
      const plain = !ctrl && !e.shiftKey;
      const nav =
        (plain && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) ||
        (plain && !e.altKey && e.key === "Backspace") ||
        e.key === "BrowserBack" ||
        e.key === "BrowserForward";
      if (nav) return;
      // Settings' own keys (Ctrl+Shift+P, Ctrl+,) still close Settings, the tour with it.
      if (ctrl && !e.altKey && ((e.shiftKey && latinKey(e) === "p") || (!e.shiftKey && e.key === ","))) return;
      if (e.key === "Tab" && !ctrl && !e.altKey) return trap(e);
      // Nothing else reaches Settings or the app while the tour shows.
      e.stopPropagation();
      // Ctrl keys do nothing here (not Settings' Ctrl+F, nor the web view's own find or print).
      if (ctrl) return e.preventDefault();
      if (e.altKey) return;
      if (e.key === "Escape") settingsTour.close("esc");
      else if (e.key === "ArrowRight" && !e.repeat) settingsTour.next();
      else if (e.key === "ArrowLeft" && !e.repeat) settingsTour.back();
      // Enter presses the button that has the keyboard (Next at first), else goes on.
      else if (e.key === "Enter" && !e.repeat) (onButton ? a!.click() : settingsTour.next());
      else if (e.key === " " && onButton) return;
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  /** Tab stays in the bubble (never into Settings under the veil). */
  function trap(e: KeyboardEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!bubbleEl) return;
    const all = [...bubbleEl.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    if (!all.length) return;
    const a = document.activeElement as HTMLElement | null;
    const k = a ? all.indexOf(a) : -1;
    const to = k < 0 ? all[0] : all[(k + (e.shiftKey ? -1 : 1) + all.length) % all.length];
    to.focus();
  }

  // The keyboard comes to the bubble's Next (closing gives it to the search field: the shell's
  // `restore`).
  $effect(() => {
    const id = requestAnimationFrame(() => nextEl?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  });

  // ---- Settings, where each step shows it ----
  // (Again when the layout changes under it: A's list for the rows, Window's page for the page.)
  $effect(() => {
    const s = step;
    const l = layout;
    return untrack(() => {
      const h = handle();
      if (!h || !settingsTour.open) return;
      const to = placeOf(s, l);
      const moved = !!to && h.here() !== to;
      if (moved) h.go(to);
      // (Once Settings has moved there: a list sliding or dipping back has no scroll to read yet.)
      const id = setTimeout(() => reveal(s, l), moved ? 380 : 0);
      return () => clearTimeout(id);
    });
  });

  // What the tour scrolled (A's list, B's column) goes back where it was as it closes.
  $effect(() => {
    const sh = handle()?.sheet();
    const els = sh ? [...sh.querySelectorAll<HTMLElement>(".list, .nav")] : [];
    const kept = els.map((el) => el.scrollTop);
    return whenLeft(() => {
      els.forEach((el, k) => {
        if (Math.abs(el.scrollTop - kept[k]) > 1) el.scrollTo({ top: kept[k], behavior: reduced() ? "auto" : "smooth" });
      });
    });
  });

  /** A row the step points at, brought into sight in its scroller (A's list, B's column) with
   * room for the bubble under it; the list at its top on the first step. */
  function reveal(s: SettingsStepId, l: Layout) {
    requestAnimationFrame(() => {
      const sh = handle()?.sheet();
      const T = targetOf(s, l);
      if (!sh || !T.within || !settingsTour.open || settingsTour.step !== s) return;
      const sc = sh.querySelector<HTMLElement>(T.within);
      const el = sh.querySelector<HTMLElement>(T.a[0]);
      if (!sc || !el || sc.scrollHeight <= sc.clientHeight + 1) return;
      const behavior = reduced() ? "auto" : "smooth";
      if (s === "pages") {
        if (sc.scrollTop > 0) sc.scrollTo({ top: 0, behavior });
        return;
      }
      const r = el.getBoundingClientRect();
      const box = sc.getBoundingClientRect();
      const bh = bubbleEl?.offsetHeight ?? 180;
      // (Under it, the bubble's room when it sits below; else just the row itself.)
      const room = T.side === "below" ? bh + 36 : 12;
      const top = r.top - box.top;
      const bottom = r.bottom - box.top + room;
      if (top < 8) sc.scrollBy({ top: top - 8, behavior });
      else if (bottom > box.height) sc.scrollBy({ top: Math.min(bottom - box.height, top - 8), behavior });
    });
  }

  // ---- The pages made ahead, once the bubble is in (the third step's search finds them ready) ----
  let ready: Promise<void> = Promise.resolve();
  $effect(() => {
    let gone = false;
    const id = setTimeout(() => {
      if (!gone && settingsTour.open) ready = handle()?.ahead() ?? ready;
    }, 420);
    return () => {
      gone = true;
      clearTimeout(id);
    };
  });

  // ---- The third step: the sample word, typed a letter at a time ----
  $effect(() => {
    if (step !== "search") return;
    const stop = untrack(() => typeSample());
    return stop ? whenLeft(stop) : undefined;
  });
  function typeSample(): (() => void) | void {
    const h = handle();
    if (!h || !settingsTour.open) return;
    const word = t(SAMPLE);
    let live = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const wait = (ms: number) =>
      new Promise<boolean>((res) => {
        if (!live) return res(false);
        const id = setTimeout(() => (timers.delete(id), res(live)), ms);
        timers.add(id);
      });
    if (reduced()) void ready.then(() => live && h.setQuery(word));
    else
      void (async () => {
        // (Once the window has come to the field and rests, and the pages are made: the search's
        // first letter and the glide never share a frame.)
        if (!(await wait(DIP + 120))) return;
        await ready;
        if (!live) return;
        for (let k = 1; k <= word.length; k++) {
          h.setQuery(word.slice(0, k));
          if (!(await wait(k === 1 ? 220 : 120))) return;
        }
      })();
    return () => {
      live = false;
      timers.forEach(clearTimeout);
      // (Erased going on or back; closing puts back the person's own search instead.)
      if (settingsTour.open && h.query()) h.setQuery("");
    };
  }

  // ---- What each step points at (in the sheet's coordinates) ----
  const rectOf = (el: Element | null | undefined): Box4 | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width || r.height ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
  };
  const pad = (b: Box4, p: number): Box4 => ({ x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p });
  /** How far the screens show under the search field (its results): the window's most. */
  const RESULTS = 236;
  type Lit = { a: Box4; b: Box4 | null; r: number; side: "below" | "right"; cap: boolean; pad: number; rows: number[] };
  function target(s: SettingsStepId, l: Layout): Lit | null {
    const sh = handle()?.sheet();
    if (!sh) return null;
    const T = targetOf(s, l);
    const boxes = T.a.flatMap((sel) => (T.first ? [sh.querySelector(sel)] : [...sh.querySelectorAll(sel)]).map(rectOf)).filter((b): b is Box4 => !!b);
    if (!boxes.length) return null;
    let a: Box4 | null = boxes.reduce(union);
    const within = T.within ? rectOf(sh.querySelector(T.within)) : null;
    if (within) a = clip(a, within);
    if (!a) return null;
    a = pad(a, T.pad);
    let b: Box4 | null = null;
    if (T.below) {
      const body = rectOf(sh.querySelector(".body"));
      if (body) {
        if (T.below === "join") {
          // (A: the field and, under it, the top of the screens, as wide as the field.)
          a = { ...a, h: body.y + RESULTS - a.y };
        } else {
          // (B: the results beside the column, their top level with the field's.)
          b = pad({ x: body.x, y: a.y + T.pad, w: body.w, h: RESULTS }, T.pad);
        }
      }
    }
    const rows = T.rows ? [...sh.querySelectorAll(T.rows)].map((e) => e.getBoundingClientRect().bottom) : [];
    return { a, b, r: T.r, side: T.side, cap: !!T.cap, pad: T.pad, rows };
  }

  // ---- The windows and the bubble glide (Tour.svelte's way, tourPlan.ts) ----
  let pose: Pose | null = null;
  type Leg = { from: Pose; t0: number; way: "glide" | "dip" | null; fade: Fade | null; bh0: number; lit0: number };
  let leg: Leg | null = null;
  let seenH = 0;
  let seenStack = 0;
  let seenLit = 1;
  let seenStep: SettingsStepId | null = null;
  let seenLayout: Layout | null = null;
  let size = [0, 0];
  const GO = 480;
  const DIP = 640;
  const FADE = 260;
  const setOff = (from: Pose, t0: number): Leg => ({ from: { ...from, a: { ...from.a }, b: { ...from.b } }, t0, way: null, fade: null, bh0: seenH, lit0: seenLit });

  // A new step: from wherever things are seen now.
  $effect(() => {
    void i;
    untrack(() => wake());
  });

  /** Places the tour for this frame; false when nothing moved. */
  function frame(now: number): boolean {
    if (!rootEl || !bubbleEl || !settingsTour.open) return false;
    const S = rootEl.getBoundingClientRect();
    const W = S.width;
    const H = S.height;
    const s = step;
    const l = layout;
    const tg = target(s, l);
    const local = (b: Box4): Box4 => ({ ...b, x: b.x - S.left, y: b.y - S.top });
    const bw = bubbleEl.offsetWidth;
    // (The first frame after the words change, the room hasn't begun to ease yet.)
    const stackH = stackEl?.offsetHeight ?? 0;
    const easing = !!roomEl && !reduced() && Math.abs(stackH - seenStack) > 0.5 && !roomEl.getAnimations().length && seenH > 0;
    const bh = easing ? seenH : bubbleEl.offsetHeight;
    seenStack = stackH;
    const tall = Math.max(bh, endHeight());
    let a = tg ? local(tg.a) : null;
    let b = tg?.b ? local(tg.b) : null;
    if (tg?.cap) {
      // (Cut to leave the bubble its room under it.)
      if (a) a = snapped(capped(a, tall, H), a, tg.rows.map((y) => y - S.top), tg.pad);
      if (b) b = capped(b, tall, H);
    }
    // (Two windows apart, the field and its results: the bubble under the results.)
    const around = b ?? a;
    const at = bubbleAt(around, bw, bh, W, H, tg?.side ?? "below", tall);
    const dot = { x: at.x + bw / 2, y: at.y + bh / 2, w: 0, h: 0 };
    const to: Pose = a ? { a, b: b ?? a, r: tg!.r, ring: 1, two: b ? 1 : 0, bx: at.x, by: at.y, show: 1 } : { a: dot, b: dot, r: 20, ring: 0, two: 0, bx: at.x, by: at.y, show: 1 };
    const less = reduced();
    // A new step, a switch between A and B, or what it points at moving far at once (a resize):
    // a move from where things are seen. (Small moves, a sheet resized slowly, it just follows.)
    if (pose && (s !== seenStep || l !== seenLayout || (!leg && (Math.abs(to.bx - pose.bx) > 48 || Math.abs(to.by - pose.by) > 48)))) leg = setOff(pose, now);
    seenStep = s;
    seenLayout = l;
    let next = to;
    let lit = 1;
    let fading = 0;
    const L = leg;
    if (L) {
      const f = L.from;
      if (!less) L.way ??= straightPlan(f, to, bw, tall);
      const p = Math.min(1, (now - L.t0) / (less ? FADE : L.way === "dip" ? DIP : GO));
      const top = Math.min(f.a.y, f.two > 0.5 ? f.b.y : Infinity);
      const lift = f.ring >= 0.5 && f.by + L.bh0 <= top + 1 ? Math.max(0, bh - L.bh0) : 0;
      if (less) {
        L.fade ??= fadePlan(f, to, bw, tall);
        const w = fadeWay(f, to, p, L.fade, lift, L.lit0);
        next = w.pose;
        lit = w.lit;
        fading = w.old;
      } else next = straightWay(f, to, p, L.way === "dip" ? "dip" : "glide", lift);
      if (p >= 1) leg = null;
    }
    const before = pose;
    pose = next;
    seenH = bh;
    seenLit = lit;
    if (!L && before && same(before, next) && W === size[0] && H === size[1]) return false;
    size = [W, H];
    put(cutA, next.a, next.r, 0);
    put(cutB, next.b, next.r, 0);
    put(ringA, next.a, next.r, 0);
    put(ringB, next.b, next.r, 0);
    put(glowA, next.a, next.r, 3);
    put(glowB, next.b, next.r, 3);
    cutA?.setAttribute("opacity", lit.toFixed(3));
    cutB?.setAttribute("opacity", lit.toFixed(3));
    ringsEl?.style.setProperty("--ring", (next.ring * lit).toFixed(3));
    ringsEl?.style.setProperty("--two", (next.ring * next.two * lit).toFixed(3));
    const f = L && less ? L.from : null;
    if (f) {
      put(cutWasA, f.a, f.r, 0);
      put(cutWasB, f.b, f.r, 0);
      put(ringWasA, f.a, f.r, 0);
      put(ringWasB, f.b, f.r, 0);
      put(glowWasA, f.a, f.r, 3);
      put(glowWasB, f.b, f.r, 3);
    }
    cutWasA?.setAttribute("opacity", fading.toFixed(3));
    cutWasB?.setAttribute("opacity", fading.toFixed(3));
    ringsWasEl?.style.setProperty("--ring", f ? (f.ring * fading).toFixed(3) : "0");
    ringsWasEl?.style.setProperty("--two", f ? (f.ring * f.two * fading).toFixed(3) : "0");
    bubbleEl.style.transform = `translate(${next.bx.toFixed(1)}px, ${next.by.toFixed(1)}px)`;
    bubbleEl.style.opacity = next.show >= 0.999 ? "" : next.show.toFixed(3);
    return true;
  }
  /** The bubble's height once its words have settled (its room eases to it meanwhile). */
  function endHeight() {
    if (!bubbleEl || !roomEl || !stackEl) return 0;
    return bubbleEl.offsetHeight - roomEl.offsetHeight + stackEl.offsetHeight;
  }
  /** A rounded box drawn `grow` px outside the window. */
  function put(el: SVGRectElement | undefined, b: Box4, r: number, grow: number) {
    if (!el) return;
    const w = Math.max(0, b.w + 2 * grow);
    const h = Math.max(0, b.h + 2 * grow);
    el.setAttribute("x", (b.x - grow).toFixed(1));
    el.setAttribute("y", (b.y - grow).toFixed(1));
    el.setAttribute("width", w.toFixed(1));
    el.setAttribute("height", h.toFixed(1));
    el.setAttribute("rx", Math.max(0, Math.min(r + grow, w / 2, h / 2)).toFixed(1));
  }
  const near = (u: Box4, v: Box4) => Math.abs(u.x - v.x) < 0.05 && Math.abs(u.y - v.y) < 0.05 && Math.abs(u.w - v.w) < 0.05 && Math.abs(u.h - v.h) < 0.05;
  const same = (u: Pose, v: Pose) =>
    near(u.a, v.a) && near(u.b, v.b) && Math.abs(u.bx - v.bx) < 0.05 && Math.abs(u.by - v.by) < 0.05 && Math.abs(u.ring - v.ring) < 0.001 && Math.abs(u.two - v.two) < 0.001 && Math.abs(u.show - v.show) < 0.001;

  // One look per frame while something can move (Settings sliding, drifting or dipping under it,
  // the sheet resized). Once nothing has moved for a few frames and nothing eases in the sheet, it
  // rests until something changes there. (On the search's step, what changes in the screens, its
  // results, never moves the field or the screens' top: the tour rests meanwhile, and the
  // search's frames are its own.)
  let wake: () => void = () => {};
  $effect(() => {
    const sh = handle()?.sheet();
    const body = sh?.querySelector(".body");
    const results = (n: Node | null | undefined) => step === "search" && !leg && !!n && !!body?.contains(n);
    let raf = 0;
    let still = 0;
    const easing = () =>
      !!sh?.getAnimations({ subtree: true }).some((a) => {
        if (a.playState !== "running" || results((a.effect as KeyframeEffect | null)?.target)) return false;
        const end = a.effect?.getComputedTiming().endTime;
        return typeof end === "number" && Number.isFinite(end);
      });
    const loop = (now: number) => {
      raf = 0;
      const moved = frame(now);
      still = moved || leg || easing() ? 0 : still + 1;
      if (still < 12) raf = requestAnimationFrame(loop);
    };
    wake = () => {
      still = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    wake();
    // (The tour's own placing writes attributes inside it: those don't wake it.)
    const mo = new MutationObserver((list) => {
      if (list.some((r) => !rootEl?.contains(r.target) && !results(r.target))) wake();
    });
    if (sh) mo.observe(sh, { subtree: true, childList: true, attributes: true, characterData: true });
    const ro = new ResizeObserver(() => wake());
    if (sh) ro.observe(sh);
    if (bubbleEl) ro.observe(bubbleEl);
    const opts = { capture: true, passive: true } as const;
    const kinds = ["scroll", "resize", "keydown"] as const;
    for (const k of kinds) window.addEventListener(k, wake, opts);
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
      ro.disconnect();
      for (const k of kinds) window.removeEventListener(k, wake, opts);
      wake = () => {};
    };
  });

  // ---- The pointer: the veil keeps clicks off Settings; a floating window still moves by its top ----
  function guard(node: HTMLElement) {
    const down = (e: PointerEvent) => {
      if (bubbleEl?.contains(e.target as Node)) return;
      // (The mouse's side buttons go on to the app's Back / Forward.)
      if (e.button === 3 || e.button === 4) return;
      e.preventDefault();
      if (store.win.mode !== "floating" || e.button !== 0) return;
      const head = handle()?.sheet()?.querySelector(".head")?.getBoundingClientRect();
      if (head && e.clientY <= head.bottom) store.backend.startDragging();
    };
    const wheel = (e: WheelEvent) => {
      if (!bubbleEl?.contains(e.target as Node) || e.ctrlKey) e.preventDefault();
    };
    const menu = (e: Event) => e.preventDefault();
    node.addEventListener("pointerdown", down);
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("contextmenu", menu);
    return {
      destroy() {
        node.removeEventListener("pointerdown", down);
        node.removeEventListener("wheel", wheel);
        node.removeEventListener("contextmenu", menu);
      },
    };
  }

  // ---- The bubble's words ----
  const sIn = (n: Element) => stepIn(n, { dir: settingsTour.dir });
  const sOut = (n: Element) => stepOut(n, { dir: settingsTour.dir });
  const sayOut = (_n: Element) => ({ duration: reduced() ? 90 : 120, css: (v: number) => `position:absolute;inset:0 0 auto 0;opacity:${v.toFixed(3)}` });
  const sayIn = (_n: Element) => ({ delay: reduced() ? 60 : 100, duration: reduced() ? 140 : 200, css: (v: number) => `opacity:${v.toFixed(3)}` });
</script>

<div class="settings-tour" class:rehearse bind:this={rootEl} use:guard>
  <!-- The veil, cut out where the windows are (redrawn as they glide), and their soft rings. -->
  <div class="veil" class:on={veilOn} aria-hidden="true" out:veil|global={{ duration: 260 }}>
    <svg class="shade" width="100%" height="100%">
      <defs>
        <mask id="settings-tour-cut" maskUnits="userSpaceOnUse">
          <rect width="100%" height="100%" fill="white" />
          <rect bind:this={cutA} fill="black" />
          <rect bind:this={cutB} fill="black" />
          <rect bind:this={cutWasA} fill="black" opacity="0" />
          <rect bind:this={cutWasB} fill="black" opacity="0" />
        </mask>
      </defs>
      <rect class="dim" width="100%" height="100%" mask="url(#settings-tour-cut)" />
      <g class="rings" bind:this={ringsEl}>
        <rect class="glow" bind:this={glowA} />
        <rect class="glow b" bind:this={glowB} />
        <rect class="ring" bind:this={ringA} />
        <rect class="ring b" bind:this={ringB} />
      </g>
      <g class="rings" bind:this={ringsWasEl}>
        <rect class="glow" bind:this={glowWasA} />
        <rect class="glow b" bind:this={glowWasB} />
        <rect class="ring" bind:this={ringWasA} />
        <rect class="ring b" bind:this={ringWasB} />
      </g>
    </svg>
  </div>

  <!-- Placed by the glide (its own transform); the bubble inside rises in and sinks out. -->
  <div class="at" bind:this={bubbleEl}>
    <div class="bubble" role="dialog" aria-modal="true" aria-labelledby="settings-tour-title" aria-describedby="settings-tour-text" transition:rise|global={{ duration: 300, delay: 60 }}>
      <button class="x" aria-label={last ? t("Close the tour") : t("Skip the tour")} data-tip={last ? t("Close the tour") : t("Skip the tour")} data-tip-keys="Esc" onclick={() => settingsTour.close("x")}><Icon name="close" size={14} stroke={2} /></button>
      <div class="room" bind:this={roomEl} use:easeHeight={{ grow: 300, shrink: 260 }}>
        <div class="stack" bind:this={stackEl}>
          {#key i}
            <div class="body" in:sIn out:sOut>
              <h2 class="title" id="settings-tour-title">{t(words.title)}</h2>
              <p class="text" id="settings-tour-text">
                <!-- (The words for A and for B: a switch fades the old ones, the new come.) -->
                {#key layout}
                  <span class="say" in:sayIn out:sayOut>{parts[0]}{#if hasKeys}<span class="glue"><kbd>{keysText(words.keys ?? "")}</kbd>{glue}</span>{parts[1].slice(glue.length)}{/if}</span>
                {/key}
              </p>
            </div>
          {/key}
        </div>
      </div>
      <div class="foot">
        <div class="dots" aria-hidden="true">
          {#each STEPS as s (s)}<span class="dot"></span>{/each}
          <span class="now" style:transform="translateX({i * 12}px)"></span>
        </div>
        <span class="visually-hidden" aria-live="polite">{t(SAYS, { a: i + 1, b: STEPS.length })}</span>
        <div class="btns">
          <button class="btn" onclick={() => settingsTour.back()} data-tip={i ? t("Back") : t("Skip the tour")} data-tip-keys={i ? "Left|Alt+Left|Mouse back" : "Esc"}>
            <!-- (The word not in use is only faded out: unheard, so the button is named by the
                 other alone.) -->
            <span class="swap"><span class:on={i === 0} aria-hidden={i !== 0}>{t("Skip")}</span><span class:on={i > 0} aria-hidden={i === 0}>{t("Back")}</span></span>
          </button>
          <button class="btn strong" bind:this={nextEl} onclick={() => settingsTour.next()} data-tip={last ? t("Close the tour") : t("Next step")} data-tip-keys="Right|Enter">
            <span class="swap"><span class:on={!last} aria-hidden={last}>{t("Next (tour)")}</span><span class:on={last} aria-hidden={!last}>{t("Done (tour)")}</span></span>
          </button>
        </div>
      </div>
    </div>
  </div>
</div>

<style>
  /* Over the whole sheet (its header, search, column and screens), under nothing of the app's. */
  .settings-tour {
    position: absolute;
    inset: 0;
    z-index: 60;
    overflow: hidden;
    border-radius: inherit;
    --tour-veil: rgb(30 24 16 / 0.34);
  }
  :global(:root[data-mode="dark"]) .settings-tour {
    --tour-veil: rgb(0 0 0 / 0.5);
  }
  .veil,
  .shade {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  /* (Its own layers: the window redrawn as it glides never repaints Settings under it, nor
     Settings changing under it the veil; the bubble moves by its transform alone.) */
  .veil,
  .at {
    will-change: transform;
  }
  .shade {
    overflow: visible;
  }
  .dim {
    fill: var(--tour-veil);
    opacity: 0;
    transition: opacity 0.26s ease-out;
  }
  .veil.on .dim {
    opacity: 1;
  }
  .rings {
    --ring: 0;
    --two: 0;
    fill: none;
  }
  .ring {
    stroke: var(--accent);
    stroke-width: 1.5;
    opacity: calc(var(--ring) * 0.75);
  }
  .glow {
    stroke: var(--accent);
    stroke-width: 4.5;
    opacity: calc(var(--ring) * 0.14);
  }
  .ring.b {
    opacity: calc(var(--two) * 0.75);
  }
  .glow.b {
    opacity: calc(var(--two) * 0.14);
  }
  .at {
    position: absolute;
    left: 0;
    top: 0;
    width: min(340px, calc(100% - 32px));
  }
  .bubble {
    position: relative;
    padding: var(--s4) var(--s4) var(--s3);
    border-radius: var(--r-xl);
    background: var(--card);
    color: var(--ink);
    box-shadow: var(--pop-shadow);
    border: 1px solid var(--line);
  }
  .x {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--icon);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;
  }
  .x:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .x:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .stack {
    position: relative;
    display: grid;
  }
  .stack > .body {
    grid-area: 1 / 1;
  }
  .title {
    margin: 0 32px 6px 0;
    font-family: var(--serif);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.25;
  }
  .text {
    position: relative;
    margin: 0;
    font-size: var(--t-base);
    line-height: 1.5;
    color: var(--soft);
  }
  kbd {
    display: inline-block;
    padding: 0 6px;
    margin: 0 1px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: var(--r-sm);
    background: var(--ground);
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 500;
    line-height: 19px;
    color: var(--soft);
    white-space: nowrap;
  }
  /* A keycap and the punctuation after it: one piece. */
  .glue {
    white-space: nowrap;
  }
  .glue kbd {
    margin-right: 0;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
    margin-top: var(--s4);
  }
  /* The steps; the one you're on is a longer mark that travels from dot to dot. */
  .dots {
    position: relative;
    display: flex;
    gap: 6px;
    padding-left: 1px;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--soft) 35%, var(--card));
  }
  .now {
    position: absolute;
    left: 1px;
    top: 0;
    width: 6px;
    height: 6px;
    border-radius: 3px;
    background: var(--ink);
    transition: transform 0.36s var(--ease-glide);
  }
  .btns {
    display: flex;
    gap: 6px;
  }
  .btn {
    height: 30px;
    padding: 0 var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s, border-color 0.15s;
  }
  .btn:hover {
    background: var(--hover);
  }
  .btn.strong {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--card);
  }
  .btn.strong:hover {
    background: color-mix(in srgb, var(--ink) 88%, var(--card));
  }
  .btn:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  /* Both words in one place (the button keeps the wider one's width): the old fades before the
     new one comes. */
  .swap {
    display: grid;
  }
  .swap > span {
    grid-area: 1 / 1;
    opacity: 0;
    transition: opacity 0.12s;
  }
  .swap > span.on {
    opacity: 1;
    transition: opacity 0.2s 0.1s;
  }
  @media (prefers-reduced-motion: reduce) {
    .now {
      transition: none;
    }
  }
</style>
