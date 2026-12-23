// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The preview's worlds to build and judge the vault with (backendMockVault.ts calls them once).
// All of it is made up.
//
// ?vault=sample: a joiner's workshop. Work › Studio › Website (a board with a page of its own and
// five notes, one of them, Photos, a board too), Newsletter, Prices 2027, Opening hours; Clients
// and Projects (kinds: each project's price, each client's bill, worked out); Trade shows;
// Personal › Books (eight, one living on Newsletter), Kitchen › Recipes, Trips. Two lines and a
// note wait in the Inbox; a board and a note are in the Archive, others in the Trash. Every time
// is told from today, so it always looks like the sketches' morning.
// ?vault=heavy: Books with 1,000 books and 8 details, and "Big project", a board of 300 notes with
// a page of 6,000 words.
import { blankItem } from "./backend";
import type { PagesDoor } from "./backendMockPages";
import type { VaultKit, VaultState } from "./backendMockVault";
import type { Calc, Cell, FieldOptions, FieldType, Item, Note, Place, PlaceKind, Space, Thing } from "./types";
import type { NodeJSON } from "./writing/types";
import { dayKey, dayWords } from "./writing/setup";
import { longPage } from "./writing/testPages";

export interface SampleKit extends VaultKit {
  state: VaultState;
  pages: PagesDoor;
  newNote(title: string, space: Space, board: number | null): Note;
  row(over: Partial<Thing>): Thing;
  clock(): number;
}

const DAY = 86_400_000;
/** The same hex digits for the same words, whenever it is made (pictures of a screen compare). */
export function hexOf(words: string, length = 32): string {
  let out = "";
  for (let k = 0; out.length < length; k++) {
    let h = 2166136261 ^ k;
    for (const c of words) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
    h = Math.imul(h ^ (h >>> 13), 1540483477);
    out += ((h ^ (h >>> 15)) >>> 0).toString(16).padStart(8, "0");
  }
  return out.slice(0, length);
}
const choice = (name: string) => hexOf(`choice ${name}`, 8);

