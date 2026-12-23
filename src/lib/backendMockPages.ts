// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's pages (backendMock.ts), with the door's rules (pages.rs `save`): a save is taken
// only at the revision saved (0: a first save, for a note that's there and not put away), never
// over a newer Dobo's page nor over 4 MB, and a first save that holds nothing writes nothing; what
// a page holds and its first words are read from its JSON as pages.rs `walk` reads them. A note
// whose page holds something goes to the Trash when deleted, unless for good (Empty the Trash):
// then its page is kept aside ("gone"), and comes back if an Undo puts the note back.
//
// The writing is kept in its own localStorage key, beside the preview's notes (never with
// ?pages=heavy, made in memory each time). Pictures and files kept for the writing are named by
// the SHA-256 of their bytes as Rust names them, shown from data: URLs held in memory (a sample
// picture for a name it never saw). Search is a plain beginning-of-words match, œ and æ folded.
//
// ?pages=sample: "Welcome screen" (Work; every kind of block, a newer Dobo's pieces among them) and
// "Dune" (a 1,500-word page; in the Trash if ?trash=sample put it there). ?pages=heavy: one
// 6,000-word page ("Book draft", Work) and 5,000 small ones on notes in the Archive, for speed.
// ?vault=heavy keeps nothing either (backendMockVaultSample.ts: its pages are made in memory too).
// The vault (backendMockVault.ts) reaches a thing's page by `pagesOf`: its kind, its details.
// ?place=away: the folder for pictures and files is on a drive that isn't connected; ?place=lost:
// it is there, but its "Dobo" folder isn't this Dobo's (another drive under its letter, or deleted).
import type { NodeJSON, PageInfo } from "./writing/types";
import { ADDRESS, FORMAT, STORED_NAME } from "./writing/types";
import { kindsPage, longPage } from "./writing/testPages";
import type { Everything, FilesPlace, Item, Note, PageRead, PageSaid, SaveAnswer, Space, StoredFile, Thing, WritingHit } from "./types";

const KEY = "ztodo-mock-pages-v1";
const MAX_BYTES = 4 * 1024 * 1024;
const SUMMARY_CHARS = 140;
const KNOWN = ["doc", "paragraph", "heading", "bulletList", "orderedList", "listItem", "tickList", "tickItem", "blockquote", "toggle", "divider", "picture", "file", "bookmark", "list", "text", "hardBreak", "thing"];
const ATOMS = ["divider", "picture", "file", "bookmark", "list"];
/** The most words kept of the sentence a link is in (`page_links.words`). */
const LINK_WORDS = 160;

/** A page with nothing written, as pages.rs `EMPTY`. */
const EMPTY = '{"format":1,"type":"doc","content":[{"type":"paragraph"}]}';
/** A page that isn't of any kind. */
const NO_KIND = { kind: null, krev: 0, details: 0, cover: null };

export interface PagesKit {
  data: () => Everything;
  save: () => void;
  nextId: (table: "notes" | "items") => number;
  /** A new lasting address (things.rs). */
  address: () => string;
  /** Into the Trash, on its clock (backendMock `trashIn`, `trashNow`). */
  trash: (ids: number[]) => void;
  params: URLSearchParams;
  emit: (name: string, p: unknown) => void;
  blankItem: (over: Partial<Item>) => Item;
}

/** A link to a thing in a page: its block, the thing's address, the sentence round it. */
export interface PageLink {
  block: string;
  dst: string;
  words: string;
}

/** A page as kept. (What has a `?` isn't in the pages of an earlier preview.) */
export interface Kept {
  format: number;
  rev: number;
  doc: string;
  summary: string;
  holds: number;
  links?: PageLink[];
  cover?: string | null;
  saved_at?: number;
  /** What it is, how often that or its details changed, how many are filled (backendMockVault.ts). */
  kind?: string | null;
  krev?: number;
  details?: number;
  /** Its note deleted for good: kept aside until an Undo puts the note back. */
  gone?: boolean;
}

