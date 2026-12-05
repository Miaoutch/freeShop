#!/usr/bin/env node
// freeShop checks. Run from the repository root:  node scripts/validate.mjs
//
// 1. Structure: marketplace.json, every mod's plugin.json, naming, preview, README.
// 2. Honesty: freeShop accepts mods that use the network, run programs or call
//    an AI, as long as they say so. Each power found in the mod must be declared
//    (hosts in plugin.json, a "## Permissions" section in the README, the
//    "extended" keyword in marketplace.json). Hidden or unreadable code is refused.
// 3. Deep checks (when the `claude` CLI is on PATH): `claude plugin validate --json`
//    on each mod, to see what its code calls and which hosts it names.
//
// No dependencies: plain Node 18+.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()
const MODS = join(ROOT, 'mods')
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/
const PREVIEWS = ['preview.png', 'preview.gif', 'preview.jpg', 'preview.jpeg', 'preview.webp']
const MAX_PREVIEW = 5 * 1024 * 1024

// Powers that make a mod "extended". Each one must be declared in the README's
// "## Permissions" section with one of its words. Matched against the `calls`
// list that `claude plugin validate --json` reports for each hooks module.
const POWERS = {
  network: { label: 'uses the network', words: ['network', 'internet', 'http'] },
  process: { label: 'runs programs or scripts', words: ['process', 'program', 'command', 'script'] },
  model: { label: 'calls an AI model', words: ['model', ' ai ', 'ai model', 'llm', 'token'] },
  mcp: { label: 'bundles an MCP server', words: ['mcp'] },
  shell: { label: 'has shell command hooks', words: ['hook', 'command', 'shell'] },
}
const POWER_CALLS = [
  { re: /^http\./, power: 'network' },
  { re: /^process\./, power: 'process' },
  { re: /^model\./, power: 'model' },
]
const SCRIPT_FILE = /\.(py|sh|bash|zsh|ps1|bat|cmd|rb|pl)$/i
// Personal data that should not be published inside a mod.
const PRIVATE = [
  { re: /(?:\/home|\/Users|[A-Za-z]:\\Users)[\\/](?!<|\$|\{|you|user|me\b|runner\b)[A-Za-z0-9._-]{3,}[\\/]/, why: 'a path to someone\'s home folder' },
  { re: /[A-Za-z0-9._%+-]+@(?!users\.noreply\.github\.com|example\.)[A-Za-z0-9.-]+\.[a-z]{2,}/, why: 'an e-mail address' },
]
const REVIEW_CALLS = [
  { re: /^fs\./, why: 'file access ($.fs): must stay inside the mod or the project, and say so in the README' },
  { re: /^tool\.call$/, why: 'runs tools as the user ($.tool.call): the README must say which ones' },
  { re: /^mcp\.call$/, why: 'calls MCP tools ($.mcp.call): the README must say which ones' },
]

const errors = []
const warnings = []
const err = (where, msg) => errors.push(`${where}: ${msg}`)
const warn = (where, msg) => warnings.push(`${where}: ${msg}`)
const powersOf = new Map() // mod name -> Set of powers found
const addPower = (name, power) => {
  if (!powersOf.has(name)) powersOf.set(name, new Set())
  powersOf.get(name).add(power)
}
const declaredHosts = new Map() // mod name -> hosts in plugin.json

function readJson(file) {
  const where = relative(ROOT, file)
  if (!existsSync(file)) {
    err(where, 'file is missing')
    return null
  }
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    err(where, `is not valid JSON (${e.message})`)
    return null
  }
}

// ---------- marketplace.json ----------
const MARKET = join(ROOT, '.claude-plugin', 'marketplace.json')
const market = readJson(MARKET)
const listed = new Map()

if (market) {
  const where = '.claude-plugin/marketplace.json'
  if (market.name !== 'freeshop') err(where, '"name" must stay "freeshop"')
  if (!market.owner?.name) err(where, '"owner.name" is required')
  if (!Array.isArray(market.plugins)) err(where, '"plugins" must be a list')

  for (const [i, entry] of (market.plugins ?? []).entries()) {
    const at = `${where} plugins[${i}]`
    if (!entry?.name || !NAME.test(entry.name)) {
      err(at, `"name" must be lowercase-kebab-case (got ${JSON.stringify(entry?.name)})`)
      continue
    }
    if (listed.has(entry.name)) err(at, `"${entry.name}" is listed twice`)
    if (entry.source !== `./mods/${entry.name}`) err(at, `"source" must be "./mods/${entry.name}"`)
    if (!entry.description) err(at, '"description" is required')
    listed.set(entry.name, entry)
  }
}

