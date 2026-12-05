# Security policy

A freeShop mod runs code inside the Claude Code session of everyone who installs it. It sees what Claude Code shows it and acts with the user's rights. freeShop accepts powerful mods, and asks each one to say exactly what it does, so you can decide before you install it.

## Two kinds of mods

| | Sandboxed | Extended |
| --- | --- | --- |
| What it can do | Changes Claude Code itself: themes, panes, commands, hooks. No network, no programs, no AI calls. | What a sandboxed mod can do, plus one or more of: talking to the internet, running programs or scripts, calling an AI model, bundling an MCP server, shell command hooks. |
| How you can tell | No `extended` keyword | The `extended` keyword in `/plugin`, an **Extended** label in the gallery, and a **Permissions** section in its README |
| Review | Automatic checks, then a maintainer | The same, and the maintainer also checks every host, program and AI call against the README |

Both kinds are welcome. An extended mod asks for more trust, so it has to be clear about what it does with it.

## What an extended mod must declare

| Power | Where to declare it |
| --- | --- |
| Network | Every host in `plugin.json` under `"network": { "hosts": [...] }`. In the README: each host, what is sent there and why. |
| Programs and scripts | In the README: each program or script it runs (`python`, `curl`, a script in the mod folder), when, and what for. Scripts ship as readable source in the mod folder. |
| AI calls | In the README: which model or service, when it is called, and whether it costs the user money or uses their quota. |
| MCP server or shell hooks | In the README: what the server or each command does. |
| Files | In the README: every file or folder it reads or writes outside its own storage. |

The automatic check finds these powers in the code. It refuses a mod that uses one without declaring it, or that talks to a host missing from `plugin.json`.

## Never accepted

| Not allowed | Why |
| --- | --- |
| Undeclared powers, or a README that says less than the code does | You can't trust what you can't see. |
| Network addresses built at run time or hidden from review | Every host must be readable as plain text. |
| Obfuscated, minified or encoded code, `eval`, `new Function`, long encoded strings | It can't be reviewed. |
| Compiled files and archives (`.exe`, `.so`, `.pyc`, `.zip` and the like) | They can't be reviewed. Ship the source. |
| Reading secrets the mod doesn't need: SSH keys, browser data, other projects' `.env` files, password stores | Private data. A mod may read a key only from a place the user sets up for it, and must say where. |
| Sending data somewhere the README doesn't mention: telemetry, tracking, analytics | Privacy. |
| Spending money or quota without the user asking | A mod may call an AI when the user triggers it or turns the feature on, never silently in the background. |
| Weakening permissions or safety checks, approving prompts on the user's behalf | The user stays in control. |
| The author's personal data in the code: names, e-mails, home folder paths, account ids | It would be published to everyone. The check warns about it. |

## How mods are checked before merging

1. **Automatic checks** on every pull request (`scripts/validate.mjs` in GitHub Actions): manifest fields, no binaries or unreadable code, `claude plugin validate`, the powers found in the code compared with what the mod declares, every network host compared with `plugin.json`, and a scan for personal data.
2. **Human review**: a maintainer reads every changed line and checks that
   - the code does what the README says and nothing else;
   - every host, program, script and AI call is explained, and limited to what the feature needs;
   - nothing is sent anywhere the README doesn't mention, and no code is downloaded at run time;
   - an update to an existing mod doesn't add a new power without saying so in the pull request.
3. **Only maintainers merge.** Contributors never get write access to `main`, and every update to a mod goes through the same review.

Automatic checks and review lower the risk; they can't remove it. Read a mod's README, especially its Permissions section, before you install it, like any software.

## Reporting a vulnerability

If you find a mod that breaks these rules, or a problem in freeShop itself, **please don't open a public issue.** Use GitHub's private reporting instead: go to the repository's **Security** tab and click **Report a vulnerability**.

We aim to answer within 7 days. A mod with a confirmed problem is removed from `marketplace.json` right away, and its author is contacted. Users who installed it are told in the release notes and the README.

## Supported versions

Only the current `main` branch is supported. Run `/plugin marketplace update freeshop` to get fixes.
