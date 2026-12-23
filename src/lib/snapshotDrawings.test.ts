// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Dobo · Fixes: in "Save as a picture", a task's steps ring came out a solid black square (and an
// idea's pie the same, and a done note's big tick not at all). The drawer copies a drawing whole
// without the page's stylesheets, so its lines are given how they're painted just for the picture,
// and give it back after.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toBlob = vi.fn();
vi.mock("html-to-image", () => ({ toBlob: (...a: unknown[]) => toBlob(...a) }));
vi.mock("./store.svelte", () => ({ store: { backend: { saveNoteImage: async () => "p" }, showToast: () => {} } }));
vi.mock("./i18n.svelte", () => ({ t: (s: string) => s }));

/** A drawing's line, with only the bits of a style the pinning uses. */
function line(inline: Record<string, string> = {}, inSkipped = false) {
  const props = new Map(Object.entries(inline));
  let attr: string | null = props.size ? "x" : null;
  const style = {
    getPropertyValue: (p: string) => props.get(p) ?? "",
    setProperty: (p: string, v: string) => (props.set(p, v), (attr = "x")),
    removeProperty: (p: string) => props.delete(p),
    get length() {
      return props.size;
    },
  };
  return { style, props, closest: () => (inSkipped ? {} : null), removeAttribute: () => (attr = null), get attr() { return attr; } };
}

// (How a real page paints them; it has a value for every one of SVG_PAINT.)
const painted: Record<string, string> = { fill: "none", "fill-opacity": "1", stroke: "rgb(26, 26, 26)", "stroke-width": "1.25px", "stroke-opacity": "1", "stroke-dasharray": "100px, 100px", "stroke-dashoffset": "100px", "stroke-linecap": "butt", "stroke-linejoin": "miter", opacity: "1", visibility: "visible" };

const card = (lines: ReturnType<typeof line>[]) =>
  ({ querySelectorAll: (q: string) => (expect(q).toBe("svg *"), lines), querySelector: () => null, getAnimations: () => [] }) as unknown as HTMLElement;

