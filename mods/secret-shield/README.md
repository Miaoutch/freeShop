# Secret Shield

Stops Claude from putting real secrets into your project.

Before Claude runs a **Write**, **Edit** or **Bash** call, Secret Shield scans the text it is about to write or run. If it finds a secret, the call is refused, a toast says what was blocked, and Claude is told to use a placeholder or an environment variable instead. Clean code goes through untouched.

## What it detects

| Secret | Looks like |
| --- | --- |
| Anthropic key | `sk-ant-…` |
| OpenAI key | `sk-…`, `sk-proj-…` |
| GitHub token | `ghp_…`, `gho_…`, `ghs_…`, `github_pat_…` |
| AWS access key | `AKIA…`, `ASIA…` |
| Google API key | `AIza…` |
| Slack token | `xoxb-…`, `xoxp-…` |
| Stripe live key | `sk_live_…`, `rk_live_…` |
| Private key | `-----BEGIN … PRIVATE KEY-----` |

## Install

```
/plugin marketplace add Miaoutch/freeShop
/plugin install secret-shield@freeshop
```

Nothing to configure. Works in the terminal and the desktop app.

## What it touches

- Hooks `tool.call` for `Write`, `Edit` and `Bash` only, and reads the text of that call.
- Reads no files, writes no files, uses no network, starts no process.
- Calls `$.ui.toast` to tell you when it blocked something.

## Limits

It matches known key formats, so a secret in an unusual format, or a password, can still get through. It is a seatbelt, not a vault: keep secrets in `.env` files that are git-ignored.

## Credits

Made by [Miaoutch](https://github.com/Miaoutch) with [damientoutain](https://github.com/damientoutain).
