<!-- SPDX-License-Identifier: GPL-3.0-only -->
<!-- Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms. -->
<script lang="ts">
  // The writing of a page (D3): drawn still first (lib/writing render, no editor), the editor
  // taking it over in place once the page has slid in, so nothing moves; a click before that opens
  // it at once with the caret where it was aimed. Around it: the "+" beside an empty line and "/"
  // at the start of one (the block menu, D4), the bar over selected words (D4–D6), "Show as a card"
  // on a lone link (D9), a file card's and a bookmark's menus (D8, D9), pictures pasted and
  // dropped (stored by Rust under their SHA-256 name, shown from their board-size copy).
  // Links never open in Dobo's window: outside, by the opener. Nothing here saves: what's written
  // is given to the page view (`onChange`, `take`), which saves it.
  import { untrack } from "svelte";
  import Icon from "../Icon.svelte";
  import BlockMenu from "./BlockMenu.svelte";
  import SelectionBar from "./SelectionBar.svelte";
  import PageMenu, { type MenuLine } from "./PageMenu.svelte";
  import AtMenu from "./AtMenu.svelte";
  import ListPick from "../lists/ListPick.svelte";
  import { findKinds, type MenuKind } from "./blockKinds";
  import { findThings, followThing, makesWhere, makeThing, nameToMake, warmNames, whereWords, wordsBefore, type Linkable } from "../../lib/links.svelte";
  import { knowPicture } from "./pictures";
  import { swapTo } from "./swap";
  import { configureWriting, drawAgain, drawnIn, firstPart, loadEditor, refreshPieces, render, sizeWords, startLists, stopLists, type ColourName, type EditorModule, type EditorView, type ListSettings, type PageDoc } from "../../lib/writing";
  import { store, IMAGE_EXT } from "../../lib/store.svelte";
  import { i18n, t } from "../../lib/i18n.svelte";
  import { fadeQuick } from "../../lib/motion";
  import { calmMoment } from "../../lib/calm";
  import { composing } from "../../lib/compose";
  import { PAGE_TOP, type PageCaret, type PagePlace } from "../../lib/page.svelte";
  import { placeOf, putPlace } from "./pagePlace";
  import type { DeskSpot, PageOf } from "../../lib/desk.svelte";
  import { changePage } from "../../lib/pageChange";
  import { ahead } from "../../lib/typedAhead.svelte";
  import type { ListOf, Ref } from "../../lib/types";

  type Ask = (q: { title: string; body: string; yes: string; no: string }) => Promise<boolean | null>;

  let {
    note,
    doc,
    readOnly,
    settled,
    still = false,
    onWrite,
    onMine,
    onNoEditor,
    spot,
    onList,
    block = null,
    end = false,
    caret: opensAt = null,
    scrollTop = PAGE_TOP,
    onPlacing,
    onCaret,
    onChange,
    onSpellStart,
    onSpellEnd,
    onSaveNow,
    onLeave,
    onEscape,
    onNotice,
    onAsk,
  }: {
    note: number;
    /** The page as read (or as it is to be shown). */
    doc: PageDoc;
    readOnly: boolean;
    /** The page has slid in: the editor takes the still page over. */
    settled: boolean;
    /** Kept still until it is clicked or asked (`show`, a drop): a page drawn where it may
     * only be read, or is being written in elsewhere (lib/desk.svelte.ts). */
    still?: boolean;
    /** Asked before the editor comes: false, and it stays still (the desk gives one view at a time the
     * page to write in). */
    onWrite?: () => Promise<boolean>;
    /** Whether it still has it, asked in the very moment the editor is made. */
    onMine?: () => boolean;
    /** It was given the page, and no editor could come. */
    onNoEditor?: () => void;
    /** Which side of the page this is: a list in it is short beside the board and on a Wall. */
    spot?: DeskSpot;
    /** A list's settings changed while the page is still (its "Sort"): saved by whoever has the page. */
    onList?: (id: string, patch: Partial<ListSettings>) => void;
    /** A Search hit's block, shown once the editor is there. */
    block?: string | null;
    /** Opened to go on writing in it: the caret after its last words. */
    end?: boolean;
    /** Opened where one was writing in it, in another view of it that gives way to this one. */
    caret?: PageCaret | null;
    /** Where the page was scrolled to when it last closed (D1): its block at the top, kept by the
     * words (pagePlace.ts), so a page drawn fresh comes back to them (audit F7). */
    scrollTop?: PagePlace;
    /** The page is being put back where it was: its scrolling meanwhile isn't where you went. */
    onPlacing?: (placing: boolean) => void;
    /** Where one stops writing in it, told as it is left. */
    onCaret?: (at: PageCaret) => void;
    onChange: () => void;
    /** The keyboard came into the writing: a spell of writing starts (D12). */
    onSpellStart: () => void;
    /** It left (or a task is about to be made from a tick): the spell so far is saved and made a
     * step; gives the page as saved then (null: nothing kept yet). */
    onSpellEnd: () => Promise<string | null>;
    /** Saved now; fails when the door refused it. */
    onSaveNow: () => Promise<void>;
    /** The keyboard left the writing (it is saved then). */
    onLeave: () => void;
    /** Esc in the writing: out of it (the next Esc is Back). */
    onEscape: () => void;
    /** Something to say in the page (a picture that couldn't be kept, a page out of reach). */
    onNotice: (words: string) => void;
    /** A question in the page (a file over 100 MB): yes, no, or null (left). */
    onAsk: Ask;
  } = $props();

  let wrap = $state<HTMLElement>();
  let host = $state<HTMLElement>();
  let view = $state.raw<EditorView | null>(null);
  let mod: EditorModule | null = null;
  let opening: Promise<EditorView | null> | null = null;
  let gone = false;
  /** The page shown, as last given (`replace`). */
  let current: PageDoc = untrack(() => doc);
  /** One empty line: "Write here…" shows. */
  let empty = $state(untrack(() => isEmpty(doc)));
  /** The keyboard is in the writing. */
  let inside = $state(false);
  /** The pointer is down in the writing (the bar waits for it to come up). */
  let pressing = $state(false);
  /** Something was written since it was read (else there's nothing to save). */
  let touched = false;
  /** The page is being drawn as another left it (`replace`): nothing was typed. */
  let drawing = false;
  /** A spell of writing is under way (D12). */
  let spelling = false;

  function isEmpty(d: PageDoc): boolean {
    const c = d?.content;
    return !Array.isArray(c) || !c.length || (c.length === 1 && c[0]?.type === "paragraph" && !c[0].content?.length);
  }

  // ---- The still page, drawn first ----
  /** The still page drawn last (a later part waits for it: `replace` draws another). */
  let drawn: PageDoc | null = null;
  $effect(() => {
    const h = host;
    if (!h) return;
    untrack(() => {
      if (view) return;
      const d = (drawn = current);
      // A long page opened at its top: what's in sight first, the rest once that is on screen
      // (out of sight, then: nothing seen moves). Opened further down, or at a Search hit, all
      // of it, to be scrolled to.
      const at = scrollTop.top > 0 && !block ? scrollTop : null;
      const cut = at || block ? 0 : firstPart(d, window.innerHeight * 2);
      h.innerHTML = render(cut ? { ...d, content: d.content.slice(0, cut) } : d);
      lists();
      // (Back where it was when it last closed: the words are there now to be scrolled to.)
      const s = scroller();
      if (s && at) putBack(s, h, at);
      // (A frame after the first is on screen: never in the frame that shows it.)
      if (cut)
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            setTimeout(() => {
              if (!view && !gone && drawn === d && host === h) {
                h.insertAdjacentHTML("beforeend", render({ ...d, content: d.content.slice(cut) }));
                lists();
                linksSeen(true);
              }
            }),
          ),
        );
    });
    return () => stopLists(h);
  });
  /** The lists of the still page, each drawn in its place or given its settings as they are now. (The
   * editor draws its own.) */
  function lists() {
    if (host && !view) startLists(host, current, { readOnly, onSet: onList });
  }

  /** Puts the page back at `at`, its block at the window's top, then again over the next frames:
   * the blocks round it are laid out only once they're in sight (a page cut short until then can't
   * be scrolled far enough yet). Its scrolling meanwhile is never kept as where it was left. */
  let placings = 0;
  function putBack(s: HTMLElement, h: HTMLElement, at: PagePlace, frames = 3) {
    const mine = ++placings;
    onPlacing?.(true);
    const put = () => !gone && host === h && mine === placings && putPlace(s, h, at);
    put();
    let n = 0;
    const again = () => {
      if (mine !== placings) return;
      put();
      if (++n < frames) requestAnimationFrame(again);
      // (Its own last scroll comes a frame on: still not yours.)
      else requestAnimationFrame(() => requestAnimationFrame(() => mine === placings && onPlacing?.(false)));
    };
    requestAnimationFrame(again);
  }

  // ---- Its links show what they name as that is now ----
  // (Renamed, put away, another look: drawn again in place, nothing saved, the caret where it was.
  // Woken by just what the links here say, and by the links here changing.)
  let linksAt = $state(0);
  /** The links drawn, in their order (`linksSeen`). */
  let linksWere = "";
  function linksSeen(always = false) {
    const now = host ? Array.from(host.getElementsByClassName("thing"), (e) => (e as HTMLElement).dataset.to).join() : "";
    if (always || now !== linksWere) linksAt++;
    linksWere = now;
  }
  $effect(() => {
    void linksAt;
    const h = host;
    if (!h) return;
    refreshPieces(h);
    for (const el of h.querySelectorAll<HTMLElement>(".thing[data-to]")) {
      const where = whereWords(el.dataset.to as string);
      if (where) el.dataset.tip = where;
      else delete el.dataset.tip;
      // (Only to read, no caret can come to it: the keyboard stops on it by itself.)
      if (readOnly && where) el.tabIndex = 0;
      else el.removeAttribute("tabindex");
    }
  });

  // ---- Typed before the editor is there (lib/typedAhead): shown in the still page as it comes ----
  const whose = (): PageOf => ("place" in here ? { place: here.place } : { note });
  /** Its place shows in the still page: the end of it (elsewhere, where a press aimed, say: not). */
  let shows = $derived(!view && !readOnly && (empty || end) && !!ahead.words && ahead.isFor(whose()));
  let aheadEls: Node[] = [];
  $effect(() => {
    const words = shows ? ahead.words : "";
    const h = host;
    untrack(() => {
      wipeAhead();
      if (h && words) drawAhead(h, words);
    });
  });
  function wipeAhead() {
    for (const n of aheadEls.splice(0)) (n as ChildNode).remove();
  }
  function drawAhead(h: HTMLElement, words: string) {
    const [first, ...rest] = words.split("\n");
    const last = h.lastElementChild;
    const line = last?.matches("p") ? last : null;
    const add = (to: Element, s: string) => {
      const n = document.createElement("span");
      n.style.whiteSpace = "break-spaces";
      n.textContent = s;
      to.append(n);
      return n;
    };
    const para = (s: string) => {
      const p = document.createElement("p");
      if (s) add(p, s);
      else p.append(document.createElement("br"));
      h.append(p);
      aheadEls.push(p);
      return p;
    };
    let at: Element = line ?? para(first);
    if (line) aheadEls.push(add(line, first));
    for (const s of rest) at = para(s);
    const r = at.lastElementChild?.getClientRects();
    const e = r?.[r.length - 1];
    if (e) ahead.at(e.right, e.top);
  }
  /** The editor is there: what was typed goes in where its caret is, typed in its turn, and the
   * keyboard with it (gone elsewhere meanwhile, or Esc: not called back). */
  function takeTyped(v: EditorView, focus: boolean) {
    const m = mod;
    if (!m) return;
    const { had, left, steps, back } = ahead.take(() => v.focus());
    if (left) focus = false;
    const a = document.activeElement;
    if (!had && focus && (!a || a === document.body || !a.closest("input, textarea, [contenteditable], [role=dialog], [role=menu]"))) v.focus();
    if (!steps.length) return;
    // (Its words are typed at its place: the page isn't put back where it was over them.)
    placings++;
    onPlacing?.(false);
    const away = !v.hasFocus();
    startSpell(v);
    m.typeIn(v, steps, {
      press: (k) => !v.dom.dispatchEvent(new KeyboardEvent("keydown", { key: k.key, shiftKey: !!k.shift, ctrlKey: !!k.ctrl, cancelable: true })),
      paste: (p) => {
        const d = new DataTransfer();
        if (p.text) d.setData("text/plain", p.text);
        if (p.html) d.setData("text/html", p.html);
        for (const f of p.files) d.items.add(f);
        v.dom.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, cancelable: true }));
      },
    });
    if (back) {
      const { $head: caret } = v.state.selection;
      v.dispatch(v.state.tr.setSelection(m.TextSelection.create(v.state.doc, Math.max(caret.start(), caret.pos - back))));
    }
    if (!away) return;
    void endSpell(v);
    onLeave();
  }
  function caretToEnd(v: EditorView) {
    const tr = mod?.afterLastWords(v.state);
    if (tr) v.dispatch(tr.scrollIntoView());
  }
  /** Asked while it shows: the caret after its last words, to go on writing. */
  export async function toEnd(): Promise<void> {
    if (readOnly) return;
    placings++;
    onPlacing?.(false);
    const v = view ?? (await open(undefined, true));
    if (!v || gone) return;
    caretToEnd(v);
    v.focus();
  }

  // ---- The editor, once the page has slid in ----
  $effect(() => {
    if (!settled || !host || still) return;
    untrack(() => void open(undefined, !readOnly && (empty || !!block || end || !!opensAt || ahead.isFor(whose()))));
  });
  $effect(() => {
    // (Taken now: a prop isn't read once the writing is gone.)
    const end = untrack(() => onSpellEnd);
    return () => {
      if (view?.hasFocus()) leftAt();
      gone = true;
      const v = view;
      if (!v) return;
      void endSpell(v, end);
      v.destroy();
    };
  });

  /** The editor over the still page (once): `at`, where a click landed (the caret goes there). */
  function open(at?: { x: number; y: number }, focus = false): Promise<EditorView | null> {
    if (view) {
      // (Come back to before it had gone, its editor still there: what was typed on the way is for it.)
      if (!readOnly && ahead.isFor(whose())) takeTyped(view, true);
      else if (focus) view.focus();
      return Promise.resolve(view);
    }
    const of = whose();
    opening ??= (onWrite ? onWrite().then((yes) => (yes ? loadEditor() : null)) : loadEditor())
      .then(async (m) => {
        // (A word being composed is finished where it is typed: the keyboard moved, it would be cut.)
        if (m && ahead.isFor(of)) await ahead.quiet();
        return m;
      })
      .then((m) => {
        if (!m) opening = null;
        // (No editor after all: what was typed for it isn't lost with it.)
        if (!m || gone || !host || (onWrite && onMine && !onMine())) return ((opening = null), void ahead.leave(of), null);
        mod = m;
        const typed = !readOnly && ahead.isFor(of);
        wipeAhead();
        // (Where the page is as the editor takes it over: it stays there, its words drawn again.)
        const s = scroller();
        const shown = wanted ?? block ?? undefined;
        const kept = s && !shown && !at ? placeOf(s, host) : null;
        const v = m.openEditor(host, current, {
          at,
          focus: (focus || !!at) && !typed,
          readOnly,
          here: true,
          block: shown,
          onChange: (v, again) => {
            if (drawing) return;
            touched = true;
            // (Told in the same moment to `onAt`: a key was typed, the caret didn't just move. An Undo
            // types nothing: the link taken back doesn't open its list again.)
            wrote = !again;
            queueMicrotask(() => (wrote = false));
            linksSeen();
            empty = v.state.doc.childCount === 1 && v.state.doc.firstChild?.type.name === "paragraph" && !v.state.doc.firstChild.content.size;
            onChange();
          },
          onSelection: () => soon(),
          onEscape: escape,
          onLink: () => {
            if (!view || view.state.selection.empty) return;
            askLink = true;
            soon();
          },
          onSlash: (_v, q) => {
            slash = q;
            slashAt = 0;
            soon();
          },
          onAt: (_v, q) => {
            // (A list comes as a name is typed, never as the caret passes by one: the arrows go on
            // moving it. Closed by Esc, it stays so until another "@".)
            if (!q || q.from !== atShut) atShut = -1;
            atWords = q && wrote && q.from !== atShut ? q : null;
            atPick = 0;
            soon();
          },
          onThing: (to) => void followThing(to),
          onFiles: pasteFiles,
          onOpen: opened,
        });
        view = v;
        linksSeen(true);
        if (!readOnly) void calmMoment(() => gone).then(() => gone || warmNames());
        if (s && kept && kept.top > 0) putBack(s, host, kept, 2);
        if (shown) bring(shown);
        if (aim) land(v, aim, !typed);
        else if (opensAt && !readOnly) {
          choose(v, opensAt);
          opensAt = null;
        }
        else if (end || (typed && !empty && !shown) || (typed && ahead.kept)) caretToEnd(v);
        aim = null;
        if (v.hasFocus()) startSpell(v);
        const came = () => startSpell(v);
        const went = () => {
          leftAt();
          // (Taken off the page with the keyboard in it, the browser says so in the middle of that: the
          // spell ends with the writing, right after. Nothing may change here. Audit 2, D9.)
          if ($effect.tracking()) return;
          void endSpell(v);
          onLeave();
          soon();
        };
        v.dom.addEventListener("focus", came);
        v.dom.addEventListener("blur", went);
        unlisten = () => {
          v.dom.removeEventListener("focus", came);
          v.dom.removeEventListener("blur", went);
        };
        if (typed) takeTyped(v, focus || !!at);
        soon();
        return v;
      })
      .catch(() => {
        opening = null;
        if (!gone && !view) onNoEditor?.();
        void ahead.leave(of);
        return null;
      });
    return opening;
  }

  /** Where one stops writing in it, for the next time. */
  function leftAt() {
    if (!view || readOnly) return;
    const { anchor, head } = view.state.selection;
    onCaret?.({ anchor, head });
  }
  /** The editor's own focus and blur listeners on the writing, taken off (`redraw`). */
  let unlisten: (() => void) | null = null;

  // ---- A language switch: the words drawn into the page follow it ----
  // (A tick's name, a toggle arrow's, "Made by a newer Dobo", file sizes are drawn with the page:
  // drawn again in the new language, the editor made again over the same words, the caret, the
  // keyboard and the place on the page as they were. Its own Undo starts again.)
  let langWas = untrack(() => i18n.lang);
  $effect(() => {
    const l = i18n.lang;
    untrack(() => {
      if (l === langWas) return;
      langWas = l;
      void redraw(l);
    });
  });
  async function redraw(lang: typeof langWas) {
    const h = host;
    if (!h || gone) return;
    configureWriting({ lang });
    const s = scroller();
    const v = view;
    if (!v || !mod) {
      const at = s ? placeOf(s, h) : null;
      drawAgain(h, render(current));
      lists();
      linksSeen(true);
      drawn = current;
      if (s && at && at.top > 0) putBack(s, h, at, 2);
      return;
    }
    const had = v.hasFocus();
    const { anchor, head } = v.state.selection;
    unlisten?.();
    unlisten = null;
    if (spelling) void endSpell(v);
    if (had) onLeave();
    current = drawn = mod.closeEditor(v);
    view = null;
    opening = null;
    const nv = await open(undefined, false);
    if (!nv || !mod || gone) return;
    choose(nv, { anchor, head });
    if (had) nv.focus();
  }
  /** The caret, or the words chosen, where they were. */
  function choose(v: EditorView, at: PageCaret) {
    if (!mod) return;
    const size = v.state.doc.content.size;
    try {
      v.dispatch(v.state.tr.setSelection(mod.TextSelection.between(v.state.doc.resolve(Math.min(at.anchor, size)), v.state.doc.resolve(Math.min(at.head, size)))).setMeta("addToHistory", false));
    } catch {
      // (Where it was can't be a caret now: wherever the editor puts it.)
    }
  }

  function startSpell(_v: EditorView) {
    inside = true;
    if (readOnly || spelling) return;
    spelling = true;
    onSpellStart();
  }
  function endSpell(_v: EditorView, end: () => Promise<string | null> = onSpellEnd): Promise<string | null> {
    inside = false;
    if (!spelling) return Promise.resolve(null);
    spelling = false;
    return end();
  }

  function escape() {
    if (slash) return void (slash = null);
    if (atWords && atCount) return shutAt();
    view?.dom.blur();
    onEscape();
  }

  // ---- What the page view asks of it ----

  /** What's on screen, as text (null: nothing written since it was read). */
  export function take(): string | null {
    // (Asked of the editor, not of `readOnly`: that may be the next writing's already. Audit 2, D7.)
    return touched && view && mod && view.editable ? JSON.stringify(mod.toJSON(view.state.doc)) : null;
  }
  /** Where one is writing (null: the keyboard isn't in it, nor on its way there). */
  export function caret(): PageCaret | null {
    if (readOnly) return null;
    if (!view) return ahead.isFor(whose()) ? (opensAt ?? { anchor: 1, head: 1 }) : null;
    const { anchor, head } = view.state.selection;
    return view.hasFocus() ? { anchor, head } : null;
  }
  /** The keyboard into it, where it was left. */
  export function enter(): void {
    void open(undefined, !readOnly);
  }
  /** The next time it is written in, or now: from there. */
  export function startAt(at: PageCaret): void {
    if (view) choose(view, at);
    else opensAt = at;
  }
  /** The keyboard out of it. */
  export function blur(): void {
    if (view?.hasFocus()) view.dom.blur();
  }

  /** Shows `text` instead: what's saved, after a refusal (`save` false), or the page put back by
   * the board's Undo or Redo of a spell (`save`: it is then saved). */
  export function replace(text: string, save: boolean) {
    let d: PageDoc;
    try {
      d = JSON.parse(text) as PageDoc;
    } catch {
      return;
    }
    current = drawn = d;
    empty = isEmpty(d);
    touched = save;
    if (view && mod) {
      // (Only what differs, the caret and the editor's own Undo kept; else made anew. No spell of
      // writing, and nothing to save by itself.)
      const next = mod.makeState(d);
      const tr = swapTo(view.state, next.doc);
      drawing = true;
      try {
        if (tr) view.dispatch(tr);
        else view.updateState(next);
      } finally {
        drawing = false;
      }
      soon();
    } else if (host) {
      drawAgain(host, render(d));
      lists();
    }
    linksSeen(true);
  }

  /** The editor given up, the page still again where it is, its words kept (`take` them first): another
   * view of it is to be written in. A click brings the editor back. */
  export function rest(): void {
    const v = view;
    if (!v || !mod || !host || gone) return;
    const s = scroller();
    const at = s ? placeOf(s, host) : null;
    unlisten?.();
    unlisten = null;
    if (spelling) void endSpell(v);
    inside = false;
    current = drawn = mod.closeEditor(v);
    view = null;
    opening = null;
    touched = false;
    slash = atWords = null;
    slashBox = atBox = plus = bar = card = menu = listBox = null;
    lists();
    linksSeen(true);
    if (s && at && at.top > 0) putBack(s, host, at, 2);
  }

  /** A Search hit in the page already showing (audit F6): its block shown as at an opening (its
   * toggles open, the caret at its start, scrolled to), the editor coming now if it isn't there. */
  export async function show(id: string): Promise<void> {
    placings++;
    onPlacing?.(false);
    if (view && mod) {
      mod.showBlock(view, id);
      if (!readOnly) view.focus();
      bring(id);
      return;
    }
    wanted = id;
    await open(undefined, !readOnly);
  }
  /** The block `id` brought into sight (the editor scrolls to its caret only when it has the
   * keyboard: a page to read never has). */
  function bring(id: string) {
    const el = [...(host?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].find((e) => e.dataset.id === id);
    const s = scroller();
    if (!el || !s) return;
    const sr = s.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top >= sr.top + 8 && r.bottom <= sr.bottom - 8) return;
    // (A third of the way down: the words before it show too.)
    s.scrollTop += r.top - sr.top - Math.max(16, Math.round(s.clientHeight / 3));
  }
  /** A block asked before the editor came (`show`): it opens on it. */
  let wanted: string | null = null;

  /** Files dropped at (x, y) (window px): pictures and files go into the writing there. */
  export async function dropFiles(paths: string[], x: number, y: number): Promise<void> {
    if (readOnly) return;
    const v = await open();
    if (!v || !mod) return;
    let at = dropPoint(v, x, y);
    for (const path of paths) {
      const put = await putPath(path, at);
      if (put === "gone") return;
      // (The next one goes under it: the caret is after what was just put in.)
      if (put) at = undefined;
    }
    view?.focus();
  }
  /** A file by its path (dropped, or chosen in the block menu) into the writing at `at` (else
   * under the caret's line): a picture kept as a picture, any other file copied in, Dobo asking
   * first over 100 MB (D8). Whether it went in ("gone": the writing went meanwhile). */
  async function putPath(path: string, at?: number): Promise<boolean | "gone"> {
    try {
      const name = path.split(/[\\/]/).pop() || path;
      if (IMAGE_EXT.test(path)) {
        const f = await store.backend.pagePictureFile(path);
        await knowPicture(f.name);
        if (gone || !mod) return "gone";
        place(mod.insertPicture({ pic: f.name, w: f.w, h: f.h }, at));
        return true;
      }
      const size = await store.backend.pageFileSize(path);
      let copy = true;
      if (size > BIG) {
        const sz = sizeWords(size);
        const said = await onAsk({ title: t("“{name}” is {size}", { name, size: sz }), body: t("A copy opens anywhere and is in your backups. A link takes no room."), yes: t("Keep a copy ({size})", { size: sz }), no: t("Link to it") });
        if (said == null) return false;
        copy = said;
      }
      if (gone || !mod) return "gone";
      if (copy) {
        const f = await store.backend.pageFileCopy(path);
        if (gone || !mod) return "gone";
        // (Where it came from is kept with it: "Link instead" links there, in any later run.)
        place(mod.insertFile({ file: f.name, name: f.filename || name, size: f.size, kind: f.kind, origin: path }, at));
      } else place(mod.insertFile({ file: null, path, name, size, kind: (name.split(".").pop() ?? "").toLowerCase() }, at));
      return true;
    } catch (e) {
      onNotice(IMAGE_EXT.test(path) ? t("Couldn’t keep this picture: {error}", { error: String(e) }) : t("Couldn’t keep this file: {error}", { error: String(e) }));
      return false;
    }
  }
  /** The block menu's "File": Windows' file picker (opened by Rust), then the file under the
   * caret's line, as a drop puts it. */
  async function chooseFile() {
    let path: string | null = null;
    try {
      path = await store.backend.pagePickFile();
    } catch (e) {
      onNotice(t("Couldn’t keep this file: {error}", { error: String(e) }));
    }
    if (gone) return;
    if (path) await putPath(path);
    if (!gone) view?.focus();
    soon();
  }
  /** Where a block dropped at (x, y) goes: between the blocks there, before the line under the
   * pointer when it's in that line's upper half, else after it (never splitting its words). */
  function dropPoint(v: EditorView, x: number, y: number): number | undefined {
    const hit = v.posAtCoords({ left: x, top: y });
    if (!hit) return undefined;
    const rp = v.state.doc.resolve(hit.pos);
    if (!rp.parent.isTextblock || rp.depth < 1) return hit.pos;
    const el = v.nodeDOM(rp.before()) as HTMLElement | null;
    const r = el?.getBoundingClientRect?.();
    const before = !!r && y < r.top + r.height / 2;
    // (Out to the page's own level when the line is inside a list, a quote or a toggle.)
    return before ? rp.before(1) : rp.after(1);
  }
  /** Over 100 MB, Dobo asks before copying (D8). */
  const BIG = 100 * 1024 * 1024;

  /** A picture or file put in by `cmd`; one that finds no place is said (it's kept, only not
   * shown: put the caret elsewhere and try again). */
  function place(cmd: import("prosemirror-state").Command) {
    const v = view;
    if (v && !cmd(v.state, v.dispatch)) onNotice(t("That can’t go here. Try another line."));
  }
  /** A link, opened outside Dobo; a refusal is said, never lost. */
  function openUrl(href: string) {
    store.backend.openUrl(href).catch((e) => onNotice(t("Couldn’t open the link: {error}", { error: String(e) })));
  }

  /** Pictures pasted (no words with them): kept by Rust, then put where the caret is. Other files
   * can't be read from the clipboard by name: they go in by a drop. */
  function pasteFiles(files: File[]): boolean {
    const pics = files.filter((f) => f.type.startsWith("image/"));
    if (!pics.length) {
      onNotice(t("Files go in by dropping them from File Explorer."));
      return true;
    }
    void (async () => {
      for (const f of pics) {
        try {
          const ext = (f.type.split("/")[1] ?? "png").replace("jpeg", "jpg").replace(/\+.*$/, "");
          const kept = await store.backend.pagePictureBytes(new Uint8Array(await f.arrayBuffer()), ext);
          await knowPicture(kept.name);
          if (gone || !mod) return;
          place(mod.insertPicture({ pic: kept.name, w: kept.w, h: kept.h }));
        } catch (e) {
          onNotice(t("Couldn’t keep this picture: {error}", { error: String(e) }));
        }
      }
    })();
    return true;
  }

  // ---- Clicks: before the editor, on links, on cards ----

  function press(e: PointerEvent) {
    pressing = true;
    const up = () => {
      pressing = false;
      soon();
      window.removeEventListener("pointerup", up, true);
    };
    window.addEventListener("pointerup", up, true);
    if (view || e.button !== 0 || readOnly) return;
    if ((e.target as Element).closest("a, .file, .bookmark, .box, .arrow, .thing[role=link]")) return;
    // (A list has its own clicks.)
    const list = (e.target as Element).closest<HTMLElement>(".list-block");
    if (list && drawnIn(list)) return;
    // (A click on the still page: the editor comes now, the caret where it was aimed. Aimed in the
    // still page's own words, read here, then found again in the editor's: its blocks, new, are
    // laid out only a frame later where they skip what's out of sight, so a point means nothing
    // in them yet.)
    e.preventDefault();
    // (What is typed from now on goes there, however long the editor takes.)
    const mine = (aim = aimAt(e.clientX, e.clientY));
    ahead.hold(whose(), onEscape);
    void open(undefined, true).then((v) => v && mine && aim === mine && land(v, mine));
  }
  /** Where the press was that asked for the editor: its caret goes there as it comes. */
  let aim: Aim | null = null;
  type Aim = { id: string; path: number[]; offset: number };
  /** Where (x, y) is in the still page: its block's id, the way down to the words, the place in them. */
  function aimAt(x: number, y: number): Aim | null {
    const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
    const c = d.caretPositionFromPoint?.(x, y);
    const r = c ? null : document.caretRangeFromPoint?.(x, y);
    const node = c?.offsetNode ?? r?.startContainer;
    const offset = c?.offset ?? r?.startOffset ?? 0;
    if (!node || !host?.contains(node)) return null;
    const el = (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest<HTMLElement>("[data-id]");
    if (!el || !host.contains(el)) return null;
    const path: number[] = [];
    for (let n: Node = node; n !== el; n = n.parentNode as Node) path.unshift([...(n.parentNode?.childNodes ?? [])].indexOf(n as ChildNode));
    return { id: el.dataset.id ?? "", path, offset };
  }
  /** The caret put there in the editor (the same elements as the still page: dom.ts), or at the
   * start of that block when its words can't be followed. */
  function land(v: EditorView, aim: Aim, focus = true) {
    if (!mod || gone) return;
    let n: Node | null = [...v.dom.querySelectorAll<HTMLElement>("[data-id]")].find((e) => e.dataset.id === aim.id) ?? null;
    for (const i of aim.path) n = n?.childNodes[i] ?? null;
    let pos = -1;
    try {
      if (n) pos = v.posAtDOM(n, aim.offset);
    } catch {
      pos = -1;
    }
    if (pos < 0) {
      const b = mod.posOfBlock(v.state, aim.id);
      if (b < 0) return;
      pos = b + 1;
    }
    v.dispatch(v.state.tr.setSelection(mod.TextSelection.near(v.state.doc.resolve(Math.min(pos, v.state.doc.content.size)))).setMeta("addToHistory", false));
    if (focus) v.focus();
  }
  /** A link in the writing never opens in Dobo's window: outside, when read only or with Ctrl. */
  function click(e: MouseEvent) {
    // (On a link to a thing, the editor follows it itself.)
    const to = view ? null : thingIn(e.target);
    if (to) {
      e.preventDefault();
      return void followThing(to);
    }
    const a = (e.target as Element).closest?.("a");
    if (!a || !host?.contains(a)) return;
    e.preventDefault();
    const editable = !!view && view.editable;
    const href = a.getAttribute("href");
    if (href && (!editable || e.ctrlKey || e.metaKey)) openUrl(href);
  }
  /** The thing the link at `el` names (null: no link there, or what it named is gone). */
  function thingIn(el: EventTarget | null): string | null {
    const a = (el as Element | null)?.closest?.<HTMLElement>(".thing[role=link]");
    return a && host?.contains(a) ? (a.dataset.to ?? null) : null;
  }
  /** A press on a card of the still page (or anything, read only): what a click does there. */
  function stillCard(e: MouseEvent) {
    if (view) return;
    const el = (e.target as Element).closest<HTMLElement>(".file, .bookmark");
    if (!el || !host?.contains(el)) return;
    e.preventDefault();
    if (el.classList.contains("bookmark")) {
      const href = el.dataset.href;
      if (href) openUrl(href);
    } else void openFile({ file: el.dataset.file ?? null, path: el.dataset.path ?? null, name: el.querySelector(".name")?.textContent ?? "" });
  }

  async function openFile(f: { file: string | null; path: string | null; name: string }) {
    try {
      if (f.file) await store.backend.pageFileOpen(f.file, f.name);
      else if (f.path) await openPath(f.path);
    } catch (e) {
      onNotice(String(e));
    }
  }
  /** A linked file, as a line's file card opens it: a share asks once per computer (FileCard). */
  async function openPath(path: string) {
    try {
      await store.backend.openPath(path);
    } catch (e) {
      const said = String(e);
      if (!said.startsWith("ask-host:")) throw e;
      const host = said.slice("ask-host:".length);
      const yes = await onAsk({ title: t("Files on {host} open from the network. Allow?", { host }), body: "", yes: t("Allow"), no: t("Not now") });
      if (!yes) return;
      const hosts = Array.isArray(store.settings.file_hosts) ? (store.settings.file_hosts as string[]) : [];
      if (!hosts.includes(host)) await store.setSetting("file_hosts", [...hosts, host]);
      await store.backend.openPath(path);
    }
  }

  /** A card clicked in the editor, or a link with Ctrl: its menu, or it opens (read only). */
  function opened(what: { kind: "file" | "bookmark" | "link"; pos: number; href?: string; attrs?: Record<string, unknown> }) {
    const a = what.attrs ?? {};
    if (what.kind === "link") return void (what.href && openUrl(what.href));
    if (!view?.editable) {
      if (what.kind === "bookmark") return void (what.href && openUrl(what.href));
      return void openFile({ file: (a.file as string) ?? null, path: (a.path as string) ?? null, name: String(a.name ?? "") });
    }
    const el = view.nodeDOM(what.pos) as HTMLElement | null;
    const id = String(a.id ?? "");
    const at = boxOf(el);
    if (!at) return;
    const remove = () => {
      const v = view;
      const p = v && mod ? mod.posOfBlock(v.state, id) : -1;
      const n = p >= 0 ? v?.state.doc.nodeAt(p) : null;
      if (v && n) v.dispatch(v.state.tr.delete(p, p + n.nodeSize));
    };
    let lines: MenuLine[];
    if (what.kind === "bookmark") {
      lines = [
        { label: t("Open the link"), act: () => void (what.href && openUrl(what.href)) },
        {
          label: t("Show as a link"),
          act: () => {
            const v = view;
            const p = v && mod ? mod.posOfBlock(v.state, id) : -1;
            if (v && mod && p >= 0) mod.fromBookmark(p)(v.state, v.dispatch);
          },
        },
        { label: t("Remove"), act: remove, apart: true },
      ];
    } else {
      const file = (a.file as string | null) ?? null;
      const name = String(a.name ?? "");
      const from = file && typeof a.origin === "string" && a.origin ? a.origin : undefined;
      lines = [{ label: t("Open"), act: () => void openFile({ file, path: (a.path as string) ?? null, name }) }];
      if (file) {
        lines.push({ label: t("Show the file"), act: () => void store.backend.pageFileShow(file).catch((e) => onNotice(String(e))) });
        lines.push({ label: t("Save a copy as…"), act: () => void store.backend.pageFileSaveAs(file, name).catch((e) => onNotice(String(e))) });
        if (from)
          lines.push({
            label: t("Link instead"),
            act: () => {
              const v = view;
              const p = v && mod ? mod.posOfBlock(v.state, id) : -1;
              if (v && mod && p >= 0) mod.setFileAt(p, { file: null, path: from })(v.state, v.dispatch);
            },
          });
      }
      lines.push({ label: t("Remove"), act: remove, apart: true });
    }
    menu = { at, lines, label: name(what.kind, a) };
  }
  const name = (kind: string, a: Record<string, unknown>) => String(kind === "file" ? (a.name ?? "") : (a.title || a.href || ""));

  /** An element's box in the writing's own (px), and the room in sight below. */
  function boxOf(el: Element | null | undefined) {
    if (!el || !wrap) return null;
    const w = wrap.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - w.left, y: r.bottom - w.top, above: r.top - w.top, room: seenBottom(w), seen: seenTop(w) };
  }
  /** The page's scroller (PageView's), round the writing. */
  const scroller = () => host?.closest<HTMLElement>(".page-scroll") ?? null;
  const seenBottom = (w: DOMRect) => (scroller()?.getBoundingClientRect().bottom ?? window.innerHeight) - w.top;
  const seenTop = (w: DOMRect) => (scroller()?.getBoundingClientRect().top ?? 0) - w.top;

  // ---- What shows round the caret: the "+", the block menu, the bar, "Show as a card" ----
  let menu = $state<{ at: { x: number; y: number; above: number; room: number; seen: number }; lines: MenuLine[]; label: string } | null>(null);
  let slash = $state<{ from: number; to: number; query: string } | null>(null);
  let slashAt = $state(0);
  let slashBox = $state<{ x: number; y: number; above: number; room: number; seen: number } | null>(null);
  let kinds = $derived(slash ? findKinds(slash.query, (l) => t(l.label)) : []);
  let currentKind = $state<MenuKind | null>(null);
  /** An "@" being typed: the list under it (AtMenu), its choice moved by the keys in the writing. */
  let atWords = $state<{ from: number; to: number; query: string } | null>(null);
  let atPick = $state(0);
  let atBox = $state<{ x: number; y: number; above: number; room: number; seen: number } | null>(null);
  /** Whose page it is, for what is linked from it: its note, or the board open while that board has
   * no note yet (`note` then only stands for it). */
  let here = $derived<Ref>(!store.noteById(note) && store.openPlace?.kind === "board" ? { place: store.openPlace.id } : { note });
  /** The page was just written in (not only the caret moved). */
  let wrote = false;
  /** Where the "@" is whose list was closed by Esc (-1: none). */
  let atShut = -1;
  let things = $derived<Linkable[]>(atWords ? findThings(atWords.query, 6, { not: here }) : []);
  /** None answers: the page that can be made of that name. */
  let toMake = $derived(atWords && !things.length ? nameToMake(atWords.query) : null);
  let atCount = $derived(things.length || (toMake ? 1 : 0));
  /** The line Enter takes. A page to make, its name more than a word: none until it is pointed at. */
  let atIndex = $derived(toMake && !toMake.sure && atPick === 0 ? -1 : things.length ? Math.min(atPick, things.length - 1) : 0);
  function shutAt() {
    atShut = atWords?.from ?? -1;
    atWords = null;
    soon();
  }
  /** One of them chosen: its link in the place of what was typed. */
  async function pickThing(l: Linkable) {
    const q = atWords;
    const of = whose();
    atWords = null;
    putThing(q, await store.addressOf(l.ref), l.look.name, of);
  }
  async function makePage() {
    const q = atWords;
    const of = whose();
    const name = toMake?.name;
    atWords = null;
    if (name) putThing(q, await makeThing(name, here), name, of);
  }
  /** (What was typed while its address was made stays after it, the caret too; its "@" words changed
   * meanwhile: they are left as they are.) */
  function putThing(q: typeof atWords, to: string | null, name: string, of: PageOf) {
    const v = view;
    const M = mod;
    if (!q || to == null || !M) return;
    // (The page left meanwhile: its link takes the words' place there all the same.)
    if (!v || gone)
      return void changePage(of, (d) => {
        const s = M.makeState(d);
        const at = M.wordsAt(s.doc, `@${q.query}`, q.from);
        let next: PageDoc | null = null;
        if (at) M.insertThing({ to, name }, at)(s, (tr) => (next = M.toJSON(tr.doc) as PageDoc));
        return next;
      });
    const { doc: d, selection } = v.state;
    if (q.to > d.content.size || d.textBetween(q.from, q.to, "\n", "\ufffc") !== `@${q.query}`) return;
    const head = selection.head;
    M.insertThing({ to, name }, q)(v.state, (tr) => v.dispatch(head > q.to ? tr.setSelection(M.TextSelection.create(tr.doc, tr.mapping.map(head))) : tr));
    v.focus();
  }
  let plus = $state<{ top: number; h: number } | null>(null);
  let bar = $state<{ x: number; top: number; bottom: number; seen: number; width: number } | null>(null);
  let marks = $state({ bold: false, italic: false, underline: false, colour: null as ColourName | null, link: null as string | null });
  let tick = $state<{ id: string; can: boolean } | null>(null);
  /** Ctrl+K: the bar opens on its link's field. */
  let askLink = $state(false);
  let card = $state<{ x: number; y: number; id: string; href: string } | null>(null);
  let fetching = $state(false);

  let frame = 0;
  /** Looked at once a frame, after the editor has drawn (never in the middle of a key). */
  function soon() {
    if (!frame) frame = requestAnimationFrame(look);
  }
  $effect(() => () => cancelAnimationFrame(frame));

  function look() {
    frame = 0;
    const v = view;
    if (!v || !mod || !wrap || gone) return;
    const s = v.state;
    const sel = s.selection;
    const focused = v.hasFocus();
    const w = wrap.getBoundingClientRect();
    const edit = v.editable;
    // The block menu, under the line with the "/".
    if (slash && edit) {
      const c = v.coordsAtPos(slash.from);
      slashBox = { x: Math.max(0, c.left - w.left - 8), y: c.bottom - w.top, above: c.top - w.top, room: seenBottom(w), seen: seenTop(w) };
      currentKind = mod.blockKindAt(s);
    } else slashBox = null;
    // The list of things, under the line with the "@".
    if (atWords && edit && focused && atCount) {
      const c = v.coordsAtPos(atWords.from);
      atBox = { x: Math.max(0, c.left - w.left - 8), y: c.bottom - w.top, above: c.top - w.top, room: seenBottom(w), seen: seenTop(w) };
    } else atBox = null;
    // The "+" beside an empty line, where the caret is.
    const p = sel.$from.parent;
    if (edit && focused && sel.empty && !slash && p.type.name === "paragraph" && !p.content.size) {
      const c = v.coordsAtPos(sel.from);
      plus = { top: c.top - w.top, h: c.bottom - c.top };
    } else plus = null;
    // The bar over selected words (not while they're being selected).
    const words = edit && focused && !sel.empty && sel instanceof mod.TextSelection && !pressing;
    if (words) {
      const a = v.coordsAtPos(sel.from);
      const b = v.coordsAtPos(sel.to);
      const top = Math.min(a.top, b.top);
      const left = a.top === b.top ? (a.left + b.right) / 2 : w.left + w.width / 2;
      bar = { x: left - w.left, top: top - w.top, bottom: Math.max(a.bottom, b.bottom) - w.top, seen: seenTop(w), width: w.width };
      marks = mod.marksAt(s);
      tick = tickOf(s);
    } else if (!inLinkField()) bar = null;
    // "Show as a card", at the end of a line holding only a link.
    const line = edit && focused && sel.empty && !slash ? mod.linkLine(s) : null;
    if (line) {
      const n = s.doc.nodeAt(line.pos);
      const end = v.coordsAtPos(line.pos + (n?.nodeSize ?? 2) - 1);
      card = { x: Math.min(w.width - 150, end.right - w.left + 12), y: end.top - w.top, id: String(n?.attrs.id ?? ""), href: line.href };
    } else if (!fetching) card = null;
  }
  const inLinkField = () => !!wrap && !!document.activeElement?.closest?.(".bar") && wrap.contains(document.activeElement);

  /** The tick the selection is in (both its ends), and whether it may become a task (D6). */
  function tickOf(s: import("prosemirror-state").EditorState): { id: string; can: boolean } | null {
    if (!mod) return null;
    const from = s.selection.$from;
    const to = s.selection.$to;
    for (let d = from.depth; d > 0; d--) {
      const n = from.node(d);
      if (n.type.name !== "tickItem") continue;
      if (to.depth < d || to.node(d) !== n) return null;
      const id = String(n.attrs.id ?? "");
      return { id, can: !!id && !!mod.takeTick(s, id) };
    }
    return null;
  }

  // ---- The block menu: picked by the keys in the writing ----
  function keys(e: KeyboardEvent) {
    if (atWords && atBox && atCount && view && !composing(e)) return atKeys(e);
    // (On a page only to read, the keyboard on a link.)
    const to = e.key === "Enter" && !view?.editable && !composing(e) ? thingIn(e.target) : null;
    if (to) {
      e.preventDefault();
      e.stopPropagation();
      return void followThing(to);
    }
    if (!slash || !view || composing(e)) return;
    const n = kinds.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!n) return;
      e.preventDefault();
      e.stopPropagation();
      slashAt = (slashAt + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
    } else if ((e.key === "Enter" || e.key === "Tab") && n && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      pick(kinds[Math.min(slashAt, n - 1)].kind);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      slash = null;
      soon();
    }
  }
  /** The same keys on the list under an "@": only those it has a use for; with Shift, Ctrl or Alt,
   * the writing's. */
  function atKeys(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const n = things.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (n) atPick = (atIndex + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      else if (atIndex < 0 && e.key === "ArrowDown") atPick = 1;
      else if (atIndex < 0) return;
    } else if (e.key === "Enter" || e.key === "Tab") {
      if (atIndex < 0) return;
      if (n) void pickThing(things[atIndex]);
      else void makePage();
    } else if (e.key === "Escape") shutAt();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  let pictureInput = $state<HTMLInputElement>();
  /** "List" chosen: where its question opens (a list of what? ListPick), under the caret's line. */
  let listBox = $state<{ x: number; y: number; above: number; room: number; seen: number } | null>(null);
  function askList() {
    const v = view;
    if (!v || !wrap) return;
    const [w, c] = [wrap.getBoundingClientRect(), v.coordsAtPos(v.state.selection.from)];
    listBox = { x: Math.max(0, c.left - w.left - 8), y: c.bottom - w.top, above: c.top - w.top, room: seenBottom(w), seen: seenTop(w) };
  }
  /** A list of a kind's things or of a board's notes, where the caret is. */
  function putList(of: ListOf) {
    listBox = null;
    if (mod) place(mod.insertList({ of }));
    view?.focus();
  }
  function pick(kind: MenuKind) {
    const v = view;
    const q = slash;
    slash = null;
    if (!v || !mod) return;
    if (kind === "list") {
      if (q) v.dispatch(v.state.tr.delete(q.from, q.to));
      return askList();
    }
    if (kind === "picture" || kind === "file") {
      if (q) v.dispatch(v.state.tr.delete(q.from, q.to));
      if (kind === "picture") pictureInput?.click();
      else void chooseFile();
    } else mod.turnInto(kind, q ? { from: q.from, to: q.to } : undefined)(v.state, v.dispatch);
    v.focus();
    soon();
  }
  async function picturesChosen() {
    const files = [...(pictureInput?.files ?? [])];
    if (pictureInput) pictureInput.value = "";
    if (files.length) pasteFiles(files);
  }
  /** The "+": the "/" typed for you, so it is the same menu. */
  function plusMenu() {
    const v = view;
    if (!v) return;
    v.dispatch(v.state.tr.insertText("/"));
    v.focus();
  }

  // ---- The bar's buttons ----
  function mark(m: "bold" | "italic" | "underline") {
    const v = view;
    if (v && mod) mod.commands[m](v.state, v.dispatch);
    soon();
  }
  function colour(c: ColourName | null) {
    const v = view;
    if (v && mod) mod.setColour(c)(v.state, v.dispatch);
    soon();
  }
  function link(href: string | null) {
    const v = view;
    if (v && mod && !mod.setLink(href)(v.state, v.dispatch)) onNotice(t("Paste or type a web address"));
  }
  /** Asked by a bar of another's (over a note written in on a Wall): the same as from the keys or the
   * menus. A link, with no words selected: on the word at the caret. False: nothing to do it to. */
  export function run(what: "bold" | "italic" | "title" | "list" | "link"): boolean {
    const v = view;
    if (!v || !mod || readOnly) return false;
    v.focus();
    if (what === "link") {
      const { $from: at, empty } = v.state.selection;
      if (empty) {
        const line = at.parent.textBetween(0, at.parent.content.size, undefined, "\ufffc");
        let [a, b] = [at.parentOffset, at.parentOffset];
        while (a > 0 && /[^\s\ufffc]/.test(line[a - 1])) a--;
        while (b < line.length && /[^\s\ufffc]/.test(line[b])) b++;
        if (a === b) return false;
        v.dispatch(v.state.tr.setSelection(mod.TextSelection.create(v.state.doc, at.start() + a, at.start() + b)));
      }
      askLink = true;
      soon();
      return true;
    }
    const c = mod.commands;
    const done = { bold: c.bold, italic: c.italic, title: c.h2, list: c.bullet }[what](v.state, v.dispatch);
    soon();
    return done;
  }

  /** "Make it a task" (D6): the task is made first, then the tick leaves the writing, so a stop
   * between the two doubles it, never loses it. */
  async function makeTask() {
    const v = view;
    const tk = tick;
    if (!v || !mod || !tk?.can) return;
    const first = mod.takeTick(v.state, tk.id);
    if (!first) return;
    // (The spell so far is its own step first; then the task is made, then the tick leaves, as
    // one step of the store's: "Made a task from the writing".)
    const wasIn = spelling;
    const saved = await endSpell(v);
    const before = saved ?? JSON.stringify(mod.toJSON(v.state.doc));
    const now0 = view;
    const again = now0 && mod ? mod.takeTick(now0.state, tk.id) : null;
    if (!again || !mod) return;
    const after = JSON.stringify(mod.toJSON(again.tr.doc));
    await store.makeItTask(note, wordsBefore(first.text, first.thing), {
      before,
      after,
      // (What it links to goes with it, as the task's own link.)
      thing: first.thing,
      take: async () => {
        const now = view;
        const take = now && mod ? mod.takeTick(now.state, tk.id) : null;
        if (now && take) now.dispatch(take.tr);
        await onSaveNow();
      },
    });
    if (wasIn && view?.hasFocus()) startSpell(view);
    soon();
  }

  /** "Show as a card" (D9): only this click fetches the page's title and picture. */
  async function toCard() {
    const c = card;
    if (!c || fetching) return;
    fetching = true;
    try {
      const info = await store.backend.pageBookmark(c.href);
      if (info.pic) await knowPicture(info.pic);
      const v = view;
      const p = v && mod ? mod.posOfBlock(v.state, c.id) : -1;
      if (v && mod && p >= 0) mod.toBookmark(p, info)(v.state, v.dispatch);
    } catch {
      onNotice(t("Couldn’t reach that page."));
    } finally {
      fetching = false;
      card = null;
      soon();
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the writing is the editor's: a textbox once it's there) -->
<div class="page-writing" class:empty={empty && !shows && !readOnly} class:inside data-spot={spot} bind:this={wrap} style:--ph={JSON.stringify(t("Write here…"))} onkeydowncapture={keys}>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="writing ProseMirror" bind:this={host} onpointerdown={press} onclick={click} onmousedowncapture={stillCard} onauxclick={(e) => (e.target as Element).closest?.("a") && e.preventDefault()}></div>

  {#if plus && !readOnly}
    <button class="plus" style:top="{plus.top + plus.h / 2}px" aria-label={t("Add a block")} data-tip={t("Add a block")} data-tip-keys="/" onmousedown={(e) => e.preventDefault()} onclick={plusMenu} transition:fadeQuick={{ duration: 120 }}><Icon name="plus" size={15} stroke={2} /></button>
  {/if}
  {#if slash && slashBox}
    <BlockMenu at={slashBox} lines={kinds} index={Math.min(slashAt, Math.max(0, kinds.length - 1))} current={currentKind} onPick={pick} onHover={(i) => (slashAt = i)} />
  {/if}
  {#if atWords && atBox}
    <AtMenu at={atBox} lines={things} make={toMake?.name ?? null} makeWhere={toMake ? makesWhere(here) : ""} index={atIndex} onPick={(l) => void pickThing(l)} onMake={() => void makePage()} onHover={(i) => (atPick = things.length ? i : 1)} />
  {/if}
  {#if bar}
    <SelectionBar at={bar} {marks} tick={tick ? { can: tick.can } : null} {askLink} onAsked={() => (askLink = false)} onMark={mark} onColour={colour} onLink={link} onOpenLink={openUrl} onTask={() => void makeTask()} onDone={() => (view?.focus(), soon())} />
  {/if}
  {#if card}
    <button class="as-card" style:left="{card.x}px" style:top="{card.y}px" disabled={fetching} onmousedown={(e) => e.preventDefault()} onclick={() => void toCard()} transition:fadeQuick={{ duration: 140 }}>{fetching ? t("Getting its title…") : t("Show as a card")}</button>
  {/if}
  {#if listBox}
    <ListPick at={listBox} {here} onPick={putList} onClose={(byKey) => ((listBox = null), byKey && view?.focus())} />
  {/if}
  {#if menu}
    <PageMenu at={menu.at} lines={menu.lines} label={menu.label} onClose={(byKey) => ((menu = null), byKey && view?.focus())} />
  {/if}
  <input class="pick" type="file" accept="image/*" multiple tabindex="-1" aria-hidden="true" bind:this={pictureInput} onchange={picturesChosen} />
</div>

<style>
  .page-writing {
    position: relative;
    min-height: 120px;
  }
  /* (The page's first and only line, empty: "Write here…", the caret before it. Only to read: nothing.) */
  .page-writing.empty :global(.writing > p:only-child::before) {
    content: var(--ph);
    float: left;
    height: 0;
    color: var(--muted);
    pointer-events: none;
  }
  .writing {
    min-height: 120px;
    padding-bottom: 40px;
  }
  /* Lists skip their layout out of sight too, as PageView's other blocks do (a long page opens in
     what's in sight). page.css gives the words and lists that end one no margin of their own, so
     every block stays where it was. Not a list numbered from elsewhere or past 98 lines (its
     numbers would reach past its box), nor one more than four deep, nor one ending in a picture,
     a file, a quote, a toggle, a heading or a line (their own margin would stay inside it). */
  .writing
    > :global(
      :is(ul, ol:not([start])):not(
          .here,
          :has(
            > li:nth-child(99),
            li li li li li,
            > li:last-child > :last-child:not(p, ul, ol, .in),
            > li:last-child > :is(ul, ol):last-child > li:last-child > :last-child:not(p, ul, ol, .in),
            > li:last-child > :is(ul, ol):last-child > li:last-child > :is(ul, ol):last-child > li:last-child > :last-child:not(p, ul, ol, .in),
            > li:last-child > :is(ul, ol):last-child > li:last-child > :is(ul, ol):last-child > li:last-child > :is(ul, ol):last-child > li:last-child > :last-child:not(p, ul, ol, .in)
          )
        )
    ) {
    content-visibility: auto;
    contain-intrinsic-size: auto 26px;
  }
  .plus {
    position: absolute;
    left: calc(-1 * var(--plus-room, 30px));
    /* (Docked, smaller: in the 20 px of paper before the words, clear of their first letter.) */
    width: var(--plus-size, 22px);
    height: var(--plus-size, 22px);
    margin-top: calc(var(--plus-size, 22px) / -2);
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }
  .plus:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .as-card {
    position: absolute;
    height: 24px;
    margin-top: 1px;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--card);
    color: var(--soft);
    font: inherit;
    font-size: var(--t-sm);
    font-weight: 500;
    white-space: nowrap;
    box-shadow: var(--card-shadow);
    cursor: pointer;
  }
  .as-card:hover:not(:disabled) {
    color: var(--ink);
    border-color: color-mix(in srgb, var(--ink) 16%, var(--line));
  }
  .as-card:disabled {
    cursor: default;
    color: var(--muted);
  }
  .pick {
    position: absolute;
    width: 0;
    height: 0;
    opacity: 0;
    pointer-events: none;
  }
</style>
