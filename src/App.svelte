<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  import { isUnreachable, quietOut, setShield, shield } from "./lib/shield";
  import { underView } from "./lib/underView.svelte";
  import { noteShift, topNote, type SeenNote } from "./lib/boardNote";
  import { composing } from "./lib/compose";
  import Header from "./components/Header.svelte";
  import Capture from "./components/Capture.svelte";
  import NowCard from "./components/NowCard.svelte";
  import SpaceBanner from "./components/SpaceBanner.svelte";
  import NextLine from "./components/NextLine.svelte";
  import HoursRuler from "./components/HoursRuler.svelte";
  import Board from "./components/Board.svelte";
  import InboxStrip from "./components/InboxStrip.svelte";
  import Settings from "./components/Settings.svelte";
  import Search from "./components/Search.svelte";
  import Tidy from "./components/Tidy.svelte";
  import Viewer from "./components/Viewer.svelte";
  import FirstRun from "./components/FirstRun.svelte";
  import Terms from "./components/Terms.svelte";
  import { updates, watchUpdates } from "./lib/updates.svelte";
  import { bundled, ownSection, planAfterStart, whatsNewStep, type Shown } from "./lib/whatsnew";
  import SizeControl from "./components/SizeControl.svelte";
  import Later from "./components/places/Later.svelte";
  import Toast from "./components/Toast.svelte";
  import LookBack from "./components/LookBack.svelte";
  import Templates from "./components/Templates.svelte";
  import RepeatHistory from "./components/RepeatHistory.svelte";
  import WhenCalendar from "./components/WhenCalendar.svelte";
  import NoteMenu from "./components/NoteMenu.svelte";
  import ItemMenu from "./components/ItemMenu.svelte";
  import Archive from "./components/Archive.svelte";
  import Report from "./components/Report.svelte";
  import WhatsNew from "./components/WhatsNew.svelte";
  import Peek from "./components/Peek.svelte";
  import StickyDates from "./components/StickyDates.svelte";
  import BoardBackground from "./components/style/BoardBackground.svelte";
  import WordLabels from "./components/WordLabels.svelte";
  import StylePanel from "./components/style/StylePanel.svelte";
  import Tour from "./components/Tour.svelte";
  import TreePanel from "./components/places/TreePanel.svelte";
  import FolderView from "./components/places/FolderView.svelte";
  import PlaceBar from "./components/places/PlaceBar.svelte";
  import PlaceMenu from "./components/places/PlaceMenu.svelte";
  import PlacePicker from "./components/places/PlacePicker.svelte";
  import CarryChip from "./components/places/CarryChip.svelte";
  import CalendarView from "./components/calendar/CalendarView.svelte";
  import PageView from "./components/page/PageView.svelte";
  import Sheet from "./components/page/Sheet.svelte";
  import PageTourBeside from "./components/page/PageTourBeside.svelte";
  import LinkPicker from "./components/page/LinkPicker.svelte";
  import RecentView from "./components/places/RecentView.svelte";
  import EndAsk from "./components/things/EndAsk.svelte";
  import ThingCard from "./components/kinds/ThingCard.svelte";
  import { lineMenuLines, links } from "./lib/links.svelte";
  import { awayCount } from "./lib/awayCards.svelte";
  import { ends, openHere } from "./lib/things.svelte";
  import { justOpened, leftEmpty, recent } from "./lib/recent.svelte";
  import { warmPage } from "./components/page/warm";
  import CalendarBar from "./components/calendar/CalendarBar.svelte";
  // Calendar K2b-a: a line's menu, "Back to the calendar", its keys.
  import LineMenu from "./components/calendar/LineMenu.svelte";
  import LineEdit from "./components/calendar/LineEdit.svelte";
  import CalendarReturn from "./components/calendar/CalendarReturn.svelte";
  import WallReturn from "./components/wall/WallReturn.svelte";
  import { wallTrip } from "./lib/wallTrip.svelte";
  // The Wall, each board's second side (components/wall).
  import WallView from "./components/wall/WallView.svelte";
  import WallBar from "./components/wall/WallBar.svelte";
  import WallZoom from "./components/wall/WallZoom.svelte";
  import LinkMenu from "./components/wall/LinkMenu.svelte";
  import { wallUi } from "./lib/wallUi.svelte";
  import { PasteAim, typedPaste } from "./lib/wallPics";
  import { wall } from "./lib/wall.svelte";
  import { awayStale, foldedAway, heldSeeThrough, letShow, placeChange, wallKeyOf, wallTopUnder, type AwayShape } from "./lib/wallView";
  import { wallKey, wallKeyUp, wallKeysLost } from "./lib/wallKeyRun";
  import { isWallKey, wallToggle } from "./lib/wallKeys";
  import { seedSpots } from "./lib/wallGeo";
  import type { Note, Place, WallSpot } from "./lib/types";
  import { calendarKey, closeLineMenu, lineUi } from "./lib/calendarLines.svelte";
  import { placeUi } from "./lib/placeUi.svelte";
  import { tree, MIN_BOARD, PUSH_MS, TREE_W } from "./lib/tree.svelte";
  import { scrollForPlace, slideWay, treeRows } from "./lib/placeNav";
  import { keepTop } from "./lib/boardTop";
  import { helpMenu, tour } from "./lib/tour.svelte";
  import { wallTour, type WallTourHow } from "./lib/wallTour.svelte";
  import { WALL_TOUR_SINCE, maybeStart, noteBoardShown, noteWallTourSince, showingNote, tourBoard, wallTourCovered, wallTourWaits, type WallReach } from "./lib/wallTourStart";
  import { mainKey } from "./lib/placeNav";
  import { inMemory } from "./lib/sample";
  import { look } from "./lib/look.svelte";
  import { pageInPlace } from "./lib/lookAside";
  import { heldBy, lookIsDark } from "./lib/looks";
  import { store, SIZES } from "./lib/store.svelte";
  import type { BoardPoint } from "./lib/newNote";
  import { blankItem, inTauri, type EventName } from "./lib/backend";
  import { boardCovered, closeTopLayer, layerBack, layerCount, layerForward, pageCovered, pushLayer } from "./lib/layers";
  import { copyOffer, menuTargetOf, selectedAt, type CopyOffer, type Point } from "./lib/contextmenu";
  import { askMenu, atPointer, endsDrag, fromKeys, noteMenuKey, rightClick, swallowed, takeMenu } from "./lib/rightclick.svelte";
  import { lineText } from "./lib/astext";
  import { modal } from "./lib/modal";
  import { once, type NavSource } from "./lib/nav";
  import { gridKey } from "./lib/gridkeys";
  import { boardKey, focusWords, isStrip, isWaiting, liveLine, liveNote, undoKey } from "./lib/keys";
  import { calendarUi, leaveCalendar, shutCalendar } from "./lib/calendarUi.svelte";
  import { page, readingWords, type FlushAsk } from "./lib/page.svelte";
  import { desk } from "./lib/desk.svelte";
  import { ahead } from "./lib/typedAhead.svelte";
  import { keepSide, opensOn, pageHolds, pageWritten, sides, sideWritten, type Side } from "./lib/sides.svelte";
  import { CARD_ROOM, KEEP, LEAST, TUCK, cardSpot, cornerAway } from "./lib/beside";
  import { besideUi, inBeside, type SheetPlace } from "./lib/beside.svelte";
  import { BesideRoom, cornerTo } from "./lib/besideRoom";
  import { trail, type Stop } from "./lib/trail.svelte";
  import { cardInSight, pageIn as pageIsIn, playBoard, playPage, type PageMove } from "./lib/pageMoves";
  import { inWriting, latinKey, sizeKey, takesText } from "./lib/keyboard";
  import { HOURS_LIFT, itemDrag, type Back, type Landing } from "./lib/itemdrag.svelte";
  import { dropWords } from "./lib/dayDrop";
  import { viewer } from "./lib/viewer.svelte";
  import { fileDrop, onFileDrop } from "./lib/filedrop.svelte";
  import { rhythmPresets } from "./lib/rhythm";
  import { warmStyle } from "./lib/warm";
  import { rehearse } from "./lib/rehearse";
  import { calmMoment } from "./lib/calm";
  import { installWindowDrag } from "./lib/windrag";
  import { holdAnchor, holdBy, letGo, placeOnOpening } from "./lib/boardHold";
  import { boardReturn } from "./lib/boardReturn.svelte";
  import { arrive, card, drawer, fadeQuick, movesItself, placeIn, placeOut, pop, pushRoom, veil, glide, GLIDE } from "./lib/motion";
  import { beforeNewWords, i18n, keysText, languageAtRest, t, type Key } from "./lib/i18n.svelte";
  import { flushSync, tick, untrack } from "svelte";

  /** A word from the recovery screen on what it did ("Your notes are back."), or none. */
  let { welcome = null }: { welcome?: string | null } = $props();

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  let shown = $state(false);
  let shownAt = 0;
  /** The shell is a layer of its own only while it slides or settles in or out: at rest it is
   * drawn with the page, so its words and the logo are crisp at 100 % (a layer kept from the
   * start of the slide, or from the floating window's 98.5 % scale, draws them soft). */
  let sliding = $state(false);
  $effect(() => {
    void shown;
    sliding = true;
    const done = setTimeout(() => (sliding = false), 600);
    return () => clearTimeout(done);
  });
  // A change of look sets the parts out of sight aside only once the panel shows (on its way in,
  // its slide keeps them: lib/lookAside.ts). Breakage fix round, looks H1.
  $effect(() => pageInPlace(shown));
  let settingsOpen = $state(false);
  /** A section Settings opens on (Help or Keyboard, from the "?" menu or F1). */
  let settingsAt = $state<{ key: Key; n: number } | null>(null);
  let searchOpen = $state(false);
  let tidyOpen = $state(false);
  // (Tidy opened by itself, from a notification: the Style panel stays beside it. Break fix,
  // covers L2.)
  let tidyByItself = $state(false);
  let onboarding = $state(false);
  let termsOpen = $state(false);
  /** Report a problem, and where it was opened from (its Back goes there). */
  let reportOpen = $state<"board" | "settings" | null>(null);
  /** What's new: what it shows, and where it was opened from (its Back goes there). */
  let whatsNew = $state<{ from: "board" | "settings"; shown: Shown } | null>(null);
  /** The notes are read, and the first-run window and the terms are known. */
  let started = $state(false);
  // The recovery screen's word: once the board is in, and not under the first-run window or the
  // terms (after them, then).
  let welcomed = false;
  $effect(() => {
    if (welcomed || !welcome || !started || onboarding || termsOpen) return;
    welcomed = true;
    const word = welcome;
    setTimeout(() => store.showToast(word, undefined, 8000), 900);
  });
  let captureInput = $state<HTMLInputElement>();
  let scroller = $state<HTMLElement>();
  // The board's top that stays in sight (lib/boardTop.ts): whether it stays (`pinTop`: the board
  // tall enough, the top taking no more than its share; the look back opens at the top of the
  // notes, under it), and whether the notes are scrolled (their fade under it shows only then,
  // and a moment after, while it goes).
  let boardCol = $state<HTMLElement>();
  /** The board and its page beside it: what a page shown whole covers. */
  let boardRoom = $state<HTMLElement>();
  /** The board's height: an Inbox open over the Calendar takes no more than its share of it. */
  let boardH = $state(0);
  let topEl = $state<HTMLElement>();
  let pinTop = $state(true);
  let scrolled = $state(false);
  let unfading = $state(false);
  // Where the path bar and the Inbox go: at the top that stays, or among the notes.
  let barAtTop = $state<HTMLElement>();
  let barAmongNotes = $state<HTMLElement>();
  let inboxAtTop = $state<HTMLElement>();
  let inboxAmongNotes = $state<HTMLElement>();
  let inboxHost = $state<HTMLElement>();
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  // (The card under the pointer, none once it has left the window: where a picture pasted goes.)
  const pasteAim = new PasteAim();

  let floating = $derived(store.win.mode === "floating");
  // A view over the whole board (or the first-run window, the terms): what is under it is out of
  // reach, so Tab, typing and clicks never reach it. Under a veiled dialog (Search, a new note) the
  // top bar stays as it is, for the window to be moved by (its Tab stays in the dialog).
  let fullCover = $derived(settingsOpen || tidyOpen || viewer.open || !!store.archiveOpen || !!reportOpen || !!whatsNew || onboarding || termsOpen);
  let covered = $derived(fullCover || searchOpen || store.templatesOpen);
  // (Hidden whole by a sheet: the board and the header keep their layout under it, lib/underView.)
  let hiddenWhole = $derived(settingsOpen || tidyOpen || !!store.archiveOpen || !!reportOpen || !!whatsNew);
  $effect.pre(() => void (underView.hidden = hiddenWhole));
  // (Shielded, not made inert: `inert` restyled the whole board as it came and as it went, 150–230
  // ms on a big board at a slow CPU, twice per view. The shield (lib/shield.ts) restyles nothing,
  // so it comes and goes at once, with the cover: hidden from screen readers, presses swallowed,
  // focus landing under it sent back to the view on top; Tab stays in the view (modal.ts).
  // Smooth round S1; it replaces the settle wait of app audit speed H2.)
  let left = $derived(store.win.side === "left");
  /** The board's own look (its cards' shadow): a texture, or a dark board (`.looks`). */
  let textured = $derived(!["plain", "paper", "dotted"].includes(look.shown.bg));
  let darkBoard = $derived(lookIsDark(look.shown));

  /** The keyboard is in the writing (a page, the one beside, a note's on a Wall), or in a field of a page. */
  const writingOnPage = () => {
    const a = document.activeElement;
    return inWriting(a) || (typing() && !!a?.closest("[data-page], [data-beside]") && !isUnreachable(a));
  };
  function appear() {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = null;
    shown = false;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        shown = true;
        shownAt = Date.now();
        tourNews();
        wallOpenedShown();
        // (Not while a tour shows, the Wall's own too: the keyboard stays in it. Dobo opened again
        // while it is up already (the tray, a second start) says "shown" as well. 1.5.1 audit B4.)
        // (Nor while something is being written on a page: Dobo comes back to it, its cursor there.)
        if (!writingOnPage() && !onboarding && !searchOpen && !tidyOpen && !tour.open && !wallTour.open) setTimeout(() => !tour.open && !wallTour.open && !ahead.on && captureInput?.focus(), reduce.matches ? 0 : 120);
      }),
    );
  }

  function hide() {
    if (!shown) return;
    tour.close();
    wallTour.close("covered");
    shown = false;
    helpMenu.open = false;
    settingsOpen = false;
    searchOpen = false;
    store.archiveOpen = null;
    // (What was typed in Report a problem stays for its next open.)
    reportOpen = null;
    whatsNew = null;
    viewer.open = false;
    hideTimer = setTimeout(() => store.backend.hidePanel(), reduce.matches ? 0 : 240);
  }

  // The window is moved by the top of whatever is open (floating, and the first-run window):
  // the views' click-away handlers tell a move from a click with isWindowDrag.
  $effect(() => installWindowDrag(() => store.backend.startDragging()));

  // The Style panel's pictures are made ahead in idle moments (first open as smooth as any),
  // and again when what it shows changes.
  $effect(() => {
    if (!store.loaded) return;
    void [look.styles, look.themes, look.mixes, look.wc, look.board, look.main, look.aheadKeys, look.dark, look.boardW, look.boardH];
    warmStyle();
  });
  // (The rhythms' numbers, there before the first line's menu opens: it is placed by its whole height.)
  $effect(() => {
    if (store.loaded) void rhythmPresets();
  });

  // The big views are built once off the page in calm moments (rehearse.ts), so their first open
  // is as quick as the next ones.
  $effect(() => {
    if (!store.loaded || onboarding) return;
    const none = () => {};
    const t = setTimeout(
      () =>
        void rehearse([
          // (Settings also laid out once where it opens, unseen: its slowest part.)
          [Settings, { onClose: none, whole: true }, { lay: ".shell" }],
          [StylePanel, { onClose: none }],
          [Tidy, { onClose: none }],
          [Search, { onClose: none }],
          [Archive, { from: "board", onBack: none, onClose: none }],
          [Report, { from: "board", onBack: none, onClose: none }],
          [WhatsNew, { from: "board", shown: { entries: bundled(i18n.lang).slice(0, 2), since: "1.0.0" }, onBack: none, onClose: none }],
          [Templates, { onClose: none }],
          // (Boards and folders: the tree, a folder's cards and the path over the board.)
          [TreePanel, {}],
          [FolderView, { folder: store.places.find((p) => p.kind === "folder" && store.shown.has(p.id)) ?? { id: -1, space: "work", kind: "folder", parent_id: null, name: "", sort: 0, created_at: 0 } }],
          [PlaceBar, { place: store.places.find((p) => store.shown.has(p.id)) ?? { id: -1, space: "work", kind: "board", parent_id: null, name: "", sort: 0, created_at: 0 } }],
          // (…a place's menu and the Move to… picker, for a note that is nowhere.)
          [PlaceMenu, { at: { x: 0, y: 0 }, what: { kind: "empty", space: "work", parent: null, at: "tree" } }],
          [PlacePicker, { at: { x: 0, y: 0 }, what: { note: -1 } }],
          // (A repeating task's History card, for a line that is nowhere: only built.)
          [RepeatHistory, { item: blankItem({ id: -1, note_id: -1, due_at: Date.now(), repeat: { freq: "day", interval: 1, ends: { kind: "never" } } }), onBack: none, onClose: none }],
          // (…and a weekly and a monthly one's: a year of weeks, a year of months.)
          [RepeatHistory, { item: blankItem({ id: -1, note_id: -1, due_at: Date.now(), repeat: { freq: "week", interval: 2, days: [1, 4], ends: { kind: "never" } } }), onBack: none, onClose: none }],
          [RepeatHistory, { item: blankItem({ id: -1, note_id: -1, due_at: Date.now(), repeat: { freq: "month", interval: 1, monthday: 1, ends: { kind: "never" } } }), onBack: none, onClose: none }],
          // (A note's menu and a line's, for a note and a line that are nowhere: their first opening
          // as quick as the next. App audit speed H3 / board L7, fixer C.)
          [NoteMenu, { note: { id: -1, title: "", space: "work", palette: "soft", color: "", sort: 0, archived: false, created_at: 0, wide: false, folded: false, paper: "plain" }, onClose: none, at: { x: -9999, y: -9999 } }],
          [ItemMenu, { item: blankItem({ id: -1, note_id: -1 }), onClose: none, onAddStep: none, onCalendar: none, onHistory: none }],
          // (A task's When calendar, for a line that is nowhere: only built.)
          [WhenCalendar, { item: blankItem({ id: -1, note_id: -1, due_at: Date.now() }), onBack: none, onClose: none }],
          // (The Calendar and its bar, on the store's lines as they are: only built.)
          [CalendarBar, {}],
          [CalendarView, {}],
          // (A note opened as a page, for a note that is nowhere: only built, nothing read.)
          [PageView, { of: { id: -1, title: "", space: "work", palette: "soft", color: "", sort: 0, archived: false, created_at: 0, wide: false, folded: false, paper: "plain" }, onBack: none }],
          // (Recent, over the board as a page is.)
          [RecentView, {}],
          // (The Wall: its view, a main board's bar, its zoom; out of sight, nothing on it yet.)
          [WallView, { board: "main:work" }],
          [WallBar, { space: "work" }],
          [WallZoom, {}],
          // (…and a thread's menu, for a thread that is nowhere: its first opening quick too.)
          [LinkMenu, { link: { id: "", board: "", from_item: "", to_item: "", kind: "then", label: "", remind: false, bend: {}, created_at: 0, deleted_at: null }, at: { x: -9999, y: -9999 }, then: true, onClose: none, onKind: none, onRemind: none, onWord: none, onRemove: none }],
          // (…a line of it edited in place, for a line that is nowhere: its first click quick too.)
          [LineEdit, { item: blankItem({ id: -1, note_id: -1 }), onDone: none }],
        ])
          // (Then the Calendar is made for real, out of sight, in a calm moment of its own: its
          // first opening only shows it, as every one after.)
          .then(() => calmMoment(undefined, 45))
          .then(() => void (calendarMade = true)),
      1500,
    );
    return () => clearTimeout(t);
  });

  $effect(() => {
    store.init().then(() => {
      onboarding = !store.settings.onboarded;
      setUpBefore = !onboarding;
      // The terms of use, once, before anything goes online (an installed copy: accepted in
      // Setup). In the browser preview only with ?terms.
      termsOpen = !store.settings.terms_accepted && (inTauri || new URLSearchParams(location.search).has("terms"));
      // (The Wall's own tour: the first start with it noted, before any wall opens, so a wall item
      // made before it was made before the tour came; and what the page is doing, for its waits.)
      noteWallTourSince();
      wallTourWaits(wallTourWaitsNow);
      started = true;
      watchUpdates();
      store.backend.onEvent("panel-shown", async () => {
        store.peek = false;
        await store.refreshWindow();
        appear();
      });
      store.backend.onEvent("panel-refit", () => void store.refreshWindow());
      store.backend.onEvent("panel-hide-request", () => hide());
      // Rust asks the open page to save now: as Dobo hides (no waiting), and before it quits,
      // restarts, restores or backs up by hand (it waits for the answer). lib/page.svelte.ts.
      store.backend.onEvent("flush-writing", (p) => void page.flushWriting(p as FlushAsk, store.backend));
      // A restore put other notes in place (the page was saved before it): the page closes
      // without saving into them (audit D2).
      store.backend.onEvent("restored", () => {
        page.closeUnsaved();
        trail.clear();
        // (What still shows a page, on a Wall, reads it again once the notes are.)
        notesBefore = store.notes;
        setTimeout(deskAgain, 1500);
      });
      // Something asked for elsewhere (a reminder, a notification, the tray) ends the tour first:
      // it would open under its veil, and could reach the tour's sample line.
      const asked: Partial<Record<EventName, (payload: unknown) => void>> = {
        "open-tidy": () => {
          tour.close();
          wallTour.close("covered");
          settingsOpen = false;
          searchOpen = false;
          reportOpen = null;
          whatsNew = null;
          if (!tidyOpen) tidyByItself = true;
          tidyOpen = true;
        },
        "focus-item": (id) => {
          tour.close();
          wallTour.close("covered");
          const it = store.items.find((i) => i.id === id);
          if (it) store.focusNote(it.note_id);
        },
        // (Only for a reminder still ringing: from an old notification, answered or ticked
        // since, the choices would wait unseen and open by themselves the next time it rings.)
        "later-item": (id) => {
          tour.close();
          wallTour.close("covered");
          if (store.ringing.some((i) => i.id === id)) store.laterFor = id as number;
        },
        // (A page showing is saved, then closes: the card is on the board. Audit F4.)
        "open-lookback": (day) => (tour.close(), wallTour.close("covered"), void page.leave(), store.openLookback(typeof day === "number" ? day : null)),
        "shortcut-taken": (list) => store.sayTakenShortcuts(list),
      };
      for (const [name, run] of Object.entries(asked)) store.backend.onEvent(name as EventName, run);
      // Dobo started by a click on one of its notifications: what it asked came before the page
      // listened, and is done now.
      void store.backend.pageReady().then((before) => before.forEach(([name, payload]) => asked[name]?.(payload)));
      store.backend.onEvent("focus-note", (id) => {
        tour.close();
        wallTour.close("covered");
        if (typeof id === "number" && id > 0) store.focusNote(id);
      });
      // The mouse's side buttons when mouse software sends them as app commands.
      store.backend.onEvent("nav", (dir) => step(dir === "forward" ? "forward" : "back", "app"));
      store.backend.onEvent("peek-shown", () => {
        tour.close();
        wallTour.close("covered");
        shown = false;
        store.peek = true;
      });
      window.addEventListener("dobo-tidy", () => (tour.close(), wallTour.close("covered"), (tidyByItself = false), (tidyOpen = true), (settingsOpen = false), (searchOpen = false), (reportOpen = null), (whatsNew = null)));
      // The window closed or minimised (its × hides it without the slide-out): the tour ends too.
      document.addEventListener("visibilitychange", () => document.hidden && tour.close());
      window.addEventListener("dobo-tour", startTour);
      window.addEventListener("dobo-wall-tour", (e) => takeWallTour(wallTourAsked((e as CustomEvent).detail)));
      window.addEventListener("dobo-archive", (e) => openArchive((e as CustomEvent).detail === "settings" ? "settings" : "board"));
      window.addEventListener("dobo-report", (e) => openReport((e as CustomEvent).detail === "settings" ? "settings" : "board"));
      window.addEventListener("dobo-whatsnew", (e) => void reopenWhatsNew((e as CustomEvent).detail === "settings" ? "settings" : "board"));
      window.addEventListener("dobo-help", (e) => openHelp((e as CustomEvent).detail === "Keyboard" ? "Keyboard" : "Help"));
      if (!inTauri && new URLSearchParams(location.search).has("peek")) store.peek = true;
      store.backend.onFocusChanged((focused) => {
        if (!focused && !onboarding && store.win.mode === "docked" && !store.pinned && shown && Date.now() - shownAt > 400 && !itemDrag.item && !fileDrop.over) hide();
      });
      store.backend.onFileDrop((e) => void onFileDrop(e));
      // The first slide-in waits for the board to be laid out as it will show (its notes measured,
      // the fonts in): its frames are then the slide's alone. (Never more than a moment.)
      const cap = new Promise<void>((r) => setTimeout(r, 900));
      void Promise.race([Promise.all([store.whenBoardSettled(), document.fonts?.ready]), cap]).then(() => appear());
    });
  });

  // (A backup from before the tour came, put back: the first start with it is noted again at once,
  // so a wall item made from here on is never taken for one made before it. 1.5.1 audit B6.)
  $effect(() => {
    if (started && store.settings[WALL_TOUR_SINCE] == null) untrack(() => noteWallTourSince());
  });

  function typing(): boolean {
    return takesText(document.activeElement as HTMLInputElement | null);
  }
  /** Words or a zone's name being typed in on the Wall showing (not a note's line, nor a menu's
   * field). */
  function wallTyping(): boolean {
    const a = document.activeElement as HTMLElement | null;
    return !!a && typing() && !!a.closest("[data-wall]") && !a.closest("[data-wall-note], [data-wall-menus]");
  }

  /** "Ctrl+Shift+F" matches the key pressed. */
  function matches(e: KeyboardEvent, accel: string): boolean {
    const parts = accel.split("+").map((p) => p.trim().toLowerCase());
    const key = parts[parts.length - 1];
    const want = (m: string) => parts.includes(m);
    if (want("ctrl") !== e.ctrlKey || want("shift") !== e.shiftKey || want("alt") !== e.altKey || (want("super") || want("cmd")) !== e.metaKey) return false;
    const code = e.code.replace(/^Key|^Digit/, "").toLowerCase();
    return code === key || e.key.toLowerCase() === key;
  }

  function openSearch() {
    if (onboarding || termsOpen) return;
    // (Never under another view: the picture viewer, New note and Tidy step away first.)
    closeOverBoard();
    settingsOpen = false;
    store.archiveOpen = null;
    searchOpen = true;
  }

  /** Note size: Ctrl+wheel, Ctrl + / Ctrl − / Ctrl 0. (Not behind a view over the board, where
   * the notes can't be seen changing.) */
  function stepSize(dir: -1 | 0 | 1) {
    // (On a Wall the note size stays as it is: its keys and Ctrl+wheel zoom the Wall instead.)
    if (store.over || onboarding || termsOpen || wallUi.shows) return;
    const i = SIZES.indexOf(store.size);
    const next = dir === 0 ? "comfortable" : SIZES[Math.max(0, Math.min(SIZES.length - 1, i + dir))];
    if (next !== store.size) store.setSetting("note_size", next);
  }

  // The wheel is listened to without holding up scrolling (a listener that may cancel it makes
  // every scroll wait for the page's script). Only while Ctrl is held down is the wheel's own
  // effect (the page zoom) cancelled; a touchpad pinch (a Ctrl+wheel with no key down) changes
  // the note size the same way, and the window's own zoom is off (Tauri's zoom hotkeys).
  $effect(() => {
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey || wallUi.shows) return;
      stepSize(e.deltaY < 0 ? 1 : -1);
    };
    const hold = (e: WheelEvent) => e.ctrlKey && e.preventDefault();
    let held = false;
    const grip = (on: boolean) => {
      if (on === held) return;
      held = on;
      if (on) window.addEventListener("wheel", hold, { passive: false });
      else window.removeEventListener("wheel", hold);
    };
    const down = (e: KeyboardEvent) => e.key === "Control" && grip(true);
    const up = (e: KeyboardEvent) => e.key === "Control" && grip(false);
    const off = () => grip(false);
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", off);
    return () => {
      grip(false);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", off);
    };
  });

  // ---- Back and Forward, like a browser ----
  // The mouse's side buttons, the keyboard's Browser Back / Forward keys, Alt+Left / Alt+Right
  // and Backspace (outside a text field) go one level back or forward in what is open; with
  // nothing open they leave the board alone.
  function step(dir: "back" | "forward", source: NavSource): boolean {
    // (Nor in the middle of carrying a line or a note: nothing closes or moves under it.)
    if (onboarding || termsOpen || itemDrag.item || store.carrying) return false;
    if (!once(source, dir, performance.now())) return true;
    // (With nothing open over the board, the boards and folders: one level up, or forward again.)
    // (A board's side turned by hand is one step, then the way a link was followed; on a Wall, Back
    // goes to its board's columns first.)
    // (A card's page out beside the board goes first: the link followed in it, then away.)
    if (dir === "back") return trail.top(layerBack) || asideStep() || sideBack();
    return layerForward() || (!pageCovered() && trail.forward()) || (layerCount() === 0 && store.placeForward());
  }
  $effect(() => {
    // WebView2 would treat the side buttons as history navigation: the page takes them instead.
    const side = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (e.type === "mouseup") step(e.button === 3 ? "back" : "forward", "mouse");
    };
    for (const t of ["mousedown", "mouseup", "auxclick"]) window.addEventListener(t, side as EventListener, true);
    return () => {
      for (const t of ["mousedown", "mouseup", "auxclick"]) window.removeEventListener(t, side as EventListener, true);
    };
  });
  /** The keyboard is on nothing (no button, field, menu or panel has it): the board's own keys
   * (its selection, `store.focus`) are the ones that act. */
  function keyFree(): boolean {
    const a = document.activeElement;
    return !a || a === document.body || a === document.documentElement;
  }
  /** A selected board line keeps Backspace (task ↔ idea) unless the keyboard is elsewhere (in an
   * open view, a menu, on a button). */
  function boardOwnsBackspace(): boolean {
    if (!store.focus || !keyFree()) return false;
    if (!boardCovered()) return true;
    return look.panelOpen && store.focus.item != null;
  }
  // The keyboard taken elsewhere: the board's selection goes, so its keys never act on a line out
  // of sight. (Not for the line's or the note's own field, opened by Enter or F2 on it.) Taken by a
  // view, a menu, the Style panel or the toast, or by the button that opens a menu (a note's or a
  // line's ⋯), it is only put aside: once that is gone (or that menu closed again) and the
  // keyboard is back on the board (nowhere, or on that button), the board's place comes back, and
  // the arrows go on from the line you were on. Taken by a control on the board itself (Tab to a
  // note's + Add), it goes for good.
  let parked: { note: number; item: number | null } | null = null;
  /** The menu's button that put the place aside (pressed or reached), and whether its menu has
   * had the keyboard since: only then is the keyboard back on that button the menu closing. */
  let parkedOn: Element | null = null;
  let menuSeen = false;
  function park(f: typeof parked, on: Element | null = null) {
    parked = f;
    parkedOn = on;
    menuSeen = false;
  }
  // (A place given to the board meanwhile, by Search's Enter for one, is the place now.)
  $effect(() => {
    if (store.focus) park(null);
  });
  const AWAY = "[role='dialog'], [role='alertdialog'], [role='menu'], aside.panel, [data-modal-also]";
  /** The buttons that open a menu (a note's ⋯, a line's ⋯, the header's ⋯, Help). */
  const OPENER = "[aria-haspopup]:not([aria-haspopup='false'])";
  /** The keyboard on a menu's button, its menu closed again: as good as nowhere for the board's
   * place (a menu closed by Esc gives the keyboard back to its button). */
  function onClosedOpener(): HTMLElement | null {
    const a = document.activeElement as HTMLElement | null;
    return menuSeen && a?.matches?.(OPENER) && a.getAttribute("aria-expanded") !== "true" ? a : null;
  }
  /** A press on the board: its keyboard place goes (a click elsewhere), unless the press is on a
   * menu's button (a note's or a line's ⋯), or is a right-click, its menu opening: then it is put
   * aside, back once the menu closes. */
  function boardPress(e: PointerEvent) {
    const on = (e.target as Element | null)?.closest?.(OPENER);
    if (store.focus && (on || e.button === 2)) park(store.focus, on);
    store.focus = null;
  }
  function stillThere(f: { note: number; item: number | null }): boolean {
    return f.item != null ? store.items.some((i) => i.id === f.item) : isStrip(f.note) || store.notes.some((n) => n.id === f.note && !n.archived);
  }
  /** The board's place put aside comes back (the keyboard is on the board again, nothing over it). */
  function unpark(): boolean {
    const f = parked;
    const opener = onClosedOpener();
    if (!f || store.focus || !(keyFree() || opener) || boardCovered()) return false;
    park(null);
    if (!stillThere(f)) return false;
    // (Off the menu's button: the board's keys are the board's again.)
    opener?.blur();
    store.focus = f;
    return true;
  }
  $effect(() => {
    const moved = (e: FocusEvent) => {
      const el = e.target as Element | null;
      if (!el || el === document.body) return;
      const f = store.focus;
      if (!f) {
        // (In a menu or a view: still aside. Back on the menu's button from its menu, the menu
        // closing: it comes back. On the button just pressed, its menu opening: still aside. On
        // the board itself: what was put aside goes.)
        if (!parked) return;
        if (el.closest(AWAY)) menuSeen = true;
        else if (el.matches(OPENER) && menuSeen) soon();
        else if (el !== parkedOn) park(null);
        return;
      }
      const own = document.querySelector(f.item != null ? liveLine(f.item) : isStrip(f.note) ? "[data-inbox-strip]" : liveNote(f.note));
      // (Its menu's fields, a task's When, are the menu's: put aside, as in any menu.)
      if (own?.contains(el) && !el.closest(AWAY) && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable)) return;
      // (Nor as its task's steps are written, under it: the board goes on from it once they are.)
      if (el.closest(".add-step") && own?.closest("li.wrap:not(.nested)")?.contains(el)) return;
      const opener = el.matches(OPENER);
      park(el.closest(AWAY) || opener ? f : null, opener ? el : null);
      menuSeen = !!el.closest(AWAY);
      store.focus = null;
    };
    // The keyboard back to nowhere (a view closing gives it back so), or on a menu's button with
    // its menu closed: the place comes back once the view or the menu is gone.
    let later = 0;
    function soon() {
      clearTimeout(later);
      let tries = 0;
      const look = () => {
        if (unpark() || !parked || !(keyFree() || document.activeElement?.matches(OPENER)) || ++tries > 20) return;
        later = window.setTimeout(look, 50);
      };
      later = window.setTimeout(look, 0);
    }
    const left = (e: FocusEvent) => {
      if (e.relatedTarget || !parked) return;
      soon();
    };
    document.addEventListener("focusin", moved);
    document.addEventListener("focusout", left);
    return () => {
      clearTimeout(later);
      document.removeEventListener("focusin", moved);
      document.removeEventListener("focusout", left);
    };
  });
  function navKey(e: KeyboardEvent): boolean {
    // (A held key's repeats take no more steps.)
    if (e.key === "BrowserBack" || e.key === "BrowserForward") {
      if (!e.repeat) step(e.key === "BrowserBack" ? "back" : "forward", "key");
      return true;
    }
    const alone = !e.ctrlKey && !e.metaKey && !e.shiftKey;
    // (From the writing too: a page often opens with the cursor in it. In a one-line field they stay the
    // field's.)
    if (alone && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") && (!typing() || inWriting(document.activeElement))) {
      if (!e.repeat) step(e.key === "ArrowLeft" ? "back" : "forward", "key");
      return true;
    }
    if (typing() || !alone) return false;
    // (Backspace never leaves a page: it belongs to the writing, D11. What's open over the page,
    // Search say, still goes back with it.)
    if (e.key === "Backspace" && (page.open || inBeside()) && !pageCovered()) return false;
    // Backspace on the board keeps its own meaning (task ↔ idea); it goes back only in what is open
    // (a card beside the board, like Look back, leaves a focused board line its Backspace; so does
    // the Style panel when a board line is selected and the keyboard isn't inside the panel).
    if (e.key === "Backspace" && !e.altKey && (layerCount() > 0 || !!store.openPlace || !!wallUi.on) && !boardOwnsBackspace()) {
      if (!e.repeat) step("back", "key");
      return true;
    }
    return false;
  }

  // ---- The Calendar (components/calendar) ----
  // Open, it is the topmost thing to close: Esc, Back (Backspace, Alt+Left, the mouse's back
  // button) take you back to the board as it was. (Settings, Search, Tidy, the Archive open over
  // it, and their Back comes back to it.)
  $effect(() => {
    if (!store.calendar.open) return;
    return pushLayer(leaveCalendar, { back: leaveCalendar }, { place: true });
  });

  // ---- A page shown whole (components/page, lib/page.svelte.ts) ----
  // Over the board's column, as the Calendar takes the board's place: a note's page, its card growing
  // into it when it is in sight, else in from the right as the board slides away to the left, out the
  // same way (lib/pageMoves.ts); or the open board's own, its Page side (below). The header and the
  // entry line stay (D1). The board waits under it exactly as it was left (its side, its scroll, a
  // Wall's camera: never laid out again), out of sight and of reach, so Back finds it as it was, its
  // note glowing once. Esc (once out of the writing), ‹ Back, Alt+Left and the mouse's back button go
  // back, saved first (D11). Never Backspace: `navKey`.
  /** Back from a note's page: the way the link was followed, else the board under it. */
  const pageBack = () => void (trail.back() || trail.step(() => (void page.back(), true)));
  $effect(() => {
    // (A board's page is one of its sides: Esc leaves it no more than it leaves its Wall.)
    if (!page.open || page.place != null) return;
    return pushLayer(pageBack, { back: pageBack }, { place: true });
  });
  /** The page showing: a note's, or the open board's own (null: none). Never the Inbox (D10). */
  const pageShown = $derived.by((): { key: string; note: Note | null; place: Place | null } | null => {
    if (!page.open) return null;
    if (page.place != null) {
      const p = store.places.find((x) => x.id === page.place);
      return p ? { key: `place:${p.id}`, note: null, place: p } : null;
    }
    const n = page.noteId == null ? null : store.notes.find((x) => x.id === page.noteId);
    return n ? { key: `note:${n.id}`, note: n, place: null } : null;
  });
  const pageNote = $derived(pageShown?.note ?? null);
  /** The card whose page is out beside the board (null: none). */
  const asideNote = $derived(page.aside == null ? null : (store.notes.find((x) => x.id === page.aside) ?? null));
  page.configure({
    refuse: (n) => store.inboxIds.has(n) || !store.notes.some((x) => x.id === n),
    ownNote: (p) => store.thingOfPlace(p)?.note_id ?? null,
    // (Taken as the page is asked for, before it takes the keyboard: the field or button it was
    // on, and the board's keyboard place (or the one a menu put aside). Audit F8.)
    remember: () => {
      // (The page beside goes under: where it was scrolled to this very moment, the whole one opens there.)
      besideUi.hands?.keep();
      const a = ahead.on ? ahead.from : document.activeElement;
      beforePage = { el: a instanceof HTMLElement && a !== document.body && !a.closest("[data-page]") ? a : null, place: store.focus ?? parked };
    },
  });
  // (Its own note, made by its first words, its first task.)
  $effect.pre(() => {
    const own = page.place == null ? null : (store.thingOfPlace(page.place)?.note_id ?? null);
    untrack(() => {
      if (page.open && page.place != null && page.noteId !== own) page.noteId = own;
    });
  });
  // (What is written anywhere, full, beside the board or on a Wall, is saved before every Undo and Redo
  // (what they take back may be that very note: audit F1, D3), and as Dobo hides.)
  $effect(() => {
    const unhold = store.holdForUndo(() => desk.settle());
    const hidden = () => document.visibilityState === "hidden" && (void desk.flush(), void besideUi.save());
    document.addEventListener("visibilitychange", hidden);
    return () => {
      unhold();
      document.removeEventListener("visibilitychange", hidden);
    };
  });
  /** The notes as they were when a backup was put back (null: read again since). */
  let notesBefore: Note[] | null = null;
  function deskAgain() {
    if (!notesBefore) return;
    notesBefore = null;
    desk.again();
  }
  $effect(() => {
    if (store.notes !== notesBefore) untrack(deskAgain);
  });
  // Recent, over the board as a page is, and closed as one; a page opened from it shows in its place,
  // and gives way to it again (components/places/RecentView.svelte).
  $effect(() => {
    if (!recent.open) return;
    const back = () => recent.close();
    return pushLayer(back, { back }, { place: true });
  });
  /** What shows now, for Recent: a page, else the board open ("": neither). (A page holding nothing isn't, until
   * something is written in it: only looked at, it leaves no trace.) */
  const openedNote = $derived(pageNote ?? (page.open || store.calendar.open || recent.open ? null : asideNote));
  const openedKey = $derived(openedNote && !pageWritten(openedNote) ? `empty:${openedNote.id}` : openedNote ? `note:${openedNote.id}` : store.openPlace?.kind === "board" && !store.calendar.open && !recent.open ? `place:${store.openPlace.id}` : "");
  $effect(() => {
    if (!openedKey || !store.loaded || onboarding) return;
    const [what, id] = openedKey.split(":");
    if (what === "empty") {
      // (Left in the moment its first words were typed: they are saved, then it was opened after all.)
      return () => leftEmpty(Number(id), desk.flush());
    }
    untrack(() => justOpened(what === "note" ? { note: Number(id) } : { place: Number(id) }));
  });
  // (A board's empty page written in while its Page side shows: that is the side it opens on from then on.)
  $effect(() => {
    const id = page.side;
    if (id == null) return;
    if (pageHolds(id)) untrack(() => sideWritten(id));
    return () => void desk.flush().then(() => page.side !== id && sideWritten(id, true));
  });
  // (Its note gone while it shows (an Undo that took it back, a restore without it, the Trash's
  // 30 days over under a page to read): the page goes too, its last words saved first (before the
  // view is taken down), never a page "open" with nothing shown, the board's keys asleep. Audit
  // F1, D3.)
  $effect.pre(() => {
    if (!page.open || page.noteId == null || page.place != null || !store.loaded) return;
    const id = page.noteId;
    if (!store.notes.some((n) => n.id === id)) untrack(() => void page.leave());
  });
  // (Beside the board: the same; and as its note leaves the board while it is out, archived or deleted. One
  // opened there from the Archive, by a link, stays to be read.)
  let asideLive: number | null = null;
  $effect.pre(() => {
    const id = page.aside;
    if (id == null || !store.loaded) return void (asideLive = null);
    const n = asideNote;
    const live = !!n && !n.archived && !store.inTrash(id);
    const was = asideLive === id;
    asideLive = live ? id : null;
    // (Made a board meanwhile: its dot opens that board from then on.)
    const board = !!n && !!store.boardOfNote(n);
    if (!n || board || (was && !live)) untrack(() => void page.closeAside());
  });
  /** The page has slid in: its editor takes the still page over (D3). */
  let pageSettled = $state(false);
  // (The editor's file fetched, a still page drawn once out of sight, in calm moments after the
  // start: the first page opened is as quick as the next. components/page/warm.ts.)
  $effect(() => {
    if (!store.loaded || onboarding) return;
    const t = setTimeout(() => void warmPage(() => page.open), 2500);
    return () => clearTimeout(t);
  });
  /** The board's column under the page: its top (path bar, Inbox) and its notes (or Wall). Turned to
   * its own page or back, its bar stays still (`barStays`): the Inbox and the notes alone. */
  const pageUnder = (side = false) => [side ? topEl?.querySelector<HTMLElement>(":scope > .zoom") : topEl, boardBox].filter((el): el is HTMLElement => !!el);
  /** Its bar is at its top, so the page's is over it (a short board's goes among the notes). */
  const barStays = (move: PageMove) => (move.kind === "side" || (move.kind === "beside" && !move.card)) && pinShown && !reduce.matches;
  let underOut: Animation[] = [];
  let underIn: Animation[] = [];
  /** The page beside, out of sight under a page shown whole. */
  let sheetUnder: Animation | null = null;
  /** The board's own bar, out of sight under its page's (the same one, at the same place). */
  let barUnder: Animation | null = null;
  /** Where the keyboard was before the page took it: it goes back there on Back (`remember`). */
  let beforePage: { el: HTMLElement | null; place: { note: number; item: number | null } | null } | null = null;
  let pageWas = false;
  /** The last thing over the board was a note's page (not Recent, nor the board's own): only its way
   * back glows its note. */
  let pageLast = false;

  // How the page showing came, and how it goes: worked out as what shows changes, before any of it is
  // drawn (`pageMoves`, the last of these effects: below the places').
  let moveIn: PageMove = { kind: "slide", dir: 1 };
  let moveOut: PageMove = { kind: "slide", dir: -1 };
  /** The note whose card grew into the page showing: it shrinks back into it. */
  let grown: number | null = null;
  let movedKey = "";
  let movedPlace: number | null | undefined = undefined;
  function pageMoves(key: string, over: string) {
    const was = movedKey;
    const place = placeId;
    const moved = movedPlace !== undefined && movedPlace !== place;
    movedKey = key;
    movedPlace = place;
    if (key === was) return;
    const way = page.way;
    const note = key.startsWith("note:") ? Number(key.slice(5)) : null;
    const slides = (dir: number): PageMove => ({ kind: "slide", dir: dir < 0 ? -1 : 1 });
    if (!was) {
      // (Over the board: grown from its card, in from the right, or the board's own side.)
      if (note != null && sheetTurns) {
        moveIn = sheetTurns === "whole" ? { kind: "beside", card: true } : { kind: "fade" };
        grown = note;
      } else if (note != null && way > 0 && !moved && !wallUi.on && !over && !store.calendar.open && cardInSight(note)) {
        moveIn = { kind: "grow", note };
        grown = note;
      } else {
        moveIn = key.startsWith("place:") && !moved && !over ? { kind: sheetOut ? "beside" : "side" } : slides(moved ? slide : way);
        grown = null;
      }
    } else if (!key && sheetTurns) {
      moveOut = sheetTurns === "beside" ? { kind: "beside", card: true } : { kind: "fade" };
      besideUi.hands?.wake();
      grown = null;
    } else if (!key) {
      const shrinks = grown != null && was === `note:${grown}` && page.closedBy === "back" && !moved && !wallUi.on;
      moveOut = shrinks ? { kind: "grow", note: grown! } : was.startsWith("place:") && !moved && !store.calendar.open ? { kind: sheetOut ? "beside" : "side" } : slides(moved ? slide : -1);
      // (The sheet beside, asleep under the page, is as the page is now.)
      if (sheetOut) besideUi.hands?.wake();
      grown = null;
    } else {
      // (One page giving way to another: deeper, or back.)
      moveIn = moveOut = slides(moved ? slide : way);
      grown = null;
    }
  }
  $effect(() => {
    const key = pageShown?.key ?? "";
    const open = !!key || recent.open;
    untrack(() => {
      if (open) pageLast = key.startsWith("note:");
      boardUnderPage(open);
    });
  });
  // (Another page in this one's place, the board staying away: it slides in, its editor coming once
  // it has. Audit F9.)
  let keyShown: string | null = null;
  $effect(() => {
    const key = pageShown?.key ?? null;
    untrack(() => {
      if (key != null && keyShown != null && key !== keyShown) pageSettled = false;
      keyShown = key;
    });
  });
  /** The board's coming back, a frame on (another page opened at once instead: it stays away). */
  let backFrame = 0;
  function boardUnderPage(open: boolean) {
    if (open === pageWas) return;
    pageWas = open;
    cancelAnimationFrame(backFrame);
    if (open) return boardToPage();
    boardAsleep(false);
    pageSettled = false;
    backFrame = requestAnimationFrame(() => !pageWas && boardFromPage());
  }
  function boardToPage() {
    const move: PageMove = pageShown ? moveIn : { kind: "slide", dir: 1 };
    const els = pageUnder(barStays(move));
    // (Turned back halfway: each goes on from where it is.)
    const from = els.map((el) => {
      const cs = getComputedStyle(el);
      return { opacity: +cs.opacity, transform: cs.transform === "none" ? "none" : cs.transform };
    });
    for (const a of [...underOut, ...underIn]) a.cancel();
    underOut = underIn = [];
    pageSettled = false;
    // (The page's bar is there already, over the board's own: that one out of sight at once, or its
    // edges would show beside it.)
    barUnder?.cancel();
    barUnder = barStays(move) ? (topEl?.querySelector(".placebar")?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" }) ?? null) : null;
    underOut = els.map((el, i) => playBoard(el, move, true, reduce.matches, from[i]));
    // (The page beside goes with its board; given the whole place, it is the paper that opens.)
    sheetUnder?.cancel();
    sheetUnder = sheetHost
      ? move.kind === "beside"
        ? sheetHost.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" })
        : playBoard(sheetHost, move, true, reduce.matches, { opacity: 1, transform: "none" })
      : null;
    for (const el of pageUnder()) setShield(el, true);
    if (sheetHost) setShield(sheetHost, true);
    // (Once it has gone from sight.)
    const gone = underOut;
    void Promise.all(gone.map((a) => a.finished)).then(
      () => pageWas && underOut === gone && boardAsleep(true),
      () => {},
    );
  }
  /** The board whose notes far below are left undrawn under the page (Board `underPage`). */
  let asleep: { underPage?(on: boolean): void } | null = null;
  function boardAsleep(on: boolean) {
    if (!on) return void (asleep?.underPage?.(false), (asleep = null));
    asleep = store.board;
    asleep?.underPage?.(true);
  }
  function boardFromPage() {
    // (Back in from the left, as going back up a level, once the page has mostly gone; from the other
    // side when the board turns back from its page; its card grown into it, only fading in.)
    const move: PageMove = leftPage ? moveOut : { kind: "slide", dir: -1 };
    barHeld = null;
    const els = pageUnder(barStays(move));
    const from = els.map((el) => ({ opacity: Math.min(+getComputedStyle(el).opacity, 1), transform: "none" }));
    for (const a of [...underOut, ...underIn]) a.cancel();
    underOut = underIn = [];
    for (const el of pageUnder()) setShield(el, false);
    sheetUnder?.cancel();
    sheetUnder = null;
    if (sheetHost) {
      setShield(sheetHost, false);
      if (move.kind === "beside" && !reduce.matches) sheetHost.animate([{ opacity: 0 }, { opacity: 0, offset: 0.9 }, { opacity: 1, offset: 0.9 }, { opacity: 1 }], { duration: 320 });
      else playBoard(sheetHost, move, false, reduce.matches, { opacity: 0, transform: "none" });
    }
    // (Its own bar takes over from the page's, in this very frame: the same one, its switch easing.)
    barUnder?.cancel();
    barUnder = null;
    if (barStays(move)) for (const el of boardRoom?.querySelectorAll<HTMLElement>(".page-place .page-top > .bar > :not(.tools)") ?? []) el.style.opacity = "0";
    underIn = els.map((el, i) => playBoard(el, move, false, reduce.matches, from[i]));
    if (!pageLast || page.closedBy !== "back") return;
    // (Its note glows where it is, nothing moved to it; the keyboard back where it was.)
    const id = page.noteId;
    if (id != null) store.glow = { id, at: Date.now(), stay: true };
    const was = beforePage;
    beforePage = null;
    if (!was || pageCovered()) return;
    // (The board's keyboard place first, as it was; else the field or button it was on. The page,
    // still going, gives the keyboard up. Audit F8.)
    if (was.place && stillThere(was.place)) {
      const a = document.activeElement as HTMLElement | null;
      if (a?.closest?.("[data-page]")) a.blur();
      park(null);
      store.focus = was.place;
    } else if (was.el?.isConnected) was.el.focus({ preventScroll: true });
  }
  /** What closed last was a page (Recent otherwise). */
  let leftPage = false;
  /** The page's way in and out (lib/pageMoves.ts plays it; the page stays until it is over). */
  function pageComes(node: Element, o: { recent?: boolean } = {}) {
    if (!o.recent) leftPage = true;
    // (Turned back to it as it was going: its bar is there again.)
    for (const el of node.querySelectorAll<HTMLElement>(".page-top > .bar > *")) el.style.opacity = "";
    return { duration: playPage(node as HTMLElement, o.recent ? { kind: "slide", dir: 1 } : moveIn, true, reduce.matches) };
  }
  function pageGoes(node: Element, o: { recent?: boolean } = {}) {
    if (o.recent) leftPage = false;
    return { duration: playPage(node as HTMLElement, o.recent ? { kind: "slide", dir: -1 } : moveOut, false, reduce.matches) };
  }
  function pageThere(e: Event) {
    pageIsIn(e.currentTarget as Element);
    pageSettled = true;
    turnedWhole();
  }

  // ---- A board's sides, Page · Columns · Wall (lib/sides.svelte.ts) ----
  // The Page side is the board's own page over its column, its bar staying where it is; under it the
  // board waits on its columns or its Wall, turned to the other unseen when that is the side picked.
  // It comes from the left and goes back to it (300 ms). It stays the side while a note's page, the
  // Calendar or Recent shows over it, and shows again after.
  /** The board open (null: a folder, a main board: no page). */
  const boardOpen = $derived(store.openPlace?.kind === "board" ? store.openPlace.id : null);
  function pickSide(side: Side, o: { keep?: boolean } = {}) {
    if (onboarding || termsOpen || tour.open) return;
    const id = boardOpen;
    if (id == null) {
      if (side !== "page") wallUi.pick(side);
      return;
    }
    const now = sides.now;
    if (store.calendar.open) {
      // (The board asked for from under the Calendar: it comes back on that side.)
      if (side === "page") page.side = id;
      return void store.closeCalendar();
    }
    const keep = o.keep !== false;
    if (side === now) {
      // (Asked for by hand, "Open as a page" say: the side it opens on from now on, showing or not.)
      if (keep) void keepSide(id, side);
      return void page.leave(true);
    }
    const follow = sideKeys();
    if (side === "page") {
      if (keep) void keepSide(id, side);
      sides.turned = now;
      void page.openBoard(id);
    } else if (now === "page") {
      if (keep) void keepSide(id, side);
      sides.turned = now;
      if (side === "wall" && !wallUi.on) void toWall(false, true);
      else if (side === "columns" && wallUi.on) void toColumns(false, false);
      void page.leave();
    } else {
      if (side === "wall" && wallUi.gliding) return;
      if (keep) void keepSide(id, side);
      sides.turned = now;
      wallUi.pick(side, { save: false });
      return;
    }
    void tick().then(follow);
  }
  /** The switch had the keyboard as the board turned to its page, or back: the other bar's has it
   * then, on the side now showing. */
  function sideKeys(): () => void {
    const had = document.activeElement;
    if (!(had instanceof HTMLElement) || !had.closest(".switch")) return () => {};
    return () => {
      // (Its empty page opens ready to write: the keyboard is in it.)
      if (ahead.on) return;
      const bar = page.open ? boardRoom?.querySelector(".page-place:not([inert]) .switch") : topEl?.querySelector(".placebar .switch");
      bar?.querySelector<HTMLElement>("button[aria-pressed='true']")?.focus({ preventScroll: true });
    };
  }
  /** Back on a board: the side it was turned from by hand, one step; then the way a link was followed;
   * then as ever (from its Wall, its columns; else up a level). */
  function sideBack(): boolean {
    if (onboarding || termsOpen) return false;
    // (A note's page over the board: its own Back first, where the link came from or the board.)
    if (page.open && page.place == null) return (pageBack(), true);
    const from = sides.turned;
    if (from && boardOpen != null && from !== sides.now && !store.calendar.open) {
      trail.step(() => (pickSide(from), true), from);
      sides.turned = null;
      return true;
    }
    // (A card's page out beside it: a link followed there is that page's to go back along.)
    if (page.aside == null && trail.back()) return true;
    return (sides.now !== "page" && trail.step(wallBack, "columns")) || trail.step(() => store.placeBack());
  }
  sides.pick = pickSide;
  sides.back = sideBack;

  // ---- The page beside the board (components/page/Sheet.svelte, lib/beside.svelte.ts) ----
  // On a board's columns or its Wall, its page is a sheet at the right edge, tucked or out; a page
  // shown whole, or Recent, covers it with the board, the Calendar sends it off. The board gives it
  // its room (lib/besideRoom.ts).
  let sheetHost = $state<HTMLElement>();
  let sheetSpacer = $state<HTMLElement>();
  const sheetRoom = new BesideRoom();
  // A card's page comes in it too, over the board's own, on any board (`asideNote`; lib/beside.svelte.ts
  // `openCard`). It is the page's one place at a time: given the whole of it, it is beside no more once it has
  // landed; brought beside again, the sheet is out under it first, then it goes back into it.
  /** Where the sheet is (null: none here). */
  const sheetPlace = $derived(!store.calendar.open && besideUi.shows(besideUi.here) ? besideUi.here : null);
  /** It is out, or would be were no page over it. */
  const sheetOut = $derived(sheetPlace != null && besideUi.outNow(sheetPlace));
  /** ...and leaves the board a column or two: the way to the Archive isn't over its notes then (the "?" menu has it). */
  const boardTight = $derived(sheetOut && !wallUi.on && !pageShown && !recent.open && besideUi.room - besideUi.widthNow(sheetPlace!) < 720);
  /** (Holding nothing, a page beside is this board's while it is open; left, nothing of it stays. A card's page
   * neither: saved, then gone, before the next place is drawn.) */
  $effect.pre(() => {
    void store.view;
    const at = besideUi.here;
    untrack(() => besideUi.left(at));
  });
  /** A card's page on its way from beside to the whole place, or back. */
  let sheetTurns: "whole" | "beside" | "quick" | null = null;
  /** Counts the ends of those: what was asked meanwhile (the window's width) is looked at again. */
  let turned = $state(0);
  function turnEnds() {
    sheetTurns = page.caret = null;
    turned++;
  }
  /** Whole for want of room, the window narrowed: beside again as there is room. */
  let squeezed = false;
  /** The page beside given the whole place (its arrows, pulled over the board): `keep`, the next cards open so. */
  function asideWhole(keep = true) {
    const n = page.aside;
    if (n == null || page.open) return;
    if (keep) besideUi.whole = true;
    page.caret = besideUi.hands?.caret() ?? null;
    besideUi.hands?.keep();
    besideUi.hands?.goes();
    // (No room for it any more: there is no sheet to open from.)
    sheetTurns = keep ? "whole" : "quick";
    const byKey = page.from === "key";
    void page.openPage(n, "beside");
    // (The keyboard was in the sheet: Back gives it to the card, as if it had opened whole from it.)
    beforePage = byKey ? { el: null, place: { note: n, item: null } } : { el: document.querySelector<HTMLElement>(`:is(.board-place, .wall-host):not([data-away]) [data-drop-note="${n}"] .dot.opens`), place: null };
    // (Never saved here: what waits to be written would go to the page's end, the rest where one was.)
    if (!keep) page.asideGone();
    void tick().then(() => {
      const c = page.caret;
      if (!c || !page.open || page.noteId !== n) return;
      // (No new page took it: the whole one of a moment ago was still going, and is the one there.)
      page.caret = null;
      pageView?.take(c);
    });
  }
  /** The board about to take another width under the page: nothing glides, and only the notes near the ones in sight
   * are laid out now, the others in calm moments (a board of 1,000 held a whole frame for all of them). */
  function laidUnder() {
    store.board?.still?.();
    store.board?.farAhead?.();
  }
  /** It has the whole place now: it is beside the board no more. */
  function turnedWhole() {
    const whole = sheetTurns === "whole";
    turnEnds();
    if (!whole) return;
    const n = page.aside;
    if (!page.open || n == null || n !== page.noteId) return;
    const y = cardAt(n);
    laidUnder();
    page.asideGone();
    void cardKept(n, y);
  }
  /** Its board laid out anew under the page: its card is seen where it was, `y` (lib/beside `cardSpot`). */
  async function cardKept(n: number, y: number | null) {
    for (let i = 0; i < 3; i++) await nextFrame();
    const s = scroller;
    const el = page.open && !wallUi.on && s ? cardOnBoard(n) : null;
    if (!el || !s) return;
    const v = s.getBoundingClientRect();
    s.scrollTop += Math.round(el.getBoundingClientRect().top - cardSpot(el.offsetHeight * store.zoom, { top: v.top, h: v.height }, y));
  }
  const cardOnBoard = (n: number) => document.querySelector<HTMLElement>(`.board-place:not([data-away]) [data-drop-note="${n}"]`);
  /** Where it is seen on the board (null: out of sight). */
  function cardAt(n: number): number | null {
    const r = wallUi.on ? undefined : cardOnBoard(n)?.getBoundingClientRect();
    const v = scroller?.getBoundingClientRect();
    return r && v && r.height && r.bottom > v.top + 30 && r.top < v.bottom ? r.top : null;
  }
  /** The whole page can be brought beside the board under it: its button. */
  const canAside = $derived(pageNote != null && besideUi.roomy && page.side == null && !store.calendar.open && !recent.open);
  /** The whole page beside the board again (its button). */
  async function wholeAside(keep = true) {
    const n = page.noteId;
    if (!canAside || n == null || sheetTurns) return;
    if (keep) besideUi.whole = false;
    page.caret = pageView?.caret() ?? null;
    page.keepNow();
    sheetTurns = keep ? "beside" : "quick";
    const y = cardAt(n);
    // (Opened whole over its own sheet, from Search say: that sheet goes on with it, never made anew.)
    const again = page.aside === n;
    laidUnder();
    if (!again) besideUi.openCard(n, "beside", { keys: true });
    else page.openAside(n, page.asideAt);
    besideUi.opening = null;
    // (Out under the page, its words in it, before the page goes back into it.)
    await tick();
    await cardKept(n, y);
    for (let i = 0; i < 12 && !besideUi.hands?.ready(); i++) await nextFrame();
    if (again) besideUi.hands?.take(page.caret);
    besideUi.landing = keep;
    page.wholeGone();
    await tick();
    turnEnds();
  }
  let pageView = $state<ReturnType<typeof PageView>>();
  // (The window narrowed with a card's page out: it takes over, whole, where one was in it; widened again,
  // it is beside again. Before anything is drawn at that width.)
  $effect.pre(() => {
    const room = besideUi.room;
    const roomy = besideUi.roomy;
    const free = !page.open && !store.calendar.open && !recent.open;
    const beside = page.aside != null;
    const can = canAside;
    void turned;
    untrack(() => {
      // (Gone back from before it had landed: it isn't on its way any more.)
      if (!page.open && (sheetTurns === "whole" || (sheetTurns === "quick" && !beside))) sheetTurns = null;
      // (On its way already: looked at again as it lands.)
      if (!room || sheetTurns) return;
      if (beside && free && !roomy) {
        squeezed = true;
        asideWhole(false);
      } else if (squeezed && can && !beside) {
        squeezed = false;
        void wholeAside(false);
      } else if (!page.open && !beside) squeezed = false;
    });
  });
  /** A card's page put away: its board as it was, the keyboard back on the card when it was asked by keys. */
  function asideAway(keys: boolean) {
    const n = page.aside;
    if (n == null) return;
    const inIt = inBeside() || ahead.on;
    trail.step(() => (void page.closeAside(), true));
    if (!keys && !inIt) return;
    const a = document.activeElement as HTMLElement | null;
    if (a?.closest?.("[data-beside]")) a.blur();
    // (Never while a field has the keyboard, the entry line say: one place at a time.)
    if (a?.matches?.("input, textarea, [contenteditable='true']") && !a.closest("[data-beside]")) return;
    if (keys && !store.focus && stillThere({ note: n, item: null })) {
      park(null);
      store.focus = { note: n, item: null };
    }
  }
  /** Back along the link followed in it, else it is put away. */
  const asideBack = (keys: boolean) => void (trail.back() || asideAway(keys));
  function asideStep(): boolean {
    if (onboarding || termsOpen || page.aside == null || page.open || store.calendar.open || recent.open) return false;
    asideBack(true);
    return true;
  }
  /** Widths held as they were: what waits, or goes, as the room beside it changes. */
  function freeze(...els: (Element | null | undefined)[]) {
    const widths = els.map((el) => (el ? getComputedStyle(el).width : ""));
    els.forEach((el, i) => el instanceof HTMLElement && (el.style.width = widths[i]));
  }
  let sheetWas: { place: number | null; calendar: boolean; sheet: SheetPlace | null } | null = null;
  /** The board under the Calendar keeps its width until its room is as it left it. */
  let thawTimer: ReturnType<typeof setTimeout> | undefined;
  const thaw = () => {
    clearTimeout(thawTimer);
    for (const el of [boardPlace, wallHost]) if (el) el.style.width = "";
  };
  // (The note sizes at the corner, as a page covers the board, or the board or the Calendar changes; as
  // the sheet itself slides, they go with it.)
  let cornerWas = "";
  $effect(() => {
    const at = `${sheetPlace ?? ""}|${!!pageShown || recent.open}|${sheetPlace != null && sheetOut && !!wallUi.on}`;
    untrack(() => {
      if (at === cornerWas) return;
      const first = !cornerWas;
      cornerWas = at;
      // (Asked for from nothing, its own slide takes them along.)
      if (sheetPlace != null && besideUi.opening === sheetPlace) return;
      const px = sheetPlace != null && sheetOut && !pageShown && !recent.open ? cornerAway(besideUi.widthNow(sheetPlace), !wallUi.on) : 0;
      if (!first || px) cornerTo(px);
    });
  });
  $effect(() => {
    if (calendarPlace) untrack(() => sheetRoom.widenCalendar());
  });
  /** In from the right edge with its board, and off over it. */
  function sheetComes(_n: Element) {
    // (Asked for while it held nothing: it slides out by itself, Sheet.svelte.)
    // (Nor does it slide in under the whole page about to go back into it.)
    if (!started || sheetTurns || (sheetPlace != null && besideUi.opening === sheetPlace)) return { duration: 0 };
    if (reduce.matches) return { duration: 140, css: (k: number) => `opacity:${k}` };
    const px = (sheetOut && sheetPlace != null ? besideUi.widthNow(sheetPlace) : TUCK) + 12;
    return { delay: calendarUi.shown ? 190 : 110, duration: 320, easing: glide, css: (_k: number, u: number) => `transform:translateX(${(u * px).toFixed(2)}px)` };
  }
  function sheetGoes(n: Element) {
    if (sheetTurns) return { duration: 0 };
    if (reduce.matches) return { duration: 100, css: (k: number) => `opacity:${k}` };
    const r = n.querySelector("[data-beside]")?.getBoundingClientRect();
    // (Gone off already: it held nothing.)
    if (r && r.left >= window.innerWidth - 1) return { duration: 0 };
    const px = r ? Math.max(0, window.innerWidth - r.left) + 12 : TUCK + 12;
    return { duration: 220, easing: glide, css: (_k: number, u: number) => `transform:translateX(${(u * px).toFixed(2)}px)` };
  }
  /** Ctrl+Shift+E: the page beside, out or put away; with no room for it beside, the board's Page side and
   * back. On any board the person made: an empty page comes ready to write in. A card's page out: put away; and
   * where a board has no page of its own (Work, Personal, All), the page of the card the keyboard is on. */
  function besideByKey() {
    if (onboarding || termsOpen || tour.open || covered || store.calendar.open || recent.open) return;
    const id = boardOpen;
    if (page.open && page.place == null) return;
    if (page.aside != null && !page.open) return asideAway(true);
    if (id == null) {
      const n = store.focus?.note ?? (wallUi.shows ? wallUi.hands?.oneNote?.() : null);
      if (n != null && !isStrip(n) && !isWaiting(n) && !inMemory(n)) openHere(n, "key");
      return;
    }
    if (sides.now === "page") return void (sides.turned ? sideBack() : pickSide("columns"));
    if (besideUi.can(id)) besideUi.toggle(id);
    else if (sides.has(id)) pickSide("page");
  }

  // ---- The way back after a link (lib/trail.svelte.ts) ----
  trail.hands = {
    here: () => ({ scroll: wallUi.on ? wallScroll : (scroller?.scrollTop ?? 0), beside: boardOpen != null && besideUi.isOut(boardOpen) }),
    show: async (s: Stop) => {
      const there = s.view === store.view && s.place === (store.openPlace?.id ?? null);
      // (Its page over the board first; the board changes under it, unseen.)
      if (!there) sides.asked = { place: s.place, side: s.side, scroll: s.scroll };
      // (Over the Calendar, after it: its opening closes a page. Audit 2, D5.)
      const aside = s.page != null && s.aside && !s.calendar && besideUi.roomy;
      if (s.page != null && !s.calendar && !aside) void page.openPage(s.page, "link", undefined, -1);
      else void page.leave();
      store.closeCalendar();
      if (s.view !== store.view) void store.setView(s.view);
      store.openAt(s.place);
      // (Beside its board, which comes with it: no slide of its own.)
      if (aside) (besideUi.openCard(s.page!, "link", { way: -1 }), (besideUi.opening = null));
      if (there && s.page == null && s.side !== sides.now) pickSide(s.side, { keep: false });
      if (s.calendar) store.openCalendar();
      if (s.page != null && s.calendar) void page.openPage(s.page, "link", undefined, -1);
      if (s.place != null && s.beside !== besideUi.isOut(s.place)) void besideUi.keep(s.place, { out: s.beside });
      await tick();
      sides.asked = null;
    },
  };
  $effect(() => {
    void trail.where;
    untrack(() => trail.arrived());
  });
  /** The columns scrolled back to where they were left, once the board has its notes again. */
  async function scrollBack(top: number) {
    const at = placeId;
    for (let i = 0; i < 60; i++) {
      await nextFrame();
      const s = scroller;
      if (!s || placeId !== at || wallUi.on || store.calendar.open) return;
      if (s.scrollHeight - s.clientHeight < top && i < 59) continue;
      placeScrollAt = performance.now();
      s.scrollTop = top;
      return;
    }
  }

  // ---- Help and the quick tour ----
  /** Closes whatever is open, then the tour starts (once what closed has mostly gone). */
  function startTour() {
    if (onboarding || tour.open) return;
    // (Put back at once, under the quick tour: the Wall turns to its columns right after, so no
    // glide home under it. Audit M2.)
    wallTour.close("covered");
    const any = settingsOpen || searchOpen || tidyOpen || look.panelOpen || viewer.open || store.templatesOpen || store.lookbackOpen || !!boardMenuAt || !!store.archiveOpen || !!reportOpen || !!whatsNew || store.calendar.open;
    settingsOpen = searchOpen = tidyOpen = false;
    // (The tour shows the board: the Calendar steps away first (a page, saved first), and a Wall
    // turns back to its columns, at once: not a side picked, so it opens there again next time.)
    void page.leave();
    store.closeCalendar();
    if (wallUi.on) void toColumns(false, false);
    store.archiveOpen = null;
    reportOpen = null;
    whatsNew = null;
    look.panelOpen = false;
    viewer.open = false;
    store.templatesOpen = false;
    store.hideLookback();
    boardMenuAt = null;
    ideaMenu = null;
    store.focus = null;
    if (store.ruler) store.ruler = null;
    store.toast = null;
    // (Not over something opened meanwhile, like Help by F1.)
    setTimeout(() => {
      if (!onboarding && !settingsOpen && !searchOpen && !tidyOpen && !look.panelOpen && !viewer.open && !store.templatesOpen && !store.archiveOpen && !reportOpen && !whatsNew) tour.start();
    }, any && !reduce.matches ? 200 : 0);
  }

  // ---- The Wall's own tour: its ways in (wallTourStart.ts) ----
  /** What the page is doing, for the tour's waits (wallTourStart.ts `WallTourWaits`). */
  function wallTourWaitsNow() {
    return {
      setup: onboarding || termsOpen,
      quickTour: tour.open,
      // (What's new goes first: showing, or due at this start and not shown yet.)
      whatsNew: !!whatsNew || whatsNewDue(),
      over: settingsOpen || searchOpen || tidyOpen || look.panelOpen || viewer.open || store.templatesOpen || !!store.archiveOpen || !!reportOpen || store.calendar.open || page.open || wallUi.under || boardCovered(),
      busy: !!itemDrag.item || store.carrying || fileDrop.over || !!store.ruler || midTyping(),
      hidden: !shown || document.hidden || store.peek,
      asking: !!store.toast || !!store.lookback || store.lookbackOpen || store.laterFor != null,
    };
  }
  /** The asked way in, as the event names it. */
  const wallTourAsked = (how: unknown): Exclude<WallTourHow, "first"> => (how === "settings" || how === "toast" ? how : "menu");
  /** Each ask for the Wall's tour has its number: a later ask, or a turn meanwhile, stops one. */
  let wallTourAsk = 0;
  /** The "?" menu on a Wall, Settings (The Wall, Help) or the 1.5.0 users' toast: closes whatever
   * is open (the quick tour too), then the tour starts on the Wall showing; from the columns, the
   * board turns over first (animated, as its switch does, not saved as the side picked); on All
   * or a folder, which have none, the space's main board comes in, then turns over. */
  function takeWallTour(how: Exclude<WallTourHow, "first">) {
    if (onboarding || termsOpen || wallTour.open) return;
    const any = settingsOpen || searchOpen || tidyOpen || look.panelOpen || viewer.open || store.templatesOpen || store.lookbackOpen || !!boardMenuAt || !!store.archiveOpen || !!reportOpen || !!whatsNew || store.calendar.open || tour.open;
    tour.close();
    helpMenu.open = false;
    settingsOpen = searchOpen = tidyOpen = false;
    void page.leave();
    store.closeCalendar();
    store.archiveOpen = null;
    reportOpen = null;
    whatsNew = null;
    look.panelOpen = false;
    viewer.open = false;
    store.templatesOpen = false;
    store.hideLookback();
    boardMenuAt = null;
    ideaMenu = null;
    if (store.ruler) store.ruler = null;
    store.toast = null;
    const ask = ++wallTourAsk;
    // (Once what closed has mostly gone, as the quick tour; not over something opened meanwhile.)
    setTimeout(() => void wallTourGo(ask, how), any && !reduce.matches ? 200 : 0);
  }
  async function wallTourGo(ask: number, how: Exclude<WallTourHow, "first">) {
    const stale = () => ask !== wallTourAsk || onboarding || termsOpen || wallTour.open || tour.open || settingsOpen || searchOpen || tidyOpen || look.panelOpen || viewer.open || store.templatesOpen || !!store.archiveOpen || !!reportOpen || !!whatsNew || store.calendar.open;
    if (stale()) return;
    let key = wallBoard;
    if (!key) {
      // (All or a folder: the most recently shown board whose Wall already exists comes in (in
      // the folder's space), as a place does (on its own side), then turns over as its switch
      // turns it; none yet, the space's main board: the folder's space, else the one showing, else
      // the work hours' one. Owner's call, fix round L6. Never opened on its Wall at once: a Wall
      // opened the first time starts from its columns, its notes where they were.)
      const within = store.openPlace?.space ?? (store.view === "all" ? null : store.view);
      const found = tourBoard(within);
      const space = (found && wall.spaceOf(found)) || store.openPlace?.space || store.space;
      key = found ?? mainKey(space);
      if (/^main:/.test(key)) {
        if (store.view !== space) void store.setView(space);
        store.openAt(null);
      } else {
        if (store.view !== "all" && store.view !== space) void store.setView(space);
        store.openAt(Number(key));
      }
      if (!(await placeReady(key, stale))) return;
    }
    // (The board still turning, its notes gliding one way or the other: the ask waits for them, else
    // the turn back was refused and the tour never came. 1.5.1 audit B5.)
    if (!(await turnOver(stale)) || wallBoard !== key) return;
    if (wallUi.on !== key) await toWall(false);
    if (await wallReady(key, stale)) wallTour.start(how, key);
  }
  /** Waits (three seconds at most) for a turn of the board under way to be over; false if it
   * wasn't, or the ask went stale meanwhile. */
  async function turnOver(stale: () => boolean): Promise<boolean> {
    for (const t0 = performance.now(); wallUi.gliding; ) {
      if (performance.now() - t0 > 3000) return false;
      await nextFrame();
      if (stale()) return false;
    }
    return true;
  }
  /** Waits (a second and a half at most) for `key`'s place to be in, its slide over and its
   * columns laid out (or its Wall showing, if it opens on it); false if it wasn't, or the ask
   * went stale meanwhile. */
  async function placeReady(key: string, stale: () => boolean): Promise<boolean> {
    let calm = 0;
    for (let i = 0; i < 90; i++) {
      if (stale()) return false;
      const ready = wallBoard === key && !wallGoing && (wallUi.on === key || !!store.board?.spots?.());
      calm = ready ? calm + 1 : 0;
      if (calm >= 6) return true;
      await nextFrame();
    }
    return false;
  }
  /** Waits (a second and a half at most) for `key`'s Wall to show, its glide or slide over, a
   * moment calm; false if it didn't, or the ask went stale meanwhile. */
  async function wallReady(key: string, stale: () => boolean): Promise<boolean> {
    let calm = 0;
    for (let i = 0; i < 90; i++) {
      if (stale()) return false;
      // (Nothing over it either: it would wait open over a Wall it freezes. Audit M1.)
      const ready = wallUi.on === key && wallUi.shows && !wallUi.gliding && !wallGoing && !!wallUi.hands && !wallTourCovered();
      calm = ready ? calm + 1 : 0;
      // (A few frames once there: the place's slide, the Wall's things in.)
      if (calm >= 6) return true;
      await nextFrame();
    }
    return false;
  }
  /** A board opened on its Wall side as the place changed (`how`: "opened", or "back" / "show"
   * when it was made to): the tour's first opening, once it has shown a moment; Dobo starting on
   * a Wall, once the panel shows. */
  let wallOpenedAt: { key: string; turn: number; how: WallReach } | null = null;
  function wallOpened(key: string, how: WallReach) {
    wallOpenedAt = { key, turn: wallTurn, how };
    if (shown) setTimeout(() => wallOpenedShown(), reduce.matches ? 90 : 260);
  }
  function wallOpenedShown() {
    const o = wallOpenedAt;
    if (!o || !shown) return;
    wallOpenedAt = null;
    const live = () => wallUi.on === o.key && wallTurn === o.turn && wallUi.shows;
    if (!live()) return;
    maybeStart({ board: o.key, how: o.how, first: false, narrow: wallUi.narrow, docked: store.win.mode === "docked", cam: wallUi.cam, current: live });
  }
  // A view over the board closes what floats over it from outside it (the board's right-click
  // menu, an idea's, the Copy menu, a board's or folder's menu and its picker, "Link to…", a
  // Calendar line's menu): they stayed on top of the view, open and pressable. Covers fix L4.
  $effect(() => {
    if (!covered) return;
    untrack(() => {
      boardMenuAt = null;
      ideaMenu = null;
      copyAt = null;
      if (placeUi.menu) placeUi.menu = null;
      if (placeUi.picker) placeUi.picker = null;
      if (links.picker) links.picker = null;
      if (lineUi.menu) closeLineMenu();
    });
  });
  // The Style panel only under a view the user opened: one that opens by itself (Tidy from a
  // notification, the picture viewer) leaves it open beside, as before, with the page it was on
  // and a theme name being typed. Break fix, covers L2.
  let askedCover = $derived(settingsOpen || searchOpen || (tidyOpen && !tidyByItself) || !!store.archiveOpen || !!reportOpen || !!whatsNew || store.templatesOpen || onboarding || termsOpen);
  $effect(() => {
    if (!askedCover) return;
    untrack(() => {
      if (look.panelOpen) look.panelOpen = false;
    });
  });
  // A full view over the board: the board waits to show notes put back from the archive.
  $effect(() => {
    store.over = settingsOpen || searchOpen || tidyOpen || !!store.archiveOpen || !!reportOpen || !!whatsNew || store.templatesOpen || viewer.open;
  });

  // ---- The Archive ----
  /** The Archive page, on the tab the store's `openArchive` set (the Archive, "See the Trash", or
   * the Trash while only it holds notes). */
  function openArchive(from: "board" | "settings") {
    if (onboarding) return;
    // ("Gone in 12 days" counts from the Trash's time now.)
    void store.readTrashTime();
    tour.close();
    searchOpen = tidyOpen = false;
    look.panelOpen = false;
    viewer.open = false;
    store.templatesOpen = false;
    boardMenuAt = null;
    ideaMenu = null;
    settingsOpen = false;
    reportOpen = null;
    whatsNew = null;
    // ("See archive" has nothing left to say once it is open.)
    if (store.toast?.more) store.toast = null;
    store.archiveOpen = from;
  }
  /** Back to the board. Notes just put back that belong to the other space: the board shows
   * their space, so their cards are seen settling in (only when one shows there, at the place
   * open in it: one back on another board stays where it is, its toast said which; the board
   * open never changes). */
  function closeArchive() {
    store.archiveOpen = null;
    const back = store.arriving.map((id) => store.notes.find((n) => n.id === id)).filter((n) => !!n);
    if (!back.length || store.view === "all" || back.some((n) => n.space === store.view)) return;
    const there = back.find((n) => store.showsIn(n, n.space));
    if (there) void store.setView(there.space);
  }
  /** Back one level: to Settings › Archive when it was opened from there, else the board. */
  function archiveBack() {
    if (store.archiveOpen !== "settings") return closeArchive();
    store.archiveOpen = null;
    settingsAt = { key: "Archive", n: (settingsAt?.n ?? 0) + 1 };
    settingsOpen = true;
  }

  /** Settings › Help (or › Keyboard). */
  function openHelp(key: "Help" | "Keyboard" = "Help") {
    if (onboarding) return;
    helpMenu.open = false;
    tour.close();
    searchOpen = tidyOpen = false;
    store.archiveOpen = null;
    reportOpen = null;
    whatsNew = null;
    look.panelOpen = false;
    viewer.open = false;
    store.templatesOpen = false;
    boardMenuAt = null;
    ideaMenu = null;
    if (store.ruler?.mode === "click") store.ruler = null;
    settingsAt = { key, n: (settingsAt?.n ?? 0) + 1 };
    settingsOpen = true;
  }

  // ---- Report a problem ----
  function openReport(from: "board" | "settings") {
    if (onboarding) return;
    helpMenu.open = false;
    tour.close();
    searchOpen = tidyOpen = false;
    store.archiveOpen = null;
    look.panelOpen = false;
    viewer.open = false;
    store.templatesOpen = false;
    boardMenuAt = null;
    ideaMenu = null;
    settingsOpen = false;
    whatsNew = null;
    reportOpen = from;
  }
  /** Back one level: to Settings › Help when it was opened from there, else the board. */
  function reportBack() {
    const from = reportOpen;
    reportOpen = null;
    if (from !== "settings") return;
    settingsAt = { key: "Help", n: (settingsAt?.n ?? 0) + 1 };
    settingsOpen = true;
  }

  // ---- What's new ----
  function openWhatsNew(from: "board" | "settings", shown: Shown) {
    if (onboarding || termsOpen || !shown.entries.length) return;
    helpMenu.open = false;
    tour.close();
    searchOpen = tidyOpen = false;
    store.archiveOpen = null;
    look.panelOpen = false;
    viewer.open = false;
    store.templatesOpen = false;
    boardMenuAt = null;
    ideaMenu = null;
    settingsOpen = false;
    reportOpen = null;
    whatsNew = { from, shown };
  }
  /** The running version (Rust's own, as Settings › Updates shows it). */
  async function runningVersion(): Promise<string> {
    if (updates.v?.current) return updates.v.current;
    return store.backend
      .updateStatus()
      .then((v) => v.current)
      .catch(() => "");
  }
  /** From the "?" menu or Settings › Updates: the running version's own part. */
  async function reopenWhatsNew(from: "board" | "settings") {
    const now = await runningVersion();
    openWhatsNew(from, { entries: ownSection(bundled(i18n.lang), now), since: null });
  }
  /** Back one level: to Settings › Updates when it was opened from there, else the board. */
  function whatsNewBack() {
    const from = whatsNew?.from;
    whatsNew = null;
    if (from !== "settings") return;
    settingsAt = { key: "Updates", n: (settingsAt?.n ?? 0) + 1 };
    settingsOpen = true;
  }
  // Once after an update, a moment after the panel shows: every version since the one you had
  // (whats_new_seen, whatsnew.ts). Never over the first-run window or the terms (after them,
  // then; the recovery screen comes before the board), never while the window is hidden (started
  // with Windows) or over something already opened: at the next show, then. Noted at once, so it
  // shows only once, whatever happens next; a first install only notes this version. (Only the
  // gates and the panel showing again arm it: the running version is read once, so the update
  // checks' news never brings it up later, in the middle of someone's work.)
  let whatsNewDone = false;
  let running = $derived(updates.v?.current ?? "");
  $effect(() => {
    if (whatsNewDone || !started || onboarding || termsOpen || !shown) return;
    const now = running;
    if (!now) return;
    const id = setTimeout(() => whatsNewOnce(now), reduce.matches ? 200 : 650);
    return () => clearTimeout(id);
  });
  /** What's new is due at this start and hasn't shown yet (the Wall's own tour waits for it). */
  function whatsNewDue(): boolean {
    if (whatsNewDone || !running) return false;
    return planAfterStart(store.settings.whats_new_seen, running, bundled(i18n.lang)).kind === "show";
  }
  /** Words being typed: a field with something in it has the keyboard. */
  function midTyping(): boolean {
    const a = document.activeElement as HTMLElement | null;
    if (!a) return false;
    if (a.isContentEditable) return true;
    return (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) && a.value.trim() !== "";
  }
  function whatsNewOnce(now: string) {
    if (whatsNewDone) return;
    const plan = planAfterStart(store.settings.whats_new_seen, now, bundled(i18n.lang));
    const step = whatsNewStep(plan.kind, {
      hidden: !shown || document.hidden || store.peek,
      setup: onboarding || termsOpen,
      covered: boardCovered() || tour.open || !!itemDrag.item,
      typing: midTyping(),
    });
    if (step === "wait") return;
    whatsNewDone = true;
    if (step === "note" || step === "show") void store.setSetting("whats_new_seen", now);
    if (step === "show" && plan.kind === "show") openWhatsNew("board", plan);
  }
  /** Once, a moment after the first-run setup: a gentle offer, never started by itself. */
  function offerTour() {
    if (store.settings.tour_offered || store.settings.tour_seen) return;
    const offer = () => {
      if (tour.open || onboarding) return;
      // (After a word already showing, the recovery screen's for one: never over it.)
      if (store.toast) return void setTimeout(offer, 1000);
      void store.setSetting("tour_offered", Date.now());
      store.showToast(() => t("New here? A one-minute tour."), { label: () => t("Take the tour"), run: startTour }, 15_000);
    };
    setTimeout(offer, 1400);
  }

  /** Once, for someone set up before the tour came: "New: a one-minute tour", on a free board a
   * moment after the panel shows (never over something open, never taking the keyboard). Shown
   * once, it never comes back, taken or not. */
  let setUpBefore = false;
  let newsTimer: ReturnType<typeof setTimeout> | null = null;
  function tourNews() {
    if (!setUpBefore || newsTimer || store.settings.tour_offered || store.settings.tour_seen) return;
    newsTimer = setTimeout(() => {
      newsTimer = null;
      if (!shown || onboarding || termsOpen || tour.open || store.toast || boardCovered() || store.ruler || itemDrag.item) return;
      // One ask at a time: not beside the evening's Look back card, a reminder's "later" choices or
      // the Sticky Notes dates offer (it comes on a later show).
      if (store.lookback || store.laterFor != null || (inTauri && store.settings.sticky_imported && !store.settings.sticky_dates_offered)) return;
      if (store.settings.tour_offered || store.settings.tour_seen) return;
      void store.setSetting("tour_offered", Date.now());
      store.showToast(() => t("New: a one-minute tour."), { label: () => t("Take the tour"), run: startTour }, 15_000, { label: () => t("Not now"), run: () => {} });
    }, reduce.matches ? 900 : 1600);
  }

  // (Said a moment after the selection rests: a quick run of arrows is one announcement.)
  let boardSays = $state("");
  $effect(() => {
    const words = focusWords();
    const id = setTimeout(() => (boardSays = words), words ? 150 : 0);
    return () => clearTimeout(id);
  });

  /** Tidy, New note and the picture viewer step away (each with its own closing) before Style,
   * Settings or Search opens: one would otherwise open under them, unseen, with their keys still
   * live. */
  function closeOverBoard() {
    tidyOpen = false;
    store.templatesOpen = false;
    viewer.open = false;
    // (Report a problem keeps what you typed for when it opens again.)
    reportOpen = null;
    whatsNew = null;
  }
  function toggleStyle() {
    // (Not under the first-run window or the terms: only they answer then.)
    if (onboarding || termsOpen) return;
    if (look.panelOpen) look.panelOpen = false;
    else {
      closeOverBoard();
      look.open("main");
      settingsOpen = false;
      // (Search too: the panel would open over it while its field kept the keyboard.)
      searchOpen = false;
      store.archiveOpen = null;
    }
  }
  /** Ctrl+Shift+A (Calendar K2b-a): the Calendar, opened (the views over the board closing) or
   * closed again. */
  function calendarByKey() {
    if (onboarding || termsOpen || tour.open) return;
    if (store.calendar.open && !store.over && !look.panelOpen) return shutCalendar();
    closeOverBoard();
    settingsOpen = searchOpen = false;
    look.panelOpen = false;
    store.archiveOpen = null;
    if (store.calendar.open) return;
    calendarUi.opener = null;
    calendarUi.wantKeys = true;
    store.openCalendar();
  }
  /** Ctrl+Shift+W (W5): the board showing turned over, to its Wall or back to its columns. Over
   * the Calendar, the Calendar closes (the board comes back on the side it was on); over a view
   * (Settings, Search, Tidy…), the view closes, and from the columns the board turns to its Wall
   * as it does (a Wall or the Calendar under the view only shows again). In All or a folder: a short tip, and
   * nothing else (wallKeys `wallToggle`). */
  function wallByKey() {
    if (onboarding || termsOpen || tour.open) return;
    const covered = settingsOpen || searchOpen || tidyOpen || !!store.archiveOpen || viewer.open || store.templatesOpen || !!reportOpen || !!whatsNew;
    const act = wallToggle({ board: wallBoard, on: !!wallUi.on, calendar: store.calendar.open, covered });
    if (act === "tip") return store.showToast(() => t("Open a board, Work or Personal to see its wall."), undefined, 5000);
    // (The board's own page showing: its Wall, the side after it.)
    if (page.open && page.place != null && !covered) return pickSide("wall");
    // (A page showing is saved, then closes; the board under it turns as it does from the board.
    // Audit F3.)
    if (page.open) void page.leave();
    if (store.calendar.open && !covered) return shutCalendar();
    // (The board may still owe the window's new width, given it under the view: it takes it and is
    // measured before its Wall starts from it. A first Wall kept the old columns for good, notes out
    // of the window.)
    const hands = act === "wall" && store.board?.owes?.() ? store.board : null;
    if (covered) {
      closeOverBoard();
      settingsOpen = searchOpen = false;
      store.archiveOpen = null;
      whatsNew = null;
    }
    if (hands) {
      flushSync();
      void hands.settle?.().then(() => store.board === hands && wallUi.pick("wall"));
    } else if (act === "wall") wallUi.pick("wall");
    else if (act === "columns") wallUi.pick("columns");
  }
  /** The tree of boards and folders (not under a view over the whole board: it would open
   * unseen). From the keyboard, it takes the keyboard. */
  function toggleTree() {
    if (onboarding || termsOpen || store.over) return;
    tree.toggle(true);
  }
  function toggleSettings() {
    if (onboarding || termsOpen) return;
    settingsAt = null;
    settingsOpen = !settingsOpen;
    if (settingsOpen) closeOverBoard();
    searchOpen = false;
    look.panelOpen = false;
    store.archiveOpen = null;
  }

  /** Page Up / Page Down / Home / End move through the board, or the Calendar in its place
   * (nothing open over them, not typing). */
  function scrollKey(e: KeyboardEvent): boolean {
    if (typing() || pageCovered() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    // (The page beside the board, with the keyboard in it: that page.)
    const beside = inBeside() ? document.activeElement?.closest("[data-beside]")?.querySelector<HTMLElement>(".page-scroll") : null;
    const el = beside ?? (wallUi.shows ? null : scroller);
    if (!el) return false;
    const h = el.clientHeight * 0.85;
    const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (e.key === "PageDown") el.scrollBy({ top: h, behavior });
    else if (e.key === "PageUp") el.scrollBy({ top: -h, behavior });
    else if (e.key === "Home" && !store.focus) el.scrollTo({ top: 0, behavior });
    else if (e.key === "End" && !store.focus) el.scrollTo({ top: el.scrollHeight, behavior });
    else return false;
    return true;
  }

  function onKey(e: KeyboardEvent) {
    // (A key that finishes a composed character in a field, its Esc included, is the field's.)
    // (Nor while the terms of use wait: only their two buttons answer then.)
    if (e.defaultPrevented || composing(e)) return;
    // (The first-run window's rows of choices still take their arrows.)
    if (onboarding || termsOpen) {
      if (gridKey(e)) e.preventDefault();
      return;
    }
    // F1: the "?" menu at the board's corner (the tour first); again, or with a view open over
    // the board, Help itself.
    if (e.key === "F1" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      // (Not in the middle of carrying a line or a note: nothing opens under it.)
      if (itemDrag.item || store.carrying) return;
      if (!e.repeat && !helpMenu.open && !pageCovered() && !tour.open) helpMenu.open = true;
      else if (!e.repeat) openHelp();
      return;
    }
    // A line or a note being carried: nothing opens or closes under it, nothing is undone from
    // under it (Esc, which calls the carry off, is the carry's own). (A note's too: Ctrl+, opened
    // Settings over it and the carry dropped under it. Covers fix L5.)
    if (itemDrag.item || store.carrying) return;
    // (A Wall showing takes its own keys first: its zoom, Tab through its things, its tools and
    // Esc's chain (lib/wallKeys.ts). Not under a view over it.)
    // (Nor with the keyboard in the page beside: its keys are its own.)
    if (wallUi.shows && !pageCovered() && !inBeside() && wallKey(e)) {
      e.preventDefault();
      return;
    }
    // (A row or grid of choices with the keyboard on it takes its arrows first: a Style grid, the
    // note colours.)
    if (navKey(e) || calendarKey(e) || gridKey(e) || scrollKey(e)) {
      e.preventDefault();
      return;
    }
    // Ctrl+Shift+S: Style · Ctrl+Shift+P: Settings ("paramètres"); Ctrl+, too, the usual
    // place for Settings. They type nothing, so they work while writing in a note too; again
    // closes.
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (ctrl && e.shiftKey && (latinKey(e) === "s" || latinKey(e) === "p")) {
      e.preventDefault();
      if (latinKey(e) === "s") toggleStyle();
      else toggleSettings();
      return;
    }
    // Ctrl+Shift+A: the Calendar ("agenda"; again: closed). Over a view (Settings, Search…), they
    // close and it shows. It takes the keyboard (its day picked), as from its button by keyboard.
    if (ctrl && e.shiftKey && latinKey(e) === "a") {
      e.preventDefault();
      if (!e.repeat) calendarByKey();
      return;
    }
    // Ctrl+Shift+W: the board turned over, to its Wall and back again (W5). In All or a folder
    // (no Wall there), a short tip only. AZERTY's W is its own W (Ctrl+Shift+Z there stays Redo).
    if (ctrl && isWallKey(e)) {
      e.preventDefault();
      if (!e.repeat) wallByKey();
      return;
    }
    // Tab, the board's keys in use with a card's page out beside it: into its writing (Esc comes back out).
    if (e.key === "Tab" && !e.shiftKey && !ctrl && !e.altKey && page.aside != null && !page.open && store.focus && keyFree() && !pageCovered() && besideUi.hands) {
      e.preventDefault();
      besideUi.hands.enter();
      return;
    }
    // Ctrl+Shift+E: the board's page beside it (again: put away).
    if (ctrl && e.shiftKey && latinKey(e) === "e") {
      e.preventDefault();
      if (!e.repeat) besideByKey();
      return;
    }
    // Ctrl+Shift+B: the boards and folders (again: closed).
    if (ctrl && e.shiftKey && latinKey(e) === "b") {
      e.preventDefault();
      if (!e.repeat) toggleTree();
      return;
    }
    if (ctrl && !e.shiftKey && e.key === ",") {
      e.preventDefault();
      toggleSettings();
      return;
    }
    const size = (e.ctrlKey || e.metaKey) && !e.altKey ? sizeKey(e) : null;
    if (size != null) {
      e.preventDefault();
      stepSize(size);
      return;
    }
    // (/ is a key of the board and the views over it, not of Tidy, the Archive, the picture viewer
    // or New note: there, with the keyboard on a choice or a card, it would close them by
    // surprise. The shortcut still opens Search from them, closing them first.)
    const slash = e.key === "/" && !typing() && !e.ctrlKey && !e.altKey && !e.metaKey && !tidyOpen && !store.archiveOpen && !reportOpen && !whatsNew && !viewer.open && !store.templatesOpen;
    if (matches(e, store.shortcuts.search) || slash) {
      e.preventDefault();
      openSearch();
      return;
    }
    if (e.key !== "Escape") {
      // The board by keyboard (only when nothing is open on top of it, and the keyboard is on the
      // board itself or the entry line, whose Down steps onto it; elsewhere, only Undo / Redo).
      // (Report a problem: its box has its own Undo, the board none.)
      const over = settingsOpen || searchOpen || tidyOpen || viewer.open || store.templatesOpen || !!reportOpen || !!whatsNew;
      const a = document.activeElement;
      // (The board waiting under the Calendar or a page has no keys: they'd act on notes out of
      // sight. D11.)
      const away = !!store.archiveOpen || store.calendar.open || page.open || recent.open;
      // (The place put aside while a view was open, if it hasn't come back yet.)
      if (!over && !away && keyFree()) unpark();
      if (!over && !away && (keyFree() || a?.id === "capture" ? boardKey(e) : undoKey(e))) e.preventDefault();
      // The Archive page and the Calendar: only Undo / Redo (a deleted note comes back with Ctrl+Z,
      // a line ticked by mistake is open again). Down from the empty entry line goes into the
      // Calendar, to its day picked (as it steps onto the board).
      else if (!over && store.calendar.open && a?.id === "capture" && !(a as HTMLInputElement).value && e.key === "ArrowDown" && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        calendarUi.wantKeys = true;
      } else if (((!over && away) || viewerAlone()) && undoKey(e)) e.preventDefault();
      return;
    }
    // (Esc in a page's writing takes the keyboard out of it, the editor's own Esc: Back is the
    // next Esc. D11.)
    if (page.open && (e.target as Element | null)?.closest?.("[data-page] .writing")) return;
    if ((e.target as Element | null)?.closest?.("[data-beside] .writing")) return;
    // Esc closes the topmost thing; then it leaves the board's keyboard focus; with nothing
    // open, a docked panel slides away. The entry line keeps what you typed.
    if (closeTopLayer()) {
      e.preventDefault();
      return;
    }
    // (The page out beside the board: tucked in, before the board's own. A card's: put away at once, whatever
    // links were followed in it; Alt+Left goes back along them.)
    if (page.beside && page.aside != null) {
      asideAway(true);
      e.preventDefault();
      return;
    }
    if (page.beside && boardOpen != null) {
      void besideUi.keep(boardOpen, { out: false });
      e.preventDefault();
      return;
    }
    if (store.focus) {
      store.focus = null;
      e.preventDefault();
      return;
    }
    if (store.win.mode === "docked" && !onboarding) hide();
  }

  // The picture viewer alone over the board: Undo / Redo there too (a picture removed by mistake
  // comes back with Ctrl+Z). App audit data M4, fixer A.
  const viewerAlone = () => viewer.open && !settingsOpen && !searchOpen && !tidyOpen && !store.templatesOpen && !reportOpen && !whatsNew;

  // A pasted picture: onto the note under the mouse, else as a new line in the Inbox (or the
  // note the entry line writes into).
  async function onPaste(e: ClipboardEvent) {
    // (A page showing: a paste is its writing's, pictures too, never the hovered note's nor the
    // Inbox's out of sight. The editor takes it, or nothing does. The page beside the board, with the
    // keyboard in it: the same.)
    if (page.open || inBeside()) return;
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
    const words = e.clipboardData?.getData("text/plain") ?? "";
    // (Words pasted where something is typed in: the field's own paste, even with a picture beside
    // them (Word and Excel put one of what was copied): never a picture, and the typing goes on.
    // W2b extra round, L3.)
    if (typedPaste({ typing: typing(), text: words })) return;
    // (The Wall's own tour showing: nothing is pasted under it, by Shift+Insert either (its keys stop
    // Ctrl+V): a picture went into the Inbox, out of sight. 1.5.1 audit A4.)
    if (wallTour.attached) return void e.preventDefault();
    // (Text pasted on a Wall, nothing being typed in: words in the middle of its view. A link
    // stays its words: nothing is ever fetched. W2a.)
    if (!files.length && wallUi.shows && wallUi.hands && !pageCovered() && !typing() && !onboarding) {
      if (words.trim()) {
        e.preventDefault();
        wallUi.hands.paste(words);
      }
      return;
    }
    if (!files.length || onboarding || tidyOpen) return;
    e.preventDefault();
    const capturing = document.activeElement === captureInput;
    // (One too big, or that can't be kept, is said; a line made for none of them goes again, and
    // the entry line keeps its words: store `pastePictures`, app audit data M3.)
    const hoverNote = pasteAim.note;
    if (hoverNote != null && !inMemory(hoverNote) && !capturing) {
      await store.pastePictures(hoverNote, files, null);
      return;
    }
    // (Pictures pasted on a Wall, not over a note nor into the entry line: on that wall, at the
    // pointer when it is over its paper, else in free room in its view, in a row. Their bytes:
    // nothing is ever fetched. W2b. Pictures alone pasted while words or a zone's name are typed in
    // there: that typing ends and they go on the wall beside it, never into the Inbox: W2b fix
    // round, L3.)
    if (wallUi.shows && wallUi.hands && !capturing && !pageCovered() && (!typing() || wallTyping())) {
      await wallUi.hands.pastePictures(files);
      return;
    }
    const noteId = await store.inboxId(store.space).catch(() => null);
    if (noteId == null) return;
    const text = captureInput?.value.trim() || t("Picture");
    if (!(await store.pastePictures(noteId, files, text))) return;
    if (captureInput && capturing) {
      captureInput.value = "";
      captureInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function onPointerOver(e: PointerEvent) {
    pasteAim.over((e.target as HTMLElement).closest<HTMLElement>("[data-drop-note]")?.dataset.dropNote);
  }
  // (Out of the window, or onto a layer outside the shell: over no card, so a paste never lands in
  // the last card the pointer crossed. W2b, the paste over a card's round.)
  function onPointerOut(e: PointerEvent) {
    const to = e.relatedTarget;
    pasteAim.out(to instanceof Node && (e.currentTarget as HTMLElement).contains(to));
  }

  // Right-click on the board (a long press with a finger or a pen too): on a note or a line, its
  // own menu at the pointer (its ⋯ menu; an idea's short one, below); on an empty spot, the
  // board's: "Change background…". (Selected words and links keep the Copy menu, fields
  // WebView2's own; nothing opens while something is carried.) From the keyboard (Shift+F10, the
  // Menu key, on a button of a note or a line), at its ⋯.
  let boardMenuAt = $state.raw<Point | null>(null);
  /** Where on the board it was right-clicked (its "New note" goes there; null from the keyboard:
   * at the usual place, at the end). */
  let boardSpot: BoardPoint | null = null;
  function boardMenu(e: MouseEvent) {
    // (Selected words or a link: the Copy menu, below, took it.)
    if (e.defaultPrevented) return;
    const t = e.target as HTMLElement;
    // (No menu of Dobo's opens: the board's place, put aside by the press, goes, as on a click.
    // A right-click inside a menu already open puts nothing aside: the place that menu set aside
    // when it opened stays, to come back when it closes.)
    const none = () => void (t.closest(AWAY) || park(null));
    if (itemDrag.item || rightClick.carrying) return void (e.preventDefault(), none());
    if (tour.open) return none();
    const keys = fromKeys(e);
    const on = menuTargetOf(t);
    if (on?.kind === "none") return none();
    // (In the Calendar, a line opens its own menu (AgendaRow); elsewhere in it, none of the board's.)
    if (!on && t.closest(".calendar-place")) return none();
    // (Nor on the page beside the board: it has its own.)
    if (!on && t.closest("[data-beside]")) return none();
    if (on) {
      // (Words selected under it, in the browser preview: the browser's own menu, to copy them.)
      if (!keys && selectedAt(window.getSelection(), e.clientX, e.clientY)) return none();
      e.preventDefault();
      const it = on.kind === "line" ? store.items.find((i) => i.id === on.id) : null;
      if (on.kind === "line" && !it) return none();
      // (The board's keyboard place, put aside by the press, moves to what was right-clicked.)
      if (parked) park({ note: it ? it.note_id : on.id, item: it?.id ?? null });
      askMenu(on.kind, on.id, keys ? null : { x: e.clientX, y: e.clientY }, !!t.closest("[data-beside]"));
      return;
    }
    if (t.closest(".slot, input, textarea, [contenteditable], a, button")) return none();
    e.preventDefault();
    // In a folder, its empty space: New board, New folder (there are no notes to make here).
    if (folderOpen) {
      none();
      placeUi.openMenu({ x: e.clientX, y: e.clientY }, { kind: "empty", space: folderOpen.space, parent: folderOpen.id, at: "cards" }, keys);
      return;
    }
    boardSpot = keys ? null : (store.board?.point({ x: e.clientX, y: e.clientY }) ?? null);
    boardMenuAt = { x: e.clientX, y: e.clientY };
  }
  /** A press on the veil of one of these menus, which it closes: with the right button, over a Wall,
   * a drag then moves its view, as a press on the Wall does. */
  function veilPress(e: PointerEvent) {
    if (e.button === 2 && e.pointerType !== "touch") wallUi.hands?.rightPress(e);
  }
  /** "New note" in the board's menu: an empty note where it was clicked, its title ready. */
  function newNoteHere() {
    const at = boardSpot;
    boardMenuAt = null;
    void store.fromTemplate(null, "", { at, fresh: true });
  }
  /** "New note from a template…": the New note window; its note goes where it was clicked. */
  function templateHere() {
    const at = boardSpot;
    boardMenuAt = null;
    store.openTemplates(at);
  }
  // The keyboard's right-click for a menu Dobo already opened from the key (Shift+F10 or the Menu
  // key on the board's selected note or line): set aside, never a second menu over it. So is the
  // one that ends a drag of a Wall's view with the right button: no menu, so the board's place its
  // press put aside goes, as on any other drag of the view.
  $effect(() => {
    const key = (e: KeyboardEvent) => noteMenuKey(e);
    const menu = (e: MouseEvent) => {
      const drag = endsDrag(e);
      if (!drag && !swallowed()) return;
      if (drag) park(null);
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("contextmenu", menu, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("contextmenu", menu, true);
    };
  });
  // An idea has no ⋯: its right-click (or Shift+F10, the Menu key) opens a short menu of its own:
  // Copy text, Make it a task, Make a new note of it, Delete. From the keyboard, under its words.
  let ideaMenu = $state.raw<{ id: number; at: Point } | null>(null);
  const ideaMotion = { y: -4 };
  $effect(() => {
    const a = rightClick.ask;
    if (a?.kind !== "line") return;
    untrack(() => {
      const it = store.items.find((i) => i.id === a.id);
      if (it?.kind !== "idea" || !takeMenu("line", it.id)) return;
      const words = document.querySelector(`${liveLine(it.id)} .idea-text`)?.getBoundingClientRect();
      const at = a.at ?? (words ? { x: words.left, y: words.bottom + 4 } : null);
      if (at) ideaMenu = { id: it.id, at };
    });
  });
  let ideaItem = $derived(ideaMenu ? store.items.find((i) => i.id === ideaMenu!.id) : undefined);
  $effect(() => {
    if (ideaMenu && !ideaItem) ideaMenu = null;
  });
  $effect(() => {
    if (!ideaMenu) return;
    return pushLayer(() => (ideaMenu = null));
  });
  // The menu is the top layer while it shows: Esc (or Back) closes just it, not what is under it.
  $effect(() => {
    if (!boardMenuAt) return;
    return pushLayer(() => (boardMenuAt = null));
  });
  /** The board's menu takes the keyboard while it shows (its first line), and gives it back to
   * where it was when it closes with nothing else taking it. */
  function ctxFocus(node: HTMLElement) {
    const was = document.activeElement as HTMLElement | null;
    node.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    return {
      destroy() {
        const a = document.activeElement;
        if (was?.isConnected && was !== document.body && (!a || a === document.body || node.contains(a))) was.focus({ preventScroll: true });
      },
    };
  }
  // Right-click selected words (a folder's path in Settings, a message, a found line) or a link:
  // Copy, or Copy link (WebView2's own menu stays in fields only).
  let copyAt = $state<({ x: number; y: number } & CopyOffer) | null>(null);
  $effect(() => {
    const open = (e: MouseEvent) => {
      // (Only the words right-clicked: words selected elsewhere on the page aren't offered.)
      const offer = copyOffer(e.target, selectedAt(window.getSelection(), e.clientX, e.clientY));
      if (!offer || onboarding) return;
      e.preventDefault();
      copyAt = { ...offer, x: e.clientX, y: e.clientY };
    };
    document.addEventListener("contextmenu", open, true);
    return () => document.removeEventListener("contextmenu", open, true);
  });
  $effect(() => {
    if (!copyAt) return;
    return pushLayer(() => (copyAt = null));
  });
  /** How the board's menus come in (from above, or below when opened above the pointer). */
  const boardMotion = { y: -4, duration: 160 };
  const copyMotion = { y: -4, duration: 160 };
  async function copyOut(what: string) {
    copyAt = null;
    await store.copy(what);
  }
  /** Arrows, Home / End move through the board's menu, as in the app's other menus. */
  function ctxKeys(e: KeyboardEvent) {
    // (Tab leaves it: it closes, and Tab goes on.)
    if (e.key === "Tab") return void ((boardMenuAt = null), (copyAt = null), (ideaMenu = null));
    const list = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") list[(i + 1) % list.length]?.focus();
    else if (e.key === "ArrowUp") list[(i - 1 + list.length) % list.length]?.focus();
    else if (e.key === "Home") list[0]?.focus();
    else if (e.key === "End") list[list.length - 1]?.focus();
    else return;
    e.preventDefault();
  }

  // ---- The docked panel's width, dragged by its inner edge ----
  let resizing = $state(false);
  function gripDown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const startX = e.screenX;
    const startW = store.win.width;
    // Docked right, the handle is on the left: dragging left makes it wider.
    const sign = left ? 1 : -1;
    let want = startW;
    let sent = startW;
    let busy = false;
    let frame = 0;
    resizing = true;
    // One resize per frame, never two at once (the window follows smoothly).
    const send = async () => {
      frame = 0;
      if (busy || want === sent) return;
      busy = true;
      sent = want;
      await store.resizeDocked(want, true, false);
      busy = false;
      if (want !== sent && !frame) frame = requestAnimationFrame(send);
    };
    const move = (ev: PointerEvent) => {
      want = Math.round(startW + sign * (ev.screenX - startX));
      if (!frame) frame = requestAnimationFrame(send);
    };
    const up = async (e: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (frame) cancelAnimationFrame(frame);
      resizing = false;
      // (The system took the pointer: the width goes back to what it was.)
      await store.resizeDocked(e.type === "pointercancel" ? startW : want, true, true);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }
  function gripKey(e: KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    const wider = left ? e.key === "ArrowRight" : e.key === "ArrowLeft";
    void store.resizeDocked(store.win.width + (wider ? 20 : -20), false, true);
  }

  const edges = ["North", "South", "East", "West", "NorthEast", "NorthWest", "SouthEast", "SouthWest"];

  // ---- Boards and folders: the tree at the board's left, and the board's place ----
  // With room, the tree pushes the board aside (its room opening, the board narrowing with it);
  // without (less than MIN_BOARD left for the board), it opens over the board.
  let stageW = $state(0);
  // (With the page out beside the board, the tree pushes only where it leaves room for both.)
  $effect(() => {
    tree.setRoom(page.beside ? stageW - ((page.aside != null ? CARD_ROOM : LEAST + KEEP) - MIN_BOARD) : stageW);
  });
  // (While the tree's room opens or closes, the board knows the width it is going to; never longer
  // than that.)
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  function hold(e: Event | null, opening = false) {
    if (holdTimer) clearTimeout(holdTimer);
    const w = e ? (e.currentTarget as HTMLElement).getBoundingClientRect().width : 0;
    // (Opening, its room starts from nothing, or from where a closing left it.)
    const push = !e ? 0 : opening ? -(TREE_W - (w >= TREE_W - 1 ? 0 : w)) : w;
    // (The page beside gives way in that same moment, or takes its own width again.)
    const beside = !e || sheetRoom.laid <= TUCK ? 0 : sheetPlace != null ? sheetRoom.laid - besideUi.widthNow(sheetPlace) : sheetRoom.laid;
    const by = push ? push + sheetRoom.justGiven() + beside : 0;
    holdTimer = by ? setTimeout(() => (store.boardHold = 0), PUSH_MS + 300) : null;
    store.boardHold = by;
  }
  // A board whose notes are held by pins or tape has a little more room above them (`.held`).
  // Moving to one from a board without (or the Style panel changing it), what is on the board
  // glides by that much instead of jumping: a transform only, never laid out again each frame.
  let held = $derived(heldBy(look.showActive) !== "none");
  // (The room is at the board's very top: over the top that stays when there is one, and the
  // notes under it move by as much.)
  const heldBox = () => untrack(() => (pinTop ? topEl : scroller));
  // (How much: the CSS's own room (`.held .top`, `.held .scroll`: 8 px more, none under a bar),
  // never read from the page in the middle of the change: that read worked the board's styles
  // and layout out at once, 50 ms on a Style pick. App audit speed M5.)
  const HELD_ROOM = 8;
  let heldWas: boolean | null = null;
  let roomWas = 0;
  $effect(() => {
    const h = held;
    const room = h && !(store.openPlace || store.calendar.open) ? HELD_ROOM : 0;
    const changed = heldWas !== null && h !== heldWas;
    const d = roomWas - room;
    heldWas = h;
    roomWas = room;
    const s = heldBox();
    if (!changed || !s || !d || reduce.matches) return;
    const moved = [...(s === scroller ? [] : boxesIn(untrack(() => scroller))), ...boxesIn(s)];
    for (const c of moved)
      if (c instanceof HTMLElement) c.animate([{ transform: `translateY(${d}px)` }, { transform: "translateY(0)" }], { duration: 320, easing: GLIDE, composite: "add" });
  });

  /** What is in `el` that can move (a transform): its children, and what is in the slots among
   * them (`.slot`: no box of their own, the path bar's and the Inbox's places). */
  function boxesIn(el: Element | undefined): Element[] {
    return el ? [...el.children].flatMap((c) => (c.classList.contains("slot") ? boxesIn(c) : [c])) : [];
  }

  /** Moves the path bar or the Inbox to where it goes (`to`), the same elements, never made again:
   * what is open in them, their glide, the keyboard on them, all go with them (`moveBefore` keeps
   * even the focus; else a plain move). */
  function moveTo(node: HTMLElement, to: HTMLElement | undefined) {
    const go = (t: HTMLElement | undefined) => {
      if (!t || node.parentNode === t) return;
      const keep = (t as HTMLElement & { moveBefore?: (n: Node, c: Node | null) => void }).moveBefore;
      try {
        if (keep) return void keep.call(t, node, null);
      } catch {
        // (Not where it can keep things: a plain move.)
      }
      t.appendChild(node);
    };
    go(to);
    return { update: go };
  }
  /** How tall the top would be, at the top or among the notes: its room above, the path bar, the
   * Inbox (an open one with its lines). */
  function topNeed(seen?: Map<Element, number>): number {
    const col = boardCol;
    if (!col || !topEl) return 0;
    const bar = col.querySelector<HTMLElement>(".placebar");
    const inbox = inboxHost?.querySelector<HTMLElement>("[data-inbox-strip]");
    const r = topRooms(topEl, bar);
    // (The sizes the observer last gave, when given (`seen`): no layout read of its own. The
    // Inbox's are at the notes' size, under their zoom.)
    const barH = bar ? (seen?.get(bar) ?? bar.getBoundingClientRect().height) + r.barM : 0;
    const inboxH = !inbox ? 0 : seen?.has(inbox) ? seen.get(inbox)! * store.zoom : inbox.getBoundingClientRect().height;
    return r.pad + barH + inboxH;
  }
  /** The top's room above the path bar and the Inbox, and the bar's room under it: CSS constants
   * (`.top`, `.placebar`, and their `.held` rooms), read once for each look with pins or without,
   * with a bar or without. While the bar comes or goes (its room easing), as it is then. (App
   * audit speed M5: read at each look, they worked the board's styles out in the middle of a
   * note size's change, 130 ms on a big board.) */
  const roomsSeen = new Map<string, { pad: number; barM: number }>();
  function topRooms(top: HTMLElement, bar: HTMLElement | null): { pad: number; barM: number } {
    const key = `${held}|${!!bar}|${!!store.openPlace || store.calendar.open}`;
    const moving = !!bar && movesItself(bar);
    let r = moving ? undefined : roomsSeen.get(key);
    if (!r) {
      r = { pad: parseFloat(getComputedStyle(top).paddingTop) || 0, barM: bar ? parseFloat(getComputedStyle(bar).marginBottom) || 0 : 0 };
      if (!moving) roomsSeen.set(key, r);
    }
    return r;
  }
  // Whether the top stays: looked at again as the board's height changes and as the top's own
  // does (the Inbox opening or folding, a line added, the path bar coming or going). (As Dobo
  // starts, while what is above the board comes in, with the share it must take to come back:
  // never on the line, whatever it was before.)
  let startedAt = 0;
  $effect(() => {
    const c = boardCol;
    const host = inboxHost;
    void store.openPlace;
    // (The Calendar keeps its bar and the Inbox at the top while it shows: its lines scroll under
    // them.)
    const calendar = calendarUi.shown;
    // (From the notes read: the first look is theirs.)
    if (!c || !host || !started) return;
    startedAt ||= performance.now();
    const inbox = host.querySelector("[data-inbox-strip]");
    // (Its lines on their way in or out: opening, folding.)
    let waiting = false;
    const moving = () => {
      const body = inbox?.querySelector(":scope > .body");
      if (!body) return null;
      const runs = body.getAnimations().filter((a) => a.playState === "running");
      return runs.length ? runs : !store.inboxShown ? [] : null;
    };
    // (The board's, the Inbox's and the bar's sizes as the observer gives them, after the layout:
    // never read here in the middle of what writes to the page. App audit speed M5.)
    const seen = new Map<Element, number>();
    const look = () => {
      const was = untrack(() => pinTop);
      const fresh = performance.now() - startedAt < 2000;
      const now = calendar || keepTop(fresh ? false : was, seen.get(c) ?? c.getBoundingClientRect().height, untrack(() => topNeed(seen)));
      if (now === was) return;
      // (An Inbox folding, or opening, comes back to the top once it has, where it is: never in
      // the middle of it. Then it is looked at again, its lines gone or all in.)
      const runs = now ? moving() : null;
      if (runs) {
        if (runs.length && !waiting) {
          waiting = true;
          void Promise.allSettled(runs.map((a) => a.finished)).then(() => requestAnimationFrame(() => ((waiting = false), look())));
        }
        return;
      }
      flip(now);
    };
    const sizes = new ResizeObserver((es) => {
      for (const e of es) seen.set(e.target, e.borderBoxSize?.[0]?.blockSize ?? (e.target as HTMLElement).offsetHeight);
      look();
    });
    sizes.observe(c);
    if (inbox) sizes.observe(inbox);
    const bar = c.querySelector(".placebar");
    if (bar) sizes.observe(bar);
    // (A line coming or going: looked at once the frame is drawn, its sizes given by then.)
    let soon = 0;
    const lines = new MutationObserver(() => (soon ||= requestAnimationFrame(() => ((soon = 0), look()))));
    if (inbox) lines.observe(inbox, { childList: true });
    return () => (sizes.disconnect(), lines.disconnect(), cancelAnimationFrame(soon));
  });
  /** The top goes to stay in sight (`now`), or among the notes. The board keeps its place: the
   * notes on screen stay where they are, whatever moved above them. Two exceptions: coming back
   * to the top, it never hides the first row of notes under it (they come down whole under it,
   * gliding); and an Inbox just opened by hand, too long for the top, the board goes up to it, as
   * it was opened to be seen. What has to move glides, never jumps. */
  /** When another place last scrolled the board to its top (its Back and path in sight). */
  let placeScrollAt = -Infinity;
  function flip(now: boolean) {
    const s = scroller;
    const c = boardCol;
    const stage = s?.querySelector<HTMLElement>(".place-stage");
    // (While another place's own scroll to its top runs, that scroll is the move: nothing kept,
    // nothing glided on top of it.)
    if (!s || !c || !stage || performance.now() - placeScrollAt < 700) return void (pinTop = now);
    const colTop = c.getBoundingClientRect().top;
    const strip = inboxHost?.querySelector<HTMLElement>("[data-inbox-strip]");
    const bar = c.querySelector<HTMLElement>(".placebar");
    const at = (el: Element | null | undefined) => el?.getBoundingClientRect().top ?? null;
    const before = { stage: stage.getBoundingClientRect().top, strip: at(strip), bar: at(bar) };
    // (The first row in sight, from its top: the notes' top on the board.)
    const firstShown = before.stage >= colTop - 1;
    const opened = !now && performance.now() - store.inboxOpenedAt < 700;
    pinTop = now;
    void tick().then(() => {
      if (!s.isConnected) return;
      const max = s.scrollHeight - s.clientHeight;
      let to = s.scrollTop + (stage.getBoundingClientRect().top - before.stage);
      if (now && firstShown) to = 0;
      to = Math.max(0, Math.min(max, to));
      if (Math.abs(to - s.scrollTop) >= 0.5) s.scrollTop = to;
      if (opened && s.scrollTop > 0) return void s.scrollTo({ top: 0, behavior: reduce.matches ? "auto" : "smooth" });
      // (What moved after all glides there from where it was: what shows, then or now.)
      glideFrom(stage, before.stage);
      glideFrom(strip, before.strip);
      glideFrom(bar, before.bar);
    });
  }
  /** Something on the board's top or among the notes, moved (the top pinning or going back among
   * the notes): it glides to where it is now from where it was (`from`, on the page), if it shows
   * at either place. */
  function glideFrom(el: HTMLElement | null | undefined, from: number | null) {
    const c = boardCol;
    if (!el || !c || from == null || reduce.matches) return;
    const r = el.getBoundingClientRect();
    const col = c.getBoundingClientRect();
    if (Math.abs(r.top - from) < 0.5) return;
    const seen = (y: number) => y + r.height > col.top && y < col.bottom;
    if (!seen(from) && !seen(r.top)) return;
    // (Never what the board holds its place by while it glides: seen where it isn't, it would
    // keep the board from following what grows above the notes.)
    el.style.overflowAnchor = "none";
    const a = el.animate([{ transform: `translateY(${from - r.top}px)` }, { transform: "translateY(0)" }], { duration: 320, easing: GLIDE, composite: "add" });
    void a.finished.catch(() => {}).finally(() => (el.style.overflowAnchor = ""));
  }
  // The evening's look back, coming (or going) by itself while the board is scrolled: the notes
  // on screen hold still as it unfolds above them (or folds away), the board scrolling with it,
  // frame by frame. (Done here: the browser's own way of keeping the place loses it under the
  // top that stays, and throws the board back to its top.) Opened by hand, it goes up to it.
  let lookHost = $state<HTMLElement>();
  let lookKeep: number | null = null;
  let lookFree: ReturnType<typeof setTimeout> | undefined;
  /** The look back's hold on the scroll's anchoring (the Calendar's swap has its own). */
  let lookAnchor: (() => void) | null = null;
  $effect.pre(() => {
    void store.lookback;
    untrack(() => {
      const s = scroller;
      const stage = s?.querySelector(".place-stage");
      lookKeep = s && stage && s.scrollTop > 0 && !store.lookbackOpen ? stage.getBoundingClientRect().top : null;
      if (lookKeep == null || !s) return;
      const was = lookAnchor;
      lookAnchor = holdAnchor(s);
      was?.();
      clearTimeout(lookFree);
      lookFree = setTimeout(() => (lookAnchor?.(), (lookAnchor = null), (lookKeep = null)), 900);
    });
  });
  $effect(() => {
    const host = lookHost;
    const s = scroller;
    if (!host || !s) return;
    const keep = () => {
      const stage = s.querySelector(".place-stage");
      if (lookKeep == null || !stage || store.lookbackOpen) return;
      const d = stage.getBoundingClientRect().top - lookKeep;
      if (Math.abs(d) >= 0.5) s.scrollTop += d;
    };
    untrack(keep);
    const sizes = new ResizeObserver(() => untrack(keep));
    sizes.observe(host);
    // (Scrolled by hand meanwhile: the board is theirs, never taken back.)
    const mine = () => (lookKeep = null);
    const kinds = ["wheel", "pointerdown", "touchstart"] as const;
    for (const k of kinds) s.addEventListener(k, mine, { passive: true });
    window.addEventListener("keydown", mine, true);
    // (Gone: the last of its room too.)
    return () => {
      sizes.disconnect();
      for (const k of kinds) s.removeEventListener(k, mine);
      window.removeEventListener("keydown", mine, true);
      queueMicrotask(() => untrack(keep));
    };
  });
  // Scrolled: the notes fade under the top that stays (at rest, the first row's pins show whole).
  // The fade (a mask) is only there while it shows, and while it goes.
  $effect(() => {
    const s = scroller;
    if (!s) return;
    let gone: ReturnType<typeof setTimeout> | undefined;
    const see = () => {
      const on = s.scrollTop > 0.5;
      if (on === scrolled) return;
      scrolled = on;
      clearTimeout(gone);
      unfading = !on;
      if (!on) gone = setTimeout(() => (unfading = false), 300);
    };
    untrack(see);
    s.addEventListener("scroll", see, { passive: true });
    return () => (clearTimeout(gone), s.removeEventListener("scroll", see));
  });
  // The wheel over the top that stays scrolls the notes, as it does anywhere on the board (not
  // over a menu scrolling inside itself), never in the way of scrolling (a passive listener). A
  // touchpad's small steps move the notes as they come, as under it; a mouse wheel's big ones
  // glide, each turn adding to where the last one was going (until the notes are scrolled under
  // it, or a moment passes).
  function topWheel(node: HTMLElement, notes: HTMLElement | undefined) {
    let wheelTo: number | null = null;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => {
      const s = scroller;
      if (!s || e.ctrlKey || !pinTop || (e.target as HTMLElement).closest("[data-capped]")) return;
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? s.clientHeight : 1;
      const dy = e.deltaY * k;
      if (!dy) return;
      if ((e.deltaMode === 0 && Math.abs(e.deltaY) < 50) || reduce.matches) {
        wheelTo = null;
        return void s.scrollBy({ top: dy, behavior: "instant" });
      }
      const max = s.scrollHeight - s.clientHeight;
      wheelTo = Math.max(0, Math.min(max, (wheelTo ?? s.scrollTop) + dy));
      s.scrollTo({ top: wheelTo, behavior: "smooth" });
      clearTimeout(idle);
      idle = setTimeout(() => (wheelTo = null), 250);
    };
    // (The wheel under it, on the notes: the next turn here starts from where they are. The
    // notes come after the top: given as they are, `under`.)
    const own = () => (wheelTo = null);
    let s: HTMLElement | undefined;
    const under = (to: HTMLElement | undefined) => {
      if (to === s) return;
      s?.removeEventListener("wheel", own);
      s = to;
      s?.addEventListener("wheel", own, { passive: true });
    };
    under(notes);
    node.addEventListener("wheel", wheel, { passive: true });
    return {
      update: under,
      destroy() {
        clearTimeout(idle);
        node.removeEventListener("wheel", wheel);
        under(undefined);
      },
    };
  }

  /** The place open: its id (null: the main board, both in All). */
  let placeId = $derived(store.openPlace?.id ?? null);
  let folderOpen = $derived(store.openPlace?.kind === "folder" ? store.openPlace : null);
  /** Which way the board slides to the place opened: 1 deeper (in from the right), -1 up. */
  let slide = $state(1);
  let lastPlace: number | null = null;
  /** Until the first place has been shown (the ones after come in a frame late: Later.svelte). */
  const firstPlace = { now: true };
  $effect(() => void (firstPlace.now = false));
  /** The board's slide away under the Calendar has started (Later.svelte): the one `swapCalendar`
   * started, never asked of the page (that would work its styles out again). */
  const boardSlid = () => boardOut?.ready ?? Promise.resolve();
  /** The places' slides between them have started: Later asks a frame after they were made, so
   * the frame that drew their start is on screen once that frame's task is done. (Asking each
   * place for its animations would work the whole page's styles out again.) */
  const slideStarted = () => new Promise<void>((r) => setTimeout(r, 0));
  $effect.pre(() => {
    const to = placeId;
    untrack(() => {
      if (to === lastPlace) return;
      const order = treeRows(store.places, ["work", "personal"], new Set(), store.shown).map((r) => r.key);
      // (Along a link, deeper; Back from one, back.)
      slide = trail.way || slideWay(store.places, lastPlace, to, order) || 1;
      // Another place opens at its top, its Back and path in sight (the old one scrolls up as it
      // leaves). (Under the Calendar, a space switch: the board waiting there will come back at
      // its new place's top, the Calendar staying where it is.)
      if (store.calendar.open) {
        const top = scrollForPlace(lastPlace, to, boardTop);
        if (top != null) (boardTop = top), (boardY = null), (boardNote = null);
        lastPlace = to;
        return;
      }
      const top = scroller ? scrollForPlace(lastPlace, to, scroller.scrollTop) : null;
      if (top != null && !sides.asked?.scroll) {
        placeScrollAt = performance.now();
        scroller!.scrollTo({ top, behavior: reduce.matches ? "auto" : "smooth" });
      }
      lastPlace = to;
    });
  });

  // ---- The board and the Calendar, in turn in its place ----
  // Opening: the board slides away (as a place leaving: from where it was seen, the Calendar coming
  // in at the top) and waits under the Calendar, kept as it is (`data-away`: out of sight and of
  // reach, taking no room, its width, looks and layout kept), where it was seen remembered. Back:
  // the Calendar slides away, then the board comes back where it was, from the left (as going back
  // up a level), never built again. The Calendar, once made, waits under the board the same way
  // (calendarUi.svelte.ts): its next opening only shows it. Never two big changes in one frame: the
  // board is laid out again, unseen, a frame or more before the Calendar goes. (Measured on a
  // production build, the CPU slowed 4×: no frame over about 50 ms either way.)
  let boardPlace = $state<HTMLElement>();
  let calendarPlace = $state<HTMLElement>();
  /** The Calendar made (its first opening, or a calm moment after the start: the rehearsal). */
  let calendarMade = $state(false);
  $effect.pre(() => {
    if (store.calendar.open) untrack(() => (calendarMade = true));
  });
  /** The board's scroll while it waits (a space switch under the Calendar: its new place's top). */
  let boardTop = 0;
  /** Where the board was seen on the page then (null: a new place, seen from its top). */
  let boardY: number | null = null;
  /** The note seen at its top then, and the notes' size: the size changed in the Calendar, the
   * board comes back to that note (lib/boardNote.ts; last fix round, L4). */
  let boardNote: SeenNote | null = null;
  /** The note at the board's top now (`b` the board, `s` its scroller), from the board's top. */
  function noteSeen(b: HTMLElement, s: HTMLElement): SeenNote | null {
    const line = s.getBoundingClientRect().top + (parseFloat(getComputedStyle(s).scrollPaddingTop) || 0);
    // (Never a note skipped far below the view (lib/boardFar): reading its place would lay it out,
    // and after a language switch each one is waiting for its new words: 20–50 ms a note at a
    // slow CPU in the Calendar's opening. It is never the one at the top. Smooth round G9.)
    const notes = [...b.querySelectorAll<HTMLElement>("[data-drop-note]")].filter((el) => el.checkVisibility?.({ contentVisibilityAuto: true } as CheckVisibilityOptions) !== false).map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.dropNote ?? "", top: r.top, bottom: r.bottom, left: r.left };
    });
    const n = topNote(notes, line);
    return n ? { id: n.id, at: n.top - b.getBoundingClientRect().top, h: n.bottom - n.top, off: line - n.top, zoom: store.zoom, band: zoomBand(), pad: parseFloat(getComputedStyle(s).paddingTop) || 0 } : null;
  }
  /** The top's part at the notes' size (the Inbox), while it stays in sight over the notes: the
   * view's top moves with its height (0: among the notes). */
  const zoomBand = () => (pinTop ? (topEl?.querySelector<HTMLElement>(":scope > .zoom")?.getBoundingClientRect().height ?? 0) : 0);
  /** That note now, from the board's top, and its height (null: gone). */
  function noteAt(b: HTMLElement, id: string): { at: number; h: number } | null {
    const r = b.querySelector<HTMLElement>(`[data-drop-note="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    return r?.height ? { at: r.top - b.getBoundingClientRect().top, h: r.height } : null;
  }
  let calendarWas = false;
  /** The board in sight (false from an opening until it is back). */
  let boardBack = true;
  /** The board coming back, not yet at rest where it was (held while it shows): opened again
   * meanwhile, the place it comes back to is still the one it had (read then, it would be off by
   * what is still folding above it, and each quick round trip would lose a few px). Ends with its slide in, or
   * as soon as it is scrolled by hand (the place is then theirs). Shared (`on`), so what aims the board
   * waits for it: lib/boardReturn (pre-release fix round, board M2). */
  const returning = boardReturn;
  /** Whether the top stayed in sight over the board before the Calendar opened (it always does
   * over the Calendar): Back puts it as it was, if the board and the Inbox still let it. */
  let pinBefore = true;
  /** Read as the Calendar opens, before anything changes for it (its bar's room, the Inbox's
   * share, the top pinning): where the board was seen, its scroll, the top's pin and the Inbox
   * strip. (Read later, the board would be held 50 px off and come back there: each round trip
   * lost that much of the scroll.) */
  let opening: { y: number; top: number; pinned: boolean; strip: number | null; note: SeenNote | null } | null = null;
  $effect.pre(() => {
    const open = store.calendar.open;
    untrack(() => {
      const b = boardPlace;
      const s = scroller;
      opening = open && !calendarWas && boardBack && b && s ? { y: b.getBoundingClientRect().top, top: s.scrollTop, pinned: pinTop, strip: stripTop(), note: noteSeen(b, s) } : null;
    });
  });
  let calendarSeen: HTMLElement | undefined;
  let backTimer: ReturnType<typeof setTimeout> | undefined;
  let anchorTimer: ReturnType<typeof setTimeout> | undefined;
  /** The swap's hold on the scroll's anchoring (the look back has its own). */
  let swapAnchor: (() => void) | null = null;
  /** The board's own slides, kept (cancelled by the next swap, never looked for on the page). */
  let boardOut: Animation | null = null;
  let boardIn: Animation | null = null;
  let calendarOut: Animation | null = null;
  let calendarIns: Animation | null = null;
  const OUT_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  /** The Inbox strip's top on the page (null: none). */
  const stripTop = () => inboxHost?.querySelector<HTMLElement>("[data-inbox-strip]")?.getBoundingClientRect().top ?? null;
  /** The board held where it was seen (`y`, on the page) while what is above it moves: the path
   * bar's room opening or closing, the Inbox's share easing, the top pinning or going back among
   * the notes (lib/boardHold). Set before each frame is drawn, and again as soon as a size up
   * there changes (in that same frame: a pin decided after the frame's own layout). Let go: what
   * is left of the hold goes into the scroll (`keep`). Scrolled by hand meanwhile (`free`): let
   * go at once, the board is theirs. */
  let letHoldGo: ((keep?: boolean) => void) | null = null;
  // (`y` may follow a note instead: `swapCalendar`'s return, the note size changed; L4.)
  function holdBoard(b: HTMLElement, y: number | (() => number), free = false, kept?: () => void) {
    letHoldGo?.(false);
    return (letHoldGo = holdAt(b, y, free, kept));
  }
  /** The hold itself, let go by what it gives back (`holdBoard`'s; `inboxSwaps`' has its own). */
  function holdAt(b: HTMLElement, y: number | (() => number), free = false, kept?: () => void) {
    const s = scroller;
    let by = 0;
    let f = 0;
    const step = () => {
      const to = holdBy(typeof y === "function" ? y() : y, b.getBoundingClientRect().top, by);
      if (to !== by) b.style.translate = (by = to) ? `0 ${to}px` : "";
    };
    const frame = () => {
      step();
      f = requestAnimationFrame(frame);
    };
    const sizes = new ResizeObserver(() => step());
    for (const el of [s, topEl, s?.querySelector(":scope > .zoom"), inboxHost?.querySelector("[data-inbox-strip]")]) if (el) sizes.observe(el);
    const mine = () => stop(true);
    const kinds = ["wheel", "pointerdown", "touchstart"] as const;
    if (free && s) for (const k of kinds) s.addEventListener(k, mine, { passive: true });
    const stop = (keep = true) => {
      cancelAnimationFrame(f);
      sizes.disconnect();
      if (free && s) for (const k of kinds) s.removeEventListener(k, mine);
      if (letHoldGo === stop) letHoldGo = null;
      if (keep) kept?.();
      if (!by) return;
      b.style.translate = "";
      if (keep && s) s.scrollTop = letGo(s.scrollTop, by);
      by = 0;
    };
    frame();
    return stop;
  }
  /** As the board comes back: the top as it was before the Calendar (pinned, or among the notes),
   * if the board and the Inbox still let it, decided now (not a frame later from its own look,
   * when the board would already show). The Inbox at its full height (the share let go: its ease
   * done), the Calendar's bar going from the main board not counted. */
  function settleTop() {
    const c = boardCol;
    if (!c) return;
    for (const a of inboxHost?.querySelector("[data-inbox-strip] > .body")?.getAnimations() ?? []) if (a.id === "inbox-share") a.finish();
    pinTop = keepTop(pinBefore, c.getBoundingClientRect().height, topNeed() - barGoing());
  }
  $effect(() => {
    const open = store.calendar.open;
    void calendarPlace;
    untrack(() => swapCalendar(open));
  });
  /** Out of sight, the Calendar is laid out once (a made one, or one whose day went back to
   * today), unreachable meanwhile (shielded: `inert` restyled all of it twice, lib/shield.ts), then
   * put to sleep (`data-away`): shown again, it is only painted. Each step in a frame of its own. */
  let warming = $state(false);
  function warmCalendar(c: HTMLElement) {
    setShield(c, true);
    c.setAttribute("data-away", "warm");
    warming = true;
  }
  $effect(() => {
    const c = calendarPlace;
    if (!warming || !calendarUi.drawn || !c) return;
    let f2 = 0;
    const f1 = requestAnimationFrame(() => {
      setShield(c, false);
      f2 = requestAnimationFrame(() => {
        if (c.getAttribute("data-away") === "warm") c.setAttribute("data-away", "");
        warming = false;
      });
    });
    return () => (cancelAnimationFrame(f1), cancelAnimationFrame(f2));
  });
  // (Its columns or width changed while it waited, the window resized: laid out again out of
  // sight in a calm moment, so the next opening only shows it.)
  $effect(() => {
    if (!calendarUi.stale) return;
    untrack(() => {
      void calmMoment(() => store.calendar.open || !calendarUi.stale, 20).then(() => {
        const c = calendarPlace;
        if (!calendarUi.stale || store.calendar.open || !c || c.getAttribute("data-away") !== "") return;
        calendarUi.stale = false;
        warmCalendar(c);
      });
    });
  });
  // (A language switch: the Calendar waiting closed is unmade while no words show, rather than
  // given its new words with the rest (its ~370 lines were a third of the switch's one long
  // piece), and made again out of sight in a calm moment, as after the start: its next opening
  // only shows it. Opened before then, it is made as a first opening is. Smooth round G9.)
  $effect(() =>
    beforeNewWords(() => {
      if (!calendarMade || store.calendar.open || calendarUi.shown) return false;
      calendarMade = false;
      warming = false;
      calendarUi.drawn = false;
      // (Once the switch is over and the board let go: never in the same frames.)
      const remake = () =>
        void calmMoment(() => calendarMade || store.calendar.open, 45).then(() => {
          if (calendarMade || store.calendar.open) return;
          if (!languageAtRest()) return remake();
          // (Made again at the board's size now: a new size waiting aside (the window resized
          // while it waited) is taken here, never left asking for a re-measure nobody makes.
          // Last smoothness round, calendar L3.)
          calendarUi.stale = false;
          calendarMade = true;
        });
      remake();
      return true;
    }),
  );
  /** What is left of the path bar's room while it closes (back to the main board), in px. */
  function barGoing(): number {
    const bar = store.openPlace ? null : boardCol?.querySelector<HTMLElement>(".slot > .placebar");
    if (!bar) return 0;
    const cs = getComputedStyle(bar);
    return bar.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
  }
  /** The Calendar comes in, from the right (placeIn's way), as the board goes. */
  /** Where `el` is in a slide of the swap still under way (`a`), read before it is cancelled: a
   * swap turned back halfway goes on from there, never from the far end (a flash). */
  function midway(el: HTMLElement | undefined, a: Animation | null): { opacity: number; transform: string } | null {
    if (!el || a?.playState !== "running") return null;
    const cs = getComputedStyle(el);
    return { opacity: +cs.opacity, transform: cs.transform };
  }
  function calendarIn(c: HTMLElement, from: { opacity: number; transform: string } | null = null) {
    const quick = reduce.matches;
    warming = false;
    setShield(c, false);
    c.toggleAttribute("data-away", false);
    calendarUi.stale = false;
    calendarUi.shown = true;
    calendarUi.settled = false;
    // (Turned back as it went: on from where it was, at once.)
    const start = from ?? { opacity: 0, transform: "translateX(32px)" };
    const ins = c.animate(quick ? [{ opacity: start.opacity }, { opacity: 1 }] : [start, { opacity: 1, transform: "none" }], { delay: from ? 0 : quick ? 60 : 120, duration: quick ? 140 : 320, easing: GLIDE, fill: "backwards" });
    calendarIns = ins;
    void ins.finished.then(() => calendarWas && (calendarUi.settled = true)).catch(() => {});
  }
  function swapCalendar(open: boolean) {
    const b = boardPlace;
    const c = calendarPlace;
    const s = scroller;
    // (Made closed, in a calm moment: it waits from the start. Made by its first opening: it
    // comes in.)
    if (c && c !== calendarSeen) {
      calendarSeen = c;
      if (!open) warmCalendar(c);
      else if (calendarWas) calendarIn(c);
    }
    if (!b || open === calendarWas) return;
    if (wallUi.on) return swapOverWall(open, c);
    // (Opened over a Wall whose board turned to its columns meanwhile, another space picked under
    // the Calendar: that Wall is no longer kept for it. Left so, no Wall showed again: 1.5.3 audit
    // A-H1.)
    if (!open) wallHidden = wallUi.under = false;
    calendarWas = open;
    clearTimeout(backTimer);
    const stage = b.parentElement;
    stage?.classList.add("swapping");
    // (The scroll is set by hand through the swap: the browser's own scroll anchoring would move
    // it again as the top pins or unpins and the path bar's room opens or closes.)
    clearTimeout(anchorTimer);
    const anchorWas = swapAnchor;
    swapAnchor = s ? holdAnchor(s) : null;
    anchorWas?.();
    const anchorLater = (ms: number) =>
      (anchorTimer = setTimeout(() => {
        swapAnchor?.();
        swapAnchor = null;
      }, ms));
    const quick = reduce.matches;
    // (A swap turned back halfway: each goes on from where it is.)
    const boardAt = b.style.opacity === "0" ? { opacity: 0, transform: "none" } : midway(b, boardIn);
    const calendarAt = midway(c, open ? calendarOut : calendarIns);
    const boardGoing = boardOut?.playState === "running";
    letHoldGo?.(false);
    b.style.translate = "";
    for (const a of [boardOut, boardIn, calendarOut, calendarIns]) a?.cancel();
    boardOut = boardIn = calendarOut = calendarIns = null;
    if (open) {
      // The board leaves from where it was seen, the Calendar comes in at the top (one scroll,
      // now: never a jump halfway through).
      b.toggleAttribute("data-away", false);
      b.style.opacity = "";
      // (Opened again while it was going: the board never came back, its place is as it was.)
      const was = boardBack && s ? opening : null;
      opening = null;
      // (Still coming back: held where it was seen, and that place is kept as it was.)
      const keep = placeOnOpening<{ top: number; y: number | null; pinned: boolean; note: SeenNote | null }>(was, { top: boardTop, y: boardY, pinned: pinBefore, note: boardNote }, returning.on);
      (boardTop = keep.top), (boardY = keep.y), (pinBefore = keep.pinned), (boardNote = keep.note);
      boardBack = false;
      returning.on = false;
      placeScrollAt = performance.now();
      // (The top stays over the Calendar: pinned now, in this frame, the Inbox gliding up to it
      // if it was among the notes.)
      pinTop = true;
      void tick().then(() => {
        if (!calendarWas || !s || !was) return;
        placeScrollAt = performance.now();
        if (s.scrollTop) s.scrollTop = 0;
        glideFrom(inboxHost?.querySelector<HTMLElement>("[data-inbox-strip]"), was.strip);
        // (Held where it was seen as it leaves, whatever opens or eases above it.)
        holdBoard(b, was.y);
      });
      const from = boardAt ?? { opacity: 1, transform: "none" };
      const out = b.animate(quick ? [{ opacity: from.opacity }, { opacity: 0 }] : [from, { opacity: 0, transform: "translateX(-26px)" }], { duration: quick ? 90 : 170, easing: OUT_EASE, fill: "forwards" });
      boardOut = out;
      void out.finished
        .then(() => {
          if (!calendarWas) return;
          letHoldGo?.(false);
          b.toggleAttribute("data-away", true);
          b.style.translate = "";
          out.cancel();
          stage?.classList.remove("swapping");
          anchorLater(400);
        })
        .catch(() => {});
      if (c) calendarIn(c, calendarAt);
      return;
    }
    calendarUi.settled = false;
    returning.on = true;
    // (Closed again as it was going: out of sight until it comes back, never shown whole meanwhile.)
    if (boardGoing) b.style.opacity = "0";
    const gone = () => {
      if (calendarWas) return;
      const stripWas = stripTop();
      c?.toggleAttribute("data-away", true);
      stage?.classList.remove("swapping");
      // (The keyboard, left in it by a way out that isn't Back: off it, as it goes.)
      const a = document.activeElement;
      if (a instanceof HTMLElement && c?.contains(a)) a.blur();
      calendarUi.shown = false;
      // (Its day goes back to today out of sight, in a calm moment: the next opening finds it
      // there, drawn.)
      void calmMoment(() => store.calendar.open, 20).then(() => {
        if (!store.calendar.open && store.restCalendar() && c) warmCalendar(c);
      });
      boardBack = true;
      placeScrollAt = performance.now();
      // The board's scroll as it was, the top as it was (the Inbox gliding back among the notes if
      // it came from there), in this frame; a frame on, the board comes in where it was seen,
      // held there while the last of the Calendar's bar folds away above it.
      settleTop();
      void tick().then(() => {
        if (calendarWas) return;
        placeScrollAt = performance.now();
        if (s) s.scrollTop = boardTop;
        // (The note size changed meanwhile: the scroll goes on to the note that was seen at the
        // top, and the board is held with that note where it was seen, the notes' places still
        // settling to their new size (measured a frame or two after they show); last fix round, L4.)
        const seen = boardNote;
        let follow: (() => number) | null = null;
        if (s && seen && boardY != null && seen.zoom !== store.zoom) {
          // (Held lower by what the view's top moved down: the Inbox over the notes grown too. At
          // its very top, it stays there, under the notes' own room at their top grown as well.)
          const top = boardTop <= 1;
          const pad = top ? (parseFloat(getComputedStyle(s).paddingTop) || 0) - seen.pad : 0;
          const y0 = boardY + (seen.band && zoomBand() ? zoomBand() - seen.band : 0) + pad;
          const shift = () => (top ? 0 : noteShift(seen, store.zoom, noteAt(b, seen.id)));
          const d = boardY - (y0 - shift());
          if (Math.abs(d) > 0.5) {
            s.scrollTop = boardTop + d;
            const moved = s.scrollTop - boardTop;
            (boardTop = s.scrollTop), (boardY -= moved);
          }
          follow = () => y0 - shift();
          const now = noteAt(b, seen.id);
          boardNote = now ? { ...now, id: seen.id, off: seen.off * (now.h / seen.h), zoom: store.zoom, band: zoomBand(), pad: parseFloat(getComputedStyle(s).paddingTop) || 0 } : null;
        }
        glideFrom(inboxHost?.querySelector<HTMLElement>("[data-inbox-strip]"), stripWas);
        requestAnimationFrame(() => {
          if (calendarWas) return;
          placeScrollAt = performance.now();
          const hold = boardY != null ? holdBoard(b, follow ?? boardY, true, () => (returning.on = false)) : null;
          b.style.opacity = "";
          const ins = b.animate(quick ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateX(-32px)" }, { opacity: 1, transform: "none" }], { duration: quick ? 140 : 320, easing: GLIDE });
          boardIn = ins;
          void ins.finished.then(() => (hold ? hold(true) : (returning.on = false))).catch(() => {});
          anchorLater(500);
        });
      });
    };
    if (!c) return gone();
    const cFrom = calendarAt ?? { opacity: 1, transform: "none" };
    const out = c.animate(quick ? [{ opacity: cFrom.opacity }, { opacity: 0 }] : [cFrom, { opacity: 0, transform: "translateX(26px)" }], { duration: quick ? 90 : 170, easing: OUT_EASE, fill: "forwards" });
    calendarOut = out;
    // (The board laid out again, unseen, while the Calendar is still going; it shows once the
    // Calendar has gone, a frame later at least.)
    backTimer = setTimeout(
      () => {
        // (Turned to its Wall meanwhile, Ctrl+Shift+W twice: away under it, it stays. G-L3.)
        if (calendarWas || wallUi.on) return;
        b.style.opacity = "0";
        b.toggleAttribute("data-away", false);
      },
      quick ? 40 : 100,
    );
    void out.finished
      .then(() => {
        if (calendarWas) return;
        clearTimeout(backTimer);
        if (b.hasAttribute("data-away") && !wallUi.on) {
          b.style.opacity = "0";
          b.toggleAttribute("data-away", false);
        }
        requestAnimationFrame(() => {
          gone();
          out.cancel();
        });
      })
      .catch(() => {});
  }

  // ---- The Wall: each board's second side (components/wall) ----
  // The switch ("Columns · Wall") turns the board over: its notes glide from their spots in the
  // columns to theirs on the Wall (WallView), while the board goes away under it the Calendar's
  // way (`data-away` on `.board-place`, its scroll kept: `boardAway`). LookBack stays above the
  // Wall, which starts below it; the "nothing here" line goes with the columns. Back (on
  // the Wall: its bar's Back, Backspace, Alt+Left, the mouse's back button) plays it in reverse
  // and lands on the columns where they were. The Board stays made: the way back is instant, and
  // it says where the notes go. A board opened on its Wall side (from the tree, a space switch)
  // slides in straight onto it, with no glide. All and folders have no Wall.
  // Nothing of this runs at mount: the side is picked by the switch, saved then (`wall.setSide`),
  // and `wall.open()` writes the notes' first rows only then.
  /** The board showing, as its Wall knows it (null: All, a folder: no Wall). */
  let wallBoard = $derived(store.loaded ? wallKeyOf(store.view, store.openPlace) : null);
  // (Boards shown, the latest first: the Wall's own tour taken from All or a folder comes to the
  // last one whose Wall exists. Fix round L6.)
  $effect(() => {
    const k = wallBoard;
    if (k) untrack(() => noteBoardShown(k));
  });
  // (The Wall's own tour asked for a Wall that went before it could show there: closed, unseen,
  // never left open to show on the next Wall reached another way. Audit M1.)
  $effect(() => {
    if (!wallTour.open || wallTour.attached || !wallTour.board) return;
    if (wallUi.on !== wallTour.board || !wallUi.shows) untrack(() => wallTour.close("gone"));
  });
  /** A Wall made ready out of sight (its key): its first showing is then only painted. */
  let wallWarm = $state<string | null>(null);
  /** The board's notes in the columns, for a Wall opened the first time: they start there. */
  let wallSeed = $state.raw<Map<number, WallSpot> | null>(null);
  /** The Wall slid away under the Calendar (`wallUi.under` from the moment it opens). */
  let wallHidden = $state(false);
  /** The board's place sliding out before a Wall's comes in, and the old board's columns (away
   * under its Wall) leaving unseen as another board's come in (see the place change). */
  let wallGoing = $state(false);
  let wallLeaving = $state(false);
  let leavingTimer: ReturnType<typeof setTimeout> | undefined;
  /** A move between places: the Wall's own slide plays with the place's (else, none: the glide
   * is its move). */
  let wallSlides = false;
  let wallHost = $state<HTMLElement>();
  let boardBox = $state<HTMLElement>();
  /** The board's scroll as its Wall came (back to it on the way back). */
  let wallScroll = 0;
  /** The Wall on screen, or made ready (one at a time). */
  let wallHostKey = $derived(wallUi.view ?? wallWarm);
  let wallLive = $derived(!!wallHostKey && wallUi.view === wallHostKey && !wallHidden);
  /** The main board's Wall shows: its own small bar, with Back. */
  let mainWall = $derived(wallUi.shows && !store.openPlace && store.view !== "all");
  /** An open Inbox takes no more than its share of the board over the Calendar, and over a Wall. */
  let inboxCapped = $derived(store.calendar.open || wallUi.shows);
  /** The top stays in sight over a Wall, always. */
  let pinShown = $derived(pinTop || wallUi.shows);
  const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

  /** A board opened on its Wall side, made under it: laid out once out of sight (`data-away=
   * "warm"`: no room, cut to nothing) until all its notes are made (a big board makes them a few
   * a frame, each slice once the one before is measured, which never happens out of
   * `content-visibility`), then put to sleep: the way back to its columns only shows it. (Shown
   * again never laid out, a big board took 700 ms at a slow CPU.) */
  async function layBoard(key: string) {
    const b = boardPlace;
    if (!b || b.getAttribute("data-away") !== "") return;
    b.setAttribute("data-away", "warm");
    for (let i = 0; i < 240; i++) {
      await nextFrame();
      if (wallUi.on !== key || b.getAttribute("data-away") !== "warm") return;
      if (i > 1 && b.querySelectorAll("[data-note-slot]").length >= store.boardNotes.length) break;
    }
    if (b.getAttribute("data-away") !== "warm") return;
    b.setAttribute("data-away", "");
    awayAt = shapeNow();
  }
  /** The board as it was last laid out under its Wall (`awayStale`): another width (the window,
   * the tree's room), another note size (Settings, the Calendar's A A A) or other notes, it is
   * laid out again out of sight in a calm moment, and at the latest on the way back, before where
   * its notes go is read. */
  let awayAt: AwayShape = { width: 0, zoom: 1, notes: 0 };
  const shapeNow = (): AwayShape => ({ width: boardBox?.clientWidth ?? 0, zoom: store.zoom, notes: store.boardNotes.length });
  const boardStale = () => awayStale(awayAt, shapeNow());
  let relaying = false;
  function relayLater(key: string) {
    if (relaying || !boardStale()) return;
    relaying = true;
    void calmMoment(() => wallUi.on !== key, 20).then(() => {
      relaying = false;
      if (wallUi.on === key && boardStale()) void layBoard(key);
    });
  }
  $effect(() => {
    const key = wallUi.on;
    const box = boardBox;
    if (!key || !box) return;
    const ro = new ResizeObserver(() => relayLater(key));
    ro.observe(box);
    return () => ro.disconnect();
  });
  $effect(() => {
    const key = wallUi.on;
    void store.zoom;
    void store.boardNotes.length;
    if (key) untrack(() => relayLater(key));
  });
  /** The board away under its Wall (`on`), or back, at the scroll it had: the Calendar's way
   * (`content-visibility`: kept as it is, out of sight, skipped; shown again, only painted), out
   * of reach (`setShield`). (Laid out and only cut to nothing instead, its notes' layers were
   * all composed again each frame of a pan, 15 ms on a big board at a slow CPU; left in place and
   * see-through, they were drawn into one, 2 s. And never `visibility` on `.scroll` over it: the
   * change reached every note, 570 ms.) */
  function boardAway(on: boolean) {
    const b = boardPlace;
    if (!b) return;
    // (Away under a Wall, the Calendar opened over that Wall meanwhile or not: it never takes the
    // board away itself there, `swapOverWall`. Left in place, its notes were in reach under the
    // Wall once the Calendar closed: 1.5.3 audit A-L2.)
    if (on) {
      if (!b.hasAttribute("data-away")) {
        wallScroll = scroller?.scrollTop ?? 0;
        awayAt = shapeNow();
      }
      b.setAttribute("data-away", "");
      setShield(b, true);
      return;
    }
    // (The shield is the Wall's, and goes with it; under the Calendar, only `data-away` is the
    // Calendar's own, and stays. Both kept, the board came back out of reach: A-H1, A-L1.)
    setShield(b, false);
    if (!store.calendar.open) b.removeAttribute("data-away");
  }
  // (The board's hands go aside while its Wall shows: a board made meanwhile, a place opened
  // on its Wall side, gives its hands there too. The Wall's own stay: WallView's, on it.)
  $effect(() => {
    const h = store.board;
    if (!h || !wallUi.on || h.wall) return;
    untrack(() => {
      wallUi.columns = h;
      store.board = wallUi.board;
    });
  });

  /** Each turn of the board (to its Wall, back to its columns, another place) has its number: a
   * turn still under way when the next one starts stops where it is, and leaves the page to it. */
  let wallTurn = 0;
  /** Back pressed while the notes glide onto the Wall: back to the columns once they're there. */
  let backAfterGlide = false;
  /** The main board's switch had the keyboard as a turn began: once the turn has put it in its new
   * place (on the columns, at the right of the Inbox's head; on the Wall, in its bar), the keyboard
   * goes to it, on the side now showing, if nothing else took it meanwhile (the old one went with
   * its side: it fell on the page). A sub-board's switch stays where it is, and keeps it. 1.5.0
   * audit G-L2. */
  function switchFollows(): () => void {
    const had = document.activeElement;
    if (!(had instanceof HTMLElement) || !had.closest(".switch")) return () => {};
    return () => {
      const now = document.activeElement;
      if (now && now !== had && now !== document.body) return;
      const to = document.querySelector<HTMLElement>(wallUi.on ? ".wall-bar nav > .switch button[aria-pressed='true']" : ".to-wall .switch button[aria-pressed='true']");
      if (to && to !== had) to.focus({ preventScroll: true });
    };
  }

  /** The switch, to the Wall: the notes glide from the columns onto it (`save` false: not a side
   * picked, "Show" on a put's toast: W1c extra round, audit L2; `unseen`: under the board's page, which
   * goes as it comes: no glide). */
  async function toWall(save = true, unseen = false) {
    const key = wallBoard;
    if (!key || wallUi.on === key || wallUi.gliding || store.calendar.open || onboarding || tour.open) return;
    const turn = ++wallTurn;
    backAfterGlide = false;
    const follow = switchFollows();
    const hands = store.board;
    const sp = hands?.spots?.() ?? null;
    // (Read before the Inbox folds.)
    const lost = sp ? inboxRoom(sp.origin.y) : 0;
    if (store.inboxShown && !unseen) inboxGhost();
    store.inboxWall = false;
    if (save) void wall.setSide(key, "wall");
    const first = !wall.itemsOf(key).some((r) => r.kind === "note");
    const seed = first && sp ? seedSpots(sp.pos) : null;
    if (first) wallSeed = seed;
    // (The first opening starts from the columns as they are now: spots worked out before, for a
    // Wall drawn on its own or a seed read at a hover since, are let go. Audit H1, L10.)
    if (seed) wall.forgetKept(key);
    void wall.open(key, seed ?? undefined);
    wallUi.gliding = true;
    wallUi.columns = hands;
    store.board = null;
    wallSlides = false;
    wallUi.on = key;
    wallUi.view = key;
    wallWarm = key;
    // (Reduced motion: a crossfade, the board fading out under the Wall fading in, then away;
    // meanwhile it is leaving, so no note has two live cards.)
    const b = boardPlace;
    const fade = reduce.matches && b && !unseen ? b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out", fill: "forwards" }) : null;
    if (fade) b?.setAttribute("data-leaving", "");
    else boardAway(true);
    await tick();
    if (turn === wallTurn) follow();
    await wallUi.hands?.glideIn(unseen ? null : sp, first, lost);
    if (fade) {
      if (turn === wallTurn) boardAway(true);
      b?.removeAttribute("data-leaving");
      fade.cancel();
    }
    if (turn !== wallTurn) return;
    wallUi.gliding = false;
    follow();
    if (backAfterGlide) void toColumns();
  }

  /** Back to the columns: the notes glide back to their spots there (`glide` false: at once, the
   * tour's way; `save` false: not a side picked). */
  async function toColumns(glide = true, save = true) {
    const key = wallUi.on;
    if (!key || (glide && wallUi.gliding)) return;
    const turn = ++wallTurn;
    backAfterGlide = false;
    /** Another turn began meanwhile (another place; the Wall again): this one stops there. */
    const cut = () => turn !== wallTurn || !!wallUi.on;
    const follow = switchFollows();
    // (A thread asked to be lit as this Wall showed, its glide cut by Back: never lit at a later
    // opening. W3b fix round, audit L7.)
    wallUi.light = null;
    if (save) void wall.setSide(key, "columns");
    const was = wallUi.hands?.stage() ?? null;
    if (mainWall) barGhost();
    wallUi.gliding = glide;
    wallUi.on = null;
    if (wallUi.columns) store.board = wallUi.columns;
    wallUi.columns = null;
    const b = boardPlace;
    const quick = reduce.matches;
    // (Laid out otherwise since it went away, another width, note size or notes: laid out again
    // first, still unseen, its notes made.)
    if (b && glide && b.getAttribute("data-away") === "" && boardStale()) {
      b.setAttribute("data-away", "warm");
      for (let i = 0; i < 12; i++) {
        await nextFrame();
        if (cut()) return;
        if (i > 0 && b.querySelectorAll("[data-note-slot]").length >= store.boardNotes.length) break;
      }
    }
    // (Its notes below the view marked undrawn while it is still away: the frame it shows again in
    // paints only those in view, the rest come back once it is calm. And it shows again a frame
    // after the click, whose own frame is the Wall's side changing over: the two together were
    // one frame of 120 ms at a slow CPU. W4.)
    // (Pressed as the board still opens on its Wall, not away yet, the same two frames: the top
    // settles in them, an Inbox open in the columns back among the notes or pinned. And that
    // Inbox's hold on the place (`inboxSwaps`) goes first. Without both, the notes landed where they
    // are without it, up to 457 px too high, then jumped: 1.5.3 audit G-L1.)
    const early = wallGoing;
    if (early) stayPut?.();
    if (b && glide && (early || b.hasAttribute("data-away"))) {
      store.board?.farAhead?.();
      // (Two: the first runs just before the click's own frame is drawn.)
      await nextFrame();
      await nextFrame();
      if (cut()) return;
    }
    // (The board comes back see-through, under the Wall, until its notes land: its opacity, its
    // own, never inherited; `heldSeeThrough` lets it go on every way out, a turn cut short too.
    // Reduced motion: it fades in as the Wall fades out over it.)
    await heldSeeThrough(b, glide && !quick, async () => {
      boardAway(false);
      await tick();
      if (scroller) scroller.scrollTop = wallScroll;
      if (!cut()) follow();
      // (Its notes measured as they are now, before the Wall's go to them: lines added, a note
      // made or the window resized meanwhile, they went where the columns had them before, then
      // jumped. And its scroll again, a longer board reaching further.)
      if (glide && !cut()) {
        await store.board?.settle?.();
        if (cut()) return;
        if (scroller) scroller.scrollTop = wallScroll;
      }
      let sp = glide ? (store.board?.spots?.() ?? null) : null;
      // (A board not laid out yet, just made: a frame or two.)
      for (let i = 0; glide && !sp && i < 6 && !cut(); i++) {
        await nextFrame();
        if (scroller) scroller.scrollTop = wallScroll;
        sp = store.board?.spots?.() ?? null;
      }
      if (cut() || !sp || !wallUi.hands) return;
      if (quick) b?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
      await wallUi.hands.glideOut(sp, was);
    });
    if (cut()) return;
    // (Kept made, out of sight: the next turn over only shows it.)
    wallWarm = key;
    wallUi.view = null;
    wallUi.gliding = false;
    follow();
  }
  /** Back on a Wall: to its columns (pressed while the notes glide onto it: once they're there). */
  function wallBack(): boolean {
    if (!wallUi.on || onboarding || termsOpen) return false;
    if (wallUi.gliding) backAfterGlide = true;
    else void toColumns();
    return true;
  }
  /** Made ready out of sight: the switch hovered or focused, or a calm moment on a board whose
   * Wall has notes already. */
  function warmWall() {
    const key = wallBoard;
    if (!key || wallUi.view || wallWarm === key || store.calendar.open) return;
    if (!wall.itemsOf(key).some((r) => r.kind === "note")) {
      const sp = store.board?.spots?.();
      wallSeed = sp ? seedSpots(sp.pos) : null;
    }
    wallWarm = key;
  }
  wallUi.pick = (side, opts) => void (side === "wall" ? toWall(opts?.save !== false) : wallBack());
  wallUi.warm = warmWall;
  // (Out of sight, out of reach: screen readers skip it, a press or a key aimed in does nothing,
  // focus never lands there; markers no CSS selects, so nothing is restyled: lib/shield.ts.)
  $effect(() => {
    const h = wallHost;
    if (h) setShield(h, !wallLive);
  });
  $effect(() => {
    const key = wallBoard;
    if (!key || !started) return;
    let gone = false;
    untrack(() => {
      if (wallUi.view || wallWarm === key || !wall.itemsOf(key).some((r) => r.kind === "note")) return;
      void calmMoment(() => gone || !!wallUi.view || store.calendar.open, 30).then(() => {
        if (!gone && wallBoard === key && !wallUi.view) warmWall();
      });
    });
    return () => void (gone = true);
  });

  // Another place (the tree, the path, a space switch): it shows on the side it was left on.
  // From a board's columns to a Wall: the old place slides out first, then the board goes away
  // (as for the Calendar); from a Wall to columns, the old Wall slides out as the place comes in.
  let wallWas: string | null | undefined = undefined;
  let goingTimer: ReturnType<typeof setTimeout> | undefined;
  // (Which side, and how: `placeChange`, lib/wallView.ts. A Wall whose notes were gliding back
  // to the columns counts as a Wall shown: that glide stops, its board shows again.)
  $effect.pre(() => {
    const key = wallBoard;
    untrack(() => {
      if (!store.loaded) return;
      const asked = sides.asked && sides.asked.place === placeId ? sides.asked : null;
      const change = placeChange({ key, was: wallWas, opensOn: (k) => (asked ? (asked.side === "wall" ? "wall" : "columns") : wallTrip.opensOn(k)), calendar: store.calendar.open, tour: tour.open, on: wallUi.on, view: wallUi.view });
      if (change.to === "same") return;
      wallWas = key;
      wallTurn++;
      backAfterGlide = false;
      clearTimeout(goingTimer);
      wallGoing = false;
      wallSeed = null;
      wallWarm = null;
      wallSlides = change.slide;
      letShow(boardPlace);
      stayPut?.();
      const fromWall = change.fromWall;
      const sideWas = !!wallUi.on;
      pageSide(change.to === "columns", asked);
      if (change.to === "wall") {
        const key = change.key;
        // (Opened on its Wall side: its own side kept, or made to by "Back to the wall" or a Show;
        // or opened to show a note (a notification, Up next, the Calendar): a Show too.
        // wallTourStart.ts.)
        const forced = wallTrip.lastForced?.board === key ? wallTrip.lastForced.why : showingNote() ? "show" : null;
        // (The columns' hands go aside, as at a turn (`toWall`), or stay there, from a Wall. Both
        // spaces' main boards are one Board, which gives its hands once: let go here, or written over
        // by the Wall's, the way back had no columns to glide to, nor any turn after it: 1.5.3 audit
        // A-M1. A board made for its place gives its own; one that goes takes its own away.)
        if (store.board && !store.board.wall) wallUi.columns = store.board;
        store.inboxComes(true);
        wallUi.on = key;
        wallUi.view = key;
        wallUi.gliding = false;
        if (!sideWas) inboxSwaps();
        wallScroll = 0;
        if (change.away === "now") {
          const away = () => {
            boardAway(true);
            void layBoard(key);
          };
          // (Dobo starting on a Wall: once the page is made.)
          if (boardPlace && scroller) away();
          else
            void tick().then(() => {
              if (wallUi.on === key) away();
            });
        } else {
          // (The old place's notes slide out as the Wall comes in; the new place's wait unseen.)
          wallGoing = true;
          goingTimer = setTimeout(() => {
            wallGoing = false;
            stayPut?.();
            if (wallUi.on !== key) return;
            boardAway(true);
            void layBoard(key);
          }, reduce.matches ? 90 : 170);
        }
        wallOpened(key, forced ?? "opened");
        return;
      }
      store.inboxComes(false);
      if (!fromWall) return;
      wallUi.on = null;
      wallUi.view = null;
      wallUi.gliding = false;
      if (wallUi.columns) store.board = wallUi.columns;
      wallUi.columns = null;
      if (sideWas) inboxSwaps();
      wallScroll = boardTop = 0;
      boardAway(false);
      clearTimeout(leavingTimer);
      wallLeaving = true;
      leavingTimer = setTimeout(() => (wallLeaving = false), reduce.matches ? 120 : 220);
    });
  });
  /** The place just opened, on its page's side or not (`may`: it opens on its columns, which wait under
   * it). Opened to show a note, its columns. */
  function pageSide(may: boolean, asked: typeof sides.asked) {
    const id = boardOpen;
    sides.turned = null;
    sides.asked = null;
    if (asked?.scroll && asked.side !== "wall") void scrollBack(asked.scroll);
    const opens = id != null && may && !store.calendar.open && !tour.open && !showingNote() && (asked?.side ?? opensOn(id)) === "page";
    // (Back along a link to a note's page: the board comes under it.)
    const under = page.open && page.place == null && trail.way !== 0;
    if (!opens) {
      page.side = page.dropped = null;
      if (page.open && page.place != null) void page.leave();
    } else if (under) page.side = id;
    else void page.openBoard(id!, "side", undefined, trail.way || 1);
    // (The old place's notes slide out as the page comes in; the new place's wait unseen under it. And
    // from a page to a board: the old board's, unseen under it, leave unseen.)
    clearTimeout(pageGoingTimer);
    pageGoing = opens || under;
    barHeld = pageGoing && !pageWas && barWas !== undefined ? { place: barWas } : null;
    barWas = store.openPlace;
    pageLeaving = !pageGoing && pageWas;
    if (pageGoing || pageLeaving) pageGoingTimer = setTimeout(() => (pageGoing = pageLeaving = false), reduce.matches ? 100 : 240);
  }
  let pageGoing = $state(false);
  /** The bar of the place left stays as it was while it slides out under the page coming in: never the
   * new board's, half folded, seen for a moment. */
  let barHeld = $state.raw<{ place: Place | null } | null>(null);
  let barWas: Place | null | undefined = undefined;
  const barPlace = $derived(pageGoing && barHeld ? barHeld.place : store.openPlace);
  let pageLeaving = $state(false);
  let pageGoingTimer: ReturnType<typeof setTimeout> | undefined;
  // (The board's page while it is its side: under the Calendar and Recent, back once they close.)
  $effect.pre(() => {
    const here = boardOpen;
    const over = store.calendar.open || recent.open;
    void [page.side, page.open, page.place];
    untrack(() => {
      if (!store.loaded) return;
      if (over) {
        // (The Calendar asked the page to leave as it opened: its side is kept.)
        if (page.dropped != null && page.dropped === here) page.side = here;
        if (page.open && page.place != null) void page.cover();
      } else if (page.side != null && page.side === here && !page.open) void page.openBoard(here, "side", undefined, -1);
      else if (page.open && page.place != null && page.place !== here) void page.leave();
      page.dropped = null;
    });
  });
  // (A note to be seen on the board: a toast's Show, Search, a reminder. Its columns or its Wall.)
  $effect(() => {
    const g = store.glow;
    if (g && !g.stay) untrack(() => page.place != null && showingNote() && void page.leave());
  });
  // (The board's room for the page beside it, as its place, the Calendar or that page comes and goes:
  // `sheetRoom`, above.)
  $effect.pre(() => void (besideUi.room = stageW > 0 ? stageW - (tree.open && tree.canPush ? TREE_W : 0) : 0));
  $effect.pre(() => {
    const col = boardCol;
    const spacer = sheetSpacer;
    const now = { place: placeId, calendar: store.calendar.open, sheet: sheetPlace };
    untrack(() => {
      if (!col || !spacer || !store.loaded) return;
      sheetRoom.parts ??= { col, spacer, calendar: () => calendarPlace, pinned: () => pinShown, columns: () => !wallUi.on && !store.calendar.open };
      const was = sheetWas;
      sheetWas = now;
      const to = now.sheet == null ? 0 : sheetOut ? besideUi.widthNow(now.sheet) : besideUi.tuckOf(now.sheet);
      if (was && was.place === now.place && was.calendar === now.calendar && was.sheet === now.sheet) return;
      // (Coming from nothing at the edge: its slide asks for its room, Sheet.svelte.)
      if (was && was.place === now.place && !was.calendar && !now.calendar && now.sheet != null && besideUi.opening === now.sheet) return thaw();
      if (!was || to === sheetRoom.laid) {
        thaw();
        return sheetRoom.set(to);
      }
      if (was.place !== now.place) {
        thaw();
        freeze(col.querySelector(".board-place > .place:not([data-leaving])"), wallHost);
        return sheetRoom.set(to);
      }
      if (now.calendar && !was.calendar) {
        clearTimeout(thawTimer);
        freeze(boardPlace, wallHost);
        return sheetRoom.set(to);
      }
      if (was.calendar && !now.calendar) {
        // (The sheet comes in with its board, once the Calendar has gone.)
        const ms = reduce.matches ? 0 : 500;
        sheetRoom.give(to, ms, false);
        thawTimer = setTimeout(thaw, ms + 30);
        return;
      }
      // (Its page holds its first words, or nothing any more; no room for it, or room again.)
      if (pageShown || recent.open) sheetRoom.set(to);
      else if (was.sheet == null && to === TUCK) sheetRoom.give(to, 300);
      else sheetRoom.set(to);
    });
  });
  // (How the pages move, once all the above is settled: the last word before they are drawn.)
  $effect.pre(() => {
    const key = pageShown?.key ?? "";
    void placeId;
    const over = recent.open || calendarUi.shown ? "over" : "";
    untrack(() => pageMoves(key, over));
  });
  /** The main board's Wall bar as the notes glide back to the columns: its room goes at once
   * (the glide reads where the cards land from the top as it will be), and a copy of it fades
   * where it was, over the Wall, with a small slide back (out of reach, read by no one). */
  function barGhost() {
    const bar = boardCol?.querySelector<HTMLElement>(".wall-bar");
    if (bar) leaveGhost(bar, 1, "translateX(-10px)", 120);
  }
  /** An open Inbox as the board turns to its Wall, where it is folded: the same, a copy of it
   * fading up out of the notes' way. */
  function inboxGhost() {
    const strip = inboxHost?.querySelector<HTMLElement>("[data-inbox-strip]");
    if (strip?.querySelector(":scope > .body")) leaveGhost(strip, store.zoom, "translateY(-8px)", 180);
  }
  /** How far up the notes (their board's top at `y`, on the page) come as the open Inbox folds
   * (lib/wallView `foldedAway`). */
  function inboxRoom(y: number): number {
    const strip = store.inboxShown ? inboxHost?.querySelector<HTMLElement>("[data-inbox-strip]") : null;
    const head = strip?.querySelector(":scope > .head");
    if (!strip || !head || !boardCol) return 0;
    // (The room they take now, still opening or not.)
    const lines = strip.getBoundingClientRect().height - head.getBoundingClientRect().height - (strip.offsetHeight - strip.clientHeight) * store.zoom;
    return foldedAway({ lines, pinned: pinTop, scroll: scroller?.scrollTop ?? 0, seen: y >= boardCol.getBoundingClientRect().top });
  }
  /** Lets go what `inboxSwaps` holds still. */
  let stayPut: (() => void) | null = null;
  /** The side changes with the place (called once the state says so, the page not yet): the Inbox
   * open on one side only takes or gives back its room at once (`wallUi.swaps`), as at a turn, a
   * copy of it fading; what is on its way out (the board's old place, the Calendar) stays where it
   * was seen. (Eased, it carried both places some 400 px up or down as they slid past each other:
   * 1.5.3 audit B-M1.) Not under the Calendar, where nothing slides: it opens there as by hand. */
  function inboxSwaps() {
    const open = !!inboxHost?.querySelector("[data-inbox-strip] > .body");
    if (store.calendar.open || (!open && !store.inboxShown)) return;
    wallUi.swaps = true;
    void tick().then(() => (wallUi.swaps = false));
    if (open && !store.inboxShown) inboxGhost();
    const el = calendarUi.shown ? calendarPlace : wallUi.on ? boardPlace : null;
    if (!el) return;
    const hold = holdAt(el, el.getBoundingClientRect().top);
    const done = setTimeout(() => stayPut?.(), 220);
    stayPut = () => {
      stayPut = null;
      clearTimeout(done);
      hold(false);
    };
  }
  /** A copy of `bar`, drawn at `zoom`, fading where it was with a small move. */
  function leaveGhost(bar: HTMLElement, zoom: number, to: string, ms: number) {
    const col = boardCol;
    const looks = bar.parentElement;
    if (!col || !looks) return;
    const r = bar.getBoundingClientRect();
    const c = col.getBoundingClientRect();
    const wrap = document.createElement("div");
    wrap.className = looks.className;
    wrap.setAttribute("aria-hidden", "true");
    wrap.setAttribute("data-leaving", "");
    wrap.inert = true;
    // (Cut at the board's column: an Inbox scrolled half away never over the header.)
    Object.assign(wrap.style, { position: "absolute", inset: "0", overflow: "hidden", zIndex: "3", pointerEvents: "none" });
    const g = bar.cloneNode(true) as HTMLElement;
    // (Never found for the strip it is a copy of, nor dropped on.)
    for (const n of [g, ...g.querySelectorAll("*")]) for (const a of ["id", "data-inbox-strip", "data-drop-inbox", "data-tour", "data-boards-chip"]) n.removeAttribute(a);
    Object.assign(g.style, { position: "absolute", zoom: String(zoom), left: `${(r.left - c.left) / zoom}px`, top: `${(r.top - c.top) / zoom}px`, width: `${r.width / zoom}px`, margin: "0", zIndex: "3", pointerEvents: "none" });
    wrap.appendChild(g);
    col.appendChild(wrap);
    const quick = reduce.matches;
    const a = g.animate(quick ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: to }], { duration: quick ? 100 : ms, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
    void a.finished.catch(() => {}).finally(() => wrap.remove());
    // (Its end may never be told, the window hidden meanwhile: gone all the same. A-L4.)
    setTimeout(() => wrap.remove(), ms + 300);
  }
  /** The Wall's slide between places, only then (the glide is its move between its sides). */
  const wallIn = (node: Element, p: { dir?: number }) => (wallSlides ? placeIn(node, p) : { duration: 0 });
  const wallOut = (node: Element, p: { dir?: number }) => (wallSlides ? placeOut(node, p) : { duration: 0 });

  // Look back open on a Wall: the Wall starts right below it, as it is, and as the notes' scroll
  // (Look back's) moves it.
  let wallTop = $state(0);
  $effect(() => {
    const host = lookHost;
    const box = boardBox;
    const s = scroller;
    if (!wallUi.on || !host || !box) return void (wallTop = 0);
    const look = () => (wallTop = wallTopUnder(host.getBoundingClientRect().bottom, box.getBoundingClientRect().top));
    look();
    const ro = new ResizeObserver(look);
    ro.observe(host);
    s?.addEventListener("scroll", look, { passive: true });
    return () => {
      ro.disconnect();
      s?.removeEventListener("scroll", look);
    };
  });

  /** The Calendar over a Wall: the Wall slides away as the board would (from where it is, the
   * Calendar coming in), and Back brings it back the same way; the board stays away throughout. */
  let wallOutAnim: Animation | null = null;
  function swapOverWall(open: boolean, c: HTMLElement | undefined) {
    calendarWas = open;
    const h = wallHost;
    const quick = reduce.matches;
    wallOutAnim?.cancel();
    if (open) {
      // (The board's own place, should it be what the Calendar gives back to (its columns, or
      // another space's, asked for meanwhile): the scroll it waits with. Left out, it came back at
      // the scroll of the last Calendar opened over the columns. Found with 1.5.3 audit A-H1.)
      (boardTop = wallScroll), (boardY = null), (boardNote = null), (pinBefore = pinTop);
      pinTop = true;
      wallUi.under = true;
      const hide = () => void (wallHidden = true);
      if (h) {
        const out = h.animate(quick ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-26px)" }], { duration: quick ? 90 : 170, easing: OUT_EASE, fill: "forwards" });
        wallOutAnim = out;
        void out.finished
          .then(() => {
            if (!calendarWas) return;
            hide();
            out.cancel();
          })
          .catch(() => {});
      } else hide();
      if (c) calendarIn(c);
      return;
    }
    calendarUi.settled = false;
    const back = () => {
      if (calendarWas) return;
      c?.toggleAttribute("data-away", true);
      calendarUi.shown = false;
      void calmMoment(() => store.calendar.open, 20).then(() => {
        if (!store.calendar.open && store.restCalendar() && c) warmCalendar(c);
      });
      wallHidden = false;
      wallUi.under = false;

      void tick().then(() => {
        if (calendarWas || !wallHost) return;
        wallHost.animate(quick ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateX(-32px)" }, { opacity: 1, transform: "none" }], { duration: quick ? 140 : 320, easing: GLIDE });
      });
    };
    if (!c) return back();
    const out = c.animate(quick ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(26px)" }], { duration: quick ? 90 : 170, easing: OUT_EASE, fill: "forwards" });
    calendarOut = out;
    void out.finished
      .then(() => {
        if (calendarWas) return;
        requestAnimationFrame(() => {
          back();
          out.cancel();
        });
      })
      .catch(() => {});
  }

  /** A slip dropped on an hour shrinks into that hour's dot (DragAnim). */
  /** The carried slip's size, as laid out, and the width its words need (up to its 260 px; more
   * than its size when narrowed over the hours). Read when the browser has them anyway, never
   * asked for. */
  function slipSize(node: HTMLElement) {
    const ro = new ResizeObserver(([e]) => {
      const b = e.borderBoxSize?.[0];
      itemDrag.slip = b ? { w: Math.round(b.inlineSize), h: Math.round(b.blockSize), full: Math.min(260, node.scrollWidth + 2) } : null;
      // (Calendar fix F7: its time over a day coming in under a still pointer: narrowed again.)
      itemDrag.refit();
    });
    ro.observe(node);
    return { destroy: () => (ro.disconnect(), (itemDrag.slip = null)) };
  }

  // An undo taking away a note made from a line: the line lifts off the note as a slip (its
  // words where they were), waits there as the note fades, then glides back to its place.
  $effect(() => {
    store.lineLifts = (id, after) => {
      const it = store.items.find((x) => x.id === id);
      const words = it && document.querySelector<HTMLElement>(`${liveLine(id)} ${it.kind === "idea" ? ".idea-text" : ".text"}`);
      const r = words?.getBoundingClientRect();
      if (!it || !r?.width) return;
      itemDrag.liftBack(it, { x: r.left, y: r.top + r.height / 2 }, after);
    };
    return () => (store.lineLifts = null);
  });

  function land(node: HTMLElement, l: Landing) {
    const from = `translate(${l.from.x + 14}px, ${l.from.y + 10}px) rotate(${l.tilt}deg) scale(1)`;
    // (The carried slip's size, known already: the same words in the same slip. Asking the new one
    // would lay the page out again in the middle of the drop.)
    const w = l.size?.w ?? node.offsetWidth;
    const h = l.size?.h ?? node.offsetHeight;
    const to = `translate(${l.to.x - w / 2}px, ${l.to.y - h / 2}px) rotate(0deg) scale(${l.scale ?? 0.15})`;
    node.style.transform = from;
    node.style.transformOrigin = "50% 50%";
    if (l.follow && !reduce.matches) {
      // Onto a new note: its place is looked at each frame (the board can move it as the line
      // leaves), the same path and timing as below otherwise.
      const follow = l.follow;
      const t0 = performance.now();
      const ease = (p: number) => 0.5 - Math.cos(Math.PI * p) / 2;
      let raf = 0;
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / 300);
        const e = ease(p);
        const at = follow() ?? l.to;
        const x = l.from.x + 14 + (at.x - w / 2 - (l.from.x + 14)) * e;
        const y = l.from.y + 10 + (at.y - h / 2 - (l.from.y + 10)) * e;
        const s = 1 + ((l.scale ?? 0.15) - 1) * e;
        node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(l.tilt * (1 - e)).toFixed(2)}deg) scale(${s.toFixed(3)})`;
        node.style.opacity = (1 - e).toFixed(3);
        if (p < 1) raf = requestAnimationFrame(tick);
        else itemDrag.landings = itemDrag.landings.filter((x) => x.key !== l.key);
      };
      raf = requestAnimationFrame(tick);
      return { destroy: () => cancelAnimationFrame(raf) };
    }
    const a = node.animate(
      [
        { transform: from, opacity: 1 },
        { transform: to, opacity: 0 },
      ],
      { duration: reduce.matches ? 1 : 300, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" },
    );
    a.onfinish = () => {
      itemDrag.landings = itemDrag.landings.filter((x) => x.key !== l.key);
    };
  }

  /** A carry called off: the slip glides back onto its line's text (following the line, should the
   * board scroll meanwhile), straightens, and fades as the line shows again.
   * Reduced motion: it just fades where it is. */
  function goBack(node: HTMLElement, b: Back) {
    const h = node.offsetHeight;
    // (Lifted off a line: its words on the line's, 13 px in from its edge; else by the pointer.)
    const sx = b.onLine ? b.from.x - 13 : b.from.x + 14;
    const sy = b.onLine ? b.from.y - h / 2 : b.from.y + 10;
    const place = (x: number, y: number, tilt: number, o: number) => {
      node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${tilt.toFixed(2)}deg)`;
      node.style.opacity = o.toFixed(3);
    };
    place(sx, sy, b.tilt, 1);
    const id = b.id;
    let away = true;
    // On its line: the line shows again as the slip fades (one text, not two).
    const arrived = () => {
      if (!away) return;
      away = false;
      const i = itemDrag.away.indexOf(id);
      if (i >= 0) itemDrag.away = itemDrag.away.filter((_, k) => k !== i);
    };
    const line = () => (b.find ? b.find() : document.querySelector<HTMLElement>(`${liveLine(id)} ${b.idea ? ".idea-text" : ".text"}`));
    const GO = reduce.matches ? 0 : 300;
    const FADE = reduce.matches ? 140 : 130;
    // First it waits where it is (lifting a little and tilting, when it was lifted off a line).
    const WAIT = b.wait ?? 0;
    const LIFT = b.onLine && GO ? 4 : 0;
    const TILT = b.onLine && GO ? -1.5 : b.tilt;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (now - t0 < WAIT) {
        const k = 1 - Math.pow(1 - (now - t0) / WAIT, 3);
        place(sx, sy - LIFT * k, b.tilt + (TILT - b.tilt) * k, 1);
        raf = requestAnimationFrame(tick);
        return;
      }
      const t = now - t0 - WAIT;
      const p = GO ? Math.min(1, t / GO) : 1;
      const e = 1 - Math.pow(1 - p, 3.4);
      const r = GO ? line()?.getBoundingClientRect() : null;
      // The slip's text sits 13 px in from its edge (its padding and border).
      const fx = sx;
      const fy = sy - LIFT;
      const tx = r && r.width ? r.left - 13 : fx;
      const ty = r && r.width ? r.top + r.height / 2 - h / 2 : fy;
      const fade = Math.max(0, Math.min(1, (t - GO) / FADE));
      if (p >= 1) arrived();
      place(fx + (tx - fx) * e, fy + (ty - fy) * e, TILT * (1 - e), 1 - fade);
      if (fade < 1) raf = requestAnimationFrame(tick);
      else itemDrag.backs = itemDrag.backs.filter((x) => x.key !== b.key);
    };
    raf = requestAnimationFrame(tick);
    return {
      destroy() {
        cancelAnimationFrame(raf);
        arrived();
      },
    };
  }
</script>

<svelte:window onkeydown={onKey} onkeyup={wallKeyUp} onblur={wallKeysLost} onpaste={onPaste} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="shell"
  class:floating
  class:docked={!floating}
  class:left
  class:shown
  class:sliding
  class:preview={!inTauri}
  style:--dock-w="{store.win.width}px"
  onpointerover={onPointerOver}
  onpointerout={onPointerOut}
  onpointerdown={boardPress}
>
  {#if store.error}
    <p class="error">{t("Couldn’t open your notes: {error}", { error: store.error })}</p>
  {:else if store.loaded}
    <BoardBackground />
    <WordLabels />
    <div class="chrome" use:shield={fullCover} data-cover data-chrome>
      <Header
        onHide={hide}
        onSettings={toggleSettings}
        onSearch={openSearch}
        onTidy={() => ((tidyByItself = false), (tidyOpen = true), (settingsOpen = false), (searchOpen = false))}
        onStyle={toggleStyle}
      />
      <Capture bind:input={captureInput} />
      <SpaceBanner />
      <CalendarReturn />
      <WallReturn />
      <NowCard />
      {#if inTauri && store.settings.sticky_imported && !store.settings.sticky_dates_offered}<StickyDates />{/if}
      <NextLine />
    </div>
    <div class="under" use:shield={covered} data-cover data-under>
      <!-- (Held by a transform while the Now card's room opens or closes above it: lib/roomHold.) -->
      <div class="stage" class:wall-tight={wallUi.shows && wallUi.narrow} class:board-tight={boardTight} bind:clientWidth={stageW} data-stage>
      {#if tree.open && tree.canPush}
        <div
          class="tree-room"
          transition:pushRoom={{ width: TREE_W, duration: PUSH_MS }}
          onintrostart={(e) => hold(e, true)}
          onintroend={() => hold(null)}
          onoutrostart={(e) => hold(e)}
          onoutroend={() => hold(null)}
        >
          <TreePanel />
        </div>
      {/if}
      <!-- svelte-ignore a11y_no_static_element_interactions (right-click: a shortcut to the Style panel, which also has its own button) -->
      <div class="board-room" data-board-room bind:this={boardRoom} oncontextmenu={boardMenu}>
      <!-- The board: its top (Back and the path, the Inbox) stays in sight over the notes as they
           scroll, which fade into the board's own look under it (lib/boardTop.ts). When it would
           take too much of the board (a short board, a long open Inbox), it goes
           back among the notes, where it always was: the same Inbox and path bar, moved, never
           made again (`moveTo`), so nothing in them is lost on the way. -->
      <div
        class="board-col"
        bind:this={boardCol}
        data-board-col
        class:file-over={fileDrop.over && fileDrop.note == null}
        class:held
        class:barred={!!store.openPlace || store.calendar.open || mainWall}
        class:walled={wallUi.shows}
        class:wall-narrow={wallUi.narrow}
        class:inbox-open={store.inboxShown}
        style:--zoom={store.zoom}
        bind:clientHeight={boardH}
      >
      <!-- (The wheel over it scrolls the notes, as anywhere on the board: `topWheel`.) -->
      <div class="top" class:on={pinShown} bind:this={topEl} use:topWheel={scroller}>
        <div class="slot" bind:this={barAtTop}>
          <!-- Where you are, on a board or in a folder other than the main board (on the main
               board, nothing: Dobo looks as it always has). -->
          <div class="slot looks" class:textured class:dark-board={darkBoard} use:moveTo={pinShown ? barAtTop : barAmongNotes}>
            <!-- (The Calendar's bar takes the path bar's place: the one leaving slides out as the
                 other comes in, the Calendar's from the right; from the main board, its room opens.) -->
            {#if barPlace || store.calendar.open}
              <div class="placebar" transition:card={{ y: -4, duration: 300 }}>
                <div class="bars">
                  {#if store.calendar.open}
                    <div class="bar-in" in:placeIn={{ dir: 1 }} out:placeOut={{ dir: -1 }}><CalendarBar /></div>
                  {:else if barPlace}
                    <div class="bar-in" in:placeIn={{ dir: -1 }} out:placeOut={{ dir: 1 }}><PlaceBar place={barPlace} dir={slide} /></div>
                  {/if}
                </div>
              </div>
            {/if}
            <!-- (The main board's Wall: its own small bar, with Back; its room comes and goes at
                 once, as the glide starts, so the notes gliding never jump: on its way back a copy
                 fades where it was, `barGhost`.) -->
            {#if mainWall && !store.calendar.open && store.view !== "all"}
              {@const space = store.view}
              <div class="placebar wall-bar"><div class="bar-in" in:placeIn={{ dir: 1 }}><WallBar {space} /></div></div>
            {/if}
          </div>
        </div>
        <div class="zoom" style:zoom={store.zoom} data-lang-later>
          <div class="slot" bind:this={inboxAtTop}>
            <!-- The Inbox: a strip across the board's width, above the notes. Today's hours, just
                 under it, over the notes (taking no room): a strip while a task is carried, the
                 hours when it is carried onto it or picked from a task's menu. -->
            <!-- (The board's height for the Inbox's share of it, only while the Calendar shows: set
                 on the board's column, every change of it would restyle all the board. Less what
                 the Now card's room still takes while the board is held under it: lib/roomHold.) -->
            <div class="slot looks" class:textured class:dark-board={darkBoard} bind:this={inboxHost} style:--board-h={inboxCapped ? `${boardH}px` : null} data-held-by={inboxCapped || undefined} use:moveTo={pinShown ? inboxAtTop : inboxAmongNotes}>
              <InboxStrip />
              <HoursRuler pinned={pinShown} />
            </div>
          </div>
        </div>
      </div>
      <!-- (The notes' scroll and the Wall share one box: the Wall over it, never under the notes'
           size, so its pointer maths and its words stay crisp.) -->
      <!-- (A menu open on the Wall may rise over the path bar, the Wall's menus' room reaching up
           to the board's top: it is drawn above the bar while it is open. W2a fix round, M5.) -->
      <div class="board-box" class:menus-up={wallUi.menusUp && !!wallUi.on} bind:this={boardBox}>
      <div class="scroll" class:pinned={pinTop} class:masked={pinTop && (scrolled || unfading)} class:faded={pinTop && scrolled} bind:this={scroller} data-carry-scroll data-drop-empty>
        <div class="slot" bind:this={barAmongNotes}></div>
        <div class="zoom" style:zoom={store.zoom} data-lang-later data-drop-empty>
          <div class="slot" bind:this={inboxAmongNotes}></div>
          <!-- The evening's look back (or today's, from its button): whole, at the top of the
               notes, right under the Inbox (the top stays), and they make room under it (the page
               scrolls). At the window's own size, not the notes'. -->
          {#if store.lookback}<div class="look-host" style:zoom={1 / store.zoom} bind:this={lookHost}><LookBack day={store.lookback} {scroller} /></div>{/if}
          <!-- The open board's notes, or a folder's boards and folders. Between places, the old
               content slides away as the new one comes in (deeper: from the right). -->
          <div class="place-stage" data-drop-empty>
            <!-- (The board waits under the Calendar, kept: `swapCalendar`.) -->
            <div class="board-place" class:going={wallGoing || pageGoing} class:wall-left={wallLeaving || pageLeaving} bind:this={boardPlace} data-drop-empty>
              {#key placeId}
                <!-- (On its way out it is `data-leaving`, not inert: `inert` restyled all of the board
                     leaving in its first frame. Smooth round S2.) -->
                <div class="place looks" class:textured class:dark-board={darkBoard} in:placeIn={{ dir: slide }} out:placeOut={{ dir: slide }} use:quietOut data-drop-empty>
                  <!-- (A frame after the old place starts leaving: its slide never waits for the
                       new one to be built.) -->
                  <Later now={firstPlace.now} started={slideStarted}>
                    {#if folderOpen}
                      <FolderView folder={folderOpen} />
                    {:else}
                      <Board notes={store.boardNotes} {scroller} />
                    {/if}
                  </Later>
                </div>
              {/key}
            </div>
            <!-- The Calendar, in the board's place: in from the right, back out the same way; once
                 made, it waits under the board (`swapCalendar`). -->
            {#if calendarMade}
              <div class="place calendar-place looks" class:textured class:dark-board={darkBoard} bind:this={calendarPlace}>
                <!-- (Its first opening: built once the board has started sliding away, its slide
                     never waits. Made in a calm moment: at once, out of sight.) -->
                <Later now={!store.calendar.open} started={boardSlid}><CalendarView /></Later>
              </div>
            {/if}
          </div>
        </div>
        <!-- (While a line is carried, the "+ New note" card takes its place.) -->
        {#if !folderOpen && !store.boardNotes.length && !itemDrag.item && !store.calendar.open && !wallUi.on}
          {#key placeId}
            <p class="nothing" in:arrive={{ delay: 160, duration: 280, y: 6 }} out:fadeQuick={{ duration: 120 }}>
              {store.openPlace ? t("No notes on this board yet.") : t("No notes here yet. Type a line with #name to start one.")}
            </p>
          {/key}
        {/if}
        <!-- (The way to the notes put away sits by the note sizes, at the corner: SizeControl.) -->
      </div>
      <!-- The board's Wall: over the notes while it shows (they wait under it), or made ready out
           of sight. Between places it slides as a place does. -->
      {#key wallHostKey}
        {#if wallHostKey}
          {@const key = wallHostKey}
          <div
            class="wall-host looks"
            class:textured
            class:dark-board={darkBoard}
            bind:this={wallHost}
            data-away={wallLive ? null : ""}
            data-leaving={wallLive && wallUi.on !== key ? "" : null}
            style:top={wallTop ? `${wallTop}px` : null}
            in:wallIn={{ dir: slide }}
            out:wallOut={{ dir: slide }}
          >
            <WallView board={key} live={wallLive} seed={wallSeed} />
          </div>
        {/if}
      {/key}
      </div>
      </div>
      <!-- Its page beside it, tucked at its right edge or out, and the room it takes there. -->
      <div class="sheet-room" bind:this={sheetSpacer}></div>
      <div class="sheet-host" bind:this={sheetHost}>
        {#each sheetPlace != null ? [sheetPlace] : [] as k (k)}
          <div class="sheet-go" in:sheetComes out:sheetGoes>
            <Sheet
              here={besideUi.here}
              place={store.openPlace?.kind === "board" ? store.openPlace : null}
              card={asideNote}
              room={sheetRoom}
              under={!!pageShown || recent.open}
              onFull={() => (page.aside != null ? asideWhole() : pickSide("page"))}
              onAway={asideAway}
              onBack={() => asideBack(false)}
            />
          </div>
        {/each}
      </div>
      <!-- Its tour, the first time an edge ever shows (PageTourBeside.svelte): drawn only while it shows. -->
      <PageTourBeside />
      <!-- A page shown whole, over the board and its page beside (waiting under it as they were left): a
           note's, or the open board's own (its Page side): `pageComes`, `pageGoes`, `boardUnderPage`. -->
      {#each pageShown ? [pageShown] : [] as s (s.key)}
        <div class="page-place looks" class:textured class:dark-board={darkBoard} in:pageComes|global out:pageGoes|global onintroend={pageThere}>
          <PageView bind:this={pageView} of={s.note ?? undefined} place={s.place} settled={pageSettled} onBack={pageBack} onAside={canAside ? () => void wholeAside() : null} />
        </div>
      {/each}
      {#if recent.open && !pageShown}
        <div class="page-place looks" class:textured class:dark-board={darkBoard} in:pageComes|global={{ recent: true }} out:pageGoes|global={{ recent: true }} onintroend={(e) => pageIsIn(e.currentTarget)}><RecentView /></div>
      {/if}
      </div>
      {#if tree.over && tree.overOpen}
        <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (Esc closes it too) -->
        <div class="tree-veil" transition:veil={{ duration: 220 }} onpointerdown={() => tree.close(true)}></div>
        <div class="tree-over" transition:drawer={{ duration: PUSH_MS - 40 }}><TreePanel over /></div>
      {/if}
      </div>
      <SizeControl />
    </div>
    <Toast />
    <!-- Where the board's keyboard is, for screen readers (said once the keys rest). -->
    <span class="visually-hidden" aria-live="polite">{boardSays}</span>
    {#if fileDrop.over}
      <!-- (Over a Wall's paper: on that wall; a drag that brings no file (a browser's): how to get
           it in instead. Above the Wall's dock. W2b.) -->
      <div class="drop-hint" class:over-wall={wallUi.shows} aria-hidden="true" transition:fadeQuick={{ duration: 160 }}>
        {fileDrop.beside ? (fileDrop.bare ? t("Copy the picture in your browser, then press Ctrl+V here") : t("Drop to put it in the page")) : page.open && !pageCovered() ? (page.reading ? readingWords(page.reading) : fileDrop.bare ? t("Copy the picture in your browser, then press Ctrl+V here") : t("Drop to put it in the page")) : fileDrop.note != null ? t("Drop on this note") : fileDrop.wall ? (fileDrop.bare ? t("Copy the picture in your browser, then press Ctrl+V here") : t("Drop to put it on the wall")) : t("Drop to put it in the Inbox")}
      </div>
    {/if}
    {#if boardMenuAt}
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <div class="ctx-veil" data-drag-through onpointerdown={(e) => ((boardMenuAt = null), veilPress(e))} oncontextmenu={(e) => (e.defaultPrevented || e.preventDefault(), (boardMenuAt = null))}></div>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="ctx" role="menu" tabindex="-1" use:atPointer={{ at: boardMenuAt, motion: boardMotion }} transition:pop|global={boardMotion} onkeydown={ctxKeys} use:ctxFocus>
        <button role="menuitem" onclick={newNoteHere}>{t("New note")}</button>
        <button role="menuitem" onclick={templateHere}>{t("New note from a template…")}</button>
        <hr />
        <button role="menuitem" onclick={() => ((boardMenuAt = null), look.open("main"), (settingsOpen = false))}>{t("Change background…")}</button>
        <button role="menuitem" onclick={() => store.openArchive("board")}
          ><span>{t("Archived notes…")}</span>{#if awayCount("archive")}<span class="count">{awayCount("archive")}</span>{/if}</button
        >
        <hr />
        <button role="menuitem" onclick={() => ((boardMenuAt = null), startTour())}>{t("Take the tour")}</button>
      </div>
    {/if}
    <!-- (Each one opened is its own: another right-click opens a new one where it was clicked, the
         old one leaving as it came.) -->
    <LineMenu />
    {#each placeUi.menu ? [placeUi.menu] : [] as m (m)}
      <PlaceMenu at={m.at} what={m.for} ask={m.ask} />
    {/each}
    {#each placeUi.picker ? [placeUi.picker] : [] as m (m)}
      <PlacePicker at={m.at} what={m.for} />
    {/each}
    <!-- "Link to…", the question a board that holds notes asks as it goes, and a thing's card: each
         over the board and its menus, one at a time. -->
    {#each links.picker ? [links.picker] : [] as m (m)}
      <LinkPicker ask={m} />
    {/each}
    {#each ends.ask ? [ends.ask] : [] as m (m)}
      <EndAsk ask={m} />
    {/each}
    <ThingCard />
    {#if ideaMenu && ideaItem}
      {@const idea = ideaItem}
      <!-- (Each choice takes the idea before it closes the menu: once closed, it is gone.) -->
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <div class="ctx-veil" data-drag-through onpointerdown={(e) => ((ideaMenu = null), veilPress(e))} oncontextmenu={(e) => (e.defaultPrevented || e.preventDefault(), (ideaMenu = null))}></div>
      <!-- (The keyboard comes in, on its first line, and goes back where it was when it closes.) -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="ctx" role="menu" tabindex="-1" aria-label={t("Idea options")} use:atPointer={{ at: ideaMenu.at, motion: ideaMotion }} transition:pop|global={ideaMotion} onkeydown={ctxKeys} use:modal={{ initial: "button", trap: false }}>
        <button role="menuitem" onclick={() => (void store.copy(lineText(idea)), (ideaMenu = null))}>{t("Copy text")}</button>
        <button role="menuitem" onclick={() => {
            const it = idea;
            ideaMenu = null;
            void store.flipKind(it);
          }}><span>{t("Make it a task")}</span><span class="count">{keysText("Backspace")}</span></button>
        {#if !inMemory(idea.id)}<button role="menuitem" onclick={() => {
              const it = idea;
              ideaMenu = null;
              void itemDrag.toNewNote(it);
            }}>{t("Make a new note of it")}</button>{/if}
        {#each lineMenuLines(idea.id) as l (l.label)}
          <button role="menuitem" onclick={() => {
              const at = ideaMenu!.at;
              ideaMenu = null;
              l.run(at);
            }}>{l.label}</button>
        {/each}
        <hr />
        <button role="menuitem" class="danger" onclick={() => {
            const it = idea;
            ideaMenu = null;
            void store.deleteItem(it);
          }}><span>{t("Delete")}</span><span class="count">{keysText("Del")}</span></button>
      </div>
    {/if}
    {#if look.panelOpen}
      <StylePanel onClose={() => (look.panelOpen = false)} />
    {/if}
    {#if copyAt}
      {@const offer = copyAt}
      <!-- (Over everything, the views too: what is copied may be in one of them.) -->
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <div class="ctx-veil copy" data-drag-through onpointerdown={(e) => ((copyAt = null), veilPress(e))} oncontextmenu={(e) => {
          // (A right-click on words selected under it: the Copy menu, just opened there, stays.)
          if (e.defaultPrevented) return;
          e.preventDefault();
          copyAt = null;
        }}></div>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="ctx copy" role="menu" tabindex="-1" use:atPointer={{ at: offer, motion: copyMotion }} transition:pop|global={copyMotion} onkeydown={ctxKeys} use:ctxFocus>
        {#if offer.text}<button role="menuitem" onclick={() => copyOut(offer.text)}><span>{t("Copy")}</span><span class="count">Ctrl+C</span></button>{/if}
        {#if offer.link}<button role="menuitem" onclick={() => copyOut(offer.link!)}>{t("Copy link")}</button>{/if}
      </div>
    {/if}
    {#if settingsOpen}
      <Settings at={settingsAt} onClose={() => ((settingsOpen = false), (settingsAt = null))} />
    {/if}
    {#if tidyOpen}
      <Tidy onClose={() => (tidyOpen = false)} />
    {/if}
    {#if searchOpen}
      <Search onClose={() => (searchOpen = false)} />
    {/if}
    {#if viewer.open}
      <Viewer />
    {/if}
    {#if store.templatesOpen}
      <Templates onClose={() => ((store.templatesOpen = false), (store.templateAt = null))} />
    {/if}
    {#if store.archiveOpen}
      <Archive from={store.archiveOpen} onBack={archiveBack} onClose={closeArchive} />
    {/if}
    {#if reportOpen}
      <Report from={reportOpen} onBack={reportBack} onClose={() => (reportOpen = null)} />
    {/if}
    {#if whatsNew}
      <WhatsNew from={whatsNew.from} shown={whatsNew.shown} onBack={whatsNewBack} onClose={() => (whatsNew = null)} />
    {/if}
    {#if tour.open}
      <Tour />
    {/if}
    {#if onboarding}
      <FirstRun
        onDone={async () => {
          // The setup window becomes the real panel: Rust places it (docked or floating) and says
          // "panel-shown", which plays the slide-in.
          onboarding = false;
          await store.refreshWindow();
          if (inTauri) await store.backend.applyWindow();
          else appear();
          offerTour();
        }} />
    {/if}
    {#if termsOpen}
      <Terms onDone={() => (termsOpen = false)} />
    {/if}
  {/if}
  {#if !floating && store.loaded}
    <!-- The panel's inner edge: drag (or arrow keys) to change its width. A focusable separator is
         the ARIA window-splitter pattern. (Last in the panel, so Tab comes to it after the board,
         not first; it is fixed, so it shows where it always has.) (Under a view it stays `inert`,
         not shielded: it is two elements, so that costs nothing, and over the view's edge a press
         and the pointer's hover go through it to the view, as they always did.) -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="dock-grip"
      class:slim={left && sheetPlace != null && !pageShown}
      style:--dock-w="{store.win.width}px"
      class:left
      class:dragging={resizing}
      role="separator"
      aria-orientation="vertical"
      aria-label={t("Panel width, {n} pixels. Drag, or use the arrow keys.", { n: store.win.width })}
      aria-valuenow={store.win.width}
      aria-valuemin={420}
      aria-valuemax={store.win.most}
      tabindex="0"
      inert={covered}
      data-tip={t("Drag to change the width")} data-tip-keys="Left|Right"
      onpointerdown={gripDown}
      onkeydown={gripKey}
    >
      <span class="bar"></span>
    </div>
  {/if}
</div>

{#if store.peek && store.loaded}
  <Peek />
{/if}

{#if itemDrag.item}
  <!-- (On the pointer's left, it is placed by its own width: narrowed as the pointer moves, it
       stays put against the pointer, with no glide behind it.) -->
  <div
    class="slip"
    class:idea={itemDrag.item.kind === "idea"}
    class:to-new={itemDrag.target?.kind === "new"}
    class:to-day={itemDrag.target?.kind === "day"}
    style:transform="translate({itemDrag.x + 14}px, {itemDrag.y + 10}px) rotate({itemDrag.tilt}deg)"
    style:translate={itemDrag.time != null ? `${itemDrag.liftX === HOURS_LIFT.x ? `${HOURS_LIFT.x}px` : "calc(-100% - 28px)"} -${HOURS_LIFT.y}px` : itemDrag.leftSide ? "calc(-100% - 28px) 0px" : null}
    style:max-width={itemDrag.time != null ? (itemDrag.cap != null ? `${itemDrag.cap}px` : null) : itemDrag.fit != null ? `${itemDrag.fit}px` : null}
    aria-hidden="true"
    use:slipSize
  >
    <!-- (Over a Calendar day: when it would be, before its words.) -->
    {#if itemDrag.target?.kind === "day"}<b class="when">{dropWords(itemDrag.target.day!, itemDrag.target.hm!, store.now)}</b>{/if}{itemDrag.item.text}
  </div>
{/if}
<!-- (Dropped on a Calendar day: it waits there while its When card asks.) -->
{#if itemDrag.held}
  <div class="slip held" class:idea={itemDrag.held.it.kind === "idea"} class:tucked={itemDrag.held.under} style:max-width={itemDrag.held.size ? `${itemDrag.held.size.w}px` : null} style:transform="translate({itemDrag.held.x + 14}px, {itemDrag.held.y + 10}px) rotate({itemDrag.held.tilt}deg)" aria-hidden="true">
    {itemDrag.held.it.text}
  </div>
{/if}
{#if placeUi.chip}
  <CarryChip chip={placeUi.chip} />
{/if}
{#each itemDrag.backs as b (b.key)}
  <div class="slip back" class:idea={b.idea} style:max-width={b.cap ? `${b.cap}px` : null} aria-hidden="true" use:goBack={b}>
    {b.text}
  </div>
{/each}
{#each itemDrag.landings as l (l.key)}
  <div class="slip" class:idea={l.idea} style:max-width={l.size ? `${l.size.w}px` : null} aria-hidden="true" use:land={l}>
    {l.text}
  </div>
{/each}

{#if floating}
  {#each edges as dir (dir)}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="grip {dir}" onpointerdown={(e) => e.button === 0 && store.backend.startResize(dir)}></div>
  {/each}
{/if}

<style>
  .shell {
    position: absolute;
    inset: 12px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--r-xl);
    background: var(--ground);
    box-shadow: var(--shell-shadow);
    contain: layout paint;
    container: shell / inline-size;
  }
  /* A layer of its own while it slides (it is the whole window: nothing in it is drawn again
     during the slide), drawn with the page again once it rests, crisp. */
  .shell.sliding {
    will-change: transform, opacity;
  }
  /* Docked: slides in from its edge. */
  .shell.docked {
    transform: translateX(calc(100% + 24px));
    transition: transform 0.24s cubic-bezier(0.4, 0, 1, 1);
  }
  .shell.docked.left {
    transform: translateX(calc(-100% - 24px));
  }
  .shell.docked.shown {
    transform: translateX(0);
    transition: transform 0.42s cubic-bezier(0.2, 0.85, 0.25, 1);
  }
  /* Floating: settles in. */
  .shell.floating {
    opacity: 0;
    transform: scale(0.985);
    transition: opacity 0.16s ease-in, transform 0.16s ease-in;
  }
  .shell.floating.shown {
    opacity: 1;
    transform: none;
    transition: opacity 0.22s ease-out, transform 0.28s cubic-bezier(0.2, 0.85, 0.25, 1);
  }
  @media (prefers-reduced-motion: reduce) {
    .shell,
    .shell.shown {
      transition: none !important;
    }
  }

  /* Browser preview: a docked panel at the right of the page, a floating window in the middle. */
  .shell.preview.docked {
    left: auto;
    width: min(var(--dock-w), calc(100% - 24px));
  }
  .shell.preview.docked.left {
    left: 12px;
    right: auto;
  }
  .shell.preview.floating {
    inset: auto;
    left: 50%;
    top: 50%;
    width: min(760px, calc(100% - 24px));
    height: min(820px, calc(100% - 24px));
    translate: -50% -50%;
  }

  /* The top (header, entry line, timeline) sits on the app's own paper over the board. */
  .chrome {
    position: relative;
    /* (Over the board under it.) */
    z-index: 3;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    background: color-mix(in srgb, var(--ground) 94%, transparent);
    box-shadow: 0 1px 0 color-mix(in srgb, var(--ink) 7%, transparent);
  }
  /* (Only says what is out of reach under a view, `use:shield`: its parts lay out in the panel as
     before.) */
  .under {
    display: contents;
  }
  /* The board, with the tree of boards and folders at its left when it is open. */
  .stage {
    position: relative;
    z-index: 1;
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .tree-room {
    position: relative;
    flex: none;
    width: 256px;
    overflow: hidden;
  }
  .tree-over {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    z-index: 21;
    width: min(256px, calc(100% - 48px));
  }
  .tree-veil {
    position: absolute;
    inset: 0;
    z-index: 20;
    background: rgba(28, 22, 14, 0.14);
  }
  :global([data-mode="dark"]) .tree-veil {
    background: rgba(0, 0, 0, 0.26);
  }
  /* (Its room opens and closes with it: the board glides down and back up.) */
  .placebar {
    margin-bottom: var(--s4);
  }
  /* The board: its top that stays in sight, then the notes scrolling under it (lib/boardTop.ts).
     Nothing of it paints: the look shows through (BoardBackground, behind everything). Cut at its
     edges: the hours' dim (HoursRuler) and the notes' menus never go past them. */
  .board-col {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: clip;
    transition: background-color 0.2s;
  }
  /* The board, its page beside it, and a page shown whole over both. */
  .board-room {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    overflow: clip;
  }
  .sheet-room {
    flex: none;
    width: 0;
  }
  .sheet-host {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
  }
  /* (No page beside: not there at all. Empty, its layer alone changed how the rest of the window was
     drawn, by a shade, for someone with no page.) */
  .sheet-host:empty {
    display: none;
  }
  .sheet-go {
    position: absolute;
    inset: 0;
  }
  /* (Its page tucked at the edge: the notes and their scroll bar stop before it. A Wall goes under.) */
  .board-col:global([data-edged]) > .board-box > .scroll {
    margin-right: 20px;
  }
  .board-col:global([data-edged]):not(.walled) > .top {
    padding-right: calc(var(--s6) + var(--gutter) + 20px);
  }
  .board-col.file-over {
    background: var(--hover);
  }
  /* The top: in line with the notes under it (their padding, and the scroll bar's gutter at the
     right), over them (an Inbox line's menu, the hours, open over the notes). */
  .top {
    position: relative;
    z-index: 2;
    flex: none;
    padding: var(--s5) calc(var(--s6) + var(--gutter)) 0 var(--s6);
  }
  /* (Its path bar and Inbox gone among the notes: nothing left of it.) */
  .top:not(.on) {
    display: none;
  }
  /* Where the path bar and the Inbox go, and what carries them there: no box of their own, so
     the Inbox and the hours lay out (and stick) as if they were right there. */
  .slot {
    display: contents;
  }
  /* (The Inbox's gap under it is the notes' own room at their top: their pins show whole there.) */
  .top :global(.inbox) {
    margin-bottom: 0;
  }
  /* The old place and the new one share the cell while one leaves and the other comes in (and
     the board and the Calendar, while one comes in over the other). */
  .place-stage {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .place,
  .board-place {
    grid-area: 1 / 1;
    min-width: 0;
  }
  .board-place {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  /* Under the Calendar (and the Calendar under the board): kept as it is, out of sight, taking no
     room, out of reach (no tab stop, nothing read out, never pressed: `content-visibility`), its
     width unchanged, so nothing in it is measured again, and its looks and layout kept, so it
     shows again at once. (Never `visibility` or `inert` here: each would restyle all it holds.) */
  .board-place:global([data-away]),
  .calendar-place:global([data-away]) {
    position: absolute;
    inset: 0 0 auto 0;
    height: 0;
    overflow: hidden;
    content-visibility: hidden;
  }
  /* (Being laid out, out of sight, unreachable: `warmCalendar`; the board under its Wall, laid out
     again before the way back reads where its notes go.) */
  .calendar-place:global([data-away="warm"]),
  .board-place:global([data-away="warm"]) {
    content-visibility: visible;
  }
  /* Between a board's columns and a Wall: the place coming in waits unseen while the old one
     slides out (a Wall comes in instead), and a board's columns that waited under its Wall leave
     unseen (its Wall slides out instead). */
  .board-place.going > :global(.place:not([data-leaving])),
  .board-place.wall-left > :global(.place[data-leaving]) {
    visibility: hidden;
  }
  /* (While one slides away and the other comes in, neither is pressed.) */
  .place-stage:global(.swapping)::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 3;
  }
  /* A page, over the whole board column (its top and notes wait under it: `boardUnderPage`). */
  .page-place {
    position: absolute;
    inset: 0;
    z-index: 4;
  }
  /* The path bar and the Calendar's bar share their place while one goes and the other comes. */
  .bars {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .bar-in {
    grid-area: 1 / 1;
    min-width: 0;
  }
  /* The notes' scroll and the Wall, in one box (the Wall over it, `inset: 0`). Its own layer
     under the top: an Inbox line's menu, open over the notes, stays over the Wall too. */
  .board-box {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .board-box.menus-up {
    z-index: 3;
  }
  .wall-host {
    position: absolute;
    inset: 0;
    z-index: 2;
  }
  /* A Wall made ready, or waiting under its board: kept laid out, cut away whole (never painted)
     and out of reach (`setShield`), so showing it again is only painting it. (Not
     `content-visibility`, as the Calendar waits: shown again, a Wall of cards was laid out again
     whole, 90 ms at a slow CPU; nor `visibility` or `inert`: each restyled it all, 120 ms.)
     Presses go to what is over it: it waits behind the board's scroll (`z-index`), never
     `pointer-events: none`, which every element in it inherits: each turn of the board restyled
     the whole Wall, 25–30 ms at a slow CPU, both ways. W4. */
  .wall-host:global([data-away]) {
    opacity: 0;
    will-change: opacity;
    z-index: -1;
  }
  /* On a Wall, the top is one row: the bar, then the Boards and Inbox chips at its right (none
     when narrow); the Inbox opened, it is the strip again, under the bar. */
  .walled .top.on {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--s3);
    align-items: start;
  }
  /* (Its chips centred on the bar's row: the bar's own room under it, at the notes' size.) */
  .walled .top > .zoom {
    grid-column: 2;
    grid-row: 1;
    align-self: center;
    margin-bottom: calc(var(--s4) / var(--zoom, 1));
  }
  .walled:global([data-chips-off]):not(.inbox-open) .top.on {
    grid-template-columns: minmax(0, 1fr);
    column-gap: 0;
  }
  .walled:not(.inbox-open) .top > .zoom {
    transition: opacity 0.14s;
  }
  /* (Over the bar's end, taking no room from it, as they fade.) */
  .walled:global([data-chips-off]):not(.inbox-open) .top > .slot .placebar {
    grid-column: 1;
    grid-row: 1;
  }
  .walled:global([data-chips-off]):not(.inbox-open) .top > .zoom {
    grid-column: 1;
    justify-self: end;
    opacity: 0;
    pointer-events: none;
    transition-duration: 0.05s;
  }
  .walled.inbox-open .top > .zoom {
    grid-column: 1 / -1;
    grid-row: 2;
    margin-bottom: 0;
  }
  .walled.wall-narrow:not(.inbox-open) .top > .zoom {
    display: none;
  }
  /* (A narrow Wall, its page out beside it: the way to the Archive gives its place to the Wall's tools,
     which went on under it. It is in the "?" menu beside them.) */
  .stage.wall-tight:global([data-page-out]) ~ :global(.corner > .to-archive),
  .stage:global([data-hushed][data-stage]) ~ :global(.corner > .to-archive) {
    display: none;
  }
  .stage.board-tight ~ :global(.corner > .to-archive) {
    opacity: 0;
    visibility: hidden;
    transition: opacity 0.18s, visibility 0s 0.18s;
  }
  /* (Narrow, no chips: the bar has the whole row, no gap kept for them.) */
  .walled.wall-narrow:not(.inbox-open) .top.on {
    grid-template-columns: minmax(0, 1fr);
    column-gap: 0;
  }
  .scroll {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding: var(--s5) var(--s6) var(--s6);
    scrollbar-gutter: stable;
  }
  /* Under the top that stays: the Inbox's gap (18 px at the notes' size, as InboxStrip's own) is
     the notes' room at their top. Scrolled, they fade into the look over FADE px there (the
     scroll bar keeps its whole length), and what is brought into view lands clear of it. The
     mask is only there while the fade shows or goes (`masked`): at rest, nothing is drawn through
     it. */
  .scroll.pinned {
    padding-top: calc(18px * var(--zoom));
    scroll-padding-top: 30px;
    transition: --fade 0.22s var(--ease-out);
  }
  .scroll.pinned.masked {
    mask-image: linear-gradient(to bottom, transparent, rgb(0 0 0 / 0.25) calc(var(--fade) * 0.3), rgb(0 0 0 / 0.75) calc(var(--fade) * 0.65), #000 var(--fade)), linear-gradient(#000, #000);
    mask-size:
      calc(100% - var(--gutter)) 100%,
      var(--gutter) 100%;
    mask-position:
      0 0,
      100% 0;
    mask-repeat: no-repeat;
  }
  .scroll.pinned.faded {
    --fade: 24px;
  }
  @media (prefers-reduced-motion: reduce) {
    .scroll.pinned {
      transition: none;
    }
  }
  /* (That room going as it closes, the board glides back up with it, never snapping.) */
  .scroll > .zoom {
    padding-bottom: 44px;
    transition: padding-bottom 0.3s var(--ease-out);
  }
  /* (A menu or a card open on one of the last lines: room under it, to show it clear of the
     board's foot, put inline on the notes' box by lib/cardPlace `roomUnder`, at once, and let go
     with this glide. Its 44 px is `NOTES_FOOT` there.) */
  @media (prefers-reduced-motion: reduce) {
    .scroll > .zoom {
      transition: none;
    }
  }
  /* Notes stay opaque cards; on a texture or a dark board their shadow grows to lift them off it.
     (Set on each part of the board that holds cards (`.looks`: the path bar, the Inbox, the board's
     place, the Calendar), never on the column around them: a board leaving keeps the look it had
     (Svelte no longer updates it), so a board with a look of its own coming in restyles only
     itself, not every note of the one sliding away. Smooth round S8.) */
  .looks.textured {
    --card-shadow: 0 2px 4px rgba(40, 24, 8, 0.16), 0 8px 20px rgba(40, 24, 8, 0.14);
  }
  .looks.dark-board {
    --card-shadow: 0 2px 5px rgba(0, 0, 0, 0.32), 0 12px 26px rgba(0, 0, 0, 0.32);
  }
  /* Room for the pins and tape above the first row, at the board's very top. (Under the place
     bar, which stays level with the tree's head: the room goes under it.) (Its 8 px is
     `HELD_ROOM` above: the board glides by it.) */
  .held .top,
  .held .scroll:not(.pinned) {
    padding-top: calc(var(--s5) + 8px);
  }
  .held.barred .top,
  .held.barred .scroll:not(.pinned) {
    padding-top: var(--s5);
  }
  .held .placebar {
    margin-bottom: calc(var(--s4) + 8px);
  }
  .ctx-veil {
    position: absolute;
    inset: 0;
    z-index: 60;
  }
  .ctx-veil.copy {
    z-index: 90;
  }
  .ctx {
    position: absolute;
    z-index: 61;
    min-width: 190px;
    padding: 6px;
    border-radius: var(--r-lg);
    background: var(--card);
    box-shadow: var(--pop-shadow);
  }
  .ctx.copy {
    z-index: 91;
  }
  .ctx button {
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    text-align: left;
    font-size: var(--t-md);
    color: var(--ink);
    cursor: pointer;
  }
  .ctx button:hover,
  .ctx button:focus-visible {
    background: var(--hover);
  }
  .ctx button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
  }
  .ctx button.danger {
    color: var(--late-ink);
  }
  .ctx hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 4px 6px;
  }
  .ctx .count {
    font-size: var(--t-sm);
    color: var(--muted);
  }
  /* (Over a Wall, above its dock: 16 px off the bottom, 44 tall, then 12 px clear.) */
  .drop-hint.over-wall {
    bottom: 72px;
  }
  .drop-hint {
    position: absolute;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    z-index: 30;
    padding: 6px 12px;
    border-radius: 9px;
    background: var(--ink);
    color: var(--card);
    font-size: var(--t-sm);
    font-weight: 600;
    pointer-events: none;
  }
  .nothing {
    width: fit-content;
    margin-inline: auto !important;
    padding: 6px 14px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--ground) 88%, transparent);
  }
  .nothing,
  .error {
    margin: var(--s4) 0 0;
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    color: var(--muted);
    text-align: center;
  }
  .error {
    padding: var(--s6);
  }

  /* The line being carried: a paper slip that follows the pointer. */
  .slip {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 200;
    max-width: 260px;
    padding: 7px 12px;
    border-radius: 8px;
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--lift-shadow);
    font-size: var(--t-base);
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none;
    transform-origin: 0 0;
    animation: lift 0.16s var(--ease-out);
    /* (Over the hours it rides a little higher: HOURS_LIFT.) */
    transition: translate 0.18s var(--ease-out);
  }
  @media (prefers-reduced-motion: reduce) {
    .slip {
      transition: none;
    }
  }
  .slip.back {
    animation: none;
  }
  /* Over "+ New note" or the board's empty space: dashed in the accent, as the card it makes. */
  .slip.to-new {
    border-style: dashed;
    border-color: var(--accent);
  }
  .slip.idea {
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
  }
  /* Calendar K3: over a day, its edge in the accent and when it would be before its words; dropped
     there, it settles a touch while its When card asks. */
  .slip.to-day {
    border-color: var(--accent);
  }
  .slip .when {
    margin-right: 8px;
    font-family: var(--sans);
    font-style: normal;
    font-size: var(--t-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .slip.held {
    animation: slip-rest 0.24s var(--ease-out) both;
    transition: opacity 0.16s var(--ease-out);
  }
  /* (Its When card had no room but over it: it waits under it, unseen.) */
  .slip.held.tucked {
    opacity: 0;
  }
  @keyframes slip-rest {
    to {
      translate: 0 3px;
      box-shadow: var(--card-shadow);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .slip.held {
      animation: none;
    }
  }
  @keyframes lift {
    from {
      opacity: 0;
      scale: 0.96;
    }
  }

  .grip {
    position: fixed;
    z-index: 100;
  }
  /* The docked panel's inner edge (a subtle grip on hover). */
  .dock-grip {
    position: fixed;
    top: 24px;
    bottom: 24px;
    left: 6px;
    width: 12px;
    z-index: 100;
    cursor: ew-resize;
    display: grid;
    place-items: center;
    outline: none;
    touch-action: none;
  }
  .dock-grip.left {
    left: auto;
    right: 6px;
  }
  /* (Docked on the left, the board's page waits at that same edge, 20 px of it showing: the panel's own
     edge is the last 8 of them, the rest is the page's, to point at and pull.) */
  .dock-grip.left.slim {
    right: 0;
    width: 8px;
  }
  /* (Its bar by a class: a `:hover span` rule had every span of a note restyled as the pointer
     entered it, the browser keeping one list of such parts for the whole page. Smooth S13.) */
  .dock-grip .bar {
    width: 4px;
    height: 44px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--ink) 30%, transparent);
    opacity: 0;
    transform: scaleY(0.7);
    transition: opacity 0.18s, transform 0.18s var(--ease-out), background-color 0.18s;
  }
  .dock-grip:hover .bar,
  .dock-grip:focus-visible .bar,
  .dock-grip.dragging .bar {
    opacity: 1;
    transform: none;
  }
  .dock-grip.dragging .bar,
  .dock-grip:focus-visible .bar {
    background: var(--ink);
  }
  .grip.North,
  .grip.South {
    left: 24px;
    right: 24px;
    height: 10px;
    cursor: ns-resize;
  }
  .grip.North {
    top: 7px;
  }
  .grip.South {
    bottom: 7px;
  }
  .grip.East,
  .grip.West {
    top: 24px;
    bottom: 24px;
    width: 10px;
    cursor: ew-resize;
  }
  .grip.East {
    right: 7px;
  }
  .grip.West {
    left: 7px;
  }
  .grip.NorthEast,
  .grip.NorthWest,
  .grip.SouthEast,
  .grip.SouthWest {
    width: 20px;
    height: 20px;
  }
  .grip.NorthEast {
    top: 7px;
    right: 7px;
    cursor: nesw-resize;
  }
  .grip.SouthWest {
    bottom: 7px;
    left: 7px;
    cursor: nesw-resize;
  }
  .grip.NorthWest {
    top: 7px;
    left: 7px;
    cursor: nwse-resize;
  }
  .grip.SouthEast {
    bottom: 7px;
    right: 7px;
    cursor: nwse-resize;
  }
</style>
