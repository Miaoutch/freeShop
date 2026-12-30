# Sidebar organizer `beta`

A pane for the Claude desktop app that helps you keep a long list of sessions tidy. It shows every session grouped by sidebar folder, and the sessions in no folder grouped by project (the folder they run in, as the sidebar's project grouping does). It lets you:

- create, rename and delete sidebar folders, and fold or unfold each one, or all of them at once (⊟ ⊞);
- put the groups in the order you like: click a group's row to select it, then move it with ⤒ ▲ ▼ or the keys t (top), h (up) and b (down). The order is kept for later sessions. It only applies to the pane: the app's sidebar keeps its own order;
- search sessions by title, folder name or project name;
- select sessions one by one, all at once, or only those idle for more than a number of days you choose (7 at first; the number is kept for later sessions);
- move the selection to a folder (or a new one), rename a single session, or archive the selection after a confirmation;
- delete the selection for good after a confirmation; the app then asks you to approve each batch of up to 25 sessions. Running and pinned sessions are skipped, and so are open ones. Deleting removes the transcripts and cannot be undone, so use archive when you want a way back;
- press Escape to let go of a selected group, then to clear the selected sessions, then to close the pane.

![Sidebar organizer pane](preview.png)

## Install

```
/plugin marketplace add Miaoutch/freeShop
/plugin install sidebar-organizer@freeshop
```

Then type `/organizer` in a desktop app session to open the pane. It loads your sessions on opening; ↻ reloads them.

## What it touches

- It calls the desktop app's own sidebar and session tools (`ccd_sidebar` to list, create, rename and delete folders and move sessions; `ccd_session_mgmt` to list, rename, archive and delete sessions). Archiving is reversible from the app's archive; deleting is not, and the app asks you to approve it first.
- It keeps one value in the mod's own Claude Code storage (`$.store`): the order you gave the groups, a list of folder ids and project names. Nothing else is saved.
- It uses no network, reads no files and starts no process.
- It only works in the Claude desktop app. In a terminal session the command opens nothing useful, because those tools are not there.

## Status

This is a beta: it works, but expect rough edges. With a long list of sessions, the app may refuse to send all 200 at once; the pane then loads the most recent ones that fit and says so above the list. Ideas and bug reports are welcome in the [issues](https://github.com/Miaoutch/freeShop/issues).

Author: [Miaoutch](https://github.com/Miaoutch). License: MIT.
