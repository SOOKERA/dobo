// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
import { describe, expect, it } from "vitest";
import { digitKey, firesWhileTyping, latinKey, menuKey, sizeKey, takesText } from "./keyboard";
import inApp from "./in-app-keys.json";
import { isWallKey, wallAct, type WallKeyCtx } from "./wallKeys";
import { keyTable } from "./writing/keys";
import { configureWriting } from "./writing/setup";
import { toggleBold } from "./writing/marks";
import { Ed } from "./writing/testEditor";
import { TextSelection } from "prosemirror-state";

describe("keys on any keyboard", () => {
  it("a letter is what it types when that is Latin (AZERTY's A is a), else its place", () => {
    expect(latinKey({ key: "a", code: "KeyQ" })).toBe("a");
    expect(latinKey({ key: "S", code: "KeyS" })).toBe("s");
    // Russian: the S key types "ы", the F key "а".
    expect(latinKey({ key: "ы", code: "KeyS" })).toBe("s");
    expect(latinKey({ key: "а", code: "KeyF" })).toBe("f");
    expect(latinKey({ key: ",", code: "Comma" })).toBe(",");
  });
  it("the top row's digits count without Shift on AZERTY, and the number pad's", () => {
    expect(digitKey({ key: "&", code: "Digit1" })).toBe(1);
    expect(digitKey({ key: "à", code: "Digit0" })).toBe(0);
    expect(digitKey({ key: "7", code: "Numpad7" })).toBe(7);
    expect(digitKey({ key: "3", code: "Digit3" })).toBe(3);
    expect(digitKey({ key: "a", code: "KeyA" })).toBeNull();
  });
  it("Ctrl + / − / 0 for the note size", () => {
    expect(sizeKey({ key: "=", code: "Equal" })).toBe(1);
    expect(sizeKey({ key: "+", code: "NumpadAdd" })).toBe(1);
    expect(sizeKey({ key: "-", code: "Digit6" })).toBe(-1);
    expect(sizeKey({ key: "à", code: "Digit0" })).toBe(0);
    expect(sizeKey({ key: "0", code: "Numpad0" })).toBe(0);
    expect(sizeKey({ key: "a", code: "KeyQ" })).toBeNull();
  });
});

