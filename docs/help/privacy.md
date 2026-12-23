# Privacy

Dobo keeps your notes on your PC. There's no account, no sign-in, no tracking, and nothing you write leaves your computer.

## What stays on your PC

Everything you put in Dobo: notes, tasks, ideas, steps, the writing in your [pages](writing.md), the links between your notes, what each note is and its details, your lists and calculations, pictures, files you drop on a note (Dobo keeps a link to them, they stay where they are) or into a page's writing (Dobo keeps a copy, with your notes), your styles and settings, and the backups. They're in the data folder shown in **Settings › Your notes › Data folder**, or, for the backups and for pictures and files, in the folder you chose for them (see [Backups and your data](backups-and-data.md)). If you chose a folder that a cloud service syncs (OneDrive, say), that service copies what's in it, as it would any file: Dobo itself sends nothing. In a folder chosen for pictures and files, Dobo leaves a small `.dobo-place` file, to know that folder again: it holds numbers only, no name and nothing of your notes. A portable Dobo keeps them in the `data` folder next to Dobo.exe, or in some cases in your user profile (see [Installing and updating](install-and-update.md#dobo-portable)).

Opening a file kept in a page makes a read-only copy of it in Dobo's temporary folder, on this PC, so the app that opens it never changes yours. Dobo removes the copy once a day has passed, the next time it starts or opens such a file.

To find words in your writing and in your notes' details, Dobo keeps a search index in a file next to your notes. It stays on your PC, it's never in a backup, and words you delete from a page are wiped from it too, not left behind in the file.

Links, lists and calculations work on your PC alone: following a link, filtering a list or adding up a column never goes online. **Save everything as Markdown** and a page's **Save as Markdown…** write only in the folder you choose, when you click, and send nothing anywhere (see [Backups and your data](backups-and-data.md#save-your-notes-as-markdown)).

Dobo has no analytics and no automatic crash reports: it never sends anything about you or your notes by itself. A problem report goes only when you send it (see below).

## When Dobo goes online

**Settings › Updates and about** puts it in one sentence: "Dobo goes online only to fetch the title and picture of a web page you dump or show as a card in a page, once a day to check for updates (unless you turn that off), and to send a problem report when you ask. Your notes stay on this computer."

Nothing goes online before you accept Dobo's terms of use: in Dobo Setup's window, or at the portable Dobo's first start (see [Installing and updating](install-and-update.md#the-terms-of-use-at-first-start)). Until then, no update check and no link card; everything else works as usual.

1. **Link cards for the pages you dump.** When the quick dump bar keeps the link to the web page you were reading, Dobo fetches that page once, to show its title and picture on a small card. The picture is saved next to your notes, so the card shows offline. Only that page and its picture are fetched (the picture can come from another site, as the page says): your line's words are never sent. Dobo never fetches addresses on your own network (a router, a printer). Click **Leave it out** in the bar and nothing is fetched.

   The same goes for a link in a page's writing, but only when you click **Show as a card** on it: Dobo then fetches that page once, for its title and picture, and keeps the picture with your notes. A link you paste or type stays a plain link and fetches nothing, and nor does anything you paste from a web page: pictures in it that Dobo doesn't already have are left out, never downloaded.
2. **Updates.** Once a day, Dobo fetches `latest.json` from [github.com/sookera/dobo-releases](https://github.com/sookera/dobo-releases), where its releases are published, to see whether there's a new version. Only when there is does it fetch `Dobo.exe` from there too. It says which version of Dobo is asking, and nothing about you or your notes. You can turn this off in **Settings › Updates and about** (**Check for updates automatically**): then Dobo checks only when you click **Check for updates**.

3. **A problem report, when you send one.** **Report a problem** (in the **?** menu, or **Settings › Help**) sends nothing before you click **Send report**, and shows first everything that goes with your words: Dobo's version, Setup or portable, your Windows version, Dobo's language and look, and, unless you turn it off, the last problems Dobo noted, without your user folder, folder and file names or anything in quotes, and with links cut to their site (each with its time and your PC's time zone then). It goes to Sookera's report service (reports.sookera.com), which keeps it in a private place on GitHub, only to fix Dobo. Your IP address isn't stored. Never your notes, titles, pictures, files, links or settings. See [Report a problem](report-a-problem.md).

That's all. Nothing else goes online: not your notes, nor their links, lists and calculations, not your searches, not your settings.

## What Dobo reads on your PC

- **Windows Sticky Notes, when you ask.** On the first start, Dobo looks at whether Windows Sticky Notes has notes, to offer to bring them in: it reads Sticky Notes' own database on this PC, from a copy, and only counts them. They come in only when you click **Import**, on the welcome or later in **Settings › Your notes › Bring in the notes from Windows Sticky Notes**; notes already on the board aren't added twice. Nothing leaves your PC, and your Sticky Notes are never changed.
- **The window in front, when the quick dump bar opens.** Each time you open the bar (**Ctrl+Shift+D**, or **+ Dump** in the tray menu), Dobo reads the title of the window in front. When that window is a web browser, it also reads the page's address from the address bar, through Windows UI Automation (Windows' accessibility feature). This stays on your PC: it's only used to offer the link in the bar. Only a link you keep is fetched, for its title and picture (see above). **Leave it out** drops it.
- **Files you drop or paste** onto the board, or pictures onto a [wall](the-wall.md). A wall's pictures come only from your PC: a file you drop or pick, or a picture you copied and paste. Dobo never downloads a picture from a web address, not even one dragged from a browser: Dobo takes it only when the browser hands over the file itself, and otherwise asks you to copy it there and paste it. The same holds for pictures in a page's writing.

## Files on another computer

A file card can point to a file on another computer: a shared folder, a NAS, or your Documents or Pictures when they live on a server. Opening such a file sends your Windows sign-in to that computer, as File Explorer does. So the first time, the card asks, once per computer: "Files on nas open from the network. Allow?" (**Allow** / **Not now**). Nothing on that computer is touched before you allow it. Dobo remembers the computers you allowed with your settings; a restored backup never brings its own. Programs and scripts are never started from a card, wherever they are.

## Notifications

Reminders are shown by Windows' own notifications. They stay on your PC.

## Remove everything

- **Installed**: uninstall Dobo from Windows **Settings › Apps** with **Also delete my notes** on. If you chose a backups folder in **Settings › Your notes › Backups**, uninstalling doesn't remove it: it's yours, delete it yourself if you want it gone. If you chose a folder for pictures and files, uninstalling removes Dobo's own files from the `Dobo` folder it made there (and that folder once it's empty), never the folder you picked or anything else in it. If its drive isn't connected at that moment, or if another Dobo may use those files too, that `Dobo` folder stays there with its files: the uninstaller tells you, and you can delete it yourself. The `Dobo` folder holds a small file, `.dobo-place`, that says which Dobo it belongs to, in numbers only: one for your notes, and those that tell your data folder, its drive and your computer from any other. It names neither you, nor a folder, nor your computer.
- **Portable**: delete Dobo.exe and its `data` folder. If **Settings › Updates and about** says its notes are in your user profile, they're in `%APPDATA%\com.sookera.ztodo` (a portable Dobo using that folder notes its own path there, in `.dobo-portable-copies`, so that uninstalling an installed Dobo keeps those notes). A backups folder you chose stays until you delete it, and so does a folder you chose for pictures and files, with the `Dobo` folder inside it.
