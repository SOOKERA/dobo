// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// What is typed from the moment a page is asked for to write in (Alt+Enter, Enter on a waiting note,
// "Write here…" on a Wall, a board's empty page) until its editor is there, about half a second later:
// the note is being made, its page slides in. The keyboard is in a real field meanwhile, out of sight, so
// the system types in it as in any other (a dead key's accent, an IME's word, the emoji panel, a paste),
// and no key meant for the page is the board's ("/" opened Search). The still page shows the words as they
// come (WritingHost); the editor then takes them, typed in their turn, with the keyboard.
// Left before that, they go into the page all the same: never lost.
import { composing } from "./compose";
import { desk, type PageOf } from "./desk.svelte";
import { takesText } from "./keyboard";
import { changePage } from "./pageChange";
import { store } from "./store.svelte";
import { t } from "./i18n.svelte";
import { emptyPage, loadEditor, type PageDoc } from "./writing";
import type { PictureAttrs } from "./writing/insert";
import type { Pasted, Typed, TypedKey } from "./writing/typeIn";

/** What a key does in the field: "type": the field's own (the board never sees it); "app": Dobo's (a
 * shortcut, Back); "out": Esc; "no": nothing here; else a key for the writing, in its turn. `empty`:
 * nothing in the field before the caret. */
export function aheadKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">, empty: boolean): "type" | "app" | "out" | "no" | TypedKey {
  const k = e.key;
  // (AltGr is both: it types.)
  const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
  if (k === "Enter") return e.altKey ? "no" : ctrl ? { key: k, ctrl: true } : e.shiftKey ? { key: k, shift: true } : "type";
  if (e.altKey && !e.ctrlKey) return "app";
  if (ctrl) {
    const l = k.toLowerCase();
    if ("biu".includes(l) && l.length === 1 && !e.shiftKey) return { key: l, ctrl: true };
    if (l === "k" && !e.shiftKey) return "no";
    if ((k === "Backspace" || k === "Delete") && empty) return { key: k, ctrl: true };
    if ("acvxyz".includes(l) || k === "Backspace" || k === "Delete" || k.startsWith("Arrow") || k === "Home" || k === "End") return "type";
    return "app";
  }
  if (k === "Escape") return "out";
  if (k === "Tab") return e.shiftKey ? { key: k, shift: true } : { key: k };
  if (k === "Backspace" && empty) return { key: k };
  return /^F\d+$/.test(k) || k === "Alt" || k === "Control" || k === "Meta" ? "app" : "type";
}

/** The words of what was typed, as a field would show them. */
export function wordsOf(steps: readonly Typed[]): string {
  let s = "";
  for (const x of steps) {
    if ("text" in x) s += x.text;
    else if ("paste" in x) s += x.paste.text;
    else if (x.key.key === "Enter") s += "\n";
    else if (x.key.key === "Backspace") s = [...s].slice(0, -1).join("");
  }
  return s;
}

const keyOf = (of: PageOf): string => {
  const note = "note" in of ? of.note : desk.ownNote(of.place);
  return note != null ? `note:${note}` : `place:${"place" in of ? of.place : ""}`;
};
/** Two names of one page (a board's, and its own note's). */
export const samePage = (a: PageOf, b: PageOf): boolean => keyOf(a) === keyOf(b);

/** The browser's spelling wakes at the first word typed (75 to 95 ms, once): a word is typed for it as the
 * first page slides in, in the field itself when that has the keyboard. */
export const spelling = { woken: false };
const WAKE = "Dobo wakes the spelling ";

/** The keyboard isn't where one types or chooses: the writing may take it. */
const free = (a: Element | null): boolean => !takesText(a as HTMLElement | null) && !a?.closest("[role=dialog], [role=menu], [role=alertdialog], [role=listbox]");

class TypedAhead {
  /** Words are waited for, or wait. */
  on = $state(false);
  /** What was typed so far, as it is to show. */
  words = $state("");
  /** Where the keyboard was when it began. */
  from: HTMLElement | null = null;
  /** Esc: out of the writing, before it was there. */
  left = false;
  /** Some of it was saved already (Dobo hidden meanwhile): the rest goes after it. */
  kept = false;
  #field: HTMLTextAreaElement | null = null;
  #steps: Typed[] = [];
  #of: PageOf | null = null;
  #out: (() => void) | null = null;
  #composing = false;
  #waits: (() => void)[] = [];
  #putting: Promise<void> | null = null;

