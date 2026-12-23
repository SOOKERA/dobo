<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts" module>
  import type { Say } from "../../lib/calcSay";

  /** What of it was chosen by hand. */
  type Own = "unit" | "decimals";
  /** Its state, one choice after another (Ctrl+Z). */
  interface At {
    say: Say | null;
    text: string;
    from: "say" | "text";
    unit: string;
    decimals: number | null;
    mine: readonly Own[];
  }
  /** One left in the middle (a view came over it, "Back"): there again the next time it is asked, for as long
   * as Dobo runs (`kindsUi.begun`). Left by hand, or with the card it went back to, it is forgotten. */
  interface Draft extends Omit<At, "from"> {
    typing: boolean;
  }
</script>

<script lang="ts">
  // A calculation made or changed (5-cross, 5-sums): a sentence of choices, "Add up Price of its Projects, only
  // where Paid is ticked", whole from the start whenever the details allow (calcSay.ts `firstSay`), and what it
  // comes to on the line it was opened from, again at each choice (`backend.calcTry`). "Write it" unfolds the
  // same thing typed: each follows the other, and what no sentence says stays typed. What can't be kept says why
  // and what to do. Enter or "Keep" keeps it, one Undo step; Esc or "Leave it" leaves all as it was.
  import { onDestroy, tick, untrack } from "svelte";
  import { flip } from "svelte/animate";
  import { fade } from "svelte/transition";
  import CalcPick, { type PickGroup, type TypedValue } from "./CalcPick.svelte";
  import CalcWhere from "./CalcWhere.svelte";
  import Icon from "../Icon.svelte";
  import ThingSign from "../page/ThingSign.svelte";
  import { atWord } from "../../lib/atWord";
  import { asksOf, byHand, crossed, daysTo, firstSay, followNames, followSaid, howsOf, isDay, linksOf, ownChain, ownOf, renamedChoices, sameCalc, sameUnit, sentenceOf, sortIn, treeOf, wayOf, whatsOf, writtenAs, writtenOf, type Cond, type Details, type How, type Part, type Sign, type Step, type Written } from "../../lib/calcSay";
  import { helped, howWord, meantIn, nameOf, namesIn, offersAt, readAloud, remedy, shapeWord, signed, SIGNS, timesX, tokensOf, type Offer, type Slot } from "../../lib/calcWords";
  import { notNumber, readDate, readNumber, showCell, typedDate, typedNumber } from "../../lib/cells";
  import { composing } from "../../lib/compose";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { addField, changeField, fieldById, fieldsOf } from "../../lib/kinds.svelte";
  import { backTo, kindsUi, type CalcAsk } from "../../lib/kindsUi.svelte";
  import { unitAfter } from "../../lib/kindWords.svelte";
  import { latinKey } from "../../lib/keyboard";
  import { pushLayer } from "../../lib/layers";
  import { thingLook } from "../../lib/links.svelte";
  import { easeHeight, fold, pop, reduced } from "../../lib/motion";
  import { store } from "../../lib/store.svelte";
  import type { Calc, FieldOptions, Tried } from "../../lib/types";
  import { vaultWords, type VaultRefusal } from "../../lib/vaultWords";

  let { ask }: { ask: CalcAsk } = $props();
  const { kind, field: self } = untrack(() => ask);
  const motion = { y: -4, duration: 180 };

  const d: Details = {
    field: (id) => {
      const f = fieldById(id);
      return f && f.gone_at == null ? f : undefined;
    },
    of: (k) => (k == null ? [] : fieldsOf(k)),
  };
  const had = untrack(() => (self == null ? undefined : fieldById(self)));
  const hadCalc = had?.type === "calc" ? had.options.calc : undefined;
  let name = $derived((self == null ? ask.name : fieldById(self)?.name) ?? t("Calculation"));

  // ---- What it says ----
  const draftKey = untrack(() => `${kind} ${self ?? ask.name ?? ""}`);
  const draft = kindsUi.begun.get(draftKey) as Draft | undefined;
  kindsUi.begun.delete(draftKey);
  const start = untrack(() => (hadCalc ? sentenceOf(hadCalc, d, kind) : firstSay(d, kind, self)));
  let say = $state.raw<Say | null>(draft ? draft.say : start);
  let text = $state(draft?.text ?? "");
  /** Typed, the text open under the sentence. */
  let typing = $state(draft ? draft.typing : start == null);
  /** What was changed last: the sentence, or the words. */
  let from = $state<"say" | "text">(untrack(() => (say ? "say" : "text")));
  let touched = $state(!!draft);

  // ---- Its result ----
  let good = $state.raw<Tried | null>(null);
  /** (The last one that held, still there, paler, while the next is typed.) */
  let last = $state.raw<Tried | null>(null);
  let refused = $state.raw<VaultRefusal | null>(null);
  let asked = 0;
  let going: Promise<void> = Promise.resolve();
  let later: ReturnType<typeof setTimeout> | undefined;
  /** (Still being typed: why it can't be read waits for a pause.) */
  let quiet = $state(false);
  let missing = $derived(from === "say" ? !!say && !treeOf(say, d) : !text.trim());

  /** As typed: "=" as a spreadsheet wants first, and a last bracket left open, are nobody's mistake. */
  function read(typed: string): string {
    const s = typed.replace(/^\s*=/, "");
    const bare = s.replace(/"[^"]*"|“[^”]*”|«[^»]*»|\[[^\]]*\]/g, "");
    return s + ")".repeat(Math.max(0, bare.split("(").length - bare.split(")").length));
  }
  /** `known`: one read already, whose words are Rust's to write (it opens; another language). */
  function attempt(now = true, known?: Calc) {
    const mine = ++asked;
    clearTimeout(later);
    const bySay = from === "say" || !!known;
    const tree = known ?? (bySay && say ? treeOf(say, d) : null);
    if (bySay ? !tree : !text.trim()) {
      good = last = refused = null;
      quiet = false;
      if (bySay) text = "";
      going = Promise.resolve();
      return;
    }
    const run = async () => {
      const words = tree ? "" : read(text);
      const tryIt = (as: { tree: Calc } | { text: string }) => store.backend.calcTry(kind, self, as, ask.row ?? null).catch(() => null);
      let a = await tryIt(tree ? { tree } : { text: words });
      // (An "x" for times, where it is nobody's name.)
      const times = timesX(words, namesIn(kind, d));
      if (a && !a.ok && a.why === "unread" && times !== words && /x/i.test(a.names[0] ?? "") && mine === asked) a = await tryIt({ text: times });
      if (mine !== asked || !a) return;
      if (!a.ok) {
        refused = a;
        good = null;
        // (Chosen, not typed: the words wait for a sentence that holds.)
        quiet = !bySay;
        if (quiet) later = setTimeout(() => (quiet = false), 800);
        return;
      }
      refused = null;
      quiet = false;
      good = last = a;
      if (bySay) {
        text = a.text;
        if (document.activeElement !== box) caret = text.length;
      }
      if (from === "text") say = sentenceOf(a.tree, d, kind);
    };
    going = now ? run() : new Promise((done) => (later = setTimeout(() => void run().then(done), 90)));
  }
  $effect(() => {
    void i18n.lang;
    untrack(() => attempt(true, good?.tree ?? (from === "text" && !text ? hadCalc : undefined)));
  });

  // ---- What changes while it is open (Ctrl+Z, another window, a cell beside it) ----
  // (The details it is made of: their names, types, choices, units; a kind gone.)
  let around = $derived(JSON.stringify([store.kinds.map((k) => [k.id, k.gone_at != null]), store.fields.flatMap((f) => (f.id === self ? [] : [[f.id, f.name, f.type, f.gone_at != null, f.options.choices, f.options.to, f.options.of]]))]));
  const choicesNow = () => new Map(store.fields.map((f) => [f.id, f.options.choices]));
  let were = untrack(choicesNow);
  let aroundWas = untrack(() => around);
  $effect(() => {
    if (around === aroundWas) return;
    aroundWas = around;
    untrack(() => {
      // (As Rust does in those kept: a choice renamed is followed, words of one's own never.)
      const renamed = renamedChoices(were, store.fields);
      were = choicesNow();
      const tree = (good ?? (quiet ? last : null))?.tree;
      if (say) say = followSaid(say, renamed);
      // (Nothing could be made before; a number was added since.)
      if (say?.as === "own" && !say.first) say = firstSay(d, kind, self);
      attempt(true, from === "text" && tree && !quiet ? followNames(tree, renamed) : undefined);
    });
  });
  // (Only what things hold: the same calculation, its result again.)
  // (After what is on its way: a name just followed is never read again as it was.)
  const again = () => kindsUi.calc === ask && around === aroundWas && !busy && !missing && !quiet && attempt();
  $effect(() => store.onVaultNews(() => queueMicrotask(() => void going.then(again))));

  // ---- Its unit and decimals: those of what it is made of, each until it is chosen ----
  let mine = $state.raw<readonly Own[]>(draft?.mine ?? untrack(() => (had && hadCalc ? byHand(had, d) : [])));
  let unit = $state(draft?.unit ?? (had?.options.unit ?? "").trim());
  let decimals = $state<number | null>(draft?.decimals ?? had?.options.decimals ?? null);
  let units = $state(false);
  /** What it is made of says. (Typed, no sentence for it, and nothing it adds has a unit: what it had.) */
  let made = $derived.by((): Written => {
    if (from === "say") return writtenAs(say, d);
    const tree = (good ?? last)?.tree;
    const w = (tree && writtenOf(tree, d)) || {};
    return !say && !w.unit && hadCalc ? { unit: had!.options.unit, decimals: w.decimals ?? had!.options.decimals } : w;
  });
  let written = $derived.by((): Written => {
    const u = mine.includes("unit") ? unitAfter(unit, i18n.lang) : made.unit;
    const n = mine.includes("decimals") ? decimals : made.decimals;
    return { ...(u ? { unit: u } : {}), ...(n == null ? {} : { decimals: n }) };
  });
  $effect(() => {
    const w = made;
    untrack(() => {
      if (!mine.includes("unit")) unit = (w.unit ?? "").trim();
      if (!mine.includes("decimals")) decimals = w.decimals ?? null;
    });
  });
  const own = (what: Own) => {
    touched = true;
    if (!mine.includes(what)) mine = [...mine, what];
  };

  // ---- One choice back (Ctrl+Z), never what was done behind it ----
  const now = (): At => ({ say, text, from, unit, decimals, mine });
  const before: At[] = [];
  const after: At[] = [];
  /** About to be changed by a choice. */
  function step() {
    before.push(now());
    after.length = 0;
  }
  function backOne(from_: At[], to: At[]) {
    const at = from_.pop();
    if (!at) return;
    to.push(now());
    ({ say, text, from, unit, decimals, mine } = at);
    open = null;
    attempt();
    void tick().then(() => el?.contains(document.activeElement) || el?.focus({ preventScroll: true }));
  }

  let seenAs = $derived(good ?? (quiet ? last : null));
  let shown = $derived(seenAs && showCell({ type: "calc", options: { ...(seenAs.gives === "number" ? written : {}), gives: seenAs.gives } }, seenAs.cell, thingLook, { now: store.now }));
  let on = $derived(seenAs?.row ? thingLook(seenAs.row) : null);

  // ---- Chosen ----
  let tokens = $derived(say ? tokensOf(say, d) : []);
  let links = $derived(linksOf(d, kind));
  let open = $state<Slot | "more" | null>(null);
  const bySlot = (s: string | null) => (s == null ? null : (el?.querySelector<HTMLElement>(`[data-slot="${s}"]`) ?? null));
  let by = $derived(open == null ? null : bySlot(open));
  function shut(byKey: boolean) {
    const was = open;
    open = null;
    if (byKey) void tick().then(() => (bySlot(was) ?? el)?.focus({ preventScroll: true }));
  }
  /** Chosen: shown, tried, and what it still lacks asked at once. */
  function set(next: Say, on: Slot | null = null) {
    const was = open;
    step();
    touched = true;
    from = "say";
    say = next;
    open = null;
    attempt();
    void tick().then(() => {
      const empty = tokens.find((x) => x.empty)?.slot;
      const go = on ?? empty ?? null;
      const to = bySlot(go) ?? bySlot(was) ?? el;
      to?.focus({ preventScroll: true });
      if (go) open = go;
    });
  }
  function write(part: Part) {
    if (!say || open == null) return;
    const s = say;
    if (s.as === "own") {
      if (open === "first") return set({ ...s, first: part });
      const i = Number(open.slice(4));
      return set({ ...s, then: s.then.map((x, j) => (j === i ? { ...x, part } : x)) });
    }
    if (s.as === "days" || s.as === "if") set({ ...s, [open]: part });
  }
  const partOf = (id: string): Part => (id === "today" ? { today: true } : id === "nothing" ? { t: "" } : { own: id });
  const idOf = (p: Part | null | undefined) => (!p ? null : "own" in p ? p.own : "today" in p ? "today" : "t" in p && !p.t ? "nothing" : null);
  function pick(id: string) {
    const at = open;
    if (!at) return;
    if (at === "how") {
      if (id === "own") return set(say?.as === "own" ? say : ownChain(d, kind, self));
      if (id === "days") return set(say?.as === "days" ? say : daysTo(d, kind, self));
      if (id === "if") return set(say?.as === "if" ? say : { as: "if", cond: null, yes: null, no: null });
      return set(crossed(d, through!, id as How, say));
    }
    if (say?.as === "cross") {
      if (at === "what") return set({ ...say, what: id });
      if (at === "through") return set(crossed(d, id, howsOf(d, id).includes(say.how) ? say.how : howsOf(d, id)[0], say));
    }
    if (say?.as === "own") {
      if (at === "more") return set({ ...say, then: [...say.then, { sign: id as Sign, part: null }] }, `part${say.then.length}`);
      if (at.startsWith("sign")) {
        const i = Number(at.slice(4));
        return set({ ...say, then: id === "off" ? say.then.filter((_, j) => j !== i) : say.then.map((x, j) => (j === i ? { ...x, sign: id as Sign } : x)) });
      }
    }
    write(partOf(id));
  }
  const choose = (c: Cond | null) => (say?.as === "cross" ? set({ ...say, only: c }) : say?.as === "if" && c && set({ ...say, cond: c }));

  /** The link its first word's list is about. */
  let through = $derived(say?.as === "cross" ? say.through : links[0]);
  const named = (ids: readonly string[], now: string | null) => ids.map((id) => ({ id, name: id === "today" ? t("today") : id === "nothing" ? t("Nothing (a value)") : nameOf(d, id), on: id === now }));
  const tight = (s: Sign) => s === "*" || s === "/";
  /** (× and ÷ after a + would only be about the last two: that is typed, with brackets.) */
  const signsAt = (then: readonly Step[], i: number): Sign[] => (["+", "-", "*", "/"] as const).filter((s) => !tight(s) || then.slice(0, i).every((x) => tight(x.sign)));
  let groups = $derived.by((): PickGroup[] => {
    const s = say;
    if (!s || open == null) return [];
    if (open === "how") {
      const own = [
        { id: "own", name: shapeWord("own"), sub: "+ − × ÷", on: s.as === "own" },
        ...(ownOf(d, kind, self, ["date"]).length ? [{ id: "days", name: shapeWord("days"), sub: t("between two dates"), on: s.as === "days" }] : []),
        { id: "if", name: shapeWord("if"), sub: t("one thing or another"), on: s.as === "if" },
      ];
      const way = through ? wayOf(d, through) : null;
      if (!through || !way) return [{ options: own }];
      const theirs = { head: t(way.many ? "Of its {name}" : "From its {name}", { name: nameOf(d, through) }), options: howsOf(d, through).map((h) => ({ id: h, name: howWord(h), on: s.as === "cross" && s.how === h })) };
      return [theirs, { head: t("From its own details"), options: own }];
    }
    if (s.as === "cross") return [{ options: open === "through" ? named(links, s.through) : named(whatsOf(d, s.through, s.how), s.what) }];
    if (s.as === "days") return [{ options: named(["today", ...ownOf(d, kind, self, ["date"]), "next"], idOf(open === "from" ? s.from : s.to)) }];
    if (s.as === "if") return [{ options: named([...ownOf(d, kind, self, ["text", "number", "date"]), ...(open === "no" ? ["nothing"] : [])], idOf(open === "yes" ? s.yes : s.no)) }];
    if (open === "more" || open.startsWith("sign")) {
      const i = open === "more" ? s.then.length : Number(open.slice(4));
      const signs = signsAt(s.then, i).map((x) => ({ id: x, name: SIGNS[x].sign, sub: t(SIGNS[x].word), on: s.then[i]?.sign === x }));
      return [{ options: signs }, ...(open !== "more" && i === s.then.length - 1 ? [{ options: [{ id: "off", name: t("Take this off") }] }] : [])];
    }
    const i = open === "first" ? -1 : Number(open.slice(4));
    const now = i < 0 ? s.first : s.then[i]?.part;
    const beside = i < 0 ? s.then[0]?.sign : s.then[i].sign;
    const dates = beside && !tight(beside) && (i < 0 || beside === "-") ? ["today", ...ownOf(d, kind, self, ["date"])] : [];
    return [{ options: named([...ownOf(d, kind, self, ["number"]), "open", "done", ...(dates.length > 1 ? dates : [])], idOf(now)) }];
  });
  let typedPart = $derived.by(() => {
    const s = say;
    if (!s || open == null || open === "more" || /^(how|what|through|sign)/.test(open)) return undefined;
    const now = s.as === "own" ? (open === "first" ? s.first : s.then[Number(open.slice(4))]?.part) : s.as === "days" ? (open === "from" ? s.from : s.to) : s.as === "if" ? (open === "yes" ? s.yes : s.no) : null;
    const begun = !now ? "" : "n" in now ? typedNumber(now.n) : "t" in now ? (isDay(now.t) ? typedDate(now.t) : now.t) : "";
    const number = (w: string): TypedValue<Part> => {
      const n = readNumber(w);
      // (Too many figures says so, as in a cell.)
      return n == null ? { ok: false, why: vaultWords(notNumber(w)) } : { ok: true, value: { n } };
    };
    const day = (w: string): TypedValue<Part> => {
      const at = readDate(w, store.now);
      return at ? { ok: true, value: { t: at } } : { ok: false, why: vaultWords({ why: "type", names: ["date"] }) };
    };
    // (Two of one sort: a figure beside words is words.)
    const other = s.as === "if" ? (open === "yes" ? s.no : s.yes) : null;
    const either = (w: string): TypedValue<Part> => {
      const n = other && ("t" in other || ("own" in other && sortIn(d, other.own) === "text")) ? null : readNumber(w);
      return { ok: true, value: n == null ? { t: w } : { n } };
    };
    const [placeholder, read] = s.as === "days" ? [t("or type a day, like “22 Nov”"), day] : s.as === "if" ? [t("or type a number, or words"), either] : [t("or type a number"), number];
    return { placeholder, start: begun, words: s.as === "if", read, use: write };
  });
  /** Only where there is something else to choose. */
  const choosable = (slot: Slot) => (slot === "through" ? links.length > 1 : slot === "what" && say?.as === "cross" ? whatsOf(d, say.through, say.how).length > 1 : true);
  /** Nothing at all to calculate with: no number, no date, no link. */
  let bare = $derived(say?.as === "own" && !say.first && !links.length);

  // ---- Typed ----
  let box = $state<HTMLTextAreaElement>();
  let caret = $state(untrack(() => text.length));
  let offerAt = $state(-1);
  let here = $derived(typing ? offersAt(text, caret, kind, d, self) : { from: 0, offers: [] });
  let begun = $derived(here.from < caret);
  function typed() {
    // (The sentence it was before the first word.)
    if (from === "say") step();
    touched = true;
    from = "text";
    // (As it reads, from any keyboard.)
    const was = box!.selectionStart;
    const signs = signed(text).replace(/\n/g, " ");
    if (signs !== text) (text = signs), void tick().then(() => box?.setSelectionRange(was, was));
    seen();
    attempt(false);
  }
  const seen = () => ((caret = box?.selectionStart ?? text.length), (offerAt = -1));
  function put(o: Offer) {
    const next = text.slice(0, here.from) + o.put + text.slice(caret);
    const at = here.from + o.put.length;
    text = next;
    touched = true;
    from = "text";
    void tick().then(() => {
      box?.focus({ preventScroll: true });
      box?.setSelectionRange(at, at);
      seen();
      attempt(false);
    });
  }
  /** Left: written as it was understood. */
  function tidied() {
    quiet = false;
    void going.then(() => good && from === "text" && document.activeElement !== box && (text = good.text));
  }
  async function unfold() {
    // (Its caret first: it opens as tall as it stays.)
    caret = text.length;
    offerAt = -1;
    typing = !typing;
    if (!typing) return;
    await tick();
    box?.focus({ preventScroll: true });
    box?.setSelectionRange(text.length, text.length);
    seen();
  }
  function byChoice() {
    typing = false;
    set(firstSay(d, kind, self));
  }
  /** As tall as its words. */
  function tall(node: HTMLTextAreaElement, _words: string) {
    const fit = () => {
      node.style.height = "0";
      node.style.height = `${Math.min(120, node.scrollHeight + 2)}px`;
    };
    fit();
    return { update: () => void tick().then(fit) };
  }
  let meant = $derived(from === "text" && refused?.why === "unread" && refused.names[0] ? meantIn(text, refused.names[0], kind, d, self) : null);
  function correct() {
    if (!meant) return;
    step();
    text = meant.text;
    from = "text";
    attempt();
    void tick().then(() => (box?.focus({ preventScroll: true }), seen()));
  }

  // ---- Kept, or left ----
  let el = $state<HTMLElement>();
  let was: HTMLElement | null = null;
  let finished = false;
  let busy = $state(false);
  let keepable = $derived(!!good && !missing);
  function close() {
    if (kindsUi.calc !== ask) return;
    kindsUi.calc = null;
    backTo(was, ask.at);
  }
  function leave() {
    finished = true;
    close();
  }
  async function keep() {
    if (busy) return;
    clearTimeout(later);
    if (from === "text" && quiet) quiet = false;
    busy = true;
    if (from === "text" && text.trim()) attempt();
    await going;
    const g = good;
    if (!g || missing) {
      busy = false;
      const empty = tokens.find((x) => x.empty)?.slot;
      if (empty) (bySlot(empty)?.focus({ preventScroll: true }), (open = empty));
      return;
    }
    const of = fieldById(self ?? "");
    const { unit: _u, decimals: _d, by_hand: _h, ...rest } = of?.options ?? {};
    // (Said to be chosen by hand only where it isn't what it would be: the rest follows what it is made of.)
    const chosen = g.gives !== "number" ? [] : mine.filter((x) => (x === "unit" ? !sameUnit(written.unit, made.unit) : (written.decimals ?? null) !== (made.decimals ?? null)));
    const options: FieldOptions = { ...rest, calc: $state.snapshot(g.tree) as Calc, ...(g.gives === "number" ? written : {}), ...(chosen.length ? { by_hand: chosen } : {}) };
    const same = of && hadCalc && sameCalc(hadCalc, g.tree) && (of.options.unit ?? "") === (options.unit ?? "") && (of.options.decimals ?? null) === (options.decimals ?? null) && (of.options.by_hand ?? []).join() === chosen.join();
    const ok = same || (self == null ? !!(await addField(kind, { name, type: "calc", options })) : await changeField(self, { options }));
    busy = false;
    if (ok) leave();
  }
  function goBack() {
    kindsUi.change = { kind, field: self ?? "new", at: ask.at, ...(self == null ? { name } : {}) };
    kindsUi.calc = null;
  }
  onDestroy(() => {
    clearTimeout(later);
    if (!finished && touched) kindsUi.begun.set(draftKey, { say, text, typing, unit, decimals, mine } satisfies Draft);
  });
  $effect(() => {
    // (Taken out meanwhile: an Undo, another window.)
    const k = store.kindById(kind);
    if (!k || k.gone_at != null || (self != null && fieldById(self)?.gone_at !== null)) leave();
  });
  $effect(() => pushLayer(leave, { back: goBack }));
  $effect(() => {
    was = document.activeElement as HTMLElement | null;
    // (Begun, it isn't lost to a click beside it.)
    const away = (e: PointerEvent) => !touched && !el?.contains(e.target as Node) && leave();
    const soon = setTimeout(() => addEventListener("pointerdown", away, true));
    requestAnimationFrame(() => kindsUi.calc === ask && !el?.contains(document.activeElement) && void (typing && box ? (box.focus({ preventScroll: true }), box.setSelectionRange(text.length, text.length), seen()) : el?.focus({ preventScroll: true })));
    return () => {
      clearTimeout(soon);
      removeEventListener("pointerdown", away, true);
    };
  });
  /** Enter still held from what opened it, or from the choice before: nothing is taken unseen. */
  function held(e: KeyboardEvent) {
    if (e.key === "Enter" && e.repeat) (e.preventDefault(), e.stopPropagation());
  }
  function keys(e: KeyboardEvent) {
    if (composing(e) || e.defaultPrevented) return;
    const at = e.target as HTMLElement;
    const field = at === box;
    const z = e.ctrlKey && !e.altKey && !e.metaKey ? latinKey(e) : "";
    // (In a field, its own words.)
    if ((z === "z" || z === "y") && !(at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      e.stopPropagation();
      return z === "z" && !e.shiftKey ? backOne(before, after) : backOne(after, before);
    }
    if (field && here.offers.length) {
      const n = here.offers.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        return void (offerAt = e.key === "ArrowDown" ? (offerAt + 1) % n : (Math.max(offerAt, 0) + n - 1) % n);
      }
      if ((e.key === "Enter" && offerAt >= 0 && !e.ctrlKey) || (e.key === "Tab" && !e.shiftKey && (offerAt >= 0 || begun))) {
        e.preventDefault();
        return put(here.offers[Math.max(offerAt, 0)]);
      }
    }
    if (e.key === "Enter" && !e.altKey && !e.shiftKey && (e.ctrlKey || !at.closest("button"))) {
      e.preventDefault();
      e.stopPropagation();
      void keep();
    }
  }
  const DECIMALS = [null, 0, 1, 2] as const;
  /** Unfolded where the card can grow no more: brought in sight as it opens, over its buttons. */
  function inSight(node: HTMLElement) {
    const over = performance.now() + 420;
    let frame = 0;
    const go = () => {
      node.scrollIntoView({ block: "nearest" });
      if (performance.now() < over) frame = requestAnimationFrame(go);
    };
    frame = requestAnimationFrame(go);
    return { destroy: () => cancelAnimationFrame(frame) };
  }
