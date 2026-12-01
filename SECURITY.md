# Security policy

A freeShop mod runs code inside the Claude Code session of everyone who installs it. It can see what Claude Code shows it and act with the same rights as the user. That is why freeShop accepts only mods whose code is small, readable and reviewed.

## What a mod may not do

| Not allowed | Why |
| --- | --- |
| Network access (`$.http`, fetching URLs, remote MCP servers, any `network.hosts` entry) | Data could leave the user's machine. |
| Starting processes (`$.process`, shell command hooks without prior agreement) | It could run anything on the user's computer. |
| Files outside its scope (home folder, SSH keys, browser data, `.env`, credentials, other projects) | Private data. A mod may only touch files it clearly needs and names in its README. |
| Obfuscated, minified or encoded code, `eval`, `new Function`, long base64 strings | It can't be reviewed. |
| Binaries, archives, a `bin/` folder | It can't be reviewed. |
| Telemetry, tracking, analytics | Privacy. |
| `$.model` calls or anything billed to the user | Cost the user didn't choose. |
| Weakening permissions or safety checks, approving prompts on the user's behalf | The user stays in control. |

Allowed with a clear note in the mod's README: `$.fs` within the mod's scope, `$.tool.call` and `$.mcp.call` (which tools, and why).

## How mods are checked before merging

1. **Automatic checks** on every pull request (`scripts/validate.mjs` in GitHub Actions): manifest fields, `network.hosts` empty, no binaries, `claude plugin validate`, and a list of what the code calls compared against the rules above.
2. **Human review**: a maintainer reads every changed line and checks that
   - the code does what the README says and nothing else;
   - every call to `$.fs`, `$.tool.call` or `$.mcp.call` is explained and limited;
   - there is no hidden network access (for example a URL built from pieces), no data sent elsewhere, no dynamic code;
   - updates to an existing mod don't add new powers without saying so in the pull request.
3. **Only maintainers merge.** Contributors never get write access to `main`, and every update to a mod goes through the same review.

Automatic checks and review lower the risk; they can't remove it. Read a mod's README and code before you install it, like any software.

## Reporting a vulnerability

If you find a mod that breaks these rules, or a problem in freeShop itself, **please don't open a public issue.** Use GitHub's private reporting instead: go to the repository's **Security** tab and click **Report a vulnerability**.

We aim to answer within 7 days. A mod with a confirmed problem is removed from `marketplace.json` right away, and its author is contacted. Users who installed it are told in the release notes and the README.

## Supported versions

Only the current `main` branch is supported. Run `/plugin marketplace update freeshop` to get fixes.
