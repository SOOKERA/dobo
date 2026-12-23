// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's walls (backendMock.ts): the rows and threads kept with the rest of the preview's
// notes, with Rust's rules (wall.rs, as the design notes' contract says them): a write is all or
// nothing and answers the rows it touched, whole, in the order sent; a create of a note row answers
// its live row as it is, else brings its newest tombstoned row back at its old spot; nothing is
// ever deleted, only tombstoned (a row tombstoned again keeps the time it first went); pin and
// unpin bring back the exact rows when given them; a new row's z is above every row of its wall,
// tombstoned ones too (the first is 0); spots beyond WORLD_MAX, sizes below 0, styles and bends
// that aren't objects are refused, and so is a picture whose box as stored would reach past the
// world (wall.rs `insert`); a pencil stroke (W9) only on a live picture of its wall, its points
// and colour checked (wall.rs `check_ink`), and a picture's copy brings its strokes, answered after
// the rows sent; `wall_write` answers its rows without `ladder` (Rust attaches
// it only when the notes are read and to the picture commands' answers); `wallThumb` refuses a
// size off the ladder and answers null (none, for good) for a file that isn't one of the preview's
// pictures, and `wallMoving` null (still) for one.
//
// Its pictures are drawn, never fetched: a sample picture's path names its seed and its natural
// size (4 to 24 MP, as photos are), and each ladder size is drawn when first asked for, after a
// short wait as Rust's thumbs thread would take, then kept (an object URL). The original is drawn
// only when something shows it (the Viewer), so a heavy wall costs what the real one would.
//
// ?wall=sample: the board "Chenby Co" (Work › Clients) as the mock-ups show it: 5 notes, a zone of
// 7 pictures, words, 4 threads, the first one's card all done (its next one wakes). ?wall=heavy:
// the board "Heavy wall" (Work), 300 notes, 200 pictures, 120 threads, 40 words, 15 zones, for
// speed. Each is made once (the preview's board keeps it), and opens on its Wall.
import { blankItem, PICTURE_MAX, tooBig } from "./backend";
import { INK_POINTS_MAX } from "./wallStyle";
import type { Everything, Item, LinkPatch, Note, Picture, Place, Thumb, WallItem, WallLink, WallPatch, WallSaved, WallSpot } from "./types";

