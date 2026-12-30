# freeShop — Community mods for Claude Code

[Lire en français](README.fr.md)

**freeShop** is a free, open collection of mods for [Claude Code](https://claude.com/claude-code): themes, panes, slash commands, status lines, hooks. Anyone can install them in two commands, and anyone can add their own with a pull request.

- **Free and open.** Every mod is MIT-licensed and its source is right here.
- **Clear about what each mod does.** Most mods are sandboxed. Mods that use the internet, run programs or call an AI are welcome too, but they're labelled **Extended** and must say what they do with it. Every mod is checked automatically and read by a maintainer before it is merged ([security policy](SECURITY.md)).
- **Made by the community.** Your first mod can be live in under 10 minutes. [Start here](CONTRIBUTING.md).

## Featured mod: Side Panel

<a href="mods/side-panel"><img src="mods/side-panel/preview.png" alt="Side Panel showing Claude, ChatGPT and Gemini usage rings and a live card per helper agent" width="240" align="right"></a>

[**Side Panel**](mods/side-panel), by [cyril12E](https://github.com/cyril12E), keeps a pane open beside the chat in the desktop app. It shows your Claude usage rings and which limit you will reach first, how full the context is, what the chat has cost so far, and a live card for each helper agent while it works. ChatGPT and Gemini usage rings are optional.

```
/plugin install side-panel@freeshop
```

Type `/side-panel` to open it. It is an extended mod, and its optional extras stay off until you turn them on. Its [Permissions section](mods/side-panel/README.md#permissions) lists everything it does.

<br clear="right">

## Install

In a Claude Code terminal session, add freeShop once, then install any mod by name:

```
/plugin marketplace add Miaoutch/freeShop
/plugin install side-panel@freeshop
/plugin install sidebar-organizer@freeshop
/plugin install secret-shield@freeshop
/plugin install always-language@freeshop
```

Answer `y` to add the source, then pick a scope (Enter keeps "user", so the mod loads in every session).

From a shell, the same two steps are `claude plugin marketplace add Miaoutch/freeShop` and `claude plugin install sidebar-organizer@freeshop`.

In the Claude desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace**, type `Miaoutch/freeShop`, and add the mod you want.

To get new mods and updates later: `/plugin marketplace update freeshop`.

## Gallery

| Mod | What it does | Works in | Permissions |
| --- | --- | --- | --- |
| [**side-panel**](mods/side-panel) `featured`<br><img src="mods/side-panel/preview.png" alt="Side Panel showing Claude, ChatGPT and Gemini usage rings and helper cards" width="200"> | A pane beside the chat: Claude usage rings and which limit comes first, the context, what the chat used, and a live card per helper agent. Optional ChatGPT and Gemini rings. Open it with `/side-panel`. By [cyril12E](https://github.com/cyril12E). | Desktop app | Extended |
| [**sidebar-organizer**](mods/sidebar-organizer) `beta`<br><img src="mods/sidebar-organizer/preview.png" alt="Sidebar organizer pane listing sessions grouped by folder" width="360"> | A pane to sort your sessions into sidebar folders, search them, and archive or delete old ones in bulk. Open it with `/organizer`. | Desktop app | Sandboxed |
| [**secret-shield**](mods/secret-shield)<br><img src="mods/secret-shield/preview.png" alt="Secret Shield refusing a Write that contains a GitHub token" width="360"> | Blocks Claude from writing API keys, tokens and private keys into files or shell commands. Nothing to set up. | Terminal and desktop app | Sandboxed |
| [**always-language**](mods/always-language)<br><img src="mods/always-language/preview.png" alt="Always Language: a question asked in English and answered in French, with the git command left as is" width="360"> | Makes Claude always answer in the language you pick, French by default, while code, identifiers and commit messages stay as they are. Change it with `/lang <language>`. | Terminal and desktop app | Sandboxed |
| **Your mod here** | A theme, a pane, a command, a sound, a panel that talks to other AIs… [Add it in 10 minutes](CONTRIBUTING.md). | | |

**Sandboxed** mods change only Claude Code itself. **Extended** mods also use the internet, run programs or call an AI: read their Permissions section before installing.

## Add your mod

1. Fork this repository.
2. Copy `template/my-mod` to `mods/<your-mod-name>` and make it yours (Claude Code can write it with you: just ask it to "make a Claude Code mod").
3. Add a `preview.png` (screenshot or GIF) and a short README.
4. List it in `.claude-plugin/marketplace.json` and open a pull request.

The full walkthrough, naming rules and checklist are in **[CONTRIBUTING.md](CONTRIBUTING.md)**. Looking for an idea? See the [good first issues](https://github.com/Miaoutch/freeShop/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

## How it works

freeShop is a regular Claude Code plugin source: `.claude-plugin/marketplace.json` lists every mod, and each mod lives in its own folder under `mods/`, with a `.claude-plugin/plugin.json` manifest and its code. Claude Code reads that file when you add freeShop, and installs a mod from its folder when you ask for it.

```
freeShop/
├── .claude-plugin/marketplace.json   the list of mods
├── mods/
│   └── sidebar-organizer/            one folder per mod
│       ├── .claude-plugin/plugin.json
│       ├── hooks/                    the mod's code
│       ├── preview.png
│       └── README.md
├── template/my-mod/                  copy this to start a mod
└── scripts/validate.mjs              the checks CI runs on every pull request
```

## Safety

A mod runs code inside your Claude Code session. A freeShop mod may use the internet, run programs or call an AI only if it declares it: every host is listed in its `plugin.json`, and its README explains what it sends, runs and calls. Hidden powers, obfuscated code, binaries and silent spending are never accepted. Read the [security policy](SECURITY.md) for the full rules and to report a problem privately.

## License

[MIT](LICENSE). Each mod is published under the same license by its author.

freeShop is a community project and is not affiliated with or endorsed by Anthropic.