// ---------- each mod ----------
const folders = existsSync(MODS)
  ? readdirSync(MODS).filter(d => statSync(join(MODS, d)).isDirectory())
  : []

if (folders.length === 0) err('mods/', 'no mod found')

for (const name of folders) {
  const dir = join(MODS, name)
  const where = `mods/${name}`

  if (!NAME.test(name)) err(where, 'folder name must be lowercase-kebab-case, e.g. "ocean-theme"')
  if (!listed.has(name)) err(where, 'is not listed in .claude-plugin/marketplace.json')

  const manifest = readJson(join(dir, '.claude-plugin', 'plugin.json'))
  if (manifest) {
    const m = `${where}/.claude-plugin/plugin.json`
    if (manifest.name !== name) err(m, `"name" must match the folder name "${name}"`)
    if (!SEMVER.test(manifest.version ?? '')) err(m, '"version" must look like 1.0.0')
    if (!manifest.description) err(m, '"description" is required')
    if (!manifest.author?.name) err(m, '"author.name" is required (your GitHub username)')
    const hosts = manifest.network?.hosts
    if (!Array.isArray(hosts)) err(m, 'must declare "network": { "hosts": [...] }: an empty list if the mod uses no network, or every host it talks to')
    else {
      declaredHosts.set(name, hosts)
      if (hosts.length > 0) addPower(name, 'network')
    }
    const entry = listed.get(name)
    if (entry?.version && manifest.version && entry.version !== manifest.version) {
      err(m, `version ${manifest.version} differs from marketplace.json (${entry.version})`)
    }
  }

  const preview = PREVIEWS.find(f => existsSync(join(dir, f)))
  if (!preview) err(where, `needs a preview image: one of ${PREVIEWS.join(', ')}`)
  else if (statSync(join(dir, preview)).size > MAX_PREVIEW) err(`${where}/${preview}`, 'is larger than 5 MB')

  const readme = join(dir, 'README.md')
  if (!existsSync(readme)) err(where, 'needs a README.md')
  else if (readFileSync(readme, 'utf8').split(/\s+/).filter(Boolean).length < 40) {
    err(`${where}/README.md`, 'is too short: say what the mod does and how to use it (40 words or more)')
  }

  for (const file of walk(dir)) {
    const rel = relative(ROOT, file)
    if (/\.(exe|dll|so|dylib|node|wasm|jar|zip|tar|gz|7z|rar|pyc|class)$/i.test(file)) {
      err(rel, 'compiled or archived files are not allowed: ship readable source instead')
      continue
    }
    if (PREVIEWS.some(p => file.endsWith(p)) || /\.(png|gif|jpe?g|webp|svg|ico)$/i.test(file)) continue
    const buf = readFileSync(file)
    if (buf.includes(0)) {
      err(rel, 'looks like a binary file: ship readable source instead')
      continue
    }
    if (SCRIPT_FILE.test(file)) addPower(name, 'process')
    const text = buf.toString('utf8')
    if (text.split('\n').some(line => line.length > 1000)) err(rel, 'has a line over 1000 characters: minified or encoded code can\'t be reviewed')
    if (/[A-Za-z0-9+/=]{400,}/.test(text)) err(rel, 'contains a long encoded string: code must be readable')
    for (const p of PRIVATE) {
      const hit = text.match(p.re)
      if (hit) warn(rel, `contains ${p.why} (${hit[0]}): remove personal data before publishing`)
    }
  }
}

function* walk(dir) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name === '.git' || d.name === 'node_modules' || d.name === 'types' && dir.endsWith('.claude-plugin')) continue
    const p = join(dir, d.name)
    if (d.isDirectory()) yield* walk(p)
    else yield p
  }
}

// ---------- deep checks with the Claude Code CLI ----------
let claude = null
try {
  execFileSync('claude', ['--version'], { stdio: 'pipe' })
  claude = 'claude'
} catch {
  warn('claude CLI', 'not found on PATH: skipped `claude plugin validate` (CI runs it)')
}

