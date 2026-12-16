// Side Panel: a pane beside the chat with Claude usage rings, the context
// window, what the chat used, the plan, and one live card per helper agent.
// This module holds the hooks and the pane's drawing; hooks/rail.ts holds the
// pure helpers (formatting, rings, pricing, transcript counting).
// Optional features (ChatGPT and Gemini rings, model calls, model switch,
// /handoff nudges, the compact tool) stay off unless turned on in /config;
// the README's Permissions section lists every file, program and host used.

import type { EngineInterface, Register, RenderChildren, RenderElement, RenderNode, SessionMessage, SessionRateLimit } from 'claude-code'

import type { BandPlan, ContextFile, Helper, HelperPhase, Inventory, Output, PlanStatus, Quota, RailRow, Step, StepKind, UsedConnector, UsedSkill } from '../types'
import { connectorName, splitTool } from './connectors'
import { apply, definesServer, hitsOf, linuxRevealPlan, newest, pluginsOf, revealPlan, serverKind, skillPlaces, SLASH_RE, stepPathOf, withMemory } from './inventory'
import type { Hit, InstalledPlugin } from './inventory'
import {
  ageMinutes,
  usageSummary,
  ageText,
  answersOf,
  answerSketch,
  POLL_EVERY_MS,
  POLL_SLOW_MS,
  polledLimits,
  pollWait,
  badgeSvg,
  barSegs,
  barSvg,
  buildRail,
  chevronSvg,
  DASH_SVG,
  spaceSvg,
  CODE_SVG,
  CONNECTORS_SHOWN,
  ESTIMATE,
  EXACT,
  FOLDER_SVG,
  folderParts,
  isSince,
  isCode,
  kText,
  LAPTOP_SVG,
  letterOf,
  middleCut,
  opensOnPrompt,
  PAGE_SVG,
  COL_PX,
  commandWords,
  packParts,
  pctText,
  resetParts,
  ringSvg,
  shortModel,
  chatgptAccounts,
  chatgptReadAt,
  chatgptWindows,
  geminiWindows,
  outsideText,
  outsideTable,
  readingAge,
  geminiLine,
  geminiCall,
  operaCall,
  apiCredit,
  backgroundTaskId,
  cardsNamedIn,
  commandKey,
  apiConfigFrom,
  apiPeriod,
  apiFileFrom,
  geminiTranscript,
  geminiRunsCount,
  pastGeminiCalls,
  geminiProgress,
  agyProcessList,
  agyRunning,
  agyPlaces,
  agyDataPlaces,
  psAgyList,
  geminiAsked,
  geminiEnding,
  gptHelper,
  geminiHelper,
  GEMINI_ACP_TYPE,
  apiHelper,
  dropModelTag,
  outsidePricesFrom,
  setOutsidePrices,
  textPx,
  turnRunning,
  SLOW_COUNT_MS,
  spans,
  railColours,
  swatchSvg,
  untilText,
  withLive,
  transcriptCounter,
  unionMs,
  clockText,
  responseCounter,
  chatTotals,
  COUNT_MARKS,
  HELPER_COUNT_MARKS,
  effortWord,
  chatSplit,
  advisorInfo,
  TRACK_GREY,
  countCacheName,
  countCacheOwner,
  EARLIER_CACHE_NAME,
  chatCardPath,
  chatCardPaths,
  earlierTranscripts,
  encodeCount,
  decodeCount,
  FABLE_CARRY_ON,
  FABLE_EFFORT,
  FABLE_REFUSAL_WORDS,
  OVER_EFFORT,
  OVER_MODEL,
  fableBackEffort,
  fableBackModel,
  fableLine,
  fableOverrideOf,
  fableRefusalOf,
  fableStep,
  fableUsable,
  fableWindow,
  emptyPace,
  nextLimit,
  nextLimitText,
  paceAdd,
  paceMerge,
  paceParse,
  PACE_KINDS,
  isFableModel,
  sameModel,
  apiAgentsFresh,
  apiAgentsSig,
  parseApiAgents,
  apiRunFrom,
  apiRunsFrom,
  apiRunsWith,
  apiRunsCount,
  apiSpendFrom,
  apiSpendWith,
  apiSpendDays,
  responseUsd,
  outsideUsd,
  outsideModel,
  ringColour,
  modelKey,
} from './rail'
import type { ApiAgents, ApiAgentState, ApiRun, FileUsage, OutsideWindow, FableMark, FableOverride, FableReading, FableRefusal, FableUse, FileCount, GeminiRun, OutsidePrice, PaceHistory, PaceKind, Priced, Span } from './rail'
import type { AdvisorCall, AdvisorInfo, ApiCredit, ChatSplit, Counting, OutsideBlock, OutsideTable, SplitRow, UsageRing } from '../types'
import { BUILD_VERSION } from './build'
import { installedVersionOf, isNewerVersion, logPrefix, RELOAD_WAIT_MS, staleText, VERSION_EVERY_MS } from './version'

// ---- Names, state keys and layout constants ----
const NAME = 'side-panel'
const PANE = 'helpers'

const TITLE = 'Side Panel'

const COMMAND = 'side-panel'
const HELPERS = { plugin: 'side-panel', key: 'helpers' } as const
const CLOCK = { plugin: 'side-panel', key: 'clock' } as const
const VIEW = { plugin: 'side-panel', key: 'view' } as const
const COST = { plugin: 'side-panel', key: 'cost' } as const
const OFF = { plugin: 'side-panel', key: 'off' } as const
const PLAN = { plugin: 'side-panel', key: 'plan' } as const

const RAIL = { plugin: 'side-panel', key: 'rail' } as const
const AGE = { plugin: 'side-panel', key: 'age' } as const
const INTRO = { plugin: 'side-panel', key: 'intro' } as const

const QUOTA = { plugin: 'side-panel', key: 'quota' } as const

const WEEK = { plugin: 'side-panel', key: 'week' } as const
const OUTPUTS = { plugin: 'side-panel', key: 'outputs' } as const

const INV = { plugin: 'side-panel', key: 'inv' } as const
const TOPS = { plugin: 'side-panel', key: 'tops' } as const

const WHERE = { plugin: 'side-panel', key: 'where' } as const

const LIVE = { plugin: 'side-panel', key: 'live' } as const

const TURN = { plugin: 'side-panel', key: 'turn' } as const

const READING = { plugin: 'side-panel', key: 'reading' } as const

const TOKENS = { plugin: 'side-panel', key: 'tokens' } as const

const TIME = { plugin: 'side-panel', key: 'time' } as const

const SAVE = { plugin: 'side-panel', key: 'save' } as const

const SPLIT = { plugin: 'side-panel', key: 'split' } as const
const ADVISOR = { plugin: 'side-panel', key: 'advisor' } as const

const COUNTING = { plugin: 'side-panel', key: 'counting' } as const

const COPY = { plugin: 'side-panel', key: 'copy' } as const

const FABLE_OVER = { plugin: 'side-panel', key: 'fableOver' } as const

const FABLE_RING = { plugin: 'side-panel', key: 'fableRing' } as const

const NEXT = { plugin: 'side-panel', key: 'nextLimit' } as const
const OUTSIDE = { plugin: 'side-panel', key: 'outsideLine' } as const

const STALE = { plugin: 'side-panel', key: 'stale' } as const
const RELOAD_TRY = { plugin: 'side-panel', key: 'reloadTry' } as const
const readSplit = ($: EngineInterface) => $.state.get(SPLIT)
const readAdvisor = ($: EngineInterface) => $.state.get(ADVISOR)
const setSplit = ($: EngineInterface, value: ChatSplit | null) => $.state.set(SPLIT, value)
const setAdvisor = ($: EngineInterface, value: AdvisorInfo | null) => $.state.set(ADVISOR, value)

const CLOCK_CHECK_MS = 5000
const STEP_DRAW_MS = 5000
const POLL_MS = 2000
const SWITCH_MS = 3000
const MAX_STEPS = 200
const TAG_W = 11

const PET_W = 8
const PET_PX_W = 48
const PET_PX_H = 36

type Px = [x: number, y: number]

const HUES: { name: string; color: string }[] = [
  { name: 'red', color: '#dc2626' },
  { name: 'orange', color: '#ea580c' },
  { name: 'yellow', color: '#eab308' },
  { name: 'green', color: '#16a34a' },
  { name: 'teal', color: '#0d9488' },
  { name: 'blue', color: '#2563eb' },
  { name: 'purple', color: '#9333ea' },
  { name: 'pink', color: '#db2777' },
]
const hueOf = (hue: number) => HUES[((hue % HUES.length) + HUES.length) % HUES.length]!

const EYE = '#2b1d16'
const OUTLINE = '#2b1d16'
const span = (y: number, from: number, to: number): Px[] => Array.from({ length: to - from + 1 }, (_, i) => [from + i, y] as Px)

const FRAMES = 4

const FRAME_S = 0.6

// ---- The pixel crab drawn on each helper card ----
function crab(frame: number): { body: Px[]; eyes: Px[] } {
  const dy = frame === 1 ? 0 : 1
  const clawsUp = frame === 3
  const body: Px[] = [
    ...span(1, 3, 12),
    ...span(2, 3, 12),
    ...span(3, 3, 12),
    ...(clawsUp ? span(4, 3, 12) : span(4, 1, 14)),
    ...(clawsUp ? span(5, 3, 12) : span(5, 1, 14)),
    ...span(6, 3, 12),
    ...span(7, 3, 12),
  ]
  if (clawsUp) body.push([1, 2], [2, 2], [1, 3], [2, 3], [13, 2], [14, 2], [13, 3], [14, 3])
  const legs = frame % 2 === 1 ? [3, 5, 10, 12] : [4, 6, 9, 11]
  for (const x of legs) body.push([x, 8], [x, 9])
  const eyes: Px[] = frame === 2 ? [[5, 4], [10, 4]] : [[5, 3], [5, 4], [10, 3], [10, 4]]
  const move = (p: Px): Px => [p[0], p[1] + dy]
  return { body: body.map(move), eyes: eyes.map(move) }
}

function pixelPath(keys: Iterable<string>, c: string): string {
  const rows = new Map<number, Set<number>>()
  for (const k of keys) {
    const [x, y] = k.split(',').map(Number)
    const row = rows.get(y!) ?? new Set<number>()
    row.add(x!)
    rows.set(y!, row)
  }
  let d = ''
  for (const [y, row] of [...rows].sort((a, b) => a[0] - b[0])) {
    const xs = [...row].sort((a, b) => a - b)
    for (let i = 0; i < xs.length; ) {
      let j = i
      while (j + 1 < xs.length && xs[j + 1] === xs[j]! + 1) j += 1
      const w = j - i + 1
      d += `M${xs[i]! + 1} ${y + 1}h${w}v1h-${w}z`
      i = j + 1
    }
  }
  return d ? `<path d="${d}" fill="${c}"/>` : ''
}

function petParts(hue: number, frame: number): string {
  const { body, eyes } = crab(frame)
  const fill = hueOf(hue).color
  const key = ([x, y]: Px) => `${x},${y}`
  const has = new Set(body.map(key))
  const ring = new Set<string>()
  for (const [x, y] of body) {
    for (const p of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as Px[]) {
      if (!has.has(key(p))) ring.add(key(p))
    }
  }

  return pixelPath(ring, OUTLINE) + pixelPath(has, fill) + pixelPath(eyes.map(key), EYE)
}

const petCache = new Map<string, string>()
const PET_OPEN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 13" width="${PET_PX_W}" height="${PET_PX_H}" shape-rendering="crispEdges">`

function petSvg(hue: number) {
  const key = `still:${((hue % HUES.length) + HUES.length) % HUES.length}`
  const hit = petCache.get(key)
  if (hit) return hit
  const svg = `${PET_OPEN}${petParts(hue, 0)}</svg>`
  petCache.set(key, svg)
  return svg
}

function petAnimSvg(hue: number) {
  const h = ((hue % HUES.length) + HUES.length) % HUES.length
  const key = `anim:${h}`
  const hit = petCache.get(key)
  if (hit) return hit
  const k = `crab${h}`
  const css =
    `.${k}{opacity:0;animation:${k}-cycle ${(FRAMES * FRAME_S).toFixed(1)}s step-end infinite}` +
    Array.from({ length: FRAMES }, (_, i) => `.${k}-${i}{animation-delay:${(i * FRAME_S).toFixed(1)}s}`).join('') +
    `@keyframes ${k}-cycle{0%{opacity:1}25%{opacity:0}100%{opacity:0}}` +
    `@media (prefers-reduced-motion: reduce){.${k}{animation:none}.${k}-0{opacity:1}}`
  const groups = Array.from({ length: FRAMES }, (_, i) => `<g class="${k} ${k}-${i}">${petParts(h, i)}</g>`).join('')
  const svg = `${PET_OPEN}<style>${css}</style>${groups}</svg>`
  petCache.set(key, svg)
  return svg
}

let helpers: Helper[] = []
let seats = 0

let nextHue = 0
let tickN = 0
let home = ''

// ---- Paths, tool descriptions and small text helpers ----
async function findHome($: EngineInterface) {
  const env = (await $.env.get('USERPROFILE').catch(() => undefined)) || (await $.env.get('HOME').catch(() => undefined))
  return env ? env.replace(/\\/g, '/').replace(/\/+$/, '') : ($.plugin.root.replace(/\\/g, '/').split('/.claude/')[0] ?? '')
}

/** Whether the home folder is a Windows one (C:/Users/...): Windows programs and paths are used only then. */
const onWindows = (h = home) => /^[A-Za-z]:/.test(h)

/** The folder apps keep their settings in: APPDATA on Windows, else XDG_CONFIG_HOME or ~/.config. */
async function appDataDir($: EngineInterface, h: string): Promise<string> {
  const set = await $.env.get('APPDATA').catch(() => undefined)
  if (set) return set.replace(/\\/g, '/').replace(/\/+$/, '')
  if (!h) return ''
  if (onWindows(h)) return `${h}/AppData/Roaming`
  const xdg = await $.env.get('XDG_CONFIG_HOME').catch(() => undefined)
  return (xdg?.startsWith('/') ? xdg : `${h}/.config`).replace(/\/+$/, '')
}
let sessionId = ''
let off = false

// Settings from the mod's userConfig (plugin.json). Everything that runs a
// program, calls a model, reaches the network for a third party or acts on the
// chat is off unless the user turns it on in /config.
type Settings = { chatgpt: boolean; gemini: boolean; aiEta: boolean; fableSwitch: boolean; autoSave: boolean; compactTool: boolean }
let settings: Settings = { chatgpt: false, gemini: false, aiEta: false, fableSwitch: false, autoSave: false, compactTool: false }
const settingsFrom = (o: Readonly<Record<string, unknown>> | undefined): Settings => ({
  chatgpt: o?.chatgpt === true,
  gemini: o?.gemini === true,
  aiEta: o?.aiEta === true,
  fableSwitch: o?.fableSwitch === true,
  autoSave: o?.autoSave === true,
  compactTool: o?.compactTool === true,
})

let hidden = false

let paneWaiting = false

let intro = false
let closedByHand = false
let ticker:{ cancel: () => void } | null = null
let poller: { cancel: () => void } | null = null
let switcher: { cancel: () => void } | null = null
const strangers = new Set<string>()

function toolWords(tool: string, connector: string) {
  const words = tool
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(w => w.toLowerCase())

  if (words.length > 1 && words[0] === connector.split(' ')[0]!.toLowerCase()) words.shift()
  return words.join(' ')
}

const base = (p: string) => p.split('/').filter(Boolean).pop() ?? p
const cut = (t: string, n: number) => (n <= 0 ? '' : t.length > n ? `${t.slice(0, Math.max(0, n - 1))}…` : t)
const oneLine = (t: string) => t.replace(/\s+/g, ' ').trim()

function folder(p: string) {
  const parts = p.split('/')
  parts.pop()
  const dir = parts.join('/')
  return home && dir.startsWith(home) ? `~${dir.slice(home.length)}` : dir
}

const stepPath = (st: Step) => stepPathOf(st, home)