interface Walked {
  holds: number;
  summary: string;
  /** Each block's words: [its id, its words]. */
  blocks: [string, string][];
  links: PageLink[];
  /** Its first picture's stored name. */
  cover: string | null;
}

/** What the vault asks of the pages. */
export interface PagesDoor {
  /** Nothing is kept past this window (?pages=heavy, ?vault=heavy, a speed run). */
  brief: boolean;
  at(address: string): Kept | undefined;
  /** A thing's page, at revision 0 when it has none: a kind or details hang on it (pages.rs `ensure`). */
  ensure(address: string): Kept;
  put(address: string, k: Kept | null): void;
  all(): [string, Kept][];
  info(address: string): PageInfo | null;
  read(note: number): PageRead | null;
  save(note: number, baseRev: number, doc: string): SaveAnswer;
  /** Words written straight in (a sample's). */
  write(address: string, doc: object, at?: number): void;
  store(): void;
  /** Given by the vault: the name a link to a thing shows now (null: the one kept with it. said.rs). */
  names: ((address: string) => string | null) | null;
  /** What a page says with the names its links show now. */
  said(k: Kept): Pick<Kept, "summary" | "holds" | "links">;
  /** The pages that say something else than the board was told, told now (said.rs `told`). */
  again(): PageSaid[];
  /** Given by the vault: a thing's details as Search reads them (kinds.rs `words_of`). */
  words: ((address: string) => [string, string][]) | null;
  /** A picture shown for a stored name (a sample's). */
  picture(name: string, url: string): void;
}
/** The pages of a preview, by its notes. */
export const pagesOf = new WeakMap<Everything, PagesDoor>();

