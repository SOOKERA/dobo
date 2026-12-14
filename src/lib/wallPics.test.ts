// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The Wall W2b, pure and small parts: new pictures laid in a row; which file a picture shows
// (near, far, a small original, a moving one still until hovered, the tile); a made copy that
// does instead; how far from the view; a corner pulled (its shape kept, Shift free); the switch's
// count and its card; what a drop on the Wall's paper takes and where a paste goes; the ladder's
// asks (at most 2 out, nearest first, an answer no longer wanted told to no one) and the decodes
// (at most 4 at once); the Viewer's wall source following the wall.
import { beforeAll, describe, expect, it } from "vitest";
import { testStore } from "./testStore";
import { COUNT_THUMBS, PasteAim, cornerResize, countCard, madeInstead, maybeMoving, naturalBox, pasteGoes, pictureShows, readingPictures, rowCentres, standIn, takeOutWidth, tierOf, wallCount, wallDrop } from "./wallPics";
import { Decodes, Ladder, type LadderApi, type RungAnswer } from "./thumbs.svelte";
import type { WallItem } from "./types";

// (The Viewer's module loads the store, so the browser's globals are stood in for first.)
let followWall: typeof import("./viewer.svelte").followWall;
let wallPictures: typeof import("./viewer.svelte").wallPictures;
beforeAll(async () => {
  await testStore();
  ({ followWall, wallPictures } = await import("./viewer.svelte"));
});

function pic(id: string, x: number, y: number, w = 200, h = 150, over: Partial<WallItem> = {}): WallItem {
  return { id, board: "1", kind: "picture", note_id: null, path: `C:\\p\\${id}.jpg`, sha256: null, px_w: 4000, px_h: 3000, text: null, x, y, w, h, rotation: 0, z: 0, style: {}, created_at: 0, deleted_at: null, ...over };
}

/** A promise and its ends, to answer a call when a test says so. */
function later<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("new pictures in a row", () => {
  it("centred on the point, left to right, their tops lined up, 24 apart", () => {
    const c = rowCentres(
      [
        { w: 480, h: 360 },
        { w: 200, h: 480 },
        { w: 100, h: 100 },
      ],
      { x: 1000, y: 500 },
    );
    // Total 480 + 200 + 100 + 2 × 24 = 828: from 586 to 1414.
    expect(c[0].x - 240).toBe(586);
    expect(c[2].x + 50).toBe(1414);
    expect(c[1].x - 100).toBe(586 + 480 + 24);
    // Tops at 500 − 480 / 2 = 260.
    expect([c[0].y - 180, c[1].y - 240, c[2].y - 50]).toEqual([260, 260, 260]);
  });

  it("one alone is centred on the point", () => {
    expect(rowCentres([{ w: 300, h: 200 }], { x: 10, y: 20 })).toEqual([{ x: 10, y: 20 }]);
    expect(rowCentres([], { x: 0, y: 0 })).toEqual([]);
  });

  it("at their natural size, the long side 480 at most (as Rust opens them)", () => {
    expect(naturalBox({ w: 6000, h: 4000 })).toEqual({ w: 480, h: 320 });
    expect(naturalBox({ w: 300, h: 600 })).toEqual({ w: 240, h: 480 });
    expect(naturalBox({ w: 200, h: 100 })).toEqual({ w: 200, h: 100 });
    expect(naturalBox(null)).toEqual({ w: 480, h: 360 });
    expect(takeOutWidth({ w: 1024, h: 768 })).toBe(480);
    expect(takeOutWidth({ w: 300, h: 900 })).toBe(160);
  });
});

