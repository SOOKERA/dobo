// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Sookera. Dobo by Sookera; see NOTICE.md for the additional terms.
// Searching Settings: type what you need ("dark", "raccourci", "backup") and only the matching
// settings stay, under their page's name and their part's title. The text searched is what
// Settings shows (so it never drifts from the screen) plus a few other words people use for each
// kind of setting, English and French ("buckets": a part's `data-key`, or a row's own `data-find`).

// (The old Appearance section held the look, the language and the clock. Each has its words now,
// so "dark" finds the look alone and "clock" the clock alone; `appearance` keeps all three, for a
// row that still names the old section.)
const LOOK = ["dark", "light", "theme", "night", "day mode", "dark mode", "colour", "color", "black", "sombre", "clair", "nuit", "jour", "theme", "apparence", "appearance", "mode sombre", "mode clair", "couleur", "noir"];
const LANGUAGE = ["language", "langue", "francais", "french", "english", "anglais", "lang"];
const CLOCK = ["clock", "time format", "hour format", "12-hour", "24-hour", "12h", "24h", "am", "pm", "am/pm", "military time", "horloge", "heure", "format de l'heure", "format horaire", "12 h", "24 h", "12 heures", "24 heures"];
// (The pages' names, in the other language too: "Journées" typed in English finds Days and reminders.
// Only where a bucket lives on that page alone: `start` and `about` also hold rows on other pages.)
const DAYS = ["days", "days and reminders", "journees", "journees et rappels"];
const CALWALL = ["calendar and wall", "calendrier et mur"];
const YOUR_NOTES = ["your notes", "vos notes"];
const UPDATES_ABOUT = ["updates and about", "mises a jour et a propos"];
// (Questions people type whole: they count only whole, so "notes" alone doesn't bring About
// along, nor "every" every key.)
const WHERE_NOTES = ["where are my notes", "where my notes are", "ou sont mes notes", "ou sont les notes"];
const EVERY_KEY = ["every key"];
const WHOLE = new Set([...WHERE_NOTES, ...EVERY_KEY]);
const ALL_KEYS = [...EVERY_KEY, "all keys", "all keys and gestures", "toutes les touches", "toutes les touches et les gestes"];

/** Other words for each kind of setting (by its bucket: the old section's title, lower case), accents
 * optional. */
