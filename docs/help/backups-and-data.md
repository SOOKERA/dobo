# Backups and your data

Your notes live on your PC, in one folder, and Dobo backs them up every day. No account, nothing to sign in to.

## Where your notes are

**Settings › Updates and about** shows which Dobo you have, and where its notes are:

- **Installed** (with Dobo-Setup.exe): "Installed on this computer. Updating or reinstalling keeps your notes." The notes are in your Windows user folder, `%APPDATA%\com.sookera.ztodo`.
- **Portable** (Dobo.exe on its own): "Portable: your notes stay in the data folder next to Dobo.exe, with your pictures and backups unless you chose another folder for them. Move or copy the whole folder." A portable Dobo uses `%APPDATA%\com.sookera.ztodo` instead when notes from an installed Dobo are already there and its `data` folder has none yet. When its own folder can't be written to (in Program Files, on a read-only drive), it asks first: see [Installing and updating](install-and-update.md#dobo-portable).

**Settings › Your notes › Data folder** shows the folder itself; **Open folder** opens it in File Explorer. Inside are your notes, the pictures you added (to notes and to [walls](the-wall.md)), the link cards' pictures, your background picture and, unless you chose another folder, your backups. The `pictures\thumbs` folder holds smaller copies of your pictures, which the board and the Wall show so they open quickly; Dobo makes them again whenever they are missing. A picture taken off a wall stays in the folder while **Undo** can still bring it back; one still on a wall or in a note is never cleaned away. The `page-pictures` folder holds the pictures and files in your [pages](writing.md), and `search.sqlite` the search index of your writing (Dobo makes it again whenever it's missing). The pictures and files can live in another folder: see [Pictures and files](#pictures-and-files).

## Pictures and files

Pictures and files can take a lot of room, much more than your notes' words. **Settings › Your notes › Pictures and files** keeps them all in one folder: the pictures in your notes and on your walls, the pictures and files in your [pages](writing.md), your background pictures and the link cards' pictures. At first it's the data folder, as before.

- **Choose…** picks another folder, on a bigger drive say. Dobo makes a `Dobo` folder of its own inside it and keeps everything there, so nothing else in the folder you picked is ever touched; Settings shows the folder as you picked it. Before anything moves, Dobo says how much will move and how much room there is ("Move 3.2 GB to D:\Files?", "D: has 412 GB free. You can keep working while it moves."), with **Move** to go ahead.
- **Refused before anything moves**: a drive without enough room ("Not enough room there."), a folder Dobo can't write in, a folder inside Dobo's own data, a folder whose `Dobo` folder already holds things Dobo didn't put there, or belongs to another Dobo with other notes, a move already under way (or one that stopped and waits), and a move while the folder they're in now isn't connected (connect it first).
- **While it moves**, you keep working, and Settings shows how far it's got. Each file is copied, checked in its new place, and only then removed from the old one. Quitting is safe: it carries on at the next start.
- **Your notes stay put.** The notes file holds only words, so it's small, and it stays in the data folder, where it's safest. So do the backups (unless you chose another folder for them) and the search index.
- **When the drive isn't there** (a USB drive unplugged, say), Dobo still opens, and says so: "D: isn’t connected. Pictures and files there show again when it’s back. New ones wait on this PC and move over then." Nothing in that folder is cleaned away while it's gone, and nothing is lost. A folder that takes its time to answer (on a network, say) never holds Dobo's start: your board shows at once, and those pictures as soon as it answers.
- **A drive that isn't the right one**: Dobo's `Dobo` folder carries a small mark of its own, so another drive under the same letter, or a `Dobo` folder deleted by hand, is never taken for it. If that mark is lost or damaged, Dobo makes it again when it finds your notes' pictures and files there. Otherwise Settings says so ("E:\ is connected, but the Dobo folder in it isn’t this Dobo’s…") and treats it as a drive that isn't there: nothing on it is touched, and new pictures and files wait on this PC ("Waiting on this PC: 3").
- **Only what nobody else can need**: in a folder you chose, Dobo only removes a picture or a file when it's certain: it put it there itself, your notes don't use it any more, and that folder has never served another Dobo. Anything else in there stays, for as long as you leave it.
- **Two Dobos, one folder**: copy a Dobo's data folder (a portable one kept twice, or put on a second PC), and both use the same folder for their pictures and files. Each shows its own and adds to them, and from then on neither ever removes anything there, so neither can lose what the other still uses. When one of them goes elsewhere (**Back to the default folder**, or another folder), the ones its notes use are copied ("Copy 3.2 GB to D:\Files?"), and the folder keeps them all. A Dobo you moved to another drive or another PC counts as a second one, as Dobo can't tell it from a copy; one you only renamed or moved on the same drive doesn't.
- **Forget that folder**, under those lines, is for a drive that won't come back: Dobo goes back to the default folder and keeps what waits on this PC. Nothing comes from that folder, so the pictures and files left there show as missing. Should it come back one day, choose it again with **Choose…** and Dobo finds them, whatever else is in that folder.
- **If a move stops**: a drive unplugged while it moves loses nothing and switches nothing. The move waits ("The move to D:\Files waits for a drive that isn’t connected. It carries on by itself once it’s back.") and carries on by itself once the drive is back. A move that fails (a file that can't be read, a drive that filled up) says why, with **Try again** and **Cancel**: **Cancel** gives it up, and your pictures and files stay where they were. A move waiting for a drive can always be given up with **Cancel**, in case that drive never comes back: nothing is removed, your pictures and files stay where your notes find them, and you can choose another folder. Once your notes already use the new folder and both folders are there, a move can only be finished, with **Try again**.
- **Back to the default folder** moves them all back into the data folder, the same careful way.

Backups still hold every picture and file, wherever the folder is, except one made while Dobo can't reach it (see below). Uninstalling with **Also delete my notes** removes the files Dobo put in its `Dobo` folder, then that folder once it's empty; the folder you picked, and everything else in it, stay. If its drive isn't connected then, or if another Dobo may use those files too, the `Dobo` folder stays there, and the uninstaller says so: delete it yourself, unless another Dobo uses it.

An older Dobo looks for pictures only in its data folder. Before going back to one, choose **Back to the default folder** and let the move finish.

## Daily backups

**Settings › Your notes › Backups**:

- **Back up every day** (on at first): a copy of your notes and pictures, once a day, with your walls (where each note sits on them, their pictures and the strokes drawn on them, words, zones and threads) and your pages (their writing, pictures and files, their links, what each note is and its details, lists and calculations). The last 14 are kept. (The smaller copies in `pictures\thumbs` aren't in backups, nor is the search index: after a restore, Dobo makes them again, a few at a time.) A backup made while Dobo can't reach the folder you chose for pictures and files (its drive isn't connected, say) holds only those on this PC, and says so in the list: "without some pictures and files (Dobo couldn’t reach them)". Until it can again, Dobo keeps the newest backup of each kind that holds them all, on top of the usual count.
- **Folder**: where the backups go. At first, a `backups` folder inside the data folder, and a quiet line under it says so (as it does for any folder on the same drive or network share as your notes): "Kept with your notes, on the same drive. A folder on another drive keeps them safe if this one fails." **Choose…** picks another one (a synced or external drive, say); **Default** goes back. Uninstalling Dobo doesn't remove a folder you chose: it's yours, delete it yourself if you want.
- **Back up now** makes one right away.
- **Your backups** holds the list, folded under one row with how many there are and the newest one's date: click it to open or close it. Inside, they're by kind, newest first, each with its date and size. A backup made before an update that couldn't go into the folder you chose (see [Install and update](install-and-update.md)) is listed too, "in the data folder".

Each kind keeps its own last few, so making backups by hand never pushes the daily ones out:

| Kind | Made | Kept |
|---|---|---|
| **Daily** | once a day | the last 14 |
| **By hand** | with **Back up now** | the last 10 |
| **Before a restore** | by **Restore…**, of the notes you had | the last 5 |
| **Before an update** | after each update, before the new version adds anything to your notes ("For Dobo 1.1.0", with the version's number) | the last 3 |

A backups folder outside the data folder is safer: it stays even if the data folder is deleted, or the drive fails.

## Restore a backup

Open **Your backups**, click **Restore…** next to one, then **Restore this** (or **Keep mine** to change your mind). Before restoring, Dobo backs up the notes you have now, so nothing is lost: "Restored. Your notes from before are kept as a backup too."

The backup brings back its notes, pictures, walls, pages and settings, with their links, details, lists and calculations (the calculations' results are worked out again as it comes back), not its days: an evening's look back you already closed stays closed, and **Tidy** doesn't ring again for today. Neither does it bring back the computers you allowed file cards to open from (see [Tasks and ideas](tasks-and-ideas.md#pictures-and-files)), nor its backups folder (a backup from another PC keeps this one's), nor what it said about backups in its time.

Nothing goes for good because of a restore. What waits in the backup's Trash comes back with 7 days left at least, even if its 30 days were nearly up then, so there's time to **Put back** what you still want.

A page open when you restore is saved first, so what you wrote goes into the "Before a restore" backup; then the page closes. A backup made before pages existed brings back notes with no writing. If you type while a restore runs, what you typed goes into the "Before a restore" backup too. Should that backup's drive be gone just then, Settings › Your notes › Backups says where those changes are kept.

## Going back to an older Dobo

Dobo 1.7.0 adds to your notes file what pages, links, details, lists and calculations need. Dobo 1.5.3 to 1.6.1 still open that file, and damage nothing in it. They just don't show what came after them: the writing in your pages, the links, what each note is and its details, the lists and the calculations, a board's own page, and, before 1.6.0, a card's colour. It all stays in the file as it is.

There, a note waiting in the Inbox shows on the main board, and a note that is also a board shows on its board, both as plain notes. A board you archived or deleted is hidden; its notes are in that Dobo's Archive or Trash.

Come back to this version and it's all there again, with what you changed in the meantime: a waiting note you put on a board there stays on that board, say.

Before going back, click **Back up now** in this version: an older Dobo's backups don't hold your pages' pictures and files. If you chose a folder for pictures and files, go back to the default one first too (see [Pictures and files](#pictures-and-files)).

A note with writing or details that you delete for good there comes back in this version's Trash at its next start, with its writing and details; its tasks and ideas are lost (see [Archive and Trash](archive.md#going-back-to-an-older-dobo)). Three things can't be kept, because the older Dobos themselves do them:

- **A waiting note** deleted for good in a Dobo from 1.5.4 to 1.6.1 comes back in the Trash too, but **Put back** puts it on the main board, not in the Inbox: those versions forget that it was waiting.
- **A board left in the Trash for 30 days** while you use one of those is gone for good at this version's next start. The notes on it that hold writing or details wait in the Trash 30 more days.
- **A note that holds no writing and no details**, deleted for good there, is gone, as it would be here. A detail of another note that named it (a Client on a Project, say) no longer names anything.

Walls are new in Dobo 1.5. Going back to a Dobo from before them, the walls aren't shown, and pictures that are only on a wall (in no note) can be cleaned away by it: put them in a note first, or click **Back up now** before going back (that backup keeps them). Notes moved to another board while on the older Dobo may still show on their old board's Wall as visitors: **Take off this wall** takes them off. Notes in the Trash show in the Archive of a Dobo older than 1.5.4: restored there, they're back on their board when you return; deleted there, they're gone.

## If your notes don't open

Rarely, the notes file can't be opened when Dobo starts: a disk error damaged it, another program holds it, or it can't be written. Dobo then shows a calm screen saying what happened, instead of not starting:

- **Your notes file is damaged.** Nothing is renamed until you choose. Dobo first tries a repair: when everything it can still read goes into a new file, **Use the repaired notes** comes first, with how many notes and lines it holds (a repair may miss some, so compare it with the backup's). Then **Try again** reads the file again (a drive that answered badly once may read it whole now), **Put back the newest backup** (its date and how many notes and lines it holds are shown: the newest one that is whole), or **Start with an empty board** (your settings come along when they can still be read). Each of these first puts the damaged file aside, as it was, as `broken-<date>.sqlite` in the data folder: nothing is deleted, and the pictures it names are kept while it's there. If the choice can't be done, the file goes back in its place. **Quit Dobo** leaves it all as it is, and the screen comes back at the next start.
- **Your notes can be put back**: an earlier start put your notes aside because they couldn't be read, and they read whole now. **Put my notes back** carries on where you left off.
- **Another program is using your notes** (often an antivirus, a sync or a backup tool): nothing is renamed. Wait a moment, then **Try again**.
- **Your notes can't be saved**: Windows lets Dobo read the file but not change it (the file or its folder is read-only). Untick **Read-only** in the file's Properties, then **Try again**.
- **Your notes didn't open**, for another reason: **Try again** first; then you can put back the newest backup or start with an empty board, and the file is put aside either way (and back in its place if that can't be done).
- **The board couldn't start**: what you chose worked, but the board didn't come in. **Try again**; if it still doesn't start, quit Dobo and open it again. Your notes are kept as they are.

A single damaged value in your notes (letters where a date goes, say) never keeps the board from opening: Dobo puts it right when it starts and leaves everything else as it was. A whole copy of the file as it was is made first, in the data folder: `ztodo-before-mending-<date>.sqlite`. If there's no room for that copy, Dobo changes nothing in your notes and shows what it can read, until the next start.

**Open the data folder** shows the folder in File Explorer. **Up** / **Down** move between the choices, **Enter** picks one.

## Move your notes to another PC

1. On the old PC, click **Back up now**, then copy the backups folder (or just the newest backup inside it) to a USB stick or a shared drive.
2. On the new PC, install Dobo, open **Settings › Your notes › Backups › Folder › Choose…** and pick the folder you copied.
3. Click **Restore…** next to the backup, then **Restore this**. Your notes and pictures come back as they were.

A portable Dobo is simpler: copy its whole folder, `Dobo.exe` and `data` together. If you chose another folder for pictures and files, choose **Back to the default folder** first, so they're all in `data` too. (If you forgot, both Dobos keep using that folder: see [Pictures and files](#pictures-and-files).)

Your look (themes, styles, mixes, colours) can also travel on its own as a `.ztheme` file: see [Style and themes](style-and-themes.md#share-a-look-or-take-it-to-another-pc).

## Save your notes as Markdown

Markdown files are plain text that many other apps open: a notes app, a text editor. Once you've written a first page, Dobo can save your notes that way, all of them or one page.

**Settings › Your notes › Save everything as Markdown**, under **On this computer**: "Your notes as plain files other apps can open, their pictures beside them, in a new folder. It isn’t a backup." **Save…** asks where, and makes a new folder there, named with the day's date ("Dobo 2026-12-21"):

- **Work** and **Personal**, and in each your folders and boards as the tree has them, each note a file in its board's folder (the main board's notes beside the folders). A board's own page is in its folder, under its name. An **Inbox** folder holds the notes waiting there, and an **Archive** folder what you archived.
- **Pictures and files**, at the top: each picture and file once, under its own name, the notes pointing to it.
- Each file starts with the note's name, what it is and its details, then its tasks and ideas (with their steps, times and repeats), its pictures and its writing. A link to another page goes to that page's file.
- Each list is a CSV file beside its page, which a spreadsheet opens: it holds what the list shows, the same lines in the same order, under the same heads, with its filters (**Where** only if the list shows it). Numbers are written with a point and columns are split by commas, in French too, so Excel set to French may ask how to open it. A text that starts with = + - or @ gets a ' before it, so a spreadsheet doesn't take it for a formula.

The Trash isn't in it, nor are colours. A picture or file that isn't there just then (its drive unplugged) is said in its place, and Dobo tells you how many. If your last words aren't saved yet, it waits: "Your last words aren’t saved yet, so they wouldn’t be in it. Try again in a moment."

It never writes over anything: a name already taken gets "(2)". If it stops half way (a drive that fills up, say), it removes what it made, and only that.

**One page**: on the page, **⋯** › **Save as Markdown…** saves it alone, as one file where you choose, its pictures and files in a folder beside it ("Dune (files)") and its lists as CSV files. Links to other pages are just their names there, since those pages aren't with it.

A Markdown copy isn't a backup: Dobo can't read it back in. To keep your notes safe, or move them to another PC, use [backups](#daily-backups).

## Windows Sticky Notes

On the first start, if Windows Sticky Notes has notes, the welcome window asks: "Bring in your 4 Windows Sticky Notes?" Nothing comes in until you click **Import**. **Not now** leaves them where they are, and Dobo doesn't ask again. Either way, you can bring them in any time from **Settings › Your notes › Bring in the notes from Windows Sticky Notes** (**Import**). Dobo reads Sticky Notes' database on this PC, from a copy: your Sticky Notes are never changed, and nothing leaves your PC. Notes already on the board aren't added twice.
