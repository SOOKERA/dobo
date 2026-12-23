// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The writing tool, its own file: loaded by import() (index.ts loadEditor) in a calm moment after
// the first paint, never before. It takes a still page (render.ts) over in place, so nothing moves,
// and gives it back still when it closes.
import { EditorState, NodeSelection, Selection, TextSelection, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import { DOMSerializer, Fragment, Slice, type DOMOutputSpec, type Node as PMNode } from "prosemirror-model";
import { history, undo, redo, closeHistory, isHistoryTransaction } from "prosemirror-history";
import { schema, N } from "./schema";
import { fromJSON, toJSON, isNewer } from "./json";
import { depth, shallow } from "./depth";
import { ids, fixIds, newId } from "./ids";
import { rules } from "./inputRules";
import { keys, split, back, del, tickOrFold } from "./keys";
import { tickById, tickHere, takeTick, toggleList, sinkItem, liftItem } from "./lists";
import { setOpen, reveal, toggleToggle } from "./toggles";
import { turnInto, blockKindAt, slashQuery, setHeading, setParagraph, toggleQuote, insertDivider } from "./kinds";
import { toggleBold, toggleItalic, toggleUnderline, setColour, setLink, marksAt } from "./marks";
import { insertBlock, wordsAt, insertThing, insertList, setListAt, atQuery, insertPicture, insertFile, setFileAt, linkLine, toBookmark, fromBookmark, appendAdded } from "./insert";
import { afterLastWords, typedOnto, typeIn } from "./typeIn";
import { tidy, textSlice, copyMarker, copiedFile, copiedThing, copiedList, copiedRaw } from "./paste";
import { safeHref, specs } from "./dom";
import { drawListIn, drawnIn, dropListIn, listPatch, listSaver, listText, restListIn } from "./pieces";
import { placeList, render } from "./render";
import { makeRoom, roundList } from "./roundList";
import { setup } from "./setup";
import type { PageDoc } from "./types";

export interface OpenOptions {
  /** Where the click that opened it landed: the caret goes there (D3). */
  at?: { x: number; y: number };
  /** A block to show (a search hit): its toggles open, the caret at its start. */
  block?: string;
  /** A newer page, an archived or trashed note: read, never written (D10, D14). */
  readOnly?: boolean;
  /** Take the keyboard at once (default yes). */
  focus?: boolean;
  /** The page's block that holds the caret carries the class "here" (B3: a block that skips its
   * layout out of sight never skips this one, not even in the frame it is made in, when a key
   * typed into it would land before what was typed). */
  here?: boolean;
  /** The page changed (B3 saves at the next 400 ms pause). Never called on a read-only page. `again`: by
   * its own Undo or Redo, not by what was typed. */
  onChange?: (view: EditorView, again: boolean) => void;
  /** The selection moved (the small bar over selected words). */
  onSelection?: (view: EditorView) => void;
  onEscape?: () => void;
  /** Ctrl+K: ask for the address, then setLink. */
  onLink?: (view: EditorView) => void;
  /** "/" at the start of an empty line: the block menu, with what's typed after it; null closes it. */
  onSlash?: (view: EditorView, q: { from: number; to: number; query: string } | null) => void;
  /** "@" and a name being typed (a link to a page or a board): the list of them; null closes it. */
  onAt?: (view: EditorView, q: { from: number; to: number; query: string } | null) => void;
  /** A link to a thing followed: clicked, or Enter on it once chosen. */
  onThing?: (to: string, view: EditorView) => void;
  /** Pictures or files pasted (no words with them): Rust stores them, then insertPicture/insertFile.
   * Return false to let the paste go on as words. */
  onFiles?: (files: File[], view: EditorView) => boolean;
  /** A click on a file card, a bookmark, or Ctrl+click on a web link. */
  onOpen?: (what: { kind: "file" | "bookmark" | "link"; pos: number; href?: string; attrs?: Record<string, unknown> }) => void;
}

/** The editor's state for a saved page: an old or odd page gets its missing ids once, out of Undo. */
export function makeState(json: unknown, hooks: Pick<OpenOptions, "onEscape"> & { onLink?: () => void } = {}): EditorState {
  const state = EditorState.create({
    doc: fromJSON(json),
    plugins: [depth(), roundList(), rules(), ...keys(hooks), history({ newGroupDelay: 500 }), ids()],
  });
  const tr = fixIds([], state, state);
  return tr ? state.apply(tr.setMeta("addToHistory", false)) : state;
}

/** What Dobo copies carries its mark once, so a paste knows its own pictures and files; it carries
 * no local path and no address of a thing (paste.ts `copiedFile`, `copiedThing`, `copiedList`). */
function serializer(): DOMSerializer {
  const base = DOMSerializer.fromSchema(schema);
  const s = new DOMSerializer(
    {
      ...base.nodes,
      file: (n) => copiedFile(n.attrs) as DOMOutputSpec,
      thing: (n) => copiedThing(n.attrs) as DOMOutputSpec,
      list: (n) => copiedList(n.attrs) as DOMOutputSpec,
      unknownBlock: (n) => copiedRaw("unknownBlock", n.attrs.raw) as DOMOutputSpec,
      unknownInline: (n) => copiedRaw("unknownInline", n.attrs.raw) as DOMOutputSpec,
    },
    base.marks,
  );
  const plain = s.serializeFragment.bind(s);
  s.serializeFragment = (frag, options = {}, target) => {
    const out = plain(frag, options, target);
    // (the whole copy only: ProseMirror calls this again for each block's inside, with a target)
    if (!target) out.appendChild(copyMarker((options.document ?? document) as Document));
    return out;
  };
  return s;
}

const plainText = (slice: Slice) =>
  slice.content.textBetween(0, slice.content.size, "\n", (n) => (n.type === N.tickItem ? "" : n.type === N.list ? listText(n.attrs) : (n.type.spec.leafText?.(n) ?? "")));

/** The page's block the caret is in, marked "here" (a box chosen: the block holding it). */
export function hereDeco(state: EditorState): DecorationSet | null {
  const sel = state.selection, $p = sel instanceof NodeSelection ? sel.$from : sel.$head, i = $p.index(0), n = state.doc.maybeChild(i);
  if (!n) return null;
  const from = $p.posAtIndex(i, 0);
  return DecorationSet.create(state.doc, [Decoration.node(from, from + n.nodeSize, { class: "here" })]);
}

/** Takes over a still page in place (its host already holds render(json) and the class
 * "writing ProseMirror"). Returns the view; closeEditor gives the page back. */
export function openEditor(host: HTMLElement, json: unknown, opts: OpenOptions = {}): EditorView {
  const readOnly = !!opts.readOnly || isNewer(json);
  let lastSlash: string | null = null, lastAt: string | null = null;
  // (A list drawn in the still page is kept, its element and all: the editor takes it as it is.)
  const still = new Map([...host.querySelectorAll<HTMLElement>(".list-block[data-id]")].map((e) => [e.dataset.id as string, e]));
  const view: EditorView = new EditorView(
    { mount: host },
    {
      state: makeState(json, { onEscape: opts.onEscape, onLink: () => opts.onLink?.(view) }),
      editable: () => !readOnly,
      decorations: opts.here ? hereDeco : undefined,
      nodeViews: { thing: thingView, list: listView(still, readOnly) },
      // Enter on a link once chosen follows it; on a list drawn, the keyboard goes into it.
      handleKeyDown: (v, e) => {
        const s = v.state.selection;
        if (e.key !== "Enter" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !(s instanceof NodeSelection)) return false;
        if (s.node.type === N.thing && opts.onThing) {
          opts.onThing(s.node.attrs.to as string, v);
          return true;
        }
        const list = s.node.type === N.list ? drawnIn(v.nodeDOM(s.from) as HTMLElement) : undefined;
        list?.enter?.();
        return !!list?.enter;
      },
      attributes: { role: "textbox", "aria-multiline": "true", "aria-label": setup.t("Page text"), spellcheck: "true" },
      transformPastedHTML: tidy,
      transformPasted: (slice, v) => shallow(slice, v.state.selection.$from.depth),
      clipboardTextParser: (text, _ctx, plain) =>
        plain ? new Slice(Fragment.from(text.split(/\r?\n/).map((l) => N.paragraph.create(null, l ? schema.text(l) : null))), 1, 1) : textSlice(text),
      clipboardTextSerializer: plainText,
      clipboardSerializer: serializer(),
      handlePaste: (v, e) => {
        makeRoom(v); // (with a list chosen: under it)
        const files = [...(e.clipboardData?.files ?? [])];
        if (!files.length || e.clipboardData?.getData("text/plain").trim() || !opts.onFiles) return false;
        if (!opts.onFiles(files, v)) return false;
        e.preventDefault();
        return true;
      },
      handleClickOn: (v, _pos, node, nodePos, e, direct) => {
        if (!direct || e.button) return false;
        if (node.type === N.file || node.type === N.bookmark) {
          opts.onOpen?.({ kind: node.type === N.file ? "file" : "bookmark", pos: nodePos, href: safeHref(node.attrs.href) ?? undefined, attrs: { ...node.attrs } });
          return !!opts.onOpen;
        }
        if (node.type === N.thing && opts.onThing) {
          opts.onThing(node.attrs.to as string, v);
          return true;
        }
        return false;
      },
      handleClick: (v, pos, e) => {
        if (!(e.ctrlKey || e.metaKey) || !opts.onOpen) return false;
        const link = v.state.doc.resolve(pos).marks().find((m) => m.type.name === "link");
        const href = link ? safeHref(link.attrs.href) : null; // (its scheme in small letters, as Rust opens it)
        if (!href) return false;
        opts.onOpen({ kind: "link", pos, href });
        return true;
      },
      dispatchTransaction(tr: Transaction) {
        const before = view.state, next = view.state.applyTransaction(tr);
        view.updateState(next.state);
        if (!readOnly && next.transactions.some((t) => t.docChanged)) opts.onChange?.(view, isHistoryTransaction(tr));
        if (!before.selection.eq(view.state.selection) || before.doc !== view.state.doc) {
          opts.onSelection?.(view);
          if (opts.onSlash) {
            const q = slashQuery(view.state), k = q ? `${q.from}:${q.query}` : null;
            if (k !== lastSlash) {
              lastSlash = k;
              opts.onSlash(view, q);
            }
          }
          if (opts.onAt) {
            const q = atQuery(view.state), k = q ? `${q.from}:${q.query}` : null;
            if (k !== lastAt) {
              lastAt = k;
              opts.onAt(view, q);
            }
          }
        }
      },
      handleDOMEvents: {
        paste: (v, e) => {
          if (v.composing) {
            e.preventDefault(); // else the browser pastes by itself
            return true;
          }
          return false;
        },
        mousedown: (v, e) => {
          const t = e.target as HTMLElement | null;
          if (e.button) return false;
          const box = t?.closest?.(".box"), arrow = t?.closest?.(".toggle > .arrow");
          if (box && v.dom.contains(box) && v.editable) {
            e.preventDefault();
            const id = (box.parentElement as HTMLElement).dataset.id;
            return !!id && tickById(id)(v.state, v.dispatch);
          }
          if (arrow && v.dom.contains(arrow)) {
            e.preventDefault();
            const id = (arrow.parentElement as HTMLElement).dataset.id;
            const pos = id ? posOfBlock(v.state, id) : -1;
            const n = pos >= 0 ? v.state.doc.nodeAt(pos) : null;
            const tr = n ? setOpen(v.state, pos, n.attrs.open === false) : null;
            if (tr) v.dispatch(tr);
            return true;
          }
          return false;
        },
        // Tauri takes dropped files (filedrop.svelte.ts routes them to page.drop); words aren't dragged (TECH).
        dragstart: (_v, e) => {
          e.preventDefault();
          return true;
        },
        drop: (_v, e) => {
          e.preventDefault();
          return true;
        },
      },
    },
  );
  if (opts.block) showBlock(view, opts.block);
  else if (opts.at) {
    const hit = view.posAtCoords({ left: opts.at.x, top: opts.at.y });
    if (hit) view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(hit.pos))).setMeta("addToHistory", false));
  }
  if (opts.focus !== false) view.focus();
  return view;
}

