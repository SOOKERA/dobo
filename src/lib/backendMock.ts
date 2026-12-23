// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's backend (a plain browser, `npm run dev` without Tauri): everything kept in
// localStorage, with the app's rules (db.rs, reminders.rs) where the board needs them. Loaded only
// there (backend.ts `backendPromise`): the app never carries it. See backend.ts for its flags.
// The preview never rings: a task unticked past its time waits a minute as in the app, but no
// clock rings it then, so it doesn't come back to the Now card.
import { NOT_OURS } from "./ownFiles";
import { daysApart, reopensAt, shiftDays, tickRepeat, untickedRule, waitsUntil, type MyDay } from "./doneLog";
import { dockMost, dockWidth, widthForScreen } from "./dock";
import { createProblem, dropGoneSteps, freeName, moveProblem, problemText, sortAtEnd, tidyPlaces, withoutPlace } from "./places";
import { isHour12, t } from "./i18n.svelte";
import { firstOccurrence, validAt } from "./repeat";
import type { ReportProblem } from "./report";
import { heavyWall, sampleWall, wallMock } from "./backendMockWall";
import { pagesMock } from "./backendMockPages";
import { vaultMock } from "./backendMockVault";
import { floatFeed, type FeedKit, type FloatFeed } from "../float/feed";
import { seeThrough, type FloatState } from "../float/floatLogic";
import { groundLook, groundSwatch, swatchOf } from "./palette";
import { inkImage, inksOf } from "./wallPencil";
import { fileBox, pictureLook } from "./wallStyle";
import type {
  DeletedPlace,
  Done,
  Everything,
  Item,
  Note,
  Picture,
  Place,
  PlaceKind,
  Repeat,
  Rhythm,
  Space,
  Thing,
  TrashClock,
  WindowInfo,
} from "./types";
import { PICTURE_MAX, blankItem, tooBig, type Backend, type RingFields, type BackupInfo, type BackupNotice, type BackupStatus, type DataInfo, type RecoveryChoice, type RecoveryProblem, type UpdateView } from "./backend";

// (The preview's storage keys keep the app's working name, ZToDo: a preview board survives.)
const KEY = "ztodo-mock-v3";
const MIN = 60_000;

/** A drawn placeholder picture for the preview (a perspective floor, like the boards). */
function samplePicture(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 240 150"><rect width="240" height="150" fill="hsl(${hue},18%,88%)"/><path d="M0 150 L120 58 L240 150 Z" fill="hsl(${hue},16%,82%)"/><path d="M120 58 L40 150 M120 58 L80 150 M120 58 L160 150 M120 58 L200 150 M30 128 H210 M58 107 H182 M82 88 H158 M100 74 H140" stroke="hsl(${hue},14%,70%)" stroke-width="1"/><path d="M70 138 L104 94 L150 103 L176 140 Z" fill="hsl(${hue},45%,62%)" fill-opacity="0.45" stroke="hsl(${hue},45%,50%)" stroke-width="1.4"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function seed(): Everything {
  const now = Date.now();
  const nextMonday = (h: number) => {
    const d = new Date();
    d.setHours(h, 0, 0, 0);
    do d.setDate(d.getDate() + 1);
    while (d.getDay() !== 1);
    return d.getTime();
  };
  const at = (h: number, m: number, plusDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + plusDays);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  /** The next time on one of these weekdays at h:m, after now. */
  const nextOn = (days: number[], h: number, m: number) => {
    for (let k = 0; ; k++) if (at(h, m, k) > now && days.includes(new Date(at(h, m, k)).getDay())) return at(h, m, k);
  };
  const point = nextOn([1, 4], 9, 30);
  const timesheet = nextOn([5], 16, 0);
  const thisGift = new Date(new Date().getFullYear(), new Date().getMonth(), 5, 10).getTime();
  const gift = thisGift > now ? thisGift : new Date(new Date().getFullYear(), new Date().getMonth() + 1, 5, 10).getTime();
  /** `t` moved by `days` (calendar days, the same time of day). */
  const plus = (t: number, days: number) => {
    const d = new Date(t);
    d.setDate(d.getDate() + days);
    return d.getTime();
  };
  let nid = 0;
  let iid = 0;
  const notes: Note[] = [];
  const items: Item[] = [];
  type Line = [Item["kind"], string, Partial<Item>?];
  const note = (title: string, space: Space, color: string, lines: Line[]) => {
    const id = ++nid;
    notes.push({ id, title, space, palette: "soft", color, sort: id, archived: false, created_at: now, wide: false, folded: false, paper: "plain", ground: "" });
    lines.forEach(([kind, text, over], i) => items.push(blankItem({ id: ++iid, note_id: id, kind, text, sort: i, created_at: now - (lines.length - i) * 3600_000, ...over })));
    return id;
  };
  note("Inbox", "work", "Butter", [
    ["task", "Ask Marlène for the Hallway B files"],
    ["task", "Book of Cordials"],
    [
      "task",
      "Shutter handbook to read",
      { link: { url: "https://www.example.com/shutters/oak-surfaces", title: "Oak surfaces in real homes: a practical handbook", site: "example.com", image: samplePicture(200) } },
    ],
    ["idea", "Off days : lampions, cerfs-volants vus en passant"],
  ]);
  const lind = note("Lindwick", "work", "Sky", [
    ["task", "Reply to Lindwick about the labels", { due_at: now - 12 * MIN, ring_state: "ringing", rings: 3, last_ring_at: now - 2 * MIN }],
    ["task", "Migrate the Lindwick stock to Barn 2"],
    ["task", "Tags et 4 rouleaux kraft", { due_at: at(9, 0, 1) }],
    ["task", "Timesheet to Lindwick", { due_at: timesheet, created_at: now - 200 * 86400_000, repeat: { freq: "week", interval: 2, days: [5], monthday: null, ends: { kind: "never" }, done: 11, at: "16:00" } }],
    ["idea", "Photo d’atelier pour Lindwick"],
    ["idea", "Wallpaper Hallways B"],
  ]);
  const migrate = items.find((i) => i.note_id === lind && i.text.startsWith("Migrate"))!;
  items.push(blankItem({ id: ++iid, note_id: lind, kind: "task", text: "List the crates to move", parent_id: migrate.id, sort: 10 }));
  items.push(blankItem({ id: ++iid, note_id: lind, kind: "task", text: "Ask Jo for the barn access", parent_id: migrate.id, sort: 11, done_at: now }));
  // Repeating tasks with their history: "Weekly" (Mondays, over a year, some missed), a daily one
  // ticked this morning, waiting for tomorrow; a team point on Mondays and Thursdays (some weeks
  // only one of the two), a timesheet every 2 weeks, a gift each month (their years of weeks and
  // of months in History).
  const weekly = nextMonday(10);
  const morning = Math.min(now - MIN, at(7, 35));
  const hub = note("Hub", "work", "Sage", [
    ["task", "Call livreurs, début et fin de mois", { due_at: at(15, 0) }],
    ["task", "Weekly", { due_at: weekly, created_at: now - 430 * 86400_000, repeat: { freq: "week", interval: 1, days: [1], monthday: null, ends: { kind: "never" }, done: 52, at: "10:00" } }],
    ["task", "Point atelier", { due_at: point, created_at: now - 120 * 86400_000, repeat: { freq: "week", interval: 1, days: [1, 4], monthday: null, ends: { kind: "never" }, done: 24, at: "09:30" } }],
    [
      "task",
      "Stretch, 10 min",
      { due_at: at(7, 30, 1), done_at: morning, created_at: now - 45 * 86400_000, repeat: { freq: "day", interval: 1, days: [], monthday: null, ends: { kind: "never" }, done: 40, at: "07:30", ticked: { due: at(7, 30), done: 39 } } },
    ],
    ["idea", "Mini étagère pour le hub"],
    ["idea", "Quatre bancs pour le hub"],
  ]);
  const chenby = note("Chenby Co", "work", "Rose", [
    ["task", "Send napkin samples to Chenby", { due_at: at(17, 30), alarm: "deadline", rhythm: { preset: "normal" } }],
    ["task", "Fix glass on oak frame"],
    ["task", "Gift wrap separate"],
    ["task", "Get some plaster, 1/2 bag", { done_at: now }],
  ]);
  note("Ribbon · Great Pantry", "work", "Lilac", [
    ["task", "Better Great Pantry"],
    ["task", "Pantry shelf labels"],
    ["task", "Ruban, dentelle"],
    ["idea", "Lin mat, coton brillant"],
    ["idea", "Bocaux et paniers en un seul lot"],
  ]);
  note("Tarte du mois", "personal", "Ocean", [
    ["idea", "Napper dans l’ordre, sans déborder"],
    ["idea", "6 pommes dessus : plus une galette qu’une tourte"],
    ["idea", "Moins de sucre, plus de fruits et d’amandes"],
  ]);
  note("Marquetry order", "work", "Stone", [
    ["task", "Countersink brass hinges"],
    ["task", "Oak", { done_at: now }],
    ["task", "Walnut, rosewood"],
    ["task", "Lacquer"],
    ["task", "Bevel / XL"],
    ["task", "Lattices"],
  ]);
  note("Photographies", "personal", "Peach", [
    ["task", "Agrandir la photo du jardin"],
    ["task", "Tirage mensuel", { due_at: gift, created_at: now - 500 * 86400_000, repeat: { freq: "month", interval: 1, days: [], monthday: 5, ends: { kind: "never" }, done: 12, at: "10:00" } }],
    ["idea", "Cadre en merisier"],
  ]);
  const pictures: Picture[] = [0, 1, 2].map((k) => ({ id: k + 1, note_id: chenby, item_id: null, path: samplePicture([350, 20, 300][k]), sort: k, created_at: now }));
  const done_log: Done[] = [];
  const weeklyId = items.find((i) => i.note_id === hub && i.text === "Weekly")!.id;
  const stretchId = items.find((i) => i.note_id === hub && i.text.startsWith("Stretch"))!.id;
  const idOf = (text: string) => items.find((i) => i.text === text)!.id;
  const log = (item_id: number, due_at: number, late = 0) => done_log.push({ id: done_log.length + 1, item_id, due_at, done_at: due_at + late * MIN });
  for (let k = 60; k >= 1; k--) if (![3, 7, 15, 16, 24, 31, 44].includes(k)) log(weeklyId, plus(weekly, -7 * k), (k % 3) * 40);
  // (Mondays and Thursdays, newest first: a few missed, so some weeks are only half done.)
  const points = Array.from({ length: 16 * 7 }, (_, k) => plus(point, -(k + 1))).filter((t) => [1, 4].includes(new Date(t).getDay()));
  points.forEach((due, n) => ![1, 6, 12, 13, 21].includes(n) && log(idOf("Point atelier"), due, 5));
  for (let k = 14; k >= 1; k--) if (![4, 9].includes(k)) log(idOf("Timesheet to Lindwick"), plus(timesheet, -14 * k), 20);
  for (let k = 14; k >= 1; k--) {
    const d = new Date(gift);
    if (![3, 8].includes(k)) log(idOf("Tirage mensuel"), new Date(d.getFullYear(), d.getMonth() - k, 5, 10).getTime(), 90);
  }
  for (let k = 44; k >= 1; k--) if (![7, 12, 13, 21, 30, 38].includes(k)) done_log.push({ id: done_log.length + 1, item_id: stretchId, due_at: at(7, 30, -k), done_at: at(7, 30 + (k % 4) * 9, -k) });
  done_log.push({ id: done_log.length + 1, item_id: stretchId, due_at: at(7, 30), done_at: morning });
  return { notes, items, pictures, settings: {}, done_log };
}