const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A ULID as Rust makes them (26 characters, Crockford base32: 48 bits of ms, 80 random). */
export function ulid(now = Date.now()): string {
  let t = Math.max(0, Math.floor(now));
  let time = "";
  for (let i = 0; i < 10; i++) {
    time = B32[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let rand = "";
  for (let i = 0; i < 16; i++) rand += B32[Math.floor(Math.random() * 32)];
  return time + rand;
}

/** A speed run of the preview (`?speedrun`): its own costs kept out of the frames measured. */
const SPEED_RUN = typeof location !== "undefined" && new URLSearchParams(location.search).has("speedrun");

/** A drawn picture's path: `mock-wall:<seed>:<w>x<h>.jpg`. */
const DRAWN = /^mock-wall:(\d+):(\d+)x(\d+)\.\w+$/;
export const drawnPath = (seed: number, w: number, h: number) => `mock-wall:${seed}:${w}x${h}.jpg`;

/** A small seeded random (the same picture each time). */
function seeded(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Paints a sample picture at w × h: a soft sky, a floor, a few blobs (as a reference photo might
 * be: shapes and colour, no detail). */
function paint(c: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const r = seeded(seed);
  const hue = Math.floor(r() * 360);
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, `hsl(${hue},30%,82%)`);
  sky.addColorStop(1, `hsl(${(hue + 30) % 360},22%,58%)`);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = `hsl(${(hue + 200) % 360},14%,${30 + r() * 20}%)`;
  c.fillRect(0, h * (0.58 + r() * 0.2), w, h);
  for (let k = 0; k < 6; k++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (0.08 + r() * 0.25) * Math.max(w, h);
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `hsla(${(hue + k * 47) % 360},${50 + r() * 30}%,${45 + r() * 25}%,0.85)`);
    g.addColorStop(1, `hsla(${(hue + k * 47) % 360},40%,50%,0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
}

const canDraw = () => typeof document !== "undefined" && typeof document.createElement === "function";

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (!canDraw()) return null;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d");
  return c ? [cv, c] : null;
}

/** A picture's natural size (a drawn one's from its path; a pasted one's read). */
async function sizeOf(path: string): Promise<[number, number] | null> {
  const m = DRAWN.exec(path);
  if (m) return [+m[2], +m[3]];
  if (!canDraw() || typeof Image === "undefined") return null;
  const img = new Image();
  img.src = path;
  try {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  } catch {
    return null;
  }
}

/** The sha256 of some bytes, as hex (empty where the browser has no subtle crypto). */
async function sha256(bytes: Uint8Array): Promise<string> {
  try {
    const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}

/** As wall.rs `WORLD_MAX`: the farthest a thing sits from a wall's origin, the biggest it is. */
export const WORLD_MAX = 1e7;
const inWorld = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= WORLD_MAX;
const REFUSED = "That change to the wall couldn’t be made.";
const isObject = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
/** As wall.rs `check_spot`. */
const spotOk = (s: WallSpot) => inWorld(s.x) && inWorld(s.y) && inWorld(s.w) && inWorld(s.h) && Number.isFinite(s.rotation) && s.w >= 0 && s.h >= 0;
/** As wall.rs `same_file`: another letter case, slashes the other way. */
const sameFile = (a: string, b: string) => a.replace(/\//g, "\\").toLowerCase() === b.replace(/\//g, "\\").toLowerCase();
/** The shapes a file dropped in the preview is drawn in (px). */
const SHAPES: [number, number][] = [
  [3000, 2000],
  [2000, 3000],
  [2400, 2400],
  [4000, 2250],
  [1600, 1200],
];
/** thumbs.rs `LADDER`. */
const LADDER = [256, 512, 1024, 2048];

/** A new picture's box on the wall: its natural size, the long side 480 at most, centred on x, y.
 * One that can't be read: a 320 × 240 tile (as wall.rs). */
function pictureBox(px: [number, number] | null, x: number, y: number, width?: number): WallSpot {
  const [pw, ph] = px ?? [4, 3];
  let w: number;
  let h: number;
  if (width != null) {
    w = width;
    h = (width * ph) / pw;
  } else if (!px) {
    w = 320;
    h = 240;
  } else {
    const k = Math.min(1, 480 / Math.max(pw, ph));
    w = pw * k;
    h = ph * k;
  }
  return { x: x - w / 2, y: y - h / 2, w, h, rotation: 0 };
}

export interface MockKit {
  data: () => Everything;
  save: () => void;
  nextId: (table: "notes" | "items" | "pictures" | "places") => number;
}

/** The preview's wall commands over the preview's notes (`kit`). */
export function wallMock(kit: MockKit) {
  const d = () => kit.data();
  const items = () => (d().wall_items ??= []);
  const links = () => (d().wall_links ??= []);
  /** The ladder sizes drawn since the page opened, by picture (never stored, as Rust lists them). */
  const made = new Map<string, Set<number>>();
  const rungs = new Map<string, Promise<string | null>>();
  const originals = new Map<string, string>();
  const withLadder = (r: WallItem): WallItem => (r.kind === "picture" && r.path ? { ...r, ladder: [...(made.get(r.path) ?? [])].sort((a, b) => a - b) } : r);
  /** A row as `wall_write` answers it: never a `ladder`. */
  const bare = ({ ladder: _, ...r }: WallItem): WallItem => r;
  /** When each row and thread last went or came back (Rust's gone stamp), this page's: the newest
   * tombstoned row of a note is the one brought back. */
  const goneAt = new Map<string, number>();
  let goneSeq = 0;
  const setGone = <T extends { id: string; deleted_at: number | null }>(r: T, gone: boolean, now: number) => {
    r.deleted_at = gone ? (r.deleted_at ?? now) : null;
    goneAt.set(r.id, ++goneSeq);
  };
  const clone = <T>(v: T): T => structuredClone(v);
  /** Each note's picture put in from a wall: the row it came from (wall.rs `wall_pinned`; kept
   * with the preview's notes, never read by the page). */
  const ties = () => ((d() as Everything & { wall_pinned?: Record<number, string> }).wall_pinned ??= {});
  /** For a picture put in before ties were kept: the row of its file on `board` gone with strokes
   * still on it that no note's picture is tied to, the one that went nearest the moment the
   * note's picture was `made`, then the newest (wall.rs `went_with_strokes`). */
  const wentWithStrokes = (board: string, path: string, made: number, onIt: (id: string) => WallItem[]): string | undefined => {
    const tied = new Set(d().pictures.map((p) => ties()[p.id]).filter(Boolean));
    return items()
      .filter((r) => r.kind === "picture" && r.deleted_at != null && r.board === board && !!r.path && sameFile(r.path, path) && !tied.has(r.id) && onIt(r.id).length)
      .sort((a, b) => Math.abs(a.deleted_at! - made) - Math.abs(b.deleted_at! - made) || b.deleted_at! - a.deleted_at! || (goneAt.get(b.id) ?? 0) - (goneAt.get(a.id) ?? 0) || (a.id < b.id ? 1 : -1))[0]?.id;
  };

  /** A board key Rust takes: a main board, or a board that exists. */
  const boardOk = (key: string) => key === "main:work" || key === "main:personal" || (/^\d+$/.test(key) && (d().places ?? []).some((p) => p.id === Number(key) && p.kind === "board"));
  /** A new row's z on `board`: above every row there, tombstoned ones too; the first is 0 (wall.rs
   * `top_z`). */
  const topZ = (list: WallItem[], board: string) => {
    const top = list.filter((r) => r.board === board).reduce((m, r) => Math.max(m, r.z), -Infinity);
    return Number.isFinite(top) ? top + 1 : 0;
  };

  /** As at the app's start, wall.rs `prune`: rows of notes that are gone, and rows and threads of
   * boards that are gone, are tombstoned (a key it can't read is left alone; archived notes keep
   * theirs). */
  const prune = () => {
    const now = Date.now();
    const notes = new Set(d().notes.map((n) => n.id));
    const gone = (key: string) => /^\d+$/.test(key) && !(d().places ?? []).some((p) => p.id === Number(key) && p.kind === "board");
    let changed = false;
    // (A gone wall's strokes that can be read are left to the strokes' rule below: those waiting
    // for a picture in a note go with it to whichever wall it is taken out onto. Tie round.)
    const readable = (r: WallItem) => r.kind === "ink" && typeof (r.style as { on?: unknown }).on === "string";
    d().wall_items = items().map((r) => {
      if (r.deleted_at != null || !((gone(r.board) && !readable(r)) || (r.kind === "note" && r.note_id != null && !notes.has(r.note_id)))) return r;
      changed = true;
      return { ...r, deleted_at: now };
    });
    // (Strokes whose picture is gone: wall.rs `orphan_strokes`. Those waiting for a picture in a
    // note stay: on the row its tie names, or, put in before ties, while a note has its file.)
    const pics = new Set(items().filter((r) => r.kind === "picture" && r.deleted_at == null).map((r) => `${r.id}|${r.board}`));
    const tied = new Set(d().pictures.map((p) => ties()[p.id]).filter(Boolean));
    // (Only notes' pictures with no tie: a tied one keeps its own row's strokes alone. Audit A1.)
    const inNotes = d().pictures.filter((p) => !ties()[p.id]).map((p) => p.path);
    const inANote = (id: string, board: string) => {
      const p = items().find((r) => r.id === id && r.kind === "picture" && r.board === board);
      return !!p?.path && inNotes.some((x) => sameFile(x, p.path!));
    };
    d().wall_items = items().map((r) => {
      const on = r.kind === "ink" && r.deleted_at == null ? (r.style as { on?: unknown }).on : undefined;
      if (typeof on !== "string" || pics.has(`${on}|${r.board}`) || tied.has(on) || inANote(on, r.board)) return r;
      changed = true;
      return { ...r, deleted_at: now };
    });
    d().wall_links = links().map((l) => {
      if (l.deleted_at != null || !gone(l.board)) return l;
      changed = true;
      return { ...l, deleted_at: now };
    });
    // (The ties of notes' pictures gone for good.)
    const kept = new Set(d().pictures.map((p) => String(p.id)));
    for (const k of Object.keys(ties()))
      if (!kept.has(k)) {
        delete ties()[Number(k)];
        changed = true;
      }
    if (changed) kit.save();
  };

  const write = (patches: WallPatch[], linkPatches: LinkPatch[]): WallSaved => {
    const now = Date.now();
    // (All or nothing: worked on copies, kept only when every change could be made. Each row
    // changed is copied as it is changed, never the whole wall: the heavy wall's strokes made a
    // copy of it all cost the preview a long frame at each write, which the app never has. W9 fix
    // round, audit M3.)
    const list = items().slice();
    const threads = links().slice();
    // (A row patched twice in one write is copied twice: the answer's first object for it is then
    // its state between the two. The store never sends one id twice in a write; if it ever does,
    // answer each with the row's last copy. Extra round, audit L7.)
    const own = <T extends object>(all: T[], r: T): T => {
      const i = all.indexOf(r);
      const copy = { ...r };
      if (i >= 0) all[i] = copy;
      return copy;
    };
    const saved: WallSaved = { items: [], links: [] };
    /** A copy's strokes, answered after the rows sent. */
    const besides: WallItem[] = [];
    /** A stroke's style, as wall.rs `check_ink` takes it, on a live picture of `board`. */
    const inkOk = (board: string, style: unknown) => {
      if (!isObject(style)) throw REFUSED;
      const { on, points, colour, size } = style as Record<string, unknown>;
      if (typeof on !== "string" || typeof colour !== "string" || !colour || colour.length > 32 || !Array.isArray(points)) throw REFUSED;
      if (points.length < 2 || points.length % 2 || points.length > INK_POINTS_MAX * 2 || !points.every((v) => typeof v === "number" && Number.isFinite(v))) throw REFUSED;
      if (size !== undefined && !(typeof size === "number" && Number.isFinite(size) && size > 0 && size <= 1)) throw REFUSED;
      if (!list.some((r) => r.id === on && r.kind === "picture" && r.deleted_at == null && r.board === board)) throw "That picture isn’t there any more.";
    };
    for (const p of patches) {
      // (A copy of a live picture, wall.rs `copy_item`: the same file, its name, size and style
      // (the body's when sent), at the spot asked.)
      if (p.id == null && p.copy_of != null) {
        if (!p.board || !p.spot || !spotOk(p.spot)) throw REFUSED;
        const from = list.find((r) => r.id === p.copy_of && r.kind === "picture" && r.deleted_at == null);
        if (!from) throw "That isn’t on the wall any more.";
        if (!boardOk(p.board)) throw "That board isn’t there any more.";
        if (p.body && !isObject(p.body.style)) throw REFUSED;
        if (p.z != null && !Number.isFinite(p.z)) throw REFUSED;
        const r: WallItem = {
          ...bare(clone(from)),
          id: ulid(now),
          board: p.board,
          text: p.body ? p.body.text : from.text,
          ...p.spot,
          z: p.z ?? topZ(list, p.board),
          style: p.body ? clone(p.body.style) : clone(from.style),
          created_at: now,
          deleted_at: null,
        };
        goneAt.set(r.id, ++goneSeq);
        list.push(r);
        saved.items.push(r);
        for (const k of list.filter((x) => x.kind === "ink" && x.deleted_at == null && x.board === from.board && (x.style as { on?: unknown }).on === from.id).sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))) {
          const s: WallItem = { ...clone(k), id: ulid(now), board: p.board, z: topZ(list, p.board), style: { ...clone(k.style), on: r.id }, created_at: now, deleted_at: null };
          goneAt.set(s.id, ++goneSeq);
          list.push(s);
          besides.push(s);
        }
        continue;
      }
      if (p.id == null) {
        if (!p.board || (p.kind !== "note" && p.kind !== "words" && p.kind !== "zone" && p.kind !== "ink") || !p.spot || !spotOk(p.spot)) throw REFUSED;
        if (p.kind === "ink") inkOk(p.board, p.body?.style);
        if (!boardOk(p.board)) throw "That board isn’t there any more.";
        if (p.kind === "note") {
          if (p.note_id == null || !d().notes.some((n) => n.id === p.note_id)) throw "That note isn’t there any more.";
          const live = list.find((r) => r.kind === "note" && r.board === p.board && r.note_id === p.note_id && r.deleted_at == null);
          if (live) {
            saved.items.push(live);
            continue;
          }
          // (The newest gone: Rust's highest gone stamp, then the lower id.)
          const newest = (r: WallItem) => [goneAt.get(r.id) ?? 0, r.deleted_at ?? 0];
          const old = list
            .filter((r) => r.kind === "note" && r.board === p.board && r.note_id === p.note_id && r.deleted_at != null)
            .reduce<WallItem | null>((m, r) => {
              if (!m) return r;
              const [a, b] = [newest(r), newest(m)];
              return a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && r.id < m.id))) ? r : m;
            }, null);
          if (old) {
            const back = own(list, old);
            setGone(back, false, now);
            saved.items.push(back);
            continue;
          }
        } else if (p.body && !isObject(p.body.style)) throw REFUSED;
        if (p.z != null && !Number.isFinite(p.z)) throw REFUSED;
        const r: WallItem = {
          id: ulid(now),
          board: p.board,
          kind: p.kind,
          note_id: p.kind === "note" ? p.note_id! : null,
          path: null,
          sha256: null,
          px_w: null,
          px_h: null,
          text: p.body?.text ?? null,
          ...p.spot,
          z: p.z ?? topZ(list, p.board),
          style: p.body?.style ?? {},
          created_at: now,
          deleted_at: null,
        };
        goneAt.set(r.id, ++goneSeq);
        list.push(r);
        saved.items.push(r);
        continue;
      }
      const found = list.find((x) => x.id === p.id);
      if (!found) throw "That isn’t on the wall any more.";
      const r = own(list, found);
      if (p.gone === false && r.kind === "note" && r.deleted_at != null) {
        const live = list.find((x) => x.kind === "note" && x.board === r.board && x.note_id === r.note_id && x.deleted_at == null);
        if (live) {
          saved.items.push(live);
          continue;
        }
      }
      if (p.spot) {
        if (!spotOk(p.spot)) throw REFUSED;
        Object.assign(r, { x: p.spot.x, y: p.spot.y, w: p.spot.w, h: p.spot.h, rotation: p.spot.rotation });
      }
      if (p.z != null) {
        if (!Number.isFinite(p.z)) throw REFUSED;
        r.z = p.z;
      }
      if (p.body) {
        if (!isObject(p.body.style)) throw REFUSED;
        if (r.kind === "ink") inkOk(r.board, p.body.style);
        r.text = p.body.text;
        r.style = p.body.style;
      }
      if (p.gone != null) setGone(r, p.gone, now);
      saved.items.push(r);
    }
    saved.items.push(...besides);
    for (const p of linkPatches) {
      if (p.id == null) {
        if (!p.board || !p.from_item || !p.to_item || !p.body) throw REFUSED;
        if (p.from_item === p.to_item) throw "A thread joins two things of the same wall.";
        const a = list.find((r) => r.id === p.from_item);
        const b = list.find((r) => r.id === p.to_item);
        if (!a || !b) throw "That isn’t on the wall any more.";
        if (a.board !== p.board || b.board !== p.board) throw "A thread joins two things of the same wall.";
        if (p.body.kind !== "then" && p.body.kind !== "line") throw REFUSED;
        if (p.body.kind === "then" && (a.kind !== "note" || b.kind !== "note")) throw "Only a thread between two notes can say what comes next.";
        if (a.kind === "ink" || b.kind === "ink") throw "That thread can’t join those two.";
        if (!isObject(p.body.bend)) throw REFUSED;
        const l: WallLink = { id: ulid(now), board: p.board, from_item: a.id, to_item: b.id, kind: p.body.kind, label: p.body.label, remind: p.body.remind, bend: p.body.bend, created_at: now, deleted_at: null };
        threads.push(l);
        saved.links.push(l);
        continue;
      }
      const was = threads.find((x) => x.id === p.id);
      if (!was) throw "That thread isn’t there any more.";
      const l = own(threads, was);
      if (p.body) {
        const a = list.find((r) => r.id === l.from_item);
        const b = list.find((r) => r.id === l.to_item);
        if (!a || !b) throw "That isn’t on the wall any more.";
        if (p.body.kind !== "then" && p.body.kind !== "line") throw REFUSED;
        if (p.body.kind === "then" && (a.kind !== "note" || b.kind !== "note")) throw "Only a thread between two notes can say what comes next.";
        if (!isObject(p.body.bend)) throw REFUSED;
        Object.assign(l, { kind: p.body.kind, label: p.body.label, remind: p.body.remind, bend: p.body.bend });
      }
      if (p.gone != null) setGone(l, p.gone, now);
      saved.links.push(l);
    }
    d().wall_items = list;
    d().wall_links = threads;
    kit.save();
    return { items: saved.items.map(bare), links: saved.links };
  };

  /** A ladder size of a picture, drawn (a sample picture) or scaled down (a pasted one), once. */
  const rung = (path: string, long: number): Promise<string | null> => {
    // (As lib.rs `wall_thumb`: only ladder sizes; another file than the preview's own has none.)
    if (!LADDER.includes(long)) return Promise.reject("not a ladder size");
    if (!DRAWN.test(path) && !path.startsWith("data:image/")) return Promise.resolve(null);
    const key = `${path}|${long}`;
    const was = rungs.get(key);
    if (was) return was;
    const p = (async () => {
      const px = await sizeOf(path);
      // (A moving picture with no rung below its size gets its smallest at its own size, a still:
      // thumbs.rs `still_size`.)
      const moves = /\.gif$/i.test(path) || path.startsWith("data:image/gif");
      const own = px ? Math.max(px[0], px[1]) : 0;
      const still = moves && long === LADDER[0] && long >= own;
      if (!px || px[0] * px[1] > 100_000_000 || (long >= own && !still)) return null;
      // (Rust's thumbs thread takes a moment; the preview too. A speed run, `?speedrun`: drawn
      // 1.8 s later, between the harness's measured windows, since the app makes its rungs off the
      // page and the preview paints them on it. W7 fix round.)
      await new Promise((r) => setTimeout(r, SPEED_RUN ? 1800 : 60 + Math.random() * 80));
      const k = still ? 1 : long / own;
      const w = Math.max(1, Math.round(px[0] * k));
      const h = Math.max(1, Math.round(px[1] * k));
      const cv = canvasOf(w, h);
      if (!cv) return null;
      const m = DRAWN.exec(path);
      if (m) paint(cv[1], w, h, +m[1]);
      else {
        const img = new Image();
        img.src = path;
        await img.decode();
        cv[1].drawImage(img, 0, 0, w, h);
      }
      const blob = await new Promise<Blob | null>((r) => cv[0].toBlob(r, "image/webp", 0.85));
      if (!blob) return null;
      (made.get(path) ?? made.set(path, new Set()).get(path)!).add(long);
      return URL.createObjectURL(blob);
    })().catch(() => null);
    rungs.set(key, p);
    return p;
  };

  return {
    prune,
    /** The live rows, as `load_all` gives them (the ladder sizes drawn so far on pictures). */
    live: (): Pick<Everything, "wall_items" | "wall_links" | "walls_read"> => ({
      wall_items: items().filter((r) => r.deleted_at == null).map(withLadder),
      wall_links: links().filter((l) => l.deleted_at == null),
      walls_read: true,
    }),
    wallWrite: (patches: WallPatch[], linkPatches: LinkPatch[]): Promise<WallSaved> => {
      try {
        return Promise.resolve(clone(write(patches, linkPatches)));
      } catch (e) {
        return Promise.reject(e);
      }
    },
    wallSavePicture: async (bytes: Uint8Array, board: string, x: number, y: number, ext: string): Promise<WallItem> => {
      // (As lib.rs: the size and the hash read first, then the row.)
      if (bytes.length > PICTURE_MAX) throw tooBig();
      if (!inWorld(x) || !inWorld(y)) throw REFUSED;
      if (!boardOk(board)) throw "That board isn’t there any more.";
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const path = `data:image/${ext};base64,${btoa(bin)}`;
      const px = await sizeOf(path);
      const sha = await sha256(bytes);
      const box = pictureBox(px, x, y);
      if (!spotOk(box)) throw REFUSED;
      const now = Date.now();
      // (Pasted: marked so, as wall.rs `Came::Pasted`.)
      const r: WallItem = { id: ulid(now), board, kind: "picture", note_id: null, path, sha256: sha, px_w: px?.[0] ?? null, px_h: px?.[1] ?? null, text: null, ...box, z: topZ(items(), board), style: { pasted: true }, created_at: now, deleted_at: null };
      d().wall_items = [...items(), r];
      kit.save();
      return clone(withLadder(r));
    },
    // (A file dropped or picked in the preview: a picture drawn for it, its seed and its shape from
    // its path, copied as Rust copies one: a new row, centred on x, y. A file that isn't a picture
    // is refused, as Rust's reading of it would be.)
    wallAddPictureFile: async (path: string, board: string, x: number, y: number): Promise<WallItem> => {
      if (!/\.(png|jpe?g|gif|webp|bmp)$/i.test(path)) throw "That picture can’t be read.";
      if (!inWorld(x) || !inWorld(y)) throw REFUSED;
      if (!boardOk(board)) throw "That board isn’t there any more.";
      let seed = 7;
      for (const c of path) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
      const [pw, ph] = SHAPES[seed % SHAPES.length];
      const ext = /\.gif$/i.test(path) ? "gif" : "jpg";
      const file = `mock-wall:${seed % 100_000}:${pw}x${ph}.${ext}`;
      const box = pictureBox([pw, ph], x, y);
      if (!spotOk(box)) throw REFUSED;
      const now = Date.now();
      // (Its own name kept, as wall.rs `Came::File`.)
      const name = path.split(/[\\/]/).pop() || null;
      const r: WallItem = { id: ulid(now), board, kind: "picture", note_id: null, path: file, sha256: `dropped-${seed}`, px_w: pw, px_h: ph, text: name, ...box, z: topZ(items(), board), style: {}, created_at: now, deleted_at: null };
      d().wall_items = [...items(), r];
      kit.save();
      return clone(withLadder(r));
    },
    /** Whether a picture moves: in the preview, a drawn ".gif" (2 MB; its seed past 50,000: 9 MB,
     * too big to play) or a pasted GIF. Any other file: still. */
    wallMoving: async (path: string): Promise<number | null> => {
      const m = DRAWN.exec(path);
      if (m) return /\.gif$/i.test(path) ? (+m[1] > 50_000 ? 9_000_000 : 2_000_000) : null;
      if (path.startsWith("data:image/gif")) return Math.round(((path.length - path.indexOf(",") - 1) * 3) / 4);
      // (Not one of the preview's own: still, never read, as lib.rs `moving_in`.)
      return null;
    },
    /** The dock's Picture tool in the preview: two pictures "picked". */
    wallPickPictures: async (): Promise<string[]> => ["C:\\Users\\You\\Pictures\\Hallway, wide.jpg", "C:\\Users\\You\\Pictures\\Wet leaves.png"],
    wallPin: async (wallId: string, noteId: number, picture?: Picture | null): Promise<Picture> => {
      const row = items().find((r) => r.id === wallId);
      if (!row || row.kind !== "picture" || !row.path || row.deleted_at != null) throw "That picture isn’t on the wall any more.";
      if (!d().notes.some((n) => n.id === noteId)) throw "That note isn’t there any more.";
      let pic: Picture;
      if (picture) {
        if (!sameFile(picture.path, row.path) || picture.note_id !== noteId) throw REFUSED;
        pic = clone(picture);
        delete pic.thumb;
        // Its line deleted since: the note's own picture (as wall.rs `pin`).
        if (pic.item_id != null && !d().items.some((i) => i.id === pic.item_id && i.note_id === noteId)) pic.item_id = null;
      } else {
        const sort = d().pictures.filter((p) => p.note_id === noteId).reduce((m, p) => Math.max(m, p.sort), -1) + 1;
        pic = { id: kit.nextId("pictures"), note_id: noteId, item_id: null, path: row.path, sort, created_at: Date.now() };
      }
      d().pictures = [...d().pictures.filter((p) => p.id !== pic.id), pic];
      // (The row its strokes wait on while it is in the note: wall.rs `wall_pinned`.)
      ties()[pic.id] = wallId;
      const now = Date.now();
      d().wall_items = items().map((r) => {
        if (r.id !== wallId) return r;
        const out = { ...r };
        setGone(out, true, now);
        return out;
      });
      kit.save();
      return clone(pic);
    },
    wallUnpin: async (pictureId: number, board: string, x: number, y: number, w: number, wallId?: string | null): Promise<WallSaved> => {
      const pic = d().pictures.find((p) => p.id === pictureId);
      if (!pic) throw "That picture isn’t in its note any more.";
      let row: WallItem;
      if (wallId) {
        const was = items().find((r) => r.id === wallId && r.kind === "picture");
        if (!was) throw "That isn’t on the wall any more.";
        // (That row must be of the wall asked: wall.rs `unpin`, tie round's L1.)
        if (was.board !== board || !was.path || !sameFile(was.path, pic.path)) throw REFUSED;
        row = { ...was };
        setGone(row, false, Date.now());
        d().wall_items = items().map((r) => (r.id === wallId ? row : r));
      } else {
        if (!inWorld(x) || !inWorld(y) || !inWorld(w) || w <= 0) throw REFUSED;
        if (!boardOk(board)) throw "That board isn’t there any more.";
        const px = await sizeOf(pic.path);
        const sha = await sha256(new TextEncoder().encode(pic.path));
        const box = pictureBox(px, x, y, w);
        if (!spotOk(box)) throw REFUSED;
        const now = Date.now();
        row = { id: ulid(now), board, kind: "picture", note_id: null, path: pic.path, sha256: sha, px_w: px?.[0] ?? null, px_h: px?.[1] ?? null, text: null, ...box, z: topZ(items(), board), style: {}, created_at: now, deleted_at: null };
        d().wall_items = [...items(), row];
      }
      // (The strokes it had before it went into a note wait on the row it was put in from, its tie:
      // moved onto the row it comes out as, whichever it is, on whichever wall, their board with
      // them. Put in before ties were kept: as a new row, those of the likeliest row of this wall.
      // wall.rs `unpin`, `pinned_from`, `waits_here`, `went_with_strokes`, `move_strokes`.)
      const onIt = (id: string, on = board) => items().filter((k) => k.kind === "ink" && k.deleted_at == null && k.board === on && (k.style as { on?: unknown }).on === id);
      const from = ties()[pictureId] ?? (wallId ? undefined : wentWithStrokes(board, pic.path, pic.created_at, onIt));
      const waits = items().find((r) => r.id === from && r.kind === "picture" && r.deleted_at != null && !!r.path && sameFile(r.path, pic.path));
      const moving = new Set(from && from !== row.id && waits ? onIt(waits.id, waits.board).map((k) => k.id) : []);
      let strokes: WallItem[] = [];
      if (moving.size)
        d().wall_items = items().map((k) => {
          if (!moving.has(k.id)) return k;
          const out = { ...k, board: row.board, style: { ...k.style, on: row.id } };
          strokes.push(out);
          return out;
        });
      strokes = strokes.sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
      d().pictures = d().pictures.filter((p) => p.id !== pictureId);
      kit.save();
      return clone({ items: [withLadder(row), ...strokes.map(bare)], links: [] });
    },
    wallThumb: (path: string, long: number) => rung(path, long),
    /** A note's picture's board-size copy (thumbs.rs), for drawn pictures put in a note: their 1024
     * size. Undefined: not a drawn picture. */
    makeThumb: async (path: string): Promise<Thumb | null | undefined> => {
      const m = DRAWN.exec(path);
      if (!m) return undefined;
      const url = await rung(path, 1024);
      if (!url) return null;
      const k = 1024 / Math.max(+m[2], +m[3]);
      return { path: url, w: Math.round(+m[2] * k), h: Math.round(+m[3] * k) };
    },
    /** A drawn picture's original, drawn at its full size the first time something shows it.
     * Undefined: not a drawn picture. */
    fileSrc: (path: string): string | undefined => {
      const m = DRAWN.exec(path);
      if (!m) return undefined;
      const was = originals.get(path);
      if (was) return was;
      const cv = canvasOf(+m[2], +m[3]);
      if (!cv) return "";
      paint(cv[1], +m[2], +m[3], +m[1]);
      const url = cv[0].toDataURL("image/jpeg", 0.82);
      originals.set(path, url);
      return url;
    },
  };
}

// ---- The samples ----

const MIN = 60_000;
/** Today at h:m if that is still to come, else tomorrow then. */
function soon(h: number, m: number): number {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}
/** The next Friday at h:m. */
function friday(h: number, m: number): number {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  do d.setDate(d.getDate() + 1);
  while (d.getDay() !== 5);
  return d.getTime();
}

type Line = [Item["kind"], string, Partial<Item>?];

/** A note with its lines, on a board (the samples'). */
function addNote(kit: MockKit, board: number, title: string, color: string, lines: Line[], sort: number): Note {
  const now = Date.now();
  const n: Note = { id: kit.nextId("notes"), title, space: "work", palette: "soft", color, sort, archived: false, created_at: now, wide: false, folded: false, paper: "plain", board_id: board, ground: "" };
  kit.data().notes.push(n);
  lines.forEach(([kind, text, over], i) => kit.data().items.push(blankItem({ id: kit.nextId("items"), note_id: n.id, kind, text, sort: i, created_at: now - (lines.length - i) * 3600_000, ...over })));
  return n;
}

function addPlace(kit: MockKit, kind: Place["kind"], name: string, parent: number | null): number {
  const places = (kit.data().places ??= []);
  const sort = places.filter((p) => p.space === "work" && (p.parent_id ?? null) === parent && p.kind === kind).reduce((m, p) => Math.max(m, p.sort + 1), 0);
  const p: Place = { id: kit.nextId("places"), space: "work", kind, parent_id: parent, name, sort, created_at: Date.now() };
  places.push(p);
  return p.id;
}

function row(board: string, kind: WallItem["kind"], spot: Partial<WallSpot> & { x: number; y: number; w: number }, over: Partial<WallItem> = {}): WallItem {
  const now = Date.now();
  return { id: ulid(now), board, kind, note_id: null, path: null, sha256: null, px_w: null, px_h: null, text: null, h: 0, rotation: 0, ...spot, z: 0, style: {}, created_at: now, deleted_at: null, ...over };
}

function link(board: string, a: WallItem, b: WallItem, kind: WallLink["kind"] = "then", bend: Record<string, unknown> = {}): WallLink {
  return { id: ulid(), board, from_item: a.id, to_item: b.id, kind, label: "", remind: false, bend, created_at: Date.now(), deleted_at: null };
}

/** The board opens on its Wall (setting `wall_sides`). */
function onItsWall(kit: MockKit, board: string) {
  const s = kit.data().settings;
  const sides = s.wall_sides && typeof s.wall_sides === "object" && !Array.isArray(s.wall_sides) ? (s.wall_sides as Record<string, unknown>) : {};
  s.wall_sides = { ...sides, [board]: "wall" };
}

/** ?wall=sample: "Chenby Co" (Work › Clients), as the mock-ups' A-wide. */
export function sampleWall(kit: MockKit) {
  const places = (kit.data().places ??= []);
  if (places.some((p) => p.kind === "board" && p.name === "Chenby Co")) return;
  const clients = places.find((p) => p.kind === "folder" && p.space === "work" && p.name === "Clients")?.id ?? addPlace(kit, "folder", "Clients", null);
  const id = addPlace(kit, "board", "Chenby Co", clients);
  const board = String(id);
  const sort = kit.data().notes.reduce((m, n) => Math.max(m, n.sort), 0) + 1;
  const notes = [
    addNote(kit, id, "Marquetry order", "Sky", [["task", "Countersink brass hinges", { done_at: Date.now() - 50 * MIN }], ["task", "Oak", { done_at: Date.now() - 40 * MIN }], ["task", "Walnut / Rosewood", { done_at: Date.now() - 30 * MIN }], ["task", "Finish sanding pass", { done_at: Date.now() - 20 * MIN }]], sort),
    addNote(kit, id, "Wallpaper Hallways B", "Peach", [["task", "Block out the corner piece", { done_at: Date.now() - 10 * MIN }], ["task", "Lining paper 1"], ["task", "Order the last 3 rolls", { due_at: soon(14, 0) }], ["idea", "Paint on the glass door?"]], sort + 1),
    addNote(kit, id, "Review with Chenby", "Rose", [["task", "Book the room", { done_at: Date.now() - 90 * MIN }], ["task", "Prepare the desk"], ["task", "Review", { due_at: friday(15, 0), alarm: "deadline" }]], sort + 2),
    addNote(kit, id, "Napkins", "Lilac", [["task", "Iron the napkins", { done_at: Date.now() - 70 * MIN }], ["task", "Send the parcel to Chenby", { due_at: soon(17, 30) }]], sort + 3),
    addNote(kit, id, "Delivery", "Sage", [["task", "Final polish, wax"], ["task", "Hand over the files"]], sort + 4),
  ];
  const spots: [number, number, number][] = [
    [566, 142, 250],
    [880, 98, 272],
    [1190, 248, 226],
    [566, 418, 250],
    [1190, 500, 226],
  ];
  const cards = notes.map((n, i) => row(board, "note", { x: spots[i][0], y: spots[i][1], w: spots[i][2] }, { note_id: n.id, z: 20 + i }));
  const zone = row(board, "zone", { x: 32, y: 142, w: 478, h: 496 }, { text: "References", style: { colour: "Sand" }, z: 1 });
  // (Each at its box in the mock-up, its natural size 4 to 24 MP in that shape.)
  const pics: [number, number, number, number, number, number, number][] = [
    [11, 50, 188, 292, 186, 6000, 3822],
    [12, 354, 188, 138, 186, 2448, 3300],
    [13, 50, 386, 132, 234, 2256, 4000],
    [14, 194, 386, 148, 148, 3000, 3000],
    [15, 354, 386, 138, 108, 4600, 3600],
    [16, 194, 546, 148, 74, 4000, 2000],
    [17, 354, 506, 138, 114, 2420, 2000],
  ];
  const pictures = pics.map(([seed, x, y, w, h, pw, ph], i) => row(board, "picture", { x, y, w, h }, { path: drawnPath(seed, pw, ph), sha256: `sample-${seed}`, px_w: pw, px_h: ph, z: 2 + i }));
  const words = [
    row(board, "words", { x: 34, y: 76, w: 460 }, { text: "Hallway B wallpaper", style: { kind: "heading", size: "M" }, z: 10 }),
    row(board, "words", { x: 884, y: 392, w: 250 }, { text: "Friday: show the wallpaper, not the samples.", style: { kind: "note", size: "M" }, z: 11 }),
  ];
  const d = kit.data();
  d.wall_items = [...(d.wall_items ?? []), zone, ...pictures, ...words, ...cards];
  d.wall_links = [...(d.wall_links ?? []), link(board, cards[0], cards[1]), link(board, cards[1], cards[2]), link(board, cards[3], cards[4]), link(board, cards[2], cards[4])];
  onItsWall(kit, board);
  kit.save();
}

const COLOURS = ["Butter", "Sage", "Rose", "Sky", "Lilac", "Peach", "Ocean", "Sand", "Stone"];

/** A hand-drawn ring (a pencil stroke's points) round (cx, cy), a little past full circle, a
 * little uneven, as a hand draws it. */
function ring(cx: number, cy: number, rx: number, ry: number, seed: number): number[] {
  const r = seeded(seed);
  const out: number[] = [];
  for (let i = 0; i <= 46; i++) {
    const a = -0.6 + (i / 46) * Math.PI * 2.12;
    const k = 1 + (r() - 0.5) * 0.04 + i * 0.0012;
    out.push(Math.round((cx + Math.cos(a) * rx * k) * 1e5) / 1e5, Math.round((cy + Math.sin(a) * ry * k) * 1e5) / 1e5);
  }
  return out;
}

/** A hand's long stroke in a picture's own 0–1 frame, `n` points (as many as the pencil keeps of
 * one, up to its 2,000): a wandering line, turning this way and that, kept inside the picture, as
 * shading or a scribbled note is. */
function scribble(n: number, seed: number, step = 0.0016): number[] {
  const r = seeded(seed);
  const out: number[] = [];
  let x = 0.2 + r() * 0.6;
  let y = 0.2 + r() * 0.6;
  let a = r() * Math.PI * 2;
  let turn = 0;
  for (let i = 0; i < n; i++) {
    turn = turn * 0.92 + (r() - 0.5) * 0.09;
    a += turn;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step * 1.6;
    if (x < 0.05 || x > 0.95) (a = Math.PI - a), (x = Math.min(0.95, Math.max(0.05, x)));
    if (y < 0.05 || y > 0.95) (a = -a), (y = Math.min(0.95, Math.max(0.05, y)));
    out.push(Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5);
  }
  return out;
}

/** ?wall=heavy: "Heavy wall" (Work), for speed: 300 notes, 200 pictures (200 pencil strokes on 50 of
 * them, as long as a hand draws them), 120 threads, 40 words, 15 zones. */
export function heavyWall(kit: MockKit) {
  const places = (kit.data().places ??= []);
  if (places.some((p) => p.kind === "board" && p.name === "Heavy wall")) return;
  const id = addPlace(kit, "board", "Heavy wall", null);
  const board = String(id);
  const r = seeded(4242);
  const sort = kit.data().notes.reduce((m, n) => Math.max(m, n.sort), 0) + 1;
  const out: WallItem[] = [];
  const threads: WallLink[] = [];
  // 300 notes, 20 a row, each with 2 to 5 lines (some done).
  const cards: WallItem[] = [];
  for (let k = 0; k < 300; k++) {
    const lines: Line[] = Array.from({ length: 2 + Math.floor(r() * 4) }, (_, i) => [r() < 0.8 ? "task" : "idea", `Step ${i + 1} of card ${k + 1}`, r() < 0.3 ? { done_at: Date.now() - Math.floor(r() * 600) * MIN } : {}]);
    const n = addNote(kit, id, `Card ${k + 1}`, COLOURS[k % COLOURS.length], lines, sort + k);
    const col = k % 20;
    const line = Math.floor(k / 20);
    const c = row(board, "note", { x: col * 300 + Math.round(r() * 20), y: 140 + line * 330 + Math.round(r() * 20), w: 248 }, { note_id: n.id, z: 100 + k });
    cards.push(c);
  }
  // 200 pictures right of the notes, 20 a row, in 10 zones of 20.
  const pictures: WallItem[] = [];
  const x0 = 20 * 300 + 300;
  for (let k = 0; k < 200; k++) {
    const area = 4e6 + r() * 20e6;
    const aspect = [0.66, 0.75, 1, 1.33, 1.5, 1.78][Math.floor(r() * 6)];
    const pw = Math.round(Math.sqrt(area * aspect));
    const ph = Math.round(pw / aspect);
    const w = 220;
    const h = Math.round((w * ph) / pw);
    const col = k % 20;
    const line = Math.floor(k / 20);
    pictures.push(row(board, "picture", { x: x0 + col * 260, y: 140 + line * 360, w, h }, { path: drawnPath(1000 + k, pw, ph), sha256: `heavy-${k}`, px_w: pw, px_h: ph, z: 50 + k }));
  }
  // 15 zones: 10 round the pictures (4 across, 5 down each), 5 round rows of notes.
  const zones: WallItem[] = [];
  for (let z = 0; z < 10; z++) {
    const cx = (z % 5) * 4;
    const cy = Math.floor(z / 5) * 5;
    zones.push(row(board, "zone", { x: x0 + cx * 260 - 24, y: 140 + cy * 360 - 48, w: 4 * 260 + 8, h: 5 * 360 + 24 }, { text: `References ${z + 1}`, style: { colour: COLOURS[z % COLOURS.length] }, z: 1 + z }));
  }
  for (let z = 0; z < 5; z++) zones.push(row(board, "zone", { x: -24, y: 140 + z * 3 * 330 - 48, w: 20 * 300 + 24, h: 330 * 2 + 40 }, { text: `Phase ${z + 1}`, style: { colour: COLOURS[(z + 4) % COLOURS.length] }, z: 11 + z }));
  // 40 words over the rows.
  const words: WallItem[] = [];
  for (let k = 0; k < 40; k++) {
    const heading = k % 4 === 0;
    words.push(row(board, "words", { x: (k % 10) * 1200, y: 40 + Math.floor(k / 10) * 2600, w: heading ? 480 : 300 }, { text: heading ? `Part ${k / 4 + 1}` : `A thought to keep in mind, number ${k + 1}.`, style: { kind: heading ? "heading" : k % 4 === 1 ? "note" : "plain", size: heading ? "L" : "M" }, z: 500 + k }));
  }
  // 120 threads: 100 between neighbouring cards (every fourth just a line), 20 from a card to a
  // picture.
  for (let k = 0; k < 100; k++) {
    const a = cards[k * 3];
    const b = cards[k * 3 + 1];
    threads.push(link(board, a, b, k % 4 === 3 ? "line" : "then"));
  }
  for (let k = 0; k < 20; k++) threads.push(link(board, cards[k * 15 + 14], pictures[k * 10], "line"));
  // 200 pencil strokes (W9): on every fourth picture, a long scribble (2,000 points, the most a
  // stroke keeps), a shorter one (500), a ring and a line: real markup, never light ones (W9 fix
  // round, audit M3).
  const strokes: WallItem[] = [];
  for (let k = 0; k < 200; k += 4) {
    const on = pictures[k].id;
    strokes.push(row(board, "ink", { x: 0, y: 0, w: 0 }, { style: { on, points: scribble(2000, k + 7), colour: "ink", size: 0.006 }, z: 898 + k }));
    strokes.push(row(board, "ink", { x: 0, y: 0, w: 0 }, { style: { on, points: scribble(500, k + 11, 0.003), colour: COLOURS[(k + 3) % COLOURS.length], size: 0.01 }, z: 899 + k }));
    strokes.push(row(board, "ink", { x: 0, y: 0, w: 0 }, { style: { on, points: ring(0.3 + r() * 0.4, 0.3 + r() * 0.4, 0.12, 0.16, k + 1), colour: COLOURS[k % COLOURS.length], size: 0.012 }, z: 900 + k }));
    strokes.push(row(board, "ink", { x: 0, y: 0, w: 0 }, { style: { on, points: Array.from({ length: 30 }, (_, i) => [0.1 + i * 0.027, 0.8 - Math.sin(i / 5) * 0.06]).flat(), colour: "ink", size: 0.008 }, z: 901 + k }));
  }
  out.push(...zones, ...pictures, ...words, ...cards, ...strokes);
  const d = kit.data();
  d.wall_items = [...(d.wall_items ?? []), ...out];
  d.wall_links = [...(d.wall_links ?? []), ...threads];
  onItsWall(kit, board);
  kit.save();
}
