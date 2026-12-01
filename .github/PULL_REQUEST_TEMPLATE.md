## What does this pull request add?

<!-- One or two sentences. For a new mod: what it does and where it shows up (terminal, desktop app, both). -->

## Preview

<!-- Drag a screenshot or GIF of the mod working here. It must also be saved as mods/<name>/preview.png (or .gif). -->

## Checklist

- [ ] The mod lives in `mods/<name>/`, and `<name>` is lowercase-kebab-case
- [ ] `plugin.json` has `name`, `version`, `description`, `author` and `"network": { "hosts": [] }`
- [ ] It is listed in `.claude-plugin/marketplace.json` and in the README gallery
- [ ] `preview.png` (or GIF) shows the mod working, with no private information
- [ ] The mod's README says what it does, how to use it and what it touches
- [ ] It uses no network, starts no process, and only touches files it names in its README ([rules](../blob/main/SECURITY.md))
- [ ] `node scripts/validate.mjs` passes locally
- [ ] This is my own work (or properly credited), published under the MIT license

## Anything a reviewer should know?

<!-- Optional: calls to $.fs, $.tool.call or $.mcp.call and why, known limits, ideas for later. -->
