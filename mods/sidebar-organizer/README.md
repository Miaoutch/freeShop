# Sidebar organizer `beta`

A pane for the Claude desktop app that helps you keep a long list of sessions tidy. It shows every session grouped by sidebar folder, and lets you:

- create, rename and delete sidebar folders, and fold or unfold each one;
- search sessions by title;
- select sessions one by one, all at once, or only those idle for more than 7 days;
- move the selection to a folder (or a new one), rename a single session, or archive the selection after a confirmation;
- delete the selection for good after a confirmation; the app then asks you to approve each batch of up to 25 sessions, and skips running, pinned or open sessions. Deleting removes the transcripts and cannot be undone, so use archive when you want a way back;
- press Escape to clear the selection, and again to close the pane.

![Sidebar organizer pane](preview.png)

## Install

```
/plugin marketplace add Miaoutch/freeShop
/plugin install sidebar-organizer@freeshop
```

Then type `/organizer` in a desktop app session to open the pane. It loads your sessions on opening; ↻ reloads them.

## What it touches

- It calls the desktop app's own sidebar and session tools (`ccd_sidebar` to list, create, rename and delete folders and move sessions; `ccd_session_mgmt` to list, rename, archive and delete sessions). Archiving is reversible from the app's archive; deleting is not, and the app asks you to approve it first.
- It uses no network, reads no files and starts no process.
- It only works in the Claude desktop app. In a terminal session the command opens nothing useful, because those tools are not there.

## Status

This is a beta: it works, but expect rough edges. With a long list of sessions, the app may refuse to send all 200 at once; the pane then loads the most recent ones that fit and says so above the list. Ideas and bug reports are welcome in the [issues](https://github.com/Miaoutch/freeShop/issues).

Author: [Miaoutch](https://github.com/Miaoutch). License: MIT.
