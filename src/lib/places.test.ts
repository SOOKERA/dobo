// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Boards and folders as the board reads them (places.ts): the tree in display order (boards
// first, then folders), paths, what a folder holds, the names rule, and a folder deleted moving
// its contents up as the backend does (src-tauri/src/places.rs).
import { afterEach, describe, expect, it } from "vitest";
import { i18n } from "./i18n.svelte";
import {
  boardOf,
  childrenOf,
  createProblem,
  descendants,
  dropGoneSteps,
  flatTree,
  freeName,
  mainBoardName,
  moveProblem,
  nameTaken,
  pathOf,
  pathText,
  problemText,
  renameProblem,
  sameName,
  shownIds,
  shownName,
  sortAtEnd,
  tidyPlaces,
  titled,
  treeOf,
  withoutPlace,
} from "./places";
import cases from "./places.cases.json";
import type { Place, PlaceKind, Space } from "./types";

afterEach(() => {
  i18n.choice = "en";
});

let nextId = 1;
const place = (kind: PlaceKind, name: string, parent: number | null = null, sort = 0, space: Space = "work"): Place => ({ id: nextId++, space, kind, parent_id: parent, name, sort, created_at: 0 });

/** The preview's sample tree (?boards=sample), with a Personal board. */
function sample() {
  nextId = 1;
  const workshops = place("board", "Workshops");
  const clients = place("folder", "Clients");
  const admin = place("folder", "Admin", null, 1);
  const beta = place("board", "Beta Studio", clients.id);
  const acme = place("folder", "Acme", clients.id);
  const website = place("board", "Website", acme.id);
  const invoices = place("board", "Invoices", acme.id, 1);
  const trip = place("board", "Trip", null, 0, "personal");
  return { workshops, clients, admin, beta, acme, website, invoices, trip, all: [admin, website, clients, invoices, trip, acme, beta, workshops] };
}

const names = (list: { name: string }[]) => list.map((p) => p.name);

describe("the tree", () => {
  it("shows a folder's boards first, then its folders, each by their order", () => {
    const s = sample();
    expect(names(childrenOf(s.all, "work", null))).toEqual(["Workshops", "Clients", "Admin"]);
    expect(names(childrenOf(s.all, "work", s.clients.id))).toEqual(["Beta Studio", "Acme"]);
    expect(names(childrenOf(s.all, "work", s.acme.id))).toEqual(["Website", "Invoices"]);
    expect(childrenOf(s.all, "work", s.admin.id)).toEqual([]);
    expect(names(childrenOf(s.all, "personal", null))).toEqual(["Trip"]);
    // A board after a folder in the list, or with a lower order: boards still come first.
    const mixed = [place("folder", "A", null, -5), place("board", "Z", null, 9)];
    expect(names(childrenOf(mixed, "work", null))).toEqual(["Z", "A"]);
  });

  it("is one space's, nested and flat, with each level's depth", () => {
    const s = sample();
    const tree = treeOf(s.all, "work");
    expect(names(tree.map((n) => n.place))).toEqual(["Workshops", "Clients", "Admin"]);
    expect(names(tree[1].children.map((n) => n.place))).toEqual(["Beta Studio", "Acme"]);
    expect(flatTree(s.all, "work").map((n) => `${n.depth}:${n.place.name}`)).toEqual(["0:Workshops", "0:Clients", "1:Beta Studio", "1:Acme", "2:Website", "2:Invoices", "0:Admin"]);
    expect(names(flatTree(s.all, "personal").map((n) => n.place))).toEqual(["Trip"]);
  });

  it("gives a place's path, top first, and in words after the main board's name", () => {
    const s = sample();
    expect(names(pathOf(s.all, s.website.id))).toEqual(["Clients", "Acme", "Website"]);
    expect(pathOf(s.all, null)).toEqual([]);
    expect(pathOf(s.all, 999)).toEqual([]);
    expect(pathText(s.all, s.website.id, "work")).toBe("Work › Clients › Acme › Website");
    expect(pathText(s.all, s.website.id, "work", false)).toBe("Clients › Acme › Website");
    expect(pathText(s.all, null, "personal")).toBe("Personal");
    i18n.choice = "fr";
    expect(pathText(s.all, s.beta.id, "work")).toBe("Travail › Clients › Beta Studio");
    expect(mainBoardName("personal")).toBe("Perso");
  });

  it("stops on folders inside each other in a loop", () => {
    nextId = 1;
    const a = place("folder", "A");
    const b = place("folder", "B", a.id);
    const looped = [{ ...a, parent_id: b.id }, b];
    expect(pathOf(looped, a.id).length).toBeLessThanOrEqual(2);
    expect(descendants(looped, a.id).map((p) => p.id)).toEqual([b.id]);
  });

  it("finds everything inside a folder, at any depth", () => {
    const s = sample();
    expect(names(descendants(s.all, s.clients.id)).sort()).toEqual(["Acme", "Beta Studio", "Invoices", "Website"]);
    expect(descendants(s.all, s.website.id)).toEqual([]);
  });
});

