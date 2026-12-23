<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // One detail of a kind, changed or being added (KindChange): its name, its type, what that type needs (a
  // number's unit, a choice's list, what a link goes to), whether it is always there, and taken out. Each
  // change is kept as it is made; a new one is kept whole by "Add". A calculation is made on a card of its
  // own (`kindsUi.calc`). What was typed before its type changed and isn't of it is told, and seen; the
  // calculations that read it are named before it is taken out.
  import { tick, untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import { misread } from "../../lib/cells";
  import { composing } from "../../lib/compose";
  import { i18n, list, t, type Key } from "../../lib/i18n.svelte";
  import { addField, changeField, changeOptions, fieldById, fieldsOf, linkTo, liveKinds, newHex, readersOf, takeOutField } from "../../lib/kinds.svelte";
  import { kindsUi } from "../../lib/kindsUi.svelte";
  import { changesType, FIELD_TYPES, typeWord, unitAfter, type AskedType } from "../../lib/kindWords.svelte";
  import { ListData } from "../../lib/lists.svelte";
  import { fold } from "../../lib/motion";
  import { noteTitle } from "../../lib/names";
  import { store } from "../../lib/store.svelte";
  import { openThing } from "../../lib/trail.svelte";
  import type { FieldOptions, FieldType } from "../../lib/types";

  let {
    kind,
    field,
    called,
    onDone,
    onCalc,
  }: {
    kind: string;
    /** Its id ("new": one being added). */
    field: string | "new";
    /** One being added, come back from its calculation: its name, as it was. */
    called?: string;
    onDone: () => void;
    onCalc: (name: string) => void;
  } = $props();

  const fresh = untrack(() => field === "new");
  let f = $derived(fresh ? undefined : fieldById(field));
  let name = $state(untrack(() => (fresh ? (called ?? "") : (fieldById(field)?.name ?? ""))));
  let type = $state<AskedType>(untrack(() => (called ? "calc" : "text")));
  /** What a new link goes to (null: anything), or a kind made with it, by its name. */
  let to = $state<string | null>(null);
  let making = $state(false);
  let made = $state("");
  let madeAt = $state<HTMLInputElement>();
  let shownType = $derived(f ? f.type : type);
  let options = $derived(f?.options ?? {});
  let unit = $state(untrack(() => (fieldById(field)?.options.unit ?? "").trim()));
  let decimals = $derived(options.decimals ?? null);
  let choices = $derived(options.choices ?? []);
  let another = $state("");
  let busy = false;
  let others = $derived(liveKinds());
  let taken = $derived(fresh && fieldsOf(kind).some((x) => x.name.toLowerCase() === name.trim().toLowerCase()));
  const types = fresh ? FIELD_TYPES : FIELD_TYPES.filter((x) => x !== "link" && x !== "calc");
  /** The kind a link goes to, or comes from (its other side). */
  let linked = $derived(f?.type === "link" ? f.options.to : f?.type === "back" ? fieldById(f.options.of ?? "")?.kind : null);
  let linkedName = $derived(others.find((k) => k.id === linked)?.name);

  const set = (o: FieldOptions) => f && void changeOptions(f.id, () => o);
  type Choices = NonNullable<FieldOptions["choices"]>;
  /** (From the choices there by its turn: two changes made quickly are both kept.) */
  const setChoices = (to: (now: Choices) => Choices) => f && void changeOptions(f.id, (o) => ({ choices: to(o.choices ?? []) }));
  function rename() {
    const n = name.trim();
    if (!f || n === f.name) return;
    if (!n) return void (name = f.name);
    void changeField(f.id, { name: n }).then((ok) => ok || (name = f?.name ?? n));
  }
  function keepUnit() {
    const u = unitAfter(unit, i18n.lang);
    if (f && u !== (f.options.unit ?? "")) set({ unit: u });
  }
  function pickType(x: AskedType) {
    if (fresh) type = x;
    else if (f && x !== f.type) void changeField(f.id, { type: x });
  }
  async function add() {
    const n = name.trim();
    if (!n || taken || busy || lacks) return;
    if (type === "calc") return onCalc(n);
    busy = true;
    const u = unitAfter(unit, i18n.lang);
    const o: FieldOptions = type === "number" ? (u ? { unit: u } : {}) : type === "choice" ? { choices: [] } : type === "link" ? { to, back: null, many: false } : {};
    const id = await addField(kind, { name: n, type, options: o, ...(type === "link" && making ? { make: made } : {}) });
    busy = false;
    if (id) onDone();
  }
  /** Its kind is to be made, and has no name yet. */
  let lacks = $derived(type === "link" && making && !made.trim());
  /** (Another kind of that name is there: it is the one meant.) */
  async function make() {
    making = true;
    to = null;
    await tick();
    madeAt?.focus({ preventScroll: true });
  }
  /** One that goes to anything, told what it goes to. */
  async function say(kind: { to: string } | { make: string }) {
    if (!f || busy || ("make" in kind && !kind.make.trim())) return;
    busy = true;
    const ok = await linkTo(f.id, kind);
    busy = false;
    if (ok) ((making = false), void kept(".back", ".types, .make"));
  }

  // ---- What was typed before it was of this type ----
  const ODD: Partial<Record<FieldType, Key>> = {
    number: "{n} aren’t numbers: they stay as they were typed.",
    date: "{n} aren’t dates: they stay as they were typed.",
    choice: "{n} aren’t among the choices: they stay as they were typed.",
    tick: "{n} aren’t yes or no: they stay as they were typed.",
  };
  const data = new ListData(() => ({ kind }));
  let asks = $derived(!!f && f.type in ODD);
  $effect(() => (asks ? data.start() : undefined));
  let odd = $derived.by(() => {
    const is = f;
    if (!is || !asks) return [];
    return data.lines.flatMap((l) => {
      const words = misread(is, l.cells[is.id]);
      return words == null ? [] : [{ id: l.id, name: noteTitle(l.note), words }];
    });
  });
  let seeing = $state(false);
  function openIt(note: number) {
    kindsUi.change = null;
    void openThing({ note }, "link");
  }

  // ---- Taken out ----
  let asking = $state(false);
  let stay = $state<HTMLButtonElement>();
  let out = $state<HTMLButtonElement>();
  let readers = $derived(f ? readersOf(f.id) : []);
  const NAMED = 4;
  let readerNames = $derived.by(() => {
    const names = readers.map((r) => t("“{name}” ({kind})", { name: r.name, kind: store.kindById(r.kind)?.name ?? "" }));
    return list(names.length > NAMED + 1 ? [...names.slice(0, NAMED), t("{n} other calculations", { n: names.length - NAMED })] : names);
  });
  function takeOut() {
    // (Told before the page turns back: it is no one's then.)
    const id = f?.id;
    if (id) void takeOutField(id).then(() => kept(".add", `[data-field="${id}"]`));
    onDone();
  }
  /** What had the keyboard goes with the change (`from`, folding away): it stays in the card. */
  async function kept(on: string, from: string) {
    await tick();
    if (document.activeElement === document.body || document.activeElement?.closest(from)) document.querySelector<HTMLElement>(`.kind-change ${on}`)?.focus({ preventScroll: true });
  }
  async function askOut(yes: boolean) {
    if (yes && !readers.length) return takeOut();
    asking = yes;
    await tick();
    (yes ? stay : out)?.focus({ preventScroll: true });
    (yes ? stay : out)?.scrollIntoView({ block: "nearest" });
  }
  function addChoice() {
    const n = another.trim();
    another = "";
    const id = newHex(4);
    if (n && !choices.some((c) => c.name === n)) setChoices((now) => (now.some((c) => c.name === n) ? now : [...now, { id, name: n }]));
  }
  function renameChoice(id: string, said: string) {
    const n = said.trim();
    if (n && n !== choices.find((c) => c.id === id)?.name) setChoices((now) => now.map((c) => (c.id === id ? { ...c, name: n } : c)));
  }
  const enter = (e: KeyboardEvent, run: () => void) => {
    if (composing(e) || e.key !== "Enter") return;
    e.preventDefault();
    run();
  };
  function focusNew(el: HTMLInputElement) {
    if (fresh) requestAnimationFrame(() => el.focus({ preventScroll: true }));
  }
</script>

<label class="line"
  ><span>{t("Name")}</span><input class="field" bind:value={name} use:focusNew maxlength="80" autocomplete="off" spellcheck="false" placeholder={t("Author, price, status…")} onblur={rename} onkeydown={(e) => enter(e, fresh ? () => void add() : rename)} /></label
>

{#snippet kinds(anything: boolean, take: (id: string | null) => void)}
  <div class="types" role="radiogroup" aria-label={t("It goes to")} transition:fold>
    <span class="to">{t("It goes to")}</span>
    <button role="radio" aria-checked={anything && !making} class:on={anything && !making} onclick={() => ((making = false), take(null))}>{t("Anything")}</button>
    {#each others as k (k.id)}<button role="radio" aria-checked={fresh && to === k.id} class:on={fresh && to === k.id} onclick={() => ((making = false), take(k.id))}>{k.name}</button>{/each}
    <button role="radio" aria-checked={making} class:on={making} onclick={() => void make()}>{t("Make a new one…")}</button>
  </div>
  {#if making}
    <div class="make" transition:fold>
      <input class="field" bind:this={madeAt} bind:value={made} maxlength="80" autocomplete="off" spellcheck="false" placeholder={t("Author, client, place…")} aria-label={t("What it goes to")} onkeydown={(e) => enter(e, () => void (fresh ? add() : say({ make: made })))} />
      {#if !fresh}<button class="strong" disabled={!made.trim()} onclick={() => void say({ make: made })}>{t("Use it")}</button>{/if}
    </div>
  {/if}
{/snippet}

{#if fresh || (f && changesType(f))}
  <div class="types" role="radiogroup" aria-label={t("What goes in it")}>
    {#each types as x (x)}
      <button role="radio" aria-checked={shownType === x} class:on={shownType === x} onclick={() => pickType(x)}>{t(typeWord(x))}</button>
    {/each}
  </div>
{:else if f}
  <p class="line"><span>{t("What goes in it")}</span><b>{t(typeWord(f.type))}{linkedName ? ` › ${linkedName}` : ""}</b></p>
{/if}

{#if f && odd.length}
  <div class="odd" transition:fold>
    <p>{t(ODD[f.type]!, { n: odd.length })} <button class="link" aria-expanded={seeing} onclick={() => (seeing = !seeing)}>{seeing ? t("Hide them") : t("See them")}</button></p>
    {#if seeing}
      <div class="those" transition:fold>
        {#each odd as o (o.id)}
          <button class="that" onclick={() => openIt(o.id)}><span class="who">{o.name}</span><span class="words">{o.words}</span></button>
        {/each}
      </div>
    {/if}
  </div>
{/if}

{#if shownType === "number"}
  <div transition:fold>
    <label class="line"><span>{t("Unit")}</span><input class="field short" bind:value={unit} maxlength="12" autocomplete="off" spellcheck="false" placeholder="€, kg, h" onblur={keepUnit} onkeydown={(e) => enter(e, fresh ? () => void add() : keepUnit)} /></label>
    {#if f}
      <div class="line">
        <span>{t("Decimals")}</span>
        <div class="seg" role="radiogroup" aria-label={t("Decimals")}>
          {#each [null, 0, 1, 2] as n (n)}<button role="radio" aria-checked={decimals === n} class:on={decimals === n} onclick={() => set({ decimals: n ?? undefined })}>{n ?? t("As typed")}</button>{/each}
        </div>
      </div>
    {/if}
  </div>
{:else if shownType === "choice" && f}
  <div class="choices" transition:fold>
    {#each choices as c (c.id)}
      <div class="choice" transition:fold>
        <input class="field" value={c.name} maxlength="80" autocomplete="off" spellcheck="false" aria-label={t("Choice “{name}”", { name: c.name })} onblur={(e) => renameChoice(c.id, e.currentTarget.value)} onkeydown={(e) => enter(e, () => renameChoice(c.id, (e.currentTarget as HTMLInputElement).value))} />
        <button class="x" aria-label={t("Take “{name}” off", { name: c.name })} onclick={() => setChoices((now) => now.filter((x) => x.id !== c.id))}><Icon name="close" size={12} stroke={2} /></button>
      </div>
    {/each}
    <div class="choice"><input class="field" bind:value={another} maxlength="80" autocomplete="off" spellcheck="false" placeholder={t("Add a choice")} aria-label={t("Add a choice")} onblur={addChoice} onkeydown={(e) => enter(e, addChoice)} /></div>
  </div>
{:else if shownType === "link" && fresh}
  {@render kinds(to == null, (id) => (to = id))}
{:else if f?.type === "link" && f.options.to == null}
  <div transition:fold>
    {@render kinds(true, (id) => id && void say({ to: id }))}
    <p class="hint">{t("What it names already becomes one too.")}</p>
  </div>
{/if}

{#if fresh}
  <div class="foot"><button class="strong" disabled={!name.trim() || taken || lacks} onclick={() => void add()}>{type === "calc" ? t("Next (a calculation)") : t("Add")}</button></div>
{:else if f}
  {#if f.type === "calc"}<button class="act" onclick={() => onCalc(f!.name)}>{t("Change the calculation…")}</button>{/if}
  {#if f.type === "link"}
    <label class="check"><input type="checkbox" checked={!!f.options.many} onchange={(e) => set({ many: e.currentTarget.checked })} /><span class="box" aria-hidden="true"><Icon name="check" size={11} stroke={3} /></span>{t("Several at once")}</label>
  {/if}
  <label class="check"><input type="checkbox" checked={!f.quiet} onchange={(e) => void changeField(f!.id, { quiet: !e.currentTarget.checked })} /><span class="box" aria-hidden="true"><Icon name="check" size={11} stroke={3} /></span>{t("Always shown, even empty")}</label>
  {#if !asking}
    <button class="act danger" bind:this={out} transition:fold={{ y: 0 }} onclick={() => void askOut(true)}>{t("Take this detail out")}</button>
  {:else}
    <div class="ask" transition:fold={{ y: 0 }}>
      <p>{t("{names} read it: they will be empty until it is back, or until you change them.", { n: readers.length, names: readerNames })}</p>
      <div class="acts"><button bind:this={stay} onclick={() => void askOut(false)}>{t("Leave it")}</button><button class="strong" onclick={takeOut}>{t("Take it out")}</button></div>
    </div>
  {/if}
{/if}

<style>
  .line {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px 12px;
    min-height: 36px;
    margin: 0;
    padding: 0 10px;
    font-size: var(--t-md);
    color: var(--muted);
  }
  .line:has(> .field:not(.short)) {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .line b {
    font-weight: 500;
    color: var(--ink);
  }
  .field {
    box-sizing: border-box;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    outline: 0;
  }
  .field.short {
    width: 96px;
  }
  .field:focus {
    border-color: var(--focus-ring);
    box-shadow: inset 0 0 0 0.5px var(--focus-ring);
  }
  .field::placeholder {
    color: var(--muted);
    opacity: 0.75;
  }
  .types {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px 10px 8px;
  }
  .to {
    flex-basis: 100%;
    font-size: var(--t-md);
    color: var(--muted);
  }
  .types button {
    height: 28px;
    max-width: 100%;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--soft);
    font: inherit;
    font-size: 12.5px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }
  .types button:hover {
    border-color: color-mix(in srgb, var(--ink) 22%, var(--line));
  }
  .types button.on {
    border-color: transparent;
    background: var(--ink);
    color: var(--card);
  }
  .seg {
    display: flex;
    padding: 2px;
    border-radius: var(--r-sm);
    background: var(--chip);
  }
  .seg button {
    height: 24px;
    min-width: 26px;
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
  .choices {
    padding: 2px 10px 6px;
  }
  .choice {
    position: relative;
    box-sizing: border-box;
    height: 36px;
    padding: 3px 0;
  }
  .choice:has(.x) .field {
    padding-right: 32px;
  }
  .x {
    position: absolute;
    top: 6px;
    right: 3px;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }
  .x:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .check {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 10px;
    border-radius: var(--r-md);
    font-size: var(--t-md);
    color: var(--ink);
    cursor: pointer;
  }
  .check:hover,
  .act:hover {
    background: var(--hover);
  }
  .check input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .box {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    width: 16px;
    height: 16px;
    border: 1.5px solid var(--box);
    border-radius: 4px;
    color: transparent;
  }
  .check input:checked + .box {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--card);
  }
  .check input:focus-visible + .box {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .act {
    display: block;
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
  }
  .act.danger {
    color: var(--late-ink);
  }
  .odd p,
  .ask p,
  .hint {
    margin: 4px 10px 8px;
    font-size: var(--t-md);
    line-height: 1.5;
    color: var(--soft);
  }
  .hint {
    margin-top: 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--ink) 35%, transparent);
    text-underline-offset: 3px;
    white-space: nowrap;
    cursor: pointer;
  }
  .link:hover {
    text-decoration-color: currentColor;
  }
  .those {
    max-height: 170px;
    margin: 0 0 6px;
    overflow: hidden auto;
    scrollbar-width: thin;
  }
  .that {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    text-align: left;
    cursor: pointer;
  }
  .that:hover {
    background: var(--hover);
  }
  .that:focus-visible {
    outline-offset: -2px;
  }
  .that span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .that .words {
    color: var(--muted);
    text-align: right;
  }
  .make {
    display: flex;
    gap: 8px;
    padding: 0 10px 8px;
  }
  .make .field {
    flex: 1;
    min-width: 0;
  }
  .acts {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 0 10px 4px;
  }
  .acts button {
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    color: var(--ink);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
  }
  .acts .strong {
    border-color: transparent;
    background: var(--danger-fill);
    color: #fff;
  }
  .foot {
    display: flex;
    justify-content: flex-end;
    padding: 6px 10px 4px;
  }
  .strong {
    height: 30px;
    padding: 0 14px;
    border: 0;
    border-radius: var(--r-sm);
    background: var(--ink);
    color: var(--card);
    font: inherit;
    font-size: var(--t-md);
    font-weight: 500;
    cursor: pointer;
  }
  .strong:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
