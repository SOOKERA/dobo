// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// A lasting id on every block, new when a block is split or pasted (the trial's rule). It runs in
// the same step as the change, so Undo never stops on it.
import type { Node as PMNode } from "prosemirror-model";
import { Plugin, type EditorState, type Transaction } from "prosemirror-state";
import { ReplaceStep } from "prosemirror-transform";

export const newId = (): string =>
  "b" + Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");

type Raw = { attrs?: { id?: unknown } } | null | undefined;
const isRaw = (n: PMNode) => n.attrs.raw !== undefined;
const idOf = (n: PMNode): unknown => (isRaw(n) ? (n.attrs.raw as Raw)?.attrs?.id : n.attrs.id);

/** Typing inside one line can't add, copy or lose a block: skip the walk. */
function onlyText(tr: Transaction): boolean {
  return tr.steps.every((s, i) => {
    if (!(s instanceof ReplaceStep) || (s as unknown as { structure?: boolean }).structure) return false;
    const { slice } = s;
    if (slice.openStart || slice.openEnd) return false;
    if (slice.content.size && !slice.content.firstChild?.isInline) return false;
    const d = tr.docs[i];
    return d.resolve(s.from).sameParent(d.resolve(s.to));
  });
}

/** Fill missing ids and renew doubled ones. Two blocks with one id: the one standing where the old
 * block stood keeps it (so the text keeps its id when Enter is pressed at its end). */
export function fixIds(trs: readonly Transaction[], before: EditorState, state: EditorState): Transaction | null {
  type Seen = { n: PMNode; pos: number; id: unknown };
  const seen = new Map<unknown, Seen>(), twice: Seen[] = [];
  state.doc.descendants((n, pos) => {
    if (n.isInline) return false;
    const id = idOf(n);
    // An unknown block without an id stays as it came (it isn't ours to change).
    if (id == null ? !isRaw(n) : seen.has(id)) twice.push({ n, pos, id });
    else if (id != null) seen.set(id, { n, pos, id });
    return !n.inlineContent && !n.isAtom;
  });
  if (!twice.length) return null;
  const tr = state.tr;
  const dup = new Set(twice.filter((t) => t.id != null).map((t) => t.id)), home = new Map<unknown, number>();
  if (dup.size)
    before.doc.descendants((n, pos) => {
      if (n.isInline) return false;
      if (dup.has(idOf(n))) {
        let p = pos;
        for (const t of trs) p = t.mapping.map(p, 1);
        home.set(idOf(n), p);
      }
      return !n.inlineContent && !n.isAtom;
    });
  const renew: Seen[] = [];
  for (const t of twice) {
    const first = t.id != null ? seen.get(t.id) : undefined;
    if (first && home.get(t.id) === t.pos) {
      renew.push(first);
      seen.set(t.id, t);
    } else renew.push(t);
  }
  for (const { n, pos } of renew) {
    if (isRaw(n)) {
      const raw = n.attrs.raw as { attrs?: Record<string, unknown> };
      tr.setNodeAttribute(pos, "raw", { ...raw, attrs: { ...raw.attrs, id: newId() } });
    } else tr.setNodeAttribute(pos, "id", newId());
  }
  return tr.setStoredMarks(state.storedMarks);
}

export const ids = (): Plugin =>
  new Plugin({
    appendTransaction: (trs, before, state) => {
      if (trs.every((t) => !t.docChanged || onlyText(t))) return null;
      const tr = fixIds(trs, before, state);
      // A typed start's new list or toggle got its ids here: Backspace must still take the start back
      // (the rules' memory forgets on any change it didn't make).
      if (tr)
        for (const p of state.plugins)
          if ((p.spec as { isInputRules?: boolean }).isInputRules) {
            const m = trs[trs.length - 1].getMeta(p);
            if (m) tr.setMeta(p, m);
          }
      return tr;
    },
  });
