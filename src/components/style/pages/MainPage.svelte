<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The Style panel's main page: on a board, whether it changes every board's look or this
  // board's own (with its name, and "Use the main look" when it has its own); then the theme
  // (Light + Dark style), the dark-mode switch, our
  // styles and yours, the background, then the chosen background's own options in a card under
  // the tiles (colours; watercolour: our five, yours, More mixes, Customise; your picture), and,
  // outside it (they're the board's), what holds the notes, note size and the new notes' colour.
  import Icon from "../../Icon.svelte";
  import LookSwatch from "../LookSwatch.svelte";
  import StyleCard from "../parts/StyleCard.svelte";
  import Seg from "../parts/Seg.svelte";
  import Paging from "../parts/Paging.svelte";
  import TimeField from "../../TimeField.svelte";
  import StyleFooter from "../parts/StyleFooter.svelte";
  import MixCard from "../parts/MixCard.svelte";
  import { look, type PanelPage } from "../../../lib/look.svelte";
  import { store, SIZES, type NoteSize } from "../../../lib/store.svelte";
  import { BACKGROUNDS, background, OUR_STYLES, WC_OURS, WC_MOODS, sameLook, type BgKind, type Held, type Look, type SavedMix } from "../../../lib/looks";
  import { arrive, deal, easeHeight, fadeQuick, fold, glideRing, leave, sink, titleIn, titleOut } from "../../../lib/motion";
  import { swatchesFor } from "../../../lib/palette";
  import type { PaletteName } from "../../../lib/types";
  import { t, tMaybe } from "../../../lib/i18n.svelte";

  let { go }: { go: (p: PanelPage) => void } = $props();
  const uid = $props.id();

  // ---- Every board or this board ----
  // (Only once the space has a board besides its main one, or the board showing has a look of
  // its own, or Customise this board… asked for it: without boards, the panel is 1.2.2's.)
  let boardKey = $derived(look.showKey != null && (store.hasBoards || look.hasOwn(look.showKey) || look.scopePicked) ? look.showKey : null);
  // (The board the section names, kept while it folds away: in All, with nothing open.)
  let kept = "";
  let rowKey = $derived.by(() => (boardKey != null ? (kept = boardKey) : kept));
  let own = $derived(look.hasOwn(rowKey));
  let boardStatus = $derived(
    look.scope === "this" ? (own ? t("Its own look") : t("Starts from the main look")) : own ? t("Keeps its own look") : t("Shows the main look"),
  );

  let a = $derived(look.active);
  let bg = $derived(background(a.bg));
  let fromRef = $derived(look.activeFrom);

  // ---- Theme line ----
  let themeName = $derived(look.themeNameOf(look.board.theme));
  let pairChanged = $derived.by(() => {
    const p = look.themePair(look.board.theme);
    if (!p) return true;
    const sameDark = p.dark && look.board.dark ? sameLook(p.dark, look.board.dark) : !p.dark && !look.board.dark;
    return !sameLook(p.light, look.board.light) || !sameDark;
  });
  const nameFor = (l: Look | null, from: typeof fromRef) => {
    if (!l) return t("Same as light");
    const n = look.nameOf(from);
    const base = look.baseOf(from);
    if (n && base && sameLook(base, l)) return n;
    // Changed: its background and colour ("Paper · Night").
    const b = tMaybe(background(l.bg).name);
    return l.bg === "watercolour" ? `${b} · ${l.wc?.name ? tMaybe(l.wc.name) : t("your colours")}` : l.bg === "picture" ? t("Your picture") : `${b} · ${l.colour === "Custom" ? t("custom") : tMaybe(l.colour)}`;
  };

  // ---- Background chips: each shows its own texture (in the colour you have, when it's yours) ----
  function chipLook(k: BgKind): Look {
    if (k === a.bg) return a;
    if (k === "watercolour") return { bg: k, colour: "", held: "auto", wc: look.wc };
    if (k === "picture") return { bg: k, colour: "", held: "auto", picture: picture ?? undefined };
    return { bg: k, colour: background(k).palette[0].name, held: "auto" };
  }
  // Your picture: the tile shows it (with a small import mark); without one that can be shown
  // (none yet, one outside Dobo's folders, one gone), the tile is a dashed "Import a picture"
  // that opens the picker straight away.
  let usable = $derived(look.usable(a.picture));
  let picture = $derived(a.bg === "picture" ? (usable ? a.picture! : null) : look.ownPicture);
  const pickBg = (k: BgKind) => (k === "picture" && !picture ? look.pickPicture() : look.setBg(k));
  /** The card's title: the background's own ("Cork · colours", "Your picture"); a picture
   * background without a picture it can show (a style from a .ztheme comes without its picture)
   * says what to do. */
  let cardTitle = $derived(bg.key === "picture" && !usable ? t("Import a picture") : tMaybe(bg.colourLabel));
  // The picture tile's two names. ("Import a picture" never leaves "picture" alone on a line.)
  let importName = $derived(t("Import a picture").replace(/ (\S+)$/, " $1"));
  let yourName = $derived(t("Your picture"));
  /** The tiles' names: the picture's says what clicking it does until you have one. */
  const tileName = (k: BgKind) => (k === "picture" ? (picture ? yourName : importName) : tMaybe(background(k).name));

  // ---- Colours of the background ----
  let customInput = $state<HTMLInputElement>();
  let swatchCols = $derived(bg.palette.length + (a.colour === "Custom" ? 1 : 0));

  // ---- Watercolour ----
  let wc = $derived(look.wc);
  const sameMix = (c: string[]) => c.join("|") === wc.colours.join("|");
  let yoursPage = $state(0);
  let yoursCells = $derived<(SavedMix | null)[]>([...look.mixes, null]);
  let yoursPages = $derived(Math.max(1, Math.ceil(yoursCells.length / 5)));
  let yoursShown = $derived(yoursCells.slice(yoursPage * 5, yoursPage * 5 + 5));
  let nowOn = $derived.by(() => {
    const mine0 = wc.name ? look.mixes.find((m) => m.name === wc.name && sameMix(m.colours)) : null;
    if (mine0) return { name: mine0.name, from: t("one of yours") };
    if (WC_OURS.some((m) => sameMix(m.colours))) return { name: tMaybe(WC_OURS.find((m) => sameMix(m.colours))!.name), from: t("one of ours") };
    const mood = WC_MOODS.flatMap((m) => m.mixes).find((m) => sameMix(m.colours));
    if (mood) return { name: tMaybe(mood.name), from: t("from More mixes") };
    const mine = look.mixes.find((m) => sameMix(m.colours));
    if (mine) return { name: mine.name, from: t("one of yours") };
    return { name: t("Your own colours"), from: t("from Customise") };
  });

  // ---- New notes ----
  let nn = $derived(look.newNoteColour);
  let nnTab = $state<PaletteName | "turns">("turns");
  $effect.pre(() => {
    nnTab = nn?.palette ?? "turns";
  });
  let nnSwatches = $derived(nnTab === "turns" ? [] : swatchesFor(nnTab, store.custom));

  // Two lines for "By hours".
  let dm = $derived(look.darkMode);
  let sizes = $derived<{ key: NoteSize; label: string; size: number; title: string }[]>([
    { key: "compact", label: "A", size: 13, title: t("Small notes") },
    { key: "comfortable", label: "A", size: 16, title: t("Normal notes") },
    { key: "large", label: "A", size: 19, title: t("Large notes") },
  ]);
  void SIZES;
