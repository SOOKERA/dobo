# Tasks and ideas

A task is something to do: it has a checkbox and can have a time. An idea is something to keep. Both are lines in a note, and one can become the other any time.

## The entry line

Click the entry line at the top (it's ready as soon as Dobo opens), type, then:

- **Enter** adds a **task**;
- **Shift+Enter** adds an **idea**;
- **Alt+Enter** makes a **page**, once you've written a first page (see [A page from the entry line](#a-page-from-the-entry-line)).

Before you press anything, the line under the field shows how Dobo reads you: task or idea, the time it found, and the note it goes into. Without a **#note** or an **@board**, the line goes to the Inbox.

You can write a time ("tomorrow 9am", "demain 15h"), a deadline (end with **!**) or a repeat ("every Monday") right in the line. See [Times and reminders](times-and-reminders.md).

## A page from the entry line

Once you've written a first page (see [Writing in a note](writing.md)), the entry line shows a third button: **Task · Idea · Page**. Until then, it's as it always was.

- **Alt+Enter**, or a click on **Page**, makes a new note of your words and opens it at once as a page, ready to write: what you type while it opens goes in too. No time is read in its words.
- It goes on the board that's open (a main board too). From a folder, the Calendar, **Recent** or **All**, it waits in the Inbox (see [Inbox and quick dump](inbox-and-dump.md)).
- Hold **Alt** a moment, or point at **Page**, and the line under the field says what it would do: "Opens at once, ready to write, as a note on this board", "Opens at once, ready to write, then waits in the Inbox", "Opens at once, with your words in it"…
- With **#** and a note's name, **Alt+Enter** adds your words at the end of that note's page instead, under the day's "Added" ("Added at the end of its page"), as in [+ Add](#add-in-a-note). A **#name** that no note has makes a page called that, with your words in it: one **Undo** takes it back. **#inbox** makes a page that waits in the Inbox, and **@board** puts it on that board.

## Send a line to a note with #

Add **#** and the start of a note's name: "Milk #shop" goes into "Shopping".

As soon as you type **#**, a small list of your notes shows under the entry line, and narrows as you type:

- The best match is lit. **↑** / **↓** choose another one.
- **Space** completes the lit note's name and closes the list (**Tab** and **Enter** do too, once you've used **↑** / **↓**).
- **Esc** closes the list and keeps your text.
- A name of several words is written with hyphens: "Great Pantry" becomes **#great-pantry**.

You don't have to use the list. Press **Enter** and Dobo still finds the note loosely: the whole name first, then a name that starts with your word, then one that contains it, ignoring capitals, accents and punctuation; at each step, a note on the board you're on comes first, then one of the space on screen. When nothing matches, Dobo makes a new note with that name (the list says so: **New note "holidays"**), and a short message says it was made, with **Undo**: it takes back the note and the line together.

## Send a line to a board with @

Once you have a board besides the main ones, in either space, type **@** and the start of a board's name (the hint under the field then mentions **@board** too): the list shows your boards, each with its path, and works like the **#** list. Without choosing from it, write the board's whole name (**@website**, **@beta-studio**).

- "Send the build @website #acme" goes into the note "acme" on the board Website (made there if it has none).
- "Fix the footer @website" makes a new note on Website, named after the line, with the line inside.
- An **@** that isn't a board's whole name ("Call @sam") stays in your line, which goes where it would without it, and an e-mail address is never read as one.

See [Boards and folders](boards-and-folders.md).

## + Add in a note

Every note ends with **+ Add**. Click it or the empty space of a note, or choose **Add** in its menu, then type. **Task** and **Idea** under the field show what you're adding:

