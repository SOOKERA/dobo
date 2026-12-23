// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// How deep a page goes: lists in lists, quotes in quotes, up to 20 levels of a list. Rust reads a
// page of 128 levels of JSON at most, and each level of a list takes 4: past that nothing on the
// page could be saved any more (audit before 1.7.0, D3). So a change that would go deeper isn't
// made (Tab on the 20th level does nothing), and what is pasted deeper keeps its words, its last
// levels brought up beside the ones they were in. A page already deeper stays as it is, and can
// still be written on.
import { Fragment, Slice, type Node as PMNode } from "prosemirror-model";
import { Plugin, type Transaction } from "prosemirror-state";
import { N } from "./schema";

/** The deepest a line may be (a list and its item are 2, the line in it 1 more). */
export const DEEPEST = 20 * 2 + 1;

/** How many levels `n` is: 1 for a line or a box, 3 for a list of one level. */
function height(n: PMNode): number {
  if (n.isLeaf || n.inlineContent) return 1;
  let most = 0;
  n.forEach((c) => void (most = Math.max(most, height(c))));
  return most + 1;
}

/** Whether what `tr` changed goes past `DEEPEST`, and deeper than the page did. */
function tooDeep(tr: Transaction): boolean {
  let past = false;
  tr.mapping.maps.forEach((map, i) => {
    const on = tr.mapping.slice(i + 1);
    map.forEach((_a, _b, from, to) => {
      if (past) return;
      const a = on.map(from, -1), b = Math.max(a, on.map(to, 1));
      // (nodesBetween starts at the page itself: a line of it is 1 deep.)
      const walk = (n: PMNode, at: number, deep: number) =>
        n.forEach((c, off) => {
          const start = at + off, end = start + c.nodeSize;
          if (past || c.isInline || end < a || start > b) return;
          if (deep > DEEPEST) past = true;
          else if (!c.isLeaf && !c.inlineContent) walk(c, start + 1, deep + 1);
        });
      walk(tr.doc, 0, 1);
    });
  });
  return past && height(tr.doc) > height(tr.before);
}

export const depth = (): Plugin => new Plugin({ filterTransaction: (tr) => !tr.docChanged || !tooDeep(tr) });

const isList = (n: PMNode) => n.type === N.bulletList || n.type === N.orderedList || n.type === N.tickList;

/** `n` in pieces no more than `room` levels high, in the order its words have. */
function fit(n: PMNode, room: number): PMNode[] {
  if (height(n) <= room) return [n];
  const kids: PMNode[] = [];
  n.forEach((c) => void kids.push(c));
  // (No room to hold anything: what it holds, on its own. A list needs 3 levels: itself, an item,
  // its line; a quote or a toggle 2.)
  if (!isList(n)) {
    if (room < 2) return kids.flatMap((c) => fit(c, room));
    return [n.copy(Fragment.from(kids.flatMap((c) => fit(c, room - 1))))];
  }
  if (room < 3) return kids.flatMap((item) => fit(N.blockquote.create(null, item.content), 1));
  return [n.copy(Fragment.from(kids.flatMap((item) => fitItem(item, room - 1))))];
}

/** A list's item in items no more than `room` levels high: what is too deep in it becomes items
 * after it. */
function fitItem(item: PMNode, room: number): PMNode[] {
  const out: PMNode[] = [];
  let held: PMNode[] = [];
  let whole = true;
  // (Only the first piece is the item itself, its tick and its id with it.)
  const close = () => {
    if (held.length && held[0].type !== N.paragraph) held.unshift(N.paragraph.create());
    if (held.length) out.push(whole ? item.copy(Fragment.from(held)) : item.type.create(null, held));
    whole = false;
    held = [];
  };
  item.forEach((c) => {
    if (height(c) <= room - 1) return void held.push(c);
    if (room - 1 >= 3 || !isList(c)) return void held.push(...fit(c, room - 1));
    close();
    c.forEach((i) => void out.push(...fitItem(i.type === item.type ? i : item.type.create(null, i.content), room)));
  });
  close();
  return out;
}

/** What is pasted (`slice`) with the caret `at` levels deep, brought up where it would go too deep. */
export function shallow(slice: Slice, at: number): Slice {
  // (The caret's own line is replaced or split: what comes in goes beside it.)
  const room = Math.max(1, DEEPEST - Math.max(0, at - 1));
  let most = 0;
  slice.content.forEach((n) => void (most = Math.max(most, height(n))));
  if (most <= room) return slice;
  const out: PMNode[] = [];
  slice.content.forEach((n) => void out.push(...(n.type === N.listItem || n.type === N.tickItem ? fitItem(n, room) : fit(n, room))));
  return Slice.maxOpen(Fragment.from(out), true);
}
