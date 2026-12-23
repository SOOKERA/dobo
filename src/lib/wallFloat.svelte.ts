// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Float on top (W8): one picture or one zone of a Wall in a small window over the other apps,
// see-through, its clicks let through on demand (src-tauri/src/float.rs; its page is float.html,
// src/float/). Laid down by W7-0 so the Wall's menus and the picture bar offer it without W8
// touching them: WallView hands each a callback made here (`floatFor`), for pictures and zones.
//
// The board side: `toggle` opens an item's float (over where the item is on the page, what it
// shows sent with it) or closes it; `floating` is what floats now, as Rust says (`floats-open`:
// a float closed by its own ×, the tray or Alt+F4 says "Float on top" again in the menu). While
// one floats, what it shows is sent again each time it changes (a picture cropped, a note inside
// a zone ticked, the item deleted: "isn't on the wall any more", and back with an Undo): one
// watch, made the first time a float opens (never at mount). The item never leaves its wall:
// closing its float puts nothing back.
//
// A picture's feed says whether its file moves, from the board's own answer (thumbs `ladder`,
// `wall_moving`): a still PNG then gets its original in the float as on the Wall, and the float
// needs no permission to ask. The board's page loaded again while floats stayed open (a
// WebView2 renderer gone, a reload): once the notes are loaded, it asks Rust once which floats are
// open (a read, nothing written, whatever the view), and watches them again if any.
import type { WallItem } from "./types";
import { store } from "./store.svelte";
import { lineWords } from "./lineWords";
import { wall } from "./wall.svelte";
import { groundLook, groundSwatch, swatchOf } from "./palette";
import { floatFeed, type FeedKit, type FloatFeed, type FloatPicture } from "../float/feed";
import { atOf } from "../float/floatLogic";
import { ladder } from "./thumbs.svelte";
import { maybeMoving } from "./wallPics";
import { fileBox, pictureLook } from "./wallStyle";
import { inkImage } from "./wallPencil";
import { SvelteMap } from "svelte/reactivity";

class WallFloat {
  /** Opens the float of a picture or a zone, or closes it when it floats. Null: not offered. */
  toggle = $state.raw<((row: WallItem) => void) | null>(null);
  /** The ids of the rows floating now: their item says "Stop floating". */
  floating = $state.raw<ReadonlySet<string>>(new Set());
}

export const wallFloat = new WallFloat();

/** Whether a row can float: a picture or a zone (a note, words or a stroke can't). */
export const floatable = (row: Pick<WallItem, "kind">): boolean => row.kind === "picture" || row.kind === "zone";

/** The callback a menu or the picture bar gets for a row (undefined: not offered, its item not
 * shown): `toggle`, for a picture or a zone. */
export function floatFor(row: WallItem | undefined): (() => void) | undefined {
  const toggle = wallFloat.toggle;
  if (toggle) recover();
  return toggle && row && floatable(row) ? () => toggle(row) : undefined;
}

// ---- The board's side ----

/** Each float's kind (said for one gone from its wall), and what was sent to it last. */
const kinds = new Map<string, "picture" | "zone">();
const sent = new Map<string, SentFeed>();
/** Floats asked for and not opened yet: floating meanwhile, whatever Rust said before. */
const opening = new Set<string>();
/** The floats open as Rust said last (`floats-open`), and how many times it has said. */
let open = new Set<string>();
let said = 0;
/** Each note's height on the Wall as last measured near (world px): a zone's cards inside it. */
const heights = new Map<number, number>();
/** Whether each floating picture's file moves, as the board's ladder answered (null: still; its
 * size: it moves). Read by the watch: an answer coming in sends the feed again. */
const moves = new SvelteMap<string, number | null>();
const asked = new Set<string>();

/** Whether a picture's file moves, if the board knows (undefined: not yet; asked once, never
 * for a file that can't move). */
function movingOf(path: string): number | null | undefined {
  if (!maybeMoving(path)) return undefined;
  if (moves.has(path)) return moves.get(path);
  const api = store.backend;
  if (!asked.has(path) && api) {
    asked.add(path);
    void ladder.moving(api, path).then((v) => {
      if (v !== undefined) moves.set(path, v);
    });
  }
  return undefined;
}