- **Enter** adds a task, **Shift+Enter** an idea, right in that note. Click **Idea** (or **Task**) to choose what **Enter** adds for that line; the next one is a task again. When the note has room, each key shows beside its word; otherwise, point at the word to see it.
- **Ctrl+Enter**, or **Add steps** under the words, adds the task and goes straight to its [steps](steps.md#add-steps). From a step, **Ctrl+Enter** (or **Enter** with nothing typed) brings you back here for the next task.
- From the keyboard, **Tab** goes from the words to **Task** · **Idea** (and **Page**, once it shows): the arrows move between them, **Space** or **Enter** picks one and takes you back to the words, and **Shift+Tab** goes back without a change.
- Times, repeats and **!** work as in the entry line.
- **Page**, once you've written a first page (see [Writing in a note](writing.md)): a third button after **Task** and **Idea** ("Page Alt+Enter" when the note has room). **Alt+Enter** (or **Page**, then **Enter**) adds the line at the end of the note's writing, under a small heading with the day's date ("Added · Thu 17 Dec"), and the note gets its lines mark if it had none; "Added to its page" says so, with **Open** to see it. No time or repeat is read in a line sent there: its words go in as you typed them. Until a first page exists, **+ Add** is **Task · Idea** only, and **Alt+Enter** adds what **Enter** does.
- **Alt+Enter** sends the line to the note's page, never **Ctrl+Enter**: that one is for a task's steps.
- It stays open for the next line, so you can write several in a row. **Esc** or a click elsewhere closes it, and what you typed is added, never lost: words that can't make a line yet (a time on its own) wait in the field for the next time you open it. Switching to another app closes it without adding anything: what you typed waits in it until you open it again.

From the entry line, **#** and the note's name send a line there too (see above).

A note's page shows its tasks and ideas at its top (see [Writing in a note](writing.md#whats-on-a-page)), and they're the very same lines: a task ticked, changed or given a time on a page is that task on the board, in the Calendar and everywhere else it shows. A board with a page of its own can hold tasks too: **+ Task** under the page's name adds the first one.

## Work with a line

- **Tick a task**: click its checkbox, or select it and press **Space**. A ticked task stays in its place; to gather done tasks at the end of a note, choose **Move done tasks to the end** in its menu. Tick a note's last open task and the note says **All done** (see [The board](the-board.md)).
- **Edit a line**: double-click it (or select it and press **Enter** or **F2**). **Enter** saves, **Esc** leaves.
- **Delete a line**: its menu › **Delete**, or select it and press **Delete**.
- **Move a line**: press on its words and drag it onto another note, onto a task (it becomes a step) or onto the Inbox strip. **Esc** while carrying sends it back.
- **Make a line into a new note**: drag it onto **+ New note**, the dashed card that waits at the end of the board while you carry a line (the note grows in there), or onto any empty spot of the board (the note appears where you drop it, then settles under the note above). Or choose **Make a new note of it** in the line's menu: the same as the dashed card. The note takes the line's words as its title (cut at about 60 characters) and the line goes inside, whole: its time, steps, link and pictures. It works for any line, from the Inbox or a note, a task, an idea or a step. One **Ctrl+Z** puts the line back where it was and takes the note away.
- **Give a task a time**: while you carry it, a dashed strip, **Drop here for a time**, shows just under the Inbox. Drag the task onto it and today's hours open there, over the notes: drop it on one (see [The hours ruler](the-hours-ruler.md)).
- **A task's menu** (**⋯** on the line, or right-click it): its time, **Pick on today's hours**, **Repeat**, **Reminder**, **History…** (a repeating task's, see [Times and reminders](times-and-reminders.md#repeats)), **Add steps**, **Copy text**, **Link to…**, **Make it an idea**, **Make a new note of it**.
- **An idea's menu** (right-click it): **Copy text**, **Link to…**, **Make it a task**, **Make a new note of it**, **Delete**.
- **Copy text** copies the line's words, with its link's address and its file's path each on a line of their own; a short "Copied" says it's done.

## Link a line to a board or a note

Once you've written a first page, a line can link to a board or a note (see [Links](links.md#link-a-line)).

- **Link to…**, in the line's menu, opens "Find a board or a note": type a few letters and pick one. Its name shows after the line's words, with its colour or its sign, and follows it when it's renamed. Click the name to open it.
- A line holds one link. Pick another and it takes the place of the first (**Undo** brings the first back); **Remove its link**, in the line's menu, takes it off. The line's words stay as they were.
- A tick in a page's writing that links somewhere keeps its link when you make it a task. When its words end with the name it links to, that name leaves the words, since it shows after them anyway: "Print Photographer" becomes "Print", linked to Photographer.
- Where a line shows on its own (the Calendar, the Next line, the Now card, a reminder, Search, **Copy text**), its words end with the name of what it links to, unless they say it already.

## Task or idea

- On an idea, click **Make it a task**.
- On a task, open its menu › **Make it an idea**.
- With the keyboard: select the line and press **Backspace**. While editing, **Backspace** at the very start of the line does the same.

A task that becomes an idea leaves its time behind. A step stays a task: only a line of its own can become an idea.

## Dates written in a note

When you edit a task and write a day and a time in it ("Call the client tomorrow 9am"), the date gets a dotted line and a **Remind?** offer. **Enter** adds the reminder, **Esc** leaves it. In **Settings › Days and reminders › Dates written in a note** choose **Ask** (as described), **Automatic** (only when the date is certain, a day and an hour like "Monday 2:30pm") or **Off**.

## Pictures and files

- **Paste a picture** (**Ctrl+V**) with the mouse over a note: it joins that note's pictures. Pasted into the entry line or the dump bar, it comes in as a new line in the Inbox. A picture over 40 MB can't be kept: a message says so, and no line is made for it. **Ctrl+Z** takes back what you pasted, all at once.
- **Drop files** from File Explorer onto a note. Pictures join the note's pictures; other files become a line with a file card. **Ctrl+Z** takes back the whole drop. Click the card to open the file. Dobo never starts programs or scripts from a card: it shows them in their folder instead. When a file can't open (moved, deleted), the card says why.
- **A file on another computer** (a shared folder, a NAS): the first time, the card asks once for that computer, "Files on nas open from the network. Allow?" **Allow** opens it, and that computer's files open from then on; **Not now** leaves it. (Opening it sends your Windows sign-in to that computer: see [Privacy](privacy.md#files-on-another-computer).)
- **In a page's writing**, pictures and files work a little differently: they go where you drop or paste them, and Dobo keeps a copy of a file rather than a link. See [Writing in a note](writing.md#pictures).
- A note shows one picture large, with arrows when there are more. Double-click it for the viewer: **←** / **→** to browse, **Copy picture**, **Open in Photos**, **Remove** (a message offers **Undo**, and **Ctrl+Z** puts it back too). **Esc** closes.
- A picture whose file isn't in Dobo's own folders (from a backup that came without it, for example) isn't looked for anywhere else: Dobo never reaches out to another place on its own. A quiet picture icon stands in its place, and in the viewer **Copy picture** and **Open in Photos** are dimmed, their tip saying "This picture isn’t in Dobo’s folders". A picture whose file is gone or damaged gets the same icon and dimmed buttons, its tip saying "This picture can’t be read"; Dobo tries it again when you come back to its window, or after a restore.
