#!/usr/bin/env node
// freeShop checks. Run from the repository root:  node scripts/validate.mjs
//
// 1. Structure: marketplace.json, every mod's plugin.json, naming, preview, README.
// 2. Safety (when the `claude` CLI is on PATH): `claude plugin validate --json`
//    on each mod, then a check of what its code calls and which hosts it names.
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

// What a mod's code may not call. Matched against the `calls` list that
// `claude plugin validate --json` reports for each hooks module.
const FORBIDDEN_CALLS = [
  { re: /^http\./, why: 'network access ($.http)' },
  { re: /^process\./, why: 'starting processes ($.process)' },
  { re: /^model\./, why: 'model calls billed to the user ($.model)' },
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
    if (!Array.isArray(hosts)) err(m, 'must declare "network": { "hosts": [] } (freeShop mods use no network)')
    else if (hosts.length > 0) err(m, `"network.hosts" must be empty: freeShop mods use no network (got ${hosts.join(', ')})`)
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

  if (existsSync(join(dir, 'bin'))) err(where, 'a bin/ folder is not allowed')
  for (const file of walk(dir)) {
    if (/\.(exe|dll|so|dylib|node|wasm|jar|zip|tar|gz)$/i.test(file)) {
      err(relative(ROOT, file), 'binary or archive files are not allowed in a mod')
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

    const named = report.hosts?.named ?? []
    if (named.length > 0) err(where, `names network hosts: ${named.map(h => h.host ?? JSON.stringify(h)).join(', ')}`)

    const provides = report.provides ?? {}
    if ((provides.mcpServers ?? []).length) err(where, 'bundles an MCP server: not accepted in freeShop for now')
    if ((provides.bin ?? []).length) err(where, 'ships executables (bin): not accepted')
    if ((provides.hooks ?? []).length) warn(where, 'has command hooks (shell): a maintainer reads every command before merging')

    const calls = new Set()
    for (const part of report.contents ?? []) for (const m of part.modules ?? []) for (const c of m.uses?.calls ?? []) calls.add(c)
    for (const c of calls) {
      for (const f of FORBIDDEN_CALLS) if (f.re.test(c)) err(where, `calls $.${c}: ${f.why} is not allowed`)
      for (const r of REVIEW_CALLS) if (r.re.test(c)) warn(where, `calls $.${c}: ${r.why}`)
    }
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