describe("names", () => {
  it("of folders are never twice in a folder, whatever their case; boards' may repeat, but for the main board's", () => {
    const s = sample();
    expect(sameName("Acme", "ACME")).toBe(true);
    expect(nameTaken(s.all, "work", null, " clients ", "folder")).toBe(true);
    expect(nameTaken(s.all, "work", null, " clients ", "board")).toBe(false);
    expect(nameTaken(s.all, "work", null, "workshops", "board")).toBe(false);
    expect(nameTaken(s.all, "work", null, "workshops", "folder")).toBe(false);
    expect(nameTaken(s.all, "work", null, "travail", "board")).toBe(true);
    expect(nameTaken(s.all, "work", null, "Beta Studio", "folder")).toBe(false);
    expect(nameTaken(s.all, "personal", null, "Clients", "folder")).toBe(false);
    expect(nameTaken(s.all, "work", null, "clients", "folder", s.clients.id)).toBe(false);
    expect(createProblem(s.all, "work", null, "board", "   ")?.key).toBe("A board or folder needs a name.");
    expect(createProblem(s.all, "work", null, "folder", "admin")).toEqual({ key: "There’s already a board or folder called “{name}” here.", name: "admin" });
    expect(createProblem(s.all, "work", s.clients.id, "folder", "Admin")).toBeNull();
    expect(renameProblem(s.all, s.admin.id, "clients")?.name).toBe("clients");
    expect(renameProblem(s.all, s.acme.id, "Beta studio")).toBeNull();
    expect(renameProblem(s.all, s.acme.id, "ACME")).toBeNull();
  });

  it("free names count up from 2", () => {
    expect(freeName(["Website"], "Acme")).toBe("Acme");
    expect(freeName(["acme"], "Acme")).toBe("Acme (2)");
    expect(freeName(["Acme", "ACME (2)", "Acme (3)"], "Acme")).toBe("Acme (4)");
  });

  it("say why, in both languages", () => {
    const p = createProblem(sample().all, "work", null, "folder", "Admin")!;
    expect(problemText(p)).toBe("There’s already a board or folder called “Admin” here.");
    i18n.choice = "fr";
    expect(problemText(p)).toBe("Il y a déjà un tableau ou un dossier appelé « Admin » ici.");
  });
});

describe("where a place may go", () => {
  it("only into a folder of its space, never into itself or one inside it", () => {
    const s = sample();
    expect(moveProblem(s.all, s.clients.id, s.clients.id)?.key).toBe("A folder can’t go inside itself.");
    expect(moveProblem(s.all, s.clients.id, s.acme.id)?.key).toBe("A folder can’t go inside itself.");
    expect(moveProblem(s.all, s.website.id, s.beta.id)?.key).toBe("Boards and folders go only into a folder of their own space.");
    expect(moveProblem(s.all, s.trip.id, s.clients.id)?.key).toBe("Boards and folders go only into a folder of their own space.");
    expect(moveProblem(s.all, s.website.id, 999)?.key).toBe("That board or folder isn’t there any more.");
    expect(moveProblem(s.all, s.acme.id, null)).toBeNull();
    expect(moveProblem(s.all, s.website.id, s.admin.id)).toBeNull();
    expect(createProblem(s.all, "personal", s.clients.id, "board", "Home")?.key).toBe("Boards and folders go only into a folder of their own space.");
  });

  it("new ones go after the last of their kind there", () => {
    const s = sample();
    expect(sortAtEnd(s.all, "work", null, "folder")).toBe(2);
    expect(sortAtEnd(s.all, "work", null, "board")).toBe(1);
    expect(sortAtEnd(s.all, "work", s.admin.id, "board")).toBe(0);
  });
});

