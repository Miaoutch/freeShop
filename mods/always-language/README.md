# Always Language

Claude always answers you in the language you pick, French by default, even when you write to it in English or paste English text.

The mod adds one section to the end of Claude's system prompt: "Always answer the user in <language>". The same section says that code, identifiers, file names, shell commands, error messages and commit messages stay in their original language and are not translated.

## Commands

- `/lang` shows the language in force
- `/lang <language>` sets it, for example `/lang Spanish` (kept between sessions)
- `/lang off` switches the mod off
- `/lang default` goes back to the configured language

## Option

`language` (default `French`): the language used until you run `/lang`. Change it from the plugin's config screen.

## What it touches

Only the prompts you send (`prompt.submit`: it attaches one hidden line of context, never shown to you) and the mod's own `$.store`, which holds your `/lang` choice. No files, no network, no model calls.

## Limits

A `/lang` change applies from your next message. Prompts sent by other mods or by slash commands that do not go through `prompt.submit` carry no instruction. Claude follows the instruction as a strong preference, not a guarantee.

## Install

```
/plugin marketplace add Miaoutch/freeShop
/plugin install always-language@freeshop
```
