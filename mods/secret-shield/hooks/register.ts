import type { Register } from 'claude-code'

/** Known secret formats: name shown to the user, and the pattern. */
const SECRETS: ReadonlyArray<readonly [string, RegExp]> = [
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenAI key', /sk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['GitHub token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}/],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Stripe live key', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/],
  ['Private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
]

/** The first secret found in a text, by name. */
const findSecret = (text: string): string | undefined =>
  SECRETS.find(([, re]) => re.test(text))?.[0]

const refuse = (name: string, where: string) => ({
  deny:
    `secret-shield: this looks like a ${name} in ${where}. ` +
    'Do not write real secrets. Use a placeholder or read it from an environment variable (e.g. process.env.API_KEY) instead.',
})

export const register: Register = on => {
  on('tool.call', { tool: 'Write' }, ($, e, next) => {
    const name = findSecret(e.content)
    if (!name) return next(e)
    $.ui.toast(`🛡 Secret Shield blocked a ${name} in ${e.file_path}`)
    return refuse(name, e.file_path)
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'secret-shield: its guard failed.' }))

  on('tool.call', { tool: 'Edit' }, ($, e, next) => {
    const name = findSecret(e.new_string)
    if (!name) return next(e)
    $.ui.toast(`🛡 Secret Shield blocked a ${name} in ${e.file_path}`)
    return refuse(name, e.file_path)
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'secret-shield: its guard failed.' }))

  on('tool.call', { tool: 'Bash' }, ($, e, next) => {
    const name = findSecret(e.command)
    if (!name) return next(e)
    $.ui.toast(`🛡 Secret Shield blocked a ${name} in a shell command`)
    return refuse(name, 'a shell command')
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'secret-shield: its guard failed.' }))
}