  /** A page is asked for, to write in: the keyboard waits for it here. `of`: whose, once known. `out`:
   * Esc was pressed, the keyboard goes there. (Begun already: only what is known now.) */
  begin(of: PageOf | null = null, out?: () => void): void {
    if (this.on && of && this.#of && !samePage(of, this.#of)) void this.leave();
    if (of) this.#of = of;
    if (out) this.#out = out;
    if (this.on) return void (this.left && out?.());
    const a = document.activeElement;
    this.from = a instanceof HTMLElement && a !== document.body ? a : null;
    this.left = this.kept = false;
    this.#steps = [];
    this.words = "";
    this.on = true;
    const f = (this.#field = document.createElement("textarea"));
    f.dataset.typedAhead = "";
    f.spellcheck = true;
    f.setAttribute("aria-label", t("Page text"));
    Object.assign(f.style, { position: "fixed", left: "0", top: "0", width: "320px", height: "28px", margin: "0", padding: "0", border: "0", font: "16px/28px sans-serif", resize: "none", opacity: "0", pointerEvents: "none", zIndex: "-1" });
    f.addEventListener("keydown", (e) => this.#key(e));
    f.addEventListener("beforeinput", (e) => this.#before(e));
    f.addEventListener("input", () => this.#said());
    f.addEventListener("paste", (e) => this.#paste(e));
    f.addEventListener("compositionstart", () => (this.#composing = true));
    f.addEventListener("compositionend", () => {
      this.#composing = false;
      this.#said();
      this.#waits.splice(0).forEach((go) => go());
    });
    f.addEventListener("blur", () => queueMicrotask(() => this.#field === f && !this.left && document.activeElement !== f && free(document.activeElement) && f.focus({ preventScroll: true })));
    document.body.append(f);
    f.focus({ preventScroll: true });
  }
  /** Pressed on the writing itself, its editor not there yet: the keyboard is for it again. */
  hold(of: PageOf, out: () => void): void {
    this.begin(of, out);
    this.left = false;
    if (document.activeElement !== this.#field) this.#field?.focus({ preventScroll: true });
  }
  /** It waits for this page. */
  isFor(of: PageOf): boolean {
    return this.on && !!this.#of && samePage(of, this.#of);
  }

  // ---- The field ----
  /** What is in it, without the word that woke the spelling. */
  #value(): string {
    const v = this.#field?.value ?? "";
    return v.startsWith(WAKE) ? v.slice(WAKE.length) : v;
  }
  #skip(): number {
    return this.#field?.value.startsWith(WAKE) ? WAKE.length : 0;
  }
  #said() {
    const v = this.#value();
    this.words = wordsOf(v ? [...this.#steps, { text: v }] : this.#steps);
  }
  /** What is in the field is a step, done before what comes next. */
  #cut() {
    const v = this.#value();
    if (v) this.#steps.push({ text: v });
    if (this.#field) this.#field.value = "";
  }
  /** The caret taken out of the field (a selection cleared somewhere, as the Wall does): back at its end. */
  #caret() {
    const f = this.#field;
    if (f && document.activeElement === f && !window.getSelection()?.rangeCount) f.setSelectionRange(f.value.length, f.value.length);
  }
  #atStart(): boolean {
    const f = this.#field;
    return !!f && f.selectionStart === f.selectionEnd && f.selectionStart <= this.#skip();
  }
  #key(e: KeyboardEvent) {
    const f = this.#field;
    if (!f) return;
    // (A word being composed: the system's keys.)
    if (composing(e) || this.#composing) return e.stopPropagation();
    this.#caret();
    const skip = this.#skip();
    if (f.selectionStart < skip) f.setSelectionRange(skip, Math.max(skip, f.selectionEnd));
    const does = aheadKey(e, this.#atStart());
    if (does === "app") return;
    e.stopPropagation();
    if (does === "type") return;
    e.preventDefault();
    if (does === "no") return;
    if (does === "out") {
      this.left = true;
      f.blur();
      return this.#out?.();
    }
    this.#cut();
    this.#steps.push({ key: does });
    this.#said();
  }
  #before(e: InputEvent) {
    // (Never the word that woke the spelling.)
    if (e.inputType.startsWith("delete") && e.inputType.endsWith("Backward") && this.#atStart()) e.preventDefault();
  }
  #paste(e: ClipboardEvent) {
    const d = e.clipboardData;
    e.preventDefault();
    e.stopPropagation();
    if (!d) return;
    const paste: Pasted = { text: d.getData("text/plain"), html: d.getData("text/html"), files: [...d.files] };
    this.#cut();
    this.#steps.push({ paste });
    this.#said();
  }
  /** (A frame after the page's first is on screen.) Nothing typed yet, whose own words would do it. */
  wakeSpelling(): void {
    const f = this.#field;
    if (spelling.woken || !f || document.activeElement !== f || this.#composing) return;
    spelling.woken = true;
    if (!f.value) document.execCommand("insertText", false, WAKE);
  }
  /** Where a word being composed shows: the system's own list opens by it. */
  at(x: number, y: number): void {
    if (this.#field && this.#composing) Object.assign(this.#field.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px` });
  }

  // ---- Given ----
  /** Once no word is being composed (moving the keyboard would end it halfway). */
  quiet(): Promise<void> {
    return this.#composing && this.on ? new Promise((go) => this.#waits.push(go)) : Promise.resolve();
  }
  /** The editor is there: what was typed, its keyboard passed on by `focus` when it is still here. `back`:
   * how many letters the caret is before the end. */
  take(focus: () => void): { had: boolean; left: boolean; steps: Typed[]; back: number } {
    const f = this.#field;
    const had = !!f && document.activeElement === f;
    this.#caret();
    const after = f ? f.value.slice(Math.max(f.selectionEnd, this.#skip())) : "";
    const { left } = this;
    const steps = this.#taken();
    this.#end(had ? focus : undefined);
    return { had, left, steps, back: after.includes("\n") ? 0 : after.length };
  }
  #taken(): Typed[] {
    this.#cut();
    return this.#steps.splice(0);
  }
  #end(focus?: () => void) {
    const f = this.#field;
    this.#field = null;
    this.on = this.#composing = false;
    this.words = "";
    this.#of = null;
    this.#out = null;
    this.#waits.splice(0).forEach((go) => go());
    focus?.();
    f?.remove();
  }
  /** Nothing to write in after all (not made, or only to read): the words typed. */
  end(): string {
    const steps = this.#taken();
    this.#end();
    return wordsOf(steps);
  }

  /** The page is left, or its writing called off, before the editor came: what was typed goes into it. */
  leave(of?: PageOf): Promise<void> {
    const mine = this.#of;
    if (!this.on || !mine || (of && !samePage(of, mine))) return this.#putting ?? Promise.resolve();
    const steps = this.#taken();
    this.#end();
    return this.#put(mine, steps);
  }
  /** All that is on screen is being saved (Dobo hides, or Rust asks before it quits). Null: nothing here. */
  keep(of?: PageOf): Promise<void> | null {
    const mine = this.#of;
    if (!this.on || !mine || this.#composing || (of && !samePage(of, mine))) return this.#putting;
    const steps = this.#taken();
    if (!steps.length) return this.#putting;
    this.kept = true;
    this.words = "";
    return this.#put(mine, steps);
  }
  #put(of: PageOf, steps: readonly Typed[]): Promise<void> {
    if (!steps.length) return this.#putting ?? Promise.resolve();
    const put = Promise.resolve(this.#putting).then(() => putIn(of, steps));
    const mine = put.finally(() => {
      if (this.#putting === mine) this.#putting = null;
    });
    return (this.#putting = mine);
  }
}
export const ahead = new TypedAhead();

/** Into a page whose view isn't there: at its end, one Undo step. Not kept: it waits under "Not saved". */
async function putIn(of: PageOf, steps: readonly Typed[]): Promise<void> {
  const pics = new Map<File, PictureAttrs>();
  for (const s of steps) {
    if (!("paste" in s) || s.paste.text) continue;
    for (const f of s.paste.files) {
      if (!f.type.startsWith("image/")) continue;
      const ext = (f.type.split("/")[1] ?? "png").replace("jpeg", "jpg").replace(/\+.*$/, "");
      const kept = await f.arrayBuffer().then((b) => store.backend.pagePictureBytes(new Uint8Array(b), ext)).catch(() => null);
      if (kept) pics.set(f, { pic: kept.name, w: kept.w, h: kept.h });
    }
  }
  const mod = await loadEditor().catch(() => null);
  if (mod && (await changePage(of, (doc) => mod.toJSON(mod.typedOnto(mod.makeState(doc), steps, pics).doc) as PageDoc))) return;
  const text = wordsOf(steps);
  if (!text.trim()) return;
  const content = text.split("\n").map((l) => ({ type: "paragraph", ...(l ? { content: [{ type: "text", text: l }] } : {}) }));
  desk.keepUnsaved(of, [...desk.unsavedOf(of), { id: -Date.now(), text: JSON.stringify({ ...emptyPage(), content }) }]);
}

desk.ahead = (of) => ahead.keep(of);