describe("a folder deleted", () => {
  it("moves its contents up one level, in order, renaming a folder whose name another has there", () => {
    nextId = 1;
    const workshops = place("board", "Workshops");
    const admin = place("folder", "Admin");
    const clients = place("folder", "Clients", null, 1);
    const zeta = place("folder", "Zeta", null, 2);
    const beta = place("board", "Beta Studio", clients.id);
    const workshops2 = place("board", "workshops", clients.id, 1);
    const acme = place("folder", "Acme", clients.id);
    const admin2 = place("folder", "ADMIN", clients.id, 1);
    const website = place("board", "Website", acme.id);
    const all = [workshops, admin, clients, zeta, beta, workshops2, acme, admin2, website];
    const { places, moved } = withoutPlace(all, clients.id);
    expect(places.some((p) => p.id === clients.id)).toBe(false);
    expect(names(childrenOf(places, "work", null))).toEqual(["Workshops", "Beta Studio", "workshops", "Admin", "Acme", "ADMIN (2)", "Zeta"]);
    expect(places.find((p) => p.id === website.id)?.parent_id).toBe(acme.id);
    // What changed, as it was (for Undo): the contents, and Zeta numbered again.
    expect(moved.map((p) => p.name).sort()).toEqual(["ADMIN", "Acme", "Beta Studio", "Zeta", "workshops"]);
    expect(moved.find((p) => p.id === zeta.id)?.sort).toBe(2);
    // Nested: up into its folder, not to the top.
    const nested = withoutPlace(all, acme.id);
    expect(nested.places.find((p) => p.id === website.id)?.parent_id).toBe(clients.id);
    expect(names(childrenOf(nested.places, "work", clients.id))).toEqual(["Beta Studio", "workshops", "Website", "ADMIN"]);
    // A board changes no other place.
    expect(withoutPlace(all, beta.id).moved).toEqual([]);
  });
});

describe("a note's board", () => {
  it("is its own while that is a board of its space, else its main board", () => {
    const boards = new Map<number, Space>([
      [1, "work"],
      [2, "personal"],
    ]);
    expect(boardOf({ board_id: 1, space: "work" }, boards)).toBe(1);
    expect(boardOf({ board_id: 2, space: "work" }, boards)).toBeNull();
    expect(boardOf({ board_id: 9, space: "work" }, boards)).toBeNull();
    expect(boardOf({ board_id: null, space: "work" }, boards)).toBeNull();
    expect(boardOf({ space: "work" }, boards)).toBeNull();
  });
});

describe("the same as the backend", () => {
  it("deletes as places.rs does, on the shared cases (places.cases.json)", () => {
    const places = cases.places.map((p) => ({ ...p, created_at: 0 }) as Place);
    for (const c of cases.cases) {
      const { places: after, moved } = withoutPlace(places, c.delete);
      expect(
        [...after].sort((a, b) => a.id - b.id).map((p) => [p.id, p.parent_id, p.name, p.sort]),
        `deleting ${c.delete}`,
      ).toEqual(c.after);
      expect(moved.map((p) => p.id).sort((a, b) => a - b), `deleting ${c.delete}`).toEqual(c.moved);
    }
  });

  it("a place moved up to the top never takes the main board's name (fixes' audit F6)", () => {
    nextId = 1;
    const clients = place("folder", "Clients");
    const inside = place("board", "Work", clients.id);
    const other = place("board", "Perso", clients.id, 1);
    const { places: after } = withoutPlace([clients, inside, other], clients.id);
    expect(after.map((p) => [p.name, p.parent_id])).toEqual([
      ["Work (2)", null],
      ["Perso", null],
    ]);
  });

  it("makes, renames and moves by the same rules as places.rs (places.cases.json names)", () => {
    const places = cases.places.map((p) => ({ ...p, created_at: 0 }) as Place);
    for (const c of cases.names) {
      const problem =
        c.do === "create"
          ? createProblem(places, c.space as Space, c.parent ?? null, (c.kind ?? "board") as PlaceKind, c.name ?? "")
          : c.do === "rename"
            ? renameProblem(places, c.id!, c.name ?? "")
            : moveProblem(places, c.id!, c.parent ?? null);
      expect(problem == null, JSON.stringify(c)).toBe(c.ok);
    }
  });

  it("shows a note's title on its board as vault.rs does (places.cases.json shown)", () => {
    for (const c of cases.shown) expect(shownName(c.title, c.space as Space, c.top ? null : 3), c.title).toBe(c.name);
    expect([titled("Inbox"), titled("Photos")]).toEqual(["Inbox (2)", "Photos"]);
  });

  it("tidies as places.rs does at each start (places.cases.json tidy)", () => {
    for (const c of cases.tidy) {
      const places = c.places.map(([id, space, kind, parent_id, name]) => ({ id, space, kind, parent_id, name, sort: 0, created_at: 0 }) as Place);
      const after = tidyPlaces(places)
        .sort((a, b) => a.id - b.id)
        .map((p) => [p.id, p.parent_id ?? null, p.name]);
      expect(after).toEqual(c.after);
    }
  });
});

