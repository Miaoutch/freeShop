## What does this pull request add?

<!-- One or two sentences. For a new mod: what it does and where it shows up (terminal, desktop app, both). -->

## Preview

<!-- Drag a screenshot or GIF of the mod working here. It must also be saved as mods/<name>/preview.png (or .gif). -->

## Checklist

- [ ] The mod lives in `mods/<name>/`, and `<name>` is lowercase-kebab-case
- [ ] `plugin.json` has `name`, `version`, `description`, `author` and `"network": { "hosts": [...] }` (empty, or every host the mod talks to)
- [ ] It is listed in `.claude-plugin/marketplace.json` and in the README gallery
- [ ] `preview.png` (or GIF) shows the mod working, with no private information
- [ ] The mod's README says what it does, how to use it and what it touches
- [ ] Sandboxed: it uses no network, runs no program and calls no AI. **Or** extended: it has the `extended` keyword and a `## Permissions` section that explains every host, program, script and AI call ([rules](../blob/main/SECURITY.md))
- [ ] The code holds none of my personal data (name, e-mail, home folder paths, account ids)
- [ ] `node scripts/validate.mjs` passes locally
- [ ] This is my own work (or properly credited), published under the MIT license

## Anything a reviewer should know?

<!-- Optional: calls to $.fs, $.tool.call or $.mcp.call and why, hosts, programs or AI calls an extended mod uses, known limits, ideas for later. -->
