# Boards and folders

When one board gets crowded, give a project, a client or a trip a board of its own, and gather boards into folders. Until you make your first board, Dobo works exactly as it always has: only the **Boards** buttons are new, in the header and at the start of the Inbox strip.

## Boards, folders and the main board

- A **board** holds sticky notes, like the board you already know.
- A **folder** holds boards and other folders, as deep as you like. It never holds notes itself.
- Each space has one **main board**, named after it: **Work** and **Personal**. Every note that isn't on another board lives there, so all your notes from before boards are on it. The main board can't be renamed, moved or deleted, and it always comes first.

Inside every folder, its boards come first, then its folders. Each space has its own boards and folders, and still only one Inbox: the Inbox strip shows at the top of every board, and lines without a place still land in it (see [Inbox and quick dump](inbox-and-dump.md)).

## The tree

The **Boards** button, left of **All · Work · Personal**, or **Boards ›** at the start of the Inbox strip (or **Ctrl+Shift+B**), opens the tree at the board's left. Both do the same, and **Boards ›** stays highlighted while the tree is open. It slides in and pushes the board aside; in a narrow window it opens over the board instead, and closes once you've picked something or made a new board. Dobo remembers whether it was open.

- At the very top, **Calendar** opens the Calendar (your tasks with a time, day by day; see [Calendar](calendar.md)). It stays highlighted while the Calendar is open, and picking a board closes the Calendar and opens that board. While the Calendar is open, **Ctrl+Shift+B** opens the tree with the keyboard on it.
- Each space's main board is next, then its boards, then its folders. A faint line follows each level, and each board shows how many notes it holds. A board that opens on its Wall has a small wall mark, in a chip before its count ("Opens on its wall"); with **Opens on** set to **Always Columns** (**Settings › Calendar and Wall**, under **The Wall**), there are none (see [The Wall](the-wall.md)).
- Click a board to open it, or a folder to see what's inside. A folder's arrow folds or unfolds it.
- In **All**, the tree shows Work's boards, then Personal's. The top of **All** shows both main boards together, as before.
- To close it: the **‹** at its top (**Hide the boards**), either **Boards** button again, or **Ctrl+Shift+B**.

## Where you are

Once you're on another board, a path over the notes says where: **Work › Clients › Acme › Website**. Click any part of it to go there. **‹ Back** goes up one level, and so do **Alt+Left**, your mouse's back button and **Backspace** (unless a line is selected, where it switches task and idea); **Alt+Right** goes forward again. The path, **‹ Back** and the Inbox stay at the top while you scroll, and the notes fade softly away under them. When they'd take too much room (a short board, in a short window or under the Now card, or a long open Inbox), they scroll with the notes instead.

A folder opens as cards: one for each of its boards, with its note count and small dots in its notes' colours, then one for each folder, with what it holds ("2 boards · 1 folder", or "Empty"), and a dashed **New board** card at the end.

Each space remembers the board it had open while Dobo runs, also when you hide the docked panel. A fresh start opens on the main board.

## Make, rename and delete

