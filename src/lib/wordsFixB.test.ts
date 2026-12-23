// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// The words of writing on notes, after step B's audit (words W1–W13): sizes that never break and
// say "1 byte", every refusal of the pictures' folder with its words, no key said twice, no key
// left unused, and the help saying what the code does now.
import { afterEach, describe, expect, it } from "vitest";
import { i18n, t, tIn, type Key } from "./i18n.svelte";
import { fr } from "./i18n/fr";
import { writing } from "./i18n/fr-writing";
import { configureWriting, setup, sizeWords } from "./writing/setup";
import { REFUSAL_WORDS, refusalWords, stuckWords, backupFilesAwayWords, lookingWords, lostWords, forgetWords } from "./filesPlaceWords";

const parts = import.meta.glob<Record<string, unknown>>(["/src/lib/i18n/fr-*.ts", "!/src/lib/i18n/fr-writing.ts"], { eager: true });
const help = import.meta.glob<string>(["/docs/help/*.md", "/docs/help/fr/*.md"], { query: "?raw", import: "default", eager: true });
const code = import.meta.glob<string>(["/src/**/*.ts", "/src/**/*.svelte", "!/src/**/*.test.ts", "!/src/lib/i18n/**"], { query: "?raw", import: "default", eager: true });
const nsis = import.meta.glob<string>("/src-tauri/installer/app.nsh", { query: "?raw", import: "default", eager: true });
const rust = import.meta.glob<string>("/src-tauri/src/filesplace.rs", { query: "?raw", import: "default", eager: true });
const md = (name: string, lang: "en" | "fr") => help[lang === "en" ? `/docs/help/${name}` : `/docs/help/fr/${name}`];
const NB = "\u00a0";

describe("file sizes (W9)", () => {
  const was = { t: setup.t, lang: setup.lang };
  afterEach(() => configureWriting(was));
  for (const lang of ["en", "fr"] as const) {
    it(`never break between the number and its unit, and say one byte in the singular (${lang})`, () => {
      configureWriting({ lang, t: (k, p) => tIn(lang, k, p) });
      const [one, two, kb, mb] = [sizeWords(1), sizeWords(2), sizeWords(240 * 1024), sizeWords(3.2 * 1024 ** 2)];
      if (lang === "en") expect([one, two, kb, mb]).toEqual([`1${NB}byte`, `2${NB}bytes`, `240${NB}KB`, `3.2${NB}MB`]);
      else expect([one, two, kb, mb]).toEqual([`1${NB}octet`, `2${NB}octets`, `240${NB}Ko`, `3,2${NB}Mo`]);
      expect(sizeWords(1000)).not.toMatch(/ /);
    });
  }
});