describe("which file a picture shows", () => {
  const photo = pic("a", 0, 0, 300, 200, { px_w: 6000, px_h: 4000 });
  const o = { tier: "near" as const, zoom: 1, dpr: 1, live: false, moving: null };

  it("near: the rung its box takes on screen at the zoom settled; far: the smallest", () => {
    expect(pictureShows(photo, o)).toBe(512);
    expect(pictureShows(photo, { ...o, zoom: 3 })).toBe(1024);
    expect(pictureShows(photo, { ...o, zoom: 3, dpr: 2 })).toBe(2048);
    expect(pictureShows(photo, { ...o, zoom: 0.25 })).toBe(256);
    expect(pictureShows(photo, { ...o, tier: "far", zoom: 4 })).toBe(256);
  });

  it("a small still original is its own rung; never one that may move until it says it is still", () => {
    const small = pic("s", 0, 0, 480, 360, { path: "C:\\p\\s.png", px_w: 800, px_h: 600 });
    // (480 world px at 200 %: 960 on screen, past its own 800: it is its own rung.)
    expect(pictureShows(small, { ...o, zoom: 2, moving: null })).toBe("original");
    expect(pictureShows(small, { ...o, moving: null })).toBe(512);
    // (A PNG may be an APNG: not known yet, it shows its still copy.)
    expect(pictureShows(small, { ...o, zoom: 2, moving: undefined })).toBe(512);
    const tiny = pic("t", 0, 0, 200, 200, { path: "C:\\p\\t.gif", px_w: 200, px_h: 200 });
    expect(pictureShows(tiny, { ...o, moving: undefined })).toBe("none");
    expect(pictureShows(tiny, { ...o, moving: null })).toBe("original");
  });

  it("a moving one: still, its original only hovered or selected and up to 8 MB", () => {
    const gif = pic("g", 0, 0, 480, 360, { path: "C:\\p\\g.gif", px_w: 800, px_h: 600 });
    expect(pictureShows(gif, { ...o, moving: 2_000_000 })).toBe(512);
    expect(pictureShows(gif, { ...o, moving: 2_000_000, live: true })).toBe("original");
    expect(pictureShows(gif, { ...o, moving: 9_000_000, live: true })).toBe(512);
    // (Not known yet, hovered: still.)
    expect(pictureShows(gif, { ...o, moving: undefined, live: true })).toBe(512);
  });

  it("over 100 MP or unreadable: the tile", () => {
    expect(pictureShows(pic("h", 0, 0, 300, 200, { px_w: 12000, px_h: 9000 }), o)).toBe("tile");
    expect(pictureShows(pic("u", 0, 0, 300, 200, { px_w: null, px_h: null }), o)).toBe("tile");
  });

  it("which files may move", () => {
    expect(["a.gif", "a.GIF", "a.webp", "a.png", "a.apng", "data:image/gif;base64,x", "data:image/png;base64,x"].every(maybeMoving)).toBe(true);
    expect(["a.jpg", "a.jpeg", "a.bmp", "data:image/jpeg;base64,x", "mock-wall:1:2x3.jpg", "", null].some(maybeMoving)).toBe(false);
  });

  it("a copy made already a little bigger does instead; meanwhile, the biggest made below", () => {
    expect(madeInstead(512, [256, 1024])).toBe(1024);
    expect(madeInstead(256, [1024])).toBeNull();
    expect(madeInstead(512, [512, 1024])).toBe(512);
    expect(standIn(1024, [256, 512, 2048])).toBe(512);
    expect(standIn(256, [512])).toBeNull();
  });
});

describe("how far from the view", () => {
  const cam = { x: 0, y: 0, zoom: 1 };
  const stage = { w: 1000, h: 800 };
  it("in view or within a screen: near; within two: far (its smallest); beyond: not drawn", () => {
    expect(tierOf({ x: 100, y: 100, w: 10, h: 10 }, cam, stage)).toBe("near");
    expect(tierOf({ x: 1900, y: 100, w: 10, h: 10 }, cam, stage)).toBe("near");
    expect(tierOf({ x: 2500, y: 100, w: 10, h: 10 }, cam, stage)).toBe("far");
    expect(tierOf({ x: 3100, y: 100, w: 10, h: 10 }, cam, stage)).toBeNull();
    expect(tierOf({ x: 100, y: -1300, w: 10, h: 10 }, cam, stage)).toBe("far");
    expect(tierOf({ x: 100, y: -2000, w: 10, h: 10 }, cam, stage)).toBeNull();
    // (At 25 %, a screen is four times the world.)
    expect(tierOf({ x: 7900, y: 100, w: 10, h: 10 }, { x: 0, y: 0, zoom: 0.25 }, stage)).toBe("near");
  });
});

