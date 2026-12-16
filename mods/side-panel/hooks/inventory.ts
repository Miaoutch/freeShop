// The "used in this chat" lists: connectors (MCP tools and a few known command-line tools run through the
// shell), files read, and skills. Also helpers that tell register.tsx where on disk a skill or an MCP server
// is defined, so the pane can show it. Everything here is pure: the caller reads the files and passes the text in.
import type { ContextFile, Inventory, Step, UsedConnector, UsedSkill } from '../types'
import { connectorName as nameOf, isIdServer, splitTool } from './connectors'

/** Slugs that two names share, so both count as one connector. */
const ALIAS: Record<string, string> = { googleworkspace: 'google', metaads: 'meta' }

/** Finds known command-line tools (gws, firecrawl, youtube-pp-cli, browser-harness, agent-browser) in a shell command. */
const CLI_RE = /(?:^|[;&|(\n`]|\bdo\b|\bthen\b|\$\()\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(gws|firecrawl|youtube-pp-cli|browser-harness|agent-browser)\b([^;&|\n`)]*)/g
/** Display names of the gws (Google Workspace CLI) services. */
const GWS: Record<string, string> = {
  gmail: 'Gmail',
  calendar: 'Google Calendar',
  drive: 'Google Drive',
  sheets: 'Google Sheets',
  docs: 'Google Docs',
}
/** Display names of the other command-line tools. */
const CLI_NAME: Record<string, string> = {
  firecrawl: 'Firecrawl',
  'youtube-pp-cli': 'YouTube',
  'browser-harness': 'Browser',
  'agent-browser': 'Browser',
}

/** Letters and digits of a connector name, lower case, used as its key. */
export const slug = (name: string) => {
  const s = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  return ALIAS[s] ?? s
}

/** Connector name of an MCP tool, or "" for other tools and for the desktop app's own tools (ccd_ servers). */
export function connectorOf(tool: string): string {
  if (!tool.startsWith('mcp__')) return ''
  const { server, name } = splitTool(tool)

  if (!server || server.startsWith('ccd_')) return ''
  return nameOf(server, name)
}

/** Something a tool call used: a connector, a file read, or a skill. */
export type Hit =
  | { kind: 'connector'; name: string; tool: string; cli: boolean; server?: string }
  | { kind: 'file'; name: string }
  | { kind: 'skill'; name: string; always?: boolean; path?: string }

/** Connector uses found in a shell command, one per tool and action. */
function cliHits(command: string): Hit[] {
  const out: Hit[] = []
  const done = new Set<string>()
  for (const m of command.matchAll(CLI_RE)) {
    const cmd = m[1]!
    const rest = m[2] ?? ''
    let name = CLI_NAME[cmd] ?? ''
    let tool = ''
    if (cmd === 'gws') {
      const svc = /^\s*([a-z]+)/.exec(rest)?.[1] ?? ''
      name = GWS[svc] ?? 'Google Workspace'
      const words = rest
        .trim()
        .split(/\s+/)
        .filter(w => /^[a-z][a-zA-Z]*$/.test(w))
      tool = (GWS[svc] ? words.slice(1) : words).slice(0, 3).join(' ') || svc || 'run'
    } else if (cmd === 'firecrawl' || cmd === 'youtube-pp-cli') {
      tool = /^\s*([a-z][a-z-]*)/.exec(rest)?.[1] ?? 'run'
    } else {
      tool = 'run script'
    }
    const id = `${name}|${tool}`
    if (done.has(id)) continue
    done.add(id)
    out.push({ kind: 'connector', name, tool, cli: true })
  }
  return out
}

/** Skill name from a path ending in "<skill>/SKILL.md", or "". */
export const skillOfPath = (p: string) => /\/([^/]+)\/SKILL\.md$/.exec(p.replace(/\\/g, '/'))?.[1] ?? ''

/** Paths not listed as files read: tool output spill files and temporary transcript copies. */
const SPILL = /\/tool-results\/|^\/private\/tmp\/|^\/tmp\/|\/\.claude\/projects\/[^/]+\/[0-9a-f-]{36}\/|\/temp\/claude\//i