/** A link to a thing: what it shows may change without the page changing (a rename), so the editor
 * leaves its inside alone (render.ts `refreshPieces`). */
const thingView = (node: PMNode) => ({
  dom: DOMSerializer.renderSpec(document, specs.thing(node.attrs) as DOMOutputSpec).dom as HTMLElement,
  update: (n: PMNode) => n.type === N.thing && n.attrs.to === node.attrs.to && n.attrs.name === node.attrs.name,
  ignoreMutation: () => true,
});

/** The editors being closed: their lists stay drawn, for the still page that follows. */
const closing = new WeakSet<EditorView>();

/** A list: its own code draws in it (setup.ts `drawList`) and has the keys and clicks inside; until
 * then, the quiet place. `still`: the still page's elements, taken as they are. */
const listView = (still: Map<string, HTMLElement>, readOnly: boolean) => (node: PMNode, view: EditorView, getPos: () => number | undefined) => {
  const id = node.attrs.id as string, had = still.get(id);
  still.delete(id);
  const dom = had ?? (DOMSerializer.renderSpec(document, specs.list(node.attrs) as DOMOutputSpec).dom as HTMLElement);
  const tools = {
    readOnly,
    set: (p: Parameters<typeof setListAt>[1]) => {
      const save = readOnly ? undefined : listSaver(view.dom as HTMLElement);
      if (save) return !!listPatch(p) && (save(id, p), true);
      const pos = getPos();
      return !readOnly && pos !== undefined && setListAt(pos, p)(view.state, view.dispatch);
    },
    leave: () => {
      // (Only to read, the words can't have the keyboard: it is let go, and Esc again is the page's.)
      if (!view.editable) return dom.contains(document.activeElement) && (document.activeElement as HTMLElement).blur();
      const pos = getPos();
      if (pos !== undefined) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
      view.focus();
    },
  };
  const { x: _x, ...first } = node.attrs;
  drawListIn(dom, first, tools);
  return {
    dom,
    update: (n: PMNode) => {
      if (n.type !== N.list || n.attrs.id !== id) return false;
      const { x: _, ...a } = n.attrs;
      if (!drawListIn(dom, a, tools)) placeList(dom, a);
      return true;
    },
    stopEvent: (e: Event) => !!drawnIn(dom) && e.target !== dom,
    ignoreMutation: () => true,
    destroy: () => {
      if (closing.has(view)) restListIn(dom);
      else dropListIn(dom);
    },
  };
};