- **New board** and **New folder**: at the foot of the tree, in a folder's menu (**New board here**, **New folder here**), in the main board's menu, or on the dashed card at the end of a folder's cards. Type the name and press **Enter** (**Esc** leaves it). Two boards or folders in the same place can't share a name, and none at the top of a space takes its main board's name.
- **Rename**: double-click it, select it in the tree and press **F2**, or choose **Rename** in its menu.
- **Its menu**: right-click it (or select it in the tree and press **Shift+F10**). A board's: **Open**, **Customise this board…**, **Rename**, **Move to…**, **Delete…**. A folder's: **New board here**, **New folder here**, **Rename**, **Move to…**, **Delete…** (and **Open** on its card in a folder). The parts of the path over the notes have the same menu (except **All**, in All; the board you're in has no **Open**).
- **Delete…** (or **Delete** with it selected in the tree) asks first when something is in it, and nothing is ever lost: a deleted board's notes go to the main board, archived ones too, and a deleted folder's boards and folders move up one level. A board's [Wall](the-wall.md) goes with it: its pictures, words, zones and threads, which the question counts ("Delete the board “Website” and its wall: 7 pictures, 2 words?"); its notes find free places on the main board's Wall. **Undo** (**Ctrl+Z**) puts everything back as it was, its Wall too.

## A look for each board

Every board shows the main look until you give it one of its own: **Customise this board…** in its menu opens it with the Style panel on **This board**, and what you change there is for that board alone. **Use the main look**, in the same menu or the panel, takes it away. A board with a look of its own shows a tiny sample of it in the tree, and moving between boards crossfades from one look to the next. See [Style and themes](style-and-themes.md).

## Move notes to another board

- **Drag a note onto a board in the tree.** While you carry it, the board it would go to lights up. You can also drop it on the first part of the path, its main board.
- **Hold a note over a Boards button** for a moment: the tree opens, so you can drop the note on a board in one move. Holding it over a folded folder unfolds it.
- **Move to board…** in the note's **⋯** menu: a small list of every board with its path, where you can also type to find one. Where it is now is ticked.

A note moved to a board of the other space goes to that space. A message says where it went (**Moved to Website**), with **Undo**. The Inbox always stays where it is.

New notes land on the board that's open: **New note**, the board's right-click menu, a line dragged out to a new note and templates. While a folder is open, they go to the space's main board, and a message says so.

## Move and order boards and folders

Drag a board or a folder in the tree: a thin line shows where it will land, and the rows make room. Drop it on a folder to put it inside. **Move to…** in its menu does the same from a list, and a message says where it went (**Board “Beta Studio” moved to Clients**), with **Undo**. With a row selected, **Alt+↑** / **Alt+↓** move it up or down among its own kind. A folder never goes inside itself.

## Send a line to a board with @

Once you have a board besides the main ones, in either space, type **@** in the entry line: a small list of your boards shows, each with its path, the open board first. It works like **#** (see [Tasks and ideas](tasks-and-ideas.md)): **↑** / **↓** choose, **Space** completes once you've typed the start of a board's name, **Esc** closes the list.

- **@website #acme** puts the line into the note "acme" on the board Website. If that board has no such note, it's made there.
- **@website** alone makes a new note on Website, named after the line's words, with the line inside.
- **@work** sends it to the main board. Capitals and accents don't matter.

The line under the field says where it will go before you press **Enter** ("New note on Website"). The list finds a board from a few letters, but an **@** typed without choosing from it needs the board's whole name (**@beta-studio** for Beta Studio). Anything else, such as **@sam** in "Call @sam", stays in your line as you wrote it, and the line goes where it would have gone without it; an e-mail address is never taken for a board either. When two boards share a name, the list shows both with their paths; typed without choosing, Dobo picks the one closest to the board you're on.

A **#note** on its own looks on the open board first, then in the rest of the space, then anywhere. When the note is on another board, a message says where the line went, with **Show**.

## Elsewhere in Dobo

- **[The Wall](the-wall.md)**: every board has one, the main boards too. A note can also visit the Wall of another board of its space: **Put on a wall…** in its menu.
- **[Search](search.md)** finds boards and folders by name too, and shows where each note is.
- **Tidy** groups the notes by board, the open board's first (see [Inbox and quick dump](inbox-and-dump.md)).
- **The [Archive](archive.md)** shows the board each note came from, and **Restore** puts it back there.
- **The [Calendar](calendar.md)** shows every board of the space at first; the filter button in its bar narrows it to some boards or folders (a folder ticked whole takes its new boards too, and boards with no time aren't listed), and a saved filter keeps that choice under a name.
- The Next line, reminders, the Now card and **Look back** still cover the whole space, whatever board is open. A reminder from another board opens that board, and offers to go back.

## Keys

| Keys | What it does |
|---|---|
| Ctrl+Shift+B | Open or close the tree |
| ↑ / ↓ · Home / End | Move through the tree (↑ or Home on the first row: up to **Calendar**) |
| → / ← | Unfold or fold a folder, or go to its first row / back to its folder |
| Enter · Space | Open the selected board or folder |
| F2 | Rename it |
| Alt+↑ / Alt+↓ | Move it up or down among its kind |
| Shift+F10 · Menu key | Its menu |
| Delete | Delete it (asks first when something is in it) |
| Alt+Left · Backspace · mouse back | Back one level (Backspace only while no line of the board is selected: on a line, it switches task and idea) |
| Alt+Right · mouse forward | Forward again |
| Esc | Over the board: close the tree. Beside it: back to the board, the tree staying open |