export const SYNONYMS: Record<string, string[]> = {
  appearance: [...LOOK, ...LANGUAGE, ...CLOCK],
  look: LOOK,
  language: LANGUAGE,
  clock: CLOCK,
  window: ["width", "wide", "wider", "widest", "narrow", "dock", "docked", "floating", "float", "on top", "always on top", "edge", "side", "left", "right", "peek", "panel", "wait", "delay", "timer", "fenetre", "largeur", "tres large", "maximum", "bord", "cote", "flottant", "ancre", "au-dessus", "premier plan", "panneau", "gauche", "droite", "attendre", "delai", "minuterie", "window"],
  // (The old Notes section's two rows, now on two pages: each has its own words.)
  size: ["size", "zoom", "bigger", "smaller", "small", "normal", "large", "compact", "comfortable", "text", "font", "taille", "police", "texte", "plus grand", "petite", "petites", "normale", "normales", "grande", "grandes", "compacte", "compactes", "confortable", "confortables", "note size", "taille des notes"],
  dates: ["date", "dates", "smart"],
  archive: ["archive", "archived", "archives", "archiver", "archivee", "archivees", "archive note", "put away", "hidden notes", "old notes", "deleted notes", "trash", "bin", "notes rangees", "ranger", "anciennes notes", "notes cachees", "corbeille", "trash can", ...YOUR_NOTES],
  // (The Wall W6b. Never a bare « tableau »: that is a board's own word, everywhere in Settings.
  // Its own tour too: "Tour of the wall", « Visite du mur ». Not "how to": words with a space show
  // the whole section wherever they are typed, so "how to change the clock" showed all of this one;
  // Help alone answers it. 1.5.1 audit B7.)
  "the wall": ["wall", "walls", "canvas", "whiteboard", "white board", "moodboard", "mood board", "references", "reference board", "pictures", "images", "threads", "thread", "arrows", "flow", "columns", "side", "turn over", "wheel", "mouse wheel", "scroll wheel", "pan", "mur", "murs", "toile", "tableau blanc", "planche", "planche d'inspiration", "fils", "fil", "fleches", "colonnes", "cote", "retourner", "molette", "deplacer la vue", "tour", "wall tour", "tutorial", "walkthrough", "guide", "intro", "learn", "visite", "visite du mur", "didacticiel", "tutoriel", "apprendre", "decouvrir", "prise en main", ...CALWALL],
  "my day": ["day", "morning", "evening", "night", "start", "end", "bedtime", "journee", "matin", "soir", "debut", "fin", "ma journee", "my day", ...DAYS],
  screen: ["monitor", "display", "screens", "second screen", "ecran", "moniteur", "affichage"],
  "work hours": ["work", "personal", "office", "job", "schedule", "space", "travail", "bureau", "perso", "personnel", "horaires", "heures de travail", "espace", "work hours", ...DAYS],
  reminders: ["notification", "notifications", "nag", "snooze", "alarm", "alert", "deadline", "due", "rhythm", "ring", "tidy", "inbox", "rappel", "rappels", "alarme", "alerte", "echeance", "sonner", "ranger", "boite", "relance", "trier", "tri", "a trier", "reminder", "reminders", ...DAYS],
  keyboard: ["shortcut", "shortcuts", "hotkey", "hotkeys", "keys", "key", "keybinding", "raccourci", "raccourcis", "clavier", "touche", "touches", "chercher", "trouver", "keyboard", ...ALL_KEYS],
  backups: ["backup", "back up", "restore", "save", "copy", "export", "sauvegarde", "sauvegarder", "restaurer", "copie", "enregistrer", "backups", ...YOUR_NOTES],
  help: ["help", "bug", "report", "problem", "crash", "feedback", "support", "contact", "email", "e-mail", "mail", "courriel", "signaler", "probleme", "plantage", "rapport", "assistance", "tour", "wall tour", "walkthrough", "visite du mur", "prise en main", "decouvrir", "tutorial", "guide", "intro", "introduction", "how to", "learn", "gesture", "gestures", "drag", "f1", "aide", "visite", "didacticiel", "tutoriel", "apprendre", "geste", "gestes", "glisser", "comment", "step", "steps", "subtask", "subtasks", "etape", "etapes", "sous-tache", "sous-taches", "strip", "bandeau", "inbox", "a trier", "template", "templates", "new note", "empty spot", "hours", "timeline", "modele", "modeles", "nouvelle note", "coin vide", "heures", "settings tour", "tour of settings", "visite des parametres", "writing tour", "tour of writing", "visite des pages", "page beside", "tour of the page beside", "visite de la page a cote", "page a cote", "tour of details", "details tour", "visite des details", "all keys and gestures", "toutes les touches et les gestes", ...EVERY_KEY],
  about: ["version", "portable", "installed", "install", "installer", "data", "data folder", "folder", "where", "location", "usb", "privacy", "private", "internet", "online", "offline", "network", "a propos", "installe", "installee", "installation", "donnees", "dossier", "dossier des donnees", "emplacement", "ou sont", "cle usb", "confidentialite", "vie privee", "reseau", "en ligne", "hors ligne", "licence", "license", "gpl", "open source", "free software", "sookera", "credits", "logiciel libre", "about", ...WHERE_NOTES],
  updates: ["update", "updates", "upgrade", "new version", "latest", "version", "download", "restart", "check for updates", "auto update", "automatic", "up to date", "latest version", "once a day", "mise a jour", "mises a jour", "mettre a jour", "nouvelle version", "telecharger", "redemarrer", "automatique", "maj", "derniere version", "une fois par jour", "what's new", "whats new", "new features", "changelog", "release notes", "nouveautes", "quoi de neuf", "notes de version", ...UPDATES_ABOUT],
  calendar: ["calendar", "agenda", "week", "month", "schedule", "planner", "planning", "day by day", "names", "path", "done tasks", "repeats", "later times", "opens on", "layout", "calendrier", "semaine", "mois", "echeances", "jour par jour", "noms", "chemin", "taches faites", "repetitions", "a venir", "s'ouvre sur", "vue", "vues", "deadlines", "due", "overdue", "emploi du temps", "retard", ...CALWALL],
  // (Your notes › Pictures and files, and the search index's row on On this computer.)
  files: ["pictures", "picture", "images", "image", "photos", "photo", "files", "file", "attachments", "folder", "drive", "usb", "usb drive", "external drive", "stick", "move", "storage", "disk", "full", "not connected", "unplugged", "waiting", "fichiers", "fichier", "photos", "pieces jointes", "dossier", "disque", "disque externe", "cle usb", "deplacer", "stockage", "plein", "pas connecte", "debranche", "en attente", ...YOUR_NOTES],
  markdown: ["markdown", "md", "export", "save as", "save everything", "plain text", "text files", "obsidian", "notion", "leave", "exporter", "exportation", "tout enregistrer", "enregistrer sous", "texte brut", "fichiers texte", "quitter", ...YOUR_NOTES],
  index: ["search", "find", "index", "search index", "rebuild", "missing", "not found", "recherche", "rechercher", "trouver", "index de recherche", "reconstruire", "introuvable", "manque", ...YOUR_NOTES],
  // (Start with Windows alone; `start` is the old section, Windows Sticky Notes too, for its row.)
  launch: ["startup", "boot", "launch", "autostart", "login", "start with windows", "demarrage", "demarrer", "lancer", "lancement", "ouverture", "demarrer avec windows"],
  start: ["startup", "boot", "launch", "autostart", "login", "sticky", "sticky notes", "import", "demarrage", "demarrer", "lancer", "lancement", "ouverture", "importer", "pense-bete"],
};