const PRESETS: Record<"gentle" | "normal" | "insistent", Rhythm> = {
  gentle: { start: 30, pre: [15], every: 10, max: 3, checkin: 45, notyet: 20 },
  normal: { start: 60, pre: [30, 15, 5], every: 5, max: 6, checkin: 30, notyet: 15 },
  insistent: { start: 120, pre: [60, 30, 15, 10, 5], every: 3, max: 10, checkin: 20, notyet: 10 },
};

export function mockBackend(): Backend {
  let data: Everything;
  try {
    data = JSON.parse(localStorage.getItem(KEY) || "null") || seed();
  } catch {
    data = seed();
  }
  data.pictures ??= [];
  data.done_log ??= [];
  data.places ??= [];
  // (As at the app's start, look.rs `forget_missing_picture`: your last picture whose file is
  // gone is forgotten, and the picture tile imports again. A preview's picture is a blob:
  // address, gone with the page that made it.)
  const last = data.settings?.look_last_picture as { picture?: unknown } | undefined;
  if (last && (typeof last.picture !== "string" || last.picture.startsWith("blob:"))) delete data.settings.look_last_picture;
  // (As at the app's start: the history of lines gone for good goes, and an open line keeps
  // nothing of a tick, db.rs `migrate`.)
  const ids = new Set(data.items.map((i) => i.id));
  data.done_log = data.done_log.filter((r) => ids.has(r.item_id));
  data.items = data.items.map((i) => {
    if (i.done_at != null || !i.repeat?.ticked) return i;
    const repeat = { ...i.repeat };
    delete repeat.ticked;
    return { ...i, repeat };
  });
  // (Once per moment however many writes it holds: "Move all" with a hundred lines writes the
  // whole store once, not a hundred times; the preview's timings then show the app's own costs.)
  let saving = false;
  // (A speed run, `?speedrun`, once the preview's store is there: kept in memory only, so the
  // frames measured are the app's own, not the preview's whole-store JSON; the app writes in
  // Rust, off the page. W7 fix round.)
  // (?pages=heavy and ?vault=heavy too: their notes are made in memory each time, never kept.)
  const speedRun = (new URLSearchParams(location.search).has("speedrun") && localStorage.getItem(KEY) != null) || new URLSearchParams(location.search).get("pages") === "heavy" || new URLSearchParams(location.search).get("vault") === "heavy";
  /** The vault told of each change (its calculations): given once it is made, below. */
  let changed = () => {};
  const save = () => {
    changed();
    if (saving || speedRun) return;
    saving = true;
    queueMicrotask(() => {
      saving = false;
      try {
        localStorage.setItem(KEY, JSON.stringify(data));
      } catch {
        /* preview only */
      }
    });
  };
  // A new id is never one given before, as in the app (AUTOINCREMENT): an undo that puts a
  // deleted note back never lands on one made meanwhile.
  const SEQ = "ztodo-mock-seq";
  const nextId = (table: "notes" | "items" | "pictures" | "done_log" | "places") => {
    let seq: Record<string, number> = {};
    try {
      seq = JSON.parse(localStorage.getItem(SEQ) || "{}") ?? {};
    } catch {
      /* preview only */
    }
    const id = Math.max(seq[table] ?? 0, ...(data[table] ?? []).map((x) => x.id), 0) + 1;
    seq[table] = id;
    try {
      localStorage.setItem(SEQ, JSON.stringify(seq));
    } catch {
      /* preview only */
    }
    return id;
  };
  const params = new URLSearchParams(location.search);
  const listeners: Record<string, ((p: unknown) => void)[]> = {};
  const emit = (name: string, p: unknown) => listeners[name]?.forEach((cb) => cb(p));
  // (?emit: a browser check sends what Rust would, `doboEmit("open-tidy")`: a notification's
  // Tidy, a ring… Fixes 2, covers: the Style panel left open under Tidy opened by itself.)
  if (params.has("emit")) (window as unknown as { doboEmit: typeof emit }).doboEmit = emit;
  const ok = <T,>(v: T) => Promise.resolve(structuredClone(v));
  /** A note's board as the backend keeps it: one of its space's boards, else null (its main
   * board), db.rs `update_note`. */
  const boardIn = (board: number | null | undefined, space: Space): number | null =>
    board != null && data.places!.some((p) => p.id === board && p.kind === "board" && p.space === space) ? board : null;
  /** A space's Inbox, when it has one: its first note called "Inbox" (a second one is a plain note). */
  const firstInbox = (space: Space): number | undefined => data.notes.filter((n) => n.title === "Inbox" && n.space === space && !n.archived).sort((a, b) => a.id - b.id)[0]?.id;
  /** A place of that space, whatever its kind (one a newer Dobo made is kept: places.rs `tidy`). */
  const placeIn = (id: number | null | undefined, space: Space): number | null => (id != null && data.places!.some((p) => p.id === id && p.space === space) ? id : null);
  /** A place this version may change: a board or a folder (a newer Dobo's are left as they are). */
  const newer = (p: Place) => p.kind !== "board" && p.kind !== "folder";
  // (As at the app's start, places.rs `tidy`: what points at a place that isn't there, or is of
  // the other space, points at the top instead; so do folders in a loop.)
  data.notes = data.notes.map((n) => (n.board_id != null && placeIn(n.board_id, n.space) == null ? { ...n, board_id: null } : n));
  // (Every note has its card colour, none when it had none, as db.rs reads it: `ground`.)
  data.notes = data.notes.map((n) => (typeof n.ground === "string" ? n : { ...n, ground: "" }));
  data.places = tidyPlaces(data.places);
  // (As at the app's start, look.rs `prune_board_looks`: the looks of boards that are gone go.)
  const looks = data.settings.look_boards;
  if (looks && typeof looks === "object" && !Array.isArray(looks)) {
    const kept = Object.entries(looks as Record<string, unknown>).filter(([k]) => !/^\d+$/.test(k) || data.places!.some((p) => p.id === Number(k)));
    if (kept.length !== Object.keys(looks).length) data.settings.look_boards = Object.fromEntries(kept);
  }
  // (And look.rs `prune_board_steps`: the saved columns of places that are gone.)
  const steps = dropGoneSteps(data.settings.board_steps as Record<string, unknown> | undefined, data.places);
  if (steps) data.settings.board_steps = steps;
  // ?boards=sample: Work gets a sample tree, once (the preview's board keeps it): the board
  // Workshops at the top; the folder Clients, holding the board Beta Studio and the folder Acme
  // (the boards Website and Invoices); the empty folder Admin. A few sample notes go on them.
  const sampleBoards = () => {
    const both = params.get("boards") === "both";
    if ((params.get("boards") !== "sample" && !both) || data.places!.length) return;
    const add = (kind: PlaceKind, name: string, parent: number | null, sort: number, space: Space = "work"): number => {
      const p: Place = { id: nextId("places"), space, kind, parent_id: parent, name, sort, created_at: Date.now() };
      data.places!.push(p);
      return p.id;
    };
    const workshops = add("board", "Workshops", null, 0);
    const clients = add("folder", "Clients", null, 0);
    add("folder", "Admin", null, 1);
    const beta = add("board", "Beta Studio", clients, 0);
    const acme = add("folder", "Acme", clients, 0);
    const website = add("board", "Website", acme, 0);
    add("board", "Invoices", acme, 1);
    // (?boards=both: Personal has a few too, for "Move to board…", a tree of both spaces.)
    if (both) {
      const home = add("folder", "Home", null, 0, "personal");
      add("board", "Garden", home, 0, "personal");
      add("board", "Renovation", home, 1, "personal");
      add("board", "Trips", null, 1, "personal");
    }
    const onto = new Map<string, number>([
      ["Ribbon · Great Pantry", workshops],
      ["Chenby Co", beta],
      ["Marquetry order", website],
    ]);
    data.notes = data.notes.map((n) => (n.space === "work" && onto.has(n.title) ? { ...n, board_id: onto.get(n.title)! } : n));
    // Workshops has a look of its own (boardLooks.ts): cork by day, green felt at night.
    data.settings.look_boards = {
      [String(workshops)]: {
        light: { bg: "cork", colour: "Natural", held: "auto" },
        dark: { bg: "felt", colour: "Forest", held: "auto" },
        lightFrom: { kind: "ours", id: "cork-board" },
        darkFrom: { kind: "ours", id: "felt-night" },
        theme: null,
      },
    };
    save();
  };
  sampleBoards();
  // ?calendar=sample: lines with times over this month, once (the preview's board keeps them), for
  // the Calendar: one-offs (done, late, deadlines), steps with a time of their own, Inbox lines,
  // notes on the sample boards (with ?boards=sample) and repeats of every kind with some history.
  const sampleCalendar = () => {
    if (params.get("calendar") !== "sample" || data.items.some((i) => i.text === "Dentist, Dr Martin")) return;
    const now = Date.now();
    const today = new Date(now);
    const y = today.getFullYear();
    const mo = today.getMonth();
    const last = new Date(y, mo + 1, 0).getDate();
    /** This month's day d (kept within the month) at h:m; `plus`: months on. */
    const on = (d: number, h: number, m = 0, plus = 0) => new Date(y, mo + plus, Math.min(Math.max(1, d), plus ? 28 : last), h, m).getTime();
    /** Today on by `days`, at h:m. */
    const rel = (days: number, h: number, m = 0) => new Date(y, mo, today.getDate() + days, h, m).getTime();
    const boardNamed = (name: string) => data.places!.find((p) => p.kind === "board" && p.name === name)?.id ?? null;
    let sort = data.notes.reduce((m, n) => Math.max(m, n.sort), 0);
    const noteFor = (title: string, space: Space, color: string, board: number | null = null) => {
      const n: Note = { id: nextId("notes"), title, space, palette: "soft", color, sort: ++sort, archived: false, created_at: now, wide: false, folded: false, paper: "plain", ground: "", board_id: board };
      data.notes.push(n);
      return n.id;
    };
    const inbox = (space: Space) => firstInbox(space) ?? noteFor("Inbox", space, "Butter");
    let k = 0;
    const line = (note: number, text: string, over: Partial<Item> = {}) => {
      const it = blankItem({ id: nextId("items"), note_id: note, kind: "task", text, sort: k++, created_at: now - 30 * 86_400_000, ...over });
      data.items.push(it);
      return it.id;
    };
    const log = (item_id: number, due_at: number, late = 10) => data.done_log!.push({ id: nextId("done_log"), item_id, due_at, done_at: due_at + late * MIN });
    const past = (at: number) => at < now;

    // Work: a note named like its board ("Website" on Clients › Acme › Website), the invoices, a
    // launch with steps of their own.
    const website = noteFor("Website", "work", "Sky", boardNamed("Website"));
    line(website, "Homepage copy to Acme", { due_at: on(9, 17), alarm: "deadline" });
    line(website, "Review the mobile menu", { due_at: on(4, 11, 30), done_at: past(on(4, 11, 30)) ? on(4, 12) : null });
    line(website, "Accessibility pass", { due_at: rel(-2, 15) });
    line(website, "Ship the new pricing page", { due_at: rel(3, 18), alarm: "deadline" });
    const launch = line(website, "Launch day");
    line(website, "Freeze the content", { parent_id: launch, due_at: rel(5, 10) });
    line(website, "Send the newsletter", { parent_id: launch, due_at: rel(6, 9, 30), alarm: "deadline" });
    const invoices = noteFor("Invoices", "work", "Sand", boardNamed("Invoices"));
    line(invoices, "Send the invoice to Acme", { due_at: on(last, 12), alarm: "deadline" });
    line(invoices, "Check the Beta Studio payment", { due_at: on(15, 10), done_at: past(on(15, 10)) ? on(15, 10, 20) : null });
    const planning = noteFor("Planning", "work", "Lilac");
    for (const [d, h, m, text] of [
      [2, 9, 0, "Quarter plan draft"],
      [6, 14, 0, "Workshop with the design team"],
      [11, 16, 30, "Budget review"],
      [13, 10, 0, "Interview: shop assistant"],
      [17, 11, 0, "Client call, Beta Studio"],
      [20, 15, 0, "Write the case study"],
      [22, 9, 30, "Offsite agenda"],
      [24, 17, 0, "Year-end wrap-up"],
      [27, 10, 0, "Plan January"],
    ] as const)
      line(planning, text, { due_at: on(d, h, m), done_at: on(d, h, m) < now - 86_400_000 && d % 2 === 0 ? on(d, h, m + 25) : null });
    line(planning, "Book the offsite venue", { due_at: rel(0, 16), alarm: "deadline" });
    line(planning, "Send the slides", { due_at: rel(0, 11) });
    line(planning, "Order the badges", { due_at: rel(1, 9) });
    // Repeats: every weekday, every 2 weeks, the 31st (the last day in a shorter month), after N
    // times, until a day; a weekly one left late since last week.
    const routine = noteFor("Routine", "work", "Sage");
    const repeat = (note: number, text: string, rule: Repeat, h: number, m: number, over: Partial<Item> = {}) => {
      const due = over.due_at ?? firstOccurrence(rule, h, m, today).getTime();
      return line(note, text, { due_at: due, repeat: { ...rule, at: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` }, ...over });
    };
    const never = { kind: "never" } as const;
    const standup = repeat(routine, "Stand-up", { freq: "weekday", interval: 1, ends: never, done: 30 }, 9, 15);
    for (let d = 1; d < today.getDate(); d++) {
      const at = on(d, 9, 15);
      const wd = new Date(at).getDay();
      if (wd >= 1 && wd <= 5 && d % 7 !== 3) log(standup, at, 2);
    }
    const review = repeat(routine, "Sprint review", { freq: "week", interval: 2, days: [4], ends: never, done: 8 }, 14, 0, { alarm: "deadline" });
    const reviewDue = new Date(data.items.find((i) => i.id === review)!.due_at!);
    log(review, new Date(reviewDue.getFullYear(), reviewDue.getMonth(), reviewDue.getDate() - 14, 14).getTime(), 5);
    repeat(routine, "Pay the rent", { freq: "month", interval: 1, monthday: 31, ends: never, done: 20 }, 9, 0, { alarm: "deadline" });
    repeat(routine, "Back up the NAS", { freq: "week", interval: 1, days: [0], ends: never, done: 12 }, 20, 0, { due_at: rel(-((today.getDay() + 7) % 7) - (today.getDay() === 0 ? 7 : 0), 20) });
    // Personal: a dentist, a course until next month's 20th, vitamins for 10 days, the gym.
    const home = noteFor("Home", "personal", "Peach");
    line(home, "Dentist, Dr Martin", { due_at: on(16, 8, 45) });
    line(home, "Plumber comes", { due_at: rel(2, 13, 30) });
    line(home, "Renew the passport", { due_at: on(23, 12), alarm: "deadline" });
    line(home, "Call Mum", { due_at: rel(-1, 19), done_at: rel(-1, 19, 40) });
    line(home, "Return the parcel", { due_at: rel(-3, 18) });
    const health = noteFor("Health", "personal", "Rose");
    const gym = repeat(health, "Gym", { freq: "week", interval: 1, days: [1, 3, 5], ends: never, done: 40 }, 18, 30);
    for (let d = 1; d < today.getDate(); d++) {
      const at = on(d, 18, 30);
      if ([1, 3, 5].includes(new Date(at).getDay()) && d % 4 !== 0) log(gym, at, 15);
    }
    repeat(health, "Vitamins", { freq: "day", interval: 1, ends: { kind: "after", count: 10 }, done: 3 }, 8, 0);
    repeat(health, "Water the plants", { freq: "day", interval: 3, ends: never, done: 15 }, 19, 0);
    repeat(home, "Spanish course", { freq: "week", interval: 1, days: [2], ends: { kind: "on", date: on(20, 12, 0, 1) }, done: 4 }, 19, 30);
    // Inbox lines with a time, in both spaces.
    line(inbox("work"), "Call Paul back", { due_at: rel(1, 15) });
    line(inbox("work"), "Expense report", { due_at: on(28, 10), alarm: "deadline" });
    line(inbox("personal"), "Pick up the dry cleaning", { due_at: rel(0, 18, 15) });
    save();
  };
  sampleCalendar();
  // ---- The Trash (things.rs): its clock, its marks made right and what is 30 days old gone, as
  // at the app's start ----
  data.things ??= [];
  const DAY = 86_400_000;
  /** The Trash's clock moved on to `now` and kept (things.rs `Clock`: never more than a day at a
   * look, never back). */
  const trashNow = (now = Date.now()): number => {
    const c = data.settings.trash_clock as TrashClock | undefined;
    const next = c && typeof c.at === "number" && typeof c.seen === "number" ? { at: c.at + Math.min(Math.max(now - c.seen, 0), DAY), seen: now } : { at: now, seen: now };
    data.settings.trash_clock = next;
    return next.at;
  };
  /** A new lasting address (32 hex digits). */
  const address = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  /** How a note was before it went into the Trash (things.rs `Was`, JSON in `away_with`). */
  type Was = { archived: boolean; archived_at: number | null; away?: string; away_at?: number | null; with?: string; left?: string };
  const wasOf = (t: Thing): Was | null => {
    try {
      return t.away_with ? (JSON.parse(t.away_with) as Was) : null;
    } catch {
      return null;
    }
  };
  /** The archive time the Trash gave a note (an earlier build's mark: its `away_at`). */
  const keptAt = (t: Thing) => {
    const w = wasOf(t);
    return w && "archived_at" in w ? w.archived_at : t.away_at;
  };
  /** Into the Trash (things.rs `trash`): never an Inbox, a note that isn't there or one in the
   * Trash already. Its archive time the real time (from the Archive: the one it had). */
  const trashIn = (ids: number[], at: number, now = Date.now(), had: number | null = null) => {
    for (const id of ids) {
      const n = data.notes.find((x) => x.id === id);
      if (!n || firstInbox(n.space) === id) continue;
      const t = data.things!.find((x) => x.note_id === n.id);
      // (A note that is a board goes with it: vault.rs `put_away_place`.)
      if (t?.away === "trash" || t?.away === "gone" || t?.place_id != null) continue;
      if (t && had != null && vault.trashed(t, had)) continue;
      const left = t ? vault.leaves(t) : undefined;
      const was: Was = { archived: n.archived, archived_at: n.archived ? (n.archived_at ?? null) : now, ...(t?.away ? { away: t.away, away_at: t.away_at } : {}), ...(left ? { left } : {}) };
      Object.assign(n, { archived: true, archived_at: was.archived_at });
      const mark = { away: "trash", away_at: at, away_with: JSON.stringify(was), last_name: n.title, last_space: n.space };
      if (t) Object.assign(t, mark);
      else data.things!.push({ address: address(), note_id: n.id, place_id: null, waiting: false, ...mark });
    }
  };
  // (things.rs `repair`: a row whose note is gone goes; a note out of the Archive is live; one
  // archived again since, with a new time, is in the Archive; a board's row is left alone.)
  data.things = data.things.filter((t) => t.note_id == null || t.place_id != null || data.notes.some((n) => n.id === t.note_id));
  for (const t of data.things) {
    const n = data.notes.find((x) => x.id === t.note_id);
    if (!n || t.place_id != null) continue;
    const prior = t.away === "trash" ? wasOf(t)?.away : undefined;
    if ((t.away === "trash" || t.away === "archive") && !n.archived) {
      const keep = prior != null && prior !== "trash" && prior !== "archive";
      Object.assign(t, { away: keep ? prior : null, away_at: keep ? wasOf(t)?.away_at : null, away_with: t.away === "trash" ? null : t.away_with });
    } else if (t.away === "trash" && (n.archived_at ?? null) !== keptAt(t)) {
      const keep = prior != null && prior !== "trash";
      Object.assign(t, { away: keep ? prior : null, away_at: keep ? wasOf(t)?.away_at : null, away_with: null });
    }
    Object.assign(t, { last_name: n.title, last_space: n.space });
  }
  {
    // (things.rs `at_start`: 30 days in on the Trash's clock, still marked as this version marks.)
    const at = trashNow();
    const due = new Set(
      data.things.flatMap((t) => {
        const n = data.notes.find((x) => x.id === t.note_id);
        return t.place_id == null && t.away === "trash" && t.away_at != null && t.away_at + 30 * DAY <= at && n?.archived && (n.archived_at ?? null) === keptAt(t) ? [n.id] : [];
      }),
    );
    if (due.size) {
      data.notes = data.notes.filter((n) => !due.has(n.id));
      data.items = data.items.filter((i) => !due.has(i.note_id));
      data.pictures = data.pictures.filter((p) => !due.has(p.note_id));
      data.things = data.things.filter((t) => t.note_id == null || !due.has(t.note_id));
    }
  }
  // ?trash=sample: two notes in the Trash (one put there today, one 18 days ago: "Gone in 12
  // days") and two in the Archive, once (the preview's board keeps them).
  const sampleTrash = () => {
    if (params.get("trash") !== "sample" || data.notes.some((n) => n.title === "Open day 2025")) return;
    const now = Date.now();
    let sort = data.notes.reduce((m, n) => Math.max(m, n.sort), 0);
    const make = (title: string, space: Space, color: string, lines: [Item["kind"], string, Partial<Item>?][]) => {
      const n: Note = { id: nextId("notes"), title, space, palette: "soft", color, sort: ++sort, archived: false, created_at: now - 40 * DAY, wide: false, folded: false, paper: "plain", ground: "", board_id: null };
      data.notes.push(n);
      lines.forEach(([kind, text, over], i) => data.items.push(blankItem({ id: nextId("items"), note_id: n.id, kind, text, sort: i, created_at: now - 40 * DAY, ...over })));
      return n;
    };
    const open = make("Open day 2025", "work", "Sky", [
      ["task", "Book the hall", { done_at: now - 30 * DAY }],
      ["task", "Print the badges", { done_at: now - 30 * DAY }],
      ["task", "Thank the speakers"],
      ["idea", "A wall of photos by the door"],
    ]);
    const dune = make("Dune", "personal", "Peach", [
      ["task", "Read over two weeks in November"],
      ["idea", "Slow for a hundred pages, then it never lets go"],
    ]);
    const fair = make("Summer fair", "work", "Lilac", [
      ["task", "Book the table", { done_at: now - 5 * DAY }],
      ["task", "Print the cards", { done_at: now - 5 * DAY }],
      ["idea", "Thank Ana"],
    ]);
    const site = make("Website copy", "work", "Sage", [
      ["task", "Home page", { done_at: now - 2 * DAY }],
      ["task", "About us"],
    ]);
    const at = trashNow(now);
    Object.assign(fair, { archived: true, archived_at: now - 3 * DAY });
    Object.assign(site, { archived: true, archived_at: now });
    trashIn([dune.id], at - 18 * DAY);
    trashIn([open.id], at);
    save();
  };
  sampleTrash();
  // The pages written in (backendMockPages.ts): the door's rules, ?pages=sample or ?pages=heavy.
  const pages = pagesMock({ data: () => data, save, nextId, address, trash: (ids) => (trashIn(ids, trashNow()), save()), params, emit, blankItem });
  // The vault (backendMockVault.ts): waiting notes, boards that are notes, links, kinds, lists.
  const vault = vaultMock({ data: () => data, save, nextId, address, params, emit });
  changed = vault.changed;
  // The walls (backendMockWall.ts): their rows tidied as at the app's start (wall.rs `prune`),
  // then ?wall=sample or ?wall=heavy, once.
  const kit = { data: () => data, save, nextId };
  const wall = wallMock(kit);
  wall.prune();
  if (params.get("wall") === "sample") sampleWall(kit);
  if (params.get("wall") === "heavy") heavyWall(kit);
  // Float on top (float.rs): the board marks what floats (no window opens in a browser); the
  // float's own page is previewed at /float.html, its item ?id=… or the first ?pick=picture (or
  // zone) of the walls (with ?wall=sample), ?gone as one taken off its wall, ?through with clicks
  // going through it, ?taken with Ctrl+Alt+T another app's.
  const floatsOpen = new Set<string>();
  const live = () => (data.wall_items ?? []).filter((r) => r.deleted_at == null);
  const floatPage = typeof location.pathname === "string" && location.pathname.endsWith("/float.html");
  const floatId = floatPage ? (params.get("id") ?? live().find((r) => r.kind === (params.get("pick") === "zone" ? "zone" : "picture"))?.id ?? "none") : null;
  let floatThrough = params.has("through");
  const floatKit = (): FeedKit => ({
    row: (id) => live().find((r) => r.id === id),
    rowsOn: (board) => live().filter((r) => r.board === board),
    note: (_board, id) => data.notes.find((n) => n.id === id && !n.archived),
    lines: (id) => data.items.filter((i) => i.note_id === id && i.parent_id == null).sort((a, b) => a.sort - b.sort || a.id - b.id),
    tone: (n) => {
      const s = swatchOf(n, []);
      return { light: s.light, dark: s.dark };
    },
    ground: (n) => {
      // (The same palette as its dot's, above.)
      const s = groundSwatch(n.ground, []);
      return s ? { light: groundLook(s, false)!, dark: groundLook(s, true)! } : null;
    },
    // (A picture's pencil strokes, as the board sends them: W9.)
    ink: (r) => {
      const list = inksOf(live().filter((x) => x.kind === "ink" && x.board === r.board && (x.style as { on?: unknown }).on === r.id).sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1)));
      if (!list.length) return null;
      const f = fileBox(r, pictureLook(r.style).crop);
      return inkImage(list, f.w > 0 && f.h > 0 ? f.h / f.w : 1);
    },
  });
  const floatNow = (): FloatState => ({ id: floatId ?? "", through: floatThrough, taken: params.has("taken"), keys: "Ctrl+Alt+T" });
  const recover = params.get("recover");
  // What's new (whatsnew.ts): ?updated=1.1.0 (or =unknown) is the first start after an update
  // from that version, as whatsnew.rs notes it; ?fresh, a first install (nothing noted yet);
  // ?version=… the running version (else 1.1.0, or 1.2.0 with ?updated). ?terms=ask: the terms
  // not accepted yet (an existing copy asked once, as at its first start after 1.1).
  const previewVersion = params.get("version") || (params.has("updated") ? "1.2.0" : "1.1.0");
  if (params.has("updated")) data.settings.whats_new_seen = params.get("updated") || "unknown";
  if (params.has("fresh")) delete data.settings.whats_new_seen;
  if (params.get("terms") === "ask") delete data.settings.terms_accepted;
  if (params.get("clock") === "12" || params.get("clock") === "24") data.settings.clock = params.get("clock");
  // The Wall's own tour (wallTourSettings.ts): ?walltour=new, never seen nor offered (it starts at a
  // wall's first plain opening, or offers itself to a 1.5.0 Wall user); =seen, seen once; =offered,
  // its toast shown once.
  const wallTourFlag = params.get("walltour");
  if (wallTourFlag === "new") {
    delete data.settings.wall_tour_seen;
    delete data.settings.wall_tour_offered;
  } else if (wallTourFlag === "seen") data.settings.wall_tour_seen = Date.now();
  else if (wallTourFlag === "offered") data.settings.wall_tour_offered = Date.now();
  // The Settings tour (settingsTour.svelte.ts): ?settingstour=new, never seen (it starts at
  // Settings' first plain opening); =seen, seen once (UI checks opening Settings for anything else).
  const settingsTourFlag = params.get("settingstour");
  if (settingsTourFlag === "new") delete data.settings.settings_tour_seen;
  else if (settingsTourFlag === "seen") data.settings.settings_tour_seen = Date.now();
  const previewKept = `broken-${new Date().toISOString().slice(0, 10)}.sqlite`;
  let previewChosen: RecoveryChoice | null = null;
  let previewContinueFailed = false;
  let previewProblem: RecoveryProblem | null =
    recover === "damaged" || recover === "locked" || recover === "readonly" || recover === "failed" || recover === "portable"
      ? {
          kind: recover,
          error: recover === "damaged" ? (params.has("whole") ? "" : "database disk image is malformed") : recover === "locked" ? "The process cannot access the file because it is being used by another process. (os error 32)" : recover === "readonly" ? "Access is denied. (os error 5)" : recover === "portable" ? "" : "disk I/O error",
          data: "C:\\Users\\you\\AppData\\Roaming\\com.sookera.ztodo",
          file: "C:\\Users\\you\\AppData\\Roaming\\com.sookera.ztodo\\ztodo.sqlite",
          kept_as: recover === "damaged" && params.has("aside") ? previewKept : null,
          // (…&counts=0: none could be counted; …&one: one note and one line.)
          backup: recover === "damaged" || recover === "failed" ? (params.get("backup") === "0" ? null : { path: "preview/backup", at: Date.now() - 26 * 3600_000, counts: params.get("counts") === "0" ? null : params.has("one") ? { notes: 1, lines: 1 } : { notes: 24, lines: 187 } }) : null,
          repaired: recover === "damaged" && params.has("repaired"),
          repaired_counts: recover === "damaged" && params.has("repaired") && params.get("counts") !== "0" ? (params.has("one") ? { notes: 1, lines: 1 } : { notes: 23, lines: 171 }) : null,
          whole_again: recover === "damaged" && params.has("aside") && params.has("whole"),
          portable: recover === "portable" ? "E:\\Dobo\\data" : null,
          portable_notes: recover === "portable" && params.has("notes"),
        }
      : null;
  // What a check finds in the preview (?update=ready | error | out | dev; default: up to date),
  // as updates.rs says it. With …&daily, the daily check found it three hours ago, before
  // Settings opened (…&daily alone: that check found nothing, as at a usual start).
  const updateFound = (u: string | null, before: UpdateView): UpdateView => ({
    ...before,
    busy: false,
    checked: true,
    // (As updates.rs: only a check that worked is the last one.)
    last_checked: u === "error" || u === "out" || u === "dev" ? before.last_checked : Date.now(),
    latest: u === "ready" || u === "out" ? "1.2.0" : null,
    notes: u === "ready" ? "Notes stay put when you pick up a task, and a few small fixes.\n\nEn français : Les notes restent en place quand vous prenez une tâche, et quelques petites corrections." : null,
    ready: u === "ready",
    error:
      u === "error"
        ? "Couldn’t reach Dobo’s update page. Check your connection, then try again."
        : u === "out"
          ? "Dobo can’t save the update in its folder (C:\\Program Files\\Dobo): Windows doesn’t allow changes there. Move the Dobo folder somewhere you can change files, such as Documents, then try again."
          : u === "dev"
            ? "This copy of Dobo is a development or test build: it never updates itself."
            : null,
  });
  let previewUpdate: UpdateView = { current: previewVersion, latest: null, notes: null, ready: false, busy: false, error: null, checked: false, last_checked: null, enabled: params.get("update") !== "dev" };
  if (params.has("daily")) {
    const before = { ...previewUpdate, last_checked: Date.now() - 3 * 3600_000 };
    previewUpdate = { ...updateFound(params.get("update"), before), last_checked: before.last_checked, checked: params.has("update") };
  }
  const findItem = (id: number) => data.items.find((i) => i.id === id)!;
  const myDay = (): MyDay => {
    const d = data.settings.day as Partial<MyDay> | undefined;
    const time = (v: unknown, or: string) => (typeof v === "string" && /^\d{1,2}:\d{2}$/.test(v) ? v : or);
    return { start: time(d?.start, "08:00"), end: time(d?.end, "22:00") };
  };
  /** Local "HH:MM" (db.rs `local_hhmm`). */
  const hhmm24 = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  // (A time of day as db.rs reads one, `repeat::parse_hhmm`: repeat.ts `validAt`, the page's
  // reading too.)
  /** A repeat's own time of day, kept while its time stays the same, else its time's; with
   * `keep` (one occurrence moved on its own), kept whatever its time (else the occurrence's before)
   * (db.rs `repeat_with_time`). */
  const repeatWithTime = (it: Item, old: Item, keep = false): Item["repeat"] => {
    if (!it.repeat || it.due_at == null) return it.repeat;
    const kept = keep || old.due_at === it.due_at ? [it.repeat.at, old.repeat?.at].find(validAt) : undefined;
    return { ...it.repeat, at: kept ?? hhmm24(keep && old.due_at != null ? old.due_at : it.due_at) };
  };
  /** A copy of a repeating task from another moment never ticks it twice, nor unticks a tick it
   * never saw: a ticked copy saved on the line open again, an open (or just ticked, not moved on
   * yet) copy at the occurrence ticked saved while it waits for its next day. Its other changes
   * are kept; its "done", time and rule stay as the line has them. Whether it was stale (db.rs
   * `not_stale`). */
  const notStale = (it: Item, old: Item): [Item, boolean] => {
    const kept: Item = { ...it, done_at: old.done_at, due_at: old.due_at, repeat: old.repeat };
    if (old.done_at == null) {
      if (!it.repeat?.ticked) return [it, false];
      if (!old.repeat?.ticked) return [kept, true];
      const repeat = { ...it.repeat };
      delete repeat.ticked;
      return [{ ...it, repeat }, false];
    }
    const back = old.kind === "task" ? old.repeat?.ticked : undefined;
    const beforeTick = !!back && it.kind === "task" && !!it.repeat && !it.repeat.ticked && it.due_at === back.due && old.due_at !== back.due;
    return beforeTick ? [kept, true] : [it, false];
  };
  /** A line and everything under it (its steps, their steps…), as db.rs `SUBTREE`. */
  const subtreeOf = (id: number): Set<number> => {
    const under = new Set([id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const i of data.items)
        if (i.parent_id != null && under.has(i.parent_id) && !under.has(i.id)) {
          under.add(i.id);
          grew = true;
        }
    }
    return under;
  };
  /** Lines changed beside the one saved, told to the board (the app's `item-updated`). */
  const tellItems = (items: Item[]) => {
    if (items.length) setTimeout(() => items.forEach((i) => emit("item-updated", structuredClone(i))));
  };
  /** Opened late, a line whose time is past already waits a minute, never ringing at once (db.rs
   * `wait_a_minute`; the preview looks at its time alone, not a deadline's early rings). */
  const waitAMinute = (i: Item, now: number): Item => (i.kind === "task" && i.due_at != null && i.alarm !== "off" && i.due_at <= now ? { ...i, snooze_until: now + MIN } : i);
  /** A repeating task open again (`task`, as it waited): its steps start fresh too, unticked,
   * their times moved on by as many calendar days as the task's, at their own time of day
   * (`shiftDays`), each time one was done kept in the history;
   * opened `late`, one whose time is past waits a minute. A step with a repeat of its own goes on
   * as after "Not done" (db.rs `fresh_steps`). Returns the steps changed. */
  const freshSteps = (task: Item, days: number, late: boolean, now: number): Item[] => {
    const taskId = task.id;
    const under = subtreeOf(taskId);
    const changed: Item[] = [];
    data.items = data.items.map((i) => {
      if (i.id === taskId || !under.has(i.id) || i.kind !== "task") return i;
      if (i.repeat) {
        // (db.rs `unpause_step`: its time come while the task waited, it stays quiet.)
        if (task.done_at == null || i.due_at == null || i.done_at != null || i.alarm === "off") return i;
        const f: Item = i.due_at > task.done_at && i.due_at <= now ? { ...i, ring_state: "passed" } : { ...i, last_ring_at: Math.max(i.last_ring_at ?? now, now) };
        changed.push(f);
        return f;
      }
      if (i.done_at == null && i.due_at == null && !i.ring_state && i.snooze_until == null && i.check_at == null && i.on_it_at == null) return i;
      if (i.done_at != null && !data.done_log!.some((r) => r.item_id === i.id && r.done_at === i.done_at)) {
        data.done_log!.push({ id: nextId("done_log"), item_id: i.id, due_at: i.due_at, done_at: i.done_at });
        tellLog(i.id);
      }
      const fresh: Item = { ...i, done_at: null, due_at: i.due_at == null ? null : shiftDays(i.due_at, days), ...quiet };
      const f = late ? waitAMinute(fresh, now) : fresh;
      changed.push(f);
      return f;
    });
    return changed;
  };
  /** A ticked repeating task a to-do again, at the occurrence it waited for (`at`: when it was to
   * open), its steps fresh; opened late, one whose time is past waits a minute (db.rs `open_row`). */
  const openRow = (it: Item, at: number, now: number): Item => {
    const late = now > at + MIN;
    const ready: Item = { ...it, done_at: null, repeat: { ...it.repeat! }, ...quiet };
    delete ready.repeat!.ticked;
    const t = it.repeat?.ticked;
    tellItems(freshSteps(it, t && it.due_at != null ? daysApart(t.due, it.due_at) : 0, late, now));
    return late ? waitAMinute(ready, now) : ready;
  };
  const logOf = (id: number) => data.done_log!.filter((r) => r.item_id === id);
  const tellLog = (id: number) => setTimeout(() => emit("done-log", structuredClone({ item_id: id, rows: logOf(id) })));
  const quiet = { ring_state: "" as const, rings: 0, last_ring_at: null, snooze_until: null, on_it_at: null, check_at: null };
  /** A line's reminder fields alone (`RingBack`). */
  const ringOf = (r: RingFields): RingFields => ({ ring_state: r.ring_state ?? "", rings: r.rings ?? 0, last_ring_at: r.last_ring_at ?? null, snooze_until: r.snooze_until ?? null, on_it_at: r.on_it_at ?? null, check_at: r.check_at ?? null });
  const sameRing = (a: RingFields, b: RingFields) => JSON.stringify(ringOf(a)) === JSON.stringify(ringOf(b));
  const RING_STATES: string[] = ["", "early", "ringing", "check", "on_it", "snoozed", "passed"];
  /** Ticked (as the Rust side, db.rs `finish_tick`): a repeating task's time goes into its
   * history and the line moves to its next occurrence, still ticked until that day (open again
   * at once when that day has come). */
  const finishTick = (it: Item, now: number): Item => {
    if (it.kind !== "task" || !it.repeat || it.done_at == null) return it;
    data.done_log!.push({ id: nextId("done_log"), item_id: it.id, due_at: it.due_at, done_at: it.done_at });
    tellLog(it.id);
    if (it.due_at == null) return it;
    // (A repeat made before it kept its own time: the time of this one.)
    const rule = validAt(it.repeat.at) ? it.repeat : { ...it.repeat, at: hhmm24(it.due_at) };
    const t = tickRepeat(rule, it.due_at, now);
    if (!t) return { ...it, repeat: rule };
    const moved: Item = { ...it, due_at: t.at, repeat: t.rule };
    const opens = reopensAt(t.at, myDay());
    return now < opens ? moved : openRow(moved, opens, now);
  };
  /** Unticked (`old`: ticked): its time leaves its history, and a line waiting for its next day
   * goes back to the occurrence ticked. */
  const afterUnticked = (old: Item, it: Item): Item => {
    if (old.done_at == null) return it;
    data.done_log = data.done_log!.filter((r) => !(r.item_id === it.id && r.done_at === old.done_at));
    if (old.repeat) tellLog(it.id);
    const back = old.repeat?.ticked;
    if (!back) return it;
    return { ...it, due_at: back.due, repeat: it.repeat ? { ...untickedRule(it.repeat), done: back.done } : it.repeat };
  };
  /** Changed while ticked and waiting: it keeps what unticking gives back (db.rs `still_ticked`). */
  const stillTicked = (it: Item, old: Item, now: number): Item => {
    const back = old.repeat?.ticked;
    if (old.done_at == null || it.done_at !== old.done_at || !back) return it;
    const same = it.due_at === old.due_at;
    if (!it.repeat || it.kind !== "task") return same && it.kind === "task" ? { ...it, due_at: back.due } : it;
    const shape = (r: Item["repeat"]) => JSON.stringify([r?.freq, r?.interval, r?.days ?? [], r?.monthday ?? null, Object.entries(r?.ends ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))]);
    if (shape(it.repeat) === shape(old.repeat) || !same) return { ...it, repeat: { ...it.repeat, ticked: back } };
    const base = { ...untickedRule(it.repeat), done: back.done };
    const t = tickRepeat(base, back.due, now);
    return t ? { ...it, due_at: t.at, repeat: t.rule } : { ...it, due_at: back.due, repeat: base };
  };
  /** Ticked repeating tasks whose next day has come are to-dos again (db.rs `reopen_due`). */
  const reopenDue = (now: number): Item[] => {
    const opened: Item[] = [];
    for (const i of data.items.filter((x) => {
      const at = waitsUntil(x, myDay());
      return at != null && now >= at;
    })) {
      // (Each one on its own: one that can't open never holds back the others.)
      try {
        const open = openRow(i, waitsUntil(i, myDay())!, now);
        data.items = data.items.map((x) => (x.id === i.id ? open : x));
        opened.push(open);
      } catch (e) {
        console.error(`A repeating task couldn’t open again (${i.id}):`, e);
      }
    }
    if (opened.length) save();
    return opened;
  };
  reopenDue(Date.now());
  // (The app's clock looks every 5 seconds; the preview too, never in the tests.)
  if (typeof window !== "undefined" && !(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITEST)
    setInterval(() => {
      for (const it of reopenDue(Date.now())) emit("item-updated", structuredClone(it));
    }, 5000);
  /** A space's Inbox, made when missing (the first one, as the app's: a second note called
   * "Inbox" is a plain note). */
  const inboxOf = (space: Space): number => {
    const found = firstInbox(space);
    if (found != null) return found;
    const min = data.notes.reduce((m, n) => Math.min(m, n.sort), 0);
    const n: Note = { id: nextId("notes"), title: "Inbox", space, palette: "soft", color: "Butter", sort: min - 1, archived: false, created_at: Date.now(), wide: false, folded: false, paper: "plain", ground: "", board_id: null };
    data.notes.push(n);
    save();
    return n.id;
  };
  /** After a change to the notes, as in the app (`keep_inboxes`): a space whose Inbox just went
   * has one again at once, the next note called "Inbox" or a new one. */
  const inboxSpaces = () => new Set(data.notes.filter((n) => n.title === "Inbox" && !n.archived).map((n) => n.space));
  const keepInboxes = (had: Set<Space>) => {
    const now = inboxSpaces();
    for (const space of had) if (!now.has(space)) inboxOf(space);
  };
  const STICKY_COLORS = ["Butter", "Sage", "Rose", "Sky", "Lilac", "Peach", "Ocean", "Sand", "Stone"];
  /** The preview's sample sticky notes: [id, first line, more lines…]. */
  const previewSticky = (): [string, string, ...string[]][] =>
    params.get("sticky") === "0"
      ? []
      : [
          ["p1", "Call the plumber"],
          ["p2", "Gift ideas", "A good pen for Sam", "Tickets for the concert"],
          ["p3", "Read later", "The long article on sleep"],
        ];
  const stickyIds = (): string[] => (Array.isArray(data.settings.sticky_ids) ? [...(data.settings.sticky_ids as string[])] : []);
  const BACKUPS = "ztodo-mock-backups";
  /** The preview's data folder (?copy=…, see dataInfo). */
  const previewDataDir = () => {
    const c = params.get("copy");
    return c === "installed" || c === "kept" || c === "fallback" ? "C:\\Users\\you\\AppData\\Roaming\\com.sookera.ztodo" : c === "dev" ? "D:\\Projects\\Dobo\\data" : "D:\\Apps\\Dobo\\data";
  };
  const backups = (): (BackupInfo & { data: Everything })[] => {
    try {
      return JSON.parse(localStorage.getItem(BACKUPS) || "[]");
    } catch {
      return [];
    }
  };
  return {
    label: params.get("w") === "dump" ? "dump" : floatId ? `wallfloat-${floatId}` : "main",
    loadAll: () => {
      reopenDue(Date.now());
      // (Live wall rows only, as `load_all` reads them; the ties of notes' pictures to their wall
      // rows are Rust's own.)
      const { wall_pinned: _, ...rest } = data as Everything & { wall_pinned?: unknown };
      return ok({ ...rest, ...wall.live(), pages: pages.infos(), ...vault.everything(), files_place: pages.place() });
    },
    createNote: (title, space, palette, color, board, waiting) => {
      const sort = data.notes.reduce((m, n) => Math.max(m, n.sort), 0) + 1;
      const n: Note = { id: nextId("notes"), title, space, palette: palette as Note["palette"], color, sort, archived: false, created_at: Date.now(), wide: false, folded: false, paper: "plain", board_id: waiting ? null : boardIn(board, space), ground: "" };
      data.notes.push(n);
      if (waiting) vault.wait(n.id);
      save();
      return ok(data.notes.find((x) => x.id === n.id)!);
    },
    updateNote: (note) => {
      // The archive time follows `archived`, as in the real backend.
      const old = data.notes.find((n) => n.id === note.id);
      const at = !note.archived ? null : old?.archived ? (old.archived_at ?? note.archived_at ?? Date.now()) : (note.archived_at ?? Date.now());
      // Its board only while it is a place of its space that holds notes, not a folder (moved to
      // the other space, or out of the archive after its board went: its main board). A newer
      // Dobo's place counts (an Undo puts a note back on it); the place it is on already, of its
      // space, is kept whatever its kind.
      const kept = note.board_id != null && note.board_id === old?.board_id ? placeIn(note.board_id, note.space) : null;
      const holds = note.board_id != null && data.places!.some((p) => p.id === note.board_id && p.kind !== "folder" && p.space === note.space) ? note.board_id : null;
      const saved: Note = { ...note, archived_at: at, board_id: kept ?? holds };
      const had = inboxSpaces();
      data.notes = data.notes.map((n) => (n.id === note.id ? saved : n));
      vault.noteSaved(old, saved);
      keepInboxes(had);
      save();
      return ok(data.notes.find((n) => n.id === note.id) ?? saved);
    },
    trashNotes: (ids, at) => {
      const had = inboxSpaces();
      const when = at == null ? trashNow() : vault.trashTime(at, trashNow());
      trashIn(ids, when, Date.now(), at);
      keepInboxes(had);
      save();
      return ok({ notes: data.notes.filter((n) => ids.includes(n.id)), things: data.things!, at: when });
    },
    untrashNotes: (backs) => {
      const had = inboxSpaces();
      for (const b of backs) {
        const t = data.things!.find((x) => x.note_id === b.id && x.away === "trash");
        const n = data.notes.find((x) => x.id === b.id);
        if (!t || !n) continue;
        vault.untrashed(t, b);
      }
      keepInboxes(had);
      save();
      return ok(data.notes.filter((n) => backs.some((b) => b.id === n.id)));
    },
    trashClock: () => {
      const at = trashNow();
      save();
      return ok(at);
    },
    deleteNote: (id, forGood) => {
      // (A note whose page holds something goes to the Trash, unless for good: lib.rs `delete_note`.)
      if (pages.deleting(id, !!forGood)) return ok({ trashed: true });
      const had = inboxSpaces();
      vault.deleting(id);
      data.notes = data.notes.filter((n) => n.id !== id);
      keepInboxes(had);
      data.items = data.items.filter((i) => i.note_id !== id);
      data.pictures = data.pictures.filter((p) => p.note_id !== id);
      save();
      return ok({ trashed: false });
    },
    reorderNotes: (ids) => {
      ids.forEach((id, i) => {
        const n = data.notes.find((x) => x.id === id);
        if (n) n.sort = i;
      });
      save();
      return Promise.resolve();
    },
    // Boards and folders, with the backend's rules (places.rs; a refusal says why, as it does).
    listPlaces: () => ok(data.places!),
    createPlace: (space, kind, parent, name, sort) => {
      const problem = createProblem(data.places!, space, parent, kind, name);
      if (problem) return Promise.reject(problemText(problem));
      const at = sort != null && Number.isFinite(sort) ? sort : sortAtEnd(data.places!, space, parent, kind);
      const p: Place = { id: nextId("places"), space, kind, parent_id: parent, name: name.trim(), sort: at, created_at: Date.now() };
      data.places = [...data.places!, p];
      save();
      return ok(p);
    },
    // (`renamePlace`, `deletePlace`, `putBackPlace` and `setNoteBoard` are the vault's: a board and its note go together.)
    movePlace: (id, parent, sort) => {
      if (data.places!.some((p) => p.id === id && newer(p))) return Promise.reject(t("That was made by a newer Dobo: this one leaves it as it is."));
      const problem = moveProblem(data.places!, id, parent);
      if (problem) return Promise.reject(problemText(problem));
      const was = data.places!.find((p) => p.id === id)!;
      const at = sort != null && Number.isFinite(sort) ? sort : parent === (was.parent_id ?? null) ? was.sort : sortAtEnd(data.places!, was.space, parent, was.kind);
      data.places = data.places!.map((p) => (p.id === id ? { ...p, parent_id: parent, sort: at } : p));
      save();
      return ok(data.places.find((p) => p.id === id)!);
    },
    createItem: (n) => {
      const sort = data.items.filter((i) => i.note_id === n.noteId).reduce((m, i) => Math.max(m, i.sort), -1) + 1;
      const it = blankItem({
        id: nextId("items"),
        note_id: n.noteId,
        kind: n.kind,
        text: n.text,
        due_at: n.dueAt ?? null,
        parent_id: n.parentId ?? null,
        alarm: n.alarm ?? "reminder",
        link: n.link ?? null,
        file: n.file ?? null,
        sort,
      });
      data.items.push(it);
      save();
      return ok(it);
    },
    updateItem: (item, keepTime, ringBack) => {
      const old = findItem(item.id);
      const now = Date.now();
      const [given, stale] = notStale({ ...old, ...item, ring_state: old.ring_state, rings: old.rings, last_ring_at: old.last_ring_at, snooze_until: old.snooze_until, on_it_at: old.on_it_at, check_at: old.check_at }, old);
      let next: Item = stillTicked({ ...given, repeat: repeatWithTime(given, old, !!keepTime) }, old, now);
      if (stale) tellLog(item.id);
      // (An Undo of a new time: the reminder's state as it was, while it is still the one that
      // change left and the line open, db.rs `RingBack`.)
      const back = ringBack && old.done_at == null && next.done_at == null && sameRing(ringBack.from, old) && RING_STATES.includes(ringBack.to.ring_state) && (ringBack.to.rings ?? 0) >= 0 ? ringOf(ringBack.to) : null;
      if (old.due_at !== next.due_at || old.done_at !== next.done_at || old.alarm !== next.alarm || old.kind !== next.kind || JSON.stringify(old.rhythm) !== JSON.stringify(next.rhythm)) next = { ...next, ...(back ?? quiet) };
      // A repeating task ticked or unticked: its history and its time (the Rust side does the same).
      if (old.done_at == null && next.done_at != null) next = finishTick(next, now);
      // (Unticked, "Not done" or the Undo of a tick: past its time, it waits a minute before it
      // rings again, db.rs `after_undone` → `wait_a_minute`. Fix audit data L4.)
      else if (old.done_at != null && next.done_at == null) next = waitAMinute(afterUnticked(old, next), now);
      // (Everything under it follows it into another note, steps of steps and their pictures, as
      // db.rs `SUBTREE`. App audit data L5.)
      const under = subtreeOf(item.id);
      const moved = old.note_id !== next.note_id;
      data.items = data.items.map((i) => (i.id === item.id ? next : moved && under.has(i.id) ? { ...i, note_id: next.note_id } : i));
      if (moved) data.pictures = data.pictures.map((p) => (p.item_id != null && under.has(p.item_id) ? { ...p, note_id: next.note_id } : p));
      // (Ticked: its steps' rings stop showing, db.rs `after_done`; unticked: they go on, one whose
      // time came while it was done staying quiet, `after_undone`. App audit data L6.)
      const steps: Item[] = [];
      if (old.done_at == null && next.done_at != null)
        data.items = data.items.map((x) => {
          if (x.id === item.id || !under.has(x.id) || x.done_at != null || !["early", "ringing", "check"].includes(x.ring_state)) return x;
          const s: Item = { ...x, ring_state: "" };
          steps.push(s);
          return s;
        });
      else if (old.done_at != null && next.done_at == null) {
        const was = old.done_at;
        data.items = data.items.map((x) => {
          if (x.id === item.id || !under.has(x.id) || x.due_at == null || x.done_at != null || x.kind !== "task" || x.alarm === "off") return x;
          const s: Item = x.due_at > was && x.due_at <= now ? { ...x, ring_state: "passed" } : { ...x, last_ring_at: Math.max(x.last_ring_at ?? now, now) };
          steps.push(s);
          return s;
        });
      }
      tellItems(steps);
      save();
      return ok(next);
    },
    forgetDone: (itemId, doneAt) => {
      data.done_log = data.done_log!.filter((r) => !(r.item_id === itemId && r.done_at === doneAt));
      save();
      return ok(logOf(itemId));
    },
    undoTick: (item, forget, steps) => {
      const old = findItem(item.id);
      // (Ticked again since: left as it is.)
      if (old.done_at != null) return ok({ item: old, steps: [], log: logOf(item.id) });
      const now = Date.now();
      const { kind, text, due_at, done_at, alarm, rhythm, link, file, repeat } = item;
      let line: Item = { ...old, kind, text, due_at, done_at, alarm, rhythm, link, file, repeat, ...quiet };
      if (line.done_at == null) line = waitAMinute(line, now);
      data.items = data.items.map((x) => (x.id === item.id ? line : x));
      if (forget != null) data.done_log = data.done_log!.filter((r) => !(r.item_id === item.id && r.done_at === forget));
      const back: Item[] = [];
      for (const was of steps) {
        const i = data.items.find((x) => x.id === was.id);
        // (Ticked or moved under another task since: left as it is.)
        if (!i || i.kind !== "task" || i.repeat || i.done_at != null || i.parent_id !== was.parent_id) continue;
        const { done_at, due_at, ring_state, rings, last_ring_at, snooze_until, on_it_at, check_at } = was;
        const as: Item = { ...i, done_at, due_at, ring_state, rings, last_ring_at, snooze_until, on_it_at, check_at };
        // (Its time or snooze past: it waits a minute, never ringing at once.)
        const first = as.snooze_until ?? as.due_at;
        const step: Item = as.done_at == null && as.alarm !== "off" && first != null && first <= now ? { ...as, snooze_until: now + MIN } : as;
        data.items = data.items.map((x) => (x.id === was.id ? step : x));
        if (done_at != null) data.done_log = data.done_log!.filter((r) => !(r.item_id === was.id && r.done_at === done_at));
        back.push(step);
      }
      // (Ticked again: its steps' rings stop showing, as at a tick, db.rs `after_done`.)
      const changed = new Set(back.map((x) => x.id));
      if (line.done_at != null) {
        const under = subtreeOf(line.id);
        data.items = data.items.map((x) => {
          if (x.id === line.id || !under.has(x.id) || x.done_at != null || !["early", "ringing", "check"].includes(x.ring_state)) return x;
          changed.add(x.id);
          return { ...x, ring_state: "" };
        });
      }
      save();
      return ok({ item: line, steps: [...changed].map(findItem), log: logOf(item.id) });
    },
    deleteItem: (id) => {
      // The line and everything under it (steps, steps of steps), as the Rust side does.
      const gone = new Set([id]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const i of data.items)
          if (i.parent_id != null && gone.has(i.parent_id) && !gone.has(i.id)) {
            gone.add(i.id);
            grew = true;
          }
      }
      data.items = data.items.filter((i) => !gone.has(i.id));
      data.pictures = data.pictures.filter((p) => p.item_id == null || !gone.has(p.item_id));
      save();
      return Promise.resolve();
    },
    setSetting: (key, value) => {
      data.settings[key] = value;
      save();
      return Promise.resolve();
    },
    inboxFor: async (space) => inboxOf(space),
    dropEmptyInbox: async (id) => {
      const n = data.notes.find((x) => x.id === id);
      const empty = !!n && n.title === "Inbox" && !n.archived && !data.items.some((i) => i.note_id === id) && !data.pictures.some((p) => p.note_id === id);
      if (empty) {
        data.notes = data.notes.filter((x) => x.id !== id);
        save();
      }
      return empty;
    },
    // The preview has a few sample sticky notes, as a Windows PC with Sticky Notes would
    // (none with ?sticky=0). Brought in as the app does: a note each, a one-line one into the
    // Inbox, never twice.
    countStickyNotes: async () => previewSticky().filter(([id]) => !stickyIds().includes(id)).length,
    importStickyNotes: async () => {
      const ids = stickyIds();
      const found = previewSticky().filter(([id]) => !ids.includes(id));
      found.forEach(([id, title, ...lines], i) => {
        const noteId = lines.length ? nextId("notes") : inboxOf("work");
        if (lines.length) {
          const sort = data.notes.reduce((m, n) => Math.max(m, n.sort), 0) + 1;
          data.notes.push({ id: noteId, title, space: "work", palette: "soft", color: STICKY_COLORS[i % STICKY_COLORS.length], sort, archived: false, created_at: Date.now(), wide: false, folded: false, paper: "plain", ground: "" });
        }
        const base = data.items.filter((x) => x.note_id === noteId).reduce((m, x) => Math.max(m, x.sort), -1) + 1;
        (lines.length ? lines : [title]).forEach((text, k) => data.items.push(blankItem({ id: nextId("items"), note_id: noteId, kind: "task", text, sort: base + k, created_at: Date.now() })));
        ids.push(id);
      });
      data.settings.sticky_ids = ids;
      if (found.length) data.settings.sticky_imported = found.length;
      save();
      return found.length;
    },
    windowInfo: () => {
      const chosen = ((params.get("mode") as WindowInfo["mode"]) || (data.settings.mode as WindowInfo["mode"]) || "docked") as WindowInfo["mode"];
      return ok({ mode: chosen, chosen, docked_possible: true, side: (data.settings.side as "left" | "right") || "right", float_on_top: !!data.settings.float_on_top, width: dockWidth(widthForScreen(data.settings.docked_widths, "preview", data.settings.docked_width), window.innerWidth, false), most: dockMost(window.innerWidth) });
    },
    hidePanel: () => {
      // In the preview the panel comes back after a moment, as if the shortcut was pressed.
      setTimeout(() => emit("panel-shown", null), 900);
      return Promise.resolve();
    },
    applyWindow: () => Promise.resolve(),
    setFloatOnTop: (on) => {
      data.settings.float_on_top = on;
      save();
      return Promise.resolve();
    },
    // The preview is one "screen" (the browser window).
    resizeDocked: (width, snap, keep) => {
      const w = dockWidth(width, window.innerWidth, snap);
      if (keep) {
        data.settings.docked_widths = { ...((data.settings.docked_widths as object) ?? {}), preview: w };
        data.settings.docked_width = w;
        save();
      }
      return Promise.resolve(w);
    },
    setPinned: () => Promise.resolve(),
    minimize: () => Promise.resolve(),
    startDragging: () => Promise.resolve(),
    startResize: () => Promise.resolve(),
    // (`?screens=1440x2560@3440,-700`: others than the usual two, each `width x height @ x,y`, separated by `;`; the first is the main one.)
    listMonitors: () => {
      const asked = (params.get("screens") ?? "").split(";").map((x) => /^(\d+)x(\d+)@(-?\d+),(-?\d+)$/.exec(x)?.slice(1).map(Number)).filter((x) => !!x);
      if (asked.length) return ok(asked.map(([width, height, x, y], i) => ({ key: `DISPLAY${i + 1}@${x},${y}`, name: `\\\\.\\DISPLAY${i + 1}`, x, y, width, height, scale: 1, primary: i === 0 })));
      return ok([
        { key: "DISPLAY1@0,0", name: "\\\\.\\DISPLAY1", x: 0, y: 0, width: 2560, height: 1440, scale: 1, primary: true },
        { key: "DISPLAY2@2560,180", name: "\\\\.\\DISPLAY2", x: 2560, y: 180, width: 1920, height: 1080, scale: 1, primary: false },
      ]);
    },
    pageReady: async () => [],
    answerRing: (itemId, action) => {
      const it = findItem(itemId);
      const now = Date.now();
      // (Ticked meanwhile, or made an idea: nothing to answer, as reminders.rs `save_answer`. App
      // audit data L6.)
      if (it.done_at != null || it.kind !== "task") return ok(it);
      const r = it.alarm === "deadline" ? PRESETS[(it.rhythm?.preset as "normal") ?? "normal"] ?? PRESETS.normal : PRESETS.normal;
      if (action === "done") {
        Object.assign(it, finishTick({ ...it, done_at: now, ring_state: "", check_at: null }, now));
        // (Its steps' rings stop showing, db.rs `after_done`.)
        if (it.done_at != null) {
          const under = subtreeOf(it.id);
          const steps: Item[] = [];
          data.items = data.items.map((x) => {
            if (x.id === it.id || !under.has(x.id) || x.done_at != null || !["early", "ringing", "check"].includes(x.ring_state)) return x;
            const s: Item = { ...x, ring_state: "" };
            steps.push(s);
            return s;
          });
          tellItems(steps);
        }
      } else if (action.startsWith("until:")) Object.assign(it, { snooze_until: Math.max(now + MIN, Number(action.slice(6))), ring_state: "snoozed", rings: 0 });
      else if (action === "onit") Object.assign(it, { on_it_at: now, check_at: now + r.checkin * MIN, ring_state: "on_it", rings: 0 });
      else if (action === "notyet") Object.assign(it, { check_at: now + r.notyet * MIN, ring_state: "on_it" });
      else if (action.startsWith("snooze:")) Object.assign(it, { snooze_until: now + Number(action.slice(7)) * MIN, ring_state: "snoozed", rings: 0 });
      it.last_ring_at = now;
      save();
      return ok(it);
    },
    tidyAnswer: () => Promise.resolve(),
    rhythmPresets: () => ok(PRESETS),
    showDump: () => Promise.resolve(),
    hideDump: () => {
      emit("dump-shown", null);
      return Promise.resolve();
    },
    dumpItem: async (text, link, file) => {
      const space: Space = data.settings.view === "personal" ? "personal" : "work";
      const inbox = inboxOf(space);
      const sort = data.items.filter((i) => i.note_id === inbox).length;
      const it = blankItem({ id: nextId("items"), note_id: inbox, text, link, file, sort });
      data.items.push(it);
      save();
      const waiting = data.items.filter((i) => i.note_id === inbox && i.done_at == null && i.parent_id == null).length;
      return [structuredClone(it), waiting];
    },
    fetchPreview: (url) => {
      const host = url.replace(/^https?:\/\//, "").split("/")[0].replace(/^www\./, "");
      return new Promise((res) => setTimeout(() => res({ url, title: `A page on ${host}`, site: host, image: samplePicture(160) }), 500));
    },
    setItemLink: (id, link) => {
      const it = { ...findItem(id), link };
      data.items = data.items.map((i) => (i.id === id ? it : i));
      save();
      emit("item-updated", structuredClone(it));
      return ok(it);
    },
    // A file on a share asks about its computer first, as the app (preview: \\nas\…); a path
    // with "missing" in it is gone.
    openPath: (path) => {
      const host = /^[\\/]{2}([^\\/]+)/.exec(path)?.[1]?.toLowerCase();
      const hosts = Array.isArray(data.settings.file_hosts) ? (data.settings.file_hosts as string[]) : [];
      if (host && !hosts.includes(host)) return Promise.reject(`ask-host:${host}`);
      if (path.includes("missing")) return Promise.reject("Couldn’t find that file: moved or deleted?");
      return Promise.resolve();
    },
    openUrl: (url) => {
      window.open(url, "_blank", "noopener");
      return Promise.resolve();
    },
    // Report a problem: two sample problems (…?problems=0: none); Send answers #42 after a
    // moment, or fails with ?report=offline / busy / server / refused.
    reportInfo: () => {
      const iso = (ms: number) => {
        const d = new Date(ms);
        const p = (n: number) => String(n).padStart(2, "0");
        const m = -d.getTimezoneOffset();
        const off = `${m < 0 ? "-" : "+"}${p(Math.floor(Math.abs(m) / 60))}:${p(Math.abs(m) % 60)}`;
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${off}`;
      };
      const problems: ReportProblem[] =
        params.get("problems") === "0"
          ? []
          : [
              { time: iso(Date.now() - 26 * 3600_000), area: "crash", message: "called `Option::unwrap()` on a `None` value (src\\reminders.rs:214:31)", version: "1.1.0" },
              { time: iso(Date.now() - 9 * 86_400_000), area: "startup", message: "couldn’t open %USERPROFILE%\\…\\….sqlite: database is locked", version: "1.0.0" },
            ];
      return new Promise((res) => setTimeout(() => res({ version: "1.1.1", installed: true, windows: "Windows 11 Pro 25H2 (build 26200)", problems, total: problems.length }), 120));
    },
    reportSend: (description) => {
      const how = params.get("report");
      return new Promise((res, rej) =>
        setTimeout(() => {
          if (how === "offline" || how === "server") rej({ kind: how });
          else if (how === "busy") rej({ kind: "busy", retryAfter: 1500 });
          else if (how === "refused") rej({ kind: "refused", message: "Sookera’s report service didn’t take this report. Use Send by email instead." });
          else res(description.trim() ? "42" : "");
        }, 1100),
      );
    },
    reportMail: (url) => {
      if (!url.startsWith("mailto:support@sookera.com")) return Promise.reject("Only an email to support@sookera.com opens from here.");
      console.info("[preview] would open", url.slice(0, 120));
      return Promise.resolve();
    },
    savePicture: (noteId, itemId, bytes, ext) => {
      // (As lib.rs `save_picture`.)
      if (bytes.length > PICTURE_MAX) return Promise.reject(tooBig());
      const b64 = btoa(String.fromCharCode(...bytes));
      const p: Picture = { id: nextId("pictures"), note_id: noteId, item_id: itemId, path: `data:image/${ext};base64,${b64}`, sort: data.pictures.length, created_at: Date.now() };
      data.pictures.push(p);
      save();
      return ok(p);
    },
    addPictureFile: () => Promise.reject("Dropping files works in the app"),
    deletePicture: (id) => {
      data.pictures = data.pictures.filter((p) => p.id !== id);
      save();
      return Promise.resolve();
    },
    // (The browser preview keeps its pictures as they are; a wall's drawn picture put in a note
    // gets its 1024 size, backendMockWall.ts.)
    makeThumb: async (path) => (await wall.makeThumb(path)) ?? null,
    wallWrite: (items, links) => wall.wallWrite(items, links),
    wallSavePicture: (bytes, board, x, y, ext) => wall.wallSavePicture(bytes, board, x, y, ext),
    wallAddPictureFile: (path, board, x, y) => wall.wallAddPictureFile(path, board, x, y),
    wallPin: (wallId, noteId, picture) => wall.wallPin(wallId, noteId, picture),
    wallUnpin: (pictureId, board, x, y, w, wallId) => wall.wallUnpin(pictureId, board, x, y, w, wallId),
    wallThumb: (path, long) => wall.wallThumb(path, long),
    wallMoving: (path) => wall.wallMoving(path),
    wallPickPictures: () => wall.wallPickPictures(),
    wallFloatOpen: (id) => {
      floatsOpen.add(id);
      queueMicrotask(() => emit("floats-open", [...floatsOpen]));
      return Promise.resolve();
    },
    wallFloatFeed: () => Promise.resolve(),
    wallFloatClose: (id) => {
      if (id && floatsOpen.delete(id)) queueMicrotask(() => emit("floats-open", [...floatsOpen]));
      return Promise.resolve();
    },
    wallFloatHello: () => {
      const id = floatId ?? "";
      const kind = floatKit().row(id)?.kind === "zone" ? "zone" : "picture";
      const feed: FloatFeed = params.has("gone") ? { id, kind, gone: true, name: null } : floatFeed(id, kind, floatKit());
      const kept = (data.settings.wall_floats as Record<string, { opacity?: unknown }> | undefined)?.[id];
      return ok({ ...floatNow(), kind, opacity: seeThrough(kept?.opacity ?? 1), feed });
    },
    wallFloatSet: (change) => {
      const id = floatId ?? "";
      if (change.opacity != null) {
        const all = data.settings.wall_floats && typeof data.settings.wall_floats === "object" ? (data.settings.wall_floats as Record<string, object>) : {};
        data.settings.wall_floats = { ...all, [id]: { ...(all[id] ?? {}), opacity: seeThrough(change.opacity) } };
        save();
      }
      if (change.through != null) floatThrough = change.through;
      const now = floatNow();
      queueMicrotask(() => emit("float-state", now));
      return ok(now);
    },
    // (No window in a browser: moved, sized and wrapped by Rust alone.)
    wallFloatDrag: () => Promise.resolve(),
    wallFloatFit: () => Promise.resolve(),
    wallFloatsOpen: () => ok([...floatsOpen].map((id) => ({ id, kind: (live().find((r) => r.id === id)?.kind === "zone" ? "zone" : "picture") as "picture" | "zone" }))),
    releasePicture: (id, noteId) => {
      data.pictures = data.pictures.map((p) => (p.id === id ? { ...p, item_id: null, note_id: noteId } : p));
      save();
      return Promise.resolve();
    },
    setShortcut: (which, accel) => {
      data.settings[`shortcut_${which}`] = accel;
      save();
      return Promise.resolve();
    },
    shortcutsTaken: () => Promise.resolve([]),
    getAutostart: () => Promise.resolve(!!data.settings.autostart_mock),
    setAutostart: (on) => {
      data.settings.autostart_mock = on;
      save();
      return Promise.resolve();
    },
    restore: (notes, items, pictures) => {
      const put = <T extends { id: number }>(list: T[], add: T[]) => [...list.filter((x) => !add.some((a) => a.id === x.id)), ...structuredClone(add)];
      const had = inboxSpaces();
      // (Back on its place while that is still there, in its space, else on the main board.)
      data.notes = put(
        data.notes,
        notes.map((n) => ({ ...n, board_id: placeIn(n.board_id, n.space) })),
      );
      keepInboxes(had);
      // (A line still there keeps its own reminder fields, which are newer, db.rs `restore_rows`.
      // App audit data L6.)
      const live = new Map(data.items.map((i) => [i.id, i]));
      const ring = (i: Item): Item => {
        const o = live.get(i.id);
        return o ? { ...i, ring_state: o.ring_state, rings: o.rings, last_ring_at: o.last_ring_at, snooze_until: o.snooze_until, on_it_at: o.on_it_at, check_at: o.check_at } : i;
      };
      data.items = put(data.items, items.map(ring));
      data.pictures = put(data.pictures, pictures);
      pages.restored(notes.map((n) => n.id));
      for (const n of notes) vault.restored(n.id);
      save();
      return Promise.resolve();
    },
    openNote: (noteId) => {
      emit("panel-shown", null);
      setTimeout(() => emit("focus-note", noteId), 50);
      return Promise.resolve();
    },
    endPeek: () => Promise.resolve(),
    saveNoteImage: (bytes, name) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" }));
      a.download = `${name}.png`;
      a.click();
      return Promise.resolve(`Downloads/${name}.png`);
    },
    reveal: () => Promise.resolve(),
    backupNow: () => {
      const at = Date.now();
      const info: BackupInfo = { name: `dobo-${new Date(at).toISOString().slice(0, 16).replace("T", "_")}-manual`, path: `preview/${at}`, at, bytes: JSON.stringify(data).length, reason: "manual", version: null, kept_in_data: false, files_away: false };
      // (Each kind keeps its own last few, as the app.)
      const kept = [{ ...info, data: structuredClone(data) }, ...backups()].filter((b, i, all) => all.filter((x) => x.reason === b.reason).indexOf(b) < (b.reason === "manual" ? 10 : 14));
      localStorage.setItem(BACKUPS, JSON.stringify(kept));
      delete data.settings.backup_error;
      save();
      return ok(info);
    },
    // (?backups=sample: one or two of each kind; one made before an update in the data folder,
    // the chosen folder not answering then. ?backups=away: it isn't answering now.)
    backupList: () =>
      ok({
        out_of_reach: params.get("backups") === "away",
        backups: params.get("backups") === "sample"
          ? (
              [
                ["daily", 2, null, false],
                ["daily", 26, null, false],
                ["daily", 50, null, false],
                ["manual", 5, null, false],
                ["before-restore", 30, null, false],
                ["before-update", 74, "1.1.0", true],
                ["before-update", 900, "1.0.1", false],
              ] as const
            ).map(([reason, h, version, kept_in_data], i) => ({ name: `sample-${i}`, path: `preview/sample-${i}`, at: Date.now() - h * 3600_000, bytes: 2_400_000 + i * 31_000, reason, version, kept_in_data, files_away: params.get("place") === "away" && h < 30 }))
          : backups().map((b) => ({ name: b.name, path: b.path, at: b.at, bytes: b.bytes, reason: b.reason, version: b.version ?? null, kept_in_data: false, files_away: false })),
      }),
    // (A preview shows a failed one with backup_error set in its settings.)
    backupStatus: () => {
      const error = typeof data.settings.backup_error === "string" ? data.settings.backup_error : null;
      // (?notice=elsewhere | elsewhere-full | elsewhere-writable | elsewhere-failed | failed |
      // failed-full | failed-writable: a word about the backup before an update.)
      const [what, why] = (params.get("notice") ?? "").split("-");
      const missed = why === "full" ? "full" : why === "writable" ? "not_writable" : why === "failed" ? "failed" : null;
      const sample: BackupNotice | null =
        what === "elsewhere"
          ? { code: "update_backup_elsewhere", args: { app: "Dobo", version: "1.1.0", path: `${previewDataDir()}\\backups\\dobo-2026-11-23_090000-before-update-1.1.0`, chosen: "E:\\Backups\\Dobo", why: missed ?? "no_answer" } }
          : what === "failed"
            ? { code: "update_backup_failed", args: { app: "Dobo", version: "1.1.0", error: "disk I/O error", why: missed ?? "failed" } }
            : null;
      const n = sample ?? data.settings.backup_notice;
      const notice = typeof n === "string" || (n && typeof n === "object" && "code" in n) ? (n as BackupNotice) : null;
      return ok({ error, failed_at: error ? Number(data.settings.backup_failed_at) || Date.now() : null, notice, notice_at: notice ? Date.now() : null } satisfies BackupStatus);
    },
    backupRestore: (path) => {
      const b = backups().find((x) => x.path === path);
      if (b) {
        data = structuredClone(b.data);
        save();
        setTimeout(() => {
          emit("restored", null);
          emit("reload", null);
        });
      }
      return Promise.resolve();
    },
    // (By default in the data folder, as the app's.)
    backupFolder: () => Promise.resolve(String(data.settings.backup_dir || `${previewDataDir()}\\backups`)),
    // ?copy=installed | kept | fallback | dev shows the other cases (default: a new portable copy).
    dataInfo: () => {
      const c = params.get("copy");
      const kind = c === "installed" ? "installed" : c === "dev" ? "dev" : "portable";
      return ok({ kind, dir: previewDataDir(), kept_existing: c === "kept", fallback: c === "fallback", version: previewVersion } satisfies DataInfo);
    },
    acceptTerms: () => {
      data.settings.terms_accepted = "2026-11-21";
      save();
      return Promise.resolve("2026-11-21");
    },
    quitApp: () => Promise.resolve(),
    // ?update=… (see updateFound) shows the other cases; the check takes a moment, as a real one.
    updateStatus: () => ok(previewUpdate),
    updateCheck: () =>
      new Promise((done) => {
        previewUpdate = { ...previewUpdate, busy: true, error: null };
        emit("update-status", structuredClone(previewUpdate));
        setTimeout(() => {
          previewUpdate = updateFound(params.get("update"), previewUpdate);
          emit("update-status", structuredClone(previewUpdate));
          done(structuredClone(previewUpdate));
        }, 900);
      }),
    updateRestart: () => {
      location.reload();
      return Promise.resolve();
    },
    openDataFolder: () => Promise.resolve(),
    // ?recover=damaged | locked | readonly | failed | portable shows the recovery screen (…&backup=0:
    // none to put back; …&stuck: Try again finds it still held; …&broken: putting back fails;
    // damaged…&repaired: a repaired copy is ready; damaged…&aside: an earlier start put it aside,
    // …&aside&whole: and it reads whole now; portable…&notes: notes are in the folder that can't
    // be written; …&nocontinue: the board fails to come in once after a choice; …&counts=0: what
    // the repair and the backup hold couldn't be counted; …&one: one note and one line).
    recoveryState: () => ok(previewProblem),
    recoveryChoose: (choice) =>
      new Promise((done, fail) =>
        setTimeout(() => {
          if (!previewProblem) return done(null);
          if (choice === "retry" && params.has("stuck")) return done(structuredClone(previewProblem));
          if (choice === "restore" && params.has("broken")) return fail("That backup couldn't be put back (disk I/O error).");
          previewChosen = choice;
          previewProblem = null;
          done(null);
        }, choice === "retry" ? 500 : 900),
      ),
    recoveryContinue: () =>
      params.has("nocontinue") && !previewContinueFailed
        ? ((previewContinueFailed = true), Promise.reject("The notes couldn’t be opened (disk I/O error)."))
        : Promise.resolve(previewChosen === "restore" || previewChosen === "empty" || previewChosen === "repair" ? (recover === "damaged" || recover === "failed" ? previewKept : null) : null),
    pickFolder: () => Promise.resolve(window.prompt("Folder for the backups", String(data.settings.backup_dir || "D:\\Backups\\Dobo"))),
    // (Preview only: a path on a network share, `\\host\…`, stands for one outside Dobo's
    // folders, which the real board never asks for, ownFiles.ts.)
    fileSrc: (path) => (path.startsWith("\\\\") ? NOT_OURS : (wall.fileSrc(path) ?? path)),
    languageNow: () =>
      Promise.resolve({
        choice: String(data.settings.language ?? "system"),
        system: params.get("lang") === "fr" || (!params.get("lang") && /^fr\b/i.test(navigator.language)) ? "fr" : "en",
        // (The Clock setting; ?clock=12 or ?clock=24 sets it.)
        hour12: isHour12(data.settings.clock),
      }),
    darkModeNow: () => {
      const m = (data.settings.dark_mode ?? {}) as { mode?: string; from?: string; until?: string };
      const mode = m.mode ?? "windows";
      const from = m.from ?? "19:00";
      const until = m.until ?? "07:00";
      const d = new Date();
      const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const inside = from === until ? false : from < until ? hm >= from && hm < until : hm >= from || hm < until;
      return Promise.resolve({ mode, from, until, dark: mode === "light" ? false : mode === "dark" ? true : mode === "hours" ? inside : null });
    },
    exportLook: (content, name) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return Promise.resolve(name);
    },
    importLook: () =>
      new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".ztheme";
        input.onchange = async () => {
          const f = input.files?.[0];
          if (!f) return resolve(null);
          if (f.size > 512 * 1024) return resolve([f.name, "{}".padEnd(600000)]);
          resolve([f.name, await f.text()]);
        };
        input.click();
      }),
    pickBackgroundPicture: () =>
      new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.onchange = () => {
          const f = input.files?.[0];
          // (A short blob: address, as the app's own file path is: a data: one is too long for a
          // look to keep. It lasts while the page is open.)
          resolve(f ? URL.createObjectURL(f) : null);
        };
        input.click();
      }),
    ...pages.backend,
    ...vault.backend,
    onEvent: (name, cb) => {
      (listeners[name] ||= []).push(cb);
    },
    onFocusChanged: () => {},
    onFileDrop: () => {},
  };
}
