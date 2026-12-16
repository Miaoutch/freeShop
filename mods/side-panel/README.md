# Side Panel

A pane beside the chat in the Claude desktop app that shows, at a glance, how much room you have left and what Claude is doing:

- **Usage rings** (in the Usage card, folded at first): the 5-hour session, the weekly limit and the Fable weekly limit, each with its reset time, and a line saying which limit you will reach first at your current pace.
- **Context**: how full the chat's context window is, the files read into it, and the skills and connectors the chat used.
- **What the chat used**: tokens and cost so far, split by model (the lead and its helpers).
- **The plan**: the chat's task list as a progress bar, with a time estimate.
- **Helpers**: one live card per helper agent (subagent), with its model, what it is doing and how long it has run. Calls to other AIs made from the chat (ChatGPT helpers through ClaudeRipple, Gemini through the Antigravity CLI, Opera Neon) get a card named after them.
- **Outputs**: the files the chat wrote, each one click away from its folder.
- A **Compact** button that runs `/compact` when you press it.

Optional extras, all off until you turn them on (see Settings): ChatGPT and Gemini usage rings, time estimates by Claude, a move to Opus when the Fable limit is used up, a nudge to run your own `/handoff` command near a limit, and a `compact` tool Claude can call.

![Side Panel: Claude, ChatGPT and Gemini usage rings, the API credit, folded sections, and helper cards for Claude, ChatGPT and Gemini](preview.png)

## Install

```
/plugin marketplace add Miaoutch/freeShop
/plugin install side-panel@freeshop
```

## How to use it

Type `/side-panel` to open the pane. It also opens by itself on your first prompt of a session, or when Claude starts helper agents. Click a section's title to fold or unfold it; the pane remembers your choice during the session. The Usage card at the top starts folded, with your 5-hour and weekly use beside its title: click it to see the rings and totals. Click a file under Outputs or Context to show it in its folder (Explorer on Windows, your file manager on Linux).

## Settings

Open `/config` and look for Side Panel. Every setting is off by default.

| Setting | What it does |
| --- | --- |
| ChatGPT usage rings | Reads your ChatGPT usage from ClaudeRipple (a local proxy for ChatGPT models in Claude Code) running on this computer. |
| Gemini usage rings | Runs the Antigravity CLI (`agy`) to read your Gemini usage, and names Gemini calls on the helper cards. |
| Time estimates by Claude | Asks Claude for the minutes left on the task list. Off: a local formula is used. |
| Move to Opus when Fable is used up | Switches the chat to Opus with `/model` at the Fable weekly limit, and back after it resets. |
| Ask for /handoff near a limit | At 95% of a usage window, tells Claude to run your `/handoff` command. Only useful if you have one. |
| Let Claude compact the chat | Adds a `compact` tool Claude can call once the context is 90% full. |

**Claude API credit (optional).** To see the credit left on your Anthropic API organization, save an Admin API key in `~/.claude/mods-state/side-panel-admin-key.txt`. Without that file, nothing is sent. Your monthly credit, the day it renews and any workspace limits go in `~/.claude/mods-state/side-panel-api-credit-config.json`, for example `{ "credit_total_usd": 100, "credit_day": 1, "workspaces": [{ "name": "Default", "limit_usd": 50 }] }` (without it: $100 renewing on the 1st, no workspace rings).

## Permissions

This is an **extended** mod. Here is everything it does beyond drawing its pane.

- **Network**
  - `127.0.0.1:8791` (your own computer): only with "ChatGPT usage rings" on, it asks the local ClaudeRipple server for its status, every 30 seconds (every 10 seconds while a ChatGPT helper runs). Nothing leaves your computer.
  - `raw.githubusercontent.com`: only with the ChatGPT or Gemini rings on, it downloads the public LiteLLM model price list once a day to price ChatGPT and Gemini work. Nothing is sent.
  - `api.anthropic.com`: only if you saved an Admin API key (see above), it reads your organization's credit and usage every 15 minutes with that key. Nothing else is sent.