describe("a corner pulled", () => {
  const b = { x: 100, y: 100, w: 400, h: 200 };
  it("keeps its shape, the opposite corner staying, whichever corner", () => {
    const br = cornerResize(b, "br", 100, 0, false);
    expect(br).toEqual({ x: 100, y: 100, w: 500, h: 250 });
    const tl = cornerResize(b, "tl", -40, -100, false);
    // (Pulled more on y, half as tall again: so is its width.)
    expect(tl).toEqual({ x: -100, y: 0, w: 600, h: 300 });
    expect(tl.x + tl.w).toBe(500);
    const tr = cornerResize(b, "tr", -200, 0, false);
    expect(tr).toEqual({ x: 100, y: 200, w: 200, h: 100 });
    const bl = cornerResize(b, "bl", 0, 100, false);
    expect([bl.x + bl.w, bl.y, bl.w / bl.h]).toEqual([500, 100, 2]);
  });
  it("Shift frees it; never under 24 on its short side", () => {
    expect(cornerResize(b, "br", 100, -50, true)).toEqual({ x: 100, y: 100, w: 500, h: 150 });
    const tiny = cornerResize(b, "br", -1000, -1000, false);
    expect([tiny.w, tiny.h]).toEqual([48, 24]);
    expect(cornerResize(b, "tl", 1000, 0, true)).toEqual({ x: 476, y: 100, w: 24, h: 200 });
  });
});