/** Lower case without accents ("Écran" → "ecran"), a non-breaking hyphen read as "-"
 * (« Pense‑bêtes » is found by "pense-bêtes"), a curly apostrophe as the one a keyboard types
 * (“I’m on it” by "I'm on it"). One character for one, so the marks line up. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/‑/g, "-")
    .replace(/’/g, "'")
    .toLowerCase();
}

/** The words typed, folded; short connecting words ignored when there are others. */
export function terms(q: string): string[] {
  const w = fold(q)
    .split(/[\s,;·]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const keep = w.filter((x) => !["the", "a", "an", "of", "to", "le", "la", "les", "de", "du", "des", "un", "une"].includes(x));
  return keep.length ? keep : w;
}

const LETTER = /[\p{L}\p{N}]/u;
/** Where `x` is in `text` at the beginning of a word, from `from` on (-1: nowhere): "date" is in
 * "Dates" and in "to-date", not in "Updates". (Both folded.) */
export function wordAt(text: string, x: string, from = 0): number {
  for (let i = text.indexOf(x, from); i >= 0; i = text.indexOf(x, i + 1)) if (!i || !LETTER.test(text[i - 1]) || !LETTER.test(x[0])) return i;
  return -1;
}

export interface Group {
  /** Where it shows, as shown: its page's name and its part's title ("Days and reminders Work
   * hours", « Journées et rappels Heures de travail »). */
  section: string;
  /** Its bucket in SYNONYMS (its other words), when not the section itself. */
  key?: string;
  /** Everything the group shows, as text. */
  text: string;
}

export interface Found {
  /** One per group: stays visible. */
  show: boolean[];
  /** The words to mark in what stays. */
  marks: string[];
  any: boolean;
}

/**
 * Which groups match. A section whose name (page and part) or other words match keeps all its
 * groups; otherwise a group stays when every typed word begins a word of its text, of its bucket's
 * other words or of its section's name. A phrase from the other words ("on top", "mode sombre") counts as
 * a whole too.
 */
export function matchSettings(q: string, groups: Group[]): Found {
  const t = terms(q);
  if (!t.length) return { show: groups.map(() => true), marks: [], any: true };
  const whole = fold(q).trim();
  // (Worked out once per section and bucket: a page holds many groups of each.) A page's or a
  // part's name counts by the beginnings of its words, as names are read: "date" is not in
  // "Updates", "key" is in "Keyboard".
  const seen = new Map<string, { words: string; named: (x: string) => boolean; all: boolean }>();
  const show = groups.map((g) => {
    const id = `${g.section}\u0000${g.key ?? ""}`;
    let w = seen.get(id);
    if (!w) {
      const other = SYNONYMS[fold(g.key ?? g.section)] ?? [];
      const words = other.filter((o) => !WHOLE.has(o)).join(" | ");
      const name = fold(g.section).split(/[\s,;:·’'/()-]+/).filter(Boolean);
      const named = (x: string) => name.some((n) => n.startsWith(x));
      w = { words, named, all: other.some((o) => o.length > 3 && o.includes(" ") && whole.includes(o)) || t.every((x) => named(x) || wordAt(words, x) >= 0) };
      seen.set(id, w);
    }
    if (w.all) return true;
    const text = fold(g.text);
    return t.every((x) => wordAt(text, x) >= 0 || w.named(x) || wordAt(w.words, x) >= 0);
  });
  return { show, marks: t.filter((x) => x.length > 1), any: show.some(Boolean) };
}

// ---- On the page ----

/** A row that opens something (GoRow, `button.line.go`) folded in or out in a wrapper of its own
 * (Your notes' "Your backups"): a row still, never the row above's. */
const wrapsGoRow = (el: Element) => {
  const k = el.children[0];
  return !!k && k.tagName === "BUTTON" && k.classList.contains("line") && k.classList.contains("go");
};
/** A group starts at a row (`.line`, the window's `.modes`, a wrapped GoRow) or a heading (`h4`);
 * what follows it (its notes, errors, folds, choices) belongs to it. */
const startsGroup = (el: Element) => el.tagName === "H4" || el.classList.contains("line") || el.classList.contains("modes") || wrapsGoRow(el);

/**
 * Splits a part's children into groups, each shown or set aside as a whole. The part's own title
 * (its `h3`) is none: it shows whenever anything in its part does. In a key list (`.keymap`),
 * each key, or gesture, with its words is a group: "undo" shows the Ctrl+Z row, not the list.
 */
export function groupsOf(part: HTMLElement): HTMLElement[][] {
  const out: HTMLElement[][] = [];
  let cur: HTMLElement[] | null = null;
  for (const el of Array.from(part.children) as HTMLElement[]) {
    if (el.tagName === "H3" || el.tagName === "H2") continue;
    if (el.classList.contains("keymap")) {
      cur = null;
      // (A pair: its keys, then its words; anything else, a heading, starts one of its own.)
      let pair: HTMLElement[] | null = null;
      for (const k of Array.from(el.children) as HTMLElement[]) {
        if (pair && k.classList.contains("what")) pair.push(k);
        else out.push((pair = [k]));
        if (k.classList.contains("what")) pair = null;
      }
      continue;
    }
    if (startsGroup(el) || !cur) out.push((cur = [el]));
    else cur.push(el);
  }
  return out;
}

/** What the marks never go in: what is set aside or hidden, the search field itself, icons. */
const UNMARKED = ".gone, .find-field, .vh, .visually-hidden, input, textarea, svg, style, script";

/** Marks the typed words in what is visible (CSS Custom Highlight API, no change to the page). */
export function highlight(root: HTMLElement, marks: string[]) {
  const reg = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const H = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!reg || !H) return;
  if (!marks.length) {
    reg.delete("settings-find");
    return;
  }
  const ranges: Range[] = [];
  // (Whole branches set aside at once: what a search hides is most of Settings.)
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : (n as Element).matches(UNMARKED) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP),
  });
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    const raw = n.data;
    // fold() keeps one character per character for Latin text, so indexes line up.
    const f = fold(raw);
    if (f.length !== raw.length) continue;
    for (const m of marks) {
      for (let i = wordAt(f, m); i >= 0; i = wordAt(f, m, i + m.length)) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + m.length);
        ranges.push(r);
      }
    }
  }
  reg.set("settings-find", new H(...ranges));
}