function describe(tool: string, args: Record<string, unknown>): Step {
  const s = (k: string) => (typeof args[k] === 'string' ? oneLine(args[k] as string) : '')
  const file = (verb: string, kind: StepKind, key = 'file_path'): Step => {
    const p = typeof args[key] === 'string' ? (args[key] as string).replace(/\\/g, '/') : ''
    const name = base(p) || 'a file'

    return { kind, label: name, dim: p ? folder(p) : '', live: `${verb} ${name}`, ...(p ? { path: args[key] as string } : {}) }
  }
  if (tool.startsWith('mcp__')) {
    const { server, name: toolName } = splitTool(tool)
    const name = connectorName(server, toolName)
    const words = toolWords(toolName.replace(/__/g, '_'), name)
    return { kind: 'Connector', label: `${name} · ${words}`, dim: '', live: `${name}: ${words}` }
  }
  switch (tool) {
    case 'Read':
      return file('Reading', 'File read')
    case 'Write':
      return file('Writing', 'File write')
    case 'Edit':
    case 'MultiEdit':
      return file('Editing', 'File write')
    case 'NotebookEdit':
      return file('Editing', 'File write', 'notebook_path')
    case 'Grep':
    case 'Glob': {
      const pat = s('pattern')
      const p = s('path').replace(/\\/g, '/')
      return {
        kind: 'File read',
        label: pat ? `Search "${cut(pat, 60)}"` : 'Search files',
        dim: p ? (home && p.startsWith(home) ? `~${p.slice(home.length)}` : p) : '',
        live: pat ? `Searching files for "${cut(pat, 40)}"` : 'Searching files',
      }
    }
    case 'Bash':
    case 'PowerShell': {

      const desc = s('description')
      const w = desc ? { label: desc, live: desc } : commandWords(s('command'))
      return { kind: 'Command', label: cut(w.label, 80) || 'a command', dim: '', live: w.live || 'A command' }
    }
    case 'StructuredOutput':

      return { kind: 'Tool', label: 'Write its answer', dim: '', live: 'Writing its answer' }
    case 'WebSearch':
      return { kind: 'Web', label: s('query') || 'web search', dim: '', live: `Searching the web: ${s('query')}` }
    case 'WebFetch': {
      const host = /^[a-z][a-z0-9+.-]*:\/\/([^/?#\s]+)/i.exec(s('url'))?.[1] ?? 'a web page'
      return { kind: 'Web', label: host, dim: '', live: `Opening ${host}` }
    }
    case 'Skill':
      return { kind: 'Skill', label: s('skill') || 'a skill', dim: '', live: `Using the ${s('skill') || 'a'} skill` }
    case 'Agent':
    case 'Task':
      return {
        kind: 'Subagent',
        label: s('description') || 'Start a subagent',
        dim: '',
        live: s('description') ? `Starting a subagent: ${s('description')}` : 'Starting a subagent',
      }
    case 'SendMessage':
      return { kind: 'Subagent', label: 'Send a message', dim: '', live: 'Sending a message' }
    case 'TodoWrite':
      return { kind: 'Tool', label: 'Update its to-do list', dim: '', live: 'Updating its to-do list' }
    case 'ToolSearch':
      return { kind: 'Tool', label: 'Load tools', dim: '', live: 'Loading tools' }
    default:
      return { kind: 'Tool', label: tool, dim: '', live: `Using ${tool}` }
  }
}

function minuteText(ms: number) {
  const m = Math.floor(Math.max(0, ms) / 60_000)
  if (m < 1) return 'under 1 min'
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
}

function tokenText(n: number) {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`
  if (n < 1_000_000_000) return `${(n / 1_000_000).toFixed(1)}M`

  return `${(n / 1_000_000_000).toFixed(2)}B`
}

type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }
const usageTotal = (u: Usage) => u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens

const working = () => helpers.filter(hp => hp.phase === 'working').length

function pickHue() {
  const used = new Set(helpers.filter(hp => hp.phase === 'working').map(hp => hp.hue % HUES.length))
  let hue = nextHue % HUES.length
  for (let i = 0; i < HUES.length; i += 1) {
    const h = (nextHue + i) % HUES.length
    if (!used.has(h)) {
      hue = h
      break
    }
  }
  nextHue = hue + 1
  return hue
}
const copy = (hp: Helper): Helper => ({ ...hp, steps: hp.steps.map(st => ({ ...st })) })

let logLines: string[] = []
let logRun: Promise<void> | null = null

// ---- Log file (~/.claude/mods-logs/side-panel.log) and state writes ----
function log($: EngineInterface, line: string): Promise<void> {

  logLines.push(`${logPrefix(BUILD_VERSION, sessionId)}${new Date().toISOString()} ${line}\n`)
  if (logRun) return logRun
  const run = (async () => {
    try {
      const path = `${home}/.claude/mods-logs/${NAME}.log`
      while (logLines.length) {
        const add = logLines.join('')
        logLines = []
        let old = ''
        if (await $.fs.exists(path).catch(() => false)) old = String(await $.fs.read(path))
        await $.fs.write(path, `${old}${add}`)
      }
    } catch {

    } finally {
      logRun = null
    }
  })()
  logRun = run
  return run
}

const written = new Map<string, string>()
async function put(key: string, value: unknown, write: () => Promise<unknown>) {
  const text = JSON.stringify(value) ?? 'null'
  if (written.get(key) === text) return
  written.set(key, text)
  await write().catch(err => {
    written.delete(key)
    throw err
  })
}

let copyMark = ''

async function stillMine($: EngineInterface): Promise<boolean> {
  if (!copyMark) return true
  const { value } = await $.state.get(COPY).catch(() => ({ value: undefined }))
  return !value || typeof value.mark !== 'string' || value.mark === copyMark
}

function clockEvery($: EngineInterface, ms: number, tick: () => void): { cancel: () => void } {
  const timer = $.clock.every(ms, () => {
    void stillMine($)
      .then(mine => (mine ? tick() : timer.cancel()))
      .catch(err => log($, `timer: ${String(err)}`))
  })
  return timer
}

function clockAfter($: EngineInterface, ms: number, fire: () => void): { cancel: () => void } {
  return $.clock.after(ms, () => {
    void stillMine($)
      .then(mine => {
        if (mine) fire()
      })
      .catch(err => log($, `timer: ${String(err)}`))
  })
}

let versionTimer: { cancel: () => void } | null = null
let versionBusy = false

let staleInstalled = ''

const paneTitle = () => `${TITLE} ${BUILD_VERSION}${staleInstalled ? ` (${staleInstalled} installed)` : ''}`

async function syncTitle($: EngineInterface) {
  const panes = await $.ui.panes().catch(() => [] as readonly { id: string; title: string; isPlaced: boolean }[])
  const pane = panes.find(p => p.id === PANE)
  const title = paneTitle()
  if (!pane || !pane.isPlaced || pane.title === title) return
  await $.ui.open({ id: PANE, title, backgroundColor: 'transparent' })
}

async function showStale($: EngineInterface, installed: string | null): Promise<boolean> {
  staleInstalled = installed ?? ''
  const v = installed === null ? null : { text: staleText(installed, BUILD_VERSION) }
  const { value: was = null } = await $.state.get(STALE).catch(() => ({ value: null }))
  const changed = JSON.stringify(was ?? null) !== JSON.stringify(v)
  if (changed) await $.state.set(STALE, v)
  await syncTitle($).catch(err => log($, `version: title: ${String(err)}`))
  return changed
}

/** Notices when a newer version of this mod is installed than the one running, and offers a reload. */
async function versionCheck($: EngineInterface): Promise<void> {
  if (versionBusy || !home) return
  versionBusy = true
  try {
    const path = `${home}/.claude/plugins/installed_plugins.json`
    const text = (await $.fs.exists(path).catch(() => false)) ? String(await $.fs.read(path).catch(() => '')) : ''
    const installed = text ? installedVersionOf(text) : undefined

    if (!installed || !isNewerVersion(installed, BUILD_VERSION)) {
      await showStale($, null)
      return
    }
    const now = await $.clock.now()
    const { value: tried = null } = await $.state.get(RELOAD_TRY).catch(() => ({ value: null }))
    if (tried?.version === installed) {

      if ((!tried.tried || now - tried.at >= RELOAD_WAIT_MS) && (await showStale($, installed))) {
        await log($, `version: ${installed} is installed and this chat still runs ${BUILD_VERSION}: the line shows`)
      }
      return
    }

    if (turnOn) return
    const names = await $.command
      .list()
      .then(list => list.map(c => c.name))
      .catch(() => [] as string[])
    const can = names.includes('reload-plugins')

    await $.state.set(RELOAD_TRY, { version: installed, at: now, tried: can })
    if (!can) {
      await log($, `version: ${installed} is installed, this chat runs ${BUILD_VERSION}; no /reload-plugins in this chat`)
      await showStale($, installed)
      return
    }
    await log($, `version: ${installed} is installed, this chat runs ${BUILD_VERSION}: asking /reload-plugins once`)
    clockAfter($, RELOAD_WAIT_MS + 1000, () => {
      void versionCheck($).catch(err => log($, `version: ${String(err)}`))
    })
    void $.command
      .run({ command: 'reload-plugins' })
      .then(() => log($, 'version: /reload-plugins ran'))
      .catch(async (err: unknown) => {
        await log($, `version: /reload-plugins refused: ${cut(String(err), 200)}`)
        await $.state.set(RELOAD_TRY, { version: installed, at: now, tried: false }).catch(() => undefined)
        await showStale($, installed).catch(() => false)
      })
  } finally {
    versionBusy = false
  }
}

const wholeMin = (ms: number) => Math.floor(Math.max(0, ms) / 60_000)

let clockSig = ''

async function syncClock($: EngineInterface) {
  const now = await $.clock.now()
  const run = helpers.filter(hp => hp.phase === 'working')
  const first = helpers.length ? Math.min(...helpers.map(hp => hp.startedAt)) : now
  const sig = JSON.stringify([run.map(hp => wholeMin(now - hp.startedAt)), run.length ? wholeMin(now - first) : 0])
  if (sig === clockSig) return
  clockSig = sig
  tickN += 1
  await $.state.set(CLOCK, { tick: tickN, now })
}

let costNow: number | null = null

async function readCost($: EngineInterface) {
  try {
    const u = await $.session.usage()
    if (typeof u.cost?.usd === 'number') engineUsd = u.cost.usd
  } catch {

  }
  costNow = shownCost()
}

let account = ''

type QuotaWindow = {
  kind: 'five_hour' | 'seven_day'
  file: string
  sig: string
  timer: { cancel: () => void } | null
  at: number
  sharedSig: string

  sharedAt: number

  last: Reading | null
  seen: Reading[]
}

type Reading = { percent: number; resetsAt: number; at: number }
const quotaWindows: QuotaWindow[] = [
  { kind: 'five_hour', file: 'five-hour', sig: 'null', timer: null, at: 0, sharedSig: '', sharedAt: 0, last: null, seen: [] },
  { kind: 'seven_day', file: 'seven-day', sig: 'null', timer: null, at: 0, sharedSig: '', sharedAt: 0, last: null, seen: [] },
]
const sharedQuotaPath = (w: QuotaWindow) => `${home}/.claude/mods-state/side-panel-${w.file}-${account}.json`

let windowsLogged = false

// ---- Claude usage rings: 5-hour and weekly windows, shared between open chats through small files ----
async function setQuota($: EngineInterface, limits: readonly SessionRateLimit[], fresh = true) {
  if (limits.length && !windowsLogged) {
    windowsLogged = true
    log($, `quota: windows ${limits.map(l => l.kind).join(', ')}`)
  }
  for (const w of quotaWindows) await setWindow($, w, limits.find(l => l.kind === w.kind), fresh)
}

async function setWindow($: EngineInterface, w: QuotaWindow, l: SessionRateLimit | undefined, fresh: boolean) {

  if (!l) return w.at ? undefined : showQuota($, w, null)
  const now = await $.clock.now()
  const at = l.resetsAt ? Date.parse(l.resetsAt) : NaN

  const percent = Math.max(0, Math.min(100, Math.ceil(Math.round(l.percentUsed * 100) / 100)))
  const resetsAt = Number.isFinite(at) ? at : 0
  if (fresh) w.at = now

  if (fresh) notePace(w.kind, now, percent, resetsAt, true)
  await showQuota($, w, { percent, resetsAt })
  await shareQuota($, w, percent, resetsAt, now, fresh)
  noteReading($, w, { percent, resetsAt, at: now })
}

let quotaReading = false
let quotaAgain = false
async function readQuotaNow($: EngineInterface) {
  if (quotaReading) {
    quotaAgain = true
    return
  }
  quotaReading = true
  try {
    do {
      quotaAgain = false
      await setQuota($, (await $.session.usage()).rateLimits)
    } while (quotaAgain)
  } finally {
    quotaReading = false
  }
}

const SHARE_TOUCH_MS = 60_000

async function shareQuota($: EngineInterface, w: QuotaWindow, percent: number, resetsAt: number, at: number, fresh: boolean) {
  const sig = `${percent}|${resetsAt}`
  if (!account) return
  const moved = sig !== w.sharedSig
  if (!moved && (!fresh || at - w.sharedAt < SHARE_TOUCH_MS)) return
  w.sharedSig = sig
  w.sharedAt = at

  if (moved) log($, `quota: ${w.kind} ${percent}%`)
  await $.fs.write(sharedQuotaPath(w), `${JSON.stringify({ percent, resetsAt, at })}\n`).catch(err => log($, `share quota: ${String(err)}`))
}

const POLL_SERVER = 'ccd_session_mgmt'
const POLL_TOOL = 'get_usage'

let pollAt = 0
let polling = false
let pollFails = 0
let pollOff = false

let pollAnswered = false

/** Desktop app only: reads the usage card through the app's ccd_session_mgmt get_usage tool, about once a minute. */
async function pollUsage($: EngineInterface) {
  if (off || pollOff || polling || !account) return
  const now = await $.clock.now()
  if (now - pollAt < pollWait(pollFails)) return

  const fableOnCard = typeof fableReading?.percent === 'number'
  const fableDue = (fableCares || fableOnCard) && now - (fableReading?.at ?? 0) >= POLL_EVERY_MS
  if (now - Math.min(...quotaWindows.map(w => w.at)) < POLL_EVERY_MS && !fableDue) return
  polling = true
  pollAt = now
  try {
    const result = await $.mcp.call(POLL_SERVER, POLL_TOOL, {})
    const answers = answersOf(result)
    const limits = result.isError ? null : answers.map(polledLimits).find(l => l !== null) ?? null
    if (!limits) {
      const plan = answers.map(a => (a && typeof a === 'object' ? (a as { plan?: { status?: unknown; note?: unknown } }).plan : undefined)).find(p => p && typeof p === 'object')

      if (plan?.status === 'not_applicable') {
        pollOff = true
        log($, 'poll: no plan limits here, not asked again')
        return
      }

      const said = plan ? `status ${String(plan.status)}${plan.note ? `, ${String(plan.note).slice(0, 120)}` : ''}` : answerSketch(result)
      throw new Error(`${result.isError ? 'the app refused the call' : 'no limits in the answer'} (${said})`)
    }
    if (pollFails > 0) log($, `poll: answered again after ${pollFails} failure${pollFails === 1 ? '' : 's'}`)

    else if (!pollAnswered) log($, `poll: the app answers (${limits.map(l => `${l.kind} ${l.percentUsed}%`).join(', ')})`)
    pollAnswered = true
    pollFails = 0

    await noteFable($, answers, now).catch(err => log($, `fable: ${String(err)}`))
    const kept = limits.map(l => {
      const w = quotaWindows.find(x => x.kind === l.kind)
      const had = w?.last
      const reset = l.resetsAt ? Date.parse(l.resetsAt) : 0
      if (!had || !had.resetsAt || !reset || !sameWindow(had.resetsAt, reset)) return l
      return { ...l, percentUsed: Math.max(l.percentUsed, had.percent) }
    })
    await setQuota($, kept)
  } catch (err) {

    pollFails += 1
    if (pollFails === 1) log($, `poll: ${String(err)}`)
    if (pollWait(pollFails) === POLL_SLOW_MS && pollWait(pollFails - 1) < POLL_SLOW_MS) log($, `poll: ${pollFails} failures in a row, asking every ${POLL_SLOW_MS / 60_000} minutes`)
  } finally {
    polling = false
  }
}

async function readSharedQuota($: EngineInterface) {
  for (const w of quotaWindows) await readSharedWindow($, w)
}

async function readSharedWindow($: EngineInterface, w: QuotaWindow) {
  if (!account || !(await $.fs.exists(sharedQuotaPath(w)))) return
  const v = JSON.parse(String(await $.fs.read(sharedQuotaPath(w)))) as { percent?: unknown; resetsAt?: unknown; at?: unknown }
  const { percent, resetsAt, at } = v
  if (typeof percent !== 'number' || typeof resetsAt !== 'number' || typeof at !== 'number' || at <= w.at) return
  w.at = at
  w.sharedSig = `${percent}|${resetsAt}`
  w.sharedAt = at
  const whole = Math.max(0, Math.min(100, Math.round(percent)))
  notePace(w.kind, at, whole, resetsAt, false)
  await showQuota($, w, { percent: whole, resetsAt })
  noteReading($, w, { percent: whole, resetsAt, at })
}

async function showQuota($: EngineInterface, w: QuotaWindow, r: { percent: number; resetsAt: number } | null) {
  const now = await $.clock.now()
  const q: Quota | null = r ? { ...r, past: r.resetsAt > 0 && r.resetsAt <= now } : null
  w.timer?.cancel()
  w.timer = null

  if (q && q.resetsAt && !q.past) {
    w.timer = clockAfter($, q.resetsAt - now, () => {
      void writeQuota($, w, { ...q, past: true }).catch(err => log($, `quota: ${String(err)}`))
    })
  }
  await writeQuota($, w, q)
}

async function writeQuota($: EngineInterface, w: QuotaWindow, q: Quota | null) {
  const sig = JSON.stringify(q)
  if (sig === w.sig) return
  w.sig = sig

  if (w.kind === 'five_hour') await $.state.set(QUOTA, q)
  else await $.state.set(WEEK, q)
}

const FABLE_RUN_MS = 10_000
const FABLE_RETRY_MS = 5 * 60_000

let fableReading: FableReading | null = null
let fableRefusal: FableRefusal | null = null
let fableSharedSig = ''
let fableSharedAt = 0
let fableLoggedPercent = -1

let fableTest = false

let fableMark: FableMark | null = null
let fableMarkRead = false

let fableBusy = false
let fableFailedAt = 0
let fableShown = 'null'

let fableCares = false

let turnBegan = 0
let turnModel = ''

const fableSharedPath = () => `${home}/.claude/mods-state/side-panel-fable-${account}.json`
const fableMarkPath = () => `${home}/.claude/mods-state/side-panel-fable-chats/${sessionId}.${account || 'no-account'}.json`
const fableTestPath = () => `${home}/.claude/mods-state/side-panel-fable-test.json`
const finite = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)

// ---- Fable weekly ring, and the optional move to Opus at its limit (setting fableSwitch) ----
async function noteFable($: EngineInterface, answers: unknown[], now: number) {
  const w = answers.map(fableWindow).find(x => x !== null) ?? null
  fableReading = { percent: w ? w.percent : null, resetsAt: w ? w.resetsAt : 0, at: now }
  await showFableRing($).catch(err => log($, `fable: ring: ${String(err)}`))
  await shareFable($, now)
}

let fableRingKey = ''
let fableRingSig = 'null'
let fableRingTimer: { cancel: () => void } | null = null

async function showFableRing($: EngineInterface) {
  const r = fableReading
  const has = !!r && typeof r.percent === 'number' && Number.isFinite(r.percent)
  const key = r && has ? `${r.percent}|${r.resetsAt}` : 'none'
  if (key === fableRingKey) return
  fableRingKey = key
  fableRingTimer?.cancel()
  fableRingTimer = null
  if (!r || !has) return writeFableRing($, null)
  const now = await $.clock.now()
  const percent = ringPercent(r.percent as number)
  const q: Quota = { percent, resetsAt: r.resetsAt, past: r.resetsAt > 0 && r.resetsAt <= now }
  if (q.resetsAt && !q.past) {
    fableRingTimer = clockAfter($, q.resetsAt - now, () => {
      void writeFableRing($, { ...q, past: true }).catch(err => log($, `fable: ring: ${String(err)}`))
    })
  }
  await writeFableRing($, q)
}

async function writeFableRing($: EngineInterface, q: Quota | null) {
  const sig = JSON.stringify(q)
  if (sig === fableRingSig) return
  fableRingSig = sig
  await $.state.set(FABLE_RING, q)
}

const ringPercent = (p: number) => Math.max(0, Math.min(100, Math.ceil(Math.round(p * 100) / 100)))

const NEXT_EVERY_MS = 60_000
const SHOW_NEXT_LINE = false
let paceHistory: PaceHistory = emptyPace()

let paceDirty = false
let nextStale = true
let nextAt = 0
let nextShown = 'null'
const pacePath = () => `${home}/.claude/mods-state/side-panel-pace-${account}.json`

// ---- Pace: which limit is reached first at the current rate ----
function notePace(kind: PaceKind, at: number, percent: number, resetsAt: number, own: boolean) {
  const had = paceHistory[kind]
  const now = paceAdd(had, at, percent, resetsAt)
  nextStale = true
  if (now === had) return
  paceHistory = { ...paceHistory, [kind]: now }
  if (own) paceDirty = true
}

async function readPace($: EngineInterface): Promise<string> {
  if (!account || !(await $.fs.exists(pacePath()))) return ''
  const text = String(await $.fs.read(pacePath()))
  const file = paceParse(text)
  const merged = emptyPace()
  for (const kind of PACE_KINDS) merged[kind] = paceMerge(file[kind], paceHistory[kind])
  paceHistory = merged
  return text
}

async function paceAtStart($: EngineInterface) {
  paceHistory = emptyPace()
  paceDirty = false
  nextStale = true
  nextAt = 0
  nextShown = JSON.stringify((await $.state.get(NEXT).catch(() => ({ value: null }))).value ?? null)
  await readPace($).catch(err => log($, `pace: not read: ${String(err)}`))
}

const API_PRICES_URL = 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json'
const API_PRICES_MS = 24 * 60 * 60_000
const apiPricesPath = () => `${home}/.claude/mods-state/side-panel-api-prices.json`
// One download file per chat: chats opened together each download the list, and a shared file was read half-written.
const apiPricesDownloadPath = () => `${home}/.claude/mods-state/side-panel-api-prices-download-${sessionId || 'chat'}.json`
let apiPricesAt = 0
let apiPricesAsking = false
let apiPricesWhy = ''

// ---- Model prices (public LiteLLM list, downloaded once a day only when the ChatGPT or Gemini rings are on) ----
async function readApiPrices($: EngineInterface): Promise<number> {
  let kept: { at?: unknown; prices?: unknown } = {}
  try {
    if (await $.fs.exists(apiPricesPath())) kept = JSON.parse(String(await $.fs.read(apiPricesPath()))) as typeof kept
  } catch (err) {
    if (String(err) !== apiPricesWhy) await log($, `api prices: cache: ${cut(String(err), 200)}`)
    apiPricesWhy = String(err)
    return 0
  }
  const at = typeof kept.at === 'number' && Number.isFinite(kept.at) ? kept.at : 0
  if (at && at !== apiPricesAt && kept.prices && typeof kept.prices === 'object' && !Array.isArray(kept.prices)) {
    apiPricesAt = at
    setOutsidePrices(kept.prices as Record<string, OutsidePrice>)
    if (chatFilesTotal !== null) void countChat($).catch(err => log($, `api prices: count: ${String(err)}`))
  }
  return at
}

async function downloadApiPrices($: EngineInterface): Promise<string> {
  const path = apiPricesDownloadPath()
  try {
    const child = $.process.spawn({ argv: ['curl', '-sSfL', '--max-time', '120', '-o', path, API_PRICES_URL] })
    let errors = ''
    for (;;) {
      const piece = await child.next()
      if (piece.done) {
        if (piece.value.code !== 0) throw new Error(`curl exit ${piece.value.code ?? piece.value.signal}: ${errors.slice(0, 200)}`)
        break
      }
      if (piece.value.stream === 'stderr') errors += piece.value.text
    }

    let text = ''
    await feedFile($, path, part => { text += part })
    return text
  } catch (err) {
    if (!/ENOENT|not found|not recognized|curl exit (?:127|9009)/i.test(String(err))) throw err
    const r = await $.http.fetch(API_PRICES_URL)
    if (!r.ok) throw new Error(`curl missing; fallback status ${r.status}`)
    return r.text
  } finally {
    await $.fs.remove(path).catch(() => undefined)
  }
}

async function askApiPrices($: EngineInterface, now: number) {
  apiPricesAsking = true
  try {
    const prices = outsidePricesFrom(JSON.parse(await downloadApiPrices($)) as unknown)
    if (!Object.keys(prices).length) throw new Error('no GPT or Gemini prices in the answer')

    if (now - await readApiPrices($) < API_PRICES_MS) return
    const at = await $.clock.now()
    await $.fs.write(apiPricesPath(), `${JSON.stringify({ at, prices })}\n`)
    apiPricesAt = at
    setOutsidePrices(prices)
    if (chatFilesTotal !== null) void countChat($).catch(err => log($, `api prices: count: ${String(err)}`))
    apiPricesWhy = ''
  } catch (err) {
    const why = String(err)
    if (why !== apiPricesWhy) await log($, `api prices: download: ${cut(why, 200)}`)
    apiPricesWhy = why
  } finally {
    apiPricesAsking = false
  }
}

async function apiPricesNow($: EngineInterface, now: number) {
  if (!home || !(settings.chatgpt || settings.gemini)) return
  const at = await readApiPrices($)
  if (now - at >= API_PRICES_MS && !apiPricesAsking) void askApiPrices($, now)
}

const RIPPLE_STATUS = 'http://127.0.0.1:8791/api/status'
const RIPPLE_STATUS_REFRESH = 'http://127.0.0.1:8791/api/status?refresh=1'
const OUTSIDE_FAST_MS = 10_000
const OUTSIDE_EVERY_MS = 30_000
const REFRESH_EVERY_MS = 60_000
const GPT_RECENT_MS = 2 * 60_000
let outsideAt = 0
let refreshAt = 0
let outsideShown: string | undefined
let outsideWhy = ''

const gptBusy = (now: number) =>
  helpers.some(hp => hp.type === 'ChatGPT' && (hp.phase === 'working' || now - hp.endedAt < GPT_RECENT_MS))

/** Every 10 to 30 s: ChatGPT rings from the local ClaudeRipple server (setting chatgpt), Gemini rings (setting gemini) and the API credit. */
async function outsideTick($: EngineInterface) {
  const now = await $.clock.now()
  const busy = gptBusy(now)
  if (now - outsideAt < (busy ? OUTSIDE_FAST_MS : OUTSIDE_EVERY_MS)) return
  outsideAt = now
  await apiPricesNow($, now)
  let accounts: OutsideBlock[] = []
  let available: OutsideWindow[][] = []
  let chatgptOk = false
  let why = ''
  let down = false
  try {
    if (!settings.chatgpt) throw new Error('ChatGPT rings are off in /config')
    const refresh = busy && now - refreshAt >= REFRESH_EVERY_MS
    if (refresh) refreshAt = now
    const r = await (refresh ? $.http.fetch(RIPPLE_STATUS_REFRESH) : $.http.fetch(RIPPLE_STATUS))
    if (r.ok) {
      const status = JSON.parse(r.text, quotaReviver) as { chatgpt?: { accounts?: Record<string, unknown> } } | null
      chatgptOk = true

      const readings = chatgptAccounts(status)
      down = readings.length > 0 && readings.every(a => a.down)

      const legacy = status?.chatgpt?.accounts === undefined ? chatgptWindows(status) : []
      const visible = legacy.length ? [{ id: 'chatgpt', label: 'ChatGPT', signedIn: true, down: false, windows: legacy, readAt: chatgptReadAt(status) }]

        : readings.filter(a => a.signedIn).map(a => ({ ...a, label: `ChatGPT · ${a.label}` }))
      available = visible.filter(a => !a.down).map(a => a.windows)
      accounts = visible.map(({ id, label, windows, readAt, signedIn, down }) => {
        const heading = signedIn && down ? `${label} · paused` : label
        return {
          id, table: !signedIn ? null : outsideTable(heading, windows, readAt, now) ?? (down ? providerRingTable('', undefined, heading) : null),
          text: !signedIn ? `${label}: signed out, sign in to ClaudeRipple again`
            : windows.length ? outsideText(heading, windows, now) + readingAge(readAt, now) : `${heading}: no usage reading yet`,
        }
      })
    }
    else why = `status ${r.status}`
    if (r.ok && !accounts.length) why = 'no ChatGPT reading in the answer'
  } catch (err) {

    why = String(err)
  }

  if (why && why !== outsideWhy) await log($, `chatgpt: no line: ${cut(why, 200)}`)
  outsideWhy = why
  const { text: gemini, table: gemTable, windows } = await geminiNow($, now)

  void apiRefresh($, now).catch(err => log($, `api credit: refresh: ${cut(String(err), 120)}`))
  const api = await apiCreditNow($, now)
  const value = accounts.length || gemTable || down || api ? { accounts, ...(down ? { down } : {}), ...(gemini ? { gemini } : {}), ...(gemTable ? { tables: [gemTable] } : {}), ...(api ? { api } : {}) } : null
  const sig = JSON.stringify(value)
  if (outsideShown === undefined) outsideShown = JSON.stringify((await $.state.get(OUTSIDE)).value ?? null)
  if (sig !== outsideShown) {
    await $.state.set(OUTSIDE, value)
    outsideShown = sig
  }
  const chatgptSave = chatgptOk ? providerWindows('ChatGPT', available, now) : outsideSaveWindows.filter(w => w.kind.startsWith('ChatGPT_'))
  outsideSaveWindows = [...chatgptSave, ...providerWindows('Gemini', windows ? [windows] : [], now)]
  if (outsideSaveWindows.length) await checkSave($)
}

const apiCreditPath = () => `${home}/.claude/api-credit_v1.json`
// ---- Claude API credit: only when the user saved an Admin API key in mods-state/side-panel-admin-key.txt ----
async function apiCreditNow($: EngineInterface, now: number): Promise<ApiCredit | null> {
  try {
    if (!(await $.fs.exists(apiCreditPath()))) return null

    let local: Record<string, number> = {}
    if (await $.fs.exists(apiSpendPath()).catch(() => false))
      try {
        local = apiSpendDays(apiSpendFrom(JSON.parse(String(await $.fs.read(apiSpendPath()))) as unknown))
      } catch {
        local = {}
      }
    return apiCredit(JSON.parse(String(await $.fs.read(apiCreditPath()))), now, local)
  } catch (err) {
    await log($, `api credit: ${cut(String(err), 120)}`)
    return null
  }
}

const API_AGENTS_EVERY_MS = 2_000
const API_AGENTS_IDLE_MS = 30_000
const API_AGENT_COLOR: Record<ApiAgentState, string> = {
  working: 'claude',
  done: 'subtle',
  stopped: 'warning',
  failed: 'error',
}
const apiAgentsPath = () => `${home}/.claude/api-agents_v1.json`
let apiAgentsData: ApiAgents | null = null
let apiAgentsReadAt = -Infinity
let apiAgentsShown = 'null'
let apiAgentsAsked = false
let apiAgentsReading = false
let apiAgentsTimer: { cancel: () => void } | null = null

function stopApiAgents() {
  apiAgentsTimer?.cancel()
  apiAgentsTimer = null
}

function startApiAgents($: EngineInterface) {
  apiAgentsTimer ??= clockEvery($, API_AGENTS_EVERY_MS, () => {
    if (off || !paneOnScreen) {
      stopApiAgents()
      return
    }
    void apiAgentsTick($).catch(err => log($, `api agents: ${cut(String(err), 120)}`))
  })
}

async function apiAgentsTick($: EngineInterface) {
  if (off || !paneOnScreen || apiAgentsReading) return
  const now = await $.clock.now()
  const live = apiAgentsFresh(apiAgentsData, now) && apiAgentsData.live === true
  if (now - apiAgentsReadAt < (live ? API_AGENTS_EVERY_MS : API_AGENTS_IDLE_MS)) return
  apiAgentsReading = true
  apiAgentsReadAt = now
  try {
    apiAgentsData = await apiAgentsRead($)
    const sig = apiAgentsSig(apiAgentsData, now)
    if (sig !== apiAgentsShown) {
      apiAgentsShown = sig
      tickN += 1
      await $.state.set(CLOCK, { tick: tickN, now })
    }
  } finally {
    apiAgentsReading = false
  }
}

let apiRuns: ApiRun[] = []
let apiAgentsText = ''
const apiRunsPath = () => `${home}/.claude/mods-state/side-panel-api-runs-${sessionId}.json`
const apiSpendPath = () => `${home}/.claude/mods-state/side-panel-api-spend.json`

async function readApiRuns($: EngineInterface) {
  apiRuns = []
  if (!sessionId || !(await $.fs.exists(apiRunsPath()))) return
  apiRuns = apiRunsFrom(JSON.parse(String(await $.fs.read(apiRunsPath()))) as unknown)
}

async function apiAgentsRead($: EngineInterface): Promise<ApiAgents | null> {
  if (!(await $.fs.exists(apiAgentsPath()).catch(() => false))) return null
  const text = String(await $.fs.read(apiAgentsPath()))
  let raw: unknown = null
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    return null
  }
  if (text !== apiAgentsText) {
    apiAgentsText = text
    await noteApiRun($, raw).catch(err => log($, `api runs: ${cut(String(err), 120)}`))
  }
  return parseApiAgents(raw)
}

async function noteApiRun($: EngineInterface, raw: unknown) {
  const seen = apiRunFrom(raw)
  if (!seen || !home) return

  let spendMoved = false
  const spendText = (await $.fs.exists(apiSpendPath())) ? String(await $.fs.read(apiSpendPath())) : ''
  let spendRaw: unknown = null
  let spendOk = true
  try {
    spendRaw = spendText ? (JSON.parse(spendText) as unknown) : null
  } catch {

    spendOk = false
  }
  const spend = spendOk ? apiSpendWith(apiSpendFrom(spendRaw), seen) : null
  if (spend) {
    await $.fs.write(apiSpendPath(), `${JSON.stringify(spend)}\n`)
    spendMoved = true
  }
  if (sessionId && seen.session === sessionId) {

    let base = apiRuns
    try {
      if (await $.fs.exists(apiRunsPath())) base = apiRunsFrom(JSON.parse(String(await $.fs.read(apiRunsPath()))) as unknown)
    } catch {
      base = apiRuns
    }
    const next = apiRunsWith(base, seen.runs)
    if (next.changed || JSON.stringify(base) !== JSON.stringify(apiRuns)) {
      apiRuns = next.runs
      if (next.changed) await $.fs.write(apiRunsPath(), `${JSON.stringify(apiRuns)}\n`)
      if (chatFilesTotal !== null) await applyCounts($)
    }
  }
  if (spendMoved) await apiCreditUpdate($)
}

async function apiCreditUpdate($: EngineInterface) {
  const now = await $.clock.now()
  const api = await apiCreditNow($, now)
  if (outsideShown === undefined) outsideShown = JSON.stringify((await $.state.get(OUTSIDE)).value ?? null)
  const prev = JSON.parse(outsideShown ?? 'null') as Record<string, unknown> | null
  const rest = { ...(prev ?? {}) }
  delete rest.api
  const value = prev ? { ...rest, ...(api ? { api } : {}) } : api ? { accounts: [], api } : null
  const sig = JSON.stringify(value)
  if (sig === outsideShown) return
  await $.state.set(OUTSIDE, value)
  outsideShown = sig
}

const API_EVERY_MS = 15 * 60_000
const API_RETRY_MS = 5 * 60_000
const API_VERSION = '2023-06-01'
const apiKeyPath = () => `${home}/.claude/mods-state/side-panel-admin-key.txt`
const apiConfigPath = () => `${home}/.claude/mods-state/side-panel-api-credit-config.json`
let apiTryAt = -Infinity
let apiWhy = ''

async function apiRefresh($: EngineInterface, now: number) {
  if (now - apiTryAt < API_RETRY_MS) return
  if (!(await $.fs.exists(apiKeyPath()))) return
  try {
    const old = JSON.parse(String(await $.fs.read(apiCreditPath()))) as { updated_at?: unknown } | null
    const at = Date.parse(String(old?.updated_at ?? ''))
    if (Number.isFinite(at) && now - at < API_EVERY_MS) return
  } catch {

  }
  apiTryAt = now
  let why = ''
  try {
    const key = String(await $.fs.read(apiKeyPath())).trim()
    const cfg = apiConfigFrom(
      (await $.fs.exists(apiConfigPath())) ? (JSON.parse(String(await $.fs.read(apiConfigPath()))) as unknown) : null,
    )
    const json = (r: { ok: boolean; status: number; text: string }, what: string) => {
      if (!r.ok) throw new Error(`${what} ${r.status}`)
      return JSON.parse(r.text) as unknown
    }
    const names: Record<string, string> = {}
    const spaces = json(await $.http.fetch('https://api.anthropic.com/v1/organizations/workspaces?include_default=true&limit=100', { headers: { 'x-api-key': key, 'anthropic-version': API_VERSION }, timeoutMs: 30_000 }), '/v1/organizations/workspaces') as { data?: { id?: string; name?: string }[] }
    for (const w of spaces.data ?? []) if (w.id && w.name) names[w.id] = w.name
    const { startAt, endAt } = apiPeriod(now, cfg.creditDay)
    const buckets: Parameters<typeof apiFileFrom>[0][number][] = []
    let page = ''
    for (let i = 0; i < 6; i++) {
      const q = `starting_at=${startAt}&ending_at=${endAt}&group_by[]=workspace_id&limit=31${page ? `&page=${encodeURIComponent(page)}` : ''}`
      const rep = json(await $.http.fetch(`https://api.anthropic.com/v1/organizations/cost_report?${q}`, { headers: { 'x-api-key': key, 'anthropic-version': API_VERSION }, timeoutMs: 30_000 }), '/v1/organizations/cost_report') as { data?: typeof buckets; has_more?: boolean; next_page?: string }
      buckets.push(...(rep.data ?? []))
      if (!rep.has_more || !rep.next_page) break
      page = rep.next_page
    }
    await $.fs.write(apiCreditPath(), `${JSON.stringify(apiFileFrom(buckets, names, cfg, now))}\n`)
  } catch (err) {

    why = cut(String(err).replace(/sk-ant-[A-Za-z0-9_-]+/g, '<key>'), 160)
  }
  if (why && why !== apiWhy) await log($, `api credit: no refresh: ${why}`)
  apiWhy = why
}

const GEMINI_EVERY_MS = 2 * 60_000
const GEMINI_AFTER_RUN_MS = 20_000
const GEMINI_RETRY_MS = 30_000
const geminiPath = () => `${home}/.claude/mods-state/side-panel-gemini-usage.json`
/** The agy program, or '' when it is not installed: its Windows install, else the first agy on PATH, in /snap/bin or ~/.local/bin. */
async function findAgy($: EngineInterface): Promise<string> {
  if (onWindows()) return firstThere($, agyPlaces(home, undefined, true))
  for (const p of agyPlaces(home, await $.env.get('PATH').catch(() => undefined), false))
    if ((await $.fs.stat(p).catch(() => null))?.kind === 'file') return p
  return ''
}

const AGY_ROOT_MS = 60_000
let agyRoot = ''
let agyRootAt = -Infinity

/** The folder agy keeps its logs and runs in: of the places it may be, the one whose runs or logs changed last (looked up once a minute). */
async function findAgyRoot($: EngineInterface): Promise<string> {
  const now = await $.clock.now()
  if (agyRoot && now - agyRootAt < AGY_ROOT_MS) return agyRoot
  const places = agyDataPlaces(home, onWindows())
  let best = places[0]!
  let bestAt = -Infinity
  for (const p of places) {
    const at = Math.max(...(await Promise.all(['brain', 'log'].map(d => $.fs.stat(`${p}/${d}`).then(st => st.mtimeMs, () => -Infinity)))))
    if (at > bestAt) {
      best = p
      bestAt = at
    }
  }
  agyRoot = best
  agyRootAt = now
  return best
}
let geminiAsking = false
let geminiDue = false

type GeminiKept = { at?: unknown; readAt?: unknown; text?: unknown; windows?: unknown; email?: unknown; successAt?: unknown; failedAt?: unknown }

// ---- Gemini usage through the Antigravity CLI (agy), only with the gemini setting on ----
async function geminiEmail($: EngineInterface): Promise<string> {
  const dir = `${await findAgyRoot($)}/log`
  try {
    const marker = 'OAuth: authenticated successfully as '
    const logs = (await $.fs.list(dir)).filter(f => f.kind === 'file' && /^cli-[\d_]+\.log$/.test(f.name)).map(f => f.name).sort().reverse().slice(0, 5)
    for (const name of logs) {
      let text = ''
      try {
        await feedFile($, `${dir}/${name}`, part => { text += part }, marker)
      } catch {
        continue
      }
      const found = [...text.matchAll(/OAuth: authenticated successfully as ([^\s@]+@[^\s@]+)[ \t]*\r?$/gm)].pop()?.[1]
      if (found) return found
    }
    return ''
  } catch {
    return ''
  }
}

const keptWindows = (v: unknown): OutsideWindow[] =>
  Array.isArray(v)
    ? v.filter((w): w is OutsideWindow => !!w && typeof w.name === 'string' && typeof w.pct === 'number' && typeof w.resetAt === 'number')
    : []

function providerRingTable(text: string, table?: OutsideTable, label = 'Gemini'): OutsideTable {
  const rows = (['5h', 'Weekly'] as const).map(window => {
    const name = window === '5h' ? '5h session' : window
    const row = table?.rows.find(r => (r.name === name || r.name === window) && typeof r.pct === 'number')
    if (row) return row
    const match = (window === '5h' ? /\b5h (\d+)%/i : /\bWeekly (\d+)%/i).exec(text)
    return { name, pct: match ? Number(match[1]) : null, past: false, reset: '' }
  })
  return { label: table?.label ?? label, rows, age: table?.age || /\((\d+ (?:min|h) ago)\)$/.exec(text)?.[1] || '' }
}

function usableAnswer(answer: unknown): boolean {
  const a = answer as { status?: unknown; command?: { data?: { groups?: unknown } } } | null
  if (a?.status !== 'SUCCESS') return false
  const groups = a?.command?.data?.groups
  return Array.isArray(groups) && groups.some(g => {
    const buckets = (g as { buckets?: unknown } | null)?.buckets
    return Array.isArray(buckets) && buckets.length > 0
  })
}

async function readGeminiKept($: EngineInterface): Promise<GeminiKept> {
  try {
    if (await $.fs.exists(geminiPath())) return JSON.parse(String(await $.fs.read(geminiPath()))) as GeminiKept
  } catch {

  }
  return {}
}

async function geminiNow($: EngineInterface, now: number, refresh = true): Promise<{ text: string; table: OutsideTable | null; windows?: OutsideWindow[] }> {
  if (!settings.gemini) return { text: '', table: null }
  const kept = await readGeminiKept($)
  const at = typeof kept.at === 'number' ? kept.at : 0

  const readAt = typeof kept.readAt === 'number' ? kept.readAt : at
  const due = now - at >= GEMINI_EVERY_MS || (geminiDue && now - at >= GEMINI_AFTER_RUN_MS)
  if (refresh && due && !geminiAsking) {
    geminiDue = false
    void askGemini($, now).catch(err => log($, `gemini: usage: ${String(err)}`))
  }

  const successAt = typeof kept.successAt === 'number' ? kept.successAt : kept.text ? readAt : 0
  const failedAt = typeof kept.failedAt === 'number' ? kept.failedAt : 0
  if (!successAt && !failedAt) return { text: '', table: providerRingTable('') }
  if (failedAt && failedAt >= successAt && (!successAt || now - successAt > 60 * 60_000)) return { text: '', table: null }

  const label = typeof kept.email === 'string' && kept.email ? `Gemini · ${kept.email}` : 'Gemini'
  if (now - readAt >= 60 * 60_000) return { text: '', table: providerRingTable('', undefined, label) }
  const windows = keptWindows(kept.windows)
  const line = outsideText('Gemini', windows, now) || (typeof kept.text === 'string' ? kept.text : '')
  const text = line ? line + readingAge(readAt, now) : ''
  return { text, table: providerRingTable(text, outsideTable(label, windows, readAt, now) ?? undefined, label), windows }
}

