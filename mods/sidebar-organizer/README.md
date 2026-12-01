# Sidebar organizer `beta`

A pane for the Claude desktop app that helps you keep a long list of sessions tidy. It shows every session grouped by sidebar folder, and lets you:

- create, rename and delete sidebar folders;
- search sessions by title;
- select sessions one by one, by folder, all at once, or "idle for 7 days";
- move the selection to a folder, or archive it in one click.

![Sidebar organizer pane](preview.png)

## Install

```
/plugin marketplace add Miaoutch/freeShop
/plugin install sidebar-organizer@freeshop
```

Then type `/organizer` in a desktop app session to open the pane, and press **Refresh**.

## What it touches

- It calls the desktop app's own sidebar and session tools (`ccd_sidebar` to list, create, rename and delete folders and move sessions; `ccd_session_mgmt` to list and archive sessions). Archiving is reversible from the app's archive.
- It uses no network, reads no files and starts no process.
- It only works in the Claude desktop app. In a terminal session the command opens nothing useful, because those tools are not there.

## Status

This is a beta: it works, but expect rough edges. Ideas and bug reports are welcome in the [issues](https://github.com/Miaoutch/freeShop/issues).

Author: [Miaoutch](https://github.com/Miaoutch). License: MIT.