// ---- Pictures (5-cards' covers, drawn) ----
const COVERS: Record<string, string> = {
  Dune: `<rect width="240" height="160" fill="#e8b96e"/><circle cx="172" cy="50" r="22" fill="#fbe5bd"/><path d="M0 92q50-34 110-4t130-8v80H0z" fill="#d08f48"/><path d="M0 126q60-40 110-12t130 0v46H0z" fill="#b66d2b"/><path d="M64 160q44-50 92-38t84 6v32z" fill="#8f501d"/>`,
  "Invisible Cities": `<rect width="240" height="160" fill="#f2d9c3"/><path d="M16 160V68h28v92zM84 160V88h30v72zM150 160V66h28v94z" fill="#b9573f"/><path d="M50 160V42h28v118zM118 160V28h28v132zM186 160V44h30v116z" fill="#dd8a68"/><path d="M12 70l18-20 18 20zM46 44l18-20 18 20zM80 90l19-20 19 20zM114 30l18-20 18 20zM146 68l18-20 18 20zM182 46l19-20 19 20z" fill="#6f3540"/>`,
  Piranesi: `<rect width="240" height="160" fill="#e1e4dc"/><path d="M12 160V72a18 18 0 0 1 38 0v88zM68 160V72a18 18 0 0 1 38 0v88zM124 160V72a18 18 0 0 1 38 0v88zM182 160V72a18 18 0 0 1 38 0v88z" fill="#7e9ba3"/><path d="M21 160V76a10 10 0 0 1 20 0v84zM77 160V76a10 10 0 0 1 20 0v84zM133 160V76a10 10 0 0 1 20 0v84zM191 160V76a10 10 0 0 1 20 0v84z" fill="#4c6a72"/><path d="M0 136q60-10 120 2t120-4v26H0z" fill="#a9c3c5"/>`,
  Kitchen: `<rect width="240" height="160" fill="#2f3852"/><path d="M72 24h96v78H72z" fill="#546a8f"/><path d="M118 24h4v78h-4zM72 60h96v4H72z" fill="#2f3852"/><circle cx="142" cy="46" r="11" fill="#f6ebc9"/><path d="M40 92h24v24H40zM184 116a13 13 0 0 1 26 0z" fill="#e8dcc0"/><path d="M0 114h240v46H0z" fill="#c98556"/>`,
  "The Design of Everyday Things": `<rect width="240" height="160" fill="#f0e2cf"/><ellipse cx="122" cy="134" rx="70" ry="8" fill="#d9c6a8"/><path d="M80 74q44-28 82 0 2 60-40 60T80 74z" fill="#b4523a"/><circle cx="120" cy="50" r="6" fill="#8d3826"/><path d="M80 86q-40-4-48-34M82 100q-34 0-46-24" fill="none" stroke="#b4523a" stroke-width="7" stroke-linecap="round"/>`,
  "A Room of One’s Own": `<rect width="240" height="160" fill="#e2d3da"/><path d="M148 20h62v74h-62z" fill="#f7eedd"/><path d="M177 20h3v74h-3zM148 55h62v3h-62z" fill="#e2d3da"/><path d="M30 112h180v8H30zM40 120h8v40h-8zM192 120h8v40h-8z" fill="#70495a"/><path d="M60 56h22l12 24H50z" fill="#cc8b3c"/><path d="M70 80h3v32h-3z" fill="#3f2f38"/><path d="M104 102h38v10h-38z" fill="#f7eedd"/>`,
  "The Left Hand of Darkness": `<rect width="240" height="160" fill="#cfdfe5"/><path d="M0 100l46-52 40 42 42-60 48 60 30-28 34 38v10H0z" fill="#9db9c7"/><path d="M0 106q110-18 240 6v48H0z" fill="#f4f7f8"/><path d="M114 126l4-20 4 20zM129 124l4-20 4 20z" fill="#2f4a59"/>`,
};
const pic = (name: string) => `${hexOf(`picture ${name}`, 64)}.svg`;
/** The samples' pictures, shown for their names (at every start: the preview keeps no file). */
export function samplePictures(pages: PagesDoor): void {
  for (const [name, inside] of Object.entries(COVERS)) pages.picture(pic(name), `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 240 160">${inside}</svg>`)}`);
}

// ---- Pages ----
const t = (text: string): NodeJSON => ({ type: "text", text });
type Inline = string | NodeJSON;
const line = (parts: Inline[]): NodeJSON[] => parts.map((x) => (typeof x === "string" ? t(x) : x));
/** Blocks with ids of their own, "b01", "b02"… */
function writer() {
  let n = 0;
  const id = () => `b${String(++n).padStart(2, "0")}`;
  const p = (...parts: Inline[]): NodeJSON => ({ type: "paragraph", attrs: { id: id() }, content: line(parts) });
  return {
    p,
    h: (level: number, text: string, added?: string): NodeJSON => ({ type: "heading", attrs: { id: id(), level, ...(added ? { added } : {}) }, content: [t(text)] }),
    bullets: (...items: string[]): NodeJSON => ({ type: "bulletList", attrs: { id: id() }, content: items.map((x) => ({ type: "listItem", attrs: { id: id() }, content: [p(x)] })) }),
    tick: (text: string, checked = false): NodeJSON => ({ type: "tickList", attrs: { id: id() }, content: [{ type: "tickItem", attrs: { id: id(), checked }, content: [p(text)] }] }),
    picture: (name: string, w = 360): NodeJSON => ({ type: "picture", attrs: { id: id(), pic: pic(name), alt: "", w, h: Math.round((w * 2) / 3) } }),
    list: (attrs: object): NodeJSON => ({ type: "list", attrs: { id: id(), ...attrs } }),
  };
}
const doc = (...content: NodeJSON[]) => ({ format: 1, type: "doc", content });

type Line = [text: string, over?: Partial<Item>];

/** What makes a world: places, notes, kinds. */
function maker(kit: SampleKit) {
  const { state: s, pages } = kit;
  const now = Date.now();
  /** Days from today, at h:m. */
  const at = (days: number, h = 9, m = 0) => {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m).getTime();
  };
  /** Earlier today, never still to come: before that hour (the early morning), a few seconds ago, in the same order. */
  const lately = (h: number, m = 0) => Math.min(at(0, h, m), now - (606 - h * 60 - m) * 1000);
  const day = (ms: number) => dayKey(new Date(ms));
  const place = (kind: PlaceKind, name: string, space: Space, parent: number | null, sort: number): number => {
    const p: Place = { id: kit.nextId("places"), space, kind, parent_id: parent, name, sort, created_at: now };
    (kit.data().places ??= []).push(p);
    return p.id;
  };
  const lines = (note: number, kind: Item["kind"], all: Line[]) => {
    let sort = kit.data().items.filter((i) => i.note_id === note).length;
    for (const [text, over] of all) kit.data().items.push(blankItem({ id: kit.nextId("items"), note_id: note, kind, text, sort: sort++, created_at: now - 3 * DAY, ...over }));
  };
  const done = { done_at: at(-2, 15) };
  interface Make {
    space?: Space;
    board?: number | null;
    colour?: string;
    tasks?: Line[];
    ideas?: string[];
    /** Its address, from these words (its title by default). */
    as?: string;
    /** The board it is. */
    is?: number;
    waits?: boolean;
  }
  /** A note with its address. */
  const note = (title: string, o: Make = {}): { id: number; address: string } => {
    const n = kit.newNote(title, o.space ?? "work", o.board ?? null);
    Object.assign(n, { color: o.colour ?? "Sky", created_at: now - 20 * DAY });
    lines(n.id, "task", o.tasks ?? []);
    lines(n.id, "idea", (o.ideas ?? []).map((x) => [x]));
    const thing = kit.row({ address: hexOf(o.as ?? title), note_id: n.id, place_id: o.is ?? null, waiting: !!o.waits, last_name: title, last_space: n.space });
    return { id: n.id, address: thing.address };
  };
  const kind = (name: string, symbol: string, board: number | null): string => {
    const id = hexOf(`kind ${name}`);
    s.kinds.push({ id, name, symbol, place_id: board, sort: s.kinds.length, made_at: now - 20 * DAY, gone_at: null });
    return id;
  };
  const field = (of: string, name: string, type: FieldType, options: FieldOptions = {}, quiet = false): string => {
    const id = hexOf(`field ${of} ${name}`);
    s.fields.push({ id, kind: of, name, type, options, sort: s.fields.length, quiet, gone_at: null });
    return id;
  };
  /** "This is a…", and its details. */
  const give = (address: string, of: string, cells: Record<string, Cell | null | undefined> = {}) => {
    const k = pages.ensure(address);
    Object.assign(k, { kind: of, krev: 1 });
    for (const [f, v] of Object.entries(cells)) {
      if (v == null) continue;
      if (Array.isArray(v)) (s.links[f] ??= {})[address] = v;
      else (s.details[address] ??= {})[f] = v as number | string;
    }
  };
  const link = (to: string, name: string): NodeJSON => ({ type: "thing", attrs: { to, name } });
  return { s, pages, now, at, lately, day, place, lines, done, note, kind, field, give, link };
}

/** Into the Archive or the Trash: a board with its notes, or a note alone (things.rs `Was`). */
function away(kit: SampleKit, how: "archive" | "trash", ids: number[], at: number, board?: { place: number; address: string }) {
  const place = kit.data().places!.find((p) => p.id === board?.place);
  if (place) place.kind = "board-away" as PlaceKind;
  // (One moment for all of them: a note is in a board put away only when both went at the same time.)
  const apart = kit.clock() - Date.now();
  for (const t of kit.data().things!) {
    const n = kit.data().notes.find((x) => x.id === t.note_id);
    const own = t.address === board?.address;
    if (!own && !(n && ids.includes(n.id))) continue;
    if (n) Object.assign(n, { archived: true, archived_at: at });
    // (A note archived by itself has no mark.)
    if (!board && how === "archive") continue;
    Object.assign(t, { away: how, away_at: how === "trash" ? apart + at : at, away_with: JSON.stringify({ archived: false, archived_at: n ? at : null, ...(own || !board ? {} : { with: board.address }) }) });
  }
}

const own = (id: string): Calc => ({ own: id });

/** The preview's own first notes leave the place (they alone have no `board_id` at all). */
function withoutFirstNotes(kit: SampleKit): void {
  const d = kit.data();
  const first = new Set(d.notes.filter((n) => !("board_id" in n)).map((n) => n.id));
  const old = new Set(d.items.filter((i) => first.has(i.note_id)).map((i) => i.id));
  d.notes = d.notes.filter((n) => !first.has(n.id));
  d.items = d.items.filter((i) => !old.has(i.id));
  d.pictures = d.pictures.filter((p) => !first.has(p.note_id));
  d.done_log = (d.done_log ?? []).filter((r) => !old.has(r.item_id));
}

/** ?vault=sample. */
export function sampleVault(kit: SampleKit): void {
  const { s, pages, now, at, lately, day, place, done, note, kind, field, give, link, lines } = maker(kit);
  const d = kit.data();
  withoutFirstNotes(kit);

  // ---- The tree (9-a) ----
  const shows = place("board", "Trade shows", "work", null, 0);
  const clientsFolder = place("folder", "Clients", "work", null, 0);
  const studio = place("folder", "Studio", "work", null, 1);
  const suppliers = place("folder", "Suppliers", "work", null, 2);
  const website = place("board", "Website", "work", studio, 0);
  const photos = place("board", "Photos", "work", studio, 1);
  const newsletter = place("board", "Newsletter", "work", studio, 2);
  const prices = place("board", "Prices 2027", "work", studio, 3);
  place("board", "Opening hours", "work", studio, 4);
  const clients = place("board", "Clients", "work", clientsFolder, 0);
  const projects = place("board", "Projects", "work", clientsFolder, 1);
  const oak = place("board", "Oak, where to buy it", "work", suppliers, 0);
  const books = place("board", "Books", "personal", null, 0);
  const kitchen = place("folder", "Kitchen", "personal", null, 0);
  const trips = place("folder", "Trips", "personal", null, 1);
  const recipes = place("board", "Recipes", "personal", kitchen, 0);
  const lisbon = place("board", "Restaurants in Lisbon", "personal", trips, 0);

  // ---- Kinds ----
  const person = kind("Person", "person", null);
  const book = kind("Book", "book", books);
  const recipe = kind("Recipe", "recipe", recipes);
  const client = kind("Client", "person", clients);
  const project = kind("Project", "project", projects);
  const fid = (of: string, name: string) => hexOf(`field ${of} ${name}`);

  field(person, "Phone", "text");
  field(person, "Borrowed", "back", { of: fid(book, "Lent to") });
  const READ = ["To read", "Reading", "Read"];
  const author = field(book, "Author", "text");
  const status = field(book, "Status", "choice", { choices: READ.map((name, i) => ({ id: choice(name), name, colour: ["gray", "yellow", "green"][i] })) });
  const rating = field(book, "Rating", "number", { decimals: 0 });
  const finished = field(book, "Finished", "date");
  field(book, "Lent to", "link", { to: person, back: fid(person, "Borrowed"), many: false }, true);
  const serves = field(recipe, "Serves", "number", { decimals: 0 });
  const minutes = field(recipe, "Time", "number", { unit: " min", decimals: 0 });

  const contact = field(client, "Contact", "text");
  const town = field(client, "Town", "text");
  const phone = field(client, "Phone", "text", {}, true);
  const since = field(client, "Since", "number", { decimals: 0 }, true);
  field(client, "Projects", "back", { of: fid(project, "Client") });
  const across = (what: string): Calc => ({ how: "sum", link: fid(project, "Client"), side: "to", what: own(what) });
  field(client, "Billed", "calc", { calc: across(fid(project, "Price")), gives: "number", unit: " €", decimals: 2 });
  field(client, "Open", "calc", { calc: across("open"), gives: "number" });

  const of = field(project, "Client", "link", { to: client, back: fid(client, "Projects"), many: false });
  const hours = field(project, "Hours", "number", { unit: " h" });
  const rate = field(project, "Rate", "number", { unit: " €" });
  field(project, "Price", "calc", { calc: { do: "*", of: [own(hours), own(rate)] }, gives: "number", unit: " €", decimals: 2 });
  const paid = field(project, "Paid", "tick");
  const deadline = field(project, "Deadline", "date");
  const left = field(project, "Days left", "calc", { calc: { do: "days", of: [{ today: true }, own(deadline)] }, gives: "number" });
  const all: Calc = { do: "+", of: [own("open"), own("done")] };
  field(project, "Progress", "calc", { calc: { do: "*", of: [{ do: "/", of: [own("done"), all] }, { n: 100 }] }, gives: "number", unit: " %", decimals: 0 }, true);
  const late: Calc = { do: "if", of: [{ do: "<", of: [own(left), { n: 0 }] }, { t: "Late" }, { t: "On time" }] };
  field(project, "Status", "calc", { calc: { do: "if", of: [own(paid), { t: "Done" }, late] }, gives: "text" }, true);

  // ---- Website and its five notes (6-project, 8-a) ----
  const site = note("Website", { board: website, is: website });
  const DUNE = hexOf("Dune");
  let w = writer();
  pages.write(
    site.address,
    doc(
      w.p("A new site for the workshop, ready before the January fair. People should see what I make in ten seconds, and know how to write to me."),
      w.p("It should take its time, like the first chapter of ", link(DUNE, "Dune"), ": one picture, then one sentence."),
      w.h(2, "Decided"),
      w.bullets("One long screen, no shop for now", "French first, then English"),
      w.list({ of: { board: site.address }, name: "Where it stands", sort: [{ by: "next" }], columns: [{ col: "name" }, { col: "progress" }, { col: "next" }, { col: "status" }] }),
      w.p("What people ask me most goes first: what it is made of, how long it takes, what it costs."),
    ),
    lately(9, 40),
  );
  const welcome = note("Welcome screen", {
    board: website,
    tasks: [["Choose the photograph", done], ["Write the opening sentence", { due_at: at(0, 17) }], ["Make the button darker"], ["Try it on a phone", { due_at: at(2, 9) }]],
    ideas: ["A slow opening, no slider", "Show the wood up close"],
  });
  w = writer();
  pages.write(
    welcome.address,
    doc(
      w.p("One photograph, one sentence, one button. The grain of the oak should fill the first screen, before any word."),
      w.p("The opening should take its time, like the first chapter of ", link(DUNE, "Dune"), "."),
      w.h(2, "To try"),
      w.bullets("The hands at work, very close", "The bench, seen from the door"),
    ),
    lately(9, 10),
  );
  const slow = d.items.find((i) => i.note_id === welcome.id && i.kind === "idea")!;
  s.lines[slow.id] = { dst: DUNE, name: "Dune" };
  note("Photos", {
    board: website,
    is: photos,
    colour: "Peach",
    tasks: [["Book the photographer", done], ["Clear the workshop", done], ["Take the pictures", done], ["Choose twelve", { due_at: at(1, 14) }]],
    ideas: ["One picture of the hands at work"],
  });
  note("Contact form", { board: website, colour: "Rose", tasks: [["List the questions", done], ["Send a test message", { due_at: at(-1, 16) }], ["Write the thank-you message"], ["Send me a copy of each one"]] });
  const launch = note("Launch", { board: website, colour: "Lilac", tasks: [["Check every link"], ["Tell the old clients"], ["Move the address", { due_at: at(24, 18), alarm: "deadline" }]] });
  const words = note("Words", { board: website, colour: "Sage", tasks: [["About the workshop", done], ["Prices", done], ["Delivery", done]] });
  w = writer();
  pages.write(words.address, doc(w.p("I make tables, chairs and shelves in oak and walnut, one at a time, in a workshop you can visit."), w.p("Delivery is by me, in my van, within two hours of Lyon.")), at(-4, 11));
  // Photos, a board too (11-board).
  note("Photographer", { board: photos, colour: "Butter", tasks: [["Send the address"], ["Pay the second half", { due_at: at(3, 10) }]] });
  note("Retouching", { board: photos, colour: "Lilac", tasks: [["Warmer light on the oak"], ["Remove the cable"]] });
  note("Frames", { board: photos, colour: "Ocean", tasks: [["Ask Paul for a price"]], ideas: ["The same oak as the chairs"] });

  // ---- The other boards of Work ----
  const bakery = note("Martin’s bakery", { board: shows, tasks: [["Send the new price list"], ["Call about the shelves", { due_at: at(2, 11) }]] });
  note("January fair", { board: shows, colour: "Butter", tasks: [["Book the stand", done], ["Call the printer", { due_at: at(6, 16) }], ["Load the van"]], ideas: ["Bring the small bench, people sit on it"] });
  note("Christmas market", { board: shows, colour: "Rose", tasks: [["Pack the boards", { due_at: at(4, 8) }]] });
  note("January issue", { board: newsletter, colour: "Lilac", tasks: [["Pick three pictures"]] });
  note("The sawmill near Dole", { board: oak, colour: "Sand", ideas: ["Open on Saturdays, dry oak at the back"] });
  for (const [title, colour, tasks, ideas] of [
    ["This week", "Butter", [["Sharpen the chisels"], ["Invoice Atelier Bois", { due_at: at(0, 15) }]], []],
    ["Workshop", "Stone", [["Change the saw blade"], ["Order glue"]], ["A shelf above the bench"]],
    ["Ideas for spring", "Sage", [], ["A stool that folds flat", "Offcuts as cutting boards"]],
    ["Accounts", "Sand", [["File the receipts", done]], []],
    ["To ask Ana", "Rose", [["Which font for the sign?"]], []],
    ["Reading corner", "Lilac", [], ["A low chair, a lamp, nothing else"]],
  ] as [string, string, Line[], string[]][])
    note(title, { colour, tasks, ideas });

  // ---- Clients and projects (5-sums, 5-cross) ----
  const bois = note("Atelier Bois", { board: clients });
  const cycles = note("Lyon Cycles", { board: clients });
  give(bois.address, client, { [contact]: "Claire Morel", [town]: "Grenoble", [phone]: "04 00 00 00 11", [since]: 2019 });
  give(bakery.address, client, { [contact]: "Anne Martin", [town]: "Lyon", [phone]: "04 00 00 00 00", [since]: 2021 });
  give(cycles.address, client, { [contact]: "Sami Haddad", [town]: "Lyon", [since]: 2024 });
  const work = (title: string, as: string, tasks: Line[]) => note(title, { board: projects, as, tasks }).address;
  const brochure = work("Brochure", "Brochure", [["Agree on the size", done], ["Choose the paper", done], ["Write the text", done], ["Proofread it", { due_at: at(8, 10) }], ["Send it to print"]]);
  give(site.address, project, { [of]: [bois.address], [hours]: 32, [rate]: 60, [paid]: 1, [deadline]: day(at(24)) });
  give(work("Logo", "Logo", [["Three sketches", done], ["Final files", done]]), project, { [of]: [bakery.address], [hours]: 12, [rate]: 60, [paid]: 1, [deadline]: day(at(-20)) });
  give(brochure, project, { [of]: [bois.address], [hours]: 18, [rate]: 55, [paid]: 0, [deadline]: day(at(24)) });
  give(work("Photos", "Photos, the project", [["Two hours on site", done]]), project, { [of]: [cycles.address], [hours]: 9, [rate]: 50, [paid]: 1, [deadline]: day(at(-35)) });
  give(work("Shop signs", "Shop signs", [["Measure the window", done], ["Cut the letters"], ["Paint them"]]), project, { [of]: [bakery.address], [hours]: 21, [rate]: 55, [deadline]: day(at(-3)) });
  const listed = (board: number, title: string, of_: string, attrs: object) => {
    const n = note(title, { space: d.places!.find((p) => p.id === board)!.space, board, is: board, as: `board ${title}`, colour: "Butter" });
    const z = writer();
    pages.write(n.address, doc(z.list({ of: { kind: of_ }, ...attrs })), at(-1, 12));
    return n;
  };
  const price = fid(project, "Price");
  listed(projects, "Projects", project, { columns: [{ col: "name" }, { col: hours }, { col: rate }, { col: price }, { col: paid }], foot: { [hours]: "sum", [rate]: "average", [price]: "sum", [paid]: "ticked" } });
  listed(clients, "Clients", client, {
    columns: [{ col: "name" }, { col: fid(client, "Projects") }, { col: fid(client, "Billed") }, { col: fid(client, "Open") }],
    foot: { [fid(client, "Billed")]: "sum", [fid(client, "Open")]: "sum" },
  });

  // ---- Books (5-table, 5-cards, 3-page) ----
  const shelf = listed(books, "Books", book, { sort: [{ by: rating, down: true }], columns: [{ col: "name" }, { col: author }, { col: status }, { col: rating }, { col: finished }, { col: "where" }] });
  /** The last time it was that day of the year. */
  const last = (month: number, date: number) => {
    const d0 = new Date(now);
    const y = d0.getFullYear();
    return day(new Date(new Date(y, month - 1, date, 12).getTime() <= now ? y : y - 1, month - 1, date, 12).getTime());
  };
  const paul = note("Paul", { space: "personal", colour: "Lilac", waits: true, ideas: ["Frames, and he lends books"] });
  give(paul.address, person, { [fid(person, "Phone")]: "06 00 00 00 00" });
  const lent = fid(book, "Lent to");
  const read: [string, string, number | null, string | null, string, string][] = [
    ["Dune", "Frank Herbert", 5, last(11, 22), "Read", ""],
    ["Invisible Cities", "Italo Calvino", 5, last(8, 3), "Read", "Short enough to open anywhere. Each city is a way of looking at one."],
    ["Piranesi", "Susanna Clarke", 5, last(5, 14), "Read", "A house with the sea in it. Best read without knowing anything about it."],
    ["Kitchen", "Banana Yoshimoto", 4, last(9, 30), "Read", "Quiet and kind. I wanted to cook after every chapter."],
    ["The Design of Everyday Things", "Don Norman", 4, last(2, 11), "Read", "Why the door of the workshop is always pushed the wrong way."],
    ["A Room of One’s Own", "Virginia Woolf", 3, last(1, 6), "Read", "For the desk by the window."],
    ["The Left Hand of Darkness", "Ursula K. Le Guin", null, null, "Reading", "Stopped at the glacier. Start again on a cold day."],
    ["Station Eleven", "Emily St. John Mandel", null, null, "To read", "Ana says it’s the one to take on the train. Start it in January, not before."],
  ];
  for (const [title, by, stars, when, stage, says] of read) {
    const away_ = title.startsWith("The Design");
    const b = note(title, { space: away_ ? "work" : "personal", board: away_ ? newsletter : books, colour: "Peach", tasks: title === "Dune" ? [["Give it back to Paul", { due_at: at(6, 10) }]] : [] });
    const z = writer();
    if (title === "Dune")
      pages.write(
        b.address,
        doc(
          z.p("Read over two weeks in November. Slow for a hundred pages, then impossible to put down."),
          z.h(2, "What I keep from it"),
          z.p("The first chapter explains nothing. You meet a boy, an old woman and a box, and you trust the book to tell you why later. I’d like the workshop’s site to open like that: see ", link(site.address, "Website"), "."),
          z.tick("Read the second one"),
          z.h(3, `Added · ${dayWords(new Date(at(-7)))}`, day(at(-7))),
          z.p("Paul says the audiobook is very good"),
          z.h(3, `Added · ${dayWords(new Date(at(-4)))}`, day(at(-4))),
          z.picture("Dune", 312),
          z.h(3, `Added · ${dayWords(new Date(now))}`, day(now)),
          z.p("The map at the back is worth printing"),
        ),
        lately(10, 5),
      );
    else pages.write(b.address, doc(z.p(says), ...(title in COVERS ? [z.picture(title)] : [])), at(-10, 20));
    give(b.address, book, { [author]: by, [status]: choice(stage), [rating]: stars, [finished]: when, [lent]: title.startsWith("A Room") ? [paul.address] : null });
  }

  // ---- The rest of Personal, the Inbox ----
  const soup = note("Onion soup", { space: "personal", board: recipes, colour: "Sage", tasks: [["Buy a kilo of onions"]], ideas: ["Better the next day"] });
  give(soup.address, recipe, { [serves]: 4, [minutes]: 70 });
  listed(recipes, "Recipes", recipe, {});
  note("By the river", { space: "personal", board: lisbon, colour: "Ocean", ideas: ["Grilled fish, paper tablecloths"] });
  for (const [title, colour, ideas] of [
    ["House", "Peach", ["A shelf for the hall"]],
    ["Garden", "Sage", ["Plant the beans in April"]],
    ["Presents", "Rose", ["A good knife for Ana"]],
    ["Walks", "Ocean", ["The ridge, early, with a flask"]],
  ] as [string, string, string[]][])
    note(title, { space: "personal", colour, ideas });
  for (const space of ["work", "personal"] as const)
    if (!d.notes.some((n) => n.title === "Inbox" && n.space === space && !n.archived)) {
      const n = kit.newNote("Inbox", space, null);
      n.sort = -1;
      if (space === "work") lines(n.id, "task", [["Buy wood glue"], ["Ask the printer for a sample"]]);
    }

  // ---- The Archive and the Trash (12-end) ----
  const fair = note("Summer fair", { colour: "Lilac", tasks: [["Book the table", done], ["Print the cards", done]], ideas: ["Thank Ana", "Bring a longer cable"] });
  away(kit, "archive", [fair.id], at(-3, 18));
  const catalogue = place("board", "Spring catalogue", "work", studio, 5);
  const its = note("Spring catalogue", { board: catalogue, is: catalogue, as: "board Spring catalogue" });
  w = writer();
  pages.write(its.address, doc(w.p("Twelve pages, one piece on each. Printed in April, all gone by June.")), at(-60, 10));
  const inside = ["Cover", "Pictures of the pieces", "Prices", "The printer"].map((x) => note(x, { board: catalogue, as: `Spring catalogue ${x}`, colour: "Sage", tasks: [["Done and sent", done]] }).id);
  away(kit, "archive", inside, lately(8), { place: catalogue, address: its.address });
  const openDay = place("board", "Open day 2025", "work", null, 1);
  const day25 = note("Open day 2025", { board: openDay, is: openDay, as: "board Open day 2025" });
  const then = ["Visitors", "Chairs to borrow", "Coffee", "Thank-you cards"].map((x) => note(x, { board: openDay, as: `Open day ${x}`, colour: "Butter", tasks: [["Make a list", done]] }).id);
  away(kit, "trash", then, at(-18, 12), { place: openDay, address: day25.address });
  const flyer = note("Old flyer", { colour: "Rose", ideas: ["Two colours were enough"] });
  away(kit, "trash", [flyer.id], now - 60_000);

  // ---- Pinned, and opened lately (9-a, 9-recent) ----
  const board = (p: number, name: string) => d.things!.find((x) => x.place_id === p)?.address ?? kit.row({ address: hexOf(`board ${name}`), place_id: p, last_name: name, last_space: d.places!.find((x) => x.id === p)!.space }).address;
  const marks: [string, number | null, number | null][] = [
    [site.address, 0, lately(9, 50)],
    [DUNE, null, lately(9, 45)],
    [shelf.address, null, lately(9, 30)],
    [welcome.address, null, lately(9, 10)],
    [bakery.address, null, at(-1, 17)],
    [soup.address, null, at(-2, 19)],
    [board(shows, "Trade shows"), null, at(-4, 15)],
    [paul.address, null, at(-4, 11)],
    [board(prices, "Prices 2027"), 1, at(-12, 10)],
    [board(lisbon, "Restaurants in Lisbon"), null, at(-14, 21)],
    [launch.address, null, at(-15, 10)],
  ];
  for (const [address, pin, opened_at] of marks) s.marks[address] = { pin, opened_at };
}

/** ?vault=heavy. */
export function heavyVault(kit: SampleKit): void {
  withoutFirstNotes(kit);
  const { pages, at, day, place, note, kind, field, give } = maker(kit);
  let seed = 11;
  const r = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const one = (from: string) => from.split(" ")[r(from.split(" ").length)];
  const NOUNS = "River Garden Winter Letter Mountain Harbour Orchard Lantern Island Clock Window Forest Bridge Summer Mirror Station";
  const books = place("board", "Books", "personal", null, 0);
  const big = place("board", "Big project", "work", null, 0);
  const book = kind("Book", "book", books);
  const author = field(book, "Author", "text");
  const status = field(book, "Status", "choice", { choices: ["To read", "Reading", "Read"].map((name) => ({ id: choice(name), name })) });
  const rating = field(book, "Rating", "number", { decimals: 0 });
  const finished = field(book, "Finished", "date");
  const count = field(book, "Pages", "number", { decimals: 0 });
  const owned = field(book, "Mine", "tick");
  const web = field(book, "Web page", "web", {}, true);
  const evenings = field(book, "Evenings", "calc", { calc: { do: "round", of: [{ do: "/", of: [own(count), { n: 30 }] }, { n: 0 }] }, gives: "number", decimals: 0 });
  const shelf = note("Books", { space: "personal", board: books, is: books, as: "board Books" });
  const w = writer();
  pages.write(
    shelf.address,
    doc(w.list({ of: { kind: book }, sort: [{ by: rating, down: true }], columns: [{ col: "name" }, ...[author, status, rating, finished, count, owned, evenings].map((col) => ({ col })), { col: "where" }], foot: { [count]: "sum", [rating]: "average", [owned]: "ticked" } })),
  );
  for (let i = 1; i <= 1000; i++) {
    const b = note(`The ${one(NOUNS)} of ${one(NOUNS)} ${i}`, { space: "personal", board: books, colour: "Peach", as: `book ${i}` });
    const stage = r(3);
    give(b.address, book, {
      [author]: `${one("Ada Hugo Ines Marc Lena Omar Ruth Theo")} ${one("Bell Costa Duval Ek Farrow Grant Holm Ito")}`,
      [status]: choice(["To read", "Reading", "Read"][stage]),
      [rating]: stage === 2 ? 1 + r(5) : null,
      [finished]: stage === 2 ? day(at(-r(2000))) : null,
      [count]: 80 + r(900),
      [owned]: r(2),
      [web]: i % 10 ? null : `https://example.com/books/${i}`,
    });
    if (i % 5 === 0) pages.write(b.address, longPage(2000 + i, 40), at(-i));
  }
  const home = note("Big project", { board: big, is: big, as: "board Big project" });
  const long = longPage(13, 6000);
  long.content!.splice(3, 0, writer().list({ of: { board: home.address }, name: "Where it stands", sort: [{ by: "next" }], columns: [{ col: "name" }, { col: "progress" }, { col: "next" }, { col: "status" }] }));
  pages.write(home.address, long);
  for (let i = 1; i <= 300; i++) {
    const n = note(`${one(NOUNS)} ${i}`, {
      board: big,
      as: `part ${i}`,
      colour: one("Butter Sage Rose Sky Lilac Peach Ocean Sand Stone"),
      tasks: Array.from({ length: r(6) }, (_, k): Line => [`${one("Draw Check Order Write Send Measure")} the ${one(NOUNS).toLowerCase()}`, { done_at: r(3) ? null : at(-r(9)), due_at: k === 0 && r(3) === 0 ? at(r(60) - 5, 9 + r(9)) : null }]),
      ideas: r(3) ? [] : [`A ${one(NOUNS).toLowerCase()} by the ${one(NOUNS).toLowerCase()}`],
    });
    if (i % 4 === 0) pages.write(n.address, longPage(5000 + i, 120), at(-i));
  }
}