/** What one tool call used, from its name and input; the plan tool counts as nothing. */
export function hitsOf(tool: string, input: Record<string, unknown>, planTool: string): Hit[] {

  if (tool === planTool) return []
  const connector = connectorOf(tool)

  if (connector) return [{ kind: 'connector', name: connector, tool: splitTool(tool).name || tool, cli: false, server: splitTool(tool).server }]
  if (tool === 'Bash' && typeof input.command === 'string') return cliHits(input.command)
  if (tool === 'Read' && typeof input.file_path === 'string' && input.file_path) {
    const fp = input.file_path
    const skill = skillOfPath(fp)
    if (skill) return [{ kind: 'skill', name: skill, path: fp }]
    if (SPILL.test(fp.replace(/\\/g, '/'))) return []
    return [{ kind: 'file', name: fp }]
  }
  if (tool === 'Skill' && typeof input.skill === 'string' && input.skill) return [{ kind: 'skill', name: input.skill.replace(/^\//, '') }]
  return []
}

/** Counts one more use of a connector and records its latest tool. */
function bumpConnector(rows: UsedConnector[], hit: Extract<Hit, { kind: 'connector' }>, at: number): UsedConnector[] {
  const key = slug(hit.name)
  const old = rows.find(r => r.key === key)

  const server = hit.server || old?.server
  return [
    ...rows.filter(r => r.key !== key),
    { key, name: hit.name, count: (old?.count ?? 0) + 1, seq: at, last: hit.tool, cli: (old?.cli ?? false) || hit.cli, ...(server ? { server } : {}) },
  ]
}

/** Counts one more use of a skill; always = true marks a skill loaded with the chat (not counted as a use). */
export function bumpSkill(rows: UsedSkill[], name: string, at: number, always: boolean, path?: string): UsedSkill[] {
  const old = rows.find(r => r.name === name)
  const rest = rows.filter(r => r.name !== name)

  const p = path || old?.path
  const where = p ? { path: p } : {}
  if (always) return [...rest, { name, count: old?.count ?? 0, seq: old?.seq ?? at, always: true, ...where }]
  return [...rest, { name, count: (old?.count ?? 0) + 1, seq: at, always: old?.always ?? false, ...where }]
}

/** Adds a batch of uses to the lists. */
export function apply(list: Inventory, hits: { hit: Hit; at: number }[]): Inventory {
  let { connectors, files, skills } = list
  for (const { hit, at } of hits) {
    if (hit.kind === 'connector') connectors = bumpConnector(connectors, hit, at)
    else if (hit.kind === 'skill') skills = bumpSkill(skills, hit.name, at, hit.always === true, hit.path)
    else files = [...files.filter(f => f.path !== hit.name), { path: hit.name, auto: files.find(f => f.path === hit.name)?.auto ?? false, seq: at }]
  }
  return { connectors, files, skills }
}

/** Adds the memory files loaded with the chat: files as auto-loaded, SKILL.md paths as always-on skills. */
export function withMemory(list: Inventory, paths: readonly string[]): Inventory {
  const files = paths.filter(p => !skillOfPath(p))
  const skillPaths = paths.filter(p => skillOfPath(p))
  const have = new Set(list.files.map(f => f.path))
  const added: ContextFile[] = files.filter(p => !have.has(p)).map((p, i) => ({ path: p, auto: true, seq: -1000 + i }))
  let skills = list.skills
  skillPaths.forEach((p, i) => {
    skills = bumpSkill(skills, skillOfPath(p), -2000 + i, true, p)
  })
  return { ...list, files: [...list.files.map(f => (files.includes(f.path) ? { ...f, auto: true } : f)), ...added], skills }
}

/** Rows sorted newest first. */
export const newest = <T extends { seq: number }>(rows: readonly T[]) => [...rows].sort((a, b) => b.seq - a.seq)

/** Full path of a file step, from its own path or its folder and label ("~" expanded); "" when it has none. */
export function stepPathOf(st: Step, home: string): string {
  if (st.path) return st.path
  if ((st.kind !== 'File read' && st.kind !== 'File write') || !st.dim || !st.label || st.label === 'a file' || st.label.startsWith('Search ')) return ''
  const dir = st.dim.startsWith('~') ? (home ? `${home}${st.dim.slice(1)}` : '') : st.dim
  return dir ? `${dir.replace(/\/+$/, '')}/${st.label}` : ''
}

/** Checks a path before the caller asks Windows to show it in Explorer: a full Windows path with no quote or control character. */
export function revealPlan(path: string): { path: string } | { refused: string } {

  if (/["\u0000-\u001f\u007f]/.test(path)) return { refused: 'its path has a quote or a line break' }
  const p = path.replace(/\//g, '\\')
  if (!/^[A-Za-z]:\\[^\\]/.test(p)) return { refused: 'it is not a full Windows path' }
  return { path: p }
}

/** A file:// address for a full Linux path, every character but letters, digits, "-._~" and "/" percent-encoded. */
export function fileUri(path: string): string {
  return `file://${path.split('/').map(part => encodeURIComponent(part).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/')}`
}

/**
 * Checks a path before the caller asks Linux to show it in the file manager, and gives the commands to try in turn:
 * the file manager's own D-Bus call (it opens the folder with the file selected), then xdg-open on the folder.
 * A full path with no quote or control character only.
 */
export function linuxRevealPlan(path: string, isFolder: boolean): { path: string; tries: string[][] } | { refused: string } {
  if (/["\u0000-\u001f\u007f]/.test(path)) return { refused: 'its path has a quote or a line break' }
  const p = path.replace(/\/+$/, '')
  if (!/^\/[^/]/.test(p)) return { refused: 'it is not a full path' }
  const folder = isFolder ? p : p.slice(0, p.lastIndexOf('/')) || '/'
  const show = isFolder ? 'ShowFolders' : 'ShowItems'
  let uri = ''
  try {
    uri = fileUri(p)
  } catch {
    return { refused: 'its path has a character that cannot be put in an address' }
  }
  return {
    path: p,
    tries: [
      ['gdbus', 'call', '--session', '--dest', 'org.freedesktop.FileManager1', '--object-path', '/org/freedesktop/FileManager1',
        '--method', `org.freedesktop.FileManager1.${show}`, `['${uri}']`, ''],
      ['xdg-open', folder],
    ],
  }
}

/** An installed plugin: its name and install folder. */
export type InstalledPlugin = { name: string; installPath: string }

/** Installed plugins from the text of installed_plugins.json; [] when it cannot be read. */
export function pluginsOf(text: string): InstalledPlugin[] {
  try {
    const all = (JSON.parse(text) as { plugins?: Record<string, { installPath?: unknown }[]> }).plugins ?? {}
    return Object.entries(all).flatMap(([key, rows]) => {
      const path = (Array.isArray(rows) ? rows : []).map(r => r?.installPath).find((p): p is string => typeof p === 'string' && p !== '')
      return path ? [{ name: key.split('@')[0]!, installPath: path }] : []
    })
  } catch {
    return []
  }
}

const join = (dir: string, ...parts: string[]) => [dir.replace(/[\\/]+$/, ''), ...parts].join('/')

/** Places where a skill may be defined: inside its plugin for "plugin:skill", else in the user and project .claude folders. */
export function skillPlaces(name: string, home: string, cwd: string, plugins: readonly InstalledPlugin[]): string[] {
  const [plugin, skill] = name.includes(':') ? [name.slice(0, name.indexOf(':')), name.slice(name.indexOf(':') + 1)] : ['', name]
  if (!skill || /[\\/]|\.\./.test(skill)) return []
  if (plugin) {
    return plugins.filter(p => p.name === plugin).flatMap(p => [join(p.installPath, 'skills', skill, 'SKILL.md'), join(p.installPath, 'commands', `${skill}.md`)])
  }
  const roots = [home ? join(home, '.claude') : '', cwd ? join(cwd, '.claude') : ''].filter(Boolean)
  return [...roots.map(r => join(r, 'skills', skill, 'SKILL.md')), ...roots.map(r => join(r, 'commands', `${skill}.md`))]
}

const toolKey = (key: string) => key.replace(/[^A-Za-z0-9_-]/g, '_')
const samePath = (a: string, b: string) => a.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === b.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

/** Whether an MCP config text (such as .mcp.json or the user's .claude.json) defines this server, globally or for the folder. */
export function definesServer(text: string, server: string, cwd: string): boolean {
  try {
    const j = JSON.parse(text) as { mcpServers?: Record<string, unknown>; projects?: Record<string, { mcpServers?: Record<string, unknown> }> }
    const has = (m: unknown) => !!m && typeof m === 'object' && Object.keys(m).some(k => toolKey(k) === server)
    if (has(j.mcpServers)) return true
    return !!cwd && Object.entries(j.projects ?? {}).some(([dir, p]) => samePath(dir, cwd) && has(p?.mcpServers))
  } catch {
    return false
  }
}

/** Where an MCP server comes from: a plugin, a config file, or nowhere the pane can show (claude.ai and app servers). */
export function serverKind(server: string, plugins: readonly InstalledPlugin[]): { kind: 'none' } | { kind: 'config'; plugin: InstalledPlugin | null } | { kind: 'plugin'; plugin: InstalledPlugin } {
  if (!server || isIdServer(server) || /^claude_ai_/i.test(server) || /^ccd_/.test(server)) return { kind: 'none' }
  if (/^plugin_/.test(server)) {
    const p = [...plugins].sort((a, b) => b.name.length - a.name.length).find(x => server.startsWith(`plugin_${toolKey(x.name)}_`))
    return p ? { kind: 'plugin', plugin: p } : { kind: 'none' }
  }
  return { kind: 'config', plugin: plugins.find(p => toolKey(p.name) === server) ?? null }
}

/** A slash command at the start of a prompt, plain or wrapped in a command-name tag. */
export const SLASH_RE = /<command-name>\/?([\w:.-]+)<\/command-name>|^\/([\w:.-]+)/