describe("the keys Dobo keeps for itself (in-app-keys.json, read by Rust too)", () => {
  type K = { accel: string; what: string; in?: string; key: string; code: string; ctrl?: boolean; shift?: boolean; alt?: boolean };
  /** A page’s writing keys, in either language (ProseMirror’s names: "Mod-b", "Shift-Tab"). */
  const writingKeys = () => {
    const en = keyTable({});
    configureWriting({ lang: "fr" });
    const fr = keyTable({});
    configureWriting({ lang: "en" });
    return { ...en, ...fr };
  };
  const pmName = (k: K) => (k.ctrl ? "Mod-" : "") + (k.shift ? "Shift-" : "") + (k.key.length === 1 ? k.key.toLowerCase() : k.key);
  const press = (k: K) => ({ key: k.key, code: k.code, ctrlKey: !!k.ctrl, shiftKey: !!k.shift, altKey: !!k.alt, metaKey: false });
  const wallCtx: WallKeyCtx = { typing: false, where: "wall", line: false, focus: false, selected: 1, thread: false, picked: false, tool: "select", layers: 0 };
  it("each is a key the page's handlers use, for what it says", () => {
    for (const k of inApp.keys as K[]) {
      const e = press(k);
      const used =
        k.in === "writing" ? pmName(k) in writingKeys()
        : k.what === "size" ? e.ctrlKey && sizeKey(e) !== null
        : k.what === "undo" ? e.ctrlKey && ["z", "y"].includes(latinKey(e))
        : k.what === "style" ? e.ctrlKey && e.shiftKey && latinKey(e) === "s"
        : k.what === "settings" ? e.ctrlKey && (latinKey(e) === "p" || e.key === ",")
        : k.what === "move" ? e.ctrlKey && (e.key === "ArrowUp" || e.key === "ArrowDown")
        : k.what === "back" ? e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")
        : k.what === "boards" ? e.ctrlKey && e.shiftKey && latinKey(e) === "b"
        // (Kept for the page beside the board: no handler uses it yet. The vault's M1 makes this ask its own.)
        : k.what === "beside" ? e.ctrlKey && e.shiftKey && latinKey(e) === "e"
        : k.what === "calendar" ? e.ctrlKey && e.shiftKey && latinKey(e) === "a"
        // (Ctrl+Shift+W turns a board over; Ctrl+D copies on the Wall: its own keys, W5 fix round L7.)
        : k.what === "wall" ? (e.ctrlKey && e.shiftKey && isWallKey(e)) || wallAct(e, wallCtx)?.do === "copy"
        : false;
      expect(used, k.accel).toBe(true);
    }
  });
  it("AZERTY's minus and underscore keys (6 and 8) are kept for the note size", () => {
    const accels = (inApp.keys as K[]).map((k) => k.accel);
    expect(accels).toContain("Ctrl+Digit6");
    expect(accels).toContain("Ctrl+Digit8");
    expect(accels).toContain("Ctrl+ArrowDown");
  });
  it("Ctrl+Shift+W is the Wall's, on AZERTY too (its W is where QWERTY's Z is), and never Redo there", () => {
    expect((inApp.keys as K[]).find((k) => k.accel === "Ctrl+Shift+W")?.what).toBe("wall");
    const azertyW = { key: "W", code: "KeyZ", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false };
    expect(isWallKey(azertyW)).toBe(true);
    // (AZERTY's Z, where QWERTY's W is, with Ctrl+Shift: Redo, never the Wall.)
    expect(isWallKey({ key: "Z", code: "KeyW", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false })).toBe(false);
    expect(isWallKey({ key: "W", code: "KeyW", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false })).toBe(false);
    expect(isWallKey({ key: "W", code: "KeyW", ctrlKey: true, shiftKey: true, altKey: true, metaKey: false })).toBe(false);
  });
  it("Ctrl+D is the Wall's (it copies words and zones there): a global shortcut on it would take it with no word", () => {
    expect((inApp.keys as K[]).find((k) => k.accel === "Ctrl+D")?.what).toBe("wall");
    // (AZERTY's D is where QWERTY's is.)
    expect(wallAct({ key: "d", code: "KeyD", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false }, wallCtx)).toEqual({ do: "copy" });
  });
  it("a page’s writing keeps Ctrl+B, I, U, K and Tab; Ctrl+G is bold too, in French only (Word’s habit there)", () => {
    const writing = (inApp.keys as K[]).filter((k) => k.in === "writing").map((k) => k.accel);
    expect(writing).toEqual(["Ctrl+B", "Ctrl+I", "Ctrl+U", "Ctrl+K", "Ctrl+G", "Tab", "Shift+Tab"]);
    // (read at the key press, so a language changed while a page is open counts at once: audit E14)
    const table = keyTable({}), ed = new Ed({ format: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "gras" }] }] });
    ed.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.doc, 1, 5)));
    expect(table["Mod-g"](ed.state, ed.dispatch)).toBe(false);
    configureWriting({ lang: "fr" });
    try {
      expect(table["Mod-g"](ed.state, ed.dispatch)).toBe(true);
      expect(ed.doc.firstChild?.firstChild?.marks.map((m) => m.type.name)).toEqual(["bold"]);
      expect(keyTable({})["Mod-b"]).toBe(toggleBold);
    } finally {
      configureWriting({ lang: "en" });
    }
  });
    it("Ctrl+Shift+A is the Calendar's, on AZERTY too (its A is where QWERTY's Q is)", () => {
    expect((inApp.keys as K[]).find((k) => k.accel === "Ctrl+Shift+A")?.what).toBe("calendar");
    expect(latinKey({ key: "A", code: "KeyQ" })).toBe("a");
  });
});

describe("a field that takes text", () => {
  it("is a field, a box of text, or words edited in place", () => {
    for (const a of [{ tagName: "INPUT", type: "text" }, { tagName: "INPUT", type: "number" }, { tagName: "INPUT" }, { tagName: "TEXTAREA" }, { tagName: "DIV", isContentEditable: true }]) expect(takesText(a)).toBe(true);
  });
  it("is never a switch, a choice or a button: Back's keys work after a click on one", () => {
    for (const a of [null, { tagName: "INPUT", type: "checkbox" }, { tagName: "INPUT", type: "radio" }, { tagName: "BUTTON", type: "button" }, { tagName: "DIV", isContentEditable: false }]) expect(takesText(a)).toBe(false);
  });
});

describe("a shortcut that would fire while typing", () => {
  const k = (code: string, mods: Partial<Record<"ctrlKey" | "altKey" | "metaKey" | "shiftKey", boolean>> = {}) => ({ code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });
  it("a key alone, or Shift with a key that types, is refused", () => {
    for (const e of [k("KeyA"), k("KeyA", { shiftKey: true }), k("F5"), k("ArrowLeft", { shiftKey: true }), k("Enter", { shiftKey: true })]) expect(firesWhileTyping(e)).toBe(true);
  });
  it("Shift with a key that never types, or Ctrl / Alt / Win, is fine", () => {
    for (const e of [k("F12", { shiftKey: true }), k("F24", { shiftKey: true }), k("Pause", { shiftKey: true }), k("KeyA", { ctrlKey: true }), k("KeyD", { metaKey: true })]) expect(firesWhileTyping(e)).toBe(false);
  });
  it("Windows' menu key (Shift+F10, the Menu key) is never a shortcut", () => {
    for (const e of [k("F10", { shiftKey: true }), k("ContextMenu"), k("ContextMenu", { ctrlKey: true })]) expect(menuKey(e)).toBe(true);
    for (const e of [k("F10"), k("F10", { shiftKey: true, ctrlKey: true }), k("F10", { altKey: true }), k("F11", { shiftKey: true })]) expect(menuKey(e)).toBe(false);
  });
});
