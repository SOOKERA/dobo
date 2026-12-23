<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  import { getContext, untrack } from "svelte";
  import { roving } from "../lib/gridkeys";
  import Icon from "./Icon.svelte";
  import { store } from "../lib/store.svelte";
  import { swatchesFor, defaultCustom, groundKey, groundOf, groundRuleOf, groundSwatch } from "../lib/palette";
  import { pushLayer } from "../lib/layers";
  import { closeOnLeave, keepInView, modal } from "../lib/modal";
  import { raiseSlot } from "../lib/raiseSlot";
  import { look } from "../lib/look.svelte";
  import { hexToRgb, rgbStrToHex } from "../lib/looks";
  import { saveNotePicture } from "../lib/snapshot";
  import type { Note, PaletteName, Paper } from "../lib/types";
  import { fadeQuick, fold, pop } from "../lib/motion";
  import { t, tMaybe } from "../lib/i18n.svelte";
  import { noteTitle } from "../lib/names";
  import { atPointer, type Point } from "../lib/rightclick.svelte";
  import { noteAsText } from "../lib/astext";
  import { placeUi, type PickFor } from "../lib/placeUi.svelte";
  import { roomUnder } from "../lib/cardPlace";
  import { ROOM } from "../lib/boardTop";
  import { WALL_CTX, type WallCtx } from "../lib/wallMenus.svelte";
  import { wall } from "../lib/wall.svelte";
  import { showOnItsBoard, wallsFor } from "../lib/wallTrip.svelte";
  import { inMemory } from "../lib/sample";
  import { keysAfter } from "../lib/keys";
  import { makeBoard, openHere, unmakeBoard } from "../lib/things.svelte";
  import { opensAsPage } from "../lib/wayIn";
  import { kindLines } from "../lib/kindLines.svelte";

  const papers: [Paper, "Plain" | "Ruled" | "Grid" | "Antique"][] = [
    ["plain", "Plain"],
    ["ruled", "Ruled"],
    ["grid", "Grid"],
    ["antique", "Antique"],
  ];
  let saving = $state(false);
  async function picture() {
    const card = cardOf();
    if (!card || saving) return;
    saving = true;
    onClose();
    try {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await saveNotePicture(card, noteTitle(note));
    } catch (e) {
      store.showToast(() => t("Couldn’t save the picture: {error}", { error: String(e) }));
    } finally {
      saving = false;
    }
  }

  // (`at`: opened by a right-click, at the pointer; else under its ⋯. `card`: its note's card, when
  // the menu is drawn away from it: on a Wall, in the Wall's own layer at 100 %. `picture` false:
  // no "Save as a picture" (a far card's menu on a Wall: only its map is drawn). `onAdd`: opens
  // the note's own "+ Add" (NoteCard); none, no "Add": a far card on a Wall is only its map, with
  // no field to open, and zoomed in its own menu has it.)
  let {
    note,
    onClose,
    at = null,
    card = null,
    picture: canPicture = true,
    onAdd = null,
  }: { note: Note; onClose: () => void; at?: Point | null; card?: HTMLElement | null; picture?: boolean; onAdd?: (() => void) | null } = $props();
  const cardOf = () => card ?? (menuEl?.closest(".card") as HTMLElement | null);
  /** On a Wall: its order (to the front, to the back) in place of its width, a Columns idea (the
   * Wall has its own width handles). */
  const onWall = getContext<WallCtx | undefined>(WALL_CTX);
  /** How it comes in: from above, or from below when it opens above the pointer. */
  const motion = { y: -4 };

  // Opens on the note's own palette tab.
  let tab = $state<PaletteName>(untrack(() => note.palette));
  /** What its swatches colour: the dot by its title (the note's colour), or the whole card (its
   * card colour, `Note.ground`). Always opens on the dot. */
  let target = $state<"dot" | "card">("dot");
  let onCard = $derived(target === "card");
  function paletteOf(ground: string | undefined): PaletteName | null {
    const p = ground?.split(":")[0];
    return p === "soft" || p === "vivid" || p === "custom" ? p : null;
  }
  let groundSw = $derived(groundSwatch(note.ground, store.custom));
  /** A swatch's name, said as a card's on Card ("Coral card", « Carte Corail »). */
  const swName = (name: string, key = "") => (onCard ? (tab === "soft" && key === "Paper" ? t("No card colour") : t("{name} card", { name: tMaybe(name) })) : tMaybe(name));
  /** Dot or Card: the tabs go to that one's palette (the card's, when it has one). */
  function aim(to: "dot" | "card") {
    if (target === to) return;
    target = to;
    editing = null;
    tab = to === "dot" ? note.palette : (paletteOf(note.ground) ?? tab);
  }
  /** On Card, Soft's Paper is the card's own paper: no card colour. */
  const isPaper = (key: string) => tab === "soft" && key === "Paper";
  function pick(key: string) {
    if (onCard) return store.setGround(note, isPaper(key) ? "" : groundKey(tab, key));
    return store.setColour(note, tab, key);
  }
  let editing = $state<number | null>(null);
  let draftName = $state("");
  let draftDot = $state("#c8643c");
  let menuEl: HTMLDivElement;
  /** Archive or Delete: the note leaves its board. Chosen with the keys on the columns, the board's
   * keyboard goes to the next note (else the one before), never left on nothing. 1.5.4 audit U-L4. */
  async function leave(e: MouseEvent, go: () => unknown) {
    // (By its number: once gone from the board, its card and this menu have no note any more.)
    const id = note.id;
    const give = e.detail === 0 && !onWall ? keysAfter(id) : null;
    onClose();
    await go();
    // (Still there: a board asked about, and kept.)
    if (store.noteById(id)?.archived !== false) give?.();
  }

  /** Opens as a page: every note but the Inbox (and the tour's samples, in memory only). D10. */
  let canPage = $derived(opensAsPage(note.id, store.inboxIds, inMemory));

  /** The board it is, when it is one: its menu says so, and what it does is done to both. */
  let ownBoard = $derived(store.boardOfNote(note));

  /** "Move to board…" or "Put on a wall…": the picker takes the menu's place. Opened at the
   * board's foot, the board was given room under its notes to show the menu (`keepInView`): the
   * picker holds it while it is open, so the board stays still and the picker by its note, never
   * gliding back under it as the menu goes. 1.5.7 audit M2. (Held for a stand-in of its own: the
   * menu, and the note's card, let go of what they hold.) "This is a…" the same. */
  function holdRoom(): (() => void) | undefined {
    const sc = menuEl.closest<HTMLElement>(ROOM);
    return sc && "room" in sc.dataset ? roomUnder(sc, document.createElement("i"), 0) : undefined;
  }
  function handOver(what: PickFor) {
    const r = menuEl.getBoundingClientRect();
    const keep = holdRoom();
    placeUi.openPicker({ x: r.left, y: r.top }, what, keep);
    onClose();
  }

  let isDark = $derived(look.dark);
  // (The Wall W1c: "Put on a wall…" when its space has a wall it isn't at home on; on a Wall, a
  // visitor's own ways: to its board, and off this wall, the note itself never touched.)
  let canWall = $derived(wallsFor(note));
  let visitorRow = $derived(onWall && wall.isPut(onWall.board, note) ? wall.noteRow(onWall.board, note.id) : undefined);

  let swatches = $derived(swatchesFor(tab, store.custom));
  let current = $derived(
    onCard ? (groundSw && paletteOf(note.ground) === tab ? groundSw.key : !note.ground && tab === "soft" ? "Paper" : null) : note.palette === tab ? note.color : null,
  );
  let pickedName = $derived(swatchesFor(note.palette, store.custom).find((s) => s.key === note.color)?.name ?? "");
  /** The name beside the switch: the dot's colour, or the card's (none: nothing). */
  let headName = $derived(onCard ? (groundSw ? tMaybe(groundSw.name) : note.ground ? "" : t("Paper")) : tMaybe(pickedName));

  $effect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (menuEl.contains(t)) return;
      if (t.closest(".more") && t.closest(".card") === cardOf()) return;
      onClose();
    };
    const pop = pushLayer(onClose);
    window.addEventListener("pointerdown", away, true);
    return () => {
      pop();
      window.removeEventListener("pointerdown", away, true);
    };
  });

  function startEdit(i: number) {
    editing = i;
    draftName = store.custom[i].name;
    draftDot = store.custom[i].dot;
  }
  async function saveEdit() {
    if (editing == null) return;
    const list = store.custom.map((c, i) => (i === editing ? { name: draftName.trim() || c.name, dot: draftDot } : c));
    await store.setCustom(list);
    await store.setColour(note, "custom", String(editing));
    // Kept with your colours (the same ones the watercolour Customise page shows).
    void look.addColour(hexToRgb(draftDot).join(","));
    editing = null;
  }