</script>

<div class="body">
  <!-- On a board: what the panel changes, every board's look or this board's own. (Not in All
       with nothing open: both main boards show there.) -->
  {#if boardKey != null}
    <section class="sec" transition:fold={{ gap: 20 }}>
      <div class="row-h">
        <span class="lbl">{t("Apply to")}</span>
        <Seg
          label={t("Apply to")}
          value={look.scope}
          options={[
            { key: "every", label: t("Every board"), title: t("Every board without a look of its own") },
            { key: "this", label: t("This board"), title: t("Only {name}", { name: look.boardName(rowKey) }) },
          ]}
          onPick={(s) => look.setScope(s)}
        />
      </div>
      <!-- The board: its look, its name, and what the panel does to it, on two lines that stay
           the same whatever it says (Use the main look comes and goes beside the name). -->
      <div class="where">
        <span class="wsw"><LookSwatch look={look.showActive} w={34} h={26} /></span>
        <b class="wn" data-tip={look.boardName(rowKey)} data-tip-cut>{look.boardName(rowKey)}</b>
        <span class="wl">
          {#if own && look.scope === "this"}
            <button class="link" transition:fadeQuick={{ duration: 160 }} onclick={() => look.useMainLook(rowKey)}>{t("Use the main look")}</button>
          {/if}
        </span>
        <span class="stack ws">
          {#key boardStatus}
            <span class="muted" in:titleIn out:titleOut>{boardStatus}</span>
          {/key}
        </span>
      </div>
    </section>
  {/if}

  <!-- Theme: the Light style and the Dark style. -->
  <section class="sec">
    <div class="row-h">
      <span class="lbl">{t("Theme · {name}", { name: themeName ? (pairChanged ? t("{name}, changed", { name: themeName }) : themeName) : t("your own pair") })}</span>
      <button class="to" onclick={() => go("themes")}>{t("Themes")} <Icon name="chev-right" size={13} stroke={2.2} /></button>
    </div>
    <div class="themeline">
      <button class="half" class:now={!look.editingDark} data-tip={t("Change the Light style")} onclick={() => ((look.editHalf = "light"), go("edit-theme"))}>
        <span class="hsw"><LookSwatch look={look.board.light} w={30} h={22} /></span>
        <span class="ht"><small>{t("Light")}</small><b>{nameFor(look.board.light, look.board.lightFrom)}</b></span>
      </button>
      <button class="half" class:now={look.editingDark} data-tip={t("Change the Dark style")} onclick={() => ((look.editHalf = "dark"), go("edit-theme"))}>
        <span class="hsw"><LookSwatch look={look.board.dark ?? look.board.light} w={30} h={22} /></span>
        <span class="ht"><small>{t("Dark")}</small><b>{nameFor(look.board.dark, look.board.darkFrom)}</b></span>
      </button>
    </div>
  </section>

  <!-- Appearance (light / dark): changes the app and the notes; the board only via the theme's
       Dark style. The same setting as Settings › Appearance and the header's sun/moon. -->
  <section class="sec">
    <div class="row-h">
      <span class="lbl">{t("Appearance")}</span>
      <Seg
        label={t("Appearance")}
        value={dm.mode}
        options={[
          { key: "windows", label: "Windows", title: t("Follow Windows") },
          { key: "hours", label: t("By hours"), title: t("Dark between two times") },
          { key: "light", label: t("Light"), title: t("Always light") },
          { key: "dark", label: t("Dark"), title: t("Always dark") },
        ]}
        onPick={(m) => look.setDarkMode({ ...dm, mode: m })}
      />
    </div>
    {#if dm.mode === "hours"}
      <div class="hours" transition:fold={{ gap: 8, duration: 260 }}>
        <span>{t("Dark from")}</span>
        <TimeField variant="panel" label={t("Dark from")} value={dm.from} onChange={(v) => look.setDarkMode({ ...dm, from: v })} />
        <span>{t("to")}</span>
        <TimeField variant="panel" label={t("Dark until")} value={dm.until} onChange={(v) => look.setDarkMode({ ...dm, until: v })} />
      </div>
    {/if}
  </section>

  <!-- Our styles, then yours. -->
  <section class="sec">
    <span class="lbl">{t("Our styles")}</span>
    <div class="grid3" use:glideRing={fromRef?.kind === "ours" ? fromRef.id : null}>
      {#each OUR_STYLES as s (s.id)}
        <StyleCard name={tMaybe(s.name)} look={s.look} selected={fromRef?.kind === "ours" && fromRef.id === s.id} onPick={() => look.pickStyle({ kind: "ours", id: s.id })} />
      {/each}
    </div>
    {#if look.styles.length}
      <div class="yours" transition:fold={{ gap: 8 }}>
      <span class="lbl sub">{t("Your styles")}</span>
      <div class="grid3" use:glideRing={fromRef?.kind === "yours" ? fromRef.id : null}>
        {#each look.styles as s (s.id)}
          <StyleCard
            yours
            name={s.name}
            look={s.look}
            selected={fromRef?.kind === "yours" && fromRef.id === s.id}
            onPick={() => look.pickStyle({ kind: "yours", id: s.id })}
            onRename={(n) => look.renameStyle(s.id, n)}
            menu={[
              { icon: "check", label: t("Use this style"), run: () => look.pickStyle({ kind: "yours", id: s.id }) },
              { id: "rename", icon: "lines", label: t("Rename"), run: () => {} },
              { icon: "copy", label: t("Duplicate"), run: () => look.duplicateStyle(s.id) },
              { icon: "trash", label: t("Delete…"), danger: true, run: () => look.deleteStyle(s.id) },
            ]}
          />
        {/each}
      </div>
      </div>
    {/if}
  </section>

  <!-- Background: the tiles, then the chosen one's own options in a card below them, titled
       with its name (the tile keeps its ring). -->
  <section class="sec">
    <span class="lbl">{t("Background")}</span>
    <!-- (When a name takes one line fewer, your first picture's "Your picture", the card below
         glides up instead of jumping.) -->
    <div use:easeHeight={{ clip: false }}>
    <div class="bgs" use:glideRing={a.bg}>
      {#each BACKGROUNDS as b (b.key)}
        {@const on = a.bg === b.key}
        {@const name = tileName(b.key)}
        {#if b.key === "picture"}
          <button class="bgc" data-sel={on} aria-pressed={on} data-tip={picture ? t("Your picture") : t("Import a picture…")} onclick={() => pickBg(b.key)}>
            {#if picture}
              <span class="bgsw" data-ring><LookSwatch look={chipLook(b.key)} w={76} h={30} /><span class="badge"><Icon name="import" size={10} stroke={2.4} /></span></span>
            {:else}
              <span class="bgsw imp" data-ring><Icon name="import" size={15} stroke={2} /></span>
            {/if}
            <!-- (Room for both names, "Your picture" in bold: the first import changes only the
                 card below, never this row.) -->
            <span class="bgn" class:on={on && !!picture}><span>{name}</span><span class="ghost" aria-hidden="true">{importName}</span><span class="ghost b" aria-hidden="true">{yourName}</span></span>
          </button>
        {:else}
          <button class="bgc" data-sel={on} aria-pressed={on} data-tip={tMaybe(b.name)} onclick={() => pickBg(b.key)}>
            <span class="bgsw" data-ring><LookSwatch look={chipLook(b.key)} w={76} h={30} /></span>
            <span class="bgn" class:on><span>{name}</span><span class="ghost b" aria-hidden="true">{name}</span></span>
          </button>
        {/if}
      {/each}
    </div>
    </div>

    <div class="opts" role="group" aria-labelledby="{uid}-opts" use:easeHeight>
      <div class="opts-in">
        <div class="row-h">
          <span class="stack" id="{uid}-opts">
            {#key cardTitle}
              <span class="lbl" in:titleIn out:titleOut>{cardTitle}</span>
            {/key}
          </span>
          {#if bg.custom}
            <span class="muted which" transition:fadeQuick={{ duration: 180 }}>
              <button class:on={a.colour !== "Custom"} onclick={() => a.colour === "Custom" && look.setColour(bg.palette[0].name)}>{t("Ours")}</button>
              ·
              <button class:on={a.colour === "Custom"} onclick={() => customInput?.click()}>{t("Custom")}</button>
              <input class="visually-hidden" type="color" bind:this={customInput} value={a.colour === "Custom" ? (a.custom ?? "#888888").toLowerCase() : bg.palette[0].hex.toLowerCase()} onchange={(e) => look.setCustom(e.currentTarget.value)} tabindex="-1" aria-label={t("Custom colour")} />
            </span>
          {/if}
        </div>
        <div class="stack">
          {#key bg.key}
            <div class="rowbox" out:sink>
              {#if bg.key === "watercolour"}
                <div class="wc">
                  <div class="defs" use:glideRing={wc.colours.join("|")}>
                    {#each WC_OURS as m, i (m.name)}
                      <button class="def" data-sel={sameMix(m.colours)} aria-pressed={sameMix(m.colours)} data-tip={tMaybe(m.name)} onclick={() => look.pickMix(m.colours, m.name, "Scattered")} in:deal={{ i }}>
                        <span class="dsw" data-ring><LookSwatch look={{ bg: "watercolour", colour: "", held: "auto", wc: { ...wc, colours: m.colours, pattern: "Scattered" } }} w={58} h={46} /></span>
                        <span class="dn">{tMaybe(m.name)}</span>
                      </button>
                    {/each}
                  </div>
                  <div class="row-h">
                    <span class="lbl">{t("Yours")}</span>
                    <Paging page={yoursPage} pages={yoursPages} label={t("of yours")} onPage={(p) => (yoursPage = p)} />
                  </div>
                  <div class="defs" use:glideRing={wc.colours.join("|") + yoursPage}>
                    {#each yoursShown as m, i (m?.id ?? "make")}
                      {#if m}
                        <MixCard mix={m} selected={sameMix(m.colours)} {i} />
                      {:else}
                        <button class="def" data-tip={t("Make your own in Customise")} onclick={() => go("customise")} in:deal={{ i }}>
                          <span class="newmix"><Icon name="plus" size={14} stroke={2.2} /></span>
                          <span class="dn">{t("Make one")}</span>
                        </button>
                      {/if}
                    {/each}
                  </div>
                  <div class="nowon">
                    <LookSwatch look={a} w={46} h={28} />
                    <span><b>{nowOn.name}</b> <span class="muted">{t("is on your board · {from}", { from: nowOn.from })}</span></span>
                  </div>
                  <div class="repaint">
                    <button class="btn2" onclick={() => look.repaint()}><Icon name="brush" size={14} stroke={1.9} />{t("Repaint")}</button>
                    <span class="muted">{t("Same colours, a fresh painting.")}</span>
                  </div>
                  <button class="go" onclick={() => go("more")}>
                    <Icon name="grid" size={20} />
                    <span style="flex: 1"><b>{t("More mixes")}</b><span class="sub">{t("14 mixes, grouped by mood")}</span></span>
                    <Icon name="chev-right" size={16} stroke={2} />
                  </button>
                  <button class="go" onclick={() => go("customise")}>
                    <Icon name="settings" size={20} />
                    <span style="flex: 1"><b>{t("Customise")}</b><span class="sub">{t("Another pattern, your own colours")}</span></span>
                    <Icon name="chev-right" size={16} stroke={2} />
                  </button>
                </div>
              {:else if bg.key === "picture"}
                <div class="pic">
                  {#if usable}
                    <span class="picsw"><LookSwatch look={a} w={120} h={68} /></span>
                  {:else}
                    <button class="picsw none" tabindex="-1" aria-hidden="true" onclick={() => look.pickPicture()}><Icon name="import" size={20} stroke={1.9} /></button>
                  {/if}
                  <div class="pict">
                    <button class="btn2" onclick={() => look.pickPicture()}><Icon name="import" size={14} />{usable ? t("Another picture…") : t("Import a picture…")}</button>
                    <span class="muted">{t("Softened and dimmed so your notes stay easy to read.")}</span>
                  </div>
                </div>
              {:else}
                <div class="sws" style:grid-template-columns="repeat({swatchCols}, minmax(0, 1fr))" use:glideRing={a.colour + (a.custom ?? "")}>
                  {#each bg.palette as c, i (c.name)}
                    {@const l = { bg: bg.key, colour: c.name, held: "auto" } as Look}
                    <button class="sw" data-sel={a.colour === c.name} aria-pressed={a.colour === c.name} data-tip={tMaybe(c.name)} aria-label={tMaybe(c.name)} onclick={() => look.setColour(c.name)} in:deal={{ i }} data-ring>
                      <LookSwatch look={l} w={70} h={30} />
                    </button>
                  {/each}
                  {#if a.colour === "Custom"}
                    <button class="sw" data-sel="true" aria-pressed="true" data-tip={t("Your colour · click to change it")} aria-label={t("Custom colour")} onclick={() => customInput?.click()} in:deal={{ i: bg.palette.length }} data-ring>
                      <LookSwatch look={a} w={70} h={30} />
                    </button>
                  {/if}
                </div>
                <span class="cname muted">{a.colour === "Custom" ? t("Custom · {hex}", { hex: a.custom ?? "" }) : tMaybe(a.colour)}</span>
              {/if}
            </div>
          {/key}
        </div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="row-h">
      <span class="lbl">{t("Notes held by")}</span>
      <Seg
        label={t("Notes held by")}
        value={a.held}
        options={[
          { key: "auto", label: t("Auto"), title: t("As the background likes ({how})", { how: background(a.bg).auto === "none" ? t("nothing") : background(a.bg).auto === "pins" ? t("pins") : t("tape") }) },
          { key: "pins", label: t("Pins") },
          { key: "tape", label: t("Tape") },
          { key: "none", label: t("None") },
        ] as { key: Held; label: string; title?: string }[]}
        onPick={(h) => look.setHeld(h)}
      />
    </div>
    <div class="row-h">
      <span class="lbl">{t("Note size")}</span>
      <Seg serif label={t("Note size")} value={store.size} options={sizes} onPick={(s) => store.setSetting("note_size", s)} />
    </div>
  </section>

  <section class="sec">
    <div class="row-h">
      <span class="lbl">{t("New notes start in")}</span>
      <span class="muted which">
        {#each [["turns", "Turns", "Each new note takes the next colour"], ["soft", "Soft", "Soft colours"], ["vivid", "Vivid", "Vivid colours"], ["custom", "Custom", "Custom colours"]] as const as [k, label, tip], i (k)}
          {#if i}·{/if}
          <button class:on={nnTab === k} data-tip={t(tip)} onclick={() => (k === "turns" ? ((nnTab = "turns"), look.setNewNoteColour(null)) : (nnTab = k as PaletteName))}>{t(label)}</button>
        {/each}
      </span>
    </div>
    <!-- Turns ⇄ a palette: the old row fades out of the way, the new one comes in, the room eases. -->
    <div use:easeHeight>
    <div class="nn-stack">
    {#key nnTab}
    <div class="nn-face" in:arrive={{ delay: 90, duration: 240, y: 4 }} out:leave={{ duration: 120, y: 0 }}>
    {#if nnTab === "turns"}
      <span class="muted">{t("Each new note takes the next colour in turn.")}</span>
    {:else}
      <div class="nn">
        {#each nnSwatches as s (s.key)}
          {@const on = nn?.palette === nnTab && nn.color === s.key}
          <button class="nsw" class:on aria-pressed={on} data-tip={tMaybe(s.name)} aria-label={tMaybe(s.name)} onclick={() => look.setNewNoteColour({ palette: nnTab as PaletteName, color: s.key })}>
            <span style:background={look.dark ? s.dark.bg : s.light.bg}><i style:background={s.light.dot}></i></span>
          </button>
        {/each}
      </div>
    {/if}
    </div>
    {/key}
    </div>
    </div>
  </section>
</div>

<StyleFooter />

<style>
  .lbl.sub {
    margin-top: 4px;
  }
  /* The board the panel is on: its look, its name and what the panel does to it. */
  .where {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: auto auto;
    align-items: baseline;
    column-gap: 10px;
    row-gap: 1px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--chip);
    font-size: 12.5px;
    line-height: 1.3;
  }
  .wsw {
    position: relative;
    grid-row: 1 / span 2;
    align-self: center;
    display: flex;
    border-radius: 6px;
    overflow: hidden;
  }
  /* (Its edge over the picture, so a pale look still shows on the row.) */
  .wsw::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 12%, transparent);
  }
  /* (Dark: a dark look on the dark row needs a clearer edge.) */
  :global([data-mode="dark"]) .wsw::after {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 20%, transparent);
  }
  .wn {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .wl {
    display: flex;
    justify-content: flex-end;
  }
  .wl .link {
    white-space: nowrap;
  }
  .ws {
    grid-column: 2 / span 2;
    min-width: 0;
    white-space: nowrap;
  }
  .yours {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .nn-stack {
    position: relative;
    display: grid;
  }
  .nn-face {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .to {
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font-size: 12px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    cursor: pointer;
  }
  .themeline {
    display: flex;
    gap: 8px;
    padding: 6px;
    border-radius: 12px;
    background: var(--chip);
  }
  /* (Each half's words from the top, so « Clair » and « Sombre » share a line when one name
     takes two: « Papier / sombre » at the narrowest window.) */
  .half {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 6px 8px;
    border: 0;
    border-radius: 9px;
    background: var(--card);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
    transition: box-shadow 0.2s;
  }
  .half.now {
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 0 0 1.5px var(--ink);
  }
  /* Centred on the label and the name's first line (13 + 15 px), as it was on one line. */
  .hsw {
    flex: none;
    margin-top: 3px;
    border-radius: 5px;
    overflow: hidden;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
  }
  .ht {
    min-width: 0;
    font-size: 12px;
    line-height: 1.25;
  }
  .ht small {
    display: block;
    font-size: 10.5px;
    color: var(--muted);
  }
  /* (A second line in a narrow panel rather than a cut name: « Papier / sombre ».) */
  .ht b {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .hours {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    font-size: 12.5px;
    color: var(--soft);
  }
  .bgs {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px 8px;
  }
  .bgc {
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    cursor: pointer;
  }
  .bgsw {
    position: relative;
    display: block;
    width: 100%;
    border-radius: 8px;
    overflow: hidden;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
    transition: transform 0.15s var(--ease-out);
  }
  .bgc:hover .bgsw {
    transform: translateY(-1px);
  }
  /* No picture yet: a dashed tile to import one (the same dashes as "Make one"). */
  .bgsw.imp {
    box-sizing: border-box;
    height: 30px;
    border: 1.5px dashed color-mix(in srgb, var(--ink) 22%, transparent);
    box-shadow: none;
    color: var(--muted);
    display: grid;
    place-items: center;
    transition: transform 0.15s var(--ease-out), border-color 0.15s, color 0.15s;
  }
  .bgc:hover .bgsw.imp {
    border-color: color-mix(in srgb, var(--ink) 40%, transparent);
    color: var(--ink);
  }
  /* Your picture: its own thumbnail, with a small import mark in the corner. */
  .badge {
    position: absolute;
    right: 3px;
    bottom: 3px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--card);
    color: var(--ink);
    display: grid;
    place-items: center;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  }
  /* (A long name, "Import a picture", takes two balanced lines; the swatches stay in line.)
     The name in bold is laid out under it, unseen: picked, a name never takes another line nor
     moves (the box is the bold one's). Never wider than its tile: nothing pokes past the grid's
     edge, and a focus ring never covers a letter. */
  .bgn {
    display: grid;
    width: max-content;
    max-width: 100%;
    font-size: 11px;
    line-height: 1.25;
    text-align: center;
    text-wrap: balance;
  }
  .bgn > span {
    grid-area: 1 / 1;
  }
  .bgn > .ghost {
    visibility: hidden;
  }
  .bgn > .ghost.b,
  .bgn.on > span {
    font-weight: 600;
  }
  /* The chosen background's own options: a soft card under the tiles, titled with its name.
     Notes held by and the rest stay outside (they're the board's). */
  .opts {
    margin-top: 6px;
    border-radius: 12px;
    background: var(--chip);
  }
  .opts-in {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 10px;
  }
  .opts .go {
    background: var(--card);
  }
  .opts .go:hover {
    background: color-mix(in srgb, var(--chip) 45%, var(--card));
  }
  .stack {
    display: grid;
  }
  .stack > :global(*) {
    grid-area: 1 / 1;
  }
  .which {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .which button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 12px;
    cursor: pointer;
    text-underline-offset: 2px;
  }
  .which button:hover {
    color: var(--ink);
  }
  .which button.on {
    color: var(--ink);
    font-weight: 600;
  }
  .rowbox {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .sws {
    position: relative;
    display: grid;
    gap: 8px;
  }
  .sw {
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    overflow: hidden;
    cursor: pointer;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
    background: none;
  }
  .sw :global(.sw) {
    width: 100% !important;
  }
  .cname {
    font-size: 11.5px;
  }
  .wc {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .defs {
    position: relative;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
    align-items: start;
  }
  .def {
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--soft);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    font-size: 11px;
    line-height: 1.25;
    text-align: center;
  }
  .dsw {
    display: block;
    width: 100%;
    border-radius: 8px;
    overflow: hidden;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
  }
  /* Our mixes' names and "Make one" on one line, centred under their painting (a long one may
     take the gap beside it). */
  .dn {
    white-space: nowrap;
  }
  .newmix {
    width: 100%;
    height: 46px;
    border-radius: 8px;
    border: 1.5px dashed color-mix(in srgb, var(--ink) 22%, transparent);
    color: var(--muted);
    display: grid;
    place-items: center;
  }
  .nowon {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--card);
    font-size: 12.5px;
  }
  .nowon > :global(.sw) {
    border-radius: 6px;
    box-shadow: 0 0 0 2px var(--card), 0 0 0 3.5px var(--ink);
  }
  .nowon b {
    font-weight: 600;
  }
  .repaint {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .pic {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  /* (Narrow, the picture gives way so the button stays on one line, inside the card: French
     "Importer une image…" at 380 px.) */
  .picsw {
    flex: 0 1 120px;
    min-width: 64px;
    border-radius: 9px;
    overflow: hidden;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
  }
  .picsw > :global(.sw) {
    width: 100% !important;
  }
  .picsw.none {
    box-sizing: border-box;
    height: 68px;
    padding: 0;
    border: 1.5px dashed color-mix(in srgb, var(--ink) 22%, transparent);
    background: none;
    box-shadow: none;
    color: var(--muted);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: border-color 0.15s, color 0.15s;
  }
  .picsw.none:hover {
    border-color: color-mix(in srgb, var(--ink) 40%, transparent);
    color: var(--ink);
  }
  .pict {
    flex: 1 1 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  .pict .btn2 {
    white-space: nowrap;
  }
  .nn {
    display: grid;
    grid-template-columns: repeat(10, minmax(0, 1fr));
    gap: 5px;
  }
  .nsw {
    aspect-ratio: 1;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 50%;
    background: none;
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: border-color 0.15s, transform 0.15s var(--ease-out);
  }
  .nsw:hover {
    transform: scale(1.06);
  }
  .nsw.on {
    border-color: var(--ink);
  }
  .nsw span {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    display: grid;
    place-items: center;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
  }
  .nsw i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
</style>
