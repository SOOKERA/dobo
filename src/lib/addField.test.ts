// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The new "+ Add" (owner's design, 2026-12-17; design/vault/ARCHITECTURE.md §9): Task · Idea under
// the field, and "Add" in a note's menu opening that field in the note, never the entry line.
import { describe, expect, it } from "vitest";
import { ROOMY_PX, addKey, afterAdd, forgetWords, keepWords, keptWords, kindsKey } from "./addField";
import { fr } from "./i18n/fr";

const SRC = import.meta.glob<string>(["/src/components/AddField.svelte", "/src/components/AddLine.svelte", "/src/components/NoteCard.svelte", "/src/components/NoteMenu.svelte", "/src/components/wall/WallView.svelte"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const src = (name: string) => SRC[`/src/components/${name}`];
const markup = (name: string) => src(name).slice(src(name).indexOf("</script>"));

describe("the field's keys", () => {
  it("Enter adds the kind picked, Shift+Enter always an idea; other keys add nothing", () => {
    expect(addKey({ key: "Enter", shiftKey: false }, "task")).toBe("task");
    expect(addKey({ key: "Enter", shiftKey: false }, "idea")).toBe("idea");
    expect(addKey({ key: "Enter", shiftKey: true }, "task")).toBe("idea");
    expect(addKey({ key: "Enter", shiftKey: true }, "idea")).toBe("idea");
    expect(addKey({ key: "a", shiftKey: false }, "task")).toBeNull();
    expect(addKey({ key: "Tab", shiftKey: true }, "idea")).toBeNull();
  });

  it("a pick is for one line: the next one is a task again", () => {
    expect(afterAdd("idea")).toBe("task");
    expect(afterAdd("task")).toBe("task");
  });

  it("the arrows, Home and End go between Task and Idea; other keys are not theirs (audit A M1)", () => {
    for (const k of ["ArrowRight", "ArrowDown", "End"]) expect(kindsKey(k)).toBe(1);
    for (const k of ["ArrowLeft", "ArrowUp", "Home"]) expect(kindsKey(k)).toBe(0);
    for (const k of ["Enter", " ", "Tab", "a"]) expect(kindsKey(k)).toBeNull();
  });

  it("words that couldn't go in are kept for the field's next opening, never lost (audit A L5)", () => {
    expect(keptWords(901)).toBeNull();
    keepWords(901, "3pm", "task");
    // (Read only: a field rehearsed off-DOM takes nothing.)
    expect(keptWords(901)).toEqual({ text: "3pm", kind: "task" });
    expect(keptWords(901)).toEqual({ text: "3pm", kind: "task" });
    // (Something kept already stays in front, with its kind.)
    keepWords(901, "tomorrow", "idea");
    expect(keptWords(901)).toEqual({ text: "3pm tomorrow", kind: "task" });
    expect(keptWords(902)).toBeNull();
    forgetWords(901);
    expect(keptWords(901)).toBeNull();
  });

  it("a field lets go only of the kept words it took in, never words kept since (audit H L1)", () => {
    keepWords(903, "first", "task");
    const took = keptWords(903);
    // (Taken in, then a line that failed as the field closed is kept: it stays.)
    forgetWords(903, took);
    keepWords(903, "again", "idea");
    const since = keptWords(903);
    forgetWords(903, took);
    expect(keptWords(903)).toEqual({ text: "again", kind: "idea" });
    forgetWords(903, null);
    expect(keptWords(903)).toBe(since);
    forgetWords(903, since);
    expect(keptWords(903)).toBeNull();
  });

  it("the keys show beside their words only with room: never in a normal note of the narrowest column", () => {
    // (A column is 247 px at the narrowest (Board MIN_COL); the field is the card less its border
    // and the row's 8 px each side.)
    expect(247 - 2 - 16).toBeLessThan(ROOMY_PX);
    // (A wide note of the narrowest columns has the room: 2 × 247 + 18.)
    expect(2 * 247 + 18 - 2 - 16).toBeGreaterThanOrEqual(ROOMY_PX);
  });
});

describe("Task · Idea under the field", () => {
  const field = src("AddField.svelte");

  it("is a radio group of the two kinds, one Tab stop, checked as picked (the flash after Shift+Enter is for the eye)", () => {
    expect(field).toMatch(/class="kinds"[^>]*role="radiogroup" aria-label=\{t\("Add as"\)\} use:roving onkeydown=\{onKindsKey\}/);
    expect(field).toMatch(/class="kind task"[\s\S]*?role="radio"\s+aria-checked=\{kind === "task"\}/);
    expect(field).toMatch(/class="kind idea"[\s\S]*?role="radio"\s+aria-checked=\{kind === "idea"\}/);
    // (No key said on a radio: Enter there picks it, it adds nothing. Audit A L8.)
    expect(field.slice(field.indexOf('class="kinds"'))).not.toMatch(/aria-keyshortcuts/);
    // (The keys beside the words are for the eye; Page's, once a first page exists: wayIn.test.)
    expect(field.match(/<span class="key" aria-hidden="true">/g)?.length).toBe(3);
  });

  it("a press anywhere in the box leaves the keyboard in it; from the keyboard, a pick goes back to the words", () => {
    // (The blank by the kinds, the "+", the pill's edges: never a close. Audit A H1.)
    expect(field).toMatch(/class="field"[^>]*?onmousedown=\{press\}/);
    expect(field).toMatch(/function press\(e: MouseEvent\) \{\s+if \(!input \|\| e\.target === input\) return;\s+e\.preventDefault\(\);/);
    expect(field).toMatch(/if \(fromKeys\) input\?\.focus\(\{ preventScroll: true \}\);/);
    // (Closed only once the keyboard has left the field, its kinds included. The window losing it
    // (Alt+Tab, the docked panel sliding away) closes it too, adding nothing: its words wait for
    // the next opening, never a field left open without the keyboard. Audit H M1, M2.)
    expect(field).toMatch(/if \(to instanceof Node && fieldEl\?\.contains\(to\)\) return;\s+if \(!document\.hasFocus\(\)\) return close\(false, true\);\s+afterPress\(\(\) => \{\s+if \(!fieldEl\?\.contains\(document\.activeElement\)\) close\(false\);/);
    expect(field).toMatch(/<svelte:window onblur=\{windowLeft\} \/>/);
    expect(field).toMatch(/function windowLeft\(\) \{\s+if \(fieldEl\?\.isConnected && fieldEl\.contains\(document\.activeElement\)\) close\(false, true\);/);
    expect(field).toMatch(/const end = away \? \(\) => keepDraft\(as\) : \(\) => add\(as\);/);
  });

  it("its arrows and Shift+Tab are its own, before a Wall's, and move no paper (audit A M1)", () => {
    const keys = field.slice(field.indexOf("function onKindsKey"), field.indexOf("function reveal"));
    expect(keys).toMatch(/e\.key === "Tab" && e\.shiftKey[\s\S]*?e\.stopPropagation\(\);\s+input\?\.focus\(\{ preventScroll: true \}\);/);
    expect(keys).toMatch(/kindsKey\(e\.key, [\s\S]*?e\.stopPropagation\(\);[\s\S]*?\.focus\(\{ preventScroll: true \}\)/);
    expect(keys).not.toMatch(/scrollIntoView|gridKey/);
  });

  it("Shift+Enter's flash lights only the kinds, ends at the next key typed, and a close adds as picked (audit A L4)", () => {
    expect(field).toMatch(/class="field"\s+class:idea=\{kind === "idea"\}/);
    expect(field).toMatch(/oninput=\{unlight\}/);
    expect(field).toMatch(/parseCapture\(draft, kind,/);
    expect(field).toMatch(/closing = true;\s+const as = kind;/);
  });

  it("a close never loses words: after the line being saved, or kept for the next opening (audit A L5)", () => {
    expect(field).toMatch(/let draft = \$state\(was\?\.text \?\? ""\)/);
    // (With the times kept as words in them: lib/keptTimes.)
    expect(field).toMatch(/if \(closing \|\| apart\) return keepWords\(home, raw, as, words\);\s+(?:\/\/[^\n]*\n\s+)?const back = [^\n]+\n\s+if \(!draft\) \{\s+draft = raw;\s+kind = as;\s+return back\(\);\s+\}\s+[^\n]+\n\s+draft = `\$\{raw\} \$\{draft\}`;\s+back\(\);/);
    expect(field).toMatch(/if \(!busy\) void end\(\);\s+else\s+void saving/);
    // (Only the kept words it took in are let go: a first line that failed as it closed on a
    // second stays kept. Audit H L1.)
    expect(field).not.toMatch(/forgetWords\((?:noteId|home)\)/);
    expect(field).toMatch(/forgetWords\(home, took\)/);
  });

  it("the time read sits after the words with room, else on the kinds' row: the words keep their line (audit A M3, L1)", () => {
    const m = markup("AddField.svelte");
    const line = m.slice(m.indexOf('<span class="line">'), m.indexOf('<div class="under"'));
    const under = m.slice(m.indexOf('<div class="under"'));
    expect(line).toMatch(/\{#if due && roomy\}\{@render chip\(due\)\}\{\/if\}/);
    expect(line).toMatch(/<span class="words" class:fit=\{!!due && roomy\}>\s+<span class="mirror" aria-hidden="true">\{draft\}<\/span>/);
    expect(under).toMatch(/\{#if due && !roomy\}\{@render chip\(due\)\}\{\/if\}/);
    expect(field).toMatch(/\.under \.chip \{\s+flex-shrink: 1;\s+margin-left: auto;/);
  });

  it("Idea's key shares Task's line: only its word sits a pixel lower (audit A L3)", () => {
    expect(field).toMatch(/<span class="word">\{t\("Idea"\)\}<\/span>/);
    const css = field.split("<style>")[1];
    expect(css).toMatch(/\.word \{\s+position: relative;\s+top: 1px;/);
    expect(css.slice(css.indexOf(".kind.idea {"), css.indexOf("}", css.indexOf(".kind.idea {")))).not.toMatch(/padding/);
  });

  it("closing, the field fades before \"+ Add\" comes back: never drawn over each other (audit A L2)", () => {
    expect(field).toMatch(/out:fadeQuick=\{\{ duration: 145 \}\}/);
    expect(src("AddLine.svelte")).toMatch(/<button class="add"[^\n]*in:arrive=\{\{ delay: 100,/);
  });

  it("the keys show on pointing while they don't show beside the words", () => {
    expect(field).toMatch(/data-tip-key=\{roomy \? null : "Add as a task"\}\s+data-tip-keys=\{roomy \? null : "Enter"\}/);
    expect(field).toMatch(/data-tip-key=\{roomy \? null : "Add as an idea"\}\s+data-tip-keys=\{roomy \? null : "Shift\+Enter"\}/);
  });

  it("its room opens and closes with a fold, and its ground glides only as the kind changes (S4)", () => {
    expect(field).toMatch(/<div class="under" transition:fold=/);
    expect(field).toMatch(/out:fadeQuick=/);
    expect(field).toMatch(/new Changing\(\(\) => shown\)/);
    const css = field.split("<style>")[1].replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*transition:[^{}]*)\}/g)) expect(m[1].trim()).toMatch(/^\.switching /);
  });

  it("says every word in French", () => {
    for (const k of ["Add as", "Add as a task", "Add as an idea", "{keys} for an idea", "An idea", "Task", "Idea", "Add"]) expect(fr, k).toHaveProperty([k]);
    expect(fr).not.toHaveProperty(["Write into this note"]);
  });
});

describe("\"Add\" in a note's menu stays in the note", () => {
  it("opens the note's own field, first of its lines, and never aims the entry line", () => {
    const menu = markup("NoteMenu.svelte");
    expect(src("NoteMenu.svelte")).not.toMatch(/store\.target/);
    expect(src("NoteMenu.svelte")).not.toMatch(/getElementById\("capture"\)/);
    const add = menu.indexOf('t("Add")');
    expect(add).toBeGreaterThan(0);
    expect(add).toBeLessThan(menu.indexOf('t("Move to board…")'));
    expect(menu.slice(menu.indexOf("{#if onAdd}"), add)).toMatch(/onClose\(\);\s+add\(\);/);
  });

  it("is given by the note's card, on the board and on a Wall; a far card's menu has none", () => {
    const card = src("NoteCard.svelte");
    expect(card.match(/<NoteMenu [^\n]*onAdd=\{openAdd\} \/>/g)?.length).toBe(2);
    expect(card).toMatch(/bind:active=\{adding\} ask=\{addAsk\} stepping=\{stepping > 0\} onShow=\{showAdd\} \/>/);
    // (Folded: the field is made in the unfold's own change, its row with no fold of its own, so
    // the unfold opens to the note with it, never a jump at its end. Audit A M2.)
    const open = card.slice(card.indexOf("function openAdd()"), card.indexOf("function showAdd"));
    expect(open).toMatch(/void store\.setFolded\(note, false\);\s+quietly\(\(\) => \{\s+adding = true;\s+addAsk\+\+;\s+flushSync\(\);\s+\}\);/);
    expect(src("wall/WallView.svelte")).toMatch(/<NoteMenu note=\{n\} (?![^\n]*onAdd)[^\n]*\/>/);
  });

  it("the field comes into view the note's way, never by the focus's own scroll", () => {
    expect(src("AddField.svelte")).toMatch(/input\.focus\(\{ preventScroll: true \}\);[^}]*?input\.setSelectionRange\(end, end\);\s+if \(fieldEl\) onShow\?\.\(fieldEl\);/);
    expect(src("AddLine.svelte")).toMatch(/ask=\{ask \+ openings\}\s+\{onShow\}/);
  });
});