describe("the folder for pictures and files (W4, D15)", () => {
  afterEach(() => (i18n.choice = "system"));
  it("every code filesplace.rs refuses with has words, in both languages", () => {
    const src = Object.values(rust)[0];
    const codes = new Set([...src.matchAll(/refuse\("([a-z-]+)"\)/g)].map((m) => m[1]));
    expect(codes.size).toBeGreaterThanOrEqual(7);
    for (const c of codes) {
      expect(REFUSAL_WORDS, c).toHaveProperty([c]);
      const k = REFUSAL_WORDS[c as keyof typeof REFUSAL_WORDS];
      expect(fr, k).toHaveProperty([k]);
    }
    i18n.choice = "fr";
    expect(refusalWords("not-empty")).toBe("Il y a déjà là un dossier Dobo qui contient autre chose. Choisissez un autre dossier.");
    expect(refusalWords("Windows a répondu : …")).toBe("Windows a répondu : …");
  });

  it("a move that stopped says why and what Try again and Cancel do; one waiting for its drive can still be given up before its switch", () => {
    i18n.choice = "en";
    expect(stuckWords({ to: "D:\\Files", why: "away", switched: false })).toEqual({
      said: "The move to D:\\Files waits for a drive that isn’t connected. It carries on by itself once it’s back.",
      next: "Cancel gives it up: your pictures and files stay where your notes find them now.",
    });
    expect(stuckWords({ to: "D:\\Files", why: "away", switched: true }).next).toMatch(/^Cancel gives it up/);
    const failed = stuckWords({ to: "D:\\Files", why: "pictures\\1.png: There’s no room left on the drive.", switched: false });
    expect(failed.said).toBe("The move to D:\\Files stopped: pictures\\1.png: There’s no room left on the drive.");
    expect(failed.next).toMatch(/^Try again .* Cancel /);
    expect(stuckWords({ to: "D:\\Files", why: "x", switched: true }).next).not.toMatch(/Cancel/);
    i18n.choice = "fr";
    expect(stuckWords({ to: "D:\\Files", why: "x", switched: false }).said).toBe(`Le déplacement vers D:\\Files s’est arrêté${NB}: x`);
    expect(stuckWords({ to: "D:\\Files", why: "away", switched: false }).next).toBe(`Annuler y renonce${NB}: vos images et vos fichiers restent là où vos notes les trouvent maintenant.`);
    expect(backupFilesAwayWords()).toBe("sans certaines images ni certains fichiers (Dobo n’y avait pas accès)");
  });

  it("a folder there that isn't this Dobo's says so, and Forget that folder says what it does", () => {
    i18n.choice = "en";
    expect(lostWords("E:\\").said).toBe("E:\\ is connected, but the Dobo folder in it isn’t this Dobo’s: another drive may be under the same letter, or the folder was deleted.");
    expect(forgetWords().button).toBe("Forget that folder");
    expect(refusalWords("not-away")).toMatch(/“Back to the default folder”\.$/);
    i18n.choice = "fr";
    expect(lostWords("E:\\").said).toMatch(new RegExp(`^E:\\\\ est connecté, mais .* celui de ce Dobo${NB}: un autre disque`));
    expect(lostWords("E:\\").next).toBe("Ses images et ses fichiers réapparaîtront quand le bon sera de retour. Les nouveaux attendent sur ce PC.");
    expect(forgetWords()).toEqual({ button: "Oublier ce dossier", says: `Dobo revient au dossier par défaut et garde ce qui attend sur ce PC. Rien ne vient de ce dossier${NB}: ses images et ses fichiers apparaîtront comme manquants tant que vous ne le choisissez pas de nouveau.` });
    expect(refusalWords("not-away")).toBe(`Ce dossier est connecté, ses images et ses fichiers peuvent donc revenir${NB}: utilisez «${NB}Revenir au dossier par défaut${NB}».`);
  });

  it("a folder that is another Dobo's is refused in words; one that hasn't answered says so", () => {
    i18n.choice = "en";
    expect(refusalWords("another-dobo")).toBe("Another Dobo keeps its pictures and files there. Choose another folder.");
    i18n.choice = "fr";
    expect(refusalWords("another-dobo")).toBe("Un autre Dobo y garde ses images et ses fichiers. Choisissez un autre dossier.");
    expect(lookingWords("\\\\nas\\files")).toBe("\\\\nas\\files n’a pas encore répondu. Ses images et ses fichiers s’afficheront dès sa réponse.");
  });

  it("the French says how much room is left with the drive at the end (W10)", () => {
    expect(tIn("fr", "{drive} has {size} free. You can keep working while it moves.", { drive: "D:", size: "412 Go" })).toMatch(/^Il reste 412 Go sur D:\./);
  });
});

describe("fr-writing.ts (W7, W8, W10)", () => {
  it("repeats no key another part has", () => {
    const others = Object.values(parts).flatMap((m) => Object.values(m)) as Record<string, unknown>[];
    expect(others.length).toBeGreaterThanOrEqual(15);
    for (const k of Object.keys(writing)) for (const o of others) expect(Object.hasOwn(o, k), k).toBe(false);
  });

  it("every key is used (Settings' rows too, B4b: Pictures and files, the search index, In a page's writing, the tour's row)", () => {
    const all = Object.values(code).join("\n");
    const unused = Object.keys(writing).filter((k) => !all.includes(`"${k}"`));
    expect(unused).toEqual([]);
  });

  it("names a button mid-sentence in quotes, in both languages", () => {
    const bar = "Select some words and a small bar comes: bold, italic, underline, colours and links. On a tick, Make it a task moves it up into the note’s tasks." as Key;
    expect(tIn("en", bar)).toMatch(/“Make it a task”/);
    expect(tIn("fr", bar)).toMatch(/«\u00a0En faire une tâche\u00a0» la fait monter/);
    expect(tIn("en", "Add to the writing, under Added")).toBe("Add to the writing, under “Added”");
    expect(tIn("fr", "Add to the writing, under Added")).toBe(`Ajouter au texte, sous «${NB}Ajouté${NB}»`);
    expect(t("Five short steps on the page itself: writing, the block menu, the bar, pictures, the way back.")).toMatch(/on the page itself/);
    expect(tIn("fr", "Five short steps on the page itself: writing, the block menu, the bar, pictures, the way back.")).toMatch(/^Cinq étapes sur la page elle-même/);
  });
});

