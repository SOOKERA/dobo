// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The random-edit test (the trial's, over every block kind): thousands of edits picked at random,
// each checked for lost or added words, doubled or missing ids and invalid pages, then undone and
// redone. RANDOM_OPS=100000 for the long run (100,000 ran clean when the editor was built); the checks run a shorter one.
import { describe, expect, it } from "vitest";
import { Selection, TextSelection, type Command } from "prosemirror-state";
import { closeHistory, undo, redo } from "prosemirror-history";
import { Fragment, Slice, type Node as PMNode } from "prosemirror-model";
import { fromJSON, toJSON } from "./json";
import { render } from "./render";
import { N } from "./schema";
import { split, back, del, tickOrFold } from "./keys";
import { liftItem, sinkItem, tickHere, takeTick } from "./lists";
import { setOpen } from "./toggles";
import { turnInto } from "./kinds";
import { setColour, setLink, toggleBold, toggleItalic, toggleUnderline } from "./marks";
import { appendAdded, insertBlock, insertList, insertThing, linkLine, setListAt, toBookmark, fromBookmark } from "./insert";
import { textSlice } from "./paste";
import { KINDS } from "./types";
import { kindsPage, longPage, edgesPage, piecesPage, PIC, FILE, DUNE, WEBSITE, BOOK, RATING } from "./testPages";
import { Ed, SIGN, badIds, between, thingWords, words } from "./testEditor";

declare const process: { env: Record<string, string | undefined> };
const OPS = Number(process.env.RANDOM_OPS ?? 30000);
const SEEDS = Number(process.env.RANDOM_SEEDS ?? 10);

type Result = { ops: number; checks: number; did: Record<string, number>; fails: Record<string, number>; samples: unknown[]; worstMs: number };