/** The page as saved, the editor gone, the still page back in the same host. */
export function closeEditor(view: EditorView): PageDoc {
  const json = toJSON(view.state.doc), host = view.dom as HTMLElement, cls = host.className;
  const lists = [...host.querySelectorAll<HTMLElement>(".list-block[data-id]")].filter((e) => drawnIn(e));
  closing.add(view);
  view.destroy();
  for (const a of ["contenteditable", "translate", "role", "aria-multiline", "aria-label", "spellcheck"]) host.removeAttribute(a);
  host.className = cls
    .split(/\s+/)
    .filter((c) => c && !c.startsWith("ProseMirror-"))
    .join(" ");
  host.innerHTML = render(json);
  if (lists.length) {
    const places = new Map([...host.querySelectorAll<HTMLElement>(".list-block[data-id]")].map((e) => [e.dataset.id, e]));
    for (const l of lists) {
      l.classList.remove("here", "ProseMirror-selectednode");
      places.get(l.dataset.id)?.replaceWith(l);
    }
  }
  return json;
}

/** Where the block with this id stands, or -1. */
export function posOfBlock(state: EditorState, id: string): number {
  let pos = -1;
  state.doc.descendants((n, p) => {
    if (pos >= 0 || n.isInline) return false;
    if (n.attrs.id === id) pos = p;
    return pos < 0;
  });
  return pos;
}