beforeEach(() => {
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (p: string) => painted[p] ?? "", backgroundColor: "white" }));
  vi.stubGlobal("document", { documentElement: {} });
  toBlob.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("Save as a picture: drawings keep their paint", () => {
  it("each line is given how it is painted, and gets it all back after", async () => {
    const { pinDrawings } = await import("./snapshot");
    const track = line(), part = line({ "stroke-dashoffset": "50" }), icon = line({}, true);
    const unpin = pinDrawings(card([track, part, icon]));
    expect(track.props.get("fill")).toBe("none");
    expect(track.props.get("stroke")).toBe("rgb(26, 26, 26)");
    // Its progress, already written on it, is left as it is.
    expect(part.props.get("stroke-dashoffset")).toBe("50");
    expect(part.props.get("fill")).toBe("none");
    // A drawing in a part the picture leaves out (the ⋯, the row's buttons) isn't touched.
    expect(icon.props.size).toBe(0);
    unpin();
    expect([...track.props.keys()]).toEqual([]);
    expect(track.attr).toBe(null);
    expect([...part.props.entries()]).toEqual([["stroke-dashoffset", "50"]]);
    expect(part.attr).toBe("x");
  });

  it("the note's dot is its dot, though the card is pointed at (a small page then), and is given back", async () => {
    const { pinDot } = await import("./snapshot");
    const dot = line({ background: "red" });
    const root = { querySelector: (q: string) => (q === ".head .dot.plain > .swatch" ? dot : null) } as unknown as HTMLElement;
    const unpin = pinDot(root);
    expect([dot.props.get("opacity"), dot.props.get("transition")]).toEqual(["1", "none"]);
    unpin();
    expect([...dot.props.keys()]).toEqual(["background"]);
    // (The page itself is left out.)
    const src = Object.values(import.meta.glob<string>("./snapshot.ts", { query: "?raw", import: "default", eager: true }))[0];
    expect(src).toMatch(/const SKIP = \[[^\]]*"leaf"\];/);
    expect(src).toMatch(/node instanceof Element && SKIP/);
  });

  it("a drawing that fails still gives every line back", async () => {
    const { saveNotePicture } = await import("./snapshot");
    const track = line();
    toBlob.mockImplementation(async () => {
      expect(track.props.get("fill")).toBe("none");
      throw new Error("no");
    });
    await expect(saveNotePicture(card([track]), "n")).rejects.toThrow("no");
    expect(toBlob).toHaveBeenCalledTimes(1);
    expect(track.props.size).toBe(0);
  });

  it("two saves of one card: the second waits, and finds its lines painted", async () => {
    const { saveNotePicture } = await import("./snapshot");
    const track = line();
    const seen: (string | undefined)[] = [];
    let release!: () => void;
    toBlob.mockImplementationOnce(() => new Promise((r) => (release = () => (seen.push(track.props.get("fill")), r(null)))));
    toBlob.mockImplementationOnce(async () => (seen.push(track.props.get("fill")), null));
    const one = saveNotePicture(card([track]), "a"), two = saveNotePicture(card([track]), "b");
    await vi.waitFor(() => expect(toBlob).toHaveBeenCalledTimes(1));
    release();
    // (No blob comes back from the fake drawer: each save then says it couldn't draw the note.)
    await expect(one).rejects.toThrow();
    await expect(two).rejects.toThrow();
    expect(seen).toEqual(["none", "none"]);
    expect(track.props.size).toBe(0);
  });

  it("a drawer that never answers is given up after 30 seconds: lines given back, the next save draws", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 0));
    try {
      const { saveNotePicture } = await import("./snapshot");
      const track = line();
      toBlob.mockImplementationOnce(() => new Promise(() => {}));
      toBlob.mockImplementationOnce(async () => new Blob(["x"]));
      const one = saveNotePicture(card([track]), "a");
      const failed = expect(one).rejects.toThrow("Couldn’t draw the note.");
      const two = saveNotePicture(card([line()]), "b");
      await vi.advanceTimersByTimeAsync(25_000);
      expect(track.props.get("fill")).toBe("none");
      expect(toBlob).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(6_000);
      await failed;
      expect(track.props.size).toBe(0);
      await two;
      expect(toBlob).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("with the panel hidden (no frames), the drawer isn't given up", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", () => 0);
    try {
      const { saveNotePicture } = await import("./snapshot");
      let answer!: (b: Blob) => void;
      toBlob.mockImplementationOnce(() => new Promise((r) => (answer = r)));
      const one = saveNotePicture(card([line()]), "a");
      await vi.advanceTimersByTimeAsync(120_000);
      answer(new Blob(["x"]));
      await one;
    } finally {
      vi.useRealTimers();
    }
  });

  it("a done note's count stays on one line where the board shows it so, and only there", async () => {
    const { pinCount } = await import("./snapshot");
    const note = (tops: number[]) => {
      const words = { ...line(), querySelectorAll: () => tops.map((offsetTop) => ({ offsetTop })) };
      return { words, root: { querySelector: () => words } as unknown as HTMLElement };
    };
    const side = note([0, 0]), under = note([0, 18]), alone = note([0]);
    const undo = pinCount(side.root);
    expect(side.words.props.get("flex-wrap")).toBe("nowrap");
    undo();
    expect(side.words.props.size).toBe(0);
    for (const n of [under, alone]) {
      pinCount(n.root)();
      expect(n.words.props.size).toBe(0);
    }
  });
  it("the page's mark stays at the head's end without the fold's arrow, and its styles are given back", async () => {
    const { pinMark } = await import("./snapshot");
    const end = line();
    const undo = pinMark({ querySelector: (q: string) => (q === ".head .end" ? end : null) } as unknown as HTMLElement);
    expect(end.props.get("justify-content")).toBe("flex-end");
    undo();
    expect(end.props.size).toBe(0);
    pinMark({ querySelector: () => null } as unknown as HTMLElement)();
  });
});