- **Programs and scripts**
  - `curl`: downloads the price list above when it is too big for the mod's own fetch.
  - `agy -p /usage` (the Antigravity CLI): only with "Gemini usage rings" on, every 2 minutes, to read your Gemini quota. It also lists running `agy` processes to follow Gemini calls: with PowerShell on Windows, with `ps -C agy` on Linux (only the `agy` processes, never the others). Outside Windows it looks for `agy` in the folders of your `PATH`, then in `/snap/bin` and `~/.local/bin`.
  - `findstr` and `cmd /c type` on Windows, `grep` and `cat` elsewhere: read the chat's own transcript files (below), which can be too big to read in one go.
  - `powershell` and `explorer.exe` on Windows, `gdbus` (the file manager's own D-Bus call) then `xdg-open` on Linux: only when you click a file in the pane, to show it in its folder.
- **AI calls**
  - With "Time estimates by Claude" on: a short question to the chat itself (`$.model.fork`), and if that gives no answer, one small call to Haiku. Both use your Claude plan. At most one every few minutes, only while a task list is in progress.
  - With "Let Claude compact the chat" on: Claude may call the `compact` tool; the chat is then compacted at the end of that turn (a compaction is a model call on your plan). Pressing the pane's Compact button also runs `/compact`, only when you press it.
  - With "Move to Opus when Fable is used up" or "Ask for /handoff near a limit" on, the mod runs `/model` and `/effort`, or sends a one-line note asking Claude to run `/handoff`. These change what your next turns cost.
- **MCP and tools**
  - In the desktop app it calls `ccd_session_mgmt` / `get_usage` (the app's own usage tool) to read your usage limits, about once a minute while a chat is open, less often if it fails.
  - It lists the session's tools (`$.tool.list`) to name the connectors the chat used.
- **Files it reads**
  - The chat's transcripts under `~/.claude/projects/` (or `CLAUDE_CONFIG_DIR`), to count tokens, cost and helpers.
  - `~/.claude/plugins/installed_plugins.json`, to find skills and plugins and to notice when a newer version of this mod is installed.
  - `~/.claude/mods/switches.json` (if present): `"side-panel": false` turns the mod off and `"side-panel:hidden": true` hides the pane.
  - `~/.claude/mods/.open-side-panel-<session>` (if present): another tool can touch this file to open the pane in that chat.
  - With Gemini on: the Antigravity CLI's logs and run folders under `~/.gemini/antigravity-cli/`, or `~/snap/antigravity-cli/common/.gemini/antigravity-cli/` when it is installed as a Linux snap.
  - In the desktop app: this chat's session card, beside the app or in its data folder (`APPDATA` on Windows, `~/.config/Claude` or `XDG_CONFIG_HOME` on Linux), to count the chat's earlier transcripts. When the card is not beside the app, it lists the folder names in that data folder to find the app's `Claude…` folders.
  - To show where a connector the chat used is set up: `.mcp.json` in the chat's folder, `~/.claude.json` and the desktop app's `claude_desktop_config.json` in that same data folder.
  - `~/.claude/api-agents_v1.json`, if another tool of yours writes it (helpers run on the Claude API).
  - With an Admin API key: the key file and `mods-state/side-panel-api-credit-config.json` (see above).
- **Files it writes**, all under `~/.claude/`: its log (`mods-logs/side-panel.log`); small JSON files in `mods-state/` whose names start with `side-panel-` (usage readings shared between your open chats, token counts kept so they are not recounted, Gemini and API readings, and the day's price list while it downloads, one file per chat, deleted once read); the chat's plan in `mods-state/plan-<session>.json`; and, only with an Admin API key, `api-credit_v1.json`. It also keeps a short history of its own time estimates in the mod's storage (`$.store`).
- **Environment variables it reads**: `HOME`, `USERPROFILE`, `APPDATA`, `XDG_CONFIG_HOME`, `PATH` (only to find `agy`, outside Windows), `CLAUDE_CONFIG_DIR`, `CLAUDE_CODE_ACCOUNT_UUID`, `CLAUDE_CODE_ORGANIZATION_UUID`, `CLAUDE_CODE_EXECPATH` and `CLAUDE_CODE_HOST_SESSION_ID`, to find your files and tell your accounts apart.

No telemetry: nothing is sent anywhere except what is listed above.

Works in: the desktop app, on Windows and Linux.

Author: [cyril12E](https://github.com/cyril12E). License: MIT.