</script>

<!-- (The keyboard comes in, on the note's colour, and goes back to ⋯ when it closes. Opened near the
     board's foot, the board scrolls to show it whole, Archive and Delete included, as a task's menu does.) -->
<div
  class="menu"
  use:atPointer={{ at, motion }}
  transition:pop|global={motion}
  bind:this={menuEl}
  role="dialog"
  aria-label={t("Note options")}
  use:modal={{ initial: () => menuEl?.querySelector<HTMLElement>(".swatch.on") ?? menuEl?.querySelector<HTMLElement>(".swatch"), trap: false }}
  use:closeOnLeave={onClose}
  use:raiseSlot
  use:keepInView={[editing, tab, target, !!note.ground]}
>
  {#if onWall && visitorRow}
    <!-- (A visitor on a Wall: its own ways first, as the Calendar's line menu puts its board
         first, never under the fold of a long menu on a small window. W1c fix round, audit M2.) -->
    {@const row = visitorRow}
    <!-- (The board's own page is on its board already.) -->
    {#if wall.isVisitor(onWall.board, note)}
      <button
        class="item visitor-item"
        onclick={() => {
          onClose();
          showOnItsBoard(note.id, onWall.board);
        }}><span>{t("Show on its board")}</span><Icon name="chev-right" size={14} stroke={2.2} /></button
      >
    {/if}
    <button
      class="item visitor-item"
      onclick={() => {
        onClose();
        void wall.remove([row.id]);
      }}><span>{t("Take off this wall")}</span><Icon name="wall-off" size={14} /></button
    >
    <div class="divider"></div>
  {/if}
  <!-- (Dot or Card heads Colour: what the palettes below colour. At its right, the name of that
       one's colour (the card's own paper: "Paper").) -->
  <div class="row-head">
    <div class="seg aim" role="group" aria-label={t("Colour the dot or the card")} use:roving>
      <button class:on={!onCard} aria-pressed={!onCard} data-tip={t("The dot by its title")} onclick={() => aim("dot")}><span class="mini-dot" aria-hidden="true"></span>{t("Dot")}</button>
      <button class:on={onCard} aria-pressed={onCard} data-tip={t("The whole card")} onclick={() => aim("card")}><span class="mini-card" aria-hidden="true"></span>{t("Card")}</button>
    </div>
    {#key headName}<span class="picked" in:fadeQuick={{ duration: 140 }}>{headName}</span>{/key}
  </div>
  <div class="tabs" role="tablist" aria-label={t("Palette")} use:roving>
    {#each [["soft", "Soft"], ["vivid", "Vivid"], ["custom", "Custom"]] as const as [key, label] (key)}
      <button role="tab" id="palette-{key}" aria-controls="palette-swatches" class="tab" class:on={tab === key} aria-selected={tab === key} onclick={() => ((tab = key as PaletteName), (editing = null))}>{t(label)}</button>
    {/each}
  </div>
  <div class="swatches" id="palette-swatches" role="tabpanel" aria-labelledby="palette-{tab}">
    <!-- (Kept by place, not by name: from Dot to Card, or to another palette, each swatch eases
         into the next one's shape and colour instead of being swapped.) -->
    {#each swatches as s, i (i)}
      {@const tone = isDark ? s.dark : s.light}
      <button
        class="swatch"
        class:as-card={onCard}
        class:on={current === s.key}
        aria-label={current === s.key ? t("{name}, selected", { name: swName(s.name, s.key) }) : swName(s.name, s.key)}
        data-tip={swName(s.name, s.key)}
        style:--sw-rule={onCard ? (isPaper(s.key) ? "color-mix(in srgb, var(--ink) 28%, transparent)" : groundRuleOf(s, isDark)) : null}
        onclick={() => pick(s.key)}
        oncontextmenu={(e) => {
          // (Selected words right-clicked here: the Copy menu took it.)
          if (tab !== "custom" || onCard || e.defaultPrevented) return;
          e.preventDefault();
          startEdit(i);
        }}
      >
        <span class="disc" style:background={onCard ? (isPaper(s.key) ? "var(--card-plain)" : groundOf(s, isDark)) : tone.bg}><span style:background={s.light.dot}></span></span>
      </button>
    {/each}
  </div>
  {#if onCard && (note.ground || tab === "custom")}
    <!-- (Custom's colours are changed on Dot: said here. A card colour this version doesn't know (a
         newer Dobo's) can be taken off too.) -->
    <div class="custom-foot card-foot" transition:fold>
      <span>{tab === "custom" ? t("Edit these on Dot") : ""}</span>
      {#if note.ground}<button class="small" transition:fadeQuick={{ duration: 120 }} onclick={() => store.setGround(note, "")}>{t("No card colour")}</button>{/if}
    </div>
  {/if}
  {#if tab === "custom" && !onCard}
    <div transition:fold>
    {#if editing == null}
      <div class="custom-foot" transition:fold>
        <span>{t("Right-click a colour to change it")}</span>
        <button class="small" onclick={() => startEdit(Math.max(0, Number(current ?? 0)))}>{t("Edit")}</button>
      </div>
    {:else}
      <div transition:fold>
      <div class="editor">
        <label class="color-field">
          <span class="visually-hidden">{t("Colour")}</span>
          <input type="color" bind:value={draftDot} />
        </label>
        <label class="name-field">
          <span class="visually-hidden">{t("Name")}</span>
          <input type="text" bind:value={draftName} maxlength="18" />
        </label>
        <button class="small strong" onclick={saveEdit}>{t("Save")}</button>
      </div>
      {#if look.colours.length}
        <div class="yours" role="group" aria-label={t("Your colours")}>
          {#each look.colours.slice(0, 12) as c (c.rgb)}
            {@const hex = rgbStrToHex(c.rgb)}
            <button class="ydot" class:on={draftDot.toUpperCase() === hex} style:background={hex} data-tip={t("Your colour {hex}", { hex })} aria-label={t("Your colour {hex}", { hex })} onclick={() => (draftDot = hex.toLowerCase())}></button>
          {/each}
        </div>
      {/if}
      <button class="link" onclick={() => ((draftDot = defaultCustom[editing ?? 0].dot), (draftName = tMaybe(defaultCustom[editing ?? 0].name)))}>{t("Back to {name} (Soft)", { name: tMaybe(defaultCustom[editing ?? 0].name) })}</button>
      </div>
    {/if}
    </div>
  {/if}

  <div class="divider"></div>

  <div class="row-head">
    <span class="label">{t("Space")}</span>
    <div class="seg" role="group" aria-label={t("Space")}>
      <button class:on={note.space === "work"} aria-pressed={note.space === "work"} onclick={() => store.setNoteSpace(note, "work")}>{t("Work")}</button>
      <button class:on={note.space === "personal"} aria-pressed={note.space === "personal"} onclick={() => store.setNoteSpace(note, "personal")}>{t("Personal")}</button>
    </div>
  </div>

  <div class="row-head">
    <span class="label">{t("Paper")}</span>
    <div class="papers" role="radiogroup" use:roving aria-label={t("Paper")}>
      {#each papers as [key, label] (key)}
        <button role="radio" aria-checked={(note.paper ?? "plain") === key} class="paper p-{key}" class:on={(note.paper ?? "plain") === key} data-tip={t(label)} aria-label={t(label)} onclick={() => store.setPaper(note, key)}
          ><span></span></button
        >
      {/each}
    </div>
  </div>

  <div class="divider"></div>

  {#if onAdd}
    <!-- (Its own "+ Add" opens in the note, the keyboard in it: adding from a note's menu stays in
         the note, ARCHITECTURE §9. The menu, going, leaves the keyboard where it is: in the field by
         then.) -->
    {@const add = onAdd}
    <button
      class="item"
      onclick={() => {
        onClose();
        add();
      }}><span>{t("Add")}</span><Icon name="plus" size={14} /></button
    >
  {/if}
  {#if canPage}
    <!-- (Step B's one new line for a to-do user, under Add: the note opened as a page, over the
         board or the Wall, Back returning there. ARCHITECTURE §9, 12-menus.) -->
    <button
      class="item"
      onclick={(e) => {
        onClose();
        openHere(note.id, onWall ? "wall" : "menu", "page", false, e.detail > 0);
      }}><span>{t("Open as a page")}</span><Icon name="page" size={14} /></button
    >
  {/if}
  {#if ownBoard}
    {@const board = ownBoard}
    <button
      class="item"
      onclick={() => {
        onClose();
        openHere(note.id, onWall ? "wall" : "menu");
      }}><span>{t("Open the board")}</span><Icon name="board" size={14} /></button
    >
    <button
      class="item"
      onclick={() => {
        onClose();
        void unmakeBoard(board);
      }}><span>{t("Make it a note again")}</span></button
    >
  {:else if canPage && store.begun}
    <!-- (Once a first page exists, anywhere: a to-do user's menu has one new line. ARCHITECTURE §9.) -->
    <button
      class="item"
      onclick={() => {
        onClose();
        void makeBoard(note);
      }}><span>{t("Make it a board")}</span><Icon name="board" size={14} /></button
    >
  {/if}
  {#if canPage}
    <!-- ("This is a…": its question takes the menu's place.) -->
    {#each kindLines({ note: note.id }) as l (l.label)}
      <button
        class="item"
        onclick={() => {
          const r = menuEl.getBoundingClientRect();
          const keep = holdRoom();
          onClose();
          l.run({ x: r.left, y: r.top }, keep);
        }}><span>{l.label}</span>{#if l.icon}<Icon name={l.icon} size={14} />{/if}</button
      >
    {/each}
  {/if}
  {#if !store.inboxIds.has(note.id) && !inMemory(note.id) && (store.anyBoards || store.begun)}
    <!-- (The picker takes the menu's place. With no board at all, once a first page exists: the Inbox
         is somewhere to go, and back from.) -->
    <button
      class="item"
      onclick={() => handOver({ note: note.id })}><span>{t("Move to board…")}</span><Icon name="board" size={14} /></button
    >
  {/if}
  {#if canWall}
    <!-- (The picker of its space's walls takes the menu's place.) -->
    <button
      class="item"
      onclick={() => handOver({ wall: note.id })}><span>{t("Put on a wall…")}</span><Icon name="wall" size={14} /></button
    >
  {/if}
  {#if onWall}
    <button
      class="item"
      onclick={() => {
        onWall.order(note.id, true);
        onClose();
      }}><span>{t("Bring to the front")}</span><Icon name="to-front" size={14} /></button
    >
    <button
      class="item"
      onclick={() => {
        onWall.order(note.id, false);
        onClose();
      }}><span>{t("Send to the back")}</span><Icon name="to-back" size={14} /></button
    >
  {:else}
    <button
      class="item"
      onclick={() => {
        store.setWide(note, !note.wide);
        onClose();
      }}><span>{note.wide ? t("Make normal width") : t("Make wide")}</span><span class="keys">{t("or drag its edge")}</span></button
    >
  {/if}
  <button
    class="item"
    onclick={() => {
      store.setFolded(note, !note.folded);
      onClose();
    }}><span>{note.folded ? t("Unfold") : t("Fold to its title")}</span><span class="keys">F</span></button
  >
  <button
    class="item"
    onclick={() => {
      store.setDoneLast(note, !note.done_last);
      onClose();
    }}><span>{note.done_last ? t("Keep done tasks in place") : t("Move done tasks to the end")}</span></button
  >
  <button
    class="item"
    onclick={() => {
      store.saveTemplate(note);
      onClose();
    }}><span>{t("Save as a template")}</span><Icon name="template" size={14} /></button
  >
  {#if canPicture}
    <button class="item" onclick={picture} disabled={saving}><span>{t("Save as a picture")}</span><span class="keys">{t("copies it too")}</span></button>
  {/if}
  <button
    class="item"
    onclick={() => {
      void store.copy(noteAsText(noteTitle(note), store.itemsByNote.get(note.id) ?? [], (id) => store.stepsOf.get(id) ?? [], note.done_last));
      onClose();
    }}><span>{t("Copy as text")}</span></button
  >
  <button
    class="item"
    onclick={(e) => void leave(e, () => store.archive(note))}><span>{ownBoard ? t("Archive board") : t("Archive note")}</span></button
  >
  <!-- (No question: it goes to the Trash for 30 days, and the toast's Undo or the Trash's Put back
       brings it back. A note that is a board asks first: it says so, and what becomes of its notes.) -->
  <button
    class="item danger"
    onclick={(e) => void leave(e, () => store.deleteNote(note))}><span>{ownBoard ? t("Delete board…") : t("Delete note")}</span><Icon name="trash" size={14} /></button
  >
</div>

<style>
  .menu {
    /* (Opened in its card: a card colour is the card's, never its menu's.) */
    --card: var(--card-plain);
    position: absolute;
    top: 44px;
    right: -6px;
    width: 272px;
    z-index: 30;
    padding: var(--s3);
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--pop-shadow);
    transform-origin: 90% 0;
    cursor: default;
  }
  .row-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 2px var(--s2);
    min-height: 30px;
  }
  .label {
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--soft);
  }
  .picked {
    font-family: var(--serif);
    font-style: italic;
    font-size: var(--t-base);
    color: var(--muted);
  }
  .tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2px;
    padding: 3px;
    margin-bottom: var(--s3);
    border-radius: var(--r-md);
    background: var(--chip);
  }
  .tab {
    height: 28px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--soft);
    font-size: var(--t-sm);
    cursor: pointer;
  }
  .tab.on {
    background: var(--card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--s2);
    justify-items: center;
  }
  .swatch {
    width: 38px;
    height: 38px;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 50%;
    background: transparent;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .swatch:hover {
    transform: scale(1.06);
  }
  .swatch.on {
    border-color: var(--ink);
  }
  .disc {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
    display: grid;
    place-items: center;
  }
  .disc span {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .custom-foot {
    margin-top: var(--s3);
    padding-top: 10px;
    border-top: 1px solid var(--line);
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .editor {
    margin-top: var(--s3);
    padding-top: 10px;
    border-top: 1px solid var(--line);
    display: flex;
    gap: var(--s2);
    align-items: center;
  }
  .color-field input {
    width: 36px;
    height: 32px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    cursor: pointer;
  }
  .name-field {
    flex: 1;
    min-width: 0;
  }
  .name-field input {
    width: 100%;
    height: 32px;
    padding: 0 var(--s2);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--card);
    font: inherit;
    font-size: var(--t-md);
    color: var(--ink);
  }
  .yours {
    margin-top: var(--s2);
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .ydot {
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    cursor: pointer;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.1);
    transition: transform 0.15s var(--ease-out);
  }
  .ydot:hover {
    transform: scale(1.12);
  }
  .ydot.on {
    box-shadow: 0 0 0 2px var(--card), 0 0 0 3.5px var(--ink);
  }
  .link {
    margin-top: 6px;
    padding: 0;
    border: 0;
    background: transparent;
    font-size: var(--t-sm);
    color: var(--soft);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .small {
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--card);
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--ink);
    cursor: pointer;
  }
  .small.strong {
    height: 32px;
    background: var(--ink);
    border-color: var(--ink);
    color: var(--card);
  }
  .divider {
    height: 1px;
    margin: var(--s3) calc(-1 * var(--s3)) 6px;
    background: var(--line);
  }
  .seg {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--r-md);
    background: var(--chip);
  }
  .seg button {
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    font-size: var(--t-sm);
    color: var(--soft);
    cursor: pointer;
  }
  .seg button.on {
    background: var(--card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }
  .item {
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
  .item:hover {
    background: var(--hover);
  }
  .item.danger {
    color: var(--late-ink);
  }
  .item:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .keys {
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .papers {
    display: flex;
    gap: 4px;
  }
  .paper {
    width: 34px;
    height: 30px;
    padding: 3px;
    border: 1.5px solid transparent;
    border-radius: 7px;
    background: transparent;
    cursor: pointer;
  }
  .paper.on {
    border-color: var(--ink);
  }
  .paper span {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 4px;
    background: var(--card);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .p-ruled span {
    background-image: repeating-linear-gradient(to bottom, transparent 0 4px, var(--line) 4px 5px);
  }
  .p-grid span {
    background-image: repeating-linear-gradient(to bottom, transparent 0 4px, var(--line) 4px 5px), repeating-linear-gradient(to right, transparent 0 4px, var(--line) 4px 5px);
  }
  .p-antique span {
    background: var(--antique);
  }
  /* ---- Dot or Card ---- */
  /* (The switch heads Colour, where its label was, and the colour's name stays at the right, cut
     short only past the room left: the French « Pastille | Carte » leaves none beside a label.) */
  /* (Its left edge on the palette tabs' under it: the row's 2 px padding taken back.) */
  .row-head .seg.aim {
    flex: none;
    margin-left: -2px;
    margin-right: var(--s3);
  }
  /* (Its hint and its button each on a line of their own when both don't fit: French.) */
  .card-foot {
    flex-wrap: wrap;
    row-gap: 6px;
    column-gap: var(--s2);
  }
  .card-foot .small {
    margin-left: auto;
    white-space: nowrap;
  }
  .row-head > .picked {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mini-dot,
  .mini-card {
    display: inline-block;
    margin-right: 5px;
    background: currentColor;
    opacity: 0.45;
    transition: opacity 0.15s;
  }
  .mini-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    vertical-align: 1px;
  }
  .mini-card {
    width: 9px;
    height: 11px;
    border-radius: 2.5px;
    vertical-align: -1px;
  }
  .on .mini-dot,
  .on .mini-card {
    opacity: 0.9;
  }
  /* On Card, its swatches become small cards of the card colour each gives (the dot inside goes):
     they ease from one shape to the other, so the change reads as "now the cards". */
  .swatch,
  .disc {
    transition:
      border-color 0.15s,
      transform 0.15s var(--ease-out),
      border-radius 0.22s var(--ease-out),
      width 0.22s var(--ease-out),
      height 0.22s var(--ease-out),
      background-color 0.22s,
      box-shadow 0.22s;
  }
  .disc span {
    transition: opacity 0.16s, scale 0.22s var(--ease-out);
  }
  /* (Its ring 2 px all round the little card, as round a dot; each card edged in its own
     stronger tone, so the ten tell apart in dark too.) */
  .swatch.as-card {
    width: 34px;
    height: 38px;
    border-radius: 10px;
  }
  .swatch.as-card .disc {
    width: 26px;
    height: 30px;
    border-radius: 7px;
    box-shadow: inset 0 0 0 1px var(--sw-rule);
  }
  .swatch.as-card .disc span {
    opacity: 0;
    scale: 0.4;
  }
  @media (prefers-reduced-motion: reduce) {
    .swatch,
    .disc,
    .disc span {
      transition: none;
    }
  }
</style>