describe("a newer Dobo's places", () => {
  it("aren't shown, nor what is in them; the rest is", () => {
    nextId = 1;
    const smart = { ...place("folder", "Due soon"), kind: "smart" as PlaceKind };
    const inSmart = place("board", "Inside", smart.id);
    const site = place("board", "Website");
    const inBoard = place("board", "Sub-board", site.id);
    const clients = place("folder", "Clients");
    const beta = place("board", "Beta", clients.id);
    const all = [smart, inSmart, site, inBoard, clients, beta];
    expect(names(childrenOf(all, "work", null))).toEqual(["Website", "Clients"]);
    expect([...shownIds(all)].sort()).toEqual([site.id, clients.id, beta.id].sort());
    expect(names(flatTree(all, "work").map((n) => n.place))).toEqual(["Website", "Clients", "Beta"]);
    // Only folders' names count among folders.
    expect(nameTaken(all, "work", null, "due soon", "folder")).toBe(false);
  });

  it("are left as they are by the tidy; places pointing nowhere go to the top with a free name, a loop is cut once", () => {
    nextId = 1;
    const smart = { ...place("folder", "Due soon"), kind: "smart" as PlaceKind };
    const inSmart = place("board", "Inside", smart.id);
    const a = place("folder", "Loop A");
    const b = place("folder", "Loop B", a.id);
    const top = place("board", "loop b");
    const lost = place("board", "Lost", 999);
    const other = place("board", "Other space", place("folder", "Home", null, 0, "personal").id);
    const all = [smart, inSmart, { ...a, parent_id: b.id }, b, top, lost, other];
    const out = tidyPlaces(all);
    const of = (id: number) => out.find((p) => p.id === id)!;
    expect(of(smart.id)).toEqual(smart);
    expect(of(inSmart.id)).toEqual(inSmart);
    // (Of the loop, only its lowest id goes up: Loop B stays inside Loop A.)
    expect([of(a.id).parent_id, of(b.id).parent_id, of(lost.id).parent_id, of(other.id).parent_id]).toEqual([null, a.id, null, null]);
    expect([of(a.id).name, of(b.id).name]).toEqual(["Loop A", "Loop B"]);
    expect(of(top.id)).toEqual(top);
    expect(tidyPlaces([top, inSmart, smart])).toEqual([top, inSmart, smart]);
  });
});

describe("saved columns", () => {
  it("of boards and folders that are gone go; a view's own always stay", () => {
    nextId = 1;
    const site = place("board", "Website");
    const steps = { "work:3": [1], "all:2": [2], [`work@${site.id}:3`]: [3], "work@99:3": [4], "personal@7:1": [5], "all@99:2": [6], other: [7] };
    expect(dropGoneSteps(steps, [site])).toEqual({ "work:3": [1], "all:2": [2], [`work@${site.id}:3`]: [3], other: [7] });
    expect(dropGoneSteps({ "work:3": [1] }, [])).toBeNull();
    expect(dropGoneSteps(undefined, [])).toBeNull();
  });
});