/** A card's height as the Wall lays it out (its near form; far away, the last one seen). */
function cardHeight(id: number): number | null {
  const el = typeof document === "undefined" ? null : document.querySelector<HTMLElement>(`[data-wall-note="${id}"]`);
  if (el && el.offsetHeight > 0 && !el.querySelector(":scope > .far")) heights.set(id, el.offsetHeight);
  return heights.get(id) ?? null;
}

const kit: FeedKit = {
  row: (id) => wall.byId.get(id),
  rowsOn: (board) => wall.itemsOf(board),
  note: (board, id) => {
    const n = store.noteById(id);
    return wall.shows(board, n) ? n : undefined;
  },
  lines: (id) => store.itemsByNote.get(id) ?? [],
  words: lineWords,
  tone: (n) => {
    const s = swatchOf(n, store.custom);
    return { light: s.light, dark: s.dark };
  },
  ground: (n) => {
    const s = groundSwatch(n.ground, store.custom);
    return s ? { light: groundLook(s, false)!, dark: groundLook(s, true)! } : null;
  },
  height: cardHeight,
  moving: movingOf,
  // (Its strokes as the Wall shows them resting, on the whole file as drawn: W9.)
  ink: (r) => {
    const list = wall.inksOf(r.id);
    if (!list.length) return null;
    const f = fileBox(r, pictureLook(r.style).crop);
    return inkImage(list, f.w > 0 && f.h > 0 ? f.h / f.w : 1);
  },
};

/** What a float shows now. */
export function feedNow(id: string, k: FeedKit = kit): FloatFeed {
  const row = k.row(id);
  const kind = kinds.get(id) ?? (row?.kind === "zone" ? "zone" : "picture");
  return floatFeed(id, kind, k);
}

/** Changes sent since the last frame, sent once (a burst of writes is one feed). */
function sendNow(id: string, feed: FloatFeed): boolean {
  const now = feedKey(feed);
  if (sameFeed(sent.get(id), now)) return false;
  sent.set(id, now);
  return true;
}

/** A feed as compared with the one a float was sent last: its JSON without its pictures' strokes
 * (`ink`, their SVG picture as a data URL, up to hundreds of KB), and those strokes apart, as the
 * very strings they are (the same string while its strokes are: lib/wallPencil `inkImage`), never
 * written out in full at each change of the Wall (W9 fix round, audit L11). Nothing is kept but
 * what each open float was sent last: no table of every URL seen (extra round, audit L6). */
export interface SentFeed {
  key: string;
  inks: string[];
  /** Whose each of `inks` is (a picture's row id). */
  ids: string[];
}
export function feedKey(feed: FloatFeed): SentFeed {
  const inks: string[] = [];
  const ids: string[] = [];
  const key = JSON.stringify(feed, function (this: unknown, k, v) {
    if (k !== "ink" || typeof v !== "string") return v;
    ids.push(String((this as { id?: unknown } | null)?.id ?? ""));
    return inks.push(v);
  });
  return { key, inks, ids };
}

/** A feed as sent to Rust: a picture's strokes left out (`inkSame`) when they are the very ones
 * this float was sent last, Rust filling them in from the feed it kept (float.rs `stamp`; audit
 * 1.5.0 D2: a note ticked in a zone no longer sends every stroke's SVG again). */
export function wireFeed(feed: FloatFeed, was: SentFeed | undefined): FloatFeed {
  if (!was?.inks.length) return feed;
  const last = new Map<string, string>();
  was.ids.forEach((id, i) => last.set(id, was.inks[i]));
  const slim = (p: FloatPicture): FloatPicture => {
    if (p.ink == null || last.get(p.id) !== p.ink) return p;
    const q: FloatPicture = { ...p, inkSame: true };
    delete q.ink;
    return q;
  };
  if (feed.picture) return { ...feed, picture: slim(feed.picture) };
  if (feed.zone) return { ...feed, zone: { ...feed.zone, pictures: feed.zone.pictures.map(slim) } };
  return feed;
}
export const sameFeed = (was: SentFeed | undefined, now: SentFeed): boolean => !!was && was.key === now.key && was.inks.length === now.inks.length && was.inks.every((u, i) => u === now.inks[i]);