describe("the help says what the code does now", () => {
  it("Search's put-away writing opens its page to read (W3)", () => {
    for (const [name, lang] of [["search.md", "en"], ["writing.md", "en"], ["search.md", "fr"], ["writing.md", "fr"]] as const) {
      const text = md(name, lang);
      if (lang === "en") expect(text, name).toMatch(/opens that page to read/);
      else expect(text, name).toMatch(/ouvre cette page en lecture/);
    }
  });

  it("the block menu's File, Link instead for any file dropped or picked (W5, W6)", () => {
    expect(md("writing.md", "en")).toMatch(/\*\*Picture\*\*, \*\*File\*\* and \*\*List\*\*/);
    expect(md("writing.md", "fr")).toMatch(/\*\*Image\*\*, \*\*Fichier\*\* et \*\*Liste\*\*/);
    expect(md("writing.md", "en")).toMatch(/For a file you dropped or picked, \*\*Link instead\*\*/);
    expect(md("writing.md", "en")).not.toMatch(/Right after you drop a file/);
    expect(md("writing.md", "fr")).not.toMatch(/Juste après avoir déposé un fichier/);
  });

  it("Ctrl+Enter folds a toggle, Enter on an empty line leaves it (editor E4, E5)", () => {
    expect(md("keyboard-shortcuts.md", "en")).toMatch(/\| Ctrl\+Enter \| Tick or untick the tick the cursor is on; on a toggle's first line, fold or unfold it \|/);
    expect(md("keyboard-shortcuts.md", "fr")).toMatch(/\| Ctrl\+Entrée \| Cocher ou décocher la case où est le curseur\u202f; sur la première ligne d’un bloc repliable, le replier ou l’ouvrir \|/);
    expect(md("writing.md", "en")).toMatch(/\*\*Ctrl\+Enter\*\* on its first line/);
    expect(md("writing.md", "fr")).toMatch(/\*\*Ctrl\+Entrée\*\* sur sa première ligne/);
  });

  it("the tour starts on a page opened to write in (W13), the Added heading's rule (W11)", () => {
    expect(md("writing.md", "en")).toMatch(/The first time you open a page to write in it/);
    expect(md("writing.md", "fr")).toMatch(/La première fois que vous ouvrez une page pour y écrire/);
    expect(md("writing.md", "en")).toMatch(/unless you've written a heading under it since/);
    expect(md("writing.md", "fr")).toMatch(/sauf si vous avez écrit un titre dessous entre-temps/);
  });

  it("every refusal of the folder is in the help, the move that stopped too (W4, D15)", () => {
    const en = md("backups-and-data.md", "en");
    const fr = md("backups-and-data.md", "fr");
    for (const w of ["a move already under way", "**Try again**", "**Cancel**", "isn't connected"]) expect(en, w).toContain(w);
    for (const w of ["un déplacement déjà en cours", "**Réessayer**", "**Annuler**"]) expect(fr, w).toContain(w);
  });

  it("two Dobos on one folder, and what an uninstall leaves (audit before 1.7.0, D1, D9)", () => {
    const en = md("backups-and-data.md", "en");
    const fr = md("backups-and-data.md", "fr");
    expect(en).toMatch(/both use the same folder .* neither ever removes anything there/);
    expect(fr).toMatch(/les deux utilisent le même dossier .* aucun des deux n’y supprime plus jamais rien/);
    // (What Settings asks then, word for word.)
    expect(en).toContain(tIn("en", "Copy {size} to {path}?", { size: "3.2 GB", path: "D:\\Files" }));
    expect(fr).toContain(tIn("fr", "Copy {size} to {path}?", { size: "3,2 Go", path: "D:\\Fichiers" }));
    for (const [lang, text] of [["en", en], ["fr", fr]] as const) {
      expect(text).toContain(tIn(lang, "without some pictures and files (Dobo couldn’t reach them)"));
      expect(md("privacy.md", lang)).toContain("`.dobo-place`");
    }
    // (What the uninstaller advises never takes another Dobo's files.)
    const nsh = Object.values(nsis)[0];
    expect(nsh).toMatch(/!define APP_UN_FILES_LEFT ".*delete the “Dobo” folder inside it, unless another Dobo uses it\."/);
    expect(nsh).toMatch(/!define APP_UN_FILES_LEFT_FR ".*supprimez le dossier «\u00a0Dobo\u00a0» qui s’y trouve, sauf si un autre Dobo l’utilise\."/);
    expect(md("privacy.md", "en")).toMatch(/If its drive isn't connected at that moment, or if another Dobo may use those files too, that `Dobo` folder stays there/);
    expect(md("privacy.md", "fr")).toMatch(/Si son disque n’est pas branché à ce moment-là, ou si un autre Dobo se sert peut-être aussi de ces fichiers, ce dossier `Dobo` y reste/);
  });

  it("the quote of Settings' privacy line names the link shown as a card (W2)", () => {
    expect(md("privacy.md", "en")).toMatch(/a web page you dump or show as a card in a page, once a day/);
    expect(md("privacy.md", "fr")).toMatch(/d’une page web que vous déposez ou que vous affichez en carte dans une page, une fois par jour/);
  });
});
