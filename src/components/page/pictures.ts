// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Where a picture in the writing is shown from: its board-size copy in `page-pictures`, asked of
// Rust once (`pagePicturePath`) and turned into an address the window may show (`fileSrc`). The
// writing asks synchronously (writing/setup.ts `pictureUrl`), so a page's pictures are asked for
// before it is drawn (`knowPictures`); one met later (a Dobo copy pasted in) shows a moment after,
// its <img> given its address in place (the editor leaves what's inside a picture to us).
import { store } from "../../lib/store.svelte";
import { STORED_NAME, type NodeJSON } from "../../lib/writing";

/** A transparent pixel, while a picture's address is on its way. */
const WAITING = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const urls = new Map<string, string>();
const asked = new Map<string, Promise<string>>();

/** Where the pictures are may change (their folder answers, is back, is another one): those known
 * are asked for again, and the ones on screen given their new address. */
let heard = false;
function hear() {
  if (heard) return;
  heard = true;
  store.backend.onEvent("files-place", (p) => {
    if (p && typeof p === "object" && "moving" in p && p.moving) return;
    urls.clear();
    asked.clear();
    const named = new Set([...document.querySelectorAll<HTMLElement>("figure.pic[data-pic], .bookmark[data-pic]")].map((e) => e.dataset.pic ?? ""));
    for (const name of named) if (STORED_NAME.test(name)) void ask(name).then((src) => show(name, src));
  });
}

function ask(name: string): Promise<string> {
  hear();
  let p = asked.get(name);
  if (!p) {
    p = store.backend
      .pagePicturePath(name, true)
      .then((path) => {
        const src = /^(data|blob|https?):/i.test(path) ? path : store.backend.fileSrc(path);
        urls.set(name, src);
        return src;
      })
      .catch(() => {
        asked.delete(name);
        return WAITING;
      });
    asked.set(name, p);
  }
  return p;
}

/** Gives the writing a picture's address now (writing/setup.ts `pictureUrl`); one not known yet
 * is asked for and put in place once it comes. */
export function pictureUrl(name: string): string {
  const known = urls.get(name);
  if (known) return known;
  if (!STORED_NAME.test(name)) return WAITING;
  void ask(name).then((src) => show(name, src));
  return WAITING;
}

function show(name: string, src: string) {
  if (src === WAITING) return;
  const sel = `figure.pic[data-pic="${CSS.escape(name)}"] > img, .bookmark[data-pic="${CSS.escape(name)}"] > img.thumb`;
  for (const img of document.querySelectorAll<HTMLImageElement>(sel)) if (img.getAttribute("src") !== src) img.setAttribute("src", src);
}

/** The names of the pictures a page shows (its pictures and its bookmarks' pictures). */
export function picturesIn(doc: unknown): string[] {
  const out = new Set<string>();
  const walk = (n: NodeJSON) => {
    if (!n || typeof n !== "object") return;
    const pic = n.attrs?.pic;
    if ((n.type === "picture" || n.type === "bookmark") && typeof pic === "string" && STORED_NAME.test(pic)) out.add(pic);
    if (Array.isArray(n.content)) for (const c of n.content) walk(c);
  };
  walk(doc as NodeJSON);
  return [...out];
}

/** Asks for every picture of `doc` at once, so the page is drawn with them (a slow answer is
 * waited for at most `ms`: the page never waits long for a picture). */
export async function knowPictures(doc: unknown, ms = 150): Promise<void> {
  const names = picturesIn(doc).filter((n) => !urls.has(n));
  if (!names.length) return;
  await Promise.race([Promise.all(names.map(ask)), new Promise((r) => setTimeout(r, ms))]);
}

/** A picture just kept by Rust: its address known before it is placed. */
export const knowPicture = (name: string): Promise<string> => {
  const known = urls.get(name);
  return known ? Promise.resolve(known) : ask(name);
};