async function askGemini($: EngineInterface, now: number) {
  if (!home || !settings.gemini) return
  geminiAsking = true
  const before = await readGeminiKept($)
  const keep = { ...before, readAt: before.readAt ?? before.at }
  const recordFailure = async () => {
    const t = await $.clock.now()
    await $.fs.write(geminiPath(), `${JSON.stringify({ ...keep, at: t - GEMINI_EVERY_MS + GEMINI_RETRY_MS, failedAt: t })}\n`).catch(() => undefined)
  }
  try {
    const agy = await findAgy($)
    if (!agy) {
      await recordFailure()
      return
    }

    await $.fs.write(geminiPath(), `${JSON.stringify({ ...keep, at: now })}\n`)

    const { stdout: out, exitCode } = await $.process.run([agy, '-p', '/usage', '--output-format', 'json', '--print-timeout', '1m'], {
      env: { MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' },
      timeoutMs: 90_000,
    })
    if (exitCode !== 0) throw new Error(`agy /usage exited ${exitCode}`)
    const answer = JSON.parse(out.slice(out.indexOf('{')), quotaReviver) as unknown
    if (!usableAnswer(answer)) throw new Error('no usable agy usage answer')
    const done = await $.clock.now()
    const email = (await geminiEmail($)) || (typeof before.email === 'string' ? before.email : '')
    await $.fs.write(geminiPath(), `${JSON.stringify({ at: done, readAt: done, successAt: done, text: geminiLine(answer), windows: geminiWindows(answer), email })}\n`)
    outsideAt = 0
  } catch (err) {

    await recordFailure()
    throw err
  } finally {
    geminiAsking = false
  }
}

async function paceTick($: EngineInterface) {
  void outsideTick($).catch(err => log($, `chatgpt: ${String(err)}`))
  if (paceDirty && account) {
    paceDirty = false
    const had = await readPace($).catch(() => '')
    const text = `${JSON.stringify(paceHistory)}\n`
    if (text !== had) await $.fs.write(pacePath(), text).catch(err => log($, `pace: not written: ${String(err)}`))
  }
  const now = await $.clock.now()
  if (!nextStale && now - nextAt < NEXT_EVERY_MS) return
  nextStale = false
  nextAt = now

  const readings = { five_hour: quotaWindows[0]?.last ?? null, seven_day: quotaWindows[1]?.last ?? null }

  const text = SHOW_NEXT_LINE ? nextLimitText(now, nextLimit(now, readings, paceHistory)) : ''
  const v = text ? { text } : null
  const sig = JSON.stringify(v)
  if (sig === nextShown) return
  nextShown = sig
  await $.state.set(NEXT, v)
}

async function shareFable($: EngineInterface, now: number) {
  if (!account || (!fableReading && !fableRefusal)) return
  const body = {
    percent: fableReading?.percent ?? null,
    resetsAt: fableReading?.resetsAt ?? 0,
    at: fableReading?.at ?? 0,
    refusedAt: fableRefusal?.at ?? 0,
    refusedUntil: fableRefusal?.resetsAt ?? 0,
  }
  const sig = `${body.percent}|${body.resetsAt}|${body.refusedAt}|${body.refusedUntil}`
  if (sig === fableSharedSig && now - fableSharedAt < SHARE_TOUCH_MS) return
  fableSharedSig = sig
  fableSharedAt = now
  const whole = typeof body.percent === 'number' ? Math.round(body.percent) : -1

  if (whole !== fableLoggedPercent && whole >= 0) log($, `fable: window ${whole}%`)
  fableLoggedPercent = whole
  await $.fs.write(fableSharedPath(), `${JSON.stringify(body)}\n`).catch(err => log($, `fable: share: ${String(err)}`))
}

async function readSharedFable($: EngineInterface) {
  if (!account || !(await $.fs.exists(fableSharedPath()))) return
  const v = JSON.parse(String(await $.fs.read(fableSharedPath()))) as { percent?: unknown; resetsAt?: unknown; at?: unknown; refusedAt?: unknown; refusedUntil?: unknown } | null
  if (!v || typeof v !== 'object') return
  const at = finite(v.at)
  if (at > (fableReading?.at ?? 0)) {
    fableReading = { percent: typeof v.percent === 'number' && Number.isFinite(v.percent) ? v.percent : null, resetsAt: finite(v.resetsAt), at }
    fableSharedAt = at
    fableLoggedPercent = typeof fableReading.percent === 'number' ? Math.round(fableReading.percent) : -1
  }
  const refusedAt = finite(v.refusedAt)
  if (refusedAt > (fableRefusal?.at ?? 0)) fableRefusal = { at: refusedAt, resetsAt: finite(v.refusedUntil) }
  fableSharedSig = `${fableReading?.percent ?? null}|${fableReading?.resetsAt ?? 0}|${fableRefusal?.at ?? 0}|${fableRefusal?.resetsAt ?? 0}`
}

async function fableOverride($: EngineInterface): Promise<FableOverride | null> {
  if (!fableTest) return null
  try {
    if (!(await $.fs.exists(fableTestPath()))) return null
    return fableOverrideOf(String(await $.fs.read(fableTestPath())))
  } catch {
    return null
  }
}

async function fableNow($: EngineInterface): Promise<FableUse> {
  return fableUsable(await $.clock.now(), fableReading, fableRefusal, await fableOverride($))
}

async function readFableMark($: EngineInterface) {
  if (fableMarkRead || !sessionId) return
  fableMarkRead = true
  try {
    if (!(await $.fs.exists(fableMarkPath()))) return
    const v = JSON.parse(String(await $.fs.read(fableMarkPath()))) as Partial<FableMark> | null
    fableMark = v && typeof v === 'object' && typeof v.from === 'string' ? { at: finite(v.at), from: v.from, effort: typeof v.effort === 'string' ? v.effort : '', carried: v.carried === true } : null
  } catch (err) {
    void log($, `fable: mark not read: ${String(err)}`)
  }
}

async function writeFableMark($: EngineInterface, mark: FableMark | null) {
  fableMark = mark
  if (!sessionId) return
  await $.fs.write(fableMarkPath(), `${JSON.stringify(mark)}\n`).catch(err => log($, `fable: mark not written: ${String(err)}`))
}

async function showFable($: EngineInterface, until: number | null) {
  const v = until === null ? null : { until }
  const sig = JSON.stringify(v)
  if (sig === fableShown) return
  fableShown = sig
  await $.state.set(FABLE_OVER, v).catch(err => log($, `fable: line: ${String(err)}`))
}

async function fableRun($: EngineInterface, command: string, args: string): Promise<string> {
  let timer: { cancel: () => void } | null = null
  const run = $.command.run({ command, args })

  run.catch(() => undefined)
  const late = new Promise<never>((_, reject) => {
    timer = $.clock.after(FABLE_RUN_MS, () => reject(new Error(`/${command} did not answer in ${FABLE_RUN_MS / 1000} s`)))
  })
  try {
    const r = (await Promise.race([run, late])) as { text?: unknown } | undefined
    return typeof r?.text === 'string' ? r.text : ''
  } finally {
    ;(timer as { cancel: () => void } | null)?.cancel()
  }
}

const EFFORT_OF_WORD: Record<string, string> = { low: 'low', medium: 'medium', high: 'high', extra: 'xhigh', max: 'max' }

async function fableEffortBefore($: EngineInterface): Promise<string> {
  try {
    const rows = (await $.state.get(SPLIT)).value?.rows ?? []
    const lead = rows.find(r => r.role === 'lead' && isFableModel(r.model))
    return (lead && EFFORT_OF_WORD[lead.effort.trim().toLowerCase()]) || FABLE_EFFORT
  } catch {
    return FABLE_EFFORT
  }
}

async function fableMove($: EngineInterface, model: string, effort: string): Promise<boolean> {
  const said = await fableRun($, 'model', model)
  const now = await $.session.model().catch(() => '')
  if (!sameModel(now, model)) {
    await log($, `fable: /model ${model} did not take (now ${now || 'unknown'}): ${cut(oneLine(said), 160)}`)
    return false
  }
  await fableRun($, 'effort', effort).catch(err => log($, `fable: /effort ${effort} failed: ${cut(oneLine(String(err)), 160)}`))
  return true
}

async function fableCheck($: EngineInterface, where: string): Promise<'over' | 'back' | 'forget' | 'none'> {
  if (off || !settings.fableSwitch || fableBusy || turnOn || !sessionId) return 'none'
  fableBusy = true
  try {
    await readFableMark($)
    const use = await fableNow($)

    if (use.usable && !fableMark) {
      await showFable($, null)
      return 'none'
    }
    const now = await $.clock.now()
    if (fableFailedAt && now - fableFailedAt < FABLE_RETRY_MS) return 'none'

    const failed = () => {
      fableFailedAt = where === 'start' ? now - FABLE_RETRY_MS + 30_000 : now
    }
    const model = await $.session.model().catch(() => '')
    const step = fableStep(model, use.usable, fableMark)
    fableCares = isFableModel(model) || (fableMark !== null && step !== 'forget')
    if (step === 'none') {
      await showFable($, fableMark && !use.usable ? use.until : null)
      return 'none'
    }
    if (!(await stillMine($))) return 'none'
    const base = `fable: chat ${sessionId} (${where})`
    if (step === 'forget') {
      await writeFableMark($, null)
      await showFable($, null)
      await log($, `${base} now on ${model}, not this mod's doing: left alone, the mark is gone`)
      return 'forget'
    }
    try {
      if (step === 'over') {

        const had = fableMark
        const mark: FableMark = had ?? { at: now, from: model, effort: await fableEffortBefore($), carried: false }
        await writeFableMark($, mark)
        if (!(await fableMove($, OVER_MODEL, OVER_EFFORT))) {
          if (!had) await writeFableMark($, null)
          failed()
          return 'none'
        }
        fableFailedAt = 0
        const when = fableLine(use.until, now)
        await showFable($, use.until)
        say($, when)
        await log($, `${base} Fable over (${use.why}): now ${OVER_MODEL} at ${OVER_EFFORT}, was ${mark.from} at ${mark.effort}${use.until ? `, until ${new Date(use.until).toISOString()}` : ''}`)
        return 'over'
      }
      const to = fableBackModel(fableMark)
      const effort = fableBackEffort(fableMark)
      if (!(await fableMove($, to, effort))) {
        failed()
        return 'none'
      }
      fableFailedAt = 0
      await writeFableMark($, null)
      await showFable($, null)
      say($, `Fable usage is back: this chat runs on ${shortModel(to)} again.`)
      await log($, `${base} Fable usable again: back on ${to} at ${effort}`)
      return 'back'
    } catch (err) {
      failed()
      await log($, `${base} ${step} failed: ${cut(oneLine(err instanceof Error ? err.message : String(err)), 200)}`)
      return 'none'
    }
  } finally {
    fableBusy = false
  }
}

async function fableAtStart($: EngineInterface) {
  fableReading = null
  fableRefusal = null
  fableSharedSig = ''
  fableSharedAt = 0
  fableLoggedPercent = -1
  fableMark = null
  fableMarkRead = false
  fableBusy = false
  fableFailedAt = 0
  turnBegan = 0
  turnModel = ''
  fableTest = !!(await $.env.get('SIDE_PANEL_FABLE_TEST').catch(() => undefined))

  fableShown = JSON.stringify((await $.state.get(FABLE_OVER).catch(() => ({ value: null }))).value ?? null)
  fableRingKey = ''
  fableRingTimer?.cancel()
  fableRingTimer = null
  fableRingSig = JSON.stringify((await $.state.get(FABLE_RING).catch(() => ({ value: null }))).value ?? null)
  await readSharedFable($).catch(err => log($, `fable: shared: ${String(err)}`))

  await showFableRing($).catch(err => log($, `fable: ring: ${String(err)}`))
  await readFableMark($)
  fableCares = isFableModel(await $.session.model().catch(() => '')) || fableMark !== null
  await fableCheck($, 'start')
}

async function fableRows($: EngineInterface): Promise<string> {
  const path = chatPath ?? (chatCwd ? await transcriptOf($, chatCwd).catch(() => null) : null)
  if (!path || !(await $.fs.exists(path).catch(() => false))) return ''
  let text = ''
  await feedFile($, path, piece => (text += piece), FABLE_REFUSAL_WORDS)
  return text
}

async function fableAtTurnEnd($: EngineInterface, e: { reason?: string; isAborted?: boolean }, saved: boolean) {
  if (off || !sessionId) return
  const began = turnBegan
  const startedOn = turnModel
  await readFableMark($)
  const now = await $.clock.now()
  const model = await $.session.model().catch(() => '')

  const died = e.reason !== 'answer' && isFableModel(startedOn || model)
  const moved = isFableModel(startedOn) && model !== '' && !isFableModel(model) && !fableMark
  let carry = false
  if (died || moved) {
    const found = fableRefusalOf(await fableRows($).catch(() => ''), began ? began - 2_000 : 0)
    if (found?.kind === 'refused' && died) {
      fableRefusal = { at: now, resetsAt: found.resetsAt }
      await shareFable($, now)
      await log($, `fable: chat ${sessionId} a turn died on the Fable limit${found.resetsAt ? `, resets ${new Date(found.resetsAt).toISOString()}` : ''}`)
      carry = !e.isAborted && !saved
    } else if (found?.kind === 'swapped' && moved) {

      fableRefusal = { at: now, resetsAt: 0 }
      await shareFable($, now)
      await writeFableMark($, { at: now, from: found.from || startedOn, effort: await fableEffortBefore($), carried: true })
      if (!sameModel(model, OVER_MODEL)) await fableMove($, OVER_MODEL, OVER_EFFORT).catch(err => log($, `fable: ${String(err)}`))
      else await fableRun($, 'effort', OVER_EFFORT).catch(err => log($, `fable: /effort ${OVER_EFFORT} failed: ${cut(oneLine(String(err)), 160)}`))
      const use = await fableNow($)
      await showFable($, use.usable ? 0 : use.until)
      await log($, `fable: chat ${sessionId} the engine moved it to ${model} itself: taken over, ${OVER_EFFORT} effort`)
    }
  }
  await fableCheck($, 'turn end')

  const mark = fableMark as FableMark | null
  if (!carry || !mark || mark.carried || turnOn) return
  if (!sameModel(await $.session.model().catch(() => ''), OVER_MODEL) || !(await stillMine($))) return
  await writeFableMark($, { ...mark, carried: true })
  try {
    await $.prompt.submit({ text: FABLE_CARRY_ON })
    await log($, `fable: chat ${sessionId} carried on after the refusal`)
  } catch (err) {
    await log($, `fable: chat ${sessionId} the carry-on message was refused: ${cut(oneLine(err instanceof Error ? err.message : String(err)), 120)}`)
  }
}

const SAVE_COMMAND = 'handoff'
const SAVE_AT = { five_hour: 95, seven_day: 97 } as const

const PACE_AT = 95
const PACE_AHEAD_MS = 60_000

const PACE_GAP_MS = 60_000
const PACE_KEEP_MS = 10 * 60_000

const SAME_WINDOW_MS = 60 * 60_000

const SAVE_RETRY_MS = 3 * 60_000
const SAVE_TRIES = 5

const WARM_MS = 60 * 60_000

type Provider = 'ChatGPT' | 'Gemini'
type SaveKind = QuotaWindow['kind'] | `${Provider}_${QuotaWindow['kind']}`
type SaveWindow = { kind: SaveKind; last: Reading | null; seen?: Reading[] }
type SaveHit = { kind: SaveKind; percent: number; resetsAt: number; why: 'limit' | 'pace' }
type SaveSent = Record<QuotaWindow['kind'], number | null> & Partial<Record<SaveKind, number | null>>
const OUTSIDE_SAME_WINDOW_MS = 10 * 60_000
const fiveHour = (kind: SaveKind) => kind.endsWith('five_hour')
const sameSaveWindow = (kind: SaveKind, a: number, b: number) =>
  kind === 'five_hour' || kind === 'seven_day' ? sameWindow(a, b) : Math.abs(a - b) <= OUTSIDE_SAME_WINDOW_MS
let outsideSaveWindows: SaveWindow[] = []

function providerWindows(provider: Provider, accounts: OutsideWindow[][], now: number): SaveWindow[] {
  if (!accounts.length) return []
  return (['five_hour', 'seven_day'] as const).flatMap(kind => {
    const name = kind === 'five_hour' ? '5h' : 'Weekly'
    const rows = accounts.flatMap(ws => ws.filter(w => w.name === name).slice(0, 1))
    if (rows.length !== accounts.length || rows.some(w => w.resetAt <= now || w.pct < SAVE_AT[kind])) return []
    return [{ kind: `${provider}_${kind}` as const, last: { percent: Math.min(...rows.map(w => w.pct)), resetsAt: Math.min(...rows.map(w => w.resetAt)), at: now } }]
  })
}

function quotaReviver(key: string, value: unknown): unknown {
  if (typeof value !== 'number' || (key !== 'used_percent' && key !== 'remaining_fraction')) return value
  const used = key === 'used_percent' ? value : (1 - value) * 100
  if (!Object.values(SAVE_AT).some(line => used < line && Math.round(used) === line)) return value
  return key === 'used_percent' ? Math.floor(used) : 1 - Math.floor(used) / 100
}

let saveSent: SaveSent = { five_hour: null, seven_day: null }

let saveReady = false

let turnOn = false

let savePending: SaveHit[] = []

type SaveRetry = { resetsAt: number; until: number; tries: number }
let saveRetry: Partial<Record<SaveKind, SaveRetry | null>> = { five_hour: null, seven_day: null }
let saveTimer: { cancel: () => void } | null = null

let saveTells = 0
let saveInTurn = false

let lastReplyAt: number | null = null
let replyRead = false

let coldLogged: SaveSent = { five_hour: null, seven_day: null }

const saveBusy = () => turnOn
const sameWindow = (a: number, b: number) => Math.abs(a - b) < SAME_WINDOW_MS

const warmByReply = (now: number) => lastReplyAt !== null && now - lastReplyAt < WARM_MS

const saveWarm = (now: number) => turnOn || (turnsHere && warmByReply(now))

function noteReply(at: number | null) {
  if (at !== null && Number.isFinite(at) && (lastReplyAt === null || at > lastReplyAt)) lastReplyAt = at
}

const turnsPath = () => `${home}/.claude/mods-state/side-panel-turns/${sessionId}.json`

let turnsHere = false
let turnsSeat: string | null = null
let turnsStamped = 0
let turnsFailed = false

async function stampTurns($: EngineInterface) {
  if (!account || !sessionId) return
  const at = await $.clock.now()
  turnsStamped = at
  turnsHere = true
  turnsSeat = account
  await $.fs.write(turnsPath(), `${JSON.stringify({ account, at })}\n`).catch(err => log($, `turns: ${String(err)}`))
}

async function readTurns($: EngineInterface) {
  if (!account || !sessionId) {
    turnsHere = true
    return
  }
  let v: { account?: unknown; at?: unknown } | null = null
  try {
    if (await $.fs.exists(turnsPath())) v = JSON.parse(String(await $.fs.read(turnsPath()))) as { account?: unknown; at?: unknown }
  } catch (err) {

    if (!turnsFailed) void log($, `turns: ${String(err)}`)
    turnsFailed = true
    return
  }
  const seat = v && typeof v.account === 'string' && v.account ? v.account : null
  const at = v && typeof v.at === 'number' && Number.isFinite(v.at) ? v.at : 0

  if (turnsStamped && at < turnsStamped) return
  turnsSeat = seat
  turnsHere = seat === account
}

function sentOf(v: unknown): SaveSent {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
  const sent: SaveSent = { five_hour: n(o.five_hour), seven_day: n(o.seven_day) }
  for (const provider of ['ChatGPT', 'Gemini'] as const) for (const window of ['five_hour', 'seven_day'] as const) {
    const key = `${provider}_${window}` as const
    const reset = n(o[key])
    if (reset !== null) sent[key] = reset
  }
  return sent
}

function noteReading($: EngineInterface, w: QuotaWindow, r: Reading) {
  w.last = r
  const kept = w.seen.filter(x => r.at - x.at <= PACE_KEEP_MS)
  const newest = kept[kept.length - 1]
  const moved = !newest || newest.percent !== r.percent || !sameWindow(newest.resetsAt, r.resetsAt)
  w.seen = (moved ? [...kept, r] : kept).slice(-40)
  void checkSave($).catch(err => log($, `save: ${String(err)}`))
}

function saveHit(w: SaveWindow, now: number): SaveHit | null {
  const r = w.last
  if (!r) return null

  if (r.resetsAt > 0 && r.resetsAt <= now) return null
  const sent = saveSent[w.kind]
  if (sent != null && sameSaveWindow(w.kind, sent, r.resetsAt)) return null

  const hold = saveRetry[w.kind]
  if (hold && now < hold.until && sameSaveWindow(w.kind, hold.resetsAt, r.resetsAt)) return null
  if (savePending.some(p => p.kind === w.kind && sameSaveWindow(w.kind, p.resetsAt, r.resetsAt))) return null
  if (r.percent >= SAVE_AT[fiveHour(w.kind) ? 'five_hour' : 'seven_day']) return { kind: w.kind, percent: r.percent, resetsAt: r.resetsAt, why: 'limit' }
  if (w.kind !== 'five_hour' || !w.seen) return null

  const before = [...w.seen].reverse().find(x => r.at - x.at >= PACE_GAP_MS && sameWindow(x.resetsAt, r.resetsAt))
  if (!before) return null
  const perMinute = (r.percent - before.percent) / ((r.at - before.at) / 60_000)
  if (perMinute > 0 && r.percent + perMinute * (PACE_AHEAD_MS / 60_000) >= PACE_AT) {
    return { kind: w.kind, percent: r.percent, resetsAt: r.resetsAt, why: 'pace' }
  }
  return null
}

function stillDue(h: SaveHit, now: number) {
  const r = [...quotaWindows, ...outsideSaveWindows].find(x => x.kind === h.kind)?.last
  return !!r && sameSaveWindow(h.kind, r.resetsAt, h.resetsAt) && !(r.resetsAt > 0 && r.resetsAt <= now)
}

function current(h: SaveHit): SaveHit {
  const r = [...quotaWindows, ...outsideSaveWindows].find(x => x.kind === h.kind)?.last
  return r && sameSaveWindow(h.kind, r.resetsAt, h.resetsAt) ? { ...h, percent: r.percent } : h
}

function saveWords(h: SaveHit) {
  const provider = h.kind.startsWith('ChatGPT_') ? 'ChatGPT' : h.kind.startsWith('Gemini_') ? 'Gemini' : 'Claude'
  const window = fiveHour(h.kind) ? '5-hour' : 'weekly'
  const reset = resetParts(h.resetsAt)

  const when = reset ? (fiveHour(h.kind) ? reset.time : `${reset.day} ${reset.time}`) : ''
  const args = `auto ${provider}${provider === 'Claude' ? '' : ' only'}: ${window} at ${h.percent}%${when ? `, resets ${when}` : ''}`
  return {
    args,
    note:
      `Side Panel: ${provider} ${window} usage at ${h.percent}%${when ? ` (resets ${when})` : ''}. ` +
      (provider === 'Claude' ? `Run /${SAVE_COMMAND} SAVE now.` : `Run /${SAVE_COMMAND} SAVE for ${provider} work only.`),

    message: `Side Panel: run /${SAVE_COMMAND} ${args}`,
  }
}

function markSent(hits: SaveHit[]) {
  saveTells += 1
  for (const h of hits) saveSent[h.kind] = h.resetsAt
  savePending = savePending.filter(p => !hits.some(h => h.kind === p.kind))
}

const writeSent = ($: EngineInterface) => put('save', saveSent, () => $.state.set(SAVE, { ...saveSent })).catch(err => log($, `save: ${String(err)}`))

// ---- Optional nudge to run /handoff at 95% of a window (setting autoSave) ----
async function checkSave($: EngineInterface) {
  if (off || !settings.autoSave || !saveReady) return

  if (!(await stillMine($))) return
  const now = await $.clock.now()
  const hits = [...quotaWindows, ...outsideSaveWindows].flatMap(w => {
    const h = saveHit(w, now)
    return h ? [h] : []
  })
  if (!hits.length) return
  if (saveBusy()) {
    savePending.push(...hits)
    return
  }

  if (!replyRead) return
  if (!saveWarm(now)) {
    await logCold($, hits, now)
    return
  }
  await tellChat($, hits, 'idle')
}

async function logCold($: EngineInterface, hits: SaveHit[], now: number) {
  const fresh = hits.filter(h => {
    const was = coldLogged[h.kind]
    return was == null || !sameSaveWindow(h.kind, was, h.resetsAt)
  })
  const hit = fresh[0]
  if (!hit) return
  for (const h of fresh) coldLogged[h.kind] = h.resetsAt
  const last = lastReplyAt === null ? 'no reply yet' : `last reply ${minuteText(now - lastReplyAt)} ago`

  const why = warmByReply(now) && !turnsHere ? `cold here (${turnsSeat ? 'its turns run in another app' : 'no turn of its own here yet'})` : `cold (${last})`
  await log($, `save: chat ${sessionId || '-'} ${hit.kind} at ${hit.percent}% (${hit.why}), ${why}: not told now, told at its next turn`)
}

async function tellChat($: EngineInterface, hits: SaveHit[], when: 'idle' | 'turn end') {
  const hit = hits[0]
  if (!hit) return
  const before = { ...saveSent }
  markSent(hits)
  await writeSent($)
  const { args, message } = saveWords(hit)
  const base = `save: chat ${sessionId || '-'} ${hit.kind} at ${hit.percent}% (${hit.why}), ${when}`
  try {
    await $.command.run({ command: SAVE_COMMAND, args })
    await log($, `${base}: /${SAVE_COMMAND} ${args}`)
    return
  } catch (err) {
    const refused = cut(oneLine(err instanceof Error ? err.message : String(err)), 80)

    try {
      await $.prompt.submit({ text: message })
      await log($, `${base}: /${SAVE_COMMAND} refused (${refused}), sent as a message`)
    } catch (err2) {

      const again = await holdSave($, hits, before)
      await log($, `${base}: not sent, /${SAVE_COMMAND} refused (${refused}), message refused (${cut(oneLine(String(err2)), 80)}), ${again}`)
    }
  }
}

async function holdSave($: EngineInterface, hits: SaveHit[], before: SaveSent) {
  const now = await $.clock.now()
  let gaveUp = true
  for (const h of hits) {
    const had = saveRetry[h.kind]
    const tries = (had && sameSaveWindow(h.kind, had.resetsAt, h.resetsAt) ? had.tries : 0) + 1

    saveRetry[h.kind] = { resetsAt: h.resetsAt, until: now + SAVE_RETRY_MS - 1000, tries }

    if (tries >= SAVE_TRIES) continue
    saveSent[h.kind] = before[h.kind] ?? null
    gaveUp = false
  }
  await writeSent($)
  if (gaveUp) return `giving up after ${SAVE_TRIES} tries`
  saveTimer?.cancel()
  saveTimer = clockAfter($, SAVE_RETRY_MS, () => {
    saveTimer = null
    void checkSave($).catch(err => log($, `save: ${String(err)}`))
  })
  return `trying again in ${SAVE_RETRY_MS / 60_000} minutes`
}

async function withSave<R>($: EngineInterface, r: R): Promise<R> {
  if (off || !savePending.length || !r || typeof r !== 'object' || 'deny' in (r as object)) return r
  const now = await $.clock.now()
  const due = savePending.filter(h => stillDue(h, now))

  savePending = []
  const hit = due[0] && current(due[0])
  if (!hit) return r
  markSent(due)
  saveInTurn = true
  void writeSent($)
  void log($, `save: chat ${sessionId || '-'} ${hit.kind} at ${hit.percent}% (${hit.why}), context line after a tool result`)
  const had = (r as { context?: readonly string[] }).context ?? []
  return { ...r, context: [...had, saveWords(hit).note] }
}

async function saveAtTurnEnd($: EngineInterface) {
  if (off || !settings.autoSave || !savePending.length) return false
  const now = await $.clock.now()
  const due = savePending.filter(h => stillDue(h, now))
  savePending = []
  if (due.length) await tellChat($, due.map(current), 'turn end')
  return due.length > 0
}

let liveNow: number | null = null

let railUsed: number | null = null
let shrinkSeen: number | null = null

let liveSet: number | null = null

const SHRINK_MIN = 5000
// ---- Context fill and compaction ----
async function setLive($: EngineInterface, tokens: number | undefined) {
  const v = typeof tokens === 'number' && tokens > 0 ? tokens : null

  if (v === null && liveNow !== null && railAt) railOutOfDate($)
  liveNow = v
  await put('live', v, () => $.state.set(LIVE, v))

  const before = liveSet
  liveSet = v
  const under = (n: number | null) => v !== null && n !== null && v < n - SHRINK_MIN
  if ((under(railUsed) || under(before)) && v !== shrinkSeen) {
    shrinkSeen = v
    await log($, `rail: the window shrank from ${Math.max(railUsed ?? 0, before ?? 0)} to ${v}, read again`)
    exactTried = false
    void refreshRail($).catch(err => log($, `rail: ${String(err)}`))
  }
}

async function dropLive($: EngineInterface, why?: string) {
  if (liveNow === null && liveSet === null) return
  if (why) await log($, `rail: ${why}: the live fill (${liveNow ?? liveSet}) is dropped`)
  liveNow = null
  await setLive($, undefined)
}

async function afterCompact($: EngineInterface, why: string) {
  await dropLive($, why)
  exactTried = false
  await refreshRail($)
}

let compactTurn = false

let chatPath: string | null = null
let chatCwd = ''

const fileCounts = new Map<string, { size: number; mtimeMs: number; count: FileCount }>()
let chatFilesTotal: Priced | null = null

let engineUsd: number | null = null
let engineAtCount = 0
let liveTokens = 0
let liveAtCount = 0

let liveUsd = 0
let liveUsdAtCount = 0
let countRun: Promise<void> | null = null
let countAgain = false
let countTimer: { cancel: () => void } | null = null

const COUNT_DELAY_MS = 2000

const shownCost = () =>
  chatFilesTotal === null
    ? null
    : Math.round((chatFilesTotal.usd + Math.max(0, liveUsd - liveUsdAtCount, (engineUsd ?? engineAtCount) - engineAtCount)) * 100) / 100

const liveResponseUsd = (model: string, u: FileUsage) => (outsideModel(model) ? outsideUsd(model, u) ?? 0 : responseUsd(model, u))

const shownTokens = () => (chatFilesTotal === null ? null : chatFilesTotal.tokens + liveTokens - liveAtCount)

const writeTokens = ($: EngineInterface) =>
  afterDraw($, 'tokens', async () => {
    const total = shownTokens()
    await put('tokens', total, () => $.state.set(TOKENS, { total }))
  })

async function writeTotals($: EngineInterface) {
  costNow = shownCost()
  await put('cost', costNow, () => $.state.set(COST, { usd: costNow }))
  writeTokens($)
}

let splitNow: ChatSplit | null = null
let advisorNow: AdvisorInfo | null = null
function writeTeam($: EngineInterface) {
  afterDraw($, 'split', async () => {
    const value = splitNow
    await put('split', value, () => setSplit($, value))
  })
  afterDraw($, 'advisor', async () => {
    const value = advisorNow
    await put('advisor', value, () => setAdvisor($, value))
  })
}

async function chatFiles($: EngineInterface, path: string) {
  const out: { path: string; size: number; mtimeMs: number }[] = []
  const own = await $.fs.stat(path).catch(() => null)
  if (own) out.push({ path, size: own.size, mtimeMs: own.mtimeMs })
  const walk = async (dir: string, depth: number) => {
    for (const f of await $.fs.list(dir).catch(() => [])) {
      if (f.kind === 'dir' && depth < 3) await walk(`${dir}/${f.name}`, depth + 1)
      else if (f.kind === 'file' && /^agent-.*\.jsonl$/.test(f.name)) out.push({ path: `${dir}/${f.name}`, size: f.size, mtimeMs: f.mtimeMs })
    }
  }
  await walk(`${path.replace(/\.jsonl$/, '')}/subagents`, 0)
  return out
}

const earlierPaths = new Set<string>()

let earlierFiles = new Set<string>()

const earlierFound = new Map<string, string | null>()

let earlierSpans: Span[] = []
let earlierSaid = ''
let cardSaid = false
let cardEnv: (Parameters<typeof chatCardPath>[0] & { appData?: string }) | null = null

let cardFolders: string[] | null = null

let cardFound: string | null = null
let cardMissSaid = false

async function earlierTranscriptPaths($: EngineInterface): Promise<string[]> {
  if (!sessionId) return []

  cardEnv ??= {
    host: await $.env.get('CLAUDE_CODE_HOST_SESSION_ID').catch(() => undefined),
    account: await $.env.get('CLAUDE_CODE_ACCOUNT_UUID').catch(() => undefined),
    org: await $.env.get('CLAUDE_CODE_ORGANIZATION_UUID').catch(() => undefined),
    exec: await $.env.get('CLAUDE_CODE_EXECPATH').catch(() => undefined),
    appData: (await appDataDir($, home)) || undefined,
  }

  if (cardFolders === null && cardEnv.appData && !chatCardPath(cardEnv))
    cardFolders = (await $.fs.list(cardEnv.appData).catch(() => [])).filter(d => d.kind === 'dir' || d.isLink).map(d => d.name)
  const places = chatCardPaths(cardEnv, cardEnv.appData, cardFolders ?? [])
  if (!cardFound)
    for (const p of places)
      if (await $.fs.exists(p).catch(() => false)) {
        cardFound = p
        break
      }
  const card = cardFound

  if (!card && !cardMissSaid && (cardEnv.host ?? '').startsWith('local_')) {
    cardMissSaid = true
    await log(
      $,
      places.length
        ? `rewind: this chat's app card is not there (yet): ${places.join(', ')}`
        : `rewind: nowhere to look for this chat's app card: no CLAUDE_CODE_EXECPATH, and no Claude folder in the app data folder (${cardEnv.appData ?? 'not set'})`,
    )
  }

  let parsed: unknown = null
  if (card) {
    try {
      parsed = JSON.parse(String(await $.fs.read(card))) as unknown
    } catch (err) {
      if (!cardSaid) {
        cardSaid = true
        await log($, `rewind: the app card ${card} could not be read: ${String(err)}`)
      }
    }
  }
  const ids = earlierTranscripts(parsed, sessionId)
  const out: string[] = []
  for (const id of ids) {
    if (!earlierFound.has(id)) {

      const near = chatPath ? `${chatPath.replace(/[^/\\]*$/, '')}${id}.jsonl` : null
      earlierFound.set(id, near && (await $.fs.exists(near).catch(() => false)) ? near : await transcriptOf($, chatCwd, id))
    }
    const path = earlierFound.get(id)
    if (path) out.push(path)
  }
  const said = ids.map(id => `${id.slice(0, 8)}${earlierFound.get(id) ? '' : ' (no file)'}`).join(', ')
  if (said !== earlierSaid) {
    earlierSaid = said
    await log($, `rewind: this chat's earlier transcripts, from its app card: ${said || 'none'}`)
  }
  return out
}

function countCachePath(path: string): string | null {
  if (!sessionId || path === chatPath) return null
  const name = /agent-[^/\\]*\.jsonl$/.test(path) ? countCacheName(path) : earlierPaths.has(path) ? EARLIER_CACHE_NAME : null
  const owner = countCacheOwner(path)
  return name && owner ? `${home}/.claude/mods-state/side-panel-counts/${owner}/${name}` : null
}

const setCounting = ($: EngineInterface, value: Counting | null) =>
  put('counting', value, () => $.state.set(COUNTING, value)).catch(err => log($, `counting: ${String(err)}`))

function countChat($: EngineInterface): Promise<void> {
  if (countRun) {
    countAgain = true
    return countRun
  }
  countRun = (async () => {
    try {

      if (!(await stillMine($))) return
      do {
        countAgain = false

        await readCost($)
        const engineAt = engineUsd ?? 0
        const liveAt = liveTokens
        const liveUsdAt = liveUsd
        chatPath ??= await transcriptOf($, chatCwd)
        const list = chatPath ? await chatFiles($, chatPath) : []

        const own = list.length
        const earlier = await earlierTranscriptPaths($).catch(async err => {
          await log($, `rewind: ${String(err)}`)
          return [] as string[]
        })
        earlierPaths.clear()
        for (const p of earlier) earlierPaths.add(p)
        for (const p of earlier) list.push(...(await chatFiles($, p)))
        const earlierNow = new Set(list.slice(own).map(f => f.path))
        let read = 0
        let kept = 0
        const first = chatFilesTotal === null
        for (const [i, f] of list.entries()) {

          if (first && i % 20 === 0) await setCounting($, { done: i, of: list.length })
          const had = fileCounts.get(f.path)
          if (had && had.size === f.size && had.mtimeMs === f.mtimeMs) continue

          const whole = earlierPaths.has(f.path)

          const keep = countCachePath(f.path)
          if (!had && keep) {
            const cached = await $.fs
              .read(keep)
              .then(text => decodeCount(String(text), f.size, f.mtimeMs))
              .catch(() => null)
            if (cached && (!whole || cached.spans)) {
              fileCounts.set(f.path, { size: f.size, mtimeMs: f.mtimeMs, count: cached })
              kept += 1
              continue
            }
          }

          const counter = responseCounter(/agent-[^/\\]*\.jsonl$/.test(f.path))
          const turns = whole ? transcriptCounter() : null
          try {

            if (turns)
              await feedFile($, f.path, text => {
                counter.push(text)
                turns.push(text)
              })
            else await feedFile($, f.path, counter.push, /agent-[^/\\]*\.jsonl$/.test(f.path) ? HELPER_COUNT_MARKS : COUNT_MARKS)
          } catch (err) {
            await log($, `totals: ${f.path}: ${String(err)}`)
            continue
          }
          const count = counter.end()
          if (turns) count.spans = turns.spans()
          fileCounts.set(f.path, { size: f.size, mtimeMs: f.mtimeMs, count })
          read += 1
          if (keep) await $.fs.write(keep, encodeCount(f.size, f.mtimeMs, count)).catch(err => log($, `count cache: ${keep}: ${String(err)}`))
        }
        const listed = new Set(list.map(f => f.path))
        for (const p of fileCounts.keys()) if (!listed.has(p)) fileCounts.delete(p)

        earlierFiles = earlierNow
        const spansNow: Span[] = []
        for (const p of earlierNow) {
          const c = fileCounts.get(p)?.count
          if (!c) continue
          if (earlierPaths.has(p)) spansNow.push(...(c.spans ?? []))
          else if (c.first !== null && c.last !== null) spansNow.push([c.first, c.last])
        }
        const spansMoved = JSON.stringify(spansNow) !== JSON.stringify(earlierSpans)
        earlierSpans = spansNow
        if (spansMoved && pastSpans !== null) void syncTime($).catch(err => log($, `time: ${String(err)}`))

        await apiAgentsRead($).catch(err => log($, `api agents: ${cut(String(err), 120)}`))
        engineAtCount = engineAt
        liveAtCount = liveAt
        liveUsdAtCount = liveUsdAt
        await applyCounts($, `in ${list.length} files, ${read} read, ${kept} kept`)
        if (first) await setCounting($, null)
      } while (countAgain)
    } finally {
      countRun = null
    }
  })()
  return countRun
}

async function applyCounts($: EngineInterface, said?: string) {
  const counts = [...fileCounts.values()].map(f => f.count)
  counts.push(geminiRunsCount(geminiRuns))
  counts.push(apiRunsCount(apiRuns))
  chatFilesTotal = chatTotals(counts)
  if (said !== undefined) await log($, `totals: $${chatFilesTotal.usd.toFixed(2)}, ${chatFilesTotal.tokens} tokens ${said}`)
  await writeTotals($)

  try {

    const split = chatSplit(counts, modelNow)

    if (!splitNow || JSON.stringify({ ...splitNow, at: undefined }) !== JSON.stringify({ ...split, at: undefined }))
      splitNow = { ...split, at: said === undefined && typeof splitNow?.at === 'number' ? splitNow.at : await $.clock.now() }
    advisorNow = advisorInfo(counts)
    writeTeam($)
  } catch (err) {
    await log($, `split: ${String(err)}`)
  }
}

function countWhenResting($: EngineInterface) {
  if (off || busyNow()) return
  countTimer?.cancel()
  countTimer = clockAfter($, COUNT_DELAY_MS, () => {
    countTimer = null
    if (!off && !busyNow()) void countChat($).catch(err => log($, `totals: ${String(err)}`))
  })
}

const BUSY_COUNT_MS = 10 * 60_000
let busyCountTimer: { cancel: () => void } | null = null
let helperCountTimer: { cancel: () => void } | null = null

function syncBusyCount($: EngineInterface) {
  if (!off && busyNow()) {
    busyCountTimer ??= clockEvery($, BUSY_COUNT_MS, () => {
      if (!off && busyNow()) void countChat($).catch(err => log($, `totals: ${String(err)}`))
    })
    return
  }
  busyCountTimer?.cancel()
  busyCountTimer = null
}

function countAfterHelper($: EngineInterface) {
  if (off) return
  if (!busyNow()) {
    countWhenResting($)
    return
  }
  helperCountTimer?.cancel()
  helperCountTimer = clockAfter($, COUNT_DELAY_MS, () => {
    helperCountTimer = null
    if (!off) void countChat($).catch(err => log($, `totals: ${String(err)}`))
  })
}

let modelCountTimer: { cancel: () => void } | null = null
let modelCounted = ''

function countForModel($: EngineInterface, model: string) {
  if (off || model === modelCounted || modelCountTimer) return
  modelCounted = model
  modelCountTimer = clockAfter($, COUNT_DELAY_MS, () => {
    modelCountTimer = null
    if (!off) void countChat($).catch(err => log($, `totals: ${String(err)}`))
  })
}

const configDir = async ($: EngineInterface) =>
  ((await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)) || `${home}/.claude`).replace(/\\/g, '/').replace(/\/+$/, '')

