// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The writing's keys where a list stands: nothing typed takes its place (audit 3, L7).
import { describe, expect, it } from "vitest";
import { NodeSelection, TextSelection } from "prosemirror-state";
import { undo } from "prosemirror-history";
import { back, del, keyTable } from "./keys";
import { N } from "./schema";
import { BOOK } from "./testPages";
import { Ed, find } from "./testEditor";
import type { NodeJSON, PageDoc } from "./types";

const page = (...content: NodeJSON[]): PageDoc => ({ format: 1, type: "doc", content });
const line = (id: string, text = ""): NodeJSON => ({ type: "paragraph", attrs: { id }, ...(text ? { content: [{ type: "text", text }] } : {}) });
const list: NodeJSON = { type: "list", attrs: { id: "l", of: { kind: BOOK } } };
const shape = (ed: Ed) => {
  const out: string[] = [];
  ed.doc.forEach((n) => out.push(n.type === N.list ? "LIST" : n.textContent));
  return out.join("|");
};
const pos = (ed: Ed) => find(ed.doc, (n) => n.type === N.list);
/** Esc from one of its cells: the list chosen whole. */
const chosen = (...content: NodeJSON[]) => {
  const ed = new Ed(page(...content));
  ed.dispatch(ed.state.tr.setSelection(NodeSelection.create(ed.doc, pos(ed))));
  return ed;
};
const caret = (ed: Ed, at: number) => ed.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.doc, at)));

describe("a list chosen whole", () => {
  it("a letter goes in a new line under it, the next ones after it; one Undo takes them back", () => {
    const ed = chosen(line("a", "Over"), list, line("b", "Under"));
    ed.type("and");
    expect(shape(ed)).toBe("Over|LIST|and|Under");
    ed.run(undo);
    expect(shape(ed)).toBe("Over|LIST|Under");
  });
  it("in the empty line already under it, at the end of the page too", () => {
    const ed = chosen(list, line("b"), line("c", "Under"));
    ed.type("a");
    expect(shape(ed)).toBe("LIST|a|Under");
    const end = chosen(line("a", "Over"), list);
    end.input("word");
    expect(shape(end)).toBe("Over|LIST|word");
  });
  it("Shift+Enter opens that line; Delete and Backspace take the list away, as asked", () => {
    const ed = chosen(list, line("b", "Under"));
    ed.run(keyTable({})["Shift-Enter"]);
    expect(shape(ed)).toBe("LIST||Under");
    for (const key of [back, del]) {
      const gone = chosen(line("a", "Over"), list, line("b", "Under"));
      gone.run(key);
      expect(shape(gone)).toBe("Over|Under");
    }
  });
});

describe("beside a list", () => {
  it("Backspace under it, Delete over it: it is chosen first, gone at the second", () => {
    const under = new Ed(page(line("a", "Over"), list, line("b", "Under")));
    caret(under, pos(under) + 2);
    under.run(back);
    expect(shape(under)).toBe("Over|LIST|Under");
    expect((under.state.selection as NodeSelection).node?.type).toBe(N.list);
    under.run(back);
    expect(shape(under)).toBe("Over|Under");
    const over = new Ed(page(line("a", "Over"), list, line("b", "Under")));
    caret(over, pos(over) - 1);
    over.run(del);
    expect(shape(over)).toBe("Over|LIST|Under");
    expect((over.state.selection as NodeSelection).node?.type).toBe(N.list);
  });
  it("in the middle of those lines, the keys are the words'", () => {
    const ed = new Ed(page(list, line("b", "Under")));
    caret(ed, pos(ed) + 3);
    // (Not taken: the browser takes the letter out.)
    expect([ed.run(back), ed.run(del), shape(ed)]).toEqual([false, false, "LIST|Under"]);
  });
});