if (claude) {
  for (const name of folders) {
    const where = `mods/${name}`
    let report
    try {
      const out = execFileSync(claude, ['plugin', 'validate', '--json', join(MODS, name)], { stdio: 'pipe' }).toString()
      report = JSON.parse(out)
    } catch (e) {
      const out = e.stdout?.toString() ?? ''
      try {
        report = JSON.parse(out)
      } catch {
        err(where, `claude plugin validate failed: ${(e.stderr?.toString() || e.message).trim()}`)
        continue
      }
    }
    for (const part of [report.manifest, ...(report.contents ?? [])].filter(Boolean)) {
      for (const e of part.errors ?? []) err(where, `claude plugin validate: ${typeof e === 'string' ? e : e.message ?? JSON.stringify(e)}`)
    }
    if (report.success === false && errors.every(e => !e.startsWith(where))) err(where, 'claude plugin validate reported a failure')

    const named = (report.hosts?.named ?? []).map(h => h.host ?? String(h))
    const allowed = declaredHosts.get(name) ?? []
    for (const host of named) {
      addPower(name, 'network')
      if (!allowed.includes(host)) err(where, `talks to ${host}, which is not listed in plugin.json "network.hosts"`)
    }
    for (const u of report.hosts?.unread ?? []) {
      const file = u.name ?? u.path ?? JSON.stringify(u)
      if (u.reason === 'url') {
        addPower(name, 'network')
        err(where, `builds a network address at run time (${file}): write each host as plain text so it can be reviewed`)
      } else {
        warn(where, `${file} can reach hosts the checker can't read (${u.reason}): a maintainer checks it by hand`)
      }
    }

    const provides = report.provides ?? {}
    if ((provides.mcpServers ?? []).length) addPower(name, 'mcp')
    if ((provides.bin ?? []).length) addPower(name, 'process')
    if ((provides.hooks ?? []).length) addPower(name, 'shell')

    const calls = new Set()
    for (const part of report.contents ?? []) for (const m of part.modules ?? []) for (const c of m.uses?.calls ?? []) calls.add(c)
    for (const c of calls) {
      for (const f of POWER_CALLS) if (f.re.test(c)) addPower(name, f.power)
      for (const r of REVIEW_CALLS) if (r.re.test(c)) warn(where, `calls $.${c}: ${r.why}`)
    }
  }
}

// ---------- every power must be declared ----------
for (const name of folders) {
  const where = `mods/${name}`
  const powers = powersOf.get(name) ?? new Set()
  const entry = listed.get(name)
  const extended = (entry?.keywords ?? []).includes('extended')
  if (powers.size === 0) {
    if (extended) warn(where, 'has the "extended" keyword but no extended power was found')
    continue
  }
  const list = [...powers].map(p => POWERS[p].label).join(', ')
  console.log(`ℹ  ${where} is an extended mod: it ${list}.`)
  if (!extended) err(`${where} (marketplace.json)`, `add "extended" to "keywords": the mod ${list}`)

  const readme = join(MODS, name, 'README.md')
  const text = existsSync(readme) ? readFileSync(readme, 'utf8') : ''
  const section = text.match(/^##\s+Permissions\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/mi)?.[1]
  if (!section) {
    err(`${where}/README.md`, `needs a "## Permissions" section saying what the mod does with these powers: ${list}`)
    continue
  }
  const body = ` ${section.toLowerCase()} `
  for (const p of powers) {
    if (!POWERS[p].words.some(w => body.includes(w))) err(`${where}/README.md`, `the Permissions section doesn't explain why the mod ${POWERS[p].label}`)
  }
  for (const host of declaredHosts.get(name) ?? []) {
    if (!body.includes(host.toLowerCase())) err(`${where}/README.md`, `the Permissions section must name the host ${host} and say what is sent there`)
  }
}

// ---------- report ----------
for (const w of warnings) console.log(`⚠  ${w}`)
for (const e of errors) console.log(`✘  ${e}`)

if (process.env.GITHUB_ACTIONS) {
  for (const w of warnings) console.log(`::warning::${w}`)
  for (const e of errors) console.log(`::error::${e}`)
}

if (errors.length) {
  console.log(`\n${errors.length} problem(s) to fix. See CONTRIBUTING.md for the rules.`)
  process.exit(1)
}
console.log(`\n✔ ${folders.length} mod(s) checked, all good.`)
