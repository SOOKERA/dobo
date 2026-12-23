// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Random stories over both of the store's rules at once (turns.ts: the last one asked has the last word;
// the desk: no word written is ever lost), with Undo and Redo: pages written in the sheet, the page and
// on a Wall, lines sent to them, notes moved, put away and made boards, Rust telling of a tick by itself,
// saves refused, an answer now and then hanging past every limit, and a backup put back. Held at the end
// of each round: what shows is what is saved, no word is lost, twice or in another's page, and every
// step is in the list of Undo. (STORIES=45 FROM=10000 npx vitest run …: more of them. HANG: how often
// an answer hangs; NOFAIL, NORESTORE: without refusals, without a restore.)
import { beforeEach, expect, it, vi } from "vitest";
import type { testStore } from "./testStore";
import type { Everything, Item, Note } from "./types";
vi.mock("./typedAhead.svelte", () => ({ ahead: { isFor: () => false, quiet: () => Promise.resolve(), on: false } }));
vi.mock("./writing", async (o) => ({ ...(await o<typeof import("./writing")>()), loadEditor: async () => ({}) }));
vi.mock("../components/page/writingSetup", () => ({ setUpWriting: () => {} }));
vi.mock("../components/page/pictures", () => ({ knowPictures: async () => {} }));
type Test = Awaited<ReturnType<typeof testStore>>;
type TD = typeof import("./testDesk");
let s: Test, th: typeof import("./things.svelte"), td: TD, desk: typeof import("./desk.svelte").desk, pg: typeof import("./page.svelte").page;
beforeEach(async () => {
  vi.resetModules();
  s = await (await import("./testStore")).testStore("?vault=sample");
  th = await import("./things.svelte");
  td = await import("./testDesk");
  desk = (await import("./desk.svelte")).desk;
  pg = (await import("./page.svelte")).page;
  desk.ownNote = (p) => s.store.thingOfPlace(p)?.note_id ?? null;
  s.store.holdForUndo(() => desk.settle());
  await s.store.setView("work");
});
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
type Run = (...a: never[]) => Promise<unknown>;
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const seeds = Array.from({ length: Number(env.STORIES ?? 3) }, (_, i) => i + Number(env.FROM ?? 1));
const FAIL = env.NOFAIL == null;
const RESTORE = env.NORESTORE == null;
it.each(seeds)("both rules at once (%i)", async (seed) => {
  const { store } = s;
  const d = td.dice(seed * 7919);
  const api = s.api as unknown as Record<string, Run>;
  const real = { ...api } as Record<string, Run>;
  for (const k of Object.keys(api)) if (typeof api[k] === "function") real[k] = api[k].bind(s.api);
  const log: string[] = [];
  const fail = (why: string, what: unknown): never => { throw new Error(`seed ${seed}: ${why}\n${JSON.stringify(what, null, 1)}\n(${log.join(" · ")})`); };
  vi.spyOn(th.ends, "question").mockImplementation(() => Promise.resolve(d.chance(0.5)));
  let line: Promise<unknown> = Promise.resolve();
  let pagesFail = false;
  let savesFail = false;
  let restored = false;
  const HANG = Number(env.HANG ?? 0.004);
  const reads = new Set<Promise<unknown>>();
  const apart = new Set(["pageSave", "pageSavePlace", "pageRead", "pageReadPlace", "restore", "listRows", "detailsOf"]);
  for (const name of Object.keys(api)) {
    if (typeof api[name] !== "function" || ["fileSrc", "onEvent", "onFocusChanged", "writingFlushed"].includes(name)) continue;
    api[name] = (...a) => {
      const args = structuredClone(a.map((x) => x ?? null)) as never[];
      const go = async () => { if (pagesFail && name.startsWith("pageSave")) throw new Error("disk full"); if (savesFail && ["updateNote", "updateItem", "setSetting"].includes(name)) { const e = new Error("disk full"); (store as unknown as { saveFailed(e: unknown): void }).saveFailed(e); throw e; } return structuredClone(await real[name](...(a.length ? args.map((x, i) => (a[i] === undefined ? undefined : x)) as never[] : []))); };
      let did: Promise<unknown>;
      if (apart.has(name)) did = wait(d.int(8)).then(go);
      else { did = line.then(go); line = did.catch(() => {}); }
      const slow = name.startsWith("vault") || ["setHome", "putAwayPlace", "putBackAway", "makeBoard", "unmakeBoard"].includes(name) ? 16 : 6;
      // (Now and then an answer that hangs past every limit.)
      const hang = !apart.has(name) && name !== "loadAll" && d.chance(HANG) ? (log.push(`(${name} hangs)`), 3300) : 0;
      const back = did.then(async (r) => (await wait(hang || d.int(slow)), r), async (e) => (await wait(d.int(6)), Promise.reject(e)));
      // (Answers of what Rust did come to the page in the order done, but a reading's, which is long.)
      if (name !== "loadAll" && !apart.has(name))
        void did.then(
          () => {
            const q: Promise<unknown> = back.then(
              () => reads.delete(q),
              () => reads.delete(q),
            );
            reads.add(q);
          },
          () => {},
        );
      return back;
    };
  }
  store.noteLeaves = () => wait(d.int(12));
  const backup = (await real.backupNow()) as { path: string };
  // (A refusal is said, and the notes read again, as in the app: store.init.)
  (await import("./backend")).onSaveFailed((e) => (store as unknown as { saveFailed(e: unknown): void }).saveFailed(e));
  const h = store.history as unknown as { past: object[]; future: object[]; held: object[] };
  const turns = (store as unknown as { turns: { told(t: string, r: object): void } }).turns;
  let next = 10;
  const owner = new Map<string, number>();
  const words = new Set<string>();
  const cut = new Set<string>();
  const main = store.notes.filter((n) => !n.archived && n.space === "work" && !store.inboxIds.has(n.id) && !store.boardOfNote(n));
  const at0 = d.int(main.length);
  const mine = [main[at0], main[(at0 + 1 + d.int(main.length - 1)) % main.length]].map((n) => n.id);
  let panes: { p: InstanceType<TD["Pane"]>; n: number }[] = [];
  const note = () => store.noteById(d.pick(mine));
  const board = () => d.pick(store.places.filter((p) => store.boardSpaces.has(p.id) && p.space === "work"));
  const going: Promise<unknown>[] = [];
  const start = (what: string, run: () => unknown) => { log.push(what); try { going.push(Promise.resolve(run()).catch((e) => log.push(`(${what}: ${String(e).slice(0, 50)})`))); } catch (e) { log.push(`!! ${what} ${String(e)}`); } };
  const follow = () => { for (const { p, n } of panes) { p.drawn(); const m = store.noteById(n); p.read(!m || m.archived); p.drawn(); } };
  const quiet = async () => {
    for (let i = 0; i < 6; i++) { follow(); await Promise.all(going.splice(0)); await desk.flush(); await (store as unknown as { settleWrites(ms?: number): Promise<void> }).settleWrites(8000); await wait(16); }
  };
  const everywhere = async () => {
    const e = (await real.loadAll()) as Everything;
    const out = new Map<string, string[]>();
    const put = (x: string, at: string) => out.set(x, [...(out.get(x) ?? []), at]);
    for (const n of mine) {
      const read = (await real.pageRead(n as never)) as { doc: string } | null;
      for (const x of td.wordsOf(read?.doc)) put(x, `page ${n}`);
      for (const u of desk.unsavedOf({ note: n })) for (const x of td.wordsOf(u.text)) put(x, `aside ${n}`);
    }
    for (const i of e.items) for (const x of td.wordsOf(i.text)) put(x, `line of ${i.note_id}`);
    return out;
  };
  const differs = async () => {
    const e = (await real.loadAll()) as Everything;
    const flat = (r: object) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k, v]) => v != null && v !== false && k !== "last_name" && k !== "last_space").sort(([x], [y]) => (x < y ? -1 : 1))));
    const differ = <T extends object>(of: string, a: T[], b: T[], key: (r: T) => unknown) => {
      const [x, y] = [new Map(a.map((r) => [key(r), flat(r)])), new Map(b.map((r) => [key(r), flat(r)]))];
      return [...new Set([...x.keys(), ...y.keys()])].filter((k) => x.get(k) !== y.get(k)).map((k) => `${of} ${String(k)}: shown ${x.get(k)} saved ${y.get(k)}`);
    };
    return [...differ("note", store.notes, e.notes, (n) => n.id), ...differ("line", store.items, e.items, (n) => n.id), ...differ("place", store.places, e.places!, (n) => n.id), ...differ("thing", store.things, e.things!, (n) => n.address), ...differ("page", store.pages, e.pages!, (n) => n.address), ...differ("link", store.lineLinks, e.line_links!, (n) => n.item_id)];
  };
  const check = async (why: string, all: boolean) => {
    if (h.held.length) fail(`${why}: steps never in the list`, h.held.length);
    const off = await differs();
    if (off.length) fail(`${why}: shown isn't saved`, off);
    const at = await everywhere();
    for (const [x, l] of at) {
      if (l.filter((z) => z.startsWith("page")).length > 1) fail(`${why}: ${x} twice`, l);
      if (owner.has(x) && l.some((z) => !z.endsWith(String(owner.get(x))) && !z.startsWith("line"))) fail(`${why}: ${x} in another's`, l);
    }
    if (all) { const lost = [...words].filter((x) => !cut.has(x) && !at.has(x)); if (lost.length) fail(`${why}: words lost`, { lost, pages: await Promise.all(mine.map(async (n) => [n, td.wordsOf(((await real.pageRead(n as never)) as { doc: string } | null)?.doc)])) }); }
    for (const { p, n } of panes) if (p.host && !p.asleep && desk.textOf(p.of) !== undefined) {
      const saved = td.wordsOf(((await real.pageRead(n as never)) as { doc: string } | null)?.doc).sort();
      if (JSON.stringify(td.wordsOf(p.text).sort()) !== JSON.stringify(saved)) fail(`${why}: ${p.where} of ${n} shows`, { shows: td.wordsOf(p.text), saved });
    }
  };
  for (let round = 0; round < 5; round++) {
    const steps = h.past.length;
    for (let i = 0, many = 10 + d.int(16); i < many; i++) {
      follow();
      // (A restore once a story, in its third round at the latest.)
      const r = RESTORE && !restored && round === 2 && i === many - 1 ? 0.621 : d.next();
      const on = panes.length ? d.pick(panes) : null;
      if (r < 0.1 && panes.length < 3) {
        const n = d.pick(mine);
        const p = new td.Pane({ note: n }, d.pick(["full", "beside", "wall"] as const));
        panes.push({ p, n }); p.open(); log.push(`open ${p.where} ${n}`);
      } else if (r < 0.12 && on) { log.push(`close ${on.p.where} ${on.n}`); void on.p.close(); panes = panes.filter((x) => x !== on); }
      else if (r < 0.24 && on && !on.p.asleep) { for (const x of panes) if (x !== on) x.p.host?.blur(); log.push(`click ${on.p.where} ${on.n}`); void on.p.host?.click(); }
      else if (r < 0.46) {
        const w = panes.find(({ p }) => p.host?.focused);
        if (w) { const x = `w${next++}`; if (w.p.host!.change((t) => td.withWord(t, x, d.int(5)))) { owner.set(x, w.n); words.add(x); log.push(`type ${x} in ${w.p.where} ${w.n}`); } }
      } else if (r < 0.5) { const w = panes.find(({ p }) => p.host?.focused); if (w) { log.push("leave"); w.p.host!.blur(); } }
      else if (r < 0.53 && on) { log.push(`${on.p.asleep ? "wake" : "sleep"} ${on.p.where} ${on.n}`); on.p.sleep(!on.p.asleep); }
      else if (r < 0.57) {
        const n = d.pick(mine); if (store.noteById(n)?.archived !== false) continue;
        const x = `w${next++}`; let [b, a] = ["", ""]; const e = desk.edit({ note: n }, (doc) => ((b = JSON.stringify(doc)), JSON.parse((a = td.withWord(b, x, 3)))));
        if (e) start(`line ${x} to ${n}`, async () => { const z = await e; if (z.ok) { owner.set(x, n); words.add(x); store.writingStep({ note: n, before: b, after: a }); } });
      } else if (r < 0.6 && on) { const u = on.p.writing.unsaved; if (u.length && !on.p.asleep && !on.p.reading) { const z = d.pick(u); start(`put back ${td.wordsOf(z.text).join(" ")}`, () => on.p.writing.putBack(z)); } }
      else if (r < 0.62 && FAIL) {
        if (d.chance(0.5)) { pagesFail = !pagesFail; log.push(`page saves fail ${pagesFail}`); }
        else { savesFail = !savesFail; log.push(`saves fail ${savesFail}`); }
      }
      else if (r < 0.625 && RESTORE && !restored) {
        // A backup put back, as Rust does it: what is written saved first (600 ms at most), then the notes.
        restored = true;
        log.push("restore");
        for (const { p } of panes) void p.close();
        panes = [];
        // (The disk works again for it; what Rust did and told of before it is told before it.)
        pagesFail = savesFail = false;
        await Promise.race([pg.flushWriting({ id: 9, wait: true }, { writingFlushed: async () => {} }), wait(600)]);
        await line;
        // (Words only in lines then: the backup's lines are another's.)
        for (const [x, l] of await everywhere()) if (l.every((z) => z.startsWith("line"))) cut.add(x);
        await real.backupRestore(backup.path as never);
        (store as unknown as { restoredNow(): void }).restoredNow();
        pg.closeUnsaved();
        store.history.clear();
        await store.reload({ tidy: true });
      }
      else if (r < 0.64) start("read", () => store.reload());
      else if (r < 0.67) {
        // Rust's own: a line ticked from its notification, told with the notes held.
        const l = store.items.find((z) => z.note_id === d.pick(mine) && z.done_at == null && !z.repeat);
        if (l) start(`told ${l.id}`, async () => { const did = line.then(async () => { const e = (await real.loadAll()) as Everything; const now = e.items.find((z) => z.id === l.id); if (!now) return; const it = structuredClone(await real.updateItem({ ...now, done_at: 1000 + i } as never)) as Item; while (reads.size) await Promise.all([...reads]); turns.told("items", it); store.upsertItem(it); }); line = did.catch(() => {}); await did; });
      } else {
        const n = note(); if (!n) continue;
        const go: [string, () => unknown][] = n.archived
          ? [["back", () => (store.awayOf(n.id) === "trash" ? store.putBackNote(n) : store.unarchive(n))], ["board back", () => store.awayBoards.length && th.boardBack(d.pick(store.awayBoards).place)]]
          : [
              ...[0, 1].map((): [string, () => unknown] => ["rename", () => store.rename(n, `Name ${next++}`)]), ["inbox", () => store.moveNoteTo(n, { space: n.space, board: null, inbox: true })], ["wide", () => store.setWide(n, !n.wide)], ["fold", () => store.setFolded(n, !n.folded)], ["colour", () => store.setColour(n, "custom" as never, `#${(0x100000 + d.int(0xeffff)).toString(16)}`)],
              ["card colour", () => store.setGround(n, d.pick(["", "vivid:Coral", "soft:Sky", "custom:2"]))], ["step", () => { const l = store.items.find((z) => z.note_id === n.id && z.kind === "task" && z.parent_id == null); const its = l ? store.items.filter((z) => z.parent_id === l.id) : []; return l && store.addStep(l, `step ${next++}`, its.length && d.chance(0.7) ? d.pick(its).id : null); }],
              ["inbox", () => store.moveNoteTo(n, { space: n.space, board: null, inbox: true })], ["to board", () => { const b = board(); return b && store.moveNoteTo(n, { space: b.space, board: b.id }); }], ["to main", () => store.moveNoteTo(n, { space: n.space, board: null })],
              ["archive", () => store.archive(n)], ["delete", () => store.deleteNote(n)], ["make board", () => th.makeBoard(n)], ["make note", () => { const b = store.boardOfNote(n); return b && th.unmakeBoard(b); }],
              ["archive board", () => { const b = n.board_id != null ? store.places.find((p) => p.id === n.board_id && store.shown.has(p.id)) : store.boardOfNote(n); return b && th.endBoard(b, d.pick(["archive", "trash"] as const)); }],
              ["line", () => store.addLine(n.id, `line ${next++}`, "task")], ["line out", () => { const l = store.items.find((z) => z.note_id === n.id); if (l) for (const x of td.wordsOf(l.text)) cut.add(x); return l && store.deleteItem(l); }], ["tick", () => { const l = store.items.find((z) => z.note_id === n.id); return l && store.toggleDone(l); }],
              ["make a task", async () => {
                const text = desk.textOf({ note: n.id });
                if (!text || panes.some((x) => x.n === n.id && x.p.host?.focused)) return;
                const has = td.wordsOf(text); if (!has.length) return;
                const x = d.pick(has); log.push(`(task of ${x})`);
                return store.makeItTask(n.id, x, { before: text, after: td.withoutWord(text, x) } as never);
              }],
              ["words", () => { const l = store.items.find((z) => z.note_id === n.id); if (l) for (const x of td.wordsOf(l.text)) cut.add(x); return l && store.editItem(l, `line ${next++}`); }],
            ];
        const [what, run] = d.pick(go);
        start(`${what} ${n.id}`, run);
      }
      const gap = d.int(5);
      if (gap <= 2 && gap) for (let j = d.int(12); j > 0; j--) await 0;
      else if (gap > 1) await wait(d.int(10));
    }
    pagesFail = false;
    savesFail = false;
    for (const { p } of panes) p.host?.blur();
    await quiet();
    await check(`round ${round}`, true);
    if (restored) break;
    const made = h.past.length - steps;
    // Undo all of it (some pressed at once, one after another), then Redo.
    log.push(`undo ${made}`);
    for (let j = 0; j < made; j++) { const u = store.undo(); if (d.chance(0.5)) await u; else going.push(u); }
    await quiet();
    await check(`undone ${round}`, false);
    if (h.past.length !== steps) { log.push(`(left ${h.past.length - steps})`); continue; }
    log.push("redo");
    for (let j = 0; j < made; j++) await store.redo();
    await quiet();
    await check(`redone ${round}`, true);
  }
  void (null as unknown as Note);
  for (const { p } of panes) void p.close();
  await quiet();
  desk.forget();
}, 60000);