describe("the switch's count", () => {
  const rows = [pic("p1", 500, 0), pic("p2", 0, 0), { ...pic("w", 0, 400), kind: "words" as const }, { ...pic("z", 0, 600), kind: "zone" as const }, { ...pic("n", 0, 0), kind: "note" as const, note_id: 3 }];
  it("its pictures, words and zones (never its notes); none: 0, hidden", () => {
    expect(wallCount(rows)).toEqual({ pictures: 2, words: 1, zones: 1, total: 4 });
    expect(wallCount([{ kind: "note" }]).total).toBe(0);
    expect(wallCount([]).total).toBe(0);
  });
  it("its card: up to 6 pictures in reading order, then what else", () => {
    const many = Array.from({ length: 9 }, (_, i) => pic(`m${i}`, (8 - i) * 300, 1000));
    const c = countCard([...many, ...rows]);
    expect(c.shown.length).toBe(COUNT_THUMBS);
    // Left to right in their row.
    expect(c.shown[0].id).toBe("p2");
    expect(c.more).toBe(11 - COUNT_THUMBS);
    expect([c.words, c.zones]).toEqual([1, 1]);
    expect(readingPictures([pic("b", 0, 300), pic("a", 900, 0)]).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("a drop and a paste on the Wall", () => {
  it("a drop takes its pictures; no file at all: copy and paste; other files only: said", () => {
    expect(wallDrop(["C:\\a.jpg", "C:\\b.pdf", "C:\\c.GIF"])).toEqual({ pictures: ["C:\\a.jpg", "C:\\c.GIF"], said: "some-left" });
    expect(wallDrop([])).toEqual({ pictures: [], said: "browser" });
    expect(wallDrop(["C:\\b.pdf", "C:\\page.url"])).toEqual({ pictures: [], said: "only-pictures" });
  });
  it("a paste: into the note under the pointer, else at the pointer over the paper, else the middle", () => {
    expect(pasteGoes({ note: 4, pointer: { x: 1, y: 2 } })).toEqual({ to: "note", note: 4 });
    expect(pasteGoes({ note: null, pointer: { x: 1, y: 2 } })).toEqual({ to: "pointer", at: { x: 1, y: 2 } });
    expect(pasteGoes({ note: null, pointer: null })).toEqual({ to: "middle" });
  });
  it("a paste follows the pointer: into the card it is over, exactly at it over the paper, in free room once it has left the window", () => {
    const aim = new PasteAim();
    const paper = { x: 300, y: 120 };
    // (Nothing crossed yet, the pointer off the paper: free room in view.)
    expect(aim.goes(null)).toEqual({ to: "middle" });
    // Over a card (any element inside it names it), even with the paper's pointer known.
    aim.over("12");
    expect(aim.goes(paper)).toEqual({ to: "note", note: 12 });
    // From one of its lines to another: still that card.
    aim.out(true);
    aim.over("12");
    expect(aim.goes(paper)).toEqual({ to: "note", note: 12 });
    // Onto bare paper: exactly there.
    aim.out(true);
    aim.over(undefined);
    expect(aim.goes(paper)).toEqual({ to: "pointer", at: paper });
    // Over another card, then out of the window (the Wall's pointer let go as it leaves its stage):
    // never the last card crossed, free room in view.
    aim.over("7");
    expect(aim.note).toBe(7);
    aim.out(false);
    expect(aim.note).toBeNull();
    expect(aim.goes(null)).toEqual({ to: "middle" });
    // Back in, over the paper, then a card again.
    aim.over(null);
    expect(aim.goes(paper)).toEqual({ to: "pointer", at: paper });
    aim.over("7");
    expect(aim.goes(null)).toEqual({ to: "note", note: 7 });
    // A card's name that is no number names no card.
    aim.over("");
    expect(aim.note).toBeNull();
    aim.over("x");
    expect(aim.note).toBeNull();
  });
  it("App follows the pointer with it, over and out of its shell, and pastes into its card only", () => {
    const app = import.meta.glob<string>("/src/App.svelte", { query: "?raw", import: "default", eager: true })["/src/App.svelte"];
    expect(app).toMatch(/onpointerover=\{onPointerOver\}\s*onpointerout=\{onPointerOut\}/);
    expect(app).toMatch(/pasteAim\.over\(\(e\.target as HTMLElement\)\.closest<HTMLElement>\("\[data-drop-note\]"\)\?\.dataset\.dropNote\)/);
    expect(app).toMatch(/pasteAim\.out\(to instanceof Node && \(e\.currentTarget as HTMLElement\)\.contains\(to\)\)/);
    expect(app).toMatch(/const hoverNote = pasteAim\.note;/);
    expect(app).not.toMatch(/let hoverNote/);
    const view = import.meta.glob<string>("/src/components/wall/WallView.svelte", { query: "?raw", import: "default", eager: true })["/src/components/wall/WallView.svelte"];
    expect(view).toMatch(/onpointerleave=\{\(\) => \(pointer = null\)\}/);
  });
});

describe("the ladder's asks", () => {
  function api() {
    const calls: { path: string; long: number; answer: ReturnType<typeof later<string | null>> }[] = [];
    const a: LadderApi = {
      wallThumb: (path, long) => {
        const answer = later<string | null>();
        calls.push({ path, long, answer });
        return answer.promise;
      },
      wallMoving: async () => null,
    };
    return { a, calls };
  }

  it("at most 2 out at once, the nearest the view's middle first", async () => {
    const { a, calls } = api();
    const l = new Ladder();
    const got: string[] = [];
    for (const [k, rank] of [
      ["far", 900],
      ["near", 10],
      ["mid", 300],
      ["nearer", 5],
    ] as const)
      l.ask(a, k, 256, () => rank, (f) => got.push(`${k}:${f}`));
    // (The first is asked at once; then the nearest of those waiting.)
    expect(calls.map((c) => c.path)).toEqual(["far", "near"]);
    expect(l.out).toBe(2);
    calls[1].answer.resolve("near.L256");
    await flush();
    expect(calls.map((c) => c.path)).toEqual(["far", "near", "nearer"]);
    expect(l.out).toBe(2);
    calls[0].answer.resolve("far.L256");
    calls[2].answer.resolve("nearer.L256");
    await flush();
    calls[3].answer.resolve(null);
    await flush();
    expect(l.peak).toBe(2);
    expect(got).toEqual(["near:near.L256", "far:far.L256", "nearer:nearer.L256", "mid:null"]);
    // Answered: known, told at once, never asked again.
    expect(l.known("near", 256)).toBe("near.L256");
    let again = "";
    l.ask(a, "near", 256, () => 0, (f) => (again = f!));
    expect([again, calls.length]).toEqual(["near.L256", 4]);
  });

  it("no longer wanted: out of the queue; out already, its answer kept and told to no one", async () => {
    const { a, calls } = api();
    const l = new Ladder();
    const told: string[] = [];
    const stopA = l.ask(a, "a", 512, () => 0, () => told.push("a"));
    l.ask(a, "b", 512, () => 1, () => told.push("b"));
    const stopC = l.ask(a, "c", 512, () => 2, () => told.push("c"));
    stopC();
    stopA();
    calls[0].answer.resolve("a.L512");
    await flush();
    calls[1].answer.resolve("b.L512");
    await flush();
    expect(calls.map((c) => c.path)).toEqual(["a", "b"]);
    expect(told).toEqual(["b"]);
    expect(l.known("a", 512)).toBe("a.L512");
    expect(l.known("c", 512)).toBeUndefined();
  });

  it("two asking for one rung: one call, both told; null (Ok(None)) is 'can't be', kept", async () => {
    const { a, calls } = api();
    const l = new Ladder();
    const told: RungAnswer[] = [];
    l.ask(a, "x", 1024, () => 0, (f) => told.push(f));
    l.ask(a, "x", 1024, () => 0, (f) => told.push(f));
    expect(calls.length).toBe(1);
    calls[0].answer.resolve(null);
    await flush();
    expect(told).toEqual([null, null]);
    expect(l.known("x", 1024)).toBeNull();
    expect(l.made("x", [256])).toEqual([256]);
  });

  it("a refusal (Rust's passing fault) is never kept: asked again after a moment, then 'not just now', and again at the next ask (audit M1)", async () => {
    const { a, calls } = api();
    const l = new Ladder(2, [5]);
    const told: RungAnswer[] = [];
    l.ask(a, "x", 1024, () => 0, (f) => told.push(f));
    calls[0].answer.reject("the picture is held by another program");
    await flush();
    // Not kept, nobody told yet: tried again after its back-off.
    expect([l.known("x", 1024), told, calls.length]).toEqual([undefined, [], 1]);
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.length).toBe(2);
    calls[1].answer.reject("still held");
    await flush();
    // Past its last try: told "not just now", still not kept.
    expect([told, l.known("x", 1024)]).toEqual([[undefined], undefined]);
    // The next ask (the view settles again) asks Rust again, and a good answer is kept.
    l.ask(a, "x", 1024, () => 0, (f) => told.push(f));
    expect(calls.length).toBe(3);
    calls[2].answer.resolve("x.L1024");
    await flush();
    expect([told, l.known("x", 1024)]).toEqual([[undefined, "x.L1024"], "x.L1024"]);
  });

  it("while a gesture is under way only the smallest rungs go out; the rest as it settles (audit M3)", async () => {
    const { a, calls } = api();
    const l = new Ladder();
    l.hold(true);
    l.ask(a, "big", 1024, () => 0, () => {});
    l.ask(a, "huge", 2048, () => 0, () => {});
    l.ask(a, "small", 256, () => 9, () => {});
    expect(calls.map((c) => `${c.path}|${c.long}`)).toEqual(["small|256"]);
    l.hold(false);
    expect(calls.map((c) => `${c.path}|${c.long}`)).toEqual(["small|256", "big|1024"]);
    calls[0].answer.resolve("s");
    await flush();
    expect(calls.map((c) => `${c.path}|${c.long}`)).toEqual(["small|256", "big|1024", "huge|2048"]);
  });

  it("whether a picture moves: asked once, 2 at most at once; a refusal is 'not known' (held still)", async () => {
    let out = 0;
    let peak = 0;
    let calls = 0;
    const waits: (() => void)[] = [];
    const a: LadderApi = {
      wallThumb: async () => null,
      wallMoving: (path) => {
        calls++;
        out++;
        peak = Math.max(peak, out);
        return new Promise((res, rej) =>
          waits.push(() => {
            out--;
            if (path === "bad.gif") rej("busy");
            else res(path === "m.gif" ? 3000 : null);
          }),
        );
      },
    };
    const l = new Ladder();
    const p = ["m.gif", "s.png", "bad.gif", "m.gif"].map((x) => l.moving(a, x));
    await flush();
    expect(calls).toBe(2);
    while (waits.length) {
      waits.shift()!();
      await flush();
    }
    expect(await Promise.all(p)).toEqual([3000, null, undefined, 3000]);
    expect([calls, peak]).toEqual([3, 2]);
  });
});

describe("the decodes", () => {
  it("at most 4 at once; one no longer wanted as its turn comes is never decoded", async () => {
    const waits: (() => void)[] = [];
    const decoded: string[] = [];
    let running = 0;
    let peak = 0;
    const d = new Decodes(4, (url) => {
      running++;
      peak = Math.max(peak, running);
      decoded.push(url);
      return new Promise((r) =>
        waits.push(() => {
          running--;
          r();
        }),
      );
    });
    let wanted6 = true;
    const runs = Array.from({ length: 8 }, (_, i) => d.run(`u${i}`, () => (i === 6 ? wanted6 : true)));
    await flush();
    expect([running, d.running]).toEqual([4, 4]);
    wanted6 = false;
    while (waits.length) {
      waits.shift()!();
      await flush();
    }
    const ok = await Promise.all(runs);
    expect(peak).toBe(4);
    expect(d.peak).toBe(4);
    expect(decoded).not.toContain("u6");
    expect(ok).toEqual([true, true, true, true, true, true, false, true]);
    expect(d.running).toBe(0);
  });

  it("one that can't be decoded: false, its turn handed on", async () => {
    const d = new Decodes(1, (url) => (url === "bad" ? Promise.reject(new Error("x")) : Promise.resolve()));
    expect(await Promise.all([d.run("bad"), d.run("good")])).toEqual([false, true]);
  });
});

describe("the Viewer's wall source", () => {
  it("the wall's pictures still on it, in the order it opened with; the one shown kept as the list changes", () => {
    const a = pic("a", 0, 0);
    const b = pic("b", 300, 0);
    const c = pic("c", 0, 400);
    const ids = ["a", "b", "c"];
    const all = new Map([a, b, c].map((r) => [r.id, r]));
    const w = wallPictures(ids, all);
    expect(w.ids).toEqual(ids);
    expect(w.pics.map((p) => [p.id, p.path])).toEqual([
      [-1, a.path],
      [-2, b.path],
      [-3, c.path],
    ]);
    // "b" removed (or put in a note): it leaves; "c" shown stays shown.
    const less = wallPictures(ids, new Map([a, c].map((r) => [r.id, r])));
    expect(less.ids).toEqual(["a", "c"]);
    expect(less.pics.map((p) => p.id)).toEqual([-1, -3]);
    expect(followWall(less.ids, "c", 2)).toBe(1);
    // The one shown removed: the one that took its place; the last: the one before.
    expect(followWall(less.ids, "b", 1)).toBe(1);
    expect(followWall(["a"], "c", 2)).toBe(0);
    expect(followWall([], "a", 0)).toBe(-1);
    // Brought back by Undo: in its place again.
    expect(wallPictures(ids, all).ids.indexOf("b")).toBe(1);
  });
});