/** The sentence of `text` that holds the place `at`, at most `LINK_WORDS` characters of it. */
export function sentenceAt(text: string, at: number, length: number): string {
  let from = 0;
  let to = text.length;
  for (const m of text.matchAll(/\n|[.!?…]+[”"»’)\s]*\s/g)) {
    const end = m.index + m[0].length;
    if (end <= at) from = end;
    else if (m.index >= at + length) {
      to = m.index + m[0].trimEnd().length;
      break;
    }
  }
  const flat = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");
  const said = [...flat(text.slice(from, to))];
  if (said.length <= LINK_WORDS) return said.join("");
  // (Too long: what is round the link, cut between two words.)
  const here = [...flat(text.slice(from, at))].length;
  const start = Math.max(0, Math.min(here - 60, said.length - LINK_WORDS + 2));
  let out = said.slice(start, start + LINK_WORDS - 2).join("");
  if (start) out = "…" + out.replace(/^\S*\s/, "");
  return start + LINK_WORDS - 2 < said.length ? out.replace(/\s\S*$/, "") + "…" : out;
}

/** What a page holds, its first words and each block's words (pages.rs `walk`), its links by the name their
 * thing has now (`names`; null: the one kept with them). */
export function walk(doc: NodeJSON, names: PagesDoor["names"] = null): Walked {
  const w: Walked = { holds: 0, summary: "", blocks: [], links: [], cover: null };
  const all: string[] = [];
  const node = (n: NodeJSON, block: string) => {
    const kind = n.type ?? "";
    const attrs = (n.attrs ?? {}) as Record<string, unknown>;
    const id = typeof attrs.id === "string" && attrs.id ? attrs.id : block;
    if (!KNOWN.includes(kind) || ATOMS.includes(kind)) w.holds += 1;
    if (kind === "picture" && STORED_NAME.test(String(attrs.pic))) w.cover ??= String(attrs.pic);
    const links: [string, number, number][] = [];
    let own = kind === "file" || kind === "list" ? String(attrs.name ?? "") : kind === "bookmark" ? String(attrs.title ?? "") : kind === "picture" ? String(attrs.alt ?? "") : "";
    for (const k of n.content ?? []) {
      if (k.type === "text") own += k.text ?? "";
      else if (k.type === "hardBreak") own += "\n";
      else if (k.type === "thing" && ADDRESS.test(String(k.attrs?.to))) {
        // (Its name counts as words; one without a name counts as one all the same.)
        const name = names?.(String(k.attrs?.to)) ?? String(k.attrs?.name ?? "");
        links.push([String(k.attrs?.to), own.length, name.length]);
        if (!name.trim()) w.holds += 1;
        own += name;
      }
      else if ((!KNOWN.includes(k.type) || k.type === "thing") && !k.content) {
        w.holds += 1;
        own += k.text ?? "";
      } else node(k, id);
    }
    if (own.trim()) {
      all.push(own);
      w.blocks.push([id, own]);
    }
    for (const [dst, at, length] of links) if (!w.links.some((l) => l.block === id && l.dst === dst)) w.links.push({ block: id, dst, words: sentenceAt(own, at, length) });
  };
  node(doc, "");
  const words = all.join("\n").split(/\s+/).filter(Boolean);
  w.holds += words.length;
  const flat = words.join(" ");
  if ([...flat].length <= SUMMARY_CHARS) w.summary = flat;
  else {
    let cut = [...flat].slice(0, SUMMARY_CHARS).join("");
    const i = cut.lastIndexOf(" ");
    if (i > SUMMARY_CHARS / 2) cut = cut.slice(0, i);
    w.summary = cut.replace(/[ ,;:.]+$/, "") + "…";
  }
  return w;
}

/** Words as the search index folds them: no accents, œ and æ spelt out, lower case. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/æ/g, "ae").replace(/Æ/g, "AE").toLowerCase();
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (bytes: Uint8Array) => hex(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
const extOf = (path: string) => (/\.([a-z0-9]{1,8})$/i.exec(path)?.[1] ?? "").toLowerCase();
const PICTURE_KINDS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"];

/** A drawn placeholder for a kept picture the preview has no bytes of. */
function placeholder(name: string): string {
  const hue = parseInt(name.slice(0, 2), 16) || 200;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 160 90"><rect width="160" height="90" fill="hsl(${hue},20%,86%)"/><circle cx="118" cy="26" r="10" fill="hsl(${hue},40%,70%)"/><path d="M0 90 L52 40 L86 70 L108 52 L160 90 Z" fill="hsl(${hue},25%,62%)"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function pagesMock(kit: PagesKit) {
  const heavy = kit.params.get("pages") === "heavy" || kit.params.get("vault") === "heavy";
  const brief = heavy || (kit.params.has("speedrun") && localStorage.getItem(KEY) != null);
  let vaultWords: PagesDoor["words"] = null;
  let names: PagesDoor["names"] = null;
  let kept: Record<string, Kept> = {};
  if (!heavy) {
    try {
      kept = JSON.parse(localStorage.getItem(KEY) || "{}") ?? {};
    } catch {
      kept = {};
    }
  }
  let saving = false;
  const store = () => {
    if (brief || saving) return;
    saving = true;
    queueMicrotask(() => {
      saving = false;
      try {
        localStorage.setItem(KEY, JSON.stringify(kept));
      } catch {
        /* preview only */
      }
    });
  };
  const pictures = new Map<string, string>();
  const things = (): Thing[] => (kit.data().things ??= []);
  const thingOf = (note: number) => things().find((t) => t.note_id === note);
  const noteOf = (id: number) => kit.data().notes.find((n) => n.id === id);
  const keptOf = (note: number): [string, Kept] | null => {
    const t = thingOf(note);
    const k = t && kept[t.address];
    return t && k ? [t.address, k] : null;
  };
  const read = (address: string, note: number, k: Kept): PageRead => ({ address, note, format: k.format, rev: k.rev, doc: k.doc || EMPTY });
  // (A thing renamed: its new name wherever a page links to it, the writing as it is. Rust keeps the words and
  // says them again in the rename's own step (said.rs); here they are made as they are asked for.)
  const saidWith = new WeakMap<Kept, { names: string; w: Pick<Kept, "summary" | "holds" | "links"> }>();
  const namesIn = (k: Kept) => JSON.stringify([...new Set((k.links ?? []).map((l) => l.dst))].map((a) => names?.(a) ?? null));
  const said = (k: Kept): Pick<Kept, "summary" | "holds" | "links"> => {
    if (!k.links?.length || !k.doc || k.format > FORMAT) return k;
    const now = namesIn(k);
    let w = saidWith.get(k);
    if (w?.names !== now) saidWith.set(k, (w = { names: now, w: walk(JSON.parse(k.doc) as NodeJSON, names) }));
    return w.w;
  };
  /** The names the board was last told each page with (said once more than needed after it is read whole:
   * never once less). */
  const toldWith = new WeakMap<Kept, string>();
  const infoOf = (address: string, note: number, k: Kept): PageInfo => {
    if (k.links?.length && !toldWith.has(k)) toldWith.set(k, namesIn(k));
    return { ...infoAs(address, note, k), summary: said(k).summary, holds: said(k).holds };
  };
  const again = (): PageSaid[] =>
    Object.entries(kept).flatMap(([address, k]) => {
      if (!k.links?.length || k.gone || !toldWith.has(k) || toldWith.get(k) === namesIn(k)) return [];
      toldWith.set(k, namesIn(k));
      return [{ address, rev: k.rev, summary: said(k).summary, holds: said(k).holds }];
    });
  const infoAs = (address: string, note: number, k: Kept): PageInfo => ({ address, note, format: k.format, rev: k.rev, summary: k.summary, holds: k.holds, kind: k.kind ?? null, krev: k.krev ?? 0, details: k.details ?? 0, cover: k.cover ?? null });
  const walked = (doc: string, w: Walked, format: number, rev: number, at = Date.now()): Kept => ({ format, rev, doc, summary: w.summary, holds: w.holds, links: w.links, cover: w.cover, saved_at: at });
  const ok = <T>(v: T): Promise<T> => Promise.resolve(structuredClone(v));

  /** Every page the board shows (never a gone one), with its note (pages.rs `infos`). */
  const infos = (): PageInfo[] => {
    const notes = new Set(kit.data().notes.map((n) => n.id));
    return things().flatMap((t) => {
      const k = kept[t.address];
      return k && !k.gone && t.note_id != null && notes.has(t.note_id) ? [infoOf(t.address, t.note_id, k)] : [];
    });
  };

  /** Whether removing a note would lose something: words, details (of any kind), or a kind
   * (vault.rs `kept`). */
  const keeps = (k: Kept) => k.holds > 0 || (k.details ?? 0) > 0 || k.kind != null;
  const holdsOf = (note: number) => {
    const k = keptOf(note);
    return k && !k[1].gone ? k[1].holds : 0;
  };

  /** The door (pages.rs `save`). */
  const save = (note: number, baseRev: number, doc: string): SaveAnswer => {
    const cur = keptOf(note);
    const saved = cur ? read(cur[0], note, cur[1]) : null;
    if (doc.length > MAX_BYTES) return { ok: false, why: "too-big", saved };
    const json = JSON.parse(doc) as NodeJSON & { format?: unknown };
    if (json.type !== "doc") throw new Error("not a page: no doc");
    const format = json.format === undefined ? FORMAT : typeof json.format === "number" && json.format >= 1 ? json.format : Infinity;
    if (format > FORMAT || (cur && cur[1].format > FORMAT)) return { ok: false, why: "newer", saved };
    const n = noteOf(note);
    if (!n) return { ok: false, why: "gone", saved };
    if (cur?.[1].gone) return { ok: false, why: "gone", saved };
    if (cur && cur[1].rev !== baseRev) return { ok: false, why: "stale", saved };
    if (!cur && baseRev !== 0) return { ok: false, why: "stale", saved: null };
    if (!cur && n.archived) return { ok: false, why: "gone", saved: null };
    const w = walk(json, names);
    if (!cur && w.holds === 0) return { ok: true, info: { address: thingOf(note)?.address ?? "", note, format, rev: 0, summary: "", holds: 0, ...NO_KIND } };
    let t = thingOf(note);
    if (!t) {
      t = { address: kit.address(), note_id: note, place_id: null, waiting: false, away: null, away_at: null, away_with: null, last_name: n.title, last_space: n.space };
      things().push(t);
      kit.save();
    }
    const k: Kept = { ...cur?.[1], ...walked(doc, w, format, baseRev + 1) };
    kept[t.address] = k;
    store();
    return { ok: true, info: infoOf(t.address, note, k) };
  };
  pagesOf.set(kit.data(), {
    brief,
    at: (address) => kept[address],
    ensure: (address) => (kept[address] ??= { format: FORMAT, rev: 0, doc: "", summary: "", holds: 0, saved_at: Date.now() }),
    put(address, k) {
      if (k) kept[address] = k;
      else delete kept[address];
    },
    all: () => Object.entries(kept),
    info: (address) => {
      const k = kept[address];
      const note = things().find((t) => t.address === address)?.note_id;
      return k && !k.gone && note != null && noteOf(note) ? infoOf(address, note, k) : null;
    },
    read: (note) => {
      const k = keptOf(note);
      return k && !k[1].gone ? read(k[0], note, k[1]) : null;
    },
    save,
    write(address, doc, at) {
      kept[address] = { ...kept[address], ...walked(JSON.stringify(doc), walk(doc as NodeJSON, names), FORMAT, (kept[address]?.rev ?? 0) + 1, at) };
    },
    store,
    get names() {
      return names;
    },
    set names(f) {
      names = f;
    },
    said,
    again,
    get words() {
      return vaultWords;
    },
    set words(f) {
      vaultWords = f;
    },
    picture: (name, url) => void pictures.set(name, url),
  });

  /** A kept file or picture: named by the SHA-256 of its bytes. */
  const keep = async (bytes: Uint8Array, ext: string, filename: string, url: string | null): Promise<StoredFile> => {
    const name = `${await sha256(bytes)}${ext ? "." + ext : ""}`;
    if (url) pictures.set(name, url);
    const picture = PICTURE_KINDS.includes(ext);
    return { name, size: bytes.length, w: picture ? 640 : null, h: picture ? 360 : null, kind: ext, filename: picture ? "" : filename };
  };
  /** A path stands for a file of that name: its bytes are its path, its size made up from it. */
  const fromPath = async (path: string, picture: boolean) => {
    const ext = extOf(path);
    const file = await keep(new TextEncoder().encode(path), ext, path.split(/[\\/]/).pop() ?? path, null);
    if (picture) pictures.set(file.name, placeholder(file.name));
    return { ...file, size: 1000 + (path.length * 7919) % 900_000 };
  };

  // ---- Where pictures and files are kept (filesplace.rs) ----
  const dataPath = "C:\\Users\\you\\AppData\\Roaming\\com.sookera.ztodo";
  // (?place=away: the folder chosen isn't connected; ?place=stuck: a move stopped by an error,
  // ?place=stuck-away: one waiting for a drive, ?place=stuck-switched: one past its switch;
  // ?place=lost: the folder chosen there, its "Dobo" folder not this Dobo's.)
  const how = kit.params.get("place") ?? "";
  // (?place=shared: the folder chosen is one another Dobo may use too, so a move out of it copies;
  // ?place=looking: the folder hasn't answered yet.)
  let shared = how === "shared";
  const away = how === "away" || how === "lost" || how === "looking";
  let place: FilesPlace = { path: dataPath, default: true, reachable: !away, moving: null, waiting: away ? 3 : 0, stuck: null, lost: how === "lost" };
  if (how === "away") place = { ...place, path: "D:\\Dobo files", default: false };
  if (how === "lost") place = { ...place, path: "E:\\", default: false };
  if (how === "looking") place = { ...place, path: "\\\\nas\\files", default: false, waiting: 0, looking: true };
  if (shared) place = { ...place, path: "D:\\Dobo files", default: false };
  if (how.startsWith("stuck"))
    place = {
      ...place,
      stuck: { to: "E:\\Photos", why: how === "stuck-away" ? "away" : "pictures\\12-0.png: the copy isn’t the same as the file", switched: how === "stuck-switched" },
    };
  const move = (to: string, isDefault: boolean): Promise<FilesPlace> => {
    // (As filesplace.rs `plan`: one at a time, and nothing moves from a folder away.)
    if (place.moving || place.stuck) return Promise.reject("moving");
    const copies = shared;
    if (!place.reachable) return Promise.reject("away");
    // (The folder the files are in already: nothing moves, the place answered as it is.)
    if (isDefault ? place.default : !place.default && to.trim().toLowerCase() === place.path.toLowerCase()) return ok(place);
    if (/full/i.test(to)) return Promise.reject("full");
    if (/read.?only|locked/i.test(to)) return Promise.reject("not-writable");
    if (/dobo-full-of-yours/i.test(to)) return Promise.reject("not-empty");
    if (!isDefault && to.toLowerCase().startsWith(dataPath.toLowerCase())) return Promise.reject("inside-data");
    const total = 240, bytesTotal = 3.2 * 1024 ** 3;
    let done = 0;
    place = { ...place, moving: { done, total, bytes_done: 0, bytes_total: bytesTotal, to, copies } };
    const step = () => {
      done = Math.min(total, done + 24);
      if (done === total) shared = false;
      place = done < total ? { ...place, moving: { done, total, bytes_done: (bytesTotal * done) / total, bytes_total: bytesTotal, to, copies } } : { path: to, default: isDefault, reachable: true, moving: null, waiting: 0, stuck: null, lost: false };
      kit.emit("files-place", structuredClone(place));
      if (done < total) setTimeout(step, 200);
    };
    setTimeout(step, 200);
    return ok(place);
  };

  // ---- The samples, once ----
  const make = (title: string, space: Space, color: string, lines: [Item["kind"], string][]): Note => {
    const d = kit.data();
    const sort = d.notes.reduce((m, n) => Math.max(m, n.sort), 0) + 1;
    const n: Note = { id: kit.nextId("notes"), title, space, palette: "soft", color, sort, archived: false, created_at: Date.now(), wide: false, folded: false, paper: "plain", ground: "", board_id: null };
    d.notes.push(n);
    lines.forEach(([kind, text], i) => d.items.push(kit.blankItem({ id: kit.nextId("items"), note_id: n.id, kind, text, sort: i })));
    return n;
  };
  const writeOnce = (n: Note, doc: object, fresh = false) => {
    if (!fresh && holdsOf(n.id) > 0) return;
    const t = fresh ? undefined : thingOf(n.id);
    // (Straight into the kept pages: a sample's note may be in the Trash, where the door says no.)
    const text = JSON.stringify(doc);
    const w = walk(doc as NodeJSON);
    const address = t?.address ?? kit.address();
    if (!t) things().push({ address, note_id: n.id, place_id: null, waiting: false, away: null, away_at: null, away_with: null, last_name: n.title, last_space: n.space });
    kept[address] = walked(text, w, FORMAT, 1);
  };
  const named = (title: string) => kit.data().notes.find((n) => n.title === title);
  if (kit.params.get("pages") === "sample") {
    const welcome =
      named("Welcome screen") ??
      make("Welcome screen", "work", "Sky", [
        ["task", "Choose the photograph"],
        ["task", "Write the one sentence"],
        ["idea", "No slogan: the photograph says it"],
      ]);
    const dune = named("Dune") ?? make("Dune", "personal", "Peach", [["idea", "Slow for a hundred pages, then it never lets go"]]);
    writeOnce(welcome, kindsPage());
    writeOnce(dune, longPage(12, 1500));
    // (With ?trash=sample, a note in the Archive that holds only writing: its card shows its
    // first words.)
    if (kit.params.get("trash") === "sample") {
      const letter = named("Letter to Paul") ?? make("Letter to Paul", "personal", "Butter", []);
      if (!letter.archived) Object.assign(letter, { archived: true, archived_at: Date.now() - 6 * 86_400_000 });
      const para = (id: string, text: string) => ({ type: "paragraph", attrs: { id }, content: [{ type: "text", text }] });
      writeOnce(letter, {
        format: FORMAT,
        type: "doc",
        content: [
          para("lp1", "Dear Paul, the oak table is finished at last. The grain came out warmer than the photograph promised."),
          para("lp2", "The chairs will follow in January, once the workshop is calm again."),
        ],
      });
    }
    kit.save();
    store();
  }
  if (kit.params.get("pages") === "heavy") {
    const book = named("Book draft") ?? make("Book draft", "work", "Sand", [["task", "Chapter three"]]);
    writeOnce(book, longPage(11, 6000));
    const d = kit.data();
    if (!d.notes.some((n) => n.title === "Old page 1")) {
      const now = Date.now();
      for (let i = 1; i <= 5000; i++) {
        const n: Note = { id: kit.nextId("notes"), title: `Old page ${i}`, space: i % 2 ? "work" : "personal", palette: "soft", color: "Sand", sort: i, archived: true, archived_at: now - i * 60_000, created_at: now - i * 60_000, wide: false, folded: false, paper: "plain", ground: "", board_id: null };
        d.notes.push(n);
        writeOnce(n, longPage(1000 + i, 40), true);
      }
    }
  }

  return {
    /** For `load_all`. */
    infos,
    place: () => place,
    holdsOf,
    /** `delete_note`'s say: a note whose page holds something, or has a kind or details, goes to the
     * Trash (true), unless for good (its page kept aside). Null: deleted as before. */
    deleting(id: number, forGood: boolean): boolean | null {
      const k = keptOf(id);
      if (!k || k[1].gone || !keeps(k[1])) {
        // (A page that holds nothing goes with its note.)
        if (k) delete kept[k[0]];
        store();
        return null;
      }
      if (!forGood) {
        kit.trash([id]);
        return true;
      }
      k[1].gone = true;
      store();
      return null;
    },
    /** `restore` puts notes back: their pages come back too (pages.rs `ungone`). */
    restored(ids: number[]) {
      for (const id of ids) {
        const k = keptOf(id);
        if (k?.[1].gone) delete k[1].gone;
      }
      store();
    },
    backend: {
      pageRead: (note: number) => {
        const k = keptOf(note);
        return ok(k && !k[1].gone ? read(k[0], note, k[1]) : null);
      },
      pageSave: (note: number, baseRev: number, doc: string) => {
        try {
          return ok(save(note, baseRev, doc));
        } catch (e) {
          return Promise.reject(String(e));
        }
      },
      pagePictureBytes: async (bytes: Uint8Array, ext: string) => {
        const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>]));
        return keep(bytes, ext.toLowerCase(), "", url);
      },
      pagePictureFile: (path: string) => fromPath(path, true),
      pageFileCopy: (path: string) => fromPath(path, PICTURE_KINDS.includes(extOf(path))),
      // (A path with "big" in it stands for a file over 100 MB: 240 MB.)
      pageFileSize: (path: string) => ok(/big/i.test(path) ? 240 * 1024 * 1024 : 1000 + (path.length * 7919) % 900_000),
      // (Windows' file picker, as a question: the path typed, or null when cancelled.)
      pagePickFile: () => ok(window.prompt("Choose a file (a path)", "C:\\Users\\you\\Documents\\Quote.pdf")?.trim() || null),
      pageFileOpen: (name: string, filename: string) => {
        console.info("preview: open", filename, name);
        return Promise.resolve();
      },
      pageFileShow: (name: string) => {
        console.info("preview: show in File Explorer", name);
        return Promise.resolve();
      },
      pageFileSaveAs: (name: string, filename: string) => Promise.resolve(window.prompt("Save a copy as", filename) != null && !!name),
      pageBookmark: (url: string) => {
        const host = url.replace(/^https?:\/\//, "").split("/")[0].replace(/^www\./, "");
        return new Promise<{ title: string; pic: string | null }>((res) =>
          setTimeout(async () => {
            const pic = await keep(new TextEncoder().encode(url), "png", "", null);
            pictures.set(pic.name, placeholder(pic.name));
            res({ title: `A page on ${host}`, pic: pic.name });
          }, 500),
        );
      },
      pagePicturePath: (name: string, board: boolean) => {
        void board;
        if (!STORED_NAME.test(name)) return Promise.reject("not a kept picture");
        return ok(pictures.get(name) ?? placeholder(name));
      },
      searchWriting: (query: string, limit: number) => {
        const want = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
        if (!want.length) return ok([] as WritingHit[]);
        const hits: [number, WritingHit][] = [];
        for (const t of things()) {
          const k = kept[t.address];
          const n = t.note_id != null ? noteOf(t.note_id) : undefined;
          if (!k || k.gone || !n) continue;
          const away: WritingHit["away"] = t.away === "trash" ? "trash" : n.archived ? "archive" : "";
          for (const [block, text] of [...walk(JSON.parse(k.doc || EMPTY), names).blocks, ...(vaultWords?.(t.address) ?? []).map(([f, words]) => [`detail:${f}`, words])]) {
            // (Folded a character at a time, so a place in the folded words is one in the text.)
            const chars = [...text];
            let folded = "";
            const at: number[] = [];
            chars.forEach((c, i) => {
              const f = fold(c);
              folded += f;
              for (let j = 0; j < f.length; j++) at.push(i);
            });
            at.push(chars.length);
            const words = [...folded.matchAll(/[\p{L}\p{N}]+/gu)];
            const found = want.map((q) => words.find((m) => m[0].startsWith(q)));
            if (found.some((m) => !m)) continue;
            const first = Math.min(...found.map((m) => at[m!.index!]));
            const from = Math.max(0, first - 40);
            const snippet = (from ? "…" : "") + chars.slice(from, from + 160).join("").replace(/\s/g, " ");
            const shift = from ? 1 - from : 0;
            const marks = found.map((m, i) => [at[m!.index!] + shift, at[m!.index! + want[i].length] + shift] as [number, number]);
            hits.push([away === "" ? 0 : away === "archive" ? 1 : 2, { note: n.id, address: t.address, block, snippet, marks, away }]);
            break;
          }
        }
        return ok(hits.sort((a, b) => a[0] - b[0]).slice(0, limit).map((h) => h[1]));
      },
      searchRebuild: () => {
        setTimeout(() => kit.emit("search-ready", null), 300);
        return Promise.resolve();
      },
      writingFlushed: (id: number) => {
        void id;
        return Promise.resolve();
      },
      filesPlaceGet: () => ok(place),
      // (The folder picker: a prompt in the preview. The question before a move: 3.2 GB here, and
      // 412 GB free there, a path with "full" in it 1.2 GB.)
      filesPlacePick: () => Promise.resolve(window.prompt("Folder for pictures and files", "D:\\Dobo files")),
      // (The folder the files are in already: nothing moves, as Rust's `move_size` says.)
      filesPlaceSize: (path: string | null) => {
        const here = path == null ? place.default : !place.default && path.trim().toLowerCase() === place.path.toLowerCase();
        const copies = shared;
        return ok({ bytes: !here && (place.default || place.reachable) ? 3.2 * 1024 ** 3 : 0, free: (/full/i.test(path ?? "") ? 1.2 : 412) * 1024 ** 3, copies });
      },
      filesPlaceChoose: (path: string) => move(path, false),
      filesPlaceDefault: () => move(dataPath, true),
      filesPlaceRetry: () => {
        const s = place.stuck;
        if (!s || place.moving) return ok(place);
        place = { ...place, stuck: null };
        return move(s.to, s.to === dataPath);
      },
      filesPlaceCancel: () => {
        if (place.moving) return Promise.reject("moving");
        if (place.stuck?.switched && place.stuck.why !== "away") return Promise.reject("switched");
        place = { ...place, stuck: null };
        kit.emit("files-place", structuredClone(place));
        return ok(place);
      },
      filesPlaceForget: () => {
        // (As filesplace.rs `forget_place`: only while away; what waits here becomes the data folder's.)
        if (place.default) return ok(place);
        if (place.reachable) return Promise.reject("not-away");
        if (place.moving || place.stuck?.switched) return Promise.reject("moving");
        place = { path: dataPath, default: true, reachable: true, moving: null, waiting: 0, stuck: null, lost: false };
        kit.emit("files-place", structuredClone(place));
        return ok(place);
      },
    },
  };
}