// ---- Reading the chat's transcript files to count tokens, cost and helpers ----
async function transcriptOf($: EngineInterface, cwd: string, id = sessionId): Promise<string | null> {
  if (!id) return null
  const projects = `${await configDir($)}/projects`
  const named = `${projects}/${cwd.replace(/[^a-zA-Z0-9]/g, '-')}/${id}.jsonl`
  if (cwd && (await $.fs.exists(named).catch(() => false))) return named
  for (const d of await $.fs.list(projects).catch(() => [])) {
    if (d.kind !== 'dir') continue
    const p = `${projects}/${d.name}/${id}.jsonl`
    if (await $.fs.exists(p).catch(() => false)) return p
  }
  return null
}

const READ_LIMIT = 4 * 1024 * 1024

/** Streams a (possibly very large) transcript file through findstr / type on Windows or grep / cat elsewhere. */
async function feedFile($: EngineInterface, path: string, push: (text: string) => void, only?: string | readonly string[]) {
  const size = await $.fs.stat(path).then(st => st.size).catch(() => 0)
  if (size < READ_LIMIT) {
    push(String(await $.fs.read(path)))
    return
  }
  const windows = /^[A-Za-z]:/.test(path)
  const file = windows ? path.replace(/\//g, '\\') : path
  const words = only === undefined ? [] : typeof only === 'string' ? [only] : [...only]
  const argv = words.length
    ? windows
      ? ['findstr', '/l', ...words.map(w => `/c:${w}`), file]
      : ['grep', '-F', ...words.flatMap(w => ['-e', w]), '--', file]
    : windows
      ? ['cmd', '/d', '/c', 'type', file]
      : ['cat', file]
  const child = $.process.spawn({ argv })
  let errors = ''
  for (;;) {
    const piece = await child.next()
    if (piece.done) {

      const ok = piece.value.code === 0 || (words.length > 0 && piece.value.code === 1 && !errors)
      if (!ok) throw new Error(`${argv[0]} ended with ${piece.value.code ?? piece.value.signal}: ${errors.slice(0, 200)}`)
      return
    }
    if (piece.value.stream === 'stdout') push(piece.value.text)
    else errors += piece.value.text
  }
}

let pastSpans: Span[] | null = null

const mainSpans: [number, number | null][] = []
let busyTimer: { cancel: () => void } | null = null

const busyNow = () => mainBusy || working()

const geminiSpans = (): Span[] =>
  geminiRuns.filter(r => r.steps.length).map((r): Span => [Math.min(...r.steps.map(s => s.at)), Math.max(...r.steps.map(s => s.at))])

async function syncTime($: EngineInterface) {
  syncBusyCount($)
  if (off) return
  if (busyNow()) busyTimer ??= clockEvery($, CLOCK_CHECK_MS, () => void syncTime($).catch(() => undefined))
  else {
    busyTimer?.cancel()
    busyTimer = null
  }
  await syncStill($)
  if (pastSpans === null) return
  const now = await $.clock.now()
  const live: Span[] = [
    ...mainSpans.map(([from, to]): Span => [from, to ?? now]),
    ...helpers.map((hp): Span => [hp.startedAt, hp.phase === 'working' || !hp.endedAt ? now : hp.endedAt]),
  ]

  const min = wholeMin(unionMs([...pastSpans, ...earlierSpans, ...geminiSpans(), ...live]))
  await put('time', min, () => $.state.set(TIME, { min }))
}

let stillDrawn = ''

function stillText(now: number) {
  if (!plan || !planDone || !busyNow()) return ''
  const doneAt = Math.max(...plan.steps.map(st => (st.doneAt ? Date.parse(st.doneAt) : NaN)).filter(Number.isFinite))
  const open = mainSpans.at(-1)
  const starts = [...(open && open[1] === null ? [open[0]] : []), ...helpers.filter(hp => hp.phase === 'working').map(hp => hp.startedAt)]

  const from = Math.max(doneAt, starts.length ? Math.min(...starts) : -Infinity)
  return Number.isFinite(from) ? `Still working · ${minuteText(now - from)}` : 'Still working'
}

async function syncStill($: EngineInterface) {
  if (stillText(await $.clock.now()) !== stillDrawn) await drawPlan($)
}

async function markMain($: EngineInterface, busy: boolean) {
  await put('turn', busy, () => $.state.set(TURN, busy))
  const now = await $.clock.now()
  const open = mainSpans.at(-1)
  if (busy && !(open && open[1] === null)) mainSpans.push([now, null])
  if (!busy && open && open[1] === null) open[1] = now
  await syncTime($)
  if (!busy) countWhenResting($)
}

async function seedTokens($: EngineInterface, cwd: string) {
  chatCwd = cwd

  if (chatFilesTotal === null) void setCounting($, { done: 0, of: 0 })
  const path = await transcriptOf($, cwd)
  if (path !== chatPath) fileCounts.clear()
  chatPath = path

  const counter = transcriptCounter()
  const priced = responseCounter()
  const own = path ? await $.fs.stat(path).catch(() => null) : null

  let agyLines = ''
  let tail = ''
  const keepAgy = (text: string) => {
    const lines = (tail + text).split('\n')
    tail = lines.pop() ?? ''
    for (const l of lines) if (l.includes('agy') && l.includes('tool_use')) agyLines += `${l}\n`
  }
  try {
    if (path)
      await feedFile($, path, text => {
        counter.push(text)
        priced.push(text)
        keepAgy(text)
      })
    keepAgy('\n')

    noteReply(counter.lastReply())
  } finally {

    await readTurns($).catch(err => log($, `turns: ${String(err)}`))

    replyRead = true
    void checkSave($).catch(err => log($, `save: ${String(err)}`))
  }
  if (path && own) fileCounts.set(path, { size: own.size, mtimeMs: own.mtimeMs, count: priced.end() })
  const spans = counter.spans()
  await countChat($)
  if (agyLines) void catchUpGemini($, agyLines).catch(err => log($, `gemini: catch up: ${String(err)}`))

  for (const [p, f] of fileCounts) if (p !== path && !earlierFiles.has(p) && f.count.first !== null && f.count.last !== null) spans.push([f.count.first, f.count.last])
  pastSpans = spans
  const earlierText = earlierSpans.length ? `, ${earlierSpans.length} more from earlier transcripts` : ''
  await log($, `time: ${wholeMin(unionMs([...spans, ...earlierSpans, ...geminiSpans()]))} min worked before this load, ${spans.length} spans${earlierText}`)
  await syncTime($)
}

async function setCost($: EngineInterface, usd: number | undefined) {
  if (typeof usd === 'number') engineUsd = usd
  costNow = shownCost()
  await put('cost', costNow, () => $.state.set(COST, { usd: costNow }))
}

let inventory: Inventory = { connectors: [], files: [], skills: [] }

let outputs: Output[] = []

let useSeq = 0
const counted = new Set<string>()
let skillNames = new Set<string>()

const copyInv = (v: Inventory): Inventory => ({
  connectors: v.connectors.map(c => ({ ...c })),
  files: v.files.map(f => ({ ...f })),
  skills: v.skills.map(s => ({ ...s })),
})

function count(id: string, hits: Hit[]): boolean {
  if (!hits.length || (id && counted.has(id))) return false
  if (id) counted.add(id)
  inventory = apply(inventory, hits.map(hit => ({ hit, at: ++useSeq })))
  return true
}

const outputPath = (tool: string, path: unknown) => (tool === 'Write' && typeof path === 'string' && path && !/[\\/]scratchpad[\\/]/i.test(path) ? path : '')

function wrote(id: string, path: string): boolean {
  if (!path || (id && counted.has(`w:${id}`))) return false
  if (id) counted.add(`w:${id}`)
  outputs = [...outputs.filter(o => o.path !== path), { path, name: path.replace(/\\/g, '/').split('/').pop() || path }]
  return true
}

async function saveUsed($: EngineInterface, used: boolean, out: boolean) {
  if (used) await $.state.set(INV, copyInv(inventory))

  if (used) await locateUsed($).catch(err => log($, `where: ${String(err)}`))
  if (out) await $.state.set(OUTPUTS, outputs.map(o => ({ ...o })))
}

type Answered = { deny?: unknown; isError?: unknown }

// ---- Connectors, skills, files read and files written by the chat ----
async function noteUse($: EngineInterface, tool: string, args: Record<string, unknown>, r: Answered) {
  if (off || r.deny || r.isError) return
  const id = typeof args.tool_use_id === 'string' ? args.tool_use_id : ''
  const used = count(id, hitsOf(tool, args, PLAN_TOOL))
  const out = wrote(id, outputPath(tool, args.file_path))
  await saveUsed($, used, out)
}

async function loadSkillNames($: EngineInterface) {
  try {
    const u = await $.session.usage({ breakdown: ESTIMATE })
    for (const s of u.context.breakdown?.skills?.skillFrontmatter ?? []) skillNames.add(s.name)
  } catch {

  }
}

async function isSkill($: EngineInterface, name: string) {
  if (!skillNames.size) await loadSkillNames($)
  if (skillNames.has(name)) return true
  if (skillNames.size) return false
  const cmds = await $.command.list().catch(() => [])
  return cmds.some(c => c.name === name && c.source === 'user')
}

async function seedUsed($: EngineInterface) {
  const main = await $.session.messages()
  const all: SessionMessage[] = [...main]
  for (const m of main) {
    for (const u of m.toolUses) {
      if (!u.agentId) continue
      const child = await $.session.messages({ agentId: u.agentId }).catch(() => [] as SessionMessage[])
      if (Array.isArray(child)) all.push(...child)
    }
  }
  let used = false
  let out = false
  for (const m of all) {
    if (m.role === 'user' && m.text) {
      const found = SLASH_RE.exec(m.text.trim())
      const name = found?.[1] ?? found?.[2]
      if (name && (await isSkill($, name))) used = count('', [{ kind: 'skill', name }]) || used
    }
    for (const u of m.toolUses) {
      if (u.isError) continue
      used = count(u.tool_use_id, hitsOf(u.tool, u.input, PLAN_TOOL)) || used
      out = wrote(u.tool_use_id, outputPath(u.tool, u.input.file_path)) || out
    }
  }
  await saveUsed($, used, out)
}

async function noteMemory($: EngineInterface, b: Parameters<typeof buildRail>[0]) {
  if (!b) return
  for (const s of b.skills?.skillFrontmatter ?? []) skillNames.add(s.name)
  const paths = (Array.isArray(b.memoryFiles) ? b.memoryFiles : []).map(m => m.path).filter(Boolean)
  if (!paths.length) return
  const before = JSON.stringify(inventory.files)
  inventory = withMemory(inventory, paths)
  if (JSON.stringify(inventory.files) !== before) await saveUsed($, true, false)
}

const LIST_ROWS = 10
const LIST_STEP = 5

async function moveTop($: EngineInterface, which: 'files' | 'outputs', by: number) {
  const total = which === 'files' ? inventory.files.length : outputs.length
  const last = Math.max(0, total - LIST_ROWS)
  const { value = { files: 0, outputs: 0 } } = await $.state.get(TOPS)
  await $.state.set(TOPS, { ...value, [which]: Math.min(last, Math.max(0, Math.min(value[which], last) + by)) })
}

const OPEN_ENV = 'SIDE_PANEL_OPEN'
const OPEN_SCRIPT = [
  `$p = $env:${OPEN_ENV}; $q = [string][char]34 + $p + [char]34`,
  `if (-not (Test-Path -LiteralPath $p)) { 'missing'; exit 0 }`,
  `if (Test-Path -LiteralPath $p -PathType Container) { [void][Diagnostics.Process]::Start('explorer.exe', $q); 'folder'; exit 0 }`,
  `[void][Diagnostics.Process]::Start('explorer.exe', '/select,' + $q); 'selected'`,
].join('\n')

/** On a click only, outside Windows: shows a file in its folder with the file manager, or opens the folder with xdg-open. */
async function revealLinux($: EngineInterface, path: string, name: string) {
  const st = await $.fs.stat(path).catch(() => null)
  if (!st) {
    say($, `File not found: ${name}`)
    return
  }
  const plan = linuxRevealPlan(path, st.kind === 'dir')
  if ('refused' in plan) {
    say($, `Can't show ${name}: ${plan.refused}`)
    return
  }
  for (const argv of plan.tries) {
    try {
      const r = await $.process.run(argv, { timeoutMs: 30_000 })
      if (r.exitCode === 0) return
      await log($, `reveal: ${argv[0]} ${r.exitCode} ${r.stderr.slice(0, 300)}`)
    } catch (err) {
      await log($, `reveal: ${argv[0]}: ${String(err)}`)
    }
  }
  say($, `Couldn't show ${name} in its folder`)
}

/** On a click only: shows a file in its folder with explorer.exe (through PowerShell) on Windows, with the file manager elsewhere. */
async function reveal($: EngineInterface, path: string) {
  const name = path.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || path
  // A Windows home or a Windows path (C:\...) goes to Explorer, as before; any other path to the Linux file manager.
  if (!onWindows() && !/^[A-Za-z]:[\\/]/.test(path)) {
    await revealLinux($, path, name)
    return
  }
  const plan = revealPlan(path)
  if ('refused' in plan) {
    say($, `Can't show ${name}: ${plan.refused}`)
    return
  }

  if ((await $.fs.exists(plan.path).catch(() => null)) === false) {
    say($, `File not found: ${name}`)
    return
  }
  try {
    const r = await $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', OPEN_SCRIPT], {
      env: { [OPEN_ENV]: plan.path },
      timeoutMs: 15_000,
    })
    const said = r.stdout.trim().split(/\r?\n/).pop()?.trim() ?? ''
    if (said === 'missing') say($, `File not found: ${name}`)
    else if (r.exitCode !== 0) {
      await log($, `reveal: ${r.exitCode} ${r.stderr.slice(0, 300)}`)
      say($, `Couldn't show ${name} in Explorer`)
    }
  } catch (err) {
    await log($, `reveal: ${String(err)}`)
    say($, `Couldn't show ${name} in Explorer`)
  }
}

async function openListed($: EngineInterface, which: 'files' | 'outputs', path: string) {
  const listed =
    which === 'files'
      ? ((await $.state.get(INV)).value?.files ?? []).map(f => f.path)
      : ((await $.state.get(OUTPUTS)).value ?? []).map(o => o.path)
  if (listed.includes(path)) await reveal($, path)
}

let placesFound: Record<string, string> = {}

async function textOf($: EngineInterface, path: string): Promise<string> {
  if (!(await $.fs.exists(path).catch(() => false))) return ''
  return String(await $.fs.read(path).catch(() => ''))
}

async function firstThere($: EngineInterface, paths: readonly string[]): Promise<string> {
  for (const p of paths) if (await $.fs.exists(p).catch(() => false)) return p
  return ''
}

async function pluginFile($: EngineInterface, p: InstalledPlugin): Promise<string> {
  return firstThere($, [`${p.installPath.replace(/[\\/]+$/, '')}/.mcp.json`, `${p.installPath.replace(/[\\/]+$/, '')}/.claude-plugin/plugin.json`])
}

// A Windows home or a drive path (C:/...) gets Windows separators, as before; a Linux path keeps its slashes.
const winPath = (p: string) => (onWindows() || /^[A-Za-z]:[\\/]/.test(p) ? p.replace(/\//g, '\\') : p)

async function locateUsed($: EngineInterface) {
  const skillsToFind = inventory.skills.filter(s => !(`skill:${s.name}` in placesFound) || (s.path && placesFound[`skill:${s.name}`] !== winPath(s.path)))
  const serversToFind = [...new Set(inventory.connectors.map(c => c.server ?? '').filter(s => s && !(`conn:${s}` in placesFound)))]
  if (!skillsToFind.length && !serversToFind.length) return
  const h = home || (await findHome($))
  const cwd = await $.session.cwd().catch(() => '')
  const plugins = h ? pluginsOf(await textOf($, `${h}/.claude/plugins/installed_plugins.json`)) : []
  const next = { ...placesFound }
  for (const s of skillsToFind) {
    const found = s.path || (await firstThere($, skillPlaces(s.name, h, cwd, plugins)))
    next[`skill:${s.name}`] = found ? winPath(found) : ''
  }
  if (serversToFind.length) {
    const appData = await appDataDir($, h)
    const configs = [cwd ? `${cwd.replace(/[\\/]+$/, '')}/.mcp.json` : '', h ? `${h}/.claude.json` : '', appData ? `${appData}/Claude/claude_desktop_config.json` : ''].filter(Boolean)
    const texts: { path: string; text: string }[] = []
    for (const path of configs) texts.push({ path, text: await textOf($, path) })
    for (const server of serversToFind) {
      const k = serverKind(server, plugins)
      let found = ''
      if (k.kind === 'plugin') found = await pluginFile($, k.plugin)
      else if (k.kind === 'config') {
        found = texts.find(t => t.text && definesServer(t.text, server, cwd))?.path ?? ''
        if (!found && k.plugin) found = await pluginFile($, k.plugin)
      }
      next[`conn:${server}`] = found ? winPath(found) : ''
    }
  }
  placesFound = next
  await $.state.set(WHERE, { ...placesFound })
}

async function revealUsed($: EngineInterface, kind: 'skill' | 'conn' | 'env', id: string) {
  if (kind === 'env') {
    const cwd = await $.session.cwd().catch(() => '')
    if (cwd) await reveal($, cwd)
    return
  }
  const { value: inv = { connectors: [], files: [], skills: [] } } = await $.state.get(INV)
  const { value: known = {} } = await $.state.get(WHERE)
  const key = kind === 'skill' ? (inv.skills.some(s => s.name === id) ? `skill:${id}` : '') : `conn:${inv.connectors.find(c => c.key === id)?.server ?? ''}`
  const path = key ? known[key] : ''
  if (path) await reveal($, path)
}

async function poll($: EngineInterface) {
  if (!working()) return
  const list = await $.agent.list()
  const now = await $.clock.now()
  let changed = false
  for (const a of list) {
    const hp = helpers.find(x => x.id === a.id)
    if (!hp || hp.phase !== 'working') continue

    const next: HelperPhase | null =
      a.status === 'completed' || a.status === 'idle' ? 'done' : a.status === 'failed' || a.status === 'killed' ? 'failed' : null
    if (next) {
      hp.phase = next
      hp.endedAt = now
      changed = true
    }
    if (!hp.description && a.description) {
      hp.description = dropModelTag(a.description)
      changed = true
    }
  }

  await publish($, changed)
  if (helpers.some(hp => hp.phase === 'working' && hp.type === 'Antigravity')) await geminiPoll($).catch(err => log($, `gemini: poll: ${String(err)}`))
  if (helpers.some(hp => hp.phase === 'working' && hp.type === OPERA_TYPE)) await operaStale($).catch(err => log($, `opera: stale: ${String(err)}`))
}

function syncTimers($: EngineInterface) {
  if (working() && !off) {
    ticker ??= clockEvery($, CLOCK_CHECK_MS, () => {
      void syncClock($).catch(() => undefined)
    })
    poller ??= clockEvery($, POLL_MS, () => {
      void poll($).catch(err => log($, `poll: ${String(err)}`))
    })
  } else {
    ticker?.cancel()
    poller?.cancel()
    ticker = null
    poller = null
  }
}

let lastDraw = -Infinity
let drawTimer: { cancel: () => void } | null = null

async function draw($: EngineInterface, urgent: boolean) {
  drawTimer?.cancel()
  drawTimer = null
  lastDraw = await $.clock.now()
  await readCost($)
  await put('helpers', helpers, () => $.state.set(HELPERS, helpers.map(copy)))
  await put('cost', costNow, () => $.state.set(COST, { usd: costNow }))
  await syncClock($)
  await syncTime($)

  if (urgent) $.ui.status(undefined)
  syncTimers($)
}

async function publish($: EngineInterface, urgent = true) {
  if (urgent) return draw($, true)
  if (drawTimer) return
  const wait = STEP_DRAW_MS - ((await $.clock.now()) - lastDraw)
  if (wait <= 0) return draw($, false)
  drawTimer = clockAfter($, wait, () => {
    drawTimer = null
    void draw($, false).catch(err => log($, `draw: ${String(err)}`))
  })
}

async function addHelper($: EngineInterface, id: string, description: string, type: string, model: string, own?: { effort: string }) {
  description = dropModelTag(description)
  const known = helpers.find(hp => hp.id === id)
  if (known) {

    if (description) known.description = description
    if (type) known.type = type
    if (own) {
      known.model = model
      known.effort = own.effort
      known.pinned = true
    } else if (model && !known.model) known.model = model
    await publish($)
    return
  }
  const now = await $.clock.now()
  helpers.push({
    id,
    description: description || 'Subagent',
    type: type || 'subagent',
    model,
    effort: own?.effort ?? '',
    ...(own ? { pinned: true } : {}),
    phase: 'working',
    startedAt: now,
    endedAt: 0,
    count: 0,
    steps: [],
    tokens: 0,
    turnTokens: 0,
    hasUsage: false,
    seat: seats,
    hue: pickHue(),
  })
  seats += 1
  await publish($)
  await showApp($)

  if (!hidden) void openPane($, true).catch(err => log($, `open: ${String(err)}`))
}

const geminiTasks = new Map<string, string>()
const geminiCalls = new Map<string, { prompt: string; at: number }>()
let geminiRuns: GeminiRun[] = []
let geminiSeq = 0
const geminiRunsPath = () => `${home}/.claude/mods-state/side-panel-gemini-runs-${sessionId}.json`
const geminiBrain = () => `${agyRoot || agyDataPlaces(home, onWindows())[0]}/brain`

// ---- Helper cards for Gemini and Opera Neon calls made from the chat ----
async function readGeminiRuns($: EngineInterface) {
  geminiRuns = []
  if (!sessionId || !(await $.fs.exists(geminiRunsPath()))) return
  const parsed = JSON.parse(String(await $.fs.read(geminiRunsPath()))) as unknown
  if (!Array.isArray(parsed)) return
  geminiRuns = parsed.filter((r): r is GeminiRun =>
    !!r && typeof r.id === 'string' && typeof r.at === 'number' && Array.isArray(r.steps) &&
    r.steps.every((s: GeminiRun['steps'][number]) => !!s && typeof s.model === 'string' &&
      [s.input, s.cached, s.output, s.at].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0)))
}

async function findGeminiRun($: EngineInterface, prompt: string, at: number): Promise<GeminiRun | null> {
  await findAgyRoot($)
  const folders = await $.fs.list(geminiBrain()).catch(() => [])
  const paths = folders.filter(d => d.kind === 'dir').map(d => ({
    id: d.name, path: `${geminiBrain()}/${d.name}/.system_generated/logs/transcript.jsonl`,
  }))
  const candidates: { id: string; path: string; mtimeMs: number }[] = []
  for (const f of paths) {
    if (geminiRuns.some(r => r.id === f.id)) continue
    const stat = await $.fs.stat(f.path).catch(() => null)

    if (stat && stat.mtimeMs >= at - 2000 && stat.mtimeMs <= at + 2 * 3600_000) candidates.push({ ...f, mtimeMs: stat.mtimeMs })
  }
  candidates.sort((a, b) => a.mtimeMs - b.mtimeMs)
  for (const f of candidates) {
    let text = ''
    try {
      await feedFile($, f.path, part => { text += part })
    } catch (err) {
      await log($, `gemini: transcript ${f.id}: ${String(err)}`)
      continue
    }
    const steps = geminiTranscript(text, prompt)
    if (steps) return { id: f.id, at, steps }
  }
  return null
}

async function geminiRunAfter($: EngineInterface, id: string, retry = true) {
  const call = geminiCalls.get(id)
  if (!call || !(await stillMine($))) return
  const run = await findGeminiRun($, call.prompt, call.at)
  if (!run) {
    if (retry) clockAfter($, 30_000, () => void geminiRunAfter($, id, false).catch(err => log($, `gemini: ${String(err)}`)))
    else geminiCalls.delete(id)
    return
  }
  geminiCalls.delete(id)
  if (geminiRuns.some(r => r.id === run.id)) return
  geminiRuns.push(run)
  await $.fs.write(geminiRunsPath(), `${JSON.stringify(geminiRuns)}\n`)
  const hp = helpers.find(h => h.id === id)
  if (hp) {
    hp.tokens = run.steps.reduce((n, s) => n + s.input + s.cached + s.output, 0)
    hp.hasUsage = true
    await publish($)
  }
  await countChat($)
  await syncTime($)
}

async function catchUpGemini($: EngineInterface, text: string) {
  let found = 0
  for (const call of pastGeminiCalls(text)) {
    if (!(await stillMine($))) return
    const run = await findGeminiRun($, call.prompt, call.at)
    if (!run || geminiRuns.some(r => r.id === run.id)) continue
    geminiRuns.push(run)
    found += 1
  }
  if (!found) return
  await $.fs.write(geminiRunsPath(), `${JSON.stringify(geminiRuns)}\n`)
  await log($, `gemini: ${found} earlier runs found again`)
  await countChat($)

  await syncTime($)
}

async function geminiStart($: EngineInterface, toolUseId: string, args: Record<string, unknown>, gem: { model: string; effort: string; prompt: string }) {
  const id = `gemini-${toolUseId || `call-${(geminiSeq += 1)}`}`
  geminiCalls.set(id, { prompt: gem.prompt, at: await $.clock.now() })
  const own = typeof args.description === 'string' ? oneLine(args.description) : ''
  await addHelper($, id, own || `Gemini: ${cut(gem.prompt, 80) || 'a question'}`, 'Antigravity', gem.model, { effort: gem.effort })
  const hp = helpers.find(h => h.id === id)
  if (hp) hp.gemini = { prompt: gem.prompt, at: geminiCalls.get(id)!.at }
  await noteTool($, id, { kind: 'Command', label: `${gem.model} answers`, dim: '', live: `${gem.model} is answering` })
  return id
}

const GEMINI_STALE_MS = 10 * 60_000
const AGY_LOOK_MS = 5000
const AGY_START_GRACE_MS = 20_000
let agyLookAt = -Infinity
let geminiPollAt = -Infinity
let agyProcs: { at: number; cmd: string }[] | null = null

async function agyProcesses($: EngineInterface, now: number): Promise<{ at: number; cmd: string }[] | null> {
  if (!settings.gemini) return null
  if (now - agyLookAt < AGY_LOOK_MS) return agyProcs
  agyLookAt = now
  try {
    if (onWindows()) {
      const script = "Get-CimInstance Win32_Process -Filter \"Name='agy.exe'\" | ForEach-Object { '' + ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() + '|' + $_.CommandLine }"
      const r = await $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 15_000 })
      agyProcs = r.exitCode === 0 ? agyProcessList(r.stdout) : null
    } else {
      // Only the agy processes are listed; ps ends with 1 and prints nothing when none runs.
      const r = await $.process.run(['ps', '-C', 'agy', '-ww', '-o', 'etime=', '-o', 'comm=', '-o', 'args='], { timeoutMs: 15_000 })
      agyProcs = r.exitCode === 0 || (r.exitCode === 1 && !r.stdout.trim() && !r.stderr.trim()) ? psAgyList(r.stdout, now) : null
    }
  } catch (err) {
    await log($, `gemini: processes: ${String(err)}`)
    agyProcs = null
  }
  return agyProcs
}

function agyAlive(hp: Helper, procs: readonly { at: number; cmd: string }[]): boolean {
  return agyRunning(hp.gemini?.prompt ?? '', hp.gemini?.at ?? hp.startedAt, procs)
}

async function geminiBrainOf($: EngineInterface, hp: Helper): Promise<string> {
  if (hp.gemini?.brain) return hp.gemini.brain
  if (!settings.gemini) return ''
  const at = hp.gemini?.at ?? hp.startedAt
  const taken = new Set([...geminiRuns.map(r => r.id), ...helpers.map(h => h.gemini?.brain).filter((b): b is string => !!b)])
  await findAgyRoot($)
  for (const d of await $.fs.list(geminiBrain()).catch(() => [])) {
    if (d.kind !== 'dir' || taken.has(d.name)) continue
    const path = `${geminiBrain()}/${d.name}/.system_generated/logs/transcript.jsonl`
    const stat = await $.fs.stat(path).catch(() => null)
    if (!stat || stat.mtimeMs < at - 2000) continue
    let text = ''
    try {
      await feedFile($, path, part => { text += part })
    } catch {
      continue
    }
    const first = /"created_at":"([^"]+)"/.exec(text)?.[1]
    const firstAt = Date.parse(first ?? '')
    const mine = hp.gemini?.prompt
      ? geminiTranscript(text, hp.gemini.prompt) !== null || (Number.isFinite(firstAt) && Math.abs(firstAt - at) < 120_000 && geminiAsked(text, hp.gemini.prompt))
      : Number.isFinite(firstAt) && firstAt >= at - 60_000 && firstAt <= at + 180_000
    if (!mine) continue
    hp.gemini = { prompt: hp.gemini?.prompt ?? '', at, brain: d.name }
    return d.name
  }
  return ''
}

async function geminiPoll($: EngineInterface) {
  const now = await $.clock.now()
  if (now - geminiPollAt < AGY_LOOK_MS) return
  geminiPollAt = now
  const procs = await agyProcesses($, now)
  await findAgyRoot($)
  for (const hp of helpers) {
    if (hp.phase !== 'working' || hp.type !== 'Antigravity') continue

    const look = procs === null ? 'unknown' as const : now - hp.startedAt <= AGY_START_GRACE_MS || agyAlive(hp, procs) ? 'alive' as const : 'gone' as const
    const brain = await geminiBrainOf($, hp)
    if (!brain) {
      if (look === 'gone' || (look === 'unknown' && now - hp.startedAt > GEMINI_STALE_MS)) {
        geminiCalls.delete(hp.id)
        await finish($, hp.id, 'failed', null)
      }
      continue
    }
    const path = `${geminiBrain()}/${brain}/.system_generated/logs/transcript.jsonl`
    const stat = await $.fs.stat(path).catch(() => null)
    let text = ''
    try {
      await feedFile($, path, part => { text += part })
    } catch (err) {
      await log($, `gemini: progress ${brain}: ${String(err)}`)
      continue
    }
    const progress = geminiProgress(text)
    if (progress.steps > hp.count - 1) {
      const label = progress.last ? progress.last.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : 'A tool'
      for (let i = hp.count - 1; i < progress.steps; i++) {
        hp.count += 1
        hp.steps = [...hp.steps, { kind: 'Tool' as const, label, dim: '', live: `${hp.model}: ${label.toLowerCase()}` }].slice(-MAX_STEPS)
      }
    }
    const steps = (hp.gemini?.prompt ? geminiTranscript(text, hp.gemini.prompt) : null) ?? []
    const tokens = steps.reduce((n, s) => n + s.input + s.cached + s.output, 0)
    if (tokens) {
      hp.tokens = tokens
      hp.hasUsage = true
    }
    const idle = stat ? now - stat.mtimeMs : 0
    const ending = geminiEnding({ done: progress.done, look, idleMs: idle, staleMs: GEMINI_STALE_MS })
    if (ending) {
      if (steps.length && !geminiRuns.some(r => r.id === brain)) {
        geminiRuns.push({ id: brain, at: hp.gemini?.at ?? hp.startedAt, steps })
        await $.fs.write(geminiRunsPath(), `${JSON.stringify(geminiRuns)}\n`).catch(err => log($, `gemini: runs: ${String(err)}`))
      }
      geminiCalls.delete(hp.id)
      await finish($, hp.id, ending, null)
      continue
    }
    await publish($, false)
  }
}

const OPERA_TYPE = 'Opera Neon'
const OPERA_STALE_MS = 30 * 60_000

const operaKeys = new Map<string, string>()

async function operaStart($: EngineInterface, toolUseId: string, args: Record<string, unknown>, op: { kind: 'research' | 'chat'; mode: string; prompt: string }) {
  const id = `opera-${toolUseId || `call-${(geminiSeq += 1)}`}`
  operaKeys.set(id, commandKey(op.prompt))
  const own = typeof args.description === 'string' ? oneLine(args.description) : ''
  const what = op.kind === 'chat' ? 'Chat' : op.mode ? `Research (${op.mode})` : 'Research'
  await addHelper($, id, own || `Opera Neon: ${cut(op.prompt, 80) || 'a question'}`, OPERA_TYPE, what, { effort: '' })
  await noteTool($, id, { kind: 'Command', label: `Opera Neon ${op.kind === 'chat' ? 'chats' : 'researches'}`, dim: '', live: op.kind === 'chat' ? 'Opera Neon is answering' : `Opera Neon is researching${op.mode ? ` (${op.mode})` : ''}` })
  return id
}

