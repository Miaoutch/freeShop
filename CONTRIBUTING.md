# Contributing to freeShop

Thanks for helping! Adding a mod to freeShop takes about 10 minutes, and you can do all of it from the GitHub website if you like. Small contributions count just as much: a translation, a typo fix, a better screenshot.

## Add a mod, step by step

### 1. Fork and copy the template

Fork [Miaoutch/freeShop](https://github.com/Miaoutch/freeShop), clone your fork, and copy the template under a name of your choice:

```bash
git clone https://github.com/<you>/freeShop.git
cd freeShop
cp -r template/my-mod mods/ocean-theme
```

### 2. Make it yours

Edit three things in `mods/ocean-theme/`:

- `.claude-plugin/plugin.json`: set `name` to the folder name (`ocean-theme`), write a one-line `description`, and put your GitHub username in `author`. Keep `"network": { "hosts": [] }`.
- `hooks/register.ts`: your mod's code. The template is a working example (a `/hello` command and a toast).
- `README.md`: what it does, how to use it, what it touches.

**Let Claude Code write it with you.** Open Claude Code in the `mods/ocean-theme` folder and ask, for example: *"Turn this into a Claude Code mod that sets a calm ocean theme for light and dark mode."* Claude Code knows how mods work (themes, panes, status lines, slash commands, hooks) and can check its own work.

### 3. Try it locally

Load your mod in a session straight from its folder:

```bash
claude --plugin-dir mods/ocean-theme
```

Check it, then run the same checks as CI:

```bash
claude plugin validate mods/ocean-theme
claude plugin test mods/ocean-theme      # if your mod has *.test.ts files
node scripts/validate.mjs
```

### 4. Add a preview (required)

Every mod needs an image that shows it working, saved in the mod folder as `preview.png` (or `preview.gif`, `preview.jpg`, `preview.webp`), under 5 MB. A screenshot is fine; a short GIF is even better for panes and animations. Crop it to the part that matters and don't show private information (session titles, file names, emails).

### 5. List it in freeShop

Add an entry at the end of `plugins` in `.claude-plugin/marketplace.json`:

```json
{
  "name": "ocean-theme",
  "source": "./mods/ocean-theme",
  "description": "A calm ocean theme for light and dark mode.",
  "version": "0.1.0",
  "author": { "name": "<you>" },
  "category": "theme",
  "keywords": ["theme", "blue"]
}
```

Use one of these categories: `theme`, `pane`, `command`, `status-line`, `hook`, `productivity`, `fun`.

Then add a row for your mod to the **Gallery** table in `README.md`.

### 6. Open a pull request

Commit, push to your fork and open a pull request. The template asks for a preview and a short checklist. CI runs the checks below; a maintainer then reads the code (see [What we review](#what-we-review-before-merging)) and merges it, usually within a few days.

## Naming rules

- The folder name, `name` in `plugin.json` and `name` in `marketplace.json` are the same.
- Lowercase letters, digits and hyphens only: `ocean-theme`, `git-status-pane`, `focus-timer`.
- Say what the mod is, not who made it. Themes end in `-theme`.
- No names, logos or artwork of companies, games or films you don't own. Your own art and ideas only.
- Versions follow [semver](https://semver.org): start at `0.1.0`, and bump it in both `plugin.json` and `marketplace.json` when you update your mod.

## Security rules

A mod runs code inside other people's Claude Code sessions, so freeShop is strict. Your mod **must not**:

- **use the network**: no `$.http`, no URLs it fetches, no remote MCP servers. `network.hosts` stays an empty list;
- **start processes**: no `$.process`, no shell command hooks unless a maintainer agrees first in an issue;
- **reach files outside its scope**: a mod may only read or write files it clearly needs (its own files, or a folder of the project it documents in its README), never home folders, SSH keys, browser data, `.env` files or credentials;
- **hide what it does**: no minified, obfuscated or encoded code, no long base64 strings, no `eval` or `new Function`, no binaries or archives;
- **collect data**: no telemetry, tracking or analytics;
- **spend the user's money**: no `$.model` calls or anything else billed to the user.

If your mod uses `$.fs`, `$.tool.call` or `$.mcp.call`, the README must say exactly what it reads, writes or calls. When in doubt, open an issue first and ask. The full policy is in [SECURITY.md](SECURITY.md).

## What CI checks

`node scripts/validate.mjs` runs on every pull request. It checks that:

- `marketplace.json` and every `plugin.json` are valid JSON with the required fields;
- every folder in `mods/` is listed, with matching names, source path and version;
- every mod has a preview image under 5 MB and a README of 40 words or more;
- `network.hosts` is empty, and there is no `bin/` folder, binary or archive;
- `claude plugin validate` accepts the mod, and its code calls nothing on the forbidden list;
- each mod's tests pass, if it has any.

A failing check prints exactly what to fix.

## What we review before merging

A maintainer reads every line of a new or updated mod. We check that:

1. the code does what the README says, and nothing else;
2. it follows the security rules above (CI catches a lot, but not everything);
3. it is readable: plain, unminified code with no surprise dependencies;
4. the preview is real and shows the mod;
5. names and art are original.

We may ask for changes; that's normal and friendly. We may decline a mod that duplicates another one or that we can't review safely.

## Other ways to help

- Pick an issue labelled [good first issue](https://github.com/Miaoutch/freeShop/labels/good%20first%20issue).
- Translate the README (add `README.<lang>.md` and link it at the top of `README.md`).
- Report a bug with the **Bug report** issue form.
- Suggest a mod idea with the **Submit a mod** form, even if you won't build it yourself.

## Pull request checklist

- [ ] The mod lives in `mods/<name>/` and `<name>` is lowercase-kebab-case
- [ ] `plugin.json` has `name`, `version`, `description`, `author` and `"network": { "hosts": [] }`
- [ ] It is listed in `.claude-plugin/marketplace.json` and in the README gallery
- [ ] `preview.png` (or GIF) shows the mod working, with no private information
- [ ] The mod's README says what it does, how to use it and what it touches
- [ ] It follows the security rules
- [ ] `node scripts/validate.mjs` passes locally

By contributing, you agree that your contribution is published under the [MIT license](LICENSE) and that you follow the [code of conduct](CODE_OF_CONDUCT.md).