/** Show a block (a search hit, D10): its toggles open, the caret at its start, scrolled to. */
export function showBlock(view: EditorView, id: string): boolean {
  const { tr, pos } = reveal(view.state, id);
  if (pos < 0) return false;
  tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** The commands the bar, the block menu and B3's buttons run. */
export const commands = {
  split,
  back,
  del,
  /** Ctrl+Enter: a toggle's first line folds or unfolds, a tick ticks. */
  tickOrFold,
  undo,
  redo,
  bold: toggleBold,
  italic: toggleItalic,
  underline: toggleUnderline,
  tick: tickHere,
  sink: sinkItem,
  lift: liftItem,
  bullet: toggleList(N.bulletList),
  numbers: toggleList(N.orderedList),
  ticks: toggleList(N.tickList),
  quote: toggleQuote,
  toggle: toggleToggle(0),
  h1: setHeading(1),
  h2: setHeading(2),
  h3: setHeading(3),
  text: setParagraph,
  divider: insertDivider,
};

export {
  toJSON,
  fromJSON,
  isNewer,
  fixIds,
  newId,
  schema,
  N,
  TextSelection,
  Selection,
  EditorState,
  EditorView,
  closeHistory,
  tickById,
  takeTick,
  setOpen,
  reveal,
  turnInto,
  blockKindAt,
  slashQuery,
  setColour,
  setLink,
  marksAt,
  insertBlock,
  insertThing,
  wordsAt,
  insertList,
  setListAt,
  atQuery,
  insertPicture,
  insertFile,
  setFileAt,
  linkLine,
  toBookmark,
  fromBookmark,
  appendAdded,
  afterLastWords,
  typedOnto,
  typeIn,
  tidy,
  textSlice,
};