async function operaEnd($: EngineInterface, id: string, r: unknown) {
  const o = (r && typeof r === 'object' ? r : {}) as { deny?: unknown; isError?: unknown; result?: unknown; text?: unknown }
  const res = o.result
  const text = `${typeof res === 'string' ? res : JSON.stringify(res ?? '')} ${typeof o.text === 'string' ? o.text : ''}`
  const fields = (res && typeof res === 'object' ? res : {}) as { backgroundTaskId?: unknown; interrupted?: unknown }
  const bg = typeof fields.backgroundTaskId === 'string' ? fields.backgroundTaskId : backgroundTaskId(text)
  if (bg && !o.deny) {
    geminiTasks.set(bg, id)
    return
  }
  const failed = !!o.deny || o.isError === true || fields.interrupted === true || /Exit code [1-9]/.test(text)
  await finish($, id, failed ? 'failed' : 'done', null)
}

async function taskStopped($: EngineInterface, args: Record<string, unknown>, r: unknown) {
  const o = (r && typeof r === 'object' ? r : {}) as { deny?: unknown; isError?: unknown }
  if (o.deny || o.isError === true) return
  const tid = typeof args.task_id === 'string' ? args.task_id : ''
  const ids = new Set<string>()
  const mapped = tid ? geminiTasks.get(tid) : undefined
  if (tid && mapped) {
    geminiTasks.delete(tid)
    ids.add(mapped)
  }
  for (const id of cardsNamedIn([...operaKeys], JSON.stringify(r ?? ''))) ids.add(id)
  for (const id of ids) {
    operaKeys.delete(id)
    if (helpers.some(hp => hp.id === id && hp.phase === 'working')) await finish($, id, 'failed', null)
  }
}

async function operaStale($: EngineInterface) {
  const now = await $.clock.now()
  for (const hp of helpers) {
    if (hp.phase === 'working' && hp.type === OPERA_TYPE && now - hp.startedAt > OPERA_STALE_MS) await finish($, hp.id, 'failed', null)
  }
}

async function geminiEnd($: EngineInterface, id: string, r: unknown) {
  const o = (r && typeof r === 'object' ? r : {}) as { deny?: unknown; isError?: unknown; result?: unknown; text?: unknown }
  const res = o.result
  const text = `${typeof res === 'string' ? res : JSON.stringify(res ?? '')} ${typeof o.text === 'string' ? o.text : ''}`
  const fields = (res && typeof res === 'object' ? res : {}) as { backgroundTaskId?: unknown; interrupted?: unknown }
  const bg = typeof fields.backgroundTaskId === 'string' ? fields.backgroundTaskId : backgroundTaskId(text)
  if (bg && !o.deny) {
    geminiTasks.set(bg, id)
    return
  }
  const failed = !!o.deny || o.isError === true || fields.interrupted === true || /AGY_ERROR|Exit code [1-9]/.test(text)
  await finish($, id, failed ? 'failed' : 'done', null)
  await geminiRunAfter($, id)
}

async function geminiNotified($: EngineInterface, text: string) {
  for (const m of text.matchAll(/<task-id>\s*([^<\s]+)\s*<\/task-id>[\s\S]*?<status>\s*([^<\s]+)\s*<\/status>/g)) {
    const id = geminiTasks.get(m[1]!)
    if (!id) continue
    geminiTasks.delete(m[1]!)
    await finish($, id, m[2] === 'completed' ? 'done' : 'failed', null)
    await geminiRunAfter($, id)
  }
}

// ---- Helper cards for subagents ----
async function adopt($: EngineInterface, id: string) {
  if (helpers.some(hp => hp.id === id) || strangers.has(id)) return
  const a = (await $.agent.list()).find(x => x.id === id)
  if (!a) {

    strangers.add(id)
    return
  }
  await addHelper($, id, a.description, a.type, '')
}

async function noteTool($: EngineInterface, id: string, step: Step) {
  if (!helpers.some(x => x.id === id)) await adopt($, id)
  const hp = helpers.find(x => x.id === id)
  if (!hp) return
  hp.count += 1
  hp.steps = [...hp.steps, step].slice(-MAX_STEPS)

  const revived = hp.phase !== 'working'
  if (revived) {
    hp.phase = 'working'
    hp.endedAt = 0
  }
  await publish($, revived)
  if (revived) await showApp($)
}

async function noteStep($: EngineInterface, id: string, model: string, effort: string, usage: Usage | null) {
  if (!helpers.some(x => x.id === id)) await adopt($, id)
  const hp = helpers.find(x => x.id === id)
  if (!hp) return

  if (model && !hp.pinned) hp.model = shortModel(model)
  if (effort && !hp.pinned) hp.effort = effort
  if (usage) {
    hp.turnTokens += usageTotal(usage)
    hp.hasUsage = true
  }
  await publish($, false)
}

async function finish($: EngineInterface, id: string, phase: HelperPhase, usage: Usage | null) {
  const hp = helpers.find(x => x.id === id)
  if (!hp) return

  hp.tokens += usage ? usageTotal(usage) : hp.turnTokens
  hp.turnTokens = 0
  if (usage) hp.hasUsage = true
  hp.phase = phase
  hp.endedAt = await $.clock.now()

  if (hp.type === 'Antigravity' || hp.type === GEMINI_ACP_TYPE) geminiDue = true
  if (hp.type === 'Antigravity' || hp.type === GEMINI_ACP_TYPE || hp.type === 'ChatGPT') outsideAt = 0
  await publish($)
  await showApp($)

  countAfterHelper($)
}

async function setOff($: EngineInterface, value: boolean) {
  if (value === off) return
  off = value
  await $.state.set(OFF, off)
  if (off) {
    $.ui.status(undefined)
    paneWaiting = false
    paneOnScreen = false
    stopApiAgents()
    apiAgentsAsked = false
    await $.ui.close({ id: PANE }).catch(() => undefined)
    ageTimer?.cancel()
    ageTimer = null
  } else if (railAt) {
    startAge($)
  }

  if (!off) countWhenResting($)

  syncBusyCount($)
  syncTimers($)
}

const HIDE_KEY = `${NAME}:hidden`
const switchesPath = () => `${home}/.claude/mods/switches.json`

/** Optional ~/.claude/mods/switches.json: "side-panel": false turns the mod off, "side-panel:hidden": true hides the pane. */
async function readSwitches($: EngineInterface): Promise<Record<string, unknown>> {
  if (!(await $.fs.exists(switchesPath()))) return {}
  const json = JSON.parse(String(await $.fs.read(switchesPath()))) as unknown
  return json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {}
}

async function readSwitch($: EngineInterface) {
  try {
    const json = await readSwitches($)
    const nowHidden = json[`${NAME}:hidden`] === true
    if (nowHidden && !hidden) {
      paneOnScreen = false
      stopApiAgents()
      apiAgentsAsked = false
      await $.ui.close({ id: PANE }).catch(() => undefined)
    }
    hidden = nowHidden
    await setOff($, json[NAME] === false)
  } catch {

  }
}

async function setHidden($: EngineInterface, value: boolean) {
  try {
    const json = await readSwitches($)
    if (value) json[HIDE_KEY] = true
    else delete json[HIDE_KEY]
    await $.fs.write(switchesPath(), `${JSON.stringify(json, null, 2)}\n`)
  } catch (err) {
    await log($, `save hidden: ${String(err)}`)
  }
  hidden = value
  if (value) {
    paneWaiting = false
    await $.ui.close({ id: PANE }).catch(() => undefined)
  }
}

const AUTO_FOLDED = ['sec-env']

const INVERTED = ['sec-files', 'sec-outputs', 'sec-usage']

const skillsFolded = (view: { open: string[]; folded: string[] }, skills: readonly UsedSkill[]) =>
  view.open.includes('sec-skills') ? false : view.folded.includes('sec-skills') ? true : !skills.some(s => s.count > 0)
async function autoLayout($: EngineInterface) {
  const { value = { open: [], folded: [] } } = await $.state.get(VIEW)
  const folded = [...value.folded.filter(id => id !== 'sec-context' && id !== 'sec-skills' && !AUTO_FOLDED.includes(id)), ...AUTO_FOLDED]

  // An opened usage card stays open for the session; the other folded-first sections fold again.
  const open = value.open.filter(id => !(INVERTED.includes(id) && id !== 'sec-usage') && id !== 'sec-skills')
  if (JSON.stringify(folded) !== JSON.stringify(value.folded) || open.length !== value.open.length) await $.state.set(VIEW, { ...value, open, folded })
}

// ---- Opening the pane and reading the context breakdown ----
async function openPane($: EngineInterface, auto = false) {
  if (auto && !paneOnScreen) await autoLayout($).catch(err => log($, `layout: ${String(err)}`))

  closedByHand = false

  const r = await $.ui.open({ id: PANE, title: paneTitle(), backgroundColor: 'transparent' })
  if (!r.isPlaced && !paneWaiting) await log($, `open: not placed: ${r.reason}`)
  paneWaiting = !r.isPlaced
}

function afterDraw($: EngineInterface, what: string, write: () => Promise<void>, tries = 3) {
  clockAfter($, tries === 3 ? 0 : 300, () => {
    void write().catch(err => (tries > 1 ? afterDraw($, what, write, tries - 1) : log($, `${what}: ${String(err)}`)))
  })
}

let railAt = 0
let railBusy = false
let railAgain = false
let railAsked = false
let ageTimer: { cancel: () => void } | null = null
let compacting = false

let paneOnScreen = false
let railExact = false
let exactTried = false
let slowLogged = false
let failLogged = false
let keysLogged = ''

let railMidTurn = false
let railInvalid = false
let attachedOnce = false
let modelNow = ''

const READ_AGAIN_MS = 5000

async function contextOpened($: EngineInterface) {
  if (!railAt || (await $.clock.now()) - railAt < READ_AGAIN_MS) return
  exactTried = false
  void refreshRail($).catch(err => log($, `rail: ${String(err)}`))
}

function railOutOfDate($: EngineInterface) {
  railInvalid = true
  void syncReading($).catch(err => log($, `reading: ${String(err)}`))
  if (!mainBusy) void refreshRail($).catch(err => log($, `rail: ${String(err)}`))
}

async function syncReading($: EngineInterface) {
  const v = { midTurn: railMidTurn, stale: railInvalid }
  await put('reading', v, () => $.state.set(READING, v))
}

const FRESH_MS = 60_000
async function keepFresh($: EngineInterface) {
  if (off || !paneOnScreen || !railAt || railBusy) return
  if ((await $.clock.now()) - railAt < FRESH_MS) return
  exactTried = false
  void refreshRail($).catch(err => log($, `rail: ${String(err)}`))
}

let peekLogged = false
async function peekLive($: EngineInterface) {
  const t = (await $.session.usage()).context?.tokens
  if (typeof t !== 'number' || !(t > 0) || t === liveNow) return
  if (!peekLogged) {
    peekLogged = true
    await log($, `live: moved at a response's first block, ${liveNow ?? '-'} to ${t}`)
  }
  liveNow = t
  afterDraw($, 'live', () => setLive($, liveNow ?? undefined))
}

async function checkAge($: EngineInterface) {
  if (!railAt) return
  const minutes = ageMinutes((await $.clock.now()) - railAt)
  await put('age', minutes, () => $.state.set(AGE, minutes))
}

function startAge($: EngineInterface) {
  ageTimer ??= clockEvery($, CLOCK_CHECK_MS, () => {
    void checkAge($).catch(() => undefined)
  })
}

async function countContext($: EngineInterface, how: typeof EXACT | typeof ESTIMATE) {
  if (how === ESTIMATE) return (await $.session.usage({ breakdown: ESTIMATE })).context?.breakdown
  exactTried = true
  const from = await $.clock.now()
  const breakdown = (await $.session.usage({ breakdown: EXACT })).context?.breakdown
  const took = (await $.clock.now()) - from
  if (took >= SLOW_COUNT_MS && !slowLogged) {
    slowLogged = true
    await log($, `rail: the exact count took ${Math.round(took / 1000)} s`)
  }
  return breakdown
}

async function readRail($: EngineInterface) {
  const during = mainBusy
  if (!railAt) await showRail($, ESTIMATE)
  if (await showRail($, EXACT)) {
    railMidTurn = during

    railInvalid = !railExact
    await syncReading($)
  }
}

async function showRail($: EngineInterface, how: typeof EXACT | typeof ESTIMATE): Promise<boolean> {
  let breakdown: Parameters<typeof buildRail>[0]
  let counted = how

  const liveAtStart = liveNow
  try {
    breakdown = await countContext($, how)
  } catch (err) {

    if (how === EXACT) {
      counted = ESTIMATE
      if (!failLogged) {
        failLogged = true
        await log($, `rail: the exact count failed, showing the estimate: ${String(err)}`)
      }
      breakdown = await countContext($, ESTIMATE).catch(() => undefined)
    }

  }
  let tools: string[] = []
  try {
    tools = (await $.tool.list()).filter(t => t.mcp || t.name.startsWith('mcp__')).map(t => t.name)
  } catch {

  }
  await noteMemory($, breakdown).catch(err => log($, `memory: ${String(err)}`))
  const keys = Array.isArray(breakdown?.categories) ? breakdown.categories.map(c => `${c.name}=${c.color}`).join(', ') : ''
  if (keys && keys !== keysLogged) {
    keysLogged = keys
    await log($, `rail: colours ${keys}`)
  }
  const now = await $.clock.now()
  if (breakdown && Array.isArray(breakdown.categories)) {
    const cats = breakdown.categories as { name: string; tokens: number }[]
    const sum = cats.filter(c => !/free space|autocompact|deferred/i.test(c.name)).reduce((n, c) => n + c.tokens, 0)
    const own = cats.find(c => isSince(c.name))
    const msgs = cats.find(c => /^messages$/i.test(c.name))
    await log($, `rail: read ${counted === EXACT ? 'exact' : 'estimate'} total ${breakdown.totalTokens} rows ${sum} messages ${msgs?.tokens ?? '-'} since ${own?.tokens ?? '-'} live ${liveNow ?? '-'}`)
  }
  const rail = buildRail(breakdown, tools, now)

  if (!rail) return false

  const usedNow = rail.context?.used ?? null
  if (liveNow !== null && liveNow === liveAtStart && usedNow !== null && usedNow < liveNow - SHRINK_MIN) {
    await log($, `rail: the rows read (${usedNow}) are under the live fill (${liveNow}) with no response since: the fill is dropped`)
    await dropLive($)
  }
  railAt = now
  railUsed = usedNow
  railExact = counted === EXACT && breakdown !== undefined
  await put('age', 0, () => $.state.set(AGE, 0))
  await put('rail', rail, () => $.state.set(RAIL, rail))
  startAge($)
  return breakdown !== undefined
}

async function refreshRail($: EngineInterface) {
  if (off || hidden) return
  if (railBusy) {
    railAgain = true
    return
  }
  railBusy = true
  try {
    do {
      railAgain = false
      await readRail($)
    } while (railAgain)
  } catch (err) {
    await log($, `rail: ${String(err)}`)
  } finally {
    railBusy = false
  }
}

let interactive = true

async function compactChat($: EngineInterface, words: string): Promise<{ how: 'done' | 'sent' } | { how: 'skip'; why: string }> {
  if (!interactive) {
    await $.command.run({ command: 'compact', args: words })
    return { how: 'sent' }
  }
  const r = await $.session.compact(words ? { instructions: words } : undefined)
  return r.skip ? { how: 'skip', why: r.skip } : { how: 'done' }
}

async function compactNow($: EngineInterface) {
  compacting = true
  say($, 'Compacting this chat. It can take a minute.')
  let done = false
  try {
    const r = await compactChat($, '')
    if (r.how === 'skip') say($, `Compact skipped: ${r.why}`)
    else {
      done = true
      if (r.how === 'done') say($, 'Chat compacted.')
    }
  } catch (err) {
    say($, `Could not compact: ${cut(oneLine(err instanceof Error ? err.message : String(err)), 100)}`)
  } finally {
    compacting = false
  }

  if (done) await dropLive($, 'compacted on the user press')
  exactTried = false
  await refreshRail($)
}

const COMPACT_TOOL = 'mcp__side-panel__compact'
type CompactAsk = { keep: string; then: string }

let compactAsk: CompactAsk | null = null

let askedInTurn = false
const ASKED_DROP =
  'Side Panel: the compact queued in this turn is dropped, because this turn asks the user a question. Let them answer ' +
  'first; compact at a good moment after that.'

function asksHim(args: Record<string, unknown>) {
  return (typeof args.ask === 'string' && args.ask.trim() !== '') || args.blocked === true
}