</script>

{#if store.kindById(kind)}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (its keys, from anywhere in it) -->
  <div class="calc-card" role="dialog" tabindex="-1" aria-label={t("{name}, a calculation", { name })} aria-describedby="calc-says" bind:this={el} use:atWord={{ at: ask.at, motion }} transition:pop|global={motion} onkeydowncapture={held} onkeydown={keys}>
    <div use:easeHeight={{ grow: 240, shrink: 220 }}>
      <div class="in">
        <div class="top">
          <button class="back" aria-label={t("Back to “Change…”")} data-tip={t("Back to “Change…”")} onclick={goBack}><Icon name="chev-left" size={15} stroke={2.2} /></button>
          <span class="name">{name}</span>
        </div>
        <p class="visually-hidden" id="calc-says">{say ? readAloud(say, d) : text}</p>

        {#if bare}
          <p class="note">{t("It needs a number to work with: go back and add a detail, like a price.")}</p>
        {:else if say}
          <div class="says" class:old={from === "text" && !!refused} in:fade={{ duration: reduced() ? 0 : 160 }}>
            {#each tokens as x, i (x.slot ?? `words ${i}`)}
              <span class="bit" animate:flip={{ duration: reduced() ? 0 : 200 }} in:fade={{ duration: 160 }}>
                {#if x.slot && (x.empty || choosable(x.slot))}
                  {@const at = x.slot}
                  <button class="chip" class:sign={at.startsWith("sign")} class:empty={x.empty} data-slot={at} aria-haspopup="true" aria-expanded={open === at} aria-label={at.startsWith("sign") ? x.label : t("{label}: {words}", { label: x.label, words: x.words })} onclick={() => (open = open === at ? null : at)}>
                    {#key x.words}<span class="word" in:fade={{ duration: 140 }}>{x.words}</span>{/key}{#if !at.startsWith("sign")}<Icon name="chev-down" size={12} stroke={2.2} />{/if}
                  </button>
                {:else if x.slot}<b>{x.words}</b>{:else}{x.words}{/if}{#if x.comma}<span class="comma">,</span>{/if}
              </span>
            {/each}
          </div>
          {#if say.as === "cross" && !say.only && say.how !== "share" && say.how !== "take" && asksOf(d, wayOf(d, say.through)?.there ?? null, self).length}
            <div transition:fold={{ duration: 200 }}>
              <button class="where" data-slot="only" aria-haspopup="true" aria-expanded={open === "only"} onclick={() => (open = open === "only" ? null : "only")}><Icon name="plus" size={14} stroke={1.9} />{t("Only where…")}</button>
            </div>
          {:else if say.as === "own" && say.first && say.then.every((x) => x.part)}
            <div transition:fold={{ duration: 200 }}>
              <button class="where" data-slot="more" aria-haspopup="true" aria-expanded={open === "more"} onclick={() => (open = open === "more" ? null : "more")}><Icon name="plus" size={14} stroke={1.9} />{t("Go on calculating")}</button>
            </div>
          {/if}
        {:else}
          <p class="note" in:fade={{ duration: 160 }}>{t("Written by hand.")} <button class="link" onclick={byChoice}>{t("Choose instead")}</button></p>
        {/if}

        {#if typing && !bare}
          <div class="opens" transition:fold={{ duration: 240 }} use:inSight>
            <div class="typed">
              <textarea
                rows="1"
                bind:this={box}
                bind:value={text}
                use:tall={text}
                class:wrong={!!refused && !quiet && from === "text"}
                maxlength="10000"
                autocomplete="off"
                spellcheck="false"
                placeholder={t("A detail’s name, then + − × ÷")}
                aria-label={t("Written out")}
                aria-invalid={!!refused && !quiet}
                aria-describedby="calc-result"
                aria-controls="calc-offers"
                aria-activedescendant={offerAt >= 0 ? `calc-offer-${offerAt}` : undefined}
                oninput={typed}
                onkeyup={(e) => /^(Arrow(Left|Right)|Home|End)$/.test(e.key) && seen()}
                onclick={seen}
                onblur={(e) => (e.relatedTarget as HTMLElement | null)?.closest(".foot") || tidied()}
              ></textarea>
              <!-- svelte-ignore a11y_no_static_element_interactions (a press in it leaves the keyboard in the field) -->
              <div class="offers" id="calc-offers" role="listbox" tabindex="-1" aria-label={t("Details")} onpointerdown={(e) => e.preventDefault()} onmousedown={(e) => e.preventDefault()}>
                {#each here.offers as o, i (o.name)}
                  <!-- svelte-ignore a11y_click_events_have_key_events (the field has the keys) -->
                  <span class="offer" class:on={i === offerAt} id="calc-offer-{i}" role="option" tabindex="-1" aria-selected={i === offerAt} onclick={() => put(o)}>{o.name}{#if begun && i === Math.max(offerAt, 0)}<kbd>Tab</kbd>{/if}</span>
                {/each}
              </div>
            </div>
          </div>
        {/if}

        {#if !bare}
          <div class="result" id="calc-result" aria-live="polite" aria-atomic="true" class:old={quiet}>
            {#if refused && !quiet}
              <p class="why">{refused.why === "gone" ? "" : vaultWords(refused)} {remedy(refused, name) || (from === "text" ? helped(refused, text, kind, d) : "")}{#if meant}{" "}<button class="link" onclick={correct}>{t("Did you mean “{name}”?", { name: meant.name })}</button>{/if}</p>
            {:else if missing}
              <p class="wait">{t("Choose what is missing.")}</p>
            {:else if seenAs && !on}
              <p class="wait">{t("There is nothing to try it on yet.")}</p>
            {:else if on && shown}
              <span class="of"><ThingSign look={on} /><span class="who">{on.name}</span></span>
              {#if shown.as === "why"}<span class="none">{shown.why}</span>
              {:else if shown.as === "nothing"}<span class="none">{t("Nothing on this one yet")}</span>
              {:else if shown.as === "tick"}<span class="dc-tick" class:on={shown.on} role="img" aria-label={shown.on ? t("Yes") : t("No")}></span>
              {:else if "text" in shown}{#key shown.text}<b class="value" in:fade={{ duration: 180 }}>{shown.text}</b>{/key}{/if}
            {/if}
          </div>
          <div class="aside">
            <button class="link" aria-expanded={typing} onclick={unfold}>{t("Write it")}</button>
            {#if seenAs?.gives === "number"}<button class="link" aria-expanded={units} onclick={() => (units = !units)} in:fade={{ duration: 160 }}>{t("Unit and decimals")}</button>{/if}
          </div>
        {/if}
        {#if units && seenAs?.gives === "number"}
          <div class="opens" transition:fold={{ duration: 240 }} use:inSight>
            <label class="line"><span>{t("Unit")}</span><input class="unit" bind:value={unit} maxlength="12" autocomplete="off" spellcheck="false" placeholder="€, kg, h" oninput={() => own("unit")} onfocus={step} /></label>
            <div class="line">
              <span>{t("Decimals")}</span>
              <div class="seg" role="radiogroup" aria-label={t("Decimals")}>
                {#each DECIMALS as n (n)}<button role="radio" aria-checked={decimals === n} class:on={decimals === n} onclick={() => (step(), own("decimals"), (decimals = n))}>{n ?? t("As it comes")}</button>{/each}
              </div>
            </div>
          </div>
        {/if}

        <div class="foot">
          <button class="plain" data-tip-keys="Esc" onclick={leave}>{t("Leave it")}</button>
          {#if !bare}<button class="strong" aria-disabled={!keepable} class:off={!keepable && !quiet} data-tip-keys="Enter" onclick={() => void keep()}>{t("Keep")}</button>{/if}
        </div>
      </div>
    </div>

    {#each open && by ? [{ open, by }] : [] as at (at.open)}
      {#if at.open === "only" || at.open === "cond"}
        {@const cross = say?.as === "cross" ? say : null}
        <CalcWhere by={at.by} label={cross ? t("Only where…") : t("When (a condition)")} {d} kind={cross ? (wayOf(d, cross.through)?.there ?? null) : kind} {self} now={cross ? cross.only : say?.as === "if" ? say.cond : null} none={!!cross && cross.how !== "share"} onPick={choose} onClose={shut} />
      {:else}
        <CalcPick by={at.by} label={tokens.find((x) => x.slot === at.open)?.label ?? t("Sign")} {groups} typed={typedPart} onPick={pick} onClose={shut} />
      {/if}
    {/each}
  </div>
{/if}

<style>
  .calc-card {
    position: absolute;
    z-index: 61;
    box-sizing: border-box;
    width: 352px;
    max-width: calc(100% - 16px);
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow:
      var(--pop-shadow),
      0 0 0 1px color-mix(in srgb, var(--ink) 6%, transparent);
    color: var(--ink);
    font: 400 var(--t-md) / 1.45 var(--sans);
    outline: 0;
  }
  .in {
    padding: 10px 16px 0;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 30px;
    margin-left: -8px;
  }
  .back {
    flex: none;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--icon);
    cursor: pointer;
  }
  .back:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .name {
    min-width: 0;
    overflow: hidden;
    font: 600 17px / 24px var(--serif);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .says {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
    font-size: var(--t-base);
    color: var(--muted);
    transition: opacity 0.16s;
  }
  .says.old,
  .result.old {
    opacity: 0.45;
  }
  .bit {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    min-height: 32px;
  }
  .chip + .comma {
    margin-left: 3px;
  }
  .bit b {
    font-weight: 600;
    color: var(--ink);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    box-sizing: border-box;
    min-width: 0;
    max-width: 100%;
    height: 32px;
    padding: 0 8px 0 10px;
    border: 1px solid color-mix(in srgb, var(--ink) 12%, var(--line));
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font: 600 var(--t-base) / 1 var(--sans);
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 0.14s,
      border-color 0.14s;
  }
  .chip:hover {
    background: var(--hover);
  }
  .chip[aria-expanded="true"] {
    border-color: var(--focus-ring);
    box-shadow: inset 0 0 0 0.5px var(--focus-ring);
  }
  .chip :global(svg) {
    flex: none;
    color: var(--muted);
  }
  .chip.sign {
    justify-content: center;
    min-width: 32px;
    padding: 0 6px;
  }
  .chip.empty {
    border-style: dashed;
    border-color: var(--box);
    color: var(--muted);
    font-weight: 500;
  }
  .word {
    overflow: hidden;
    line-height: 20px;
    text-overflow: ellipsis;
  }
  .where {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 30px;
    margin: 6px 0 0 -7px;
    padding: 0 10px 0 7px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }
  .where:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .note,
  .why,
  .wait {
    margin: 0;
    color: var(--muted);
  }
  .note {
    margin-top: 10px;
  }
  .why {
    color: var(--late-ink);
  }
  .typed {
    padding-top: 10px;
  }
  textarea {
    display: block;
    box-sizing: border-box;
    width: 100%;
    margin: 0;
    padding: 6px 9px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--card);
    color: var(--ink);
    font: 400 var(--t-base) / 20px var(--sans);
    overflow: hidden auto;
    resize: none;
    scrollbar-width: thin;
    outline: 0;
  }
  textarea:focus {
    border-color: var(--focus-ring);
    box-shadow: inset 0 0 0 0.5px var(--focus-ring);
  }
  textarea.wrong {
    border-color: var(--late-ink);
    box-shadow: none;
  }
  textarea::placeholder {
    color: var(--muted);
  }
  .offers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-top: 8px;
    outline: 0;
  }
  .offers:empty {
    display: none;
  }
  .offer {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    max-width: 100%;
    padding: 0 8px;
    border-radius: var(--r-sm);
    background: var(--chip);
    color: var(--soft);
    font-size: var(--t-sm);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
  }
  .offer:is(:hover, .on) {
    color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--focus-ring);
  }
  kbd {
    color: var(--muted);
    font: 400 var(--t-xs) / 1 var(--sans);
  }
  .result {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
    margin: 12px -16px 0;
    padding: 8px 16px;
    box-sizing: border-box;
    border-block: 1px solid var(--line);
    transition: opacity 0.16s;
  }
  .of {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: var(--soft);
  }
  .who {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .value {
    flex: none;
    max-width: 60%;
    overflow: hidden;
    font-size: 16px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .none {
    color: var(--muted);
    text-align: right;
  }
  .aside {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    margin-top: 8px;
  }
  .link {
    padding: 4px 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: inherit;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .link:hover,
  .link[aria-expanded="true"] {
    color: var(--ink);
  }
  .why .link {
    padding: 0;
    color: var(--ink);
    text-align: left;
  }
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 36px;
    color: var(--muted);
  }
  .unit {
    box-sizing: border-box;
    width: 96px;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    outline: 0;
  }
  .unit:focus {
    border-color: var(--focus-ring);
    box-shadow: inset 0 0 0 0.5px var(--focus-ring);
  }
  .seg {
    display: flex;
    padding: 2px;
    border-radius: var(--r-sm);
    background: var(--chip);
  }
  .seg button {
    min-width: 26px;
    height: 24px;
    padding: 0 7px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--soft);
    font: inherit;
    font-size: var(--t-sm);
    cursor: pointer;
  }
  .seg button.on {
    background: var(--card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  /* (In a low window the rest scrolls behind it: always one press away.) */
  .note + .foot {
    margin-top: 6px;
  }
  /* (Over the buttons, which stay at the card's foot.) */
  .opens {
    scroll-margin-bottom: 56px;
  }
  .foot {
    position: sticky;
    z-index: 3;
    bottom: 0;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin: 2px -16px 0;
    padding: 8px 16px 12px;
    border-radius: 0 0 var(--r-lg) var(--r-lg);
    background: var(--card);
  }
  .foot button {
    height: 32px;
    padding: 0 14px;
    border: 1px solid transparent;
    border-radius: var(--r-md);
    font: 500 var(--t-md) / 1 var(--sans);
    cursor: pointer;
    transition:
      opacity 0.16s,
      background-color 0.14s;
  }
  .plain {
    background: transparent;
    color: var(--soft);
  }
  .plain:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .strong {
    background: var(--ink);
    color: var(--card);
  }
  .strong.off {
    opacity: 0.4;
  }
  @media (prefers-reduced-motion: reduce) {
    .says,
    .result,
    .chip,
    .foot button {
      transition: none;
    }
  }
</style>