let watching = false;
/** The first time a float opens: Rust's word on what floats, and one watch over what they show. */
function watch() {
  if (watching) return;
  watching = true;
  const api = store.backend;
  api.onEvent("floats-open", (p) => {
    const ids = Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
    open = new Set(ids);
    said++;
    wallFloat.floating = new Set([...ids, ...opening]);
    for (const id of [...sent.keys()]) if (!wallFloat.floating.has(id)) sent.delete(id);
  });
  $effect.root(() => {
    $effect(() => sendDue());
  });
}

/** Sends each float what it shows, where that changed since it was last sent (the watch runs it
 * at each change it reads). */
export function sendDue() {
  for (const id of wallFloat.floating) {
    const feed = feedNow(id);
    const was = sent.get(id);
    if (!sendNow(id, feed)) continue;
    // (Not kept by Rust, its float not there yet or gone: the next one goes whole. Answered
    // true or false by Rust, nothing by the preview.)
    const kept = (k: unknown) => {
      if (k === false) sent.delete(id);
    };
    void store.backend.wallFloatFeed(id, wireFeed(feed, was)).then(kept, () => sent.delete(id));
  }
}

let recovered = false;
/** The floats Rust has open, once per page (its page loaded again while they stayed open): the
 * watch made again if any, so they go on following. A read only, once the notes are loaded
 * (below), or at the first Float on top the Wall offers if that comes first; never at a mount,
 * and idle with no float. */
export function recover() {
  if (recovered) return;
  const api = store.backend;
  if (!api?.wallFloatsOpen) return;
  recovered = true;
  void api.wallFloatsOpen().then(
    (open) => {
      if (!Array.isArray(open) || !open.length) return;
      for (const f of open) if (!kinds.has(f.id)) kinds.set(f.id, f.kind === "zone" ? "zone" : "picture");
      watch();
      wallFloat.floating = new Set([...wallFloat.floating, ...open.map((f) => f.id)]);
    },
    () => {},
  );
}

/** Opens a row's float, or closes it. A press while its float is opening does nothing (a
 * double-click on Float on top is one float; Rust also stops an opening closed meanwhile). */
async function toggle(row: WallItem) {
  if (!floatable(row) || opening.has(row.id)) return;
  watch();
  const api = store.backend;
  const without = () => new Set([...wallFloat.floating].filter((id) => id !== row.id));
  if (wallFloat.floating.has(row.id)) {
    wallFloat.floating = without();
    await api.wallFloatClose(row.id).catch(() => {});
    return;
  }
  const kind = row.kind === "zone" ? "zone" : "picture";
  kinds.set(row.id, kind);
  const feed = feedNow(row.id);
  sendNow(row.id, feed);
  const el = document.querySelector(row.kind === "zone" ? `[data-wall-zone="${row.id}"]` : `[data-wall-picture="${row.id}"]`);
  opening.add(row.id);
  wallFloat.floating = new Set([...wallFloat.floating, row.id]);
  const before = said;
  try {
    await api.wallFloatOpen(row.id, kind, atOf(el?.getBoundingClientRect()), feed);
  } catch (e) {
    wallFloat.floating = without();
    sent.delete(row.id);
    store.showToast(() => String(e));
  } finally {
    opening.delete(row.id);
    // (As Rust said meanwhile: closed from the tray as it opened, it isn't floating. Nothing
    // said yet: as it is, Rust's word to come.)
    if (said !== before) wallFloat.floating = new Set([...open, ...opening]);
  }
}

wallFloat.toggle = (row) => void toggle(row);

// Once the notes are loaded (a page loaded again while floats stayed open): which float, asked
// once. Not a view's mount: the Wall may never be shown, and its views are rehearsed off-page.
if (typeof window !== "undefined") {
  const stop = $effect.root(() => {
    $effect(() => {
      if (!store.loaded) return;
      recover();
      queueMicrotask(() => stop());
    });
  });
}