function endsOnQuestion(text: string) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const last = lines[lines.length - 1] ?? ''
  return /\?$/.test(last.replace(/[\s*_`"'”’)\]]+$/, ''))
}

async function queueCompact($: EngineInterface, args: Record<string, unknown>) {
  if (askedInTurn) return 'Not queued: this turn asks the user a question. Let them answer first, then compact at a good moment.'
  const keep = typeof args.keep === 'string' ? args.keep.trim() : ''
  if (!keep) return 'Not queued: keep is empty. Call it again with what the summary must keep.'
  const then = typeof args.then === 'string' ? args.then.trim() : ''
  const replaced = compactAsk !== null
  compactAsk = { keep, then }
  await log($, `compact: chat ${sessionId || '-'} queued${replaced ? ' in place of the one before' : ''}: ${cut(oneLine(keep), 80)}`)
  return (
    'Queued: this chat compacts as soon as this turn ends.' +
    (replaced ? ' This replaces the request queued before.' : '') +
    ' Finish your reply; never ask the user to compact.'
  )
}

const CARRY_ON = "Side Panel: compacted, carrying on with the summary's next step."
const NEXT_STEP = 'End the summary with this next step, word for word: '

type CarryOnWatch = { came: string[] }
let carryOnWatch: CarryOnWatch | null = null

const senderOf = (o: { kind: string; name?: string } | undefined) => (!o ? 'unknown' : o.kind === 'plugin' && o.name ? `plugin ${o.name}` : o.kind)

/** Runs a compaction Claude asked for with the compact tool (setting compactTool), once the turn has ended. */
async function compactAtTurnEnd($: EngineInterface, saved: boolean, stopped: boolean, asked: boolean) {
  const ask = compactAsk
  if (!ask || off || turnOn) return
  compactAsk = null
  const base = `compact: chat ${sessionId || '-'}`
  if (saved || stopped || asked || compacting) {
    const why = saved
      ? 'the 95% save goes first'
      : stopped
        ? 'the turn was stopped'
        : asked
          ? 'this turn asks you a question'
          : 'a compact is already running'
    say($, `Compact dropped: ${why}.`)
    await log($, `${base} dropped, ${why}`)
    return
  }
  compacting = true
  say($, 'Compacting this chat, as Claude asked. It can take a minute.')
  const tells = saveTells

  const watch: CarryOnWatch | null = ask.then ? { came: [] } : null
  carryOnWatch = watch
  let done = false
  try {
    const r = await compactChat($, ask.then ? `${ask.keep}\n\n${NEXT_STEP}${ask.then}` : ask.keep)
    if (r.how === 'skip') {
      say($, `Compact skipped: ${r.why}`)
      await log($, `${base} skipped: ${cut(oneLine(r.why), 100)}`)
    } else {
      done = true

      if (r.how === 'done') say($, 'Chat compacted.')
      await log($, `${base} ${r.how === 'done' ? 'compacted' : 'sent as /compact'}, keeping: ${cut(oneLine(ask.keep), 80)}`)
    }
  } catch (err) {
    const why = oneLine(err instanceof Error ? err.message : String(err))
    if (turnRunning(why)) {

      compactAsk ??= ask
      say($, 'Compact waits: a new turn started first.')
      await log($, `${base} waits, a turn started first`)
    } else {
      say($, `Could not compact: ${cut(why, 100)}`)
      await log($, `${base} failed: ${cut(why, 300)}`)
    }
  } finally {
    compacting = false
  }

  if (done) await dropLive($, 'compacted as Claude asked')
  exactTried = false
  await refreshRail($)

  if (carryOnWatch === watch) carryOnWatch = null
  if (!done || !ask.then) return

  if (saveTells !== tells) {
    await log($, `${base} then not sent, the 95% save went while it compacted`)
    return
  }

  if (watch && watch.came.length > 0) {
    await log($, `${base} then not sent, the chat already went on after the compact (first in: ${watch.came[0]})`)
    return
  }

  if (!(await stillMine($))) return
  try {
    await $.prompt.submit({ text: CARRY_ON })
    await log($, `${base} then sent in the summary: ${cut(oneLine(ask.then), 80)}`)
  } catch (err) {
    const why = cut(oneLine(err instanceof Error ? err.message : String(err)), 100)
    say($, `Chat compacted, but its next message could not be sent: ${why}`)
    await log($, `${base} then refused: ${why}`)
  }
}

const NOT_PERSON = new Set(['task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'channel', 'coordinator', 'observer', 'observer-activity'])
const fromPerson = (o: { kind: string; asUser?: true } | undefined) =>
  !o || !(NOT_PERSON.has(o.kind) || (o.kind === 'plugin' && o.asUser !== true))

const ASKS_HELPERS = /\b(sub-?agents?|agents?|helpers?|in parallel)\b/i

let openSeen = 0
const openPath = () => `${home}/.claude/mods/.open-${NAME}-${sessionId}`

async function checkOpen($: EngineInterface) {
  if (!sessionId) return
  const path = `${home}/.claude/mods/.open-${NAME}-${sessionId}`
  if (!(await $.fs.exists(path).catch(() => false))) return

  const { mtimeMs } = await $.fs.stat(path)
  if (mtimeMs <= openSeen) return
  openSeen = mtimeMs
  if (!off) await openPane($)
}

async function switchPoll($: EngineInterface) {
  await readSwitch($)
  await checkOpen($).catch(err => log($, `open request: ${String(err)}`))

  if (!off) await readTurns($).catch(err => log($, `turns: ${String(err)}`))
  if (!off) await readSharedQuota($).catch(err => log($, `shared quota: ${String(err)}`))

  if (!off) await readSharedFable($).catch(err => log($, `fable: shared: ${String(err)}`))
  if (!off) await showFableRing($).catch(err => log($, `fable: ring: ${String(err)}`))
  if (!off) await paceTick($).catch(err => log($, `pace: ${String(err)}`))
  if (!off) void fableCheck($, 'tick').catch(err => log($, `fable: ${String(err)}`))

  if (!off) void pollUsage($).catch(err => log($, `poll: ${String(err)}`))
}

const PLAN_TOOL = 'mcp__side-panel__plan'

const APP_PLAN = 'mcp__ccd_turn__update_plan'
const APP_WRAP_UP = 'mcp__ccd_turn__wrap_up'
const APP_PLAN_ONLY = true

const PLAN_CARD = false
const MIRRORED = new Set(['TodoWrite', 'TaskCreate', 'TaskUpdate', APP_PLAN, APP_WRAP_UP])

const SESSION_NAME = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/
const PLAN_PROMPT =
  'Your to-do list is the mcp__side-panel__plan tool (this app has no TodoWrite). The user watches it as a progress bar. ' +
  'For any task that needs 2 or more steps or tool calls, call it first, before other tools, with every step in order and the first one in_progress. ' +
  'Call it again with the full list each time a step finishes or a new one starts. Mark the last step completed before your final answer. ' +
  'When you write a plan for the user to approve, save its steps with the tool too, all pending, so the plan shows in the panel progress bar. ' +
  'A step that launches subagents is one step. Skip it only for a one-line answer with no tool calls.'

const NUDGE_AFTER = 1

const STALE_AFTER = 8
const NUDGE_NEW =
  'Side Panel: you have no plan for this task yet. Call mcp__side-panel__plan now with every step in order, so the user sees your progress.'
const NUDGE_CONT =
  'Side Panel: the plan has not changed this turn. If this is a new task, call mcp__side-panel__plan with its steps. If it carries on the last one, send the updated list.'
const NUDGE_STALE =
  'Side Panel: the plan has not changed in a while. If a step finished, call mcp__side-panel__plan with the full list now.'
const STATUSES: readonly PlanStatus[] = ['pending', 'in_progress', 'completed']

const DONE_HOLD_MS = 20_000

const ETA_MS = 30_000

const SLOW_DRAW_MS = 2_000

const OVER_SOON_MS = 60_000

const REASK_MS = 600_000
const OVER_GAP_MS = 60_000

const ASK_WAIT_MS = 3_000
const ASK_TIMEOUT_MS = 30_000

const ASK_TOKENS = 32
const ASK_MAX_MIN = 600

const ASK_MODEL = 'haiku'

const FORK_WAIT_MS = 90_000

const ASK_PROMPT_MAX = 7000

const HISTORY_KEEP = 80
const HISTORY_SHOWN = 40
const HISTORY_TEXT = 80

const ASK_HELPERS = 6

type PlanStep = { text: string; status: PlanStatus; doneAt?: string; startedAt?: string; id?: string }

type HistoryItem = { text: string; ms: number; job: string }

type Plan = { title: string; steps: PlanStep[]; updatedAt: string; startedAt?: string }
type StepIn = { text: string; status: PlanStatus; id?: string }

let plan: Plan | null = null

type AppStep = StepIn & { session?: true }
let appSteps: AppStep[] = []

let wrapHelpers: string[] | null = null

let endedSincePlan: 'none' | 'ok' | 'bad' = 'none'

let personTurn = true

let planDone = false
let planShown = false
let holdTimer: { cancel: () => void } | null = null

let etaTimer: { cancel: () => void } | null = null

let etaDrawn = ''

let aiEta: { step: number; all: number; at: number; stepText: string } | null = null

let askedSig = ''
let askTimer: { cancel: () => void } | null = null
let asking = false

let lastAskAt = 0
let overrunAsk: { text: string; at: number } | null = null

let chatLogged = false

let beneathLogged = false

function withoutEngine(tree: RenderNode | null | undefined): RenderNode | null {
  if (tree === null || tree === undefined) return null
  if (typeof tree === 'string') return tree
  if (tree.type === 'engine') return null
  const kids = (tree as { children?: RenderNode[] }).children
  if (!Array.isArray(kids)) return tree
  const children = kids.map(withoutEngine).filter((c): c is RenderNode => c !== null)
  if (children.length === kids.length) return tree
  if (children.length === 0 && tree.type === 'Box') return null
  return { ...tree, children } as RenderElement
}

let historyChain: Promise<void> = Promise.resolve()

let turnCalls = 0
let turnPlanned = false

let mainBusy = false
let nudged = false
let sincePlan = 0
let staleNudged = false

function withNudge<R>(r: R): R {
  if (APP_PLAN_ONLY) return r
  turnCalls++
  sincePlan++
  const live = !!plan && !planDone && plan.steps.length > 0
  let note: string | null = null
  if (!turnPlanned && !nudged && turnCalls >= NUDGE_AFTER) {
    nudged = true
    note = live ? NUDGE_CONT : NUDGE_NEW
  } else if (live && !staleNudged && sincePlan >= STALE_AFTER) {
    staleNudged = true
    note = NUDGE_STALE
  }
  if (!note || !r || typeof r !== 'object' || 'deny' in (r as object)) return r
  const had = (r as { context?: readonly string[] }).context ?? []
  return { ...r, context: [...had, note] }
}

const planPath = () => `${home}/.claude/mods-state/plan-${sessionId}.json`
const doneCount = (steps: { status: PlanStatus }[]) => steps.filter(st => st.status === 'completed').length
const isStatus = (v: unknown): v is PlanStatus => typeof v === 'string' && (STATUSES as readonly string[]).includes(v)

function stepStartMs(p: Plan, cur: PlanStep): number {
  const own = cur.startedAt ? Date.parse(cur.startedAt) : NaN
  if (Number.isFinite(own)) return own
  const stamps = p.steps
    .filter(st => st.status === 'completed' && st.doneAt)
    .map(st => Date.parse(st.doneAt!))
    .filter(Number.isFinite)
  return stamps.length ? Math.max(...stamps) : p.startedAt ? Date.parse(p.startedAt) : NaN
}

type EtaRaw = { step: number | null; run: number | null; all: number }
// ---- The plan (the chat's task list) and its time estimate; asking Claude is the aiEta setting ----
function etaRaw(p: Plan, now: number): EtaRaw | null {
  const done = p.steps.filter(st => st.status === 'completed')
  if (!p.steps.length || done.length === p.steps.length) return null
  const cur = p.steps.find(st => st.status === 'in_progress')
  const from = cur ? stepStartMs(p, cur) : NaN
  const run = Number.isFinite(from) ? Math.max(0, now - from) : null
  if (aiEta) {
    const gone = Math.max(0, now - aiEta.at)
    const step = cur && cur.text === aiEta.stepText ? aiEta.step * 60_000 - gone : null
    return { step, run, all: Math.max(aiEta.all * 60_000 - gone, step !== null && step > 0 ? step : 0) }
  }
  const start = p.startedAt ? Date.parse(p.startedAt) : NaN
  const stamps = done.map(st => (st.doneAt ? Date.parse(st.doneAt) : NaN)).filter(Number.isFinite)
  if (!Number.isFinite(start) || !done.length || !stamps.length) return null
  const avg = (Math.max(...stamps) - start) / done.length

  if (!(avg > 0)) return null
  const notStarted = p.steps.length - done.length - (cur ? 1 : 0)
  const step = cur && run !== null ? avg - run : null
  return { step, run, all: (step !== null && step > 0 ? step : 0) + avg * notStarted }
}

const leftText = (ms: number) => `~${minuteText(Math.max(1, Math.round(ms / 60_000)) * 60_000)}`

function etaNow(p: Plan, now: number): { step: string; all: string; at: string } | null {
  const raw = etaRaw(p, now)
  if (raw === null) return null
  const step = raw.step === null ? '' : raw.step > 0 ? leftText(raw.step) : raw.run === null ? '' : `running ${minuteText(raw.run)}`
  const end = raw.all > 0 ? new Date(now + raw.all) : null
  return {
    step,
    all: raw.all > 0 ? leftText(raw.all) : '?',
    at: end && Number.isFinite(end.getTime()) ? `~${clockText(end)}` : '',
  }
}

const etaSig = (eta: { step: string; all: string; at: string } | null) => (eta ? `${eta.step}|${eta.all}|${eta.at}` : '')

const sigOf = (p: Plan) => JSON.stringify([p.startedAt ?? '', p.steps.map(st => [st.text, st.status])])

const wholeMinutes = (ms: number) => Math.max(0, Math.round(ms / 60_000))

function askPrompt(p: Plan, now: number, history: HistoryItem[], running: Helper[]): string {
  const start = p.startedAt ? Date.parse(p.startedAt) : NaN
  const done = p.steps
    .filter(st => st.status === 'completed')
    .map(st => ({ st, at: st.doneAt ? Date.parse(st.doneAt) : NaN }))
    .sort((a, b) => (Number.isFinite(a.at) ? a.at : 0) - (Number.isFinite(b.at) ? b.at : 0))
  let prev = start
  const finished = done
    .map(({ st, at }) => {
      const mins = Number.isFinite(at) && Number.isFinite(prev) ? Math.max(1, Math.round((at - prev) / 60_000)) : null
      if (Number.isFinite(at)) prev = at
      return `${cut(st.text, 90)}${mins === null ? '' : ` (${mins})`}`
    })
    .slice(-30)
  const cur = p.steps.find(st => st.status === 'in_progress')
  const from = cur ? stepStartMs(p, cur) : NaN
  const ran = Number.isFinite(from) ? wholeMinutes(now - from) : 0
  const rest = p.steps
    .filter(st => st.status !== 'completed' && st !== cur)
    .slice(0, 30)
    .map(st => cut(st.text, 90))
  const helperLines = running
    .filter(hp => hp.phase === 'working')
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, ASK_HELPERS)
    .map(hp => `${cut(oneLine(hp.description), 60)} (${hp.type}, ${wholeMinutes(now - hp.startedAt)} min, ${tokenText(hp.tokens + hp.turnTokens)} tokens, ${hp.count} steps)`)
  const job = p.startedAt ?? ''
  const before = history
    .filter(h => h.job !== job)
    .slice(-HISTORY_SHOWN)
    .map(h => `${cut(oneLine(h.text), HISTORY_TEXT)} (${h.ms < 60_000 ? '<1' : Math.round(h.ms / 60_000)})`)
  const build = (past: string[]) =>
    'You estimate how long an AI coding agent needs to finish its task list. ' +
    `${Number.isFinite(start) ? `Job so far: ${wholeMinutes(now - start)} min. ` : ''}` +
    `Done steps, minutes each: ${finished.length ? finished.join('; ') : 'none yet'}. ` +
    `Current step, running for ${ran} min: ${cur ? cut(cur.text, 90) : 'none'}. ` +
    `Not started: ${rest.length ? rest.join('; ') : 'none'}. ` +
    `Helper agents running now: ${helperLines.length ? helperLines.join('; ') : 'none'}. ` +
    `${past.length ? `Steps of earlier jobs, minutes each: ${past.join('; ')}. ` : ''}` +
    'Steps that run helper agents, builds, tests, browsers or screenshots often take 10 to 40 minutes; reading or small edits take 1 to 3. ' +
    'Reply with two whole numbers separated by a space: the minutes left on the current step, then the minutes until every step is done.'
  let past = before
  let text = build(past)
  while (text.length > ASK_PROMPT_MAX && past.length) {
    past = past.slice(1)
    text = build(past)
  }
  return text
}

function minutePair(a: string, b: string): { step: number; all: number } {
  const hold = (n: string) => Math.min(ASK_MAX_MIN, Math.max(1, Math.round(parseFloat(n))))
  const step = hold(a)
  return { step, all: Math.max(step, hold(b)) }
}

function twoNumbers(text: string): { step: number; all: number } | null {

  const nums = text.match(/\d+(?:\.\d+)?/g)
  if (!nums || nums.length < 2) return null
  return minutePair(nums[0]!, nums[1]!)
}

function chatNumbers(text: string): { step: number; all: number } | null {
  const line = /ETA\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)/i.exec(text)
  return line ? minutePair(line[1]!, line[2]!) : twoNumbers(text)
}

function forkPrompt(p: Plan): string {
  const cur = p.steps.find(st => st.status === 'in_progress')
  return (
    'Side Panel question, answer in one line and nothing else: ' +
    'ETA <minutes left on the current step> <minutes until every step of your task list is done>. ' +
    `Current step: ${cur ? cut(oneLine(cur.text), 90) : 'none'}. Whole numbers, for example: ETA 4 25`
  )
}

type ChatReply = Awaited<ReturnType<EngineInterface['model']['fork']>> | { isAnswered: false; reason: 'timeout' }

async function askChat($: EngineInterface, prompt: string): Promise<ChatReply> {
  let stop = () => {}
  const late = new Promise<ChatReply>(resolve => {
    const t = clockAfter($, FORK_WAIT_MS, () => resolve({ isAnswered: false, reason: 'timeout' }))
    stop = () => t.cancel()
  })
  try {
    return await Promise.race([$.model.fork({ prompt }), late])
  } finally {
    stop()
  }
}

const isHistory = (h: unknown): h is HistoryItem => {
  const o = h as Partial<HistoryItem> | null
  return !!o && typeof o.text === 'string' && typeof o.ms === 'number' && Number.isFinite(o.ms) && typeof o.job === 'string'
}

async function readHistory($: EngineInterface): Promise<HistoryItem[]> {
  try {
    const v = await $.store.get('history')
    return Array.isArray(v) ? v.filter(isHistory) : []
  } catch {
    return []
  }
}

function recordHistory($: EngineInterface, items: HistoryItem[]) {
  if (!items.length) return
  historyChain = historyChain.then(async () => {
    try {
      await $.store.set('history', [...(await readHistory($)), ...items].slice(-HISTORY_KEEP))
    } catch (err) {
      await log($, `history: ${String(err)}`)
    }
  })
}

async function guessMinutes($: EngineInterface, snapshot: Plan, now: number): Promise<{ step: number; all: number } | null> {
  if (!settings.aiEta) return null
  let why: string
  try {
    const r = await askChat($, forkPrompt(snapshot))
    if (r.isAnswered) {
      const m = chatNumbers(r.text)
      if (m) {
        if (!chatLogged) {
          chatLogged = true
          await log($, 'eta: answered by the chat')
        }
        return m
      }
      why = `no numbers in its reply: ${cut(oneLine(r.text), 60)}`
    } else if (r.reason === 'aborted') {

      await log($, 'eta: the chat was interrupted, no answer, using the formula')
      return null
    } else {
      why = r.reason === 'api-error' ? `api-error ${String(r.status)} ${r.error}` : r.reason
    }
  } catch (err) {
    why = `error ${String(err)}`
  }
  await log($, `eta: the chat gave no usable answer (${why}), asking ${ASK_MODEL}`)
  try {
    const r = await $.model.complete({
      model: ASK_MODEL,
      effort: 'low',
      maxTokens: ASK_TOKENS,
      timeoutMs: ASK_TIMEOUT_MS,
      prompt: askPrompt(snapshot, now, await readHistory($), helpers),
    })
    if (!r.isAnswered) {
      await log($, `eta: no answer (${r.reason}${r.reason === 'api-error' ? ` ${String(r.status)} ${r.error}` : ''}), using the formula`)
      return null
    }
    const m = twoNumbers(r.text)
    if (!m) await log($, `eta: no two numbers in the reply, using the formula: ${cut(oneLine(r.text), 60)}`)
    return m
  } catch (err) {
    await log($, `eta: ${String(err)}, using the formula`)
    return null
  }
}

async function ask($: EngineInterface, why: 'plan' | 'overrun' = 'plan') {

  if (!plan || planDone || off || asking || !plan.steps.some(st => st.status === 'in_progress')) return
  const sent = sigOf(plan)
  const snapshot = plan
  asking = true
  askedSig = sent
  const cur = snapshot.steps.find(st => st.status === 'in_progress')
  try {

    const began = await $.clock.now()
    lastAskAt = began
    if (why === 'overrun' && cur) overrunAsk = { text: cur.text, at: began }
    const minutes = await guessMinutes($, snapshot, began)

    if (!plan || planDone || sigOf(plan) !== sent) return

    if (minutes) aiEta = { ...minutes, at: await $.clock.now(), stepText: cur?.text ?? '' }
    else if (why === 'plan') aiEta = null
    await drawPlan($)
  } catch (err) {
    await log($, `eta: ${String(err)}`)
  } finally {
    asking = false
    wantEstimate($)
  }
}

async function askIfLate($: EngineInterface, now: number) {

  if (!plan || planDone || off || asking || askTimer || !mainBusy) return
  const cur = plan.steps.find(st => st.status === 'in_progress')
  const raw = etaRaw(plan, now)
  if (!cur || !raw || raw.step === null || raw.step >= OVER_SOON_MS) return

  if (raw.run !== null && raw.run > ASK_MAX_MIN * 60_000) return
  if (lastAskAt && now - lastAskAt < OVER_GAP_MS) return
  if (overrunAsk && overrunAsk.text === cur.text && now - overrunAsk.at < REASK_MS) return
  await ask($, 'overrun')
}

function wantEstimate($: EngineInterface) {
  if (!plan || planDone || off || !plan.steps.some(st => st.status === 'in_progress')) {
    askTimer?.cancel()
    askTimer = null
    return
  }
  if (askTimer || asking || sigOf(plan) === askedSig) return
  askTimer = clockAfter($, ASK_WAIT_MS, () => {
    askTimer = null
    void ask($).catch(err => log($, `eta: ${String(err)}`))
  })
}

async function writePlan($: EngineInterface) {
  if (!plan || !sessionId || !home) return
  try {
    const body = {
      title: plan.title,
      steps: plan.steps.map(st => ({
        text: st.text,
        status: st.status,
        ...(st.doneAt ? { doneAt: st.doneAt } : {}),
        ...(st.startedAt && st.status === 'in_progress' ? { startedAt: st.startedAt } : {}),
      })),
      updatedAt: plan.updatedAt,
      ...(plan.startedAt ? { startedAt: plan.startedAt } : {}),

      ...(appSteps.length === plan.steps.length
        ? {
            app: {
              statuses: appSteps.map(st => st.status),
              sessions: appSteps.flatMap((st, i) => (st.session ? [i] : [])),
              wrapHelpers,
              ended: endedSincePlan,
            },
          }
        : {}),
    }
    await $.fs.write(planPath(), `${JSON.stringify(body, null, 2)}\n`)
  } catch (err) {
    await log($, `write plan: ${String(err)}`)
  }
}

async function drawPlan($: EngineInterface) {
  const now = await $.clock.now()
  const eta = plan && planShown && !planDone ? etaNow(plan, now) : null
  etaDrawn = etaSig(eta)
  const still = stillText(now)
  stillDrawn = still
  const value: BandPlan | null = plan
    ? { title: plan.title, steps: plan.steps.map(st => ({ text: st.text, status: st.status })), shown: planShown, eta, still }
    : null

  await put('plan', value, () => $.state.set(PLAN, value))

  if (plan && planShown && !planDone && plan.steps.length) {
    etaTimer ??= clockEvery($, ETA_MS, () => {
      void refreshEta($).catch(err => log($, `eta: ${String(err)}`))
    })
  } else {
    etaTimer?.cancel()
    etaTimer = null
  }
}

async function refreshEta($: EngineInterface) {
  if (!plan || !planShown || planDone) return
  const now = await $.clock.now()
  if (etaSig(etaNow(plan, now)) !== etaDrawn) await drawPlan($)
  await askIfLate($, now)
}

function say($: EngineInterface, text: string) {
  try {
    $.ui.toast(cut(text, 140))
  } catch {

  }
}

function shownSteps(): StepIn[] {
  const running = new Set(helpers.filter(hp => hp.phase === 'working').map(hp => hp.id))
  const steps: StepIn[] = appSteps.map(({ text, status }) => ({ text, status }))
  if (wrapHelpers) return wrapHelpers.some(id => running.has(id)) ? steps : steps.map(st => ({ ...st, status: 'completed' as const }))
  const last = steps.length - 1
  const lastLeft = last >= 0 && appSteps.every((st, i) => (i === last ? st.status === 'in_progress' && !st.session : st.status === 'completed'))
  if (lastLeft && endedSincePlan === 'ok' && !running.size && !(mainBusy && !personTurn)) steps[last]!.status = 'completed'
  return steps
}

async function showApp($: EngineInterface) {
  if (!appSteps.length) return
  const shown = shownSteps()

  if (plan && plan.steps.length === shown.length && plan.steps.every((st, i) => st.text === shown[i]!.text && st.status === shown[i]!.status))
    return writePlan($)
  await applyPlan($, undefined, shown, true)
}

async function applyPlan($: EngineInterface, title: string | undefined, incoming: StepIn[], cont = false) {
  const now = new Date(await $.clock.now()).toISOString()
  const allDone = incoming.length > 0 && incoming.every(st => st.status === 'completed')

  const fresh = !plan || (planDone && !allDone && !cont)
  const old = fresh ? [] : plan!.steps
  const used = new Set<number>()
  const match = (st: StepIn) => {
    const i = old.findIndex((o, k) => !used.has(k) && (st.id ? o.id === st.id : o.text === st.text))
    if (i >= 0) used.add(i)
    return i >= 0 ? old[i] : undefined
  }

  const marks = fresh
    ? []
    : [plan!.startedAt, ...plan!.steps.map(st => (st.status === 'completed' ? st.doneAt : undefined))]
        .map(t => (t ? Date.parse(t) : NaN))
        .filter(Number.isFinite)
  const boundary = marks.length ? Math.max(...marks) : NaN
  const justDone: { text: string; startedAt?: string; matched: boolean }[] = []
  const steps: PlanStep[] = incoming.map(st => {
    const was = match(st)
    const step: PlanStep = { text: st.text, status: st.status, ...(st.id ? { id: st.id } : {}) }
    if (st.status === 'in_progress') step.startedAt = was?.status === 'in_progress' && was.startedAt ? was.startedAt : now
    if (st.status === 'completed') {
      step.doneAt = was?.status === 'completed' && was.doneAt ? was.doneAt : now
      if (was?.status !== 'completed' && !fresh)
        justDone.push({ text: st.text, matched: !!was, ...(was?.startedAt ? { startedAt: was.startedAt } : {}) })
    }
    return step
  })
  const wasDone = planDone && !fresh

  const sameJob = !fresh && used.size > 0
  const startedAt = sameJob ? plan!.startedAt : now
  if (!sameJob) {
    aiEta = null
    askedSig = ''
    overrunAsk = null
  }
  plan = { title: title?.trim() || (fresh ? 'Plan' : plan!.title), steps, updatedAt: now, ...(startedAt ? { startedAt } : {}) }
  planDone = allDone

  let usedBoundary = justDone.some(j => j.startedAt)
  const took: HistoryItem[] = []
  for (const j of justDone) {
    if (!j.matched) continue
    let from = j.startedAt ? Date.parse(j.startedAt) : NaN
    if (!Number.isFinite(from)) {
      if (usedBoundary) continue
      usedBoundary = true
      from = boundary
    }
    const ms = Date.parse(now) - from
    if (Number.isFinite(ms) && ms >= 1000) took.push({ text: cut(oneLine(j.text), HISTORY_TEXT), ms, job: startedAt ?? '' })
  }
  recordHistory($, took)
  if (!steps.length) planShown = false
  else if (allDone && !wasDone) {
    planShown = true
    say($, steps.length === 1 ? 'All steps done.' : `All ${steps.length} steps done.`)
    holdTimer?.cancel()
    holdTimer = clockAfter($, DONE_HOLD_MS, () => {
      holdTimer = null
      planShown = false
      void drawPlan($).catch(err => log($, `hide plan: ${String(err)}`))
    })
  } else if (!allDone) {
    planShown = true
    holdTimer?.cancel()
    holdTimer = null
    if (justDone.length) say($, `Done: ${justDone.map(j => j.text).join(', ')}`)
  }
  await writePlan($)
  await drawPlan($)

  wantEstimate($)
}

async function planFromTool($: EngineInterface, args: Record<string, unknown>) {
  const raw = args.steps
  if (!Array.isArray(raw)) return 'Plan not saved: send steps as a list of { text, status }.'
  const steps: StepIn[] = []
  for (const st of raw as unknown[]) {
    const o = (st && typeof st === 'object' ? st : {}) as Record<string, unknown>
    const text = typeof o.text === 'string' ? oneLine(o.text) : ''
    if (!text) return 'Plan not saved: every step needs its text.'
    if (!isStatus(o.status)) return `Plan not saved: "${cut(text, 40)}" needs a status of pending, in_progress or completed.`
    steps.push({ text, status: o.status })
  }
  await applyPlan($, typeof args.title === 'string' ? oneLine(args.title) : undefined, steps)
  return `Plan saved: ${doneCount(steps)} of ${steps.length} steps done.`
}

/** Mirrors the app's task list tool calls into the pane's plan. */
async function mirror($: EngineInterface, tool: string, args: Record<string, unknown>, r: unknown) {
  if (!PLAN_CARD) return
  const res = (r as { result?: unknown; isError?: boolean; deny?: string } | undefined) ?? {}
  if (res.deny || res.isError) return
  if (tool === APP_PLAN) {
    wrapHelpers = null
    endedSincePlan = 'none'

    if (Array.isArray(args.items)) {
      const steps: AppStep[] = []
      for (const t of args.items as unknown[]) {
        const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>
        const text = typeof o.content === 'string' ? oneLine(o.content) : ''
        if (!text) continue
        const status = o.status === 'completed' || o.status === 'in_progress' ? o.status : 'pending'
        steps.push({ text, status, ...(typeof o.session === 'string' && SESSION_NAME.test(o.session) ? { session: true as const } : {}) })
        if (steps.length >= 12) break
      }
      appSteps = steps
      await applyPlan($, undefined, steps.map(({ text, status }) => ({ text, status })))
      return
    }

    const st = appSteps.map(s => s.status)
    const step = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= st.length
    if (Array.isArray(args.done)) for (const n of args.done as unknown[]) if (step(n)) st[n - 1] = 'completed'
    if (step(args.start)) st[args.start - 1] = 'in_progress'
    if (args.advance === true || args.advance === 'true') {
      const cur = st.indexOf('in_progress')
      if (cur >= 0) st[cur] = 'completed'
      const after = st.indexOf('pending', cur + 1)
      const nxt = after >= 0 ? after : st.indexOf('pending')
      if (nxt >= 0) st[nxt] = 'in_progress'
    }
    appSteps = appSteps.map((s, i) => ({ ...s, status: st[i]! }))
    await showApp($)
    return
  }
  if (tool === APP_WRAP_UP) {

    if (!appSteps.length || typeof args.recap !== 'string' || !args.recap.trim()) return
    wrapHelpers = helpers.filter(hp => hp.phase === 'working').map(hp => hp.id)
    await showApp($)
    return
  }

  appSteps = []
  wrapHelpers = null
  if (tool === 'TodoWrite') {
    const todos = Array.isArray(args.todos) ? (args.todos as unknown[]) : []
    const steps: StepIn[] = []
    for (const t of todos) {
      const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>
      const text = typeof o.content === 'string' ? oneLine(o.content) : ''
      if (text) steps.push({ text, status: isStatus(o.status) ? o.status : 'pending' })
    }
    await applyPlan($, undefined, steps)
    return
  }
  const current: StepIn[] = plan && !planDone ? plan.steps.map(st => ({ text: st.text, status: st.status, ...(st.id ? { id: st.id } : {}) })) : []
  if (tool === 'TaskCreate') {
    const text = typeof args.subject === 'string' ? oneLine(args.subject) : ''
    if (!text) return
    const out = (res.result ?? {}) as { task?: { id?: unknown } }
    const id = typeof out.task?.id === 'string' ? out.task.id : undefined
    await applyPlan($, undefined, [...current, { text, status: 'pending', ...(id ? { id } : {}) }])
    return
  }

  const id = typeof args.taskId === 'string' ? args.taskId : ''
  const all: StepIn[] = plan ? plan.steps.map(st => ({ text: st.text, status: st.status, ...(st.id ? { id: st.id } : {}) })) : []
  const i = all.findIndex(st => st.id === id)
  const subject = typeof args.subject === 'string' ? oneLine(args.subject) : ''
  if (args.status === 'deleted') {
    if (i >= 0) await applyPlan($, undefined, all.filter((_, k) => k !== i))
    return
  }
  const status = isStatus(args.status) ? args.status : undefined
  if (i < 0) {
    if (subject) await applyPlan($, undefined, [...current, { text: subject, status: status ?? 'pending', id }])
    return
  }
  all[i] = { ...all[i]!, ...(subject ? { text: subject } : {}), ...(status ? { status } : {}) }
  await applyPlan($, undefined, all)
}

async function loadPlan($: EngineInterface) {
  if (!PLAN_CARD || plan || !sessionId || !home) return
  try {
    if (!(await $.fs.exists(planPath()))) return
    const json = JSON.parse(String(await $.fs.read(planPath()))) as {
      title?: unknown
      steps?: unknown
      updatedAt?: unknown
      startedAt?: unknown
      app?: { statuses?: unknown; sessions?: unknown; wrapHelpers?: unknown; ended?: unknown }
    }
    const steps: PlanStep[] = (Array.isArray(json.steps) ? (json.steps as Record<string, unknown>[]) : [])
      .filter(st => st && typeof st.text === 'string' && isStatus(st.status))
      .map(st => ({
        text: String(st.text),
        status: st.status as PlanStatus,
        ...(typeof st.doneAt === 'string' ? { doneAt: st.doneAt } : {}),
        ...(typeof st.startedAt === 'string' ? { startedAt: st.startedAt } : {}),
      }))
    plan = {
      title: typeof json.title === 'string' && json.title ? json.title : 'Plan',
      steps,
      updatedAt: typeof json.updatedAt === 'string' ? json.updatedAt : '',
      ...(typeof json.startedAt === 'string' && json.startedAt ? { startedAt: json.startedAt } : {}),
    }
    planDone = steps.length > 0 && steps.every(st => st.status === 'completed')
    planShown = steps.length > 0 && !planDone

    const app = json.app
    const statuses = Array.isArray(app?.statuses) && app.statuses.length === steps.length && app.statuses.every(isStatus) ? (app.statuses as PlanStatus[]) : null
    const sessions = Array.isArray(app?.sessions) ? (app.sessions as unknown[]) : []
    appSteps = steps.map((st, i) => ({ text: st.text, status: statuses?.[i] ?? st.status, ...(sessions.includes(i) ? { session: true as const } : {}) }))
    wrapHelpers = statuses && Array.isArray(app?.wrapHelpers) ? (app.wrapHelpers as unknown[]).filter((x): x is string => typeof x === 'string') : null
    endedSincePlan = statuses && (app?.ended === 'ok' || app?.ended === 'bad') ? app.ended : 'none'
    await drawPlan($)
  } catch (err) {
    await log($, `load plan: ${String(err)}`)
  }
}

async function toggleIn($: EngineInterface, field: 'open' | 'folded', id: string) {
  const { value = { open: [], folded: [] } } = await $.state.get(VIEW)
  const list = value[field]
  const nextList = list.includes(id) ? list.filter(x => x !== id) : [...list, id]
  await $.state.set(VIEW, { ...value, [field]: nextList })
}

function fitRow(label: string, dim: string, w: number): [string, string] {
  if (label.length >= w || !dim) return [cut(label, w), '']
  const room = w - label.length - 2
  if (room < 4) return [label, '']
  return [label, dim.length > room ? `…${dim.slice(-(room - 1))}` : dim]
}

const CLAY = '#E76624'

const FAIL = '#D9534F'

const TRACK = 'rgba(128,128,128,0.25)'
const BAR_H = 6

const CTX_BAR_H = 4

const SMALL = 'footnote' as const

const CTX_GAP = { title: 6, bar: 4, rows: 9, row: 7, deferred: 13, list: 11, listRow: 4, rest: 12 }

const PX_COL = 6.5

const TOK_W = 7
const PCT_W = 7
const STATUS_W = 11
const COMPACT_W = 20

const LOGO_PX = 28
const LOGO_W = 5
const PILL = 'rgba(128,128,128,0.25)'
const ALWAYS = '#338CED'

const LINE_RING_PX = 14
const ringGlyph = (p: number) => (p <= 0 ? '○' : p < 37.5 ? '◔' : p < 62.5 ? '◑' : p < 87.5 ? '◕' : '●')

const noop = () => undefined

const barCache = new Map<string, string>()

function roundBar(w: number, ratio: number, color: string): string {
  const h = BAR_H
  const fillW = ratio <= 0 ? 0 : Math.min(w, Math.max(h, Math.round(w * ratio)))
  const key = `${w}|${fillW}|${color}`
  const hit = barCache.get(key)
  if (hit) return hit
  const fill = fillW > 0 ? `<rect width="${fillW}" height="${h}" rx="${h / 2}" fill="${color}"/>` : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="${h / 2}" fill="${TRACK}"/>${fill}</svg>`
  barCache.set(key, svg)
  return svg
}

const GLIDE_S = 1.8
const GLIDE_SHARE = 0.3

const GLIDE_MS = GLIDE_S * 1000
const GLIDE_STEP_MS = 100

const glideStep = (now: number) => Math.floor((((now % GLIDE_MS) + GLIDE_MS) % GLIDE_MS) / GLIDE_STEP_MS)

function glideBar(w: number, now: number): string {
  const step = glideStep(now)
  const key = `glide|${w}|${step}`
  const hit = barCache.get(key)
  if (hit) return hit
  const h = BAR_H
  const seg = Math.max(h * 2, Math.round(w * GLIDE_SHARE))
  const k = `gl${w}`
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><clipPath id="${k}c"><rect width="${w}" height="${h}" rx="${h / 2}"/></clipPath></defs>` +
    `<style>.${k}{transform:translateX(-${seg}px);animation:${k}g ${GLIDE_S}s ease-in-out infinite;animation-delay:-${((step * GLIDE_STEP_MS) / 1000).toFixed(1)}s}` +
    `@keyframes ${k}g{0%{transform:translateX(-${seg}px)}100%{transform:translateX(${w}px)}}` +
    `@media (prefers-reduced-motion: reduce){.${k}{animation:none;transform:translateX(${Math.round((w - seg) / 2)}px)}}</style>` +
    `<rect width="${w}" height="${h}" rx="${h / 2}" fill="${TRACK}"/>` +
    `<g clip-path="url(#${k}c)"><rect class="${k}" width="${seg}" height="${h}" rx="${h / 2}" fill="${CLAY}"/></g></svg>`
  barCache.set(key, svg)
  return svg
}

const SPLIT_GREY = '#9C9C9C'
const MYTHOS_PURPLE = '#9333ea'

const SPLIT_TOK_W = 6
const SPLIT_USD_W = 7

const SPLIT_GAP = { line: 12, head: 10, bar: 8, rows: 8, row: 4, all: 8 }

const WIDE_MARKUP_W = 2000

const MODEL_COLOUR: Record<string, string> = { opus: '#E76624', sonnet: '#338CED', haiku: '#959595' }
const ROW_SPARE = ['#00A888', '#D28E05', '#D55181', '#008300', '#9085E9', '#E66767']

const UNCOUNTED_COLOUR = TRACK_GREY
const UNCOUNTED_TERMINAL = '#2B2B2B'
const UNCOUNTED_MIN_TOKENS = 1000
function rowColours(rows: readonly { model: string }[]): string[] {
  const used = new Set<string>()
  let next = 0
  return rows.map(r => {
    const own = MODEL_COLOUR[/opus|sonnet|haiku/.exec(r.model.toLowerCase())?.[0] ?? '']
    let colour = own && !used.has(own) ? own : ''
    while (!colour && next < ROW_SPARE.length) {
      const spare = ROW_SPARE[next++]!
      if (!used.has(spare)) colour = spare
    }
    colour ||= ROW_SPARE[used.size % ROW_SPARE.length]!
    used.add(colour)
    return colour
  })
}

function dearestFirst(rows: readonly { usd: number; tokens: number }[]): number[] {
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
  return rows.map((_, i) => i).sort((a, z) => n(rows[z]?.usd) - n(rows[a]?.usd) || n(rows[z]?.tokens) - n(rows[a]?.tokens) || a - z)
}

const usdText = (usd: number) => `$${usd.toFixed(2)}`

const rowTokText = (r: SplitRow) => (r.role === 'agents' && r.tokens === 0 && r.calls ? `${r.calls} calls` : tokenText(r.tokens))
const rowUsdText = (r: SplitRow) => r.api ? (r.priced ? `≈${usdText(r.usd)}` : 'n/a') : usdText(r.usd)
const rowTip = (r: SplitRow) => {
  if (!r.api) return r.tip
  const source = !r.priced ? 'not listed' : r.via === 'openai' ? 'OpenAI list' : ['gemini', 'vertex_ai', 'google'].includes(r.via ?? '') ? 'Google list' : `via ${r.via || 'other provider'}`
  return `${r.tip ? `${r.tip} · ` : ''}API price (${source}), paid by your ${r.model.startsWith('gpt-') ? 'ChatGPT' : 'Google AI Pro'} plan`
}

const howOf = (r: SplitRow) => [r.effort, r.role, r.fast ? 'fast' : ''].filter(Boolean).join(' · ')

function splitBarSvg(w: number, parts: readonly { share: number; color: string }[]): string {
  const h = BAR_H
  const gap = 2
  const room = Math.max(1, w - gap * Math.max(0, parts.length - 1))
  let x = 0
  const rects = parts
    .map((p, i) => {
      const width = i === parts.length - 1 ? Math.max(0, w - x) : Math.min(Math.max(0, w - x), Math.max(2, Math.round(Math.max(0, p.share) * room)))
      const r = `<rect x="${x}" width="${width}" height="${h}" fill="${p.color}"/>`
      x += width + gap
      return r
    })
    .join('')
  const key = `split|${w}|${rects}`
  const hit = barCache.get(key)
  if (hit) return hit
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE_MARKUP_W}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">` +
    `<defs><clipPath id="s"><rect width="${w}" height="${h}" rx="${h / 2}"/></clipPath></defs>` +
    `<g clip-path="url(#s)"><rect width="${w}" height="${h}" fill="${TRACK}"/>${rects}</g></svg>`
  barCache.set(key, svg)
  return svg
}

const RULE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE_MARKUP_W}" height="1" viewBox="0 0 10 1" preserveAspectRatio="none"><rect width="10" height="1" fill="${TRACK}"/></svg>`

const TILE_RULE_PX = 36
const VRULE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="${TILE_RULE_PX}" viewBox="0 0 1 10" preserveAspectRatio="none"><rect width="1" height="10" fill="${TRACK}"/></svg>`

const callTime = (c: AdvisorCall) => (c.at === null ? '' : clockText(new Date(c.at)))

// ---- Hooks: session start, prompts, turns, tool calls, helpers, and the pane's drawing ----
export const register: Register = (on, options) => {
  settings = settingsFrom(options)
  on('session.start', async ($, e, next) => {

    copyMark = String(await $.clock.now().catch(() => 0))
    await $.state.set(COPY, { mark: copyMark }).catch(err => log($, `copy: ${String(err)}`))

    saveReady = false
    outsideAt = 0
    outsideShown = undefined
    outsideSaveWindows = []
    paneOnScreen = false
    apiAgentsData = null
    apiAgentsReadAt = -Infinity
    apiAgentsShown = 'null'
    apiAgentsAsked = false
    apiAgentsReading = false
    stopApiAgents()
    turnOn = false
    savePending = []
    saveRetry = { five_hour: null, seven_day: null }
    saveTimer?.cancel()
    saveTimer = null
    saveInTurn = false

    lastReplyAt = null
    replyRead = false
    coldLogged = { five_hour: null, seven_day: null }

    turnsHere = false
    turnsSeat = null
    turnsStamped = 0
    turnsFailed = false
    compactAsk = null
    askedInTurn = false

    pollAt = 0
    pollFails = 0
    pollOff = false
    pollAnswered = false
    agyRoot = ''
    agyRootAt = -Infinity
    interactive = e.isInteractive !== false
    try {
      home = await findHome($)

      const previous = (await $.state.get(OUTSIDE)).value ?? null
      outsideShown = JSON.stringify(previous)
      if (!previous) {
        const { text, table } = await geminiNow($, await $.clock.now(), false)
        if (table) {
          const initial = { accounts: [], ...(text ? { gemini: text } : {}), tables: [table] }
          await $.state.set(OUTSIDE, initial)
          outsideShown = JSON.stringify(initial)
        }
      }
      await readApiPrices($).catch(err => log($, `api prices: ${String(err)}`))
      try {
        saveSent = sentOf((await $.state.get(SAVE)).value)
      } catch (err) {
        log($, `save: the windows already told could not be read: ${String(err)}`)
      }

      account = ((await $.env.get('CLAUDE_CODE_ACCOUNT_UUID').catch(() => undefined)) ?? '').replace(/[^0-9A-Za-z-]/g, '')
      await paceAtStart($).catch(err => log($, `pace: ${String(err)}`))
      await readSharedQuota($).catch(err => log($, `shared quota: ${String(err)}`))
      sessionId = await $.session.id().catch(() => '')
      await readGeminiRuns($).catch(err => log($, `gemini: saved runs: ${String(err)}`))

      apiAgentsText = ''
      modelCounted = ''
      await readApiRuns($).catch(err => log($, `api runs: saved runs: ${String(err)}`))

      void seedTokens($, e.cwd).catch(err => log($, `tokens: ${String(err)}`))

      openSeen = await $.fs.stat(openPath()).then(s => s.mtimeMs).catch(() => 0)
      await $.command.register({ name: COMMAND, description: 'Show the Side Panel: the plan, the usage rings, the context and one live card per subagent', immediate: true })
      if (!APP_PLAN_ONLY) await $.tool.register({
        name: 'plan',
        description:
          'Save the plan for the job in front of you: the steps in order, each pending, in_progress or completed. ' +
          'It draws a progress bar in the Side Panel for the user. Send the whole list every time, like TodoWrite.',
        inputSchema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'A short name for the job, a few words.' },
            steps: {
              type: 'array',
              description: 'Every step, in order.',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string', description: 'The step in a few plain words.' },
                  status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
                },
                required: ['text', 'status'],
              },
            },
          },
          required: ['steps'],
        },

        isDeferred: false,
      }).catch(err => log($, `register plan tool: ${String(err)}`))

      if (settings.compactTool) await $.tool.register({
        name: 'compact',
        description:
          'Compact this chat yourself, the same as /compact, only once its context is 90% full or more, and then only at a good ' +
          'time: a job finished and verified, or everything on disk and only waiting for helpers. Below 90%, never. ' +
          'Never in a turn that asks the user a question (a wrap_up ask, or a reply ending on one): it is dropped, so let ' +
          'them answer first. ' +
          'It runs as soon as this turn ends, never mid-turn, so finish your reply after calling it. ' +
          'With this tool, never ask the user to compact or to paste a /compact line.',
        inputSchema: {
          type: 'object',
          properties: {
            keep: { type: 'string', description: 'What the summary must keep, as typed after /compact: the job, its notes file, running helper ids.' },
            then: { type: 'string', description: 'Optional: a sentence this chat reads once compacted, so it carries on by itself, such as "Read <notes file> and carry on with step 4".' },
          },
          required: ['keep'],
        },
        isDeferred: false,
      }).catch(err => log($, `register compact tool: ${String(err)}`))
      await readSwitch($)
      await loadPlan($)

      await fableAtStart($).catch(err => log($, `fable: ${String(err)}`))

      void seedUsed($).catch(err => log($, `used: ${String(err)}`))
      void $.session
        .usage()
        .then(async u => {

          await setQuota($, u.rateLimits, false)
          await setLive($, u.context?.tokens)
          await setCost($, u.cost?.usd)
        })
        .catch(err => log($, `quota: ${String(err)}`))

      intro = (await $.state.get(INTRO)).value === true
      switcher ??= clockEvery($, SWITCH_MS, () => {
        void switchPoll($).catch(err => log($, `switch: ${String(err)}`))
      })

      if (!helpers.length) {
        const { value } = await $.state.get(HELPERS)
        if (value?.length) {

          helpers = value.map(hp => ({ ...copy(hp), hue: typeof hp.hue === 'number' ? hp.hue : hp.seat % HUES.length }))
          seats = Math.max(...helpers.map(hp => hp.seat)) + 1
          nextHue = (Math.max(...helpers.map(hp => hp.hue)) + 1) % HUES.length
          syncTimers($)
        }
      }
      return await next(e)
    } finally {

      saveReady = true
      void checkSave($).catch(err => log($, `save: ${String(err)}`))

      clockAfter($, 0, () => {
        void versionCheck($).catch(err => log($, `version: ${String(err)}`))
      })
      versionTimer ??= clockEvery($, VERSION_EVERY_MS, () => {
        void versionCheck($).catch(err => log($, `version: ${String(err)}`))
      })
    }
  })

  on('command.run', { command: COMMAND }, async $ => {
    if (off) return { text: `${TITLE} is off. Ask Claude to turn it on.` }
    if (hidden) await setHidden($, false)
    await openPane($)
    return { text: helpers.length ? `${TITLE} opened.` : `${TITLE} opened. Cards show up when Claude starts a subagent.` }
  })

  on('ui.press', { plugin: NAME }, async ($, e, next) => {
    if (off) return next(e)
    if (e.element.startsWith('steps-')) {
      await toggleIn($, 'open', e.element.slice('steps-'.length))
      return { element: e.element }
    }

    if (e.element === 'group-sec-skills') {
      const { value = { open: [], folded: [] } } = await $.state.get(VIEW)
      const shut = skillsFolded(value, inventory.skills)
      const open = value.open.filter(x => x !== 'sec-skills')
      const folded = value.folded.filter(x => x !== 'sec-skills')
      await $.state.set(VIEW, shut ? { open: [...open, 'sec-skills'], folded } : { open, folded: [...folded, 'sec-skills'] })
      return { element: e.element }
    }
    if (INVERTED.includes(e.element.slice('group-'.length))) {
      await toggleIn($, 'open', e.element.slice('group-'.length))
      return { element: e.element }
    }
    if (/^(files|outputs)-(up|down)$/.test(e.element)) {
      const [which, way] = e.element.split('-') as ['files' | 'outputs', string]
      await moveTop($, which, way === 'up' ? -LIST_STEP : LIST_STEP)
      return { element: e.element }
    }

    const openRow = /^open-(files|outputs)-([\s\S]+)$/.exec(e.element)
    if (openRow) {
      await openListed($, openRow[1] as 'files' | 'outputs', openRow[2]!)
      return { element: e.element }
    }

    const stepRow = /^open-step-([\s\S]+)-(\d+)$/.exec(e.element)
    if (stepRow) {
      const shown = (await $.state.get(HELPERS)).value ?? []
      const step = shown.find(hp => hp.id === stepRow[1])?.steps[Number(stepRow[2])]
      const path = step ? stepPath(step) : ''
      if (path) await reveal($, path)
      return { element: e.element }
    }
    const usedRow = /^open-(skill|conn)-([\s\S]+)$/.exec(e.element)
    if (usedRow || e.element === 'open-env-folder') {
      await revealUsed($, usedRow ? (usedRow[1] as 'skill' | 'conn') : 'env', usedRow?.[2] ?? '')
      return { element: e.element }
    }
    if (e.element.startsWith('group-')) {
      const id = e.element.slice('group-'.length)
      const { value = { open: [], folded: [] } } = await $.state.get(VIEW)
      await toggleIn($, 'folded', id)
      if (id === 'sec-context' && value.folded.includes(id)) await contextOpened($)
      return { element: e.element }
    }

    if (e.element.startsWith('exp-')) {
      await toggleIn($, 'open', `rail-${e.element.slice('exp-'.length)}`)
      return { element: e.element }
    }
    if (e.element === 'more-connectors') {
      await toggleIn($, 'open', 'rail-connectors')
      return { element: e.element }
    }

    if (e.element === 'compact') {
      if (!compacting) void compactNow($).catch(err => log($, `compact: ${String(err)}`))
      return { element: e.element }
    }
    return next(e)
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) {
      paneOnScreen = false
      stopApiAgents()
      apiAgentsAsked = false
    }
    if (e.id === PANE && e.origin.kind === 'person') closedByHand = true
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (off) return r
    const id = (r as { agentId?: string }).agentId
    if (id) {

      const gpt = gptHelper(e.prompt ?? '') ?? geminiHelper(e.prompt ?? '')

      const api = gpt ? null : apiHelper(e.prompt ?? '', e.subagentType ?? '')
      void (gpt
        ? addHelper($, id, e.description || 'Subagent', gpt.type, gpt.model, { effort: gpt.effort })
        : api
          ? addHelper($, id, e.description || 'Subagent', api.type, api.model || shortModel(r.model || e.model || ''), api.effort ? { effort: api.effort } : undefined)
          : addHelper($, id, e.description || 'Subagent', e.subagentType || 'subagent', shortModel(r.model || e.model || ''))
      ).catch(err =>
        log($, `spawn: ${String(err)}`),
      )
    }
    return r
  })

  on('tool.call', async ($, e, next) => {
    const tool = e.tool as string
    const args = e as unknown as Record<string, unknown>
    const id = e.agentId
    if (tool === PLAN_TOOL) {
      if (off) return { result: `${TITLE} is off, so no plan was saved. Carry on without it.` } as never
      if (id) return { result: 'Only the main chat keeps a plan. Carry on with your task.' } as never

      turnOn = true
      let said = 'Plan not saved: something went wrong. Carry on.'
      try {
        said = await planFromTool($, args)
      } catch (err) {
        await log($, `plan: ${String(err)}`)
      }
      turnPlanned = true
      sincePlan = 0
      staleNudged = false
      return (await withSave($, { result: said })) as never
    }

    if (tool === COMPACT_TOOL) {
      if (off) return { result: `${TITLE} is off, so nothing was queued. Give the user a /compact line to paste instead.` } as never
      if (id) return { result: 'Only the main chat can compact itself. Carry on with your task.' } as never
      turnOn = true
      return (await withSave($, { result: await queueCompact($, args) })) as never
    }
    if (off) return next(e)
    if (id) {
      void noteTool($, id, describe(tool, args)).catch(err => log($, `tool: ${String(err)}`))
      const r = await next(e)
      void noteUse($, tool, args, r).catch(err => log($, `used: ${String(err)}`))
      return r
    }
    if (!mainBusy) void markMain($, true).catch(() => undefined)
    mainBusy = true
    turnOn = true
    if (MIRRORED.has(tool)) {
      let r = await next(e)
      turnPlanned = true
      sincePlan = 0
      void mirror($, tool, args, r).catch(err => log($, `mirror ${tool}: ${String(err)}`))

      if (tool === APP_WRAP_UP && asksHim(args)) {
        askedInTurn = true
        if (compactAsk && r && typeof r === 'object' && !('deny' in (r as object))) {
          const had = (r as { context?: readonly string[] }).context ?? []
          r = { ...r, context: [...had, ASKED_DROP] } as typeof r
        }
      }
      return withSave($, r)
    }

    const gem = tool === 'Bash' || tool === 'PowerShell' ? geminiCall(typeof args.command === 'string' ? args.command : '') : null
    const gemId = gem ? await geminiStart($, e.tool_use_id ?? '', args, gem).catch(async err => (await log($, `gemini: ${String(err)}`), '')) : ''

    const opera = !gem && (tool === 'Bash' || tool === 'PowerShell') ? operaCall(typeof args.command === 'string' ? args.command : '') : null
    const operaId = opera ? await operaStart($, e.tool_use_id ?? '', args, opera).catch(async err => (await log($, `opera: ${String(err)}`), '')) : ''
    const r = await next(e)
    if (gemId) void geminiEnd($, gemId, r).catch(err => log($, `gemini: ${String(err)}`))
    if (operaId) void operaEnd($, operaId, r).catch(err => log($, `opera: ${String(err)}`))
    if (tool === 'TaskStop' && operaKeys.size + geminiTasks.size) void taskStopped($, args, r).catch(err => log($, `opera: ${String(err)}`))
    void noteUse($, tool, args, r).catch(err => log($, `used: ${String(err)}`))
    return withSave($, withNudge(r))
  })

  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      turnOn = true
      askedInTurn = false

      void stampTurns($).catch(err => log($, `turns: ${String(err)}`))
      void checkSave($).catch(err => log($, `save: ${String(err)}`))

      turnModel = ''
      void Promise.all([$.clock.now(), $.session.model().catch(() => '')])
        .then(([at, model]) => {
          turnBegan = at
          turnModel = model
          fableCares = isFableModel(model) || fableMark !== null
        })
        .catch(() => undefined)
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {

    if (geminiTasks.size && e.origin?.kind === 'task-notification') void geminiNotified($, String(e.text ?? '')).catch(err => log($, `gemini: ${String(err)}`))

    const watch = e.command?.name === 'compact' ? null : carryOnWatch

    if (e.command?.name === 'compact') compactTurn = true
    const who = senderOf(e.origin)
    watch?.came.push(who)
    turnCalls = 0
    turnPlanned = false
    nudged = false
    sincePlan = 0
    staleNudged = false
    if (!mainBusy) void markMain($, true).catch(() => undefined)
    if (!mainBusy || fromPerson(e.origin)) personTurn = fromPerson(e.origin)
    mainBusy = true
    void showApp($).catch(err => log($, `app plan: ${String(err)}`))

    if (!off && !hidden && !e.isMeta && !e.command && fromPerson(e.origin)) {
      const opens = opensOnPrompt({ intro, closedByHand, waiting: paneWaiting, asks: ASKS_HELPERS.test(e.text) })
      if (!intro) {
        intro = true
        await $.state.set(INTRO, true)
      }
      if (opens) await openPane($, true).catch(err => log($, `open: ${String(err)}`))
    }
    const r = await next(e)
    if (watch && r.drop !== undefined) {
      const i = watch.came.lastIndexOf(who)
      if (i >= 0) watch.came.splice(i, 1)
    }
    return r
  })

  if (!APP_PLAN_ONLY) on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    if (off || e.traits.includes('teammate') || e.traits.includes('bare')) return r
    return { sections: [...r.sections, { id: 'side-panel:plan', text: PLAN_PROMPT, scope: 'session' as const }] }
  })

  on('turn.step', async function* ($, e, next) {
    const id = e.agentId
    const stream = next(e)
    let peeked = false
    for await (const c of stream) {
      if (!peeked && !id && !off && c.kind !== 'engine') {
        peeked = true
        void peekLive($).catch(err => log($, `live: ${String(err)}`))
      }
      yield c
    }
    const r = await stream.result

    if (!off) void readQuotaNow($).catch(err => log($, `quota: ${String(err)}`))
    if (id && !off) {
      const effort = e.effort === undefined ? '' : String(e.effort)
      void noteStep($, id, e.model, effort, r.usage ?? null).catch(err => log($, `step: ${String(err)}`))
    }

    if (!off && r.usage) {
      liveTokens += usageTotal(r.usage)

      liveUsd += liveResponseUsd(e.model, r.usage as unknown as FileUsage)
      void writeTotals($).catch(err => log($, `cost: ${String(err)}`))
    }

    if (!id && !off) {
      if (modelNow && e.model !== modelNow) railOutOfDate($)
      modelNow = e.model

      const leadNow = splitNow?.rows.find(row => row.role === 'lead')?.model
      if (chatFilesTotal !== null && /opus|sonnet|haiku|fable|mythos/i.test(e.model) && leadNow !== modelKey(e.model)) countForModel($, e.model)
    }
    if (!id && !off && r.usage) {
      const u = r.usage
      const tokens = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
      if (tokens !== liveNow) {
        liveNow = tokens

        afterDraw($, 'live', () => setLive($, liveNow ?? undefined))
      }
    }
    if (!id) void keepFresh($).catch(err => log($, `rail: ${String(err)}`))
    return r
  })

  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    if (!off && e.changed.includes('rateLimits')) void setQuota($, e.rateLimits).catch(err => log($, `quota: ${String(err)}`))

    if (!off && e.changed.includes('context')) void setLive($, e.context.tokens).catch(err => log($, `live: ${String(err)}`))
    if (!off && e.changed.includes('cost')) void setCost($, e.cost?.usd).catch(err => log($, `cost: ${String(err)}`))
    return r
  })

  on('command.run', async ($, e, next) => {
    const ran = await next(e)

    if (!off && e.command === 'compact' && !compacting) void afterCompact($, 'a /compact command ran').catch(err => log($, `rail: ${String(err)}`))
    if (!off && e.command !== COMMAND) {
      void isSkill($, e.command)
        .then(yes => (yes ? saveUsed($, count('', [{ kind: 'skill', name: e.command }]), false) : undefined))
        .catch(err => log($, `skill: ${String(err)}`))
    }
    return ran
  })

  on('session.attach', async ($, e, next) => {
    const r = await next(e)
    if (!attachedOnce) {
      attachedOnce = true
      const fresh = railAt > 0 && (await $.clock.now()) - railAt < READ_AGAIN_MS
      if (!fresh) railOutOfDate($)
    }

    if (e.surface === 'desktop' && !off && !hidden && !closedByHand) await openPane($, true).catch(err => log($, `open: ${String(err)}`))
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    const id = e.agentId
    if (!id) {

      noteReply(await $.clock.now())

      void stampTurns($).catch(err => log($, `turns: ${String(err)}`))
      mainBusy = false
      turnOn = false
      void markMain($, false).catch(() => undefined)

      const told = saveInTurn
      saveInTurn = false
      const stopped = e.isAborted === true

      const asked = askedInTurn || endsOnQuestion(String(e.answer ?? ''))
      askedInTurn = false
      void saveAtTurnEnd($)
        .catch(async err => {
          await log($, `save: ${String(err)}`)

          return true
        })
        .then(async saved => {
          await compactAtTurnEnd($, told || saved, stopped, asked).catch(err => log($, `compact: ${String(err)}`))

          await fableAtTurnEnd($, { reason: e.reason, isAborted: e.isAborted === true }, told || saved)
        })
        .catch(err => log($, `fable: ${String(err)}`))

      if (endedSincePlan !== 'bad') endedSincePlan = e.reason === 'answer' && !e.isAborted ? 'ok' : 'bad'
      void showApp($).catch(err => log($, `app plan: ${String(err)}`))

      const wasCompact = compactTurn
      compactTurn = false
      if (wasCompact && !off && !compacting) void afterCompact($, 'a /compact turn ended').catch(err => log($, `rail: ${String(err)}`))

      else if (railMidTurn || railInvalid) {
        exactTried = false
        void refreshRail($).catch(err => log($, `rail: ${String(err)}`))
      }
    }
    if (id && !off && helpers.some(hp => hp.id === id)) {
      const failed = e.reason === 'error' || e.reason === 'refusal' || e.isAborted
      void finish($, id, failed ? 'failed' : 'done', e.usage ?? null).catch(err => log($, `turn: ${String(err)}`))
    }
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e, next) => {

    const began = Date.now()
    const [
      { value: isOff = false },
      { value: list = [] },
      { value: clk = { tick: 0, now: 0 } },
      { value: view = { open: [], folded: [] } },
      { value: cost = { usd: null } },
      { value: rail = null },
      { value: age = 0 },
      { value: quota = null },
      { value: week = null },
      { value: todo = null },
      { value: outs = [] },
      { value: used = { connectors: [], files: [], skills: [] } },
      { value: tops = { files: 0, outputs: 0 } },
      { value: live = null },
      { value: toks = { total: null } },
      { value: time = { min: null } },
      { value: turn = false },
      { value: reading = { midTurn: false, stale: false } },

      { value: split = null },
      { value: adv = null },
      { value: counting = null },
      drawnAt,

      cwd,

      { value: fableOver = null },

      { value: fableRing = null },

      { value: nextUp = null },
      { value: outsideUp = null },

      { value: stale = null },

      { value: whereOf = {} },
    ] = await Promise.all([
      $.state.get(OFF),
      $.state.get(HELPERS),
      $.state.get(CLOCK),
      $.state.get(VIEW),
      $.state.get(COST),
      $.state.get(RAIL),
      $.state.get(AGE),
      $.state.get(QUOTA),
      $.state.get(WEEK),
      $.state.get(PLAN),
      $.state.get(OUTPUTS),
      $.state.get(INV),
      $.state.get(TOPS),
      $.state.get(LIVE),
      $.state.get(TOKENS),
      $.state.get(TIME),
      $.state.get(TURN),
      $.state.get(READING),
      readSplit($),
      readAdvisor($),
      $.state.get(COUNTING),
      $.clock.now(),
      $.session.cwd().catch(() => ''),
      $.state.get(FABLE_OVER),
      $.state.get(FABLE_RING),
      $.state.get(NEXT),
      $.state.get(OUTSIDE),
      $.state.get(STALE),
      $.state.get(WHERE),
    ])
    const took = Date.now() - began
    if (took > SLOW_DRAW_MS) log($, `draw: the pane's values took ${took} ms`)
    if (isOff || off) return next(e)

    paneWaiting = false
    paneOnScreen = true
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els

    const Svg = e.surface !== 'terminal' && 'Svg' in els ? els.Svg : null

    const countsNow = !railExact && !exactTried && !railBusy && !view.folded.includes('sec-context')
    if (!railAsked || countsNow) {
      railAsked = true
      if (countsNow) exactTried = true
      clockAfter($, 0, () => {
        void refreshRail($).catch(err => log($, `rail: ${String(err)}`))
      })
    }
    startApiAgents($)
    if (!apiAgentsAsked) {
      apiAgentsAsked = true
      clockAfter($, 0, () => {
        void apiAgentsTick($).catch(err => log($, `api agents: ${cut(String(err), 120)}`))
      })
    }
    const width = Math.max(32, e.props.bodyColumns)

    const padX = Svg ? 2 : 1
    const iw = width - 2 - 2 * padX

    const cw = iw - 4 - PET_W

    const running = list.filter(hp => hp.phase === 'working')
    const finished = list.filter(hp => hp.phase === 'done')
    const stopped = list.filter(hp => hp.phase === 'failed')

    const tiles: { label: string; value: string }[] = []
    if (cost.usd !== null) tiles.push({ label: 'Total chat cost', value: `$${cost.usd.toFixed(2)}` })

    if (typeof toks.total === 'number') tiles.push({ label: 'Total tokens', value: tokenText(toks.total) })

    if (time.min !== null) tiles.push({ label: 'Total time', value: minuteText(time.min * 60_000) })

    const pet = (hp: Helper) => {
      const hue = hueOf(hp.hue)
      if (Svg) {
        return (
          <Box key={`pet-${hp.id}`} width={PET_W} flexShrink={0}>
            <Svg source={hp.phase === 'working' ? petAnimSvg(hp.hue) : petSvg(hp.hue)} alt={`Claude crab, ${hue.name}`} width={PET_PX_W} height={PET_PX_H} />
          </Box>
        )
      }
      return (
        <Box key={`pet-${hp.id}`} width={PET_W} flexShrink={0} flexDirection="column">
          <Text color={hue.color}>{' ▟█▙'}</Text>
          <Text color={hue.color}>{'  ▘▝'}</Text>
        </Box>
      )
    }

    const card = (hp: Helper) => {
      const live = hp.phase === 'working'
      const isOpen = view.open.includes(hp.id)
      const mark = live ? '●' : hp.phase === 'done' ? '✓' : '✗'
      const markColor = live ? 'claude' : hp.phase === 'done' ? 'success' : 'error'
      const time = minuteText((live ? Math.max(clk.now, hp.startedAt) : hp.endedAt) - hp.startedAt)
      const meta = [hp.hasUsage ? `${tokenText(hp.tokens + hp.turnTokens)} tokens` : '', time].filter(Boolean).join(' · ')

      const whoParts = [hp.model, effortWord(hp.effort), hp.type].filter(Boolean)
      const sizeOf = (s: string) => (Svg ? textPx(s) : s.length)
      const besideRoom = Svg ? cw * COL_PX - textPx(meta) - COL_PX : cw - meta.length - 1
      const whole = whoParts.join(' · ')
      const whoRows = !meta || sizeOf(whole) <= besideRoom ? null : packParts(whoParts, s => sizeOf(s) <= (Svg ? cw * COL_PX : cw))
      const current = hp.steps[hp.steps.length - 1]

      const lead = live && hp.type === 'ChatGPT' && hp.count === 0 && outsideUp?.down
        ? 'Waiting · ChatGPT is signed out'
        : live
        ? `Step ${hp.count} · ${current?.live ?? 'Getting started'}`
        : hp.phase === 'done'
          ? `Done · ${hp.count} step${hp.count === 1 ? '' : 's'}`
          : `Stopped before it finished · ${hp.count} step${hp.count === 1 ? '' : 's'}`
      const rowW = cw - TAG_W
      const barPx = Math.max(60, Math.floor(cw * PX_COL))

      const seg = Math.max(2, Math.round(cw * GLIDE_SHARE))
      const gap = Math.max(0, Math.floor((cw - seg) / 2))
      const bar = Svg ? (
        <Box key={`bar-${hp.id}`} width={cw} marginTop={1}>
          <Svg
            source={live ? glideBar(barPx, drawnAt) : roundBar(barPx, 1, hp.phase === 'failed' ? FAIL : CLAY)}
            alt={live ? 'Working' : hp.phase === 'done' ? 'Done' : 'Stopped'}
            width={barPx}
            height={BAR_H}
          />
        </Box>
      ) : live ? (
        <Text key={`bar-${hp.id}`} wrap="truncate-end">
          <Text color="subtle">{'━'.repeat(gap)}</Text>
          <Text color="claude">{'━'.repeat(seg)}</Text>
          <Text color="subtle">{'━'.repeat(Math.max(0, cw - gap - seg))}</Text>
        </Text>
      ) : (
        <Text key={`bar-${hp.id}`} color={hp.phase === 'failed' ? 'error' : 'claude'} wrap="truncate-end">
          {'━'.repeat(cw)}
        </Text>
      )

      return (
        <Box
          key={`card-${hp.id}`}
          flexDirection="column"
          width={iw}
          marginBottom={1}
          borderStyle="round"
          borderColor={live ? 'claude' : undefined}
          borderDimColor={!live}
          paddingX={1}
          paddingY={1}
        >
          <Box key={`cardhead-${hp.id}`} flexDirection="row" width={iw - 4} gap={0}>
            {pet(hp)}
            <Box flexDirection="column" width={cw}>
              <Box flexDirection="row" justifyContent="space-between" width={cw}>
                <Box width={cw - 2}>
                  <Text bold wrap="truncate-end">
                    {cut(hp.description, cw - 2)}
                  </Text>
                </Box>
                <Text bold color={markColor}>{mark}</Text>
              </Box>
              {whoRows ? (
                <Box flexDirection="column" width={cw}>
                  {whoRows.map((row, i) => (
                    <Text key={`who-${hp.id}-${i}`} color="subtle" wrap="wrap">
                      {row}
                    </Text>
                  ))}
                  <Text color="subtle">{meta}</Text>
                </Box>
              ) : (
                <Box flexDirection="row" justifyContent="space-between" width={cw}>
                  <Text color="subtle">{whole}</Text>
                  <Text color="subtle">{meta}</Text>
                </Box>
              )}
              <Box flexDirection="row" width={cw} marginTop={1}>
                <Box width={cw}>
                  <Text color={live ? undefined : hp.phase === 'done' ? 'success' : 'error'} wrap="truncate-end">
                    {cut(lead, cw)}
                  </Text>
                </Box>
              </Box>
              {}
              {bar}
              {hp.steps.length ? (
                <Button key={`steps-${hp.id}`} plain onPress={noop}>
                  {isOpen ? '▾ Hide steps' : `▸ All ${hp.count} step${hp.count === 1 ? '' : 's'}`}
                </Button>
              ) : null}
            </Box>
          </Box>
          {isOpen ? (
            <Box key={`list-${hp.id}`} flexDirection="column" width={cw} marginLeft={PET_W}>
              {hp.count > hp.steps.length ? <Text color="subtle">{`${hp.count - hp.steps.length} older steps not kept`}</Text> : null}
              {hp.steps.map((st, i) => {
                const [label, dim] = fitRow(st.label, st.dim, rowW)
                const words = (
                  <Text wrap="truncate-end">
                    {label}
                    {dim ? <Text color="subtle">{`  ${dim}`}</Text> : null}
                  </Text>
                )
                return (
                  <Box key={`s-${hp.id}-${i}`} flexDirection="row" width={cw}>
                    <Box width={TAG_W}>
                      <Text color="subtle">{st.kind}</Text>
                    </Box>
                    {}
                    <Box width={rowW}>
                      {stepPath(st) ? (
                        <Button key={`open-step-${hp.id}-${i}`} plain onPress={noop}>
                          {words}
                        </Button>
                      ) : (
                        words
                      )}
                    </Box>
                  </Box>
                )
              })}
            </Box>
          ) : null}
        </Box>
      )
    }

    const group = (id: string, title: string, members: Helper[]) => {
      if (!members.length) return null
      const folded = view.folded.includes(id)
      const label = `${title} · ${members.length}`
      return (
        <Box key={`grp-${id}`} flexDirection="column" width={iw} marginTop={1}>
          <Box key={`head-${id}`} flexDirection="row" width={iw} paddingX={1} marginBottom={1}>
            <Button key={`group-${id}`} plain onPress={noop}>
              <Text color="subtle">{folded ? '▸ ' : '▾ '}</Text>
            </Button>
            <Text color="subtle" wrap="truncate-end">
              {label}
            </Text>
          </Box>
          {folded ? null : members.map(card)}
        </Box>
      )
    }

    const isFolded = (id: string) => view.folded.includes(`sec-${id}`)
    const isOpen = (id: string) => view.open.includes(id)

    const section = (id: string, title: string, note: string, body: RenderChildren, folded = isFolded(id), top?: number) => {
      return (
        <Box key={`sec-${id}`} flexDirection="column" width={width} marginBottom={1} borderStyle="round" borderDimColor paddingX={padX} paddingY="sm">
          <Box key={`sec-head-${id}`} flexDirection="row" alignItems="center" justifyContent="space-between" width={iw}>
            {}
            <Box flexDirection="row" alignItems="center" gap={Svg ? undefined : 1}>
              <Text bold>{title}</Text>
              <Button key={`group-sec-${id}`} plain dimColor label={folded ? '▸' : '▾'} onPress={noop} />
            </Box>
            {note ? (
              <Text color="subtle" wrap="truncate-end">
                {note}
              </Text>
            ) : null}
          </Box>
          {folded ? null : Svg && top !== undefined ? (
            <Box key={`sec-body-${id}`} flexDirection="column" width={iw}>
              <Svg key={`sec-top-${id}`} source={spaceSvg(top)} alt="space" height={top} />
              {body}
            </Box>
          ) : (
            <Box key={`sec-body-${id}`} flexDirection="column" width={iw} marginTop="xs" gap="sm">
              {body}
            </Box>
          )}
        </Box>
      )
    }

    const icon = (kind: 'laptop' | 'folder') =>
      Svg ? (
        <Box key={`ico-${kind}`} width={3} flexShrink={0}>
          <Svg source={kind === 'laptop' ? LAPTOP_SVG : FOLDER_SVG} alt={kind === 'laptop' ? 'Laptop' : 'Folder'} width={16} height={16} />
        </Box>
      ) : (
        <Box key={`ico-${kind}`} width={3} flexShrink={0}>
          <Text color="subtle">{kind === 'laptop' ? '▭' : '▤'}</Text>
        </Box>
      )
    const where = cwd ? folderParts(cwd, home) : null
    const textW = iw - 3
    const folderName = where ? cut(where.name, textW) : ''
    const dirRoom = textW - folderName.length - 3
    const folderDir = where && where.dir && dirRoom >= 4 ? ` · ${middleCut(where.dir, dirRoom)}` : ''
    const envBody = [
      <Box key="env-computer" flexDirection="row" alignItems="center" width={iw}>
        {icon('laptop')}
        <Text wrap="truncate-end">This computer</Text>
      </Box>,
      where ? (
        <Box key="env-folder" flexDirection="row" alignItems="center" width={iw}>
          {icon('folder')}
          {}
          {!('refused' in revealPlan(cwd)) ? (
            <Button key="open-env-folder" plain onPress={noop}>
              <Text wrap="truncate-end">
                {folderName}
                {folderDir ? <Text color="subtle">{folderDir}</Text> : null}
              </Text>
            </Button>
          ) : (
            <Text wrap="truncate-end">
              {folderName}
              {folderDir ? <Text color="subtle">{folderDir}</Text> : null}
            </Text>
          )}
        </Box>
      ) : null,
    ]

    const ctx = rail?.context ?? null
    const lw = Math.max(6, iw - 3 - TOK_W - PCT_W)
    const ctxRow = (r: RailRow, i: number, window: number, colourOf: (row: RailRow) => string) => {
      const deferred = r.kind === 'deferred'
      return (
        <Box key={`ctx-row-${i}`} flexDirection="row" alignItems="center" width={iw}>
          <Box width={3} flexShrink={0}>
            {Svg ? <Svg source={swatchSvg(colourOf(r))} alt={r.name} width={10} height={10} /> : <Text color={r.color}>■</Text>}
          </Box>
          <Box width={lw}>
            <Text color="subtle" size={SMALL} wrap="truncate-end">
              {r.name}
            </Text>
          </Box>
          <Box width={TOK_W} justifyContent="flex-end">
            <Text color="subtle" size={SMALL}>
              {kText(r.tokens)}
            </Text>
          </Box>
          <Box width={PCT_W} justifyContent="flex-end">
            {deferred ? (
              Svg ? (
                <Svg source={DASH_SVG} alt="–" width={14} height={4} />
              ) : (
                <Text color="subtle">–</Text>
              )
            ) : (
              <Text size={SMALL}>{pctText(r.tokens, window)}</Text>
            )}
          </Box>
        </Box>
      )
    }

    const listRow = (id: 'mcp' | 'memory', label: string, count: number, names: { name: string; from: string }[]) => {
      const open = isOpen(`rail-${id}`)
      return (
        <Box key={`exp-box-${id}`} flexDirection="column" width={iw} gap="sm">
          <Box key={`exp-row-${id}`} flexDirection="row" alignItems="center" width={iw}>
            {}
            <Box width={Svg ? 2 : 3} flexShrink={0}>
              {Svg ? <Svg source={chevronSvg(open)} alt={open ? 'Open' : 'Closed'} width={10} height={10} /> : <Text color="subtle">{open ? '▾' : '›'}</Text>}
            </Box>
            <Box flexGrow={1}>
              <Button key={`exp-${id}`} plain dimColor onPress={noop}>
                <Text size={SMALL}>{label}</Text>
              </Button>
            </Box>
            <Text color="subtle" dimColor size={SMALL}>
              {String(count)}
            </Text>
          </Box>
          {open ? (
            <Box key={`exp-list-${id}`} flexDirection="column" width={iw} paddingLeft={3}>
              {names.map((n, i) => (
                <Text key={`exp-${id}-${i}`} wrap="truncate-end">
                  {n.name}
                  {n.from ? <Text color="subtle">{`  ${n.from}`}</Text> : null}
                </Text>
              ))}
              {count > names.length ? <Text color="subtle">{`and ${count - names.length} more`}</Text> : null}
            </Box>
          ) : null}
        </Box>
      )
    }
    const compactRow = (until: number | null) => (
      <Box key="ctx-compact" flexDirection="row" alignItems="center" justifyContent="space-between" width={iw}>
        {until !== null ? (
          <Box width={Math.max(8, iw - COMPACT_W)}>
            <Text wrap="truncate-end">{untilText(until)}</Text>
          </Box>
        ) : (
          <Box flexGrow={1} />
        )}
        {}
        <Button key="compact" label="Compact session" variant="secondary" dimColor={turn} onPress={noop} />
      </Box>
    )
    let ctxBody: RenderChildren
    if (ctx) {

      const { rows, used: usedNow } = withLive(ctx.rows, ctx.used, live)
      const percentNow = Math.min(100, Math.round((usedNow / ctx.window) * 100))
      const colourOf = railColours(rows)
      const untilNow = ctx.until === null ? null : Math.max(0, ctx.until + ctx.used - usedNow)

      const barPx = Math.max(60, Math.floor(iw * PX_COL))
      const segs = barSegs(rows, ctx.window, Svg ? colourOf : r => r.color)
      const barCols: RenderChildren[] = []
      let at = 0
      spans(segs, iw).forEach((s, i) => {
        if (s.from > at) barCols.push(<Text key={`cb-gap-${i}`} color="subtle">{'━'.repeat(s.from - at)}</Text>)
        barCols.push(<Text key={`cb-${i}`} color={s.color}>{'━'.repeat(s.to - s.from)}</Text>)
        at = s.to
      })
      if (at < iw) barCols.push(<Text key="cb-rest" color="subtle">{'━'.repeat(iw - at)}</Text>)
      const main = rows.filter(r => r.kind !== 'deferred')
      const deferred = rows.filter(r => r.kind === 'deferred')
      const head = (
        <Box key="ctx-head" flexDirection="row" alignItems="center" justifyContent="space-between" width={iw}>
          <Text>{`${percentNow}% used`}</Text>
          <Text color="subtle" size={SMALL}>{`${kText(usedNow)} / ${kText(ctx.window)}`}</Text>
        </Box>
      )
      const lists = [
        ctx.mcp ? listRow('mcp', 'MCP tools', ctx.mcp.count, ctx.mcp.names) : null,
        ctx.memory ? listRow('memory', 'Memory files', ctx.memory.length, ctx.memory) : null,
      ].filter(x => x !== null)
      const rest = [

        compactRow(untilNow),

        reading.stale || (reading.midTurn && turn) ? (
          <Text key="ctx-age" color="subtle" size={SMALL} wrap="wrap">
            {`Last updated ${ageText(age)}. ${turn ? 'Refreshes when this turn ends.' : 'Send a message to refresh.'}`}
          </Text>
        ) : null,
      ].filter(x => x !== null)
      if (Svg) {

        const gap = (key: string, px: number) => <Svg key={`ctx-gap-${key}`} source={spaceSvg(px)} alt="space" height={px} />
        const lines: RenderChildren[] = [head, gap('bar', CTX_GAP.bar)]
        lines.push(<Svg key="ctx-bar" source={barSvg(barPx, CTX_BAR_H, segs)} alt={`Context ${percentNow}% used`} height={CTX_BAR_H} />)
        main.forEach((r, i) => lines.push(gap(`row-${i}`, i ? CTX_GAP.row : CTX_GAP.rows), ctxRow(r, i, ctx.window, colourOf)))
        if (deferred.length) {
          lines.push(
            gap('deferred', CTX_GAP.deferred),
            <Box key="ctx-deferred" flexDirection="column" width={iw}>
              {deferred.flatMap((r, i) => [i ? gap(`def-${i}`, CTX_GAP.row) : null, ctxRow(r, main.length + i, ctx.window, colourOf)])}
            </Box>,
          )
        }
        lists.forEach((x, i) => lines.push(gap(`list-${i}`, i ? CTX_GAP.listRow : CTX_GAP.list), x))
        rest.forEach((x, i) => lines.push(gap(`rest-${i}`, CTX_GAP.rest), x))
        ctxBody = (
          <Box key="ctx-all" flexDirection="column" width={iw}>
            {lines}
          </Box>
        )
      } else {
        ctxBody = [
          <Box key="ctx-main" flexDirection="column" width={iw}>
            {head}
            <Text key="ctx-bar" wrap="truncate-end">
              {barCols}
            </Text>
            {main.map((r, i) => ctxRow(r, i, ctx.window, colourOf))}
          </Box>,
          deferred.length ? (
            <Box key="ctx-deferred" flexDirection="column" width={iw}>
              {deferred.map((r, i) => ctxRow(r, main.length + i, ctx.window, colourOf))}
            </Box>
          ) : null,
          ...lists,
          ...rest,
        ]
      }
    } else {
      ctxBody = [
        <Text key="ctx-none" color="subtle" wrap="wrap">
          No context figures yet. They are read when this turn ends.
        </Text>,
        compactRow(null),
      ]
    }

    const conns: UsedConnector[] = newest(used.connectors)
    const moreOpen = isOpen('rail-connectors')
    const connRow = (c: UsedConnector) => (
      <Box key={`conn-${c.key}`} flexDirection="row" alignItems="center" gap={1} width={iw}>
        <Box width={LOGO_W} flexShrink={0}>
          {Svg ? <Svg source={badgeSvg(c.name)} alt={c.name} width={LOGO_PX} height={LOGO_PX} /> : <Text color="subtle">{letterOf(c.name)}</Text>}
        </Box>
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          {}
          {c.server && whereOf[`conn:${c.server}`] ? (
            <Button key={`open-conn-${c.key}`} plain onPress={noop}>
              <Text wrap="truncate-end">{c.name}</Text>
            </Button>
          ) : (
            <Text wrap="truncate-end">{c.name}</Text>
          )}
          {c.count ? (
            <Text color="subtle" mono wrap="truncate-end">
              {c.last}
            </Text>
          ) : (
            <Text color="subtle" wrap="truncate-end">
              Connected
            </Text>
          )}
        </Box>
        {c.count ? (
          <Box flexShrink={0}>
            <Text>
              <Text bold color="claude">
                {String(c.count)}
              </Text>
              <Text color="subtle">{c.count === 1 ? ' call' : ' calls'}</Text>
            </Text>
          </Box>
        ) : null}
      </Box>
    )
    const connBody = conns.length
      ? [
          ...(moreOpen ? conns : conns.slice(0, CONNECTORS_SHOWN)).map(connRow),
          conns.length > CONNECTORS_SHOWN ? <Button key="more-connectors" plain dimColor label={moreOpen ? 'Show less' : 'Show more'} onPress={noop} /> : null,
        ]
      : [
          <Text key="conn-none" color="subtle" wrap="wrap">
            No connector used yet in this chat.
          </Text>,
        ]

    const shortDir = (dir: string) => {
      const sep = dir.includes('\\') ? '\\' : '/'
      const parts = dir.split(/[\\/]/).filter(Boolean)
      return dir.length > 28 && parts.length > 1 ? `…${sep}${parts[parts.length - 1]}` : dir
    }
    const nameAndDir = (path: string) => {
      const where = folderParts(path, home)
      const dir = shortDir(where.dir)
      return (
        <Text wrap="truncate-end">
          {where.name}
          <Text color="subtle">{dir ? `  ${dir}` : ''}</Text>
        </Text>
      )
    }

    const openable = (which: 'files' | 'outputs', path: string) => (
      <Button key={`open-${which}-${path}`} plain onPress={noop}>
        {nameAndDir(path)}
      </Button>
    )
    const listOf = <T,>(rows: T[], which: 'files' | 'outputs', draw: (row: T) => RenderChildren): RenderChildren[] => {
      if (rows.length <= LIST_ROWS) return rows.map(draw)
      const top = Math.min(tops[which], rows.length - LIST_ROWS)
      const shown = rows.slice(top, top + LIST_ROWS)
      return [
        ...shown.map(draw),
        <Box key={`${which}-nav`} flexDirection="row" justifyContent="space-between" gap={1} width={iw}>
          <Text color="subtle" wrap="truncate-end">{`${top + 1} to ${top + shown.length} of ${rows.length}`}</Text>
          <Box flexDirection="row" gap={1} flexShrink={0}>
            {top === 0 ? <Text color="subtle">▴ Up</Text> : <Button key={`${which}-up`} plain label="▴ Up" onPress={noop} />}
            {top + LIST_ROWS >= rows.length ? <Text color="subtle">▾ Down</Text> : <Button key={`${which}-down`} plain label="▾ Down" onPress={noop} />}
          </Box>
        </Box>,
      ]
    }

    const files = newest(used.files)
    const fileRow = (f: ContextFile) => (
      <Box key={`file-${f.path}`} flexDirection="row" justifyContent="space-between" gap={1} width={iw}>
        <Box flexGrow={1} flexShrink={1}>
          {openable('files', f.path)}
        </Box>
        {f.auto ? (
          <Box flexShrink={0}>
            <Text color="subtle" backgroundColor={PILL}>
              {' auto '}
            </Text>
          </Box>
        ) : null}
      </Box>
    )
    const filesBody = [
      <Box key="files-read" flexDirection="row" justifyContent="space-between" width={iw}>
        <Text color="subtle">Files read</Text>
        <Text color="subtle">{String(files.filter(f => !f.auto).length)}</Text>
      </Box>,
      ...listOf(files, 'files', fileRow),
    ]

    const skills = newest(used.skills)

    const skillName = (s: UsedSkill) => (
      <Text wrap="truncate-end">
        <Text color="claude">/</Text>
        {s.name}
      </Text>
    )
    const skillRow = (s: UsedSkill) => (
      <Box key={`skill-${s.name}`} flexDirection="row" justifyContent="space-between" gap={1} width={iw}>
        <Box flexGrow={1} flexShrink={1}>
          {whereOf[`skill:${s.name}`] ? (
            <Button key={`open-skill-${s.name}`} plain onPress={noop}>
              {skillName(s)}
            </Button>
          ) : (
            skillName(s)
          )}
        </Box>
        <Box flexShrink={0}>
          <Text>
            {s.always ? <Text color={ALWAYS}>always loaded</Text> : null}
            {s.always && s.count ? <Text color="subtle">{'  '}</Text> : null}
            {s.count ? <Text color="subtle">{`${s.count} use${s.count === 1 ? '' : 's'}`}</Text> : null}
          </Text>
        </Box>
      </Box>
    )
    const skillsBody = skills.length
      ? skills.map(skillRow)
      : [
          <Text key="skills-none" color="subtle">
            None used yet
          </Text>,
        ]

    const outRows = [...outs].reverse()
    const outRow = (o: Output) => (
      <Box key={`out-${o.path}`} flexDirection="row" alignItems="center" width={iw}>
        <Box width={3} flexShrink={0}>
          {Svg ? <Svg source={isCode(o.name) ? CODE_SVG : PAGE_SVG} alt={isCode(o.name) ? 'Code file' : 'File'} width={16} height={16} /> : <Text color="subtle">{isCode(o.name) ? '‹›' : '▤'}</Text>}
        </Box>
        <Box width={iw - 3}>{openable('outputs', o.path)}</Box>
      </Box>
    )
    const outsFolded = !view.open.includes('sec-outputs')

    const rings = [
      { kind: 'five_hour' as const, q: quota, name: '5h session' },
      { kind: 'seven_day' as const, q: week, name: 'Weekly' },
      { kind: 'fable' as const, q: fableRing, name: 'Fable' },
    ].flatMap(r => (r.q ? [{ ...r, q: r.q }] : []))

    const toMinute = (ms: number) => Math.round(ms / 60_000) * 60_000
    type UsageLine = { id: string; name: string; pct: number | null; past: boolean; reset: string; value?: string; alt?: string }
    const claudeLines: UsageLine[] = rings.map(({ kind, name, q }) => {
      const end = resetParts(toMinute(q.resetsAt))
      return { id: kind, name, pct: q.percent, past: q.past, reset: !end ? '' : kind === 'five_hour' ? end.time : `${end.day} ${end.time}` }
    })
    const apiUp = outsideUp?.api ?? null
    const apiLine: UsageLine | null = (() => {
      if (!apiUp) return null
      const left = Math.floor(Number(apiUp.value.replace(/[^0-9.]/g, '')) || 0)

      const used = Math.max(0, Math.min(100, Math.ceil(Math.round((1 - apiUp.share) * 10_000) / 100)))
      return {
        id: 'api', name: 'API credit', pct: used, past: false,
        reset: apiUp.reset ? (apiUp.due ? `was due ${apiUp.resetShort}` : apiUp.resetShort) : '',
        value: `$${left} left`, alt: `API credit: ${used}% used, $${left} left`,
      }
    })()

    const tables = outsideUp?.tables ?? []
    const oldGpt = tables.find(t => t.label === 'ChatGPT' && t.rows.length && t.rows.every(r => typeof r.pct === 'number'))
    const accounts = outsideUp?.accounts ?? (outsideUp?.text || oldGpt ? [{ id: 'chatgpt', text: outsideUp?.text ?? '', table: oldGpt ?? null }] : [])
    const gemTable = tables.find(t => t.label === 'Gemini' || t.label.startsWith('Gemini · '))
    const blocks = [
      ...accounts,
      ...(gemTable ? [{ id: 'gemini', text: '', table: providerRingTable(outsideUp?.gemini ?? '', gemTable) }] : []),
    ]

    const headOf = (label: string) => label.split(' · ').filter(p => !p.includes('@')).join(' · ')
    const lineOf = (r: UsageRing): UsageLine => ({ id: r.name, name: r.name, pct: r.pct, past: r.past, reset: r.reset, ...(r.value ? { value: r.value } : {}) })
    const shownLines = [...claudeLines, ...blocks.flatMap(b => (b.table ? b.table.rows.map(lineOf) : []))]

    const colsOf = (s: string, bold = false) => (Svg ? Math.ceil((textPx(s) * (bold ? 1.1 : 1.04)) / COL_PX) : s.length)
    const pctOf = (l: UsageLine) => (l.past ? '0%' : l.pct === null ? '-' : `${l.pct}%`)
    const endOf = (l: UsageLine) => (l.past ? 'New window' : l.reset)
    const ringW = Svg ? 3 : 2
    const pctW = Math.max(colsOf('100%', true), ...shownLines.map(l => colsOf(pctOf(l), true))) + 1
    const endW = Math.max(colsOf('Wed 12:59 PM'), ...shownLines.map(l => colsOf(endOf(l)))) + 1
    const usageLine = (key: string, l: UsageLine) => {
      const pct = l.past ? 0 : l.pct ?? 0
      const bold = l.value ?? pctOf(l)
      const end = endOf(l)

      const wide = l.value ? Math.max(colsOf(bold, true) + 1, pctW) : pctW
      const fromName = iw - ringW - wide - endW >= colsOf(l.name) + 1
      const rightW = !l.value || fromName ? endW : colsOf(end) + 1
      const boldW = !l.value || fromName ? wide : Math.max(wide, pctW + endW - rightW)
      const nameW = Math.max(1, iw - ringW - boldW - rightW)
      const alt = l.alt ?? `${l.name}: ${l.past ? 'a new window' : l.pct === null ? 'usage unknown' : `${l.pct}% used`}`
      return (
        <Box key={`use-${key}`} flexDirection="row" alignItems="center" width={iw}>
          <Box width={ringW} flexShrink={0}>
            {Svg ? (
              <Svg source={ringSvg(LINE_RING_PX, pct)} alt={alt} width={LINE_RING_PX} height={LINE_RING_PX} />
            ) : (
              <Text color={pct > 0 ? ringColour(pct) : 'subtle'}>{ringGlyph(pct)}</Text>
            )}
          </Box>
          <Box width={nameW} flexShrink={1}>
            <Text wrap="truncate-end">{l.name}</Text>
          </Box>
          <Box width={boldW} flexShrink={0} justifyContent="flex-end">
            <Text bold tabular wrap="truncate-end">{bold}</Text>
          </Box>
          <Box width={rightW} flexShrink={0} justifyContent="flex-end">
            <Text color="subtle" tabular wrap="truncate-end">{end}</Text>
          </Box>
        </Box>
      )
    }
    const providerHead = (key: string, label: string, age: string, gap: boolean) => (
      <Box key={`head-${key}`} flexDirection="row" justifyContent="space-between" width={iw} marginTop={gap ? 1 : 0}>
        <Text color="subtle" wrap="truncate-end">{headOf(label)}</Text>
        {age ? <Text color="subtle" wrap="truncate-end">{age}</Text> : null}
      </Box>
    )

    const claudeShown = claudeLines.length > 0 || apiLine !== null
    const claudeHead = claudeShown ? providerHead('claude', 'Claude', '', false) : null
    const ringRow = claudeShown ? (
      <Box key="quota" flexDirection="column" width={iw}>
        {claudeLines.map(l => usageLine(l.id, l))}
        {apiLine ? usageLine('api', apiLine) : null}
      </Box>
    ) : null

    const nextRow =
      rings.length && nextUp?.text ? (
        <Box key="next" flexDirection="row" width={iw} marginTop={1}>
          <Text color="subtle" wrap="truncate-end">
            {nextUp.text}
          </Text>
        </Box>
      ) : null
    const outsideRow = (
      <Box key="outside" flexDirection="column" width={iw} marginTop={claudeShown && !nextRow && blocks.length ? 1 : 0}>
        {blocks.map(({ id, text, table: t }, i) => {

          if (!t) return (
            <Box key={`outside-${id}`} flexDirection="row" width={iw} marginTop={i ? 1 : 0}>
              <Text color="subtle" wrap="wrap">{text}</Text>
            </Box>
          )
          return (
            <Box key={`outside-${id}`} flexDirection="column" width={iw} marginTop={i ? 1 : 0}>
              {providerHead(id, t.label, t.age, false)}
              {t.rows.map((r, k) => usageLine(`${id}-${k}`, lineOf(r)))}
              {t.note ? (
                <Box flexDirection="row" width={iw} marginTop={1}>
                  <Text color="subtle" wrap="wrap">{t.note}</Text>
                </Box>
              ) : null}
            </Box>
          )
        })}
      </Box>
    )
    const usageShown = claudeShown || blocks.length > 0
    const colW = tiles.length ? Math.floor((iw - (tiles.length - 1)) / tiles.length) : iw
    const totalsRow = tiles.length ? (
      <Box key="totals" flexDirection="row" alignItems="center" width={iw} marginTop={usageShown ? 1 : 0}>
        {tiles.flatMap((t, i) => [

          ...(i
            ? [
                <Box key={`tile-rule-${i}`} width={1} flexShrink={0} flexDirection="column" alignItems="center">
                  {Svg ? (
                    <Svg source={VRULE_SVG} alt="space" width={1} height={TILE_RULE_PX} />
                  ) : (
                    [<Text key="a" color="subtle" dimColor>│</Text>, <Text key="b" color="subtle" dimColor>│</Text>]
                  )}
                </Box>,
              ]
            : []),

          <Box key={`tile-${t.label}`} flexDirection="column" width={colW}>
            <Box flexDirection="row" justifyContent="center" width={colW}>
              <Text color="subtle" wrap="truncate-end">
                {t.label}
              </Text>
            </Box>
            <Box flexDirection="row" justifyContent="center" width={colW}>
              <Text bold wrap="truncate-end">
                {t.value}
              </Text>
            </Box>
          </Box>,
        ])}
      </Box>
    ) : null

    const countRows = split && Array.isArray(split.rows) ? split.rows : []
    const byCost = dearestFirst(countRows)
    const splitRows = byCost.map(i => countRows[i]!)
    const byModel = (() => {
      if (!split || !splitRows.length) return null
      const folded = isFolded('bymodel')
      const countColours = rowColours(countRows)
      const colours = byCost.map(i => countColours[i]!)

      const aheadTokens = typeof toks.total === 'number' ? toks.total - split.tokens : 0
      const ahead = aheadTokens >= UNCOUNTED_MIN_TOKENS ? { tokens: aheadTokens, usd: Math.max(0, typeof cost.usd === 'number' ? cost.usd - split.usd : 0) } : null

      const tokW = Math.max(SPLIT_TOK_W, ...splitRows.map(r => rowTokText(r).length), ...(ahead ? [tokenText(ahead.tokens).length] : []))
      const usdW = Math.max(SPLIT_USD_W, ...splitRows.map(r => rowUsdText(r).length + 1), ...(ahead ? [usdText(ahead.usd).length + 1] : []))
      const nameW = Math.max(6, iw - 3 - tokW - usdW)
      const whole = split.tokens + (ahead?.tokens ?? 0)
      const shareOf = (tokens: number) => (whole > 0 ? tokens / whole : 0)
      const parts = splitRows.map((r, i) => ({ share: ahead ? shareOf(r.tokens) : r.share, color: colours[i]! }))
      if (ahead) parts.push({ share: shareOf(ahead.tokens), color: Svg ? UNCOUNTED_COLOUR : UNCOUNTED_TERMINAL })
      const head = (
        <Box key="bm-head" flexDirection="row" alignItems="center" width={iw}>
          <Box flexDirection="row" alignItems="center" gap={Svg ? undefined : 1}>
            <Text color="subtle" size={SMALL}>
              By model
            </Text>
            <Button key="group-sec-bymodel" plain dimColor label={folded ? '▸' : '▾'} onPress={noop} />
          </Box>
        </Box>
      )
      const row = (r: SplitRow, i: number) => {
        const color = colours[i]!
        const how = howOf(r)
        const tip = rowTip(r)
        return (
          <Box key={`bm-row-${i}`} flexDirection="row" flexWrap="wrap" alignItems="center" width={iw}>
            <Box width={3} flexShrink={0}>
              {Svg ? <Svg source={swatchSvg(color)} alt={r.name || 'Model'} width={10} height={10} /> : <Text color={color}>■</Text>}
            </Box>
            <Box width={nameW}>
              <Text size={SMALL} wrap="truncate-end">
                {r.name}
                {how ? <Text color="subtle">{` · ${how}`}</Text> : null}
              </Text>
            </Box>
            <Box width={tokW} justifyContent="flex-end">
              <Text color="subtle" size={SMALL} tabular>
                {rowTokText(r)}
              </Text>
            </Box>
            <Box width={usdW} justifyContent="flex-end">
              <Text color={r.api ? 'subtle' : undefined} size={SMALL} tabular>
                {rowUsdText(r)}
              </Text>
            </Box>
            {}
            {tip ? (
              <Box width={iw} paddingLeft={3} display="none" hover={{ display: 'flex' }}>
                <Text color="subtle" size={SMALL} wrap="wrap">
                  {tip}
                </Text>
              </Box>
            ) : null}
          </Box>
        )
      }
      const since = typeof split.at === 'number' && Number.isFinite(split.at) ? `since ${clockText(new Date(split.at))}` : ''
      const uncounted = ahead ? (
        <Box key={`bm-row-${splitRows.length}`} flexDirection="row" flexWrap="wrap" alignItems="center" width={iw}>
          <Box width={3} flexShrink={0}>
            {Svg ? <Svg source={swatchSvg(UNCOUNTED_COLOUR)} alt="Not counted yet" width={10} height={10} /> : <Text color={UNCOUNTED_TERMINAL}>■</Text>}
          </Box>
          <Box width={nameW}>
            <Text color="subtle" size={SMALL} wrap="truncate-end">
              Not counted yet
              {since ? <Text color="subtle">{` · ${since}`}</Text> : null}
            </Text>
          </Box>
          <Box width={tokW} justifyContent="flex-end">
            <Text color="subtle" size={SMALL} tabular>
              {tokenText(ahead.tokens)}
            </Text>
          </Box>
          <Box width={usdW} justifyContent="flex-end">
            <Text color="subtle" size={SMALL} tabular>
              {usdText(ahead.usd)}
            </Text>
          </Box>
          {}
          <Box width={iw} paddingLeft={3} display="none" hover={{ display: 'flex' }}>
            <Text color="subtle" size={SMALL} wrap="wrap">
              Spent since the chat last rested. Sorted into its models when it rests again.
            </Text>
          </Box>
        </Box>
      ) : null
      const all = split.allOnLead
      const allLine =
        all && all.usd > split.usd && all.usd > 0 ? `All on ${all.name} ≈ ${usdText(all.usd)} · this mix ≈ ${Math.round((1 - split.usd / all.usd) * 100)}% less` : ''
      const allText = allLine ? (
        <Text key="bm-all" color="subtle" size={SMALL} wrap="wrap">
          {allLine}
        </Text>
      ) : null
      const alt = `By model: ${[...splitRows.map(r => `${r.name} ${Math.round((ahead ? shareOf(r.tokens) : r.share) * 100)}%`), ...(ahead ? [`Not counted yet ${Math.round(shareOf(ahead.tokens) * 100)}%`] : [])].join(', ')}`
      if (Svg) {
        const gap = (key: string, px: number) => <Svg key={`bm-gap-${key}`} source={spaceSvg(px)} alt="space" height={px} />
        const lines: RenderChildren[] = [gap('line', SPLIT_GAP.line), <Svg key="bm-line" source={RULE_SVG} alt="space" height={1} />, gap('head', SPLIT_GAP.head), head]
        if (!folded) {
          lines.push(gap('bar', SPLIT_GAP.bar), <Svg key="bm-bar" source={splitBarSvg(Math.max(60, iw * COL_PX), parts)} alt={alt} height={BAR_H} />)
          splitRows.forEach((r, i) => lines.push(gap(`row-${i}`, i ? SPLIT_GAP.row : SPLIT_GAP.rows), row(r, i)))
          if (uncounted) lines.push(gap('row-uncounted', SPLIT_GAP.row), uncounted)
          if (allText) lines.push(gap('all', SPLIT_GAP.all), allText)
        }
        return (
          <Box key="bymodel" flexDirection="column" width={iw}>
            {lines}
          </Box>
        )
      }
      const barCols: RenderChildren[] = []
      let at = 0
      spans(
        parts.map(p => ({ frac: p.share, color: p.color })),
        iw,
      ).forEach((s, i) => {
        if (s.from > at) barCols.push(<Text key={`bm-cb-gap-${i}`} color="subtle">{'━'.repeat(s.from - at)}</Text>)
        barCols.push(<Text key={`bm-cb-${i}`} color={s.color}>{'━'.repeat(s.to - s.from)}</Text>)
        at = s.to
      })
      if (at < iw) barCols.push(<Text key="bm-cb-rest" color="subtle">{'━'.repeat(iw - at)}</Text>)
      return (
        <Box key="bymodel" flexDirection="column" width={iw} marginTop={1}>
          <Text key="bm-line" color="subtle" dimColor wrap="truncate-end">
            {'─'.repeat(iw)}
          </Text>
          {head}
          {folded ? null : (
            <Text key="bm-bar" wrap="truncate-end">
              {barCols}
            </Text>
          )}
          {folded ? null : splitRows.map(row)}
          {folded ? null : uncounted}
          {folded ? null : allText}
        </Box>
      )
    })()

    const countingLine =
      counting && typeof counting.done === 'number' && typeof counting.of === 'number' ? (
        <Box key="counting" width={iw} marginTop={rings.length || tiles.length ? 1 : 0}>
          <Text color="subtle" size={SMALL} wrap="truncate-end">
            {counting.of > 0 ? `Counting this chat's files · ${counting.done} of ${counting.of}` : "Counting this chat's files…"}
          </Text>
        </Box>
      ) : null
    // The usage card is folded until opened, like Context files and Outputs; folded, its head keeps the 5h and weekly use.
    const usageFolded = !view.open.includes('sec-usage')
    const usageNote = usageFolded ? usageSummary(claudeLines) : null
    const topCard = (
      <Box key="top" flexDirection="column" borderStyle="round" borderDimColor paddingX={padX} paddingY={usageFolded ? 'sm' : 1} width={width} marginBottom={1}>
        <Box key="sec-head-usage" flexDirection="row" alignItems="center" justifyContent="space-between" width={iw} marginBottom={usageFolded ? 0 : 1}>
          <Box flexDirection="row" alignItems="center" gap={Svg ? undefined : 1}>
            <Text bold>Usage</Text>
            <Button key="group-sec-usage" plain dimColor label={usageFolded ? '▸' : '▾'} onPress={noop} />
          </Box>
          {usageNote?.text ? (
            <Text color={usageNote.warn ? 'warning' : 'subtle'} wrap="truncate-end">
              {usageNote.text}
            </Text>
          ) : null}
        </Box>
        {usageFolded ? null : (
          <Box key="usage-body" flexDirection="column" width={iw}>
            {claudeHead}
            {ringRow}
            {nextRow}
            {outsideRow}
            {totalsRow}
            {countingLine}
            {byModel}
          </Box>
        )}
      </Box>
    )

    const advisorCard = (() => {
      if (!adv) return null
      const who = /\d/.test(adv.name) || !adv.id ? adv.name : shortModel(adv.id)
      const calls = Array.isArray(adv.calls) ? adv.calls : []
      const n = calls.length
      const last = calls[n - 1]
      const lastPart = !last ? '' : last.kind === 'error' ? (last.text ? `last failed (${last.text})` : 'last failed') : callTime(last) ? `last ${callTime(last)}` : ''
      const parts = n ? [who, n === 1 ? 'asked once' : `asked ${n} times`, lastPart].filter(Boolean) : [`${who} on standby`]

      const room = Svg ? iw * COL_PX - textPx('Advisor') - COL_PX : iw - 'Advisor'.length - 1
      const rows = packParts(parts, s => (Svg ? textPx(s) <= room : s.length <= room))
      const advises = !n && adv.ultracode === true && adv.lead ? `advises ${[adv.lead, adv.leadEffort, 'ultracode'].filter(Boolean).join(' · ')}` : ''
      return (
        <Box key="sec-advisor" flexDirection="column" width={width} marginBottom={1} borderStyle="round" borderDimColor paddingX={padX} paddingY="sm">
          <Box key="adv-head" flexDirection="row" alignItems="center" justifyContent="space-between" width={iw}>
            <Text bold>Advisor</Text>
            <Text color="subtle" wrap="truncate-end">
              {rows[0] ?? ''}
            </Text>
          </Box>
          {rows.slice(1).map((row, i) => (
            <Box key={`adv-more-${i}`} flexDirection="row" justifyContent="flex-end" width={iw}>
              <Text color="subtle" wrap="truncate-end">
                {row}
              </Text>
            </Box>
          ))}
          {advises ? (
            <Box key="adv-under" width={iw} marginTop="xs">
              <Text color="subtle" size={SMALL} wrap="wrap">
                {advises}
              </Text>
            </Box>
          ) : null}
        </Box>
      )
    })()

    const fableCard = fableOver ? (
      <Box key="sec-fable" flexDirection="column" width={width} marginBottom={1} borderStyle="round" borderDimColor paddingX={padX} paddingY="sm">
        <Box key="fable-line" width={iw}>
          <Text wrap="wrap">{fableLine(fableOver.until, drawnAt)}</Text>
        </Box>
      </Box>
    ) : null

    const todoCard = (() => {
      if (!PLAN_CARD || !todo || !todo.steps.length) return null
      const n = todo.steps.length
      const doneN = todo.steps.filter(st => st.status === 'completed').length
      const nowAt = todo.steps.findIndex(st => st.status === 'in_progress')
      const eta = todo.eta
      const own = todo.title.trim().toLowerCase() === 'plan' ? '' : todo.title
      const ends = eta?.at && doneN < n ? `ends ${eta.at}` : ''
      const right = (i: number) =>
        i === n - 1 ? ends || (i === nowAt ? eta?.step ?? '' : doneN < n ? eta?.all ?? '' : todo.still) : i === nowAt ? eta?.step ?? '' : ''
      const body: RenderChildren[] = [
        own ? (
          <Box key="todo-title" flexDirection="row" width={iw}>
            <Text bold wrap="truncate-end">
              {own}
            </Text>
          </Box>
        ) : null,
        ...todo.steps.map((st, i) => {
          const done = st.status === 'completed'
          const live = st.status === 'in_progress'
          const left = right(i)
          return (
            <Box key={`todo-${i}`} flexDirection="row" gap={1} width={iw}>
              <Box width={2} flexShrink={0}>
                {done ? <Text color="success">✓</Text> : live ? <Text color="claude">◉</Text> : <Text color="subtle">○</Text>}
              </Box>
              <Box flexGrow={1} flexShrink={1}>
                <Text wrap="wrap" bold={live} strikethrough={done} color={done ? 'subtle' : undefined}>
                  {st.text}
                </Text>
              </Box>
              {left ? (
                <Box flexShrink={0}>
                  <Text color={live ? 'claude' : 'subtle'}>{left}</Text>
                </Box>
              ) : null}
            </Box>
          )
        }),
      ]
      return section('todo', 'Plan', `${doneN} of ${n}`, body)
    })()

    const above = withoutEngine(
      await next(e).catch(async (err: unknown) => {
        if (!beneathLogged) {
          beneathLogged = true
          await log($, `pane: what lies beneath failed: ${err instanceof Error ? err.message : String(err)}`)
        }
        return null
      }),
    )

    const apiAgentsNow = apiAgentsFresh(apiAgentsData, drawnAt) ? apiAgentsData : null
    apiAgentsShown = apiAgentsSig(apiAgentsNow, drawnAt)
    const apiAgentsCard = (() => {
      if (!apiAgentsNow) return null
      const workingN = apiAgentsNow.agents.filter(a => a.state === 'working').length
      const note = workingN > 0 ? `${workingN} working` : 'all done'
      const stateW = 8
      const callsW = Math.max(4, ...apiAgentsNow.agents.map(a => String(a.calls).length + 1))
      const usdW = Math.max(7, ...apiAgentsNow.agents.map(a => `$${a.usd.toFixed(2)}`.length + 1))
      const labelW = Math.max(4, iw - stateW - callsW - usdW)
      const body: RenderChildren = [
        ...apiAgentsNow.agents.map((a, i) => (
          <Box key={`api-agent-${i}`} flexDirection="row" alignItems="center" width={iw}>
            <Box width={labelW}>
              <Text size={SMALL} wrap="truncate-end">
                {a.label}
              </Text>
            </Box>
            <Box width={stateW} flexShrink={0} justifyContent="flex-end">
              <Text color={API_AGENT_COLOR[a.state]} size={SMALL}>
                {a.state}
              </Text>
            </Box>
            <Box width={callsW} flexShrink={0} justifyContent="flex-end">
              <Text color="subtle" size={SMALL} tabular>
                {String(a.calls)}
              </Text>
            </Box>
            <Box width={usdW} flexShrink={0} justifyContent="flex-end">
              <Text size={SMALL} tabular>
                {`$${a.usd.toFixed(2)}`}
              </Text>
            </Box>
          </Box>
        )),
        <Text key="api-agents-total" color="subtle" size={SMALL} wrap="truncate-end">
          {`$${Math.floor(apiAgentsNow.totalUsd)} of $${Math.round(apiAgentsNow.capTotalUsd)}`}
        </Text>,
      ]
      return section('apiagents', 'API agents', note, body)
    })()

    const staleLine = stale?.text ? (
      <Box key="stale" width={width} marginBottom={1}>
        <Text color="subtle" size={SMALL} wrap="wrap">
          {stale.text}
        </Text>
      </Box>
    ) : null

    const versionLine = (
      <Box key="version" flexDirection="row" justifyContent="center" width={width} marginBottom={1}>
        <Text color="subtle" size={SMALL} wrap="truncate-end">
          {`${TITLE} · v${BUILD_VERSION}`}
          {stale?.text && staleInstalled ? <Text color="warning">{` · ${staleInstalled} installed`}</Text> : null}
        </Text>
      </Box>
    )
    return (
      <Box flexDirection="column" width={width}>
        {versionLine}
        {above}
        {staleLine}
        {topCard}
        {fableCard}
        {advisorCard}
        {todoCard}
        {}
        {section('env', 'Environment', where && isFolded('env') ? where.name : '', envBody)}
        {section('context', 'Context', ctx && isFolded('context') ? `${ctx.percent}% used` : '', ctxBody, isFolded('context'), CTX_GAP.title)}
        {}
        {section('connectors', 'Connectors', conns.length && isFolded('connectors') ? `${conns.length} used` : '', connBody)}
        {section('files', 'Context files', String(files.length), filesBody, !view.open.includes('sec-files'))}
        {section('skills', 'Skills', String(skills.length), skillsBody, skillsFolded(view, used.skills))}
        {}
        {section(
          'outputs',
          'Outputs',
          String(outRows.length),
          outRows.length
            ? listOf(outRows, 'outputs', outRow)
            : [
                <Text key="out-none" color="subtle" wrap="wrap">
                  No output yet in this chat.
                </Text>,
              ],
          outsFolded,
        )}
        {}
        {section(
          'subagents',
          'Subagents',
          String(list.length),
          list.length
            ? [group('running', 'Running', running), group('finished', 'Finished', finished), group('stopped', 'Stopped', stopped)]
            : [
                <Text key="helpers-none" color="subtle" wrap="wrap">
                  No subagent yet in this chat.
                </Text>,
              ],
        )}
        {apiAgentsCard}
      </Box>
    )
  }).catch(($, e, next) => {

    const why = `${next.error.kind === 'timeout' ? 'took too long' : 'failed'}${next.error.message ? `: ${next.error.message}` : ''}`
    log($, `draw ${why}`)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" width={Math.max(32, e.props.bodyColumns)}>
        <Text bold>{`${TITLE} could not draw`}</Text>
        <Text color="subtle" wrap="wrap">
          {cut(why, 300)}
        </Text>
      </Box>
    )
  })
}