function run(ops: number, seed: number): Result {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const int = (n: number) => Math.floor(rnd() * n);
  const one = <T>(a: readonly T[]): T => a[int(a.length)];
  const fails: Record<string, number> = {}, did: Record<string, number> = {}, samples: unknown[] = [];
  let ed = new Ed(kindsPage()), n = 0, checks = 0, worstMs = 0;
  const fail = (what: string, op: string, extra: Record<string, unknown> = {}) => {
    fails[what] = (fails[what] ?? 0) + 1;
    if (samples.length < 12) samples.push({ n, seed, what, op, ...extra });
  };
  const fixtures = [() => kindsPage(), () => longPage(seed + n, 400), () => longPage(seed * 7 + n, 1500), () => edgesPage(), () => piecesPage(), () => piecesPage()];
  const start = () => (ed = new Ed(one(fixtures)()));
  const pos = () => Selection.near(ed.doc.resolve(int(ed.doc.content.size + 1)), one([1, -1]));
  const put = (sel: Selection) => ed.dispatch(ed.state.tr.setSelection(sel));
  const cursor = () => {
    const p = pos();
    put(p.empty ? p : TextSelection.near(p.$to));
  };
  const range = () => {
    const a = pos().$from;
    const b = rnd() < 0.7 ? Selection.near(ed.doc.resolve(Math.min(ed.doc.content.size, a.pos + int(60)))).$to : pos().$to;
    put(TextSelection.between(a, b));
  };
  const atStart = () => {
    const { $from } = pos();
    put($from.parent.isTextblock ? TextSelection.create(ed.doc, $from.start()) : Selection.atStart(ed.doc));
  };
  const inToggleHead = () => {
    const heads: number[] = [];
    ed.doc.descendants((x, p) => {
      if (x.type === N.toggle) heads.push(p + 2);
      return true;
    });
    if (!heads.length) return false;
    const h = one(heads), $h = ed.doc.resolve(h);
    put(TextSelection.create(ed.doc, rnd() < 0.5 ? h : $h.end()));
    return true;
  };
  const sliceFrom = (d: PMNode) => {
    const a = int(d.content.size + 1), b = Math.min(d.content.size, a + int(120));
    return d.slice(a, b);
  };
  const paste = (slice: Slice) => {
    const { from, to } = ed.state.selection, d = ed.doc;
    ed.dispatch(ed.state.tr.replaceSelection(slice));
    return between(d, 0, from) + fw(slice.content) + between(d, to, d.content.size);
  };
  const typeAt = (t: string) => {
    const { from, to } = ed.state.selection, d = ed.doc;
    // (A list chosen whole stays: what is typed goes under it.)
    const stays = d.nodeAt(from)?.type === N.list ? to : from;
    ed.input(t);
    return between(d, 0, stays) + t + between(d, to, d.content.size);
  };
  const lostOneBox = (b: string, a: string) => a.length === b.length - 1 && /[\u0001-\u0007]/.test(b) ? a : undefined;
  // Enter on a folded toggle's first line sends the words after the caret below the toggle, past
  // what it hides (as Notion does); Backspace on the line after it, or Delete at the end of its
  // first line, joins that line to the first line, before what it hides: the words move, none is lost.
  let folded = false;
  const C = (c: Command) => {
    const $c = ed.state.selection.$from;
    if ($c.depth >= 2 && $c.node(-1).type === N.toggle && $c.index(-1) === 0 && $c.node(-1).attrs.open === false) folded = true;
    const prev = $c.depth && $c.index(-1) ? $c.node(-1).child($c.index(-1) - 1) : null;
    if (prev?.type === N.toggle && prev.attrs.open === false) folded = true;
    return c(ed.state, ed.dispatch);
  };

  // Each returns the words expected after it, or undefined: unchanged.
  const op: Record<string, () => string | undefined | "skip"> = {
    type: () => (rnd() < 0.8 ? cursor() : range(), typeAt(one(["a", "é", "mot ", "œuf", "🙂", " "]))),
    split: () => (cursor(), C(split), undefined),
    splitAtStart: () => (atStart(), C(split), undefined),
    splitSel: () => {
      range();
      const { from, to } = ed.state.selection, d = ed.doc, e = between(d, 0, from) + between(d, to, d.content.size);
      C(split);
      return e;
    },
    join: () => {
      atStart();
      const b = words(ed.doc);
      C(back);
      return lostOneBox(b, words(ed.doc));
    },
    del: () => {
      const { $from } = pos();
      put($from.parent.isTextblock ? TextSelection.create(ed.doc, $from.end()) : Selection.atStart(ed.doc));
      const b = words(ed.doc);
      C(del);
      return lostOneBox(b, words(ed.doc));
    },
    remove: () => {
      range();
      const { from, to, empty } = ed.state.selection;
      if (empty) return undefined;
      const d = ed.doc, e = between(d, 0, from) + between(d, to, d.content.size);
      C(back);
      return e;
    },
    pasteOther: () => (rnd() < 0.7 ? cursor() : range(), paste(sliceFrom(fromJSON(one(fixtures)())))),
    copyPaste: () => {
      range();
      if (ed.state.selection.empty) return undefined;
      const slice = ed.doc.slice(ed.state.selection.from, ed.state.selection.to);
      cursor();
      return paste(slice);
    },
    pasteText: () => {
      cursor();
      const t = one(["- a\n- b", "[x] done\n[ ] not", "# H\nline", "https://example.com/x", "plain\n\ntwo", "> q\n---\n1. n"]);
      const sl = textSlice(t), { from, to } = ed.state.selection, d = ed.doc;
      ed.dispatch(ed.state.tr.replaceSelection(sl));
      return between(d, 0, from) + fw(sl.content) + between(d, to, d.content.size);
    },
    lift: () => (rnd() < 0.7 ? cursor() : range(), C(liftItem), undefined),
    sink: () => (rnd() < 0.7 ? cursor() : range(), C(sinkItem), undefined),
    kind: () => {
      rnd() < 0.6 ? cursor() : range();
      const k = one(KINDS);
      const b = words(ed.doc);
      C(turnInto(k));
      if (k !== "divider") return undefined;
      const a = words(ed.doc);
      return a.replace(/\u0006/g, "") === b.replace(/\u0006/g, "") ? a : b;
    },
    tick: () => (cursor(), C(tickHere), undefined),
    // Ctrl+Enter on a toggle's first line folds or unfolds it: never an Undo step
    foldKey: () => (inToggleHead() ? (C(tickOrFold), "skip") : undefined),
    mark: () => {
      range();
      C(one([toggleBold, toggleItalic, toggleUnderline, setColour(one(["red", "blue-bg", "gray"] as const)), setColour(null), setLink("https://example.com/"), setLink(null)]));
      return undefined;
    },
    rule: () => {
      atStart();
      const { $from } = ed.state.selection;
      if ($from.parentOffset || !$from.parent.isTextblock) return undefined;
      const lead = one(["# ", "## ", "### ", "- ", "1. ", "> ", ">> ", "[] ", "[x] ", "---"]), e = words(ed.doc);
      ed.type(lead);
      const a = words(ed.doc);
      if (a === e) return e;
      if (a.length === e.length + lead.length) return a;
      if (lead === "---" && a.replace(/\u0006/g, "") === e.replace(/\u0006/g, "")) return a;
      return e;
    },
    toggleHead: () => {
      if (!inToggleHead()) return undefined;
      C(one([split, back]));
      return undefined;
    },
    fold: () => {
      const ps: number[] = [];
      ed.doc.descendants((x, p) => (x.type === N.toggle && ps.push(p), true));
      if (!ps.length) return undefined;
      const p = one(ps), tr = setOpen(ed.state, p, !ed.doc.nodeAt(p)?.attrs.open);
      if (tr) ed.dispatch(tr);
      return "skip";
    },
    insert: () => {
      rnd() < 0.8 ? cursor() : put(pos());
      const node = one([
        () => N.picture.create({ pic: PIC, w: 400, h: 200 }),
        () => N.file.create({ file: FILE, name: "a.pdf", size: 10, origin: rnd() < 0.5 ? "C:\\Docs\\a.pdf" : null }),
        () => N.bookmark.create({ href: "https://example.com/b", title: "B" }),
        () => N.divider.create(),
        () => N.list.create({ of: { kind: BOOK }, name: rnd() < 0.5 ? "Books" : "", view: rnd() < 0.5 ? "cards" : "table" }),
      ])();
      const b = words(ed.doc);
      C(insertBlock(node, rnd() < 0.3 ? int(ed.doc.content.size + 1) : undefined));
      const a = words(ed.doc), sign = SIGN[node.type.name];
      return a.split(sign).join("") === b.split(sign).join("") && a.split(sign).length - b.split(sign).length <= 1 ? a : b;
    },
    // A link put in, over the words chosen or at the caret: its name counts, with the address.
    thing: () => {
      rnd() < 0.6 ? cursor() : range();
      const { from, to, $from, $to } = ed.state.selection, d = ed.doc;
      const t = { to: one([DUNE, WEBSITE]), name: one(["Dune", "L’élève", "Station Eleven"]) };
      if (!C(insertThing(t)) || !$from.sameParent($to)) return undefined;
      const a = words(ed.doc), head = between(d, 0, from) + thingWords(N.thing.create(t)), tail = between(d, to, d.content.size);
      return a === head + " " + tail ? a : head + tail;
    },
    listBlock: () => {
      rnd() < 0.8 ? cursor() : put(pos());
      const b = words(ed.doc);
      C(insertList({ of: { board: WEBSITE } }));
      const a = words(ed.doc);
      return a.split(SIGN.list).join("") === b.split(SIGN.list).join("") && a.length - b.length <= 1 ? a : b;
    },
    listSet: () => {
      const ps: number[] = [];
      ed.doc.descendants((x, p) => (x.type === N.list && ps.push(p), true));
      if (ps.length) C(setListAt(one(ps), one([{ sort: [{ by: RATING, down: rnd() < 0.5 }] }, { columns: [{ col: "name", w: 100 + int(200) }] }, { name: "N" + int(9) }, { view: "table" as const }, { archived: rnd() < 0.5 }])));
      return undefined;
    },
    added: () => {
      const b = words(ed.doc), t = one(["Call the joiner", "two\nlines"]);
      ed.dispatch(appendAdded(ed.state, t, new Date(2026, 11, 17 + int(2))));
      const a = words(ed.doc), body = t.replace("\n", "");
      return a === b + body || (a.startsWith(b) && a.endsWith(body) && /^Added · /.test(a.slice(b.length))) ? a : b + body;
    },
    takeTick: () => {
      const ticks: PMNode[] = [];
      ed.doc.descendants((x) => (x.type === N.tickItem && ticks.push(x), true));
      if (!ticks.length) return undefined;
      const t = one(ticks), r = takeTick(ed.state, t.attrs.id as string);
      if (!r) return undefined;
      const b = words(ed.doc);
      ed.dispatch(r.tr);
      const own = words(t.child(0));
      const a = words(ed.doc);
      return a.length === b.length - own.length ? a : b;
    },
    bookmark: () => {
      cursor();
      const line = linkLine(ed.state);
      if (line) {
        const d = ed.doc, end = line.pos + (d.nodeAt(line.pos) as PMNode).nodeSize;
        C(toBookmark(line.pos, { title: "T" }));
        return between(d, 0, line.pos) + SIGN.bookmark + between(d, end, d.content.size);
      }
      const ps: number[] = [];
      ed.doc.descendants((x, p) => (x.type === N.bookmark && ps.push(p), true));
      if (!ps.length) return undefined;
      const p = one(ps), bm = ed.doc.nodeAt(p) as PMNode, d = ed.doc;
      if (!C(fromBookmark(p))) return undefined;
      return between(d, 0, p) + String(bm.attrs.title || bm.attrs.href) + between(d, p + bm.nodeSize, d.content.size);
    },
  };
  const names = Object.keys(op);
  const t0 = performance.now();
  for (; n < ops; n++) {
    if (n % 400 === 0) start();
    const name = ed.doc.content.size > 30000 ? "remove" : one(names), before = ed.doc, tb = words(before);
    did[name] = (did[name] ?? 0) + 1;
    ed.dispatch(closeHistory(ed.state.tr)); // each try its own Undo step
    const t = performance.now();
    folded = false;
    let expect: string | undefined | "skip";
    let ctx = "";
    try {
      expect = op[name]();
      const $s = before.resolve(Math.min(before.content.size, ed.state.selection.from));
      ctx = $s.depth ? $s.node(1).toString().slice(0, 400) : "";
    } catch (e) {
      fail("threw", name, { e: String((e as Error).stack).slice(0, 600) });
      start();
      continue;
    }
    worstMs = Math.max(worstMs, performance.now() - t);
    const after = ed.doc, ta = words(after);
    checks++;
    const sameLetters = (a: string, b: string) => [...a].sort().join("") === [...b].sort().join("");
    if (expect !== "skip" && ta !== (expect ?? tb) && !(folded && /^(split|splitSel|toggleHead|join|del)$/.test(name) && sameLetters(ta, expect ?? tb))) {
      const x = expect ?? tb;
      let i = 0;
      while (x[i] === ta[i]) i++;
      fail("words lost or added", name, { ctx, sel: ed.state.selection.toJSON(), want: x.slice(Math.max(0, i - 15), i + 40), got: ta.slice(Math.max(0, i - 15), i + 40), lens: [x.length, ta.length] });
    }
    try {
      after.check();
    } catch (e) {
      fail("invalid page", name, { e: String(e).slice(0, 200) });
    }
    if (badIds(after)) fail("id missing or doubled", name);
    if (expect !== "skip" && !after.eq(before)) {
      let u = 0;
      while (!ed.doc.eq(before) && u < 8 && undo(ed.state, ed.dispatch)) u++;
      if (!ed.doc.eq(before)) fail(words(ed.doc) === tb ? "undo: words right, shape or id differs" : "undo: words differ", name);
      else if (u > 1 && name !== "rule") fail("took more than one undo", name, { u });
      if (badIds(ed.doc)) fail("id doubled after undo", name);
      for (let r = 0; r < u; r++) redo(ed.state, ed.dispatch);
      if (!ed.doc.eq(after)) fail("redo differs", name);
      if (rnd() < 0.2) {
        const k = 1 + int(5);
        for (let i = 0; i < k; i++) undo(ed.state, ed.dispatch);
        if (badIds(ed.doc)) fail("id doubled after undo", name);
        if (rnd() < 0.7) for (let i = 0; i < k; i++) redo(ed.state, ed.dispatch);
        try {
          ed.doc.check();
        } catch (e) {
          fail("invalid page after undo", name, { e: String(e).slice(0, 200) });
        }
      }
    }
    if (n % 25 === 0) {
      const j = toJSON(ed.doc), back2 = fromJSON(JSON.parse(JSON.stringify(j)));
      // (the saved form is the contract: the same bytes and the same blocks; `x` only keeps an order)
      const noX = (d: PMNode) => JSON.stringify(d.toJSON(), (k, v: unknown) => (k === "x" ? undefined : v));
      if (noX(back2) !== noX(ed.doc)) {
        let diff: unknown = null;
        const walk = (a: PMNode, b: PMNode): boolean => {
          if (a.childCount !== b.childCount || a.type !== b.type || JSON.stringify(a.attrs) !== JSON.stringify(b.attrs) || !a.sameMarkup(b)) {
            diff = { saved: a.toJSON(), editor: b.toJSON() };
            return true;
          }
          for (let i = 0; i < a.childCount; i++) if (!a.child(i).eq(b.child(i)) && walk(a.child(i), b.child(i))) return true;
          if (!a.eq(b)) diff = { saved: a.toJSON(), editor: b.toJSON() };
          return !a.eq(b);
        };
        walk(back2, ed.doc);
        fail("save and load differ", name, { diff: JSON.stringify(diff).slice(0, 700) });
      }
      if (JSON.stringify(toJSON(back2)) !== JSON.stringify(j)) fail("saved twice differs", name);
      render(j);
    }
  }
  void t0;
  return { ops: n, checks, did, fails, samples, worstMs: Math.round(worstMs) };
}
/** The words of pasted pieces, boxes signed as words() signs them. */
function fw(f: Fragment): string {
  let o = "";
  f.forEach((c) => {
    o += c.isText ? (c.text as string) : c.type === N.thing ? thingWords(c) : (SIGN[c.type.name] ?? "") + words(c);
  });
  return o;
}

describe("random edits over every block kind", () => {
  it(`${OPS.toLocaleString("en")} edits, ${SEEDS} seeds: 0 lost words, 0 doubled ids, 0 invalid pages, undo and redo each`, () => {
    const per = Math.ceil(OPS / SEEDS), all: Result[] = [];
    for (let k = 0; k < SEEDS; k++) all.push(run(per, 42 + k * 101));
    const fails: Record<string, number> = {}, did: Record<string, number> = {};
    for (const r of all) {
      for (const [k, v] of Object.entries(r.fails)) fails[k] = (fails[k] ?? 0) + v;
      for (const [k, v] of Object.entries(r.did)) did[k] = (did[k] ?? 0) + v;
    }
    const summary = { ops: all.reduce((a, r) => a + r.ops, 0), checks: all.reduce((a, r) => a + r.checks, 0), worstOpMs: Math.max(...all.map((r) => r.worstMs)), did, fails };
    console.log(JSON.stringify(summary));
    const samples = all.flatMap((r) => r.samples).slice(0, 6);
    expect(fails, JSON.stringify(samples, null, 1)).toEqual({});
    // (About 5 s alone; a release build running beside it can triple that.)
  }, 90_000);
});
