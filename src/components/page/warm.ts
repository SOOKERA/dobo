// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The first page opened is as quick as the next (D3): in calm moments after the start (calm.ts),
// the editor's file is fetched, then a still page is drawn once out of sight in the page's own
// layout and fonts (its words shaped, its glyphs drawn: the first draw of a session was 215 ms at
// a slow CPU, 59 warm), and an editor made and dropped on it. Nothing is read, saved or focused.
import { mount, unmount } from "svelte";
import PageBar from "./PageBar.svelte";
import PageHead from "./PageHead.svelte";
import PageLines from "./PageLines.svelte";
import WritingHost from "./WritingHost.svelte";
import { calmMoment } from "../../lib/calm";
import { store, NO_ITEMS } from "../../lib/store.svelte";
import { look } from "../../lib/look.svelte";
import { swatchOf } from "../../lib/palette";
import { loadEditor, render, type NodeJSON, type PageDoc } from "../../lib/writing";

const WORDS =
  "The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs! Noël, forêt, naïve, élève, cœur, déjà, ça, où, « là » ; 0123456789 – (a) [b] {c} @ # % & * / ? : ’ “ ”";
const text = (s: string, marks?: NodeJSON["marks"]): NodeJSON => (marks ? { type: "text", text: s, marks } : { type: "text", text: s });
const para = (...c: NodeJSON[]): NodeJSON => ({ type: "paragraph", content: c });

/** A page with every kind of line and mark the still page draws, in both fonts. */
export function warmDoc(): PageDoc {
  const item = (type: string, s: string): NodeJSON => ({ type, content: [para(text(s))] });
  return {
    format: 1,
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [text(WORDS)] },
      { type: "heading", attrs: { level: 2 }, content: [text(WORDS.toUpperCase())] },
      { type: "heading", attrs: { level: 3 }, content: [text(WORDS)] },
      para(text(WORDS), text(WORDS.toUpperCase(), [{ type: "bold" }]), text(WORDS, [{ type: "italic" }]), text(WORDS, [{ type: "underline" }])),
      para(text(WORDS, [{ type: "colour", attrs: { name: "blue" } }]), text(WORDS, [{ type: "colour", attrs: { name: "yellow-bg" } }]), text("Dobo", [{ type: "link", attrs: { href: "https://example.com" } }])),
      { type: "bulletList", content: [item("listItem", WORDS), item("listItem", WORDS)] },
      { type: "orderedList", attrs: { start: 1 }, content: [item("listItem", WORDS)] },
      { type: "tickList", content: [{ type: "tickItem", attrs: { checked: true }, content: [para(text(WORDS))] }, { type: "tickItem", content: [para(text(WORDS))] }] },
      { type: "blockquote", content: [para(text(WORDS, [{ type: "italic" }]))] },
      { type: "toggle", attrs: { open: true }, content: [para(text(WORDS)), para(text(WORDS))] },
      { type: "divider" },
      // (A file card and a link's card: no picture, so nothing is asked of the disk.)
      { type: "file", attrs: { file: "0".repeat(64) + ".pdf", name: "Dobo.pdf", size: 245760, kind: "pdf" } },
      { type: "file", attrs: { path: "C:\\Dobo\\Dobo.docx", name: "Dobo.docx", size: 1048576 } },
      { type: "bookmark", attrs: { href: "https://example.com/", title: WORDS } },
      para(text(WORDS)),
    ],
  };
}

let warmed = false;

/** Once per start, each step in a calm moment of its own; `stop`: a page opened meanwhile (it is
 * then warm by being used). */
export async function warmPage(stop: () => boolean): Promise<void> {
  if (warmed) return;
  warmed = true;
  if (!(await calmMoment(stop, 20)) && stop()) return;
  const mod = await loadEditor().catch(() => null);
  if (!(await calmMoment(stop, 30)) && stop()) return;
  // (In the page's layout: the sheet's width of words, the writing's own class, painted once at
  // an opacity nobody sees, so its glyphs are drawn too: off the screen, nothing would be.)
  const host = document.createElement("div");
  host.className = "writing ProseMirror";
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "0", top: "0", width: "694px", opacity: "0.002", pointerEvents: "none", zIndex: "-1" });
  host.innerHTML = render(warmDoc());
  document.body.appendChild(host);
  void host.offsetHeight;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (mod && !stop()) {
    // (The editor made once on it, and dropped: its first opening later is as quick as the next.)
    try {
      mod.closeEditor(mod.openEditor(host, warmDoc(), { focus: false, readOnly: true }));
    } catch {
      // (Warming is only a help.)
    }
  }
  host.remove();
  if (!(await calmMoment(stop, 30)) && stop()) return;
  await warmParts();
}

/** The page's bar, head, lines and writing (still: no editor) made once for a note of the board,
 * out of sight in the page's width and painted once, then dropped: their code and styles are warm
 * for the first opening. Only made: nothing they show is pressed, read out or saved. */
async function warmParts() {
  const seen = store.boardNotes.find((n) => (store.itemsByNote.get(n.id)?.length ?? 0) > 0) ?? store.boardNotes[0];
  const note = seen ? store.notes.find((n) => n.id === seen.id) : undefined;
  if (!note) return;
  const items = store.itemsByNote.get(note.id) ?? NO_ITEMS;
  const tone = look.dark ? swatchOf(note, store.custom).dark : swatchOf(note, store.custom).light;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.inert = true;
  Object.assign(box.style, { position: "fixed", left: "0", top: "0", width: "694px", opacity: "0.002", pointerEvents: "none", zIndex: "-1" });
  document.body.appendChild(box);
  const none = () => {};
  const made: Record<string, unknown>[] = [];
  try {
    made.push(mount(PageBar, { target: box, props: { note, reading: false, onBack: none, onRestore: none } }));
    made.push(mount(PageHead, { target: box, props: { note, dot: tone.dot, meta: "", readOnly: false, noTasks: false, onTask: none, onRename: none } }));
    made.push(
      mount(PageLines, { target: box, props: { note, tasks: items.filter((i) => i.kind === "task"), ideas: items.filter((i) => i.kind === "idea"), tone, readOnly: false, add: () => Promise.resolve(null) } }),
    );
    const never = () => Promise.resolve(null);
    made.push(
      mount(WritingHost, {
        target: box,
        props: {
          note: note.id,
          doc: warmDoc(),
          readOnly: true,
          settled: false,
          onChange: none,
          onSpellStart: none,
          onSpellEnd: never,
          onSaveNow: () => Promise.resolve(),
          onLeave: none,
          onEscape: none,
          onNotice: none,
          onAsk: never,
        },
      }),
    );
    void box.offsetHeight;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  } catch {
    // (Warming is only a help.)
  } finally {
    for (const m of made) void unmount(m);
    box.remove();
  }
}
