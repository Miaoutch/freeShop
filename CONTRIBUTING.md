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

- `.claude-plugin/plugin.json`: set `name` to the folder name (`ocean-theme`), write a one-line `description`, and put your GitHub username in `author`. Keep `"network": { "hosts": [] }` if your mod uses no internet; otherwise list every host it talks to (see [Extended mods](#extended-mods)).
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

A mod runs code inside other people's Claude Code sessions. freeShop accepts powerful mods, with one rule above all: **say what your mod does.**

### Sandboxed mods

A mod that only changes Claude Code itself (a theme, a pane, a command, a hook) is sandboxed. Nothing extra to do: keep `network.hosts` empty and describe what it touches in the README. If it uses `$.fs`, `$.tool.call` or `$.mcp.call`, say exactly what it reads, writes or calls.

### Extended mods

Your mod is extended if it does any of these: talks to the internet, runs a program or a script (`python`, `curl`, a `.py` or `.sh` file in the mod), calls an AI model (Claude, ChatGPT, Gemini…), bundles an MCP server, or has shell command hooks. That's fine. Three things to add:

1. **`plugin.json`**: list every host the mod talks to:
   ```json
   "network": { "hosts": ["api.openai.com", "generativelanguage.googleapis.com"] }
   ```
2. **`marketplace.json`**: add `"extended"` to the mod's `keywords`, so people see it in `/plugin`.
3. **The mod's README**: a `## Permissions` section that names each power and explains it: each host and what is sent there, each program or script and when it runs, each AI call, what it costs or which quota it uses, and any file it reads. For example:
   ```markdown
   ## Permissions

   - Network: asks api.openai.com for your remaining ChatGPT quota, using the key you put in `OPENAI_API_KEY`. Nothing else is sent.
   - Runs a program: `agy` (the Gemini CLI) when you click "Ask Gemini", with the text you selected.
   - AI calls: only when you click a button. Each call uses your own Gemini quota.
   ```

Mark it **Extended** in the README gallery's Permissions column.

### Never accepted, sandboxed or extended

- **hidden powers**: a power the code uses but the README doesn't mention, a host missing from `plugin.json`, or a network address built at run time;
- **unreadable code**: minified, obfuscated or encoded code, long encoded strings, `eval` or `new Function`, compiled files or archives. Scripts are fine as readable source;
- **secrets it doesn't need**: home folders, SSH keys, browser data, other projects' `.env` files, password stores. A mod may read a key only from a place the user sets up for it (an environment variable, a setting) and must say where;
- **data sent where the README doesn't say**: no telemetry, tracking or analytics;
- **silent spending**: AI calls or paid services only when the user triggers them or turns the feature on;
- **your personal data**: remove your name, e-mail, home folder paths and account ids from the code before you open the pull request. The check warns when it finds some.

When in doubt, open an issue first and ask. The full policy is in [SECURITY.md](SECURITY.md).

## What CI checks

`node scripts/validate.mjs` runs on every pull request. It checks that:

- `marketplace.json` and every `plugin.json` are valid JSON with the required fields;
- every folder in `mods/` is listed, with matching names, source path and version;
- every mod has a preview image under 5 MB and a README of 40 words or more;
- there is no binary, archive, minified line or long encoded string;
- `claude plugin validate` accepts the mod;
- every power found in the code (network, programs and scripts, AI calls, MCP server, shell hooks) is declared: the `extended` keyword, a `## Permissions` section that explains it, and every host listed in `plugin.json`;
- the code holds no personal data such as e-mails or home folder paths (a warning, so you can fix it);
- each mod's tests pass, if it has any.

A failing check prints exactly what to fix.

## What we review before merging

A maintainer reads every line of a new or updated mod. We check that:

1. the code does what the README says, and nothing else;
2. it follows the security rules above (CI catches a lot, but not everything), and an extended mod's Permissions section matches its code;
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
- [ ] `plugin.json` has `name`, `version`, `description`, `author` and `"network": { "hosts": [...] }` (empty, or every host the mod talks to)
- [ ] It is listed in `.claude-plugin/marketplace.json` and in the README gallery
- [ ] `preview.png` (or GIF) shows the mod working, with no private information
- [ ] The mod's README says what it does, how to use it and what it touches
- [ ] Extended mod: the `extended` keyword and a `## Permissions` section explaining each host, program and AI call
- [ ] It follows the security rules, and the code holds none of my personal data
- [ ] `node scripts/validate.mjs` passes locally

By contributing, you agree that your contribution is published under the [MIT license](LICENSE) and that you follow the [code of conduct](CODE_OF_CONDUCT.md).
