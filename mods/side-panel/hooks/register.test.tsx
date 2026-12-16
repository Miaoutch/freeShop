import { expect, mock, test as kitTest } from 'claude-code/testing'

// These tests cover every feature, so they run with every optional setting on.
// settings.test.tsx checks the defaults (all off).
const ALL_ON = { chatgpt: true, gemini: true, aiEta: true, fableSwitch: true, autoSave: true, compactTool: true }
const test = ((name: string, a: unknown, b?: unknown) =>
  typeof a === 'function'
    ? kitTest(name, { options: ALL_ON }, a as never)
    : kitTest(name, { ...(a as object), options: ALL_ON } as never, b as never)) as typeof kitTest

import { advisorInfo, chatCardPath, chatCardPaths, countCacheOwner, decodeCount, earlierTranscripts, encodeCount, EARLIER_CACHE_NAME } from './rail'
import { COUNT_CACHE_V, RESPONSE_MARK, RING_DANGER, RING_DANGER_AT, RING_WARN, RING_WARN_AT, ageMinutes, ageText, answersOf, answerSketch, pollKind, polledLimits, pollWait, chatTotals, clockText, commandWords, fileTokens, mainTokensOf, modelKey, opensOnPrompt, packParts, quotaLabel, resetParts, responseCounter, responseUsd, ringSvg, railColours, shortModel, textPx, transcriptCounter, turnRunning, unionMs, untilText, withLive } from './rail'
import type { FileCount, FileUsage } from './rail'
import { NEXT_AT, emptyPace, nextLimit, nextLimitText, paceAdd, paceEta, paceMerge, paceParse } from './rail'
import type { PacePoint, PaceTrack } from './rail'
import { apiCredit, apiCreditLeft, apiRunFrom, apiRunsCount, apiRunsFrom, apiRunsWith, apiSpendDays, apiSpendFrom, apiSpendWith, chatSplit } from './rail'
import type { ApiRun } from './rail'
import { register } from './register'
import { BUILD_VERSION } from './build'
import { installedVersionOf, isNewerVersion, logPrefix, staleText } from './version'
import { definesServer, fileUri, linuxRevealPlan, pluginsOf, revealPlan, serverKind, skillPlaces, stepPathOf } from './inventory'
import type { AdvisorCall, AdvisorInfo, ChatSplit, SplitRow } from '../types'
import type { RailRow } from '../types'

type On = Parameters<NonNullable<Parameters<typeof test>[2]>>[1]

type Agent = { id: string; description: string; type: string; status: string }

const slash = (p: string) => p.replace(/\\/g, '/')

// On Mac and Linux a Windows path such as C:\Users\user\a.md is not absolute, so the engine puts the mod's
// folder in front of it before a hook sees it. unresolved() cuts that folder off again, so the Windows paths in
// these tests work the same on every system.
const unresolved = (path: string) => path.replace(/^.*?[\\/](?=[A-Za-z]:[\\/])/, '')
const keyOf = (files: Record<string, string>, given: string) => {
  const path = unresolved(given)
  return path in files ? path : Object.keys(files).find(k => k.startsWith('*') && slash(path).endsWith(k.slice(1)))
}

let specs: { isDeferred?: boolean }[] = []

type PlanWritten = { eta?: { step: string; all: string; at: string } | null } | null
let planWritten: PlanWritten = null

const stateBreak = { key: '' }

const outsideStub: { value?: unknown } = {}

function rig(on: On, files: Record<string, string>, store: Record<string, unknown> = {}, stat?: (path: string) => unknown) {
  const ids = ['agent-a1', 'agent-a2', 'agent-a3']
  const agents: Agent[] = []
  const statuses: (string | undefined)[] = []
  const opened: string[] = []
  const titles: (string | undefined)[] = []
  const closed: string[] = []
  const ran: string[][] = []
  const agy: { usage?: () => unknown } = {}
  const toasts: string[] = []
  const writes: string[] = []
  const opens: { argv: string[]; env: Record<string, string> }[] = []
  const openSays = { value: 'opened' }
  // Exit code of a program by name (argv[0]), for runs that should fail; 0 for any other.
  const exitOf: Record<string, number> = {}
  // Programs that are not installed: their run rejects, as the engine's does.
  const cannotStart = new Set<string>()
  const removed: string[] = []

  planWritten = null

  const stateSets: Record<string, unknown> = {}
  on('state.set', async ($, e, next) => {
    writes.push(String((e as { key?: string }).key))
    stateSets[String((e as { key?: string }).key)] = (e as { value?: unknown }).value
    if ((e as { key?: string }).key === 'plan') planWritten = (e as { value?: PlanWritten }).value ?? null
    return next(e)
  })

  const seen: { intro: boolean; save: unknown; failSave: boolean; failRegister: boolean } = { intro: false, save: undefined, failSave: false, failRegister: false }

  stateBreak.key = ''

  const team: { split?: unknown; advisor?: unknown; tokens?: unknown; cost?: unknown; counting?: unknown; copy?: unknown } = {}
  on('state.get', async ($, e, next) => {
    const key = (e as { key?: string }).key
    if (stateBreak.key && key === stateBreak.key) return { value: { value: 7, version: 1 } } as never
    if (key === 'split' && team.split !== undefined) return { value: { value: team.split, version: 1 } } as never
    if (key === 'advisor' && team.advisor !== undefined) return { value: { value: team.advisor, version: 1 } } as never
    if (key === 'tokens' && team.tokens !== undefined) return { value: { value: { total: team.tokens }, version: 1 } } as never
    if (key === 'cost' && team.cost !== undefined) return { value: { value: { usd: team.cost }, version: 1 } } as never
    if (key === 'counting' && team.counting !== undefined) return { value: { value: team.counting, version: 1 } } as never
    if (key === 'copy' && team.copy !== undefined) return { value: { value: team.copy, version: 1 } } as never
    if (key === 'outsideLine' && outsideStub.value !== undefined) return { value: { value: outsideStub.value, version: 1 } } as never

    if (seen.failSave && key === 'save') return { value: null } as never
    if (seen.save !== undefined && key === 'save') return { value: { value: seen.save, version: 1 } } as never
    return seen.intro && key === 'intro' ? ({ value: { value: true, version: 1 } } as never) : next(e)
  })
  on('session.start', async ($, e) => ({ cwd: e.cwd }) as never)
  on('session.id', async () => ({ value: 'sess1' }) as never)

  on('session.attach', async ($, e) => ({ clientId: (e as { clientId: string }).clientId }) as never)

  const usage: { breakdown: object | null; calls: (string | null)[]; failFull: boolean; rateLimits: object[]; tokens: number | undefined; usd: number } = { breakdown: null, calls: [], failFull: false, rateLimits: [], tokens: undefined, usd: 0.42 }
  on('session.usage', async ($, e) => {
    const asked = (e as { breakdown?: string } | undefined)?.breakdown ?? null
    usage.calls.push(asked)
    if (asked === 'full' && usage.failFull) throw new Error('count_tokens: 429 rate limited')
    const context = asked && usage.breakdown ? { window: 400_000, breakdown: usage.breakdown } : !asked && usage.tokens !== undefined ? { window: 400_000, tokens: usage.tokens } : {}
    return { value: { startedAt: 0, context, rateLimits: usage.rateLimits, cost: { usd: usage.usd } } } as never
  })

  const toolList: { name: string; description: string; mcp: boolean }[] = []
  on('tool.list', async () => ({ value: toolList }) as never)
  const cwd = { value: '/Users/user/vault' }
  on('session.cwd', async () => ({ value: cwd.value }) as never)
  const compacts: unknown[] = []
  const compactReply: { value: unknown } = { value: { messages: [{ role: 'user', text: 'The chat so far, summed up.', toolUses: [] }] } }
  on('session.compact', async ($, e) => {
    compacts.push(e)
    const reply = typeof compactReply.value === 'function' ? await (compactReply.value as () => Promise<unknown>)() : compactReply.value
    if (reply instanceof Error) throw reply
    return reply as never
  })

  const commands: { name: string; argumentHint?: string; description?: string }[] = []
  on('command.register', async ($, e) => {
    if (seen.failRegister) throw new Error('the command table is locked')
    commands.push(e as (typeof commands)[number])
    return { value: undefined } as never
  })
  on('tool.register', async ($, e) => {
    specs.push(e as { isDeferred?: boolean })
    return { value: { tool: 'mcp__side-panel__plan' } } as never
  })
  const clock = mock.clock(on, { now: 1_000_000 })
  on('agent.spawn', async ($, e) => {
    const { description, subagentType, model } = e as { description: string; subagentType: string; model?: string }
    const id = ids[agents.length]!
    agents.push({ id, description, type: subagentType, status: 'running' })

    const resolved = !model ? 'claude-opus-5-5' : model.startsWith('claude-') ? model : `claude-${model}-5-5`
    return { model: resolved, agentId: id } as never
  })
  on('agent.list', async () => ({ value: agents.map(a => ({ ...a })) }) as never)

  const pane = { placed: true }
  on('ui.open', async ($, e) => {
    opened.push((e as { id: string }).id)

    titles.push((e as { title?: string }).title)
    return { value: pane.placed ? { isPlaced: true } : { isPlaced: false, reason: 'opened unasked under 144 columns (now 100)' } } as never
  })

  const prompts: string[] = []

  const promptFails = { on: false }

  const promptDrops = new Set<string>()
  on('prompt.submit', async ($, e) => {
    if (promptDrops.has((e as { text: string }).text)) return { drop: 'refused' } as never
    prompts.push((e as { text: string }).text)
    if (promptFails.on) throw new Error('the host refused the message')
    return { text: (e as { text: string }).text } as never
  })

  on('turn.start', async ($, e) => ({ turnId: (e as { turnId: string }).turnId }) as never)
  on('ui.close', async ($, e) => {
    closed.push((e as { id: string }).id)
    return { value: undefined } as never
  })
  on('ui.status', async ($, e) => {
    statuses.push((e as { text: string | undefined }).text)
    return { value: undefined } as never
  })
  on('ui.toast', async ($, e) => {
    toasts.push((e as { text: string }).text)
    return { value: undefined } as never
  })
  on('tool.call', async () => ({ result: 'ok' }) as never)

  on('ui.render', async ($, e) => {
    const { Box } = $.ui.resolve(e)
    return (<Box />) as never
  })
  on('turn.complete', async () => ({ text: '' }) as never)
  on('fs.exists', async ($, e) => ({ value: keyOf(files, (e as { path: string }).path) !== undefined }) as never)
  on('fs.read', async ($, e) => ({ value: files[keyOf(files, (e as { path: string }).path) ?? ''] ?? '' }) as never)
  on('fs.write', async ($, e) => {
    const { path, text } = e as { path: string; text: string }
    files[unresolved(path)] = text
    return { value: undefined } as never
  })

  const mtimes: Record<string, number> = {}
  on('fs.stat', async ($, e, next) => {
    const path = (e as { path: string }).path
    if (!path.replace(/\\/g, '/').includes('/.claude/mods/.open-')) return stat ? (stat(path) as never) : next(e)
    const key = keyOf(files, path)
    if (key === undefined) throw new Error(`ENOENT: ${path}`)
    return { value: { kind: 'file', size: files[key]!.length, mtimeMs: mtimes[key] ?? 1, isLink: false } } as never
  })

  on('fs.remove', async ($, e) => {
    const path = unresolved((e as { path: string }).path)
    removed.push(path)
    const key = keyOf(files, path)
    if (key !== undefined) delete files[key]
    return { value: undefined } as never
  })

  on('process.run', async ($, e) => {
    const argv = (e as { argv?: string[]; command?: string[] }).argv ?? (e as { command?: string[] }).command ?? []
    ran.push(argv)
    if (cannotStart.has(argv[0] ?? '')) throw new Error(`ENOENT: Executable not found in $PATH: "${argv[0]}"`)
    const env = (e as { init?: { env?: Record<string, string> }; env?: Record<string, string> }).init?.env ?? (e as { env?: Record<string, string> }).env
    if (env && 'SIDE_PANEL_OPEN' in env) {
      opens.push({ argv, env })
      return { value: { exitCode: 0, stdout: `${openSays.value}\r\n`, stderr: '' } } as never
    }
    if (argv.includes('/usage') && agy.usage) return { value: { exitCode: 0, stdout: JSON.stringify(agy.usage()), stderr: '' } } as never
    const hit = argv[0] === 'rm' ? keyOf(files, argv[argv.length - 1]!) : undefined
    if (hit) delete files[hit]
    return { value: { exitCode: exitOf[argv[0] ?? ''] ?? 0, stdout: '', stderr: '' } } as never
  })

  const asks: { prompt: string; model: string; effort?: string; maxTokens?: number; timeoutMs?: number }[] = []
  const brain: { answer: (n: number) => unknown } = { answer: () => failed() }
  on('model.complete', async ($, e) => {
    asks.push(e as (typeof asks)[number])
    return { value: await brain.answer(asks.length) } as never
  })

  const forks: { prompt: string }[] = []
  const chat: { answer: (n: number) => unknown } = { answer: () => ({ isAnswered: false, reason: 'nothing-to-fork' }) }
  on('model.fork', async ($, e) => {
    forks.push(e as (typeof forks)[number])
    return { value: await chat.answer(forks.length) } as never
  })

  on('store.get', async ($, e) => ({ value: store[(e as { key: string }).key] }) as never)
  on('store.set', async ($, e) => {
    const { key, value } = e as { key: string; value: unknown }
    store[key] = JSON.parse(JSON.stringify(value))
    return { value: undefined } as never
  })
  return { opens, openSays, exitOf, cannotStart, removed, agents, statuses, opened, titles, closed, ran, agy, clock, toasts, writes, asks, brain, store, pane, usage, toolList, cwd, compacts, compactReply, seen, forks, chat, prompts, promptFails, promptDrops, stateSets, mtimes, team, commands }
}

const USAGE = { input_tokens: 150, output_tokens: 3, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

const says = (text: string) => ({ isAnswered: true, text, usage: USAGE })

const failed = () => ({ isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: USAGE })

const hhmm = (ms: number) => {
  const d = new Date(ms)
  const h = d.getHours()
  return `~${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

const near = (words: string, now: number, minutes: number) =>
  [0, 1000, 2000, 3000, 4000, 5000].map(d => `${words} · ${hhmm(now - d + minutes * 60_000)}`)

const appPlan = (callTool: (input: unknown) => Promise<unknown>, n: number, args: Record<string, unknown>) =>
  callTool({ tool: 'mcp__ccd_turn__update_plan', tool_use_id: `u${n}`, ...args })
const itemsOf = (n: number, done: number, live: boolean) =>
  Array.from({ length: n }, (_, i) => ({
    content: `Step ${i + 1}`,
    status: i < done ? 'completed' : i === done && live ? 'in_progress' : 'pending',
  }))

const v_find = (v: { find: (q: object) => Promise<unknown> }, text: RegExp) => v.find({ text })

async function buttonsOf(v: { findAll: (q: object) => Promise<unknown[]> }) {
  const all = (await v.findAll({ type: 'Button' })) as { key?: string; props: Record<string, unknown> }[]
  return JSON.stringify(all.map(b => ({ key: b.key, props: b.props })))
}

const planFile = (files: Record<string, string>) => Object.keys(files).find(k => slash(k).endsWith('/.claude/mods-state/plan-sess1.json'))

const steps4 = (done: number, live: boolean) =>
  ['Read the brief', 'Draft the outline', 'Build the slides', 'Check the deck'].map((text, i) => ({
    text,
    status: i < done ? 'completed' : i === done && live ? 'in_progress' : 'pending',
  }))

const props = (bodyColumns = 60) =>
  ({ title: 'Helpers', isFocused: false, bodyColumns, placement: 'dock', scroll: {}, view: {} }) as never

type View = {
  find: (q: object) => Promise<{ key?: string; text: string; props: Record<string, unknown> } | undefined>
  findAll: (q: object) => Promise<{ key?: string; text: string; props: Record<string, unknown> }[]>
  press: (t: object) => Promise<unknown>
  unmount: () => Promise<void>
}

// The usage card is folded by default; most tests read its rings and totals, so they open it first.
async function mountPane($: unknown, surface: 'desktop' | 'terminal', columns = 60, openUsage = true): Promise<View> {
  const engine = $ as { ui: { mount: (t: object) => Promise<unknown> } }
  const v = (await engine.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props(columns) })) as View
  if (openUsage && (await v.find({ key: 'group-sec-usage' }))?.props.label === '▸') await v.press({ key: 'group-sec-usage' })
  return v
}

const isVersionText = (t: string) => /^Side Panel · v\d/.test(t) || /^ · \S+ installed$/.test(t)
const textsOf = async (v: View) => (await v.findAll({ type: 'Text' })).map(t => t.text).filter(t => !isVersionText(String(t)))

const paneSays = async (v: View) => (await textsOf(v)).join(' ')

const hasRun = (texts: string[], run: string[]) => texts.some((_, i) => run.every((t, k) => texts[i + k] === t))

type Todo = {

  count?: string

  time: string

  at?: string

  title?: string

  now?: string

  step?: string

  all?: string

  rows: { mark: string; text: string; right?: string; bold: boolean; struck: boolean }[]

  texts: string[]
}

async function todoOf(v: View): Promise<Todo> {
  const all = await v.findAll({ type: 'Text' })
  const from = all.findIndex(t => t.text === 'Plan')
  const after = from < 0 ? -1 : all.findIndex((t, i) => i > from && t.text === 'Environment')
  const card = from < 0 ? [] : all.slice(from, after < 0 ? undefined : after)
  const isMark = (t?: { text: string }) => t !== undefined && /^[✓◉○]$/.test(t.text)
  const first = card.findIndex(t => isMark(t))
  const head = (first < 0 ? card : card.slice(0, first)).map(t => t.text)
  const rows = card.flatMap((t, i) =>
    isMark(t) && card[i + 1]
      ? [{ mark: t.text, text: card[i + 1]!.text, right: card[i + 2] && !isMark(card[i + 2]) ? card[i + 2]!.text : undefined, bold: card[i + 1]!.props.bold === true, struck: card[i + 1]!.props.strikethrough === true }]
      : [],
  )

  const count = head.find(t => /^\d+ of \d+$/.test(t))
  const title = head.find((t, i) => i > 0 && t && t !== count)
  const live = rows.find(r => r.bold)
  const last = rows[rows.length - 1]
  const ends = /^ends (~\d{1,2}:\d\d [AP]M)$/.exec(last?.right ?? '')?.[1]
  const time = last?.right && /^Still working/.test(last.right) ? last.right : ''
  return {
    count,
    time,
    at: ends,
    title,
    now: live?.text,
    step: live === last && ends ? undefined : live?.right,
    all: last && !last.bold && !ends && !time ? last.right : undefined,
    rows,
    texts: card.map(t => t.text),
  }
}

async function todoNow($: unknown, surface: 'desktop' | 'terminal'): Promise<Todo> {
  const v = await mountPane($, surface, 80)
  try {

    const t = await todoOf(v)
    return { ...t, step: planWritten?.eta?.step || undefined, all: planWritten?.eta?.all || undefined }
  } finally {
    await v.unmount()
  }
}

const etaLine = (t: Todo) =>
  [t.step ? `this step ${t.step}` : '', t.all ? `all ${t.all}` : '', t.at ?? ''].filter(Boolean).join(' · ')

const etaLineOf = async ($: unknown, surface: 'desktop' | 'terminal') => etaLine(await todoNow($, surface))

for (const surface of ['desktop', 'terminal'] as const) {
  test(`two helpers get live cards, then both are done (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { agents, statuses, opened, clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)

    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>

    const spawn = (description: string, subagentType: string, model: string, n: number) =>
      $.agent.spawn({ tool_use_id: `spawn${n}`, prompt: 'Do the job.', description, subagentType, model } as never)
    await spawn('Read the research notes', 'Explore', 'haiku', 1)
    await spawn('Find invoice threads', 'general-purpose', 'opus', 2)
    await clock.settle()
    expect(opened, 'pane opened by itself').toContain('helpers')

    await callTool({ tool: 'Read', tool_use_id: 'c1', file_path: '/Users/user/vault/research.md', agentId: 'agent-a1' } as never)
    await callTool({ tool: 'mcp__00000000-0000-0000-0000-00000000000a__search_threads', tool_use_id: 'c2', query: 'invoice', agentId: 'agent-a2' } as never)
    await clock.advance(5_000)

    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })
    await v.press({ key: 'group-sec-usage' })
    expect(await v.find({ text: /Read the research notes/ }), 'first description').toBeDefined()
    expect(await v.find({ text: /Find invoice threads/ }), 'second description').toBeDefined()
    expect(await v.find({ text: /Step 1 · Reading research\.md/ }), 'Read in words').toBeDefined()
    expect(await v.find({ text: /Gmail: search threads/ }), 'Gmail connector in words').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^Running · 2\s*$/ }), 'Running heading with its count').toBeDefined()
    const runHead = await v.find({ key: 'head-running' })
    expect(runHead?.props.backgroundColor, 'Running heading has no coloured box').toBeUndefined()
    expect((await v.find({ type: 'Text', text: /^Running · 2\s*$/ }))?.props.color, 'Running heading in subtle text').toBe('subtle')
    expect(await v.find({ text: /Haiku 5\.5 · Explore/ }), 'the model with its version, then the type (0.11.2)').toBeDefined()
    expect(await v.find({ text: /^Time$/ }), 'no Time tile: the helpers time is gone (0.8.1)').toBeUndefined()
    expect(await v.find({ type: 'Text', text: /^Total chat cost$/ }), 'Total chat cost label').toBeDefined()

    expect(await v.find({ type: 'Text', text: /^\$0\.00$/ }), "chat cost from the chat's files").toBeDefined()
    expect(await v.find({ text: /^Total tokens$/ }), 'all the tokens, in place of the helpers alone (0.8.1)').toBeDefined()
    expect(await v.find({ text: /^Subagent tokens$/ }), 'no helpers-only tile').toBeUndefined()
    expect(statuses.every(t => t === undefined), 'no footer status line').toBe(true)

    const usage = { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 30000, cache_creation_input_tokens: 2000, model: 'claude-opus-5-5' }
    await $.turn.complete({ answer: 'Found it.', agentId: 'agent-a1', reason: 'answer', durationMs: 4000, isAborted: false, turnId: 't1', usage } as never)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^Finished · 1\s*$/ }), 'Finished heading with its count').toBeDefined()
    expect((await v.find({ key: 'head-finished' }))?.props.backgroundColor, 'Finished heading has no coloured box').toBeUndefined()
    expect((await v.find({ type: 'Text', text: /^Finished · 1\s*$/ }))?.props.color, 'Finished heading in subtle text').toBe('subtle')

    expect(hasRun(await textsOf(v as unknown as View), ['Total tokens', '0']), "the tile counts responses, not a turn's sum").toBe(true)
    expect(await v.find({ text: /34k tokens/ }), 'card tokens').toBeDefined()
    expect(statuses[statuses.length - 1], 'still no footer status').toBeUndefined()

    agents[1]!.status = 'completed'
    await clock.advance(2_100)
    expect(await v.find({ type: 'Text', text: /^Finished · 2\s*$/ }), 'both finished from the poll').toBeDefined()
    expect(await v.find({ key: 'head-running' }), 'running group gone').toBeUndefined()
    expect(statuses[statuses.length - 1], 'status cleared').toBeUndefined()
  })

  test(`running pets play four frames by CSS, finished ones stand still, two body colours (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Design the graphics', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })
    if (surface === 'terminal') {
      const tops = await v.findAll({ type: 'Text', text: /^ (▟█▙|▜█▛)$/ })
      expect(tops, 'two glyph pets').toHaveLength(2)
      expect(tops[0]!.props.color !== tops[1]!.props.color, 'pets in different colours').toBe(true)
      expect(await v.findAll({ type: 'Svg' }), 'no Svg on the terminal').toHaveLength(0)
      const before = tops[0]!.text
      await clock.advance(1_200)
      const after = (await v.findAll({ type: 'Text', text: /^ (▟█▙|▜█▛)$/ }))[0]!.text
      expect(after, 'the terminal pet is still text: no ticking').toBe(before)
      return
    }
    const pets = (await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt).startsWith('Claude crab'))
    expect(pets, 'two pets').toHaveLength(2)
    const a = String(pets[0]!.props.source)
    const b = String(pets[1]!.props.source)
    expect(a.startsWith('<svg'), 'an svg document').toBe(true)
    expect(a.includes('#dc2626'), 'first helper is red').toBe(true)
    expect(b.includes('#ea580c'), 'second helper is orange').toBe(true)
    expect(a.includes('#2b1d16') && b.includes('#2b1d16'), 'same eyes and outline').toBe(true)
    expect(a.length < 131072, 'under the Svg limit').toBe(true)
    expect(String(pets[0]!.props.alt), 'alt names the colour').toBe('Claude crab, red')
    expect(Number(pets[0]!.props.width) >= 48, 'a bigger pet').toBe(true)

    for (const [src, name] of [[a, 'crab0'], [b, 'crab1']] as const) {
      expect((src.match(/<g class="/g) ?? []).length, 'four frame groups').toBe(4)
      expect(src, 'an inline style').toContain('<style>')
      expect(src, 'keyframes named for the hue').toContain(`@keyframes ${name}-cycle`)
      expect(src, 'one frame at a time, no blending').toContain('step-end')
      expect(src, 'a 2.4 s cycle').toContain('2.4s')
      for (const delay of ['0.0s', '0.6s', '1.2s', '1.8s']) expect(src, `frame delayed ${delay}`).toContain(`animation-delay:${delay}`)
      expect(src, 'reduced motion keeps one frame').toContain('prefers-reduced-motion')
    }
    expect(a.includes('crab1') || b.includes('crab0'), 'class and keyframe names never clash between pets').toBe(false)

    const frames = new Set<string>()
    for (let i = 0; i < 4; i += 1) {
      frames.add(String((await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt).startsWith('Claude crab'))[0]!.props.source))
      await clock.advance(600)
    }
    expect(frames.size, 'the same source each time: nothing redraws for the animation').toBe(1)
    await $.agent.spawn({ tool_use_id: 's9', prompt: 'x', description: 'Another', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const again = (await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt) === 'Claude crab, red')[0]
    expect(String(again?.props.source), 'memoized per hue: a redraw passes the same string').toBe(a)

    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await clock.settle()
    const still = async () => String((await v.findAll({ type: 'Svg' })).find(p => String(p.props.alt).endsWith('red'))?.props.source)
    const first = await still()
    expect(first.includes('@keyframes') || first.includes('<style') || first.includes('<g'), 'a finished pet has no animation').toBe(false)
    expect(first.includes('#dc2626'), 'still red').toBe(true)
    await clock.advance(600)
    expect(await still(), 'a finished pet is still').toBe(first)
    await clock.advance(600)
    expect(await still(), 'still after another tick').toBe(first)
  })

  test(`a new helper never takes a running helper's colour (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, agents } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'One', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Two', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(agents, 'two spawned').toHaveLength(2)
    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })
    const colours = async () =>
      surface === 'terminal'
        ? (await v.findAll({ type: 'Text', text: /^ (▟█▙|▜█▛)$/ })).map(t => String(t.props.color))
        : (await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt).startsWith('Claude crab')).map(p => String(p.props.alt).replace('Claude crab, ', ''))
    const got = await colours()
    expect(new Set(got).size, 'two different colours').toBe(2)

    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await $.agent.spawn({ tool_use_id: 's3', prompt: 'x', description: 'Three', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const all = await colours()
    expect(all, 'three pets').toHaveLength(3)
    expect(new Set(all).size, 'three different colours').toBe(3)
    if (surface === 'desktop') expect(all, 'third is yellow').toContain('yellow')
  })

  test(`connector steps are named from the server or the tool names, never a raw id (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Check the tools', subagentType: 'general-purpose' } as never)
    await clock.settle()

    const kit = 'mcp__00000000-0000-0000-0000-0000000000c1__'
    const calls = [
      { tool: `${kit}list_landing_pages` },

      { tool: `${kit}list_posts` },
      { tool: 'mcp__00000000-0000-0000-0000-0000000000c2__list_spaces' },
      { tool: 'mcp__00000000-0000-0000-0000-0000000000c3__notion-search', query: 'roadmap' },
      { tool: 'mcp__plugin_demo_fireflies__fireflies_search', query: 'kickoff' },
      { tool: 'mcp__claude_ai_Slack__slack_search_public', query: 'launch' },
      { tool: 'mcp__00000000-0000-0000-0000-0000000000c5__do_something_new' },
    ]
    let n = 0
    for (const c of calls) await callTool({ ...c, tool_use_id: `c${(n += 1)}`, agentId: 'agent-a1' } as never)

    await clock.advance(5_000)

    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props(70) })
    await v.press({ key: 'steps-agent-a1' })
    for (const label of [
      /^Kit · list landing pages/,
      /^Kit · list posts/,
      /^Circle · list spaces/,
      /^Notion · search/,
      /^Fireflies · search/,
      /^Slack · search public/,
      /^Connector · do something new/,
    ]) {
      expect(await v.find({ text: label }), String(label)).toBeDefined()
    }
    expect(await v.find({ text: /00000000/ }), 'no raw server id').toBeUndefined()
  })

  test(`pressing a card's toggle shows its full step list (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Prep the video', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const calls = [
      { tool: 'Read', file_path: '/Users/user/vault/YouTube/videos/mods/pre-outline.md' },
      { tool: 'Bash', command: 'ls -la /tmp', description: 'List the temp folder' },
      { tool: 'mcp__00000000-0000-0000-0000-00000000000b__list_recent_files' },
      { tool: 'Skill', skill: 'video-prep' },
      { tool: 'WebFetch', url: 'https://docs.example.com/page', prompt: 'read' },
      { tool: 'Write', file_path: '/Users/user/vault/YouTube/videos/mods/research.md', content: 'x' },
    ]
    let n = 0
    for (const c of calls) await callTool({ ...c, tool_use_id: `c${(n += 1)}`, agentId: 'agent-a1' } as never)

    await clock.advance(5_000)

    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props(70) })
    expect(await v.find({ text: /Step 6 · Writing research\.md/ }), 'live line').toBeDefined()
    expect(await v.find({ text: /Opening docs\.example\.com/ }), 'no earlier steps under the live line (0.11.3)').toBeUndefined()
    expect(await v.find({ text: /List the temp folder/ }), 'none at all').toBeUndefined()
    expect(await v.find({ text: /pre-outline\.md/ }), 'collapsed hides older steps').toBeUndefined()
    expect((await v.find({ key: 'steps-agent-a1' }))?.text ?? '', 'toggle').toContain('All 6 steps')

    await v.press({ key: 'steps-agent-a1' })
    expect((await v.find({ key: 'steps-agent-a1' }))?.text ?? '', 'toggle open').toContain('Hide steps')
    expect(await v.find({ text: /^File read$/ }), 'kind tag').toBeDefined()
    expect(await v.find({ text: /^pre-outline\.md/ }), 'first step listed').toBeDefined()
    expect(await v.find({ text: /YouTube\/videos\/mods/ }), 'folder in dim text').toBeDefined()
    expect(await v.find({ text: /^List the temp folder/ }), 'command by its description').toBeDefined()
    expect(await v.find({ text: /^Google Drive · list recent files/ }), 'connector name and tool').toBeDefined()
    expect(await v.find({ text: /^video-prep/ }), 'skill name').toBeDefined()
    expect(await v.find({ text: /^docs\.example\.com/ }), 'web host').toBeDefined()
    expect(await v.find({ text: /^File write$/ }), 'write tag').toBeDefined()

    await v.press({ key: 'steps-agent-a1' })
    expect(await v.find({ text: /^File read$/ }), 'closed again').toBeUndefined()
  })

  test(`one line says what a helper does now, in plain words, and a finished card just "Done · N steps" (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Analyse the footage', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props(70) })
    const step = async (c: Record<string, unknown>, n: number) => {
      await callTool({ ...c, tool_use_id: `w${n}`, agentId: 'agent-a1' } as never)
      await clock.advance(5_000)
    }

    await step({ tool: 'Bash', command: 'cd "C:/Users/user/Documents/demo video" && ffprobe -v error clip.mp4' }, 1)
    expect(await v.find({ text: /Step 1 · ffprobe -v error clip\.mp4/ }), 'the folder change skipped').toBeDefined()
    expect(await v.find({ text: /cd "C:/ }), 'no "cd"').toBeUndefined()
    expect(await v.find({ text: /Step \d+ · Running/ }), 'no "Running" in front: the card already says it runs').toBeUndefined()

    await step({ tool: 'Bash', command: 'cd /tmp && python3 - <<\'EOF\'\nimport json\nprint(1)\nEOF' }, 2)
    expect(await v.find({ text: /Step 2 · Python script/ }), 'an inline script in words').toBeDefined()
    expect(await v.find({ text: /ffprobe/ }), 'the line moved on: the step before is gone').toBeUndefined()

    await step({ tool: 'PowerShell', command: 'Set-Location -Path "C:\\work"; Get-ChildItem *.mp4' }, 3)
    expect(await v.find({ text: /Step 3 · Get-ChildItem \*\.mp4/ }), 'PowerShell the same way').toBeDefined()

    await step({ tool: 'StructuredOutput', result: '{}' }, 4)
    expect(await v.find({ text: /Step 4 · Writing its answer/ }), 'StructuredOutput in words').toBeDefined()
    expect(await v.find({ text: /StructuredOutput/ }), 'not its tool name').toBeUndefined()

    await $.turn.complete({ answer: 'Done.', agentId: 'agent-a1', reason: 'answer', durationMs: 4000, isAborted: false, turnId: 't1' } as never)
    await clock.settle()
    expect(await v.find({ text: /^Done · 4 steps$/ }), 'finished: just the count').toBeDefined()
    expect(await v.find({ text: /Writing its answer|Get-ChildItem|Python script/ }), 'and no step under it').toBeUndefined()

    await v.press({ key: 'steps-agent-a1' })
    expect(await v.find({ text: /^ffprobe -v error clip\.mp4/ }), 'All steps: the real command').toBeDefined()
    expect(await v.find({ text: /^Python script/ }), 'All steps: the script').toBeDefined()
    expect(await v.find({ text: /^Get-ChildItem \*\.mp4/ }), 'All steps: PowerShell').toBeDefined()
    expect(await v.find({ text: /^Write its answer/ }), 'All steps: the answer').toBeDefined()
  })

  test(`an open step list keeps the crab beside the card's top, still hopping (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Analyse the footage', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props(70) })
    for (let n = 1; n <= 12; n += 1) {
      await callTool({ tool: 'Bash', command: `ls a${n}x`, tool_use_id: `w${n}`, agentId: 'agent-a1' } as never)
      await clock.advance(5_000)
    }
    await v.press({ key: 'steps-agent-a1' })
    expect(await v.find({ key: 'list-agent-a1' }), 'the list is open').toBeDefined()

    const head = JSON.stringify((await v.find({ key: 'cardhead-agent-a1' }))?.children ?? [])
    expect(head, 'the crab is in the top part').toContain(surface === 'desktop' ? 'Claude crab' : '▟█▙')
    expect(head, 'the list is not in the crab\'s row').not.toContain('ls a1x')
    if (surface === 'desktop') {
      const crab = (await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt).startsWith('Claude crab'))
      expect(crab, 'one crab').toHaveLength(1)
      expect(String(crab[0]!.props.source), 'still hopping').toContain('@keyframes')
    }
  })

  test(`switches.json false: the pane draws nothing of its own (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { opened, closed, clock, mtimes } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })
    expect(await v.find({ text: /Build the landing page/ }), 'drawn while on').toBeDefined()

    files['*/.claude/mods/switches.json'] = JSON.stringify({ 'side-panel': false })
    await clock.advance(3_100)
    expect(closed, 'pane closed').toContain('helpers')
    expect(await v.find({ text: /Build the landing page/ }), 'no card').toBeUndefined()
    expect(await v.find({ text: /helper/i }), 'nothing of its own').toBeUndefined()
    const r = await $.command.run({ command: 'side-panel', args: '' } as never)
    expect(String((r as { text?: string }).text), 'command says off').toContain('Side Panel is off')

    const before = opened.length
    const request = '*/.claude/mods/.open-side-panel-sess1'
    files[request] = ''
    mtimes[request] = 2_000_000
    await clock.advance(3_100)
    expect(opened.length, 'no open while off').toBe(before)
    files['*/.claude/mods/switches.json'] = '{}'
    await clock.advance(3_100)
    expect(opened.length, 'the request made while off stays used up').toBe(before)
    mtimes[request] = 2_000_100
    await clock.advance(3_100)
    expect(opened.length, 'a newer request is answered').toBe(before + 1)
    await clock.advance(3_100)
    expect(opened.length, 'the same request opens it once').toBe(before + 1)
    expect(request in files, 'the request file is left in place').toBe(true)
  })

  test(`a running card's bar glides a short clay segment by CSS; done is solid clay, failed solid red (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Run the checks', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })
    if (surface === 'desktop') {
      const bars = (await v.findAll({ type: 'Svg' })).filter(b => b.props.alt === 'Working')
      expect(bars, 'one bar for each running card').toHaveLength(2)
      const w = Number(bars[0]!.props.width)
      expect(bars[0]!.props.height, 'thin: 6 px').toBe(6)
      const src = String(bars[0]!.props.source)
      expect(src, 'the grey track, the same as the plan bar').toContain(`<rect width="${w}" height="6" rx="3" fill="rgba(128,128,128,0.25)"/>`)
      expect(src, 'no full-width fill: a helper has no known share').not.toContain(`<rect width="${w}" height="6" rx="3" fill="#E76624"`)
      expect(src, 'a short solid clay segment').toMatch(/<rect class="gl\d+" width="\d+" height="6" rx="3" fill="#E76624"\/>/)
      const seg = Number(/class="gl\d+" width="(\d+)"/.exec(src)![1])
      expect(Math.abs(seg / w - 0.3) < 0.02, `about 30% of the width, got ${seg} of ${w}`).toBe(true)
      expect(src, 'it glides by CSS keyframes').toContain('@keyframes')
      expect(src, 'ease-in-out, 1.8 s a pass').toContain('ease-in-out')
      expect(src).toContain('1.8s')
      expect(src, 'from off the left edge to off the right').toContain(`translateX(-${seg}px)`)
      expect(src).toContain(`translateX(${w}px)`)
      expect(src, 'clipped to the track').toContain('<clipPath')
      expect(src, 'clip-path on the segment').toContain('clip-path="url(#')
      for (const gone of ['fill-opacity', 'opacity=', 'Gradient', 'sparkle'])
        expect(src.includes(gone), `no ${gone}: no dim or see-through clay`).toBe(false)
      expect(String(bars[1]!.props.source), 'every running card has the same string: memoized').toBe(src)

      await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
      await $.turn.complete({ answer: 'x', agentId: 'agent-a2', reason: 'error', durationMs: 1, isAborted: false, turnId: 't2' } as never)
      await clock.settle()
      const done = String((await v.findAll({ type: 'Svg' })).find(b => b.props.alt === 'Done')?.props.source)
      expect(done, 'full-width solid clay').toContain(`<rect width="${w}" height="6" rx="3" fill="#E76624"/>`)
      const failed = String((await v.findAll({ type: 'Svg' })).find(b => b.props.alt === 'Stopped')?.props.source)
      expect(failed, 'full-width red').toContain(`<rect width="${w}" height="6" rx="3" fill="#D9534F"/>`)
      for (const still of [done, failed])
        for (const gone of ['@keyframes', '<style', '<clipPath', 'class=', 'fill-opacity'])
          expect(still.includes(gone), `no ${gone} in a finished bar`).toBe(false)
    } else {

      const runs = await v.findAll({ type: 'Text', text: /^━+$/ })
      const clay = runs.filter(t => t.props.color === 'claude')
      const grey = runs.filter(t => t.props.color === 'subtle')
      expect(clay.length >= 2, 'a clay segment on each running card').toBe(true)
      expect(grey.length >= 4, 'grey track either side of it').toBe(true)
      const seg = clay[0]!.text.length
      const both = grey[0]!.text.length + grey[1]!.text.length
      expect(seg < both, 'the segment is shorter than the track around it').toBe(true)
      expect(await v.find({ text: /[░▓]/ }), 'no shaded blocks').toBeUndefined()
      await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
      await clock.settle()
      expect((await v.findAll({ type: 'Text', text: /^━{20,}$/ })).some(t => t.props.color === 'claude'), 'done: one full clay bar').toBe(true)
    }

    const kind = surface === 'desktop' ? 'Svg' : 'Text'
    const before = JSON.stringify(await v.findAll({ type: kind, text: surface === 'desktop' ? undefined : /^━+$/ }))
    await clock.advance(3_000)
    expect(JSON.stringify(await v.findAll({ type: kind, text: surface === 'desktop' ? undefined : /^━+$/ })), 'the bars are the same drawing').toBe(before)
  })

  test(`no timer drives an animation, and every Button stays identical between redraws (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, writes } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await callTool({ tool: 'mcp__side-panel__plan', tool_use_id: 'p1', title: 'Make the deck', steps: steps4(1, true) })
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const pane = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })
    await clock.settle()
    const paneButtons = await buttonsOf(pane)
    expect(JSON.parse(paneButtons).length >= 2, 'the pane has Buttons').toBe(true)

    writes.length = 0
    await clock.advance(10_000)

    expect(writes, `no write in 10 s, got ${writes.join(',')}`).toHaveLength(0)
    expect(await buttonsOf(pane), 'the pane Buttons are identical after the ticks').toBe(paneButtons)
  })

  test(`hidden, it does not open by itself; cleared, Show opens it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = { '*/.claude/mods/switches.json': JSON.stringify({ 'side-panel:hidden': true }) }
    const { opened, clock, mtimes } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(opened, 'no auto open while hidden').not.toContain('helpers')

    files['*/.claude/mods/switches.json'] = '{}'
    files['*/.claude/mods/.open-side-panel-sess1'] = ''
    mtimes['*/.claude/mods/.open-side-panel-sess1'] = 2_000_000
    await clock.advance(3_100)
    expect(opened, 'Show opens the pane').toContain('helpers')
    const v = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })
    expect(await v.find({ text: /Build the landing page/ }), 'the card draws').toBeDefined()
  })

  test(`every helper that starts opens the pane, not only the first of a round (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { opened, clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()

    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Check the links', subagentType: 'Explore' } as never)
    await clock.settle()
    expect(opened, 'one open per helper').toEqual(['helpers', 'helpers'])
  })

  test(`a chat too narrow for an unasked pane: the refusal is logged, and the user's next prompt opens it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { opened, clock, pane, seen } = rig(on, files)

    seen.intro = true
    pane.placed = false
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await callTool({ tool: 'mcp__side-panel__plan', tool_use_id: 'p1', title: 'Make the deck', steps: steps4(1, true) })
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(opened, 'tried by itself').toEqual(['helpers'])
    const logFile = Object.keys(files).find(k => slash(k).endsWith('/.claude/mods-logs/side-panel.log')) ?? ''
    expect(files[logFile] ?? '', 'the refusal is logged').toContain('not placed: opened unasked under 144 columns')

    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Check the links', subagentType: 'Explore' } as never)
    await clock.settle()
    expect(opened, 'tried again for the second helper').toEqual(['helpers', 'helpers'])
    pane.placed = true
    await $.prompt.submit({ text: 'how is it going?', asUser: true } as never)
    await clock.settle()
    expect(opened, "the user's next prompt opens it").toHaveLength(3)
  })

  test(`a user prompt asking for helpers opens the pane before one starts (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { opened, clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.prompt.submit({ text: 'Launch 3 agents to speed this up', asUser: true } as never)
    await clock.settle()
    expect(opened, "the user's ask opens it").toEqual(['helpers'])
  })

  test(`a later prompt that asks for no helpers opens nothing (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { opened, clock, seen } = rig(on, {})

    seen.intro = true
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.prompt.submit({ text: 'Fix the typo in the title', asUser: true } as never)
    await clock.settle()
    expect(opened, 'no ask: no open').toEqual([])
  })

  test(`hidden, a prompt asking for helpers opens nothing (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = { '*/.claude/mods/switches.json': JSON.stringify({ 'side-panel:hidden': true }) }
    const { opened, clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.prompt.submit({ text: 'launch two more agents', asUser: true } as never)
    await clock.settle()
    expect(opened, 'hidden: no open').toEqual([])
  })

  test(`step-driven redraws are drawn at most once every 5 s; a helper starting or finishing draws at once (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const { clock, writes } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    const drawn = () => writes.filter(k => k === 'helpers').length
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(drawn(), 'a helper starting draws at once').toBe(1)
    const pane = await $.ui.mount({ plugin: 'side-panel', surface, component: 'Pane', requestId: 'helpers', props: props() })

    for (let i = 1; i <= 10; i += 1) {
      await callTool({ tool: 'Read', tool_use_id: `r${i}`, file_path: `/Users/user/vault/note-${i}.md`, agentId: 'agent-a1' } as never)
      await clock.advance(100)
    }
    expect(drawn(), 'step changes wait for the 5 s').toBe(1)
    expect(await v_find(pane, /Step 10/), 'the card does not show them yet').toBeUndefined()
    await clock.advance(4_200)
    expect(drawn(), 'drawn together, once').toBe(2)
    expect(await v_find(pane, /Step 10 · Reading note-10\.md/), 'now it shows all ten').toBeDefined()

    await callTool({ tool: 'Read', tool_use_id: 'r11', file_path: '/Users/user/vault/note-11.md', agentId: 'agent-a1' } as never)
    await clock.advance(2_000)
    expect(drawn(), 'still waiting').toBe(2)
    await clock.advance(3_100)
    expect(drawn(), 'then drawn').toBe(3)

    await callTool({ tool: 'Read', tool_use_id: 'r12', file_path: '/Users/user/vault/note-12.md', agentId: 'agent-a1' } as never)
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await clock.settle()
    expect(drawn(), 'finishing draws at once').toBe(4)
    expect(await v_find(pane, /Done · 12 steps/), 'with every step counted').toBeDefined()
  })

}

test('the tools sit in front, no plan tool beside the app\'s task list, and no plan nudge', { timeoutMs: 30000 }, async ($, on) => {
  specs = []
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const named = specs as { name?: string; isDeferred?: boolean }[]
  expect(named.length, 'tools registered').toBeGreaterThan(0)
  expect(named.every(s => s.isDeferred === false), 'none behind ToolSearch').toBe(true)
  expect(named.map(s => s.name), 'no plan tool').not.toContain('plan')

  const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown; context?: string[] }>
  const first = await callTool({ tool: 'Bash', tool_use_id: 'b1', command: 'ls' })
  expect(first.context ?? [], 'no plan yet: still no nudge').toHaveLength(0)
  const second = await callTool({ tool: 'Bash', tool_use_id: 'b2', command: 'ls' })
  expect(second.context ?? [], 'nor later').toHaveLength(0)

  await callTool({ tool: 'mcp__side-panel__plan', tool_use_id: 'p1', steps: steps4(0, true) })
  const after = await callTool({ tool: 'Read', tool_use_id: 'r1', file_path: '/x' })
  expect(after.context ?? [], 'plan made: quiet').toHaveLength(0)
  expect(planFile(files), 'plan file written').toBeDefined()
})

test('finish time: a subagent never starts a question, and nothing is asked after the plan is done', { timeoutMs: 60000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock, asks, brain } = rig(on, files)
  brain.answer = () => says('2 5')
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await appPlan(callTool, 1, { items: itemsOf(3, 0, true), scope: 'first_task', agentId: 'agent-x' })
  await callTool({ tool: 'TodoWrite', tool_use_id: 't1', agentId: 'agent-x', todos: [{ content: 'Own step', status: 'pending', activeForm: 'Doing' }] })
  await clock.advance(20_000)
  expect(asks.length, 'a subagent list makes no question').toBe(0)
  expect(planFile(files), 'and no plan').toBeUndefined()

  await appPlan(callTool, 2, { items: itemsOf(2, 2, false), scope: 'first_task' })
  await clock.advance(20_000)
  expect(asks.length, 'a finished plan makes no question').toBe(0)
})

test('finish time: once the main turn ends, a step left in progress asks no more', { timeoutMs: 60000 }, async ($, on) => {
  const { clock, asks, brain } = rig(on, {})
  brain.answer = () => says('2 5')
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await appPlan(callTool, 1, { items: itemsOf(3, 0, true), scope: 'first_task' })
  await clock.advance(5_000)
  await $.turn.complete({ answer: 'Waiting for you.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
  const idle = asks.length
  await clock.advance(60 * 60_000)
  expect(asks.length, 'no question in an idle hour').toBe(idle)
})

type Cat = { name: string; tokens: number; color: string; kind: 'used' | 'free' | 'buffer' | 'deferred'; isDeferred: boolean }
const cat = (name: string, tokens: number, color: string, kind: Cat['kind']): Cat => ({ name, tokens, color, kind, isDeferred: kind === 'deferred' })
const tool = (name: string, serverName: string) => ({ name, serverName, tokens: 300, isLoaded: false })

const breakdownOf = (over: Record<string, unknown> = {}) => ({
  categories: [
    cat('Messages', 60_800, 'permission', 'used'),
    cat('System tools', 22_300, 'claude', 'used'),
    cat('MCP tools', 16_100, 'suggestion', 'used'),
    cat('Skills', 10_000, 'inactive', 'used'),
    cat('System prompt', 8_700, 'inactive', 'used'),
    cat('Memory files', 7_200, 'inactive', 'used'),
    cat('MCP server instructions', 4_500, 'inactive', 'used'),
    cat('Since last update', 74_000, 'inactive', 'used'),
    cat('Free space', 163_300, 'promptBorder', 'free'),
    cat('Autocompact buffer', 33_100, 'inactive', 'buffer'),
    cat('MCP tools (deferred)', 346_600, 'inactive', 'deferred'),
    cat('System tools (deferred)', 25_000, 'inactive', 'deferred'),
  ],
  totalTokens: 203_600,
  maxTokens: 400_000,
  rawMaxTokens: 400_000,
  autocompactSource: 'settings',
  percentage: 51,
  gridRows: [],
  model: 'claude-opus-5-5',
  memoryFiles: [
    { path: 'C:\\Users\\user\\.claude\\CLAUDE.md', type: 'User', tokens: 4_000 },
    { path: '/Users/user/vault/rules.md', type: 'Project', tokens: 3_200 },
  ],
  mcpTools: [
    tool('mcp__claude_ai_Gmail__search_threads', 'claude.ai Gmail'),
    tool('mcp__claude_ai_Gmail__create_draft', 'claude.ai Gmail'),
    tool('mcp__linear__list_issues', 'linear'),
  ],
  agents: [],
  autoCompactThreshold: 366_900,
  isAutoCompactEnabled: true,
  apiUsage: null,
  ...over,
})

const breakdownTo = (total: number, over: Record<string, unknown> = {}) => {
  const base = breakdownOf().categories
  const others = base.filter(c => c.kind === 'used' && c.name !== 'Messages' && c.name !== 'Since last update').reduce((n, c) => n + c.tokens, 0)
  const categories = base
    .filter(c => c.name !== 'Since last update')
    .map(c => (c.name === 'Messages' ? { ...c, tokens: total - others } : c.kind === 'free' ? { ...c, tokens: 400_000 - total - 33_100 } : c))
  return breakdownOf({ categories, totalTokens: total, percentage: Math.round((total / 400_000) * 100), ...over })
}

async function firstLook($: unknown, clock: { advance: (ms: number) => Promise<unknown>; settle: () => Promise<unknown> }, surface: string) {
  await clock.advance(6_000)
  await ($ as { session: { attach: (e: object) => Promise<unknown> } }).session.attach({ surface, clientId: `${surface}:default` })
  await clock.settle()
}

const countsOf = (usage: { calls: (string | null)[] }) => usage.calls.filter((c): c is string => c !== null)
const asksFor = (usage: { calls: (string | null)[] }) => countsOf(usage).length

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the Context card: rows as /context lists them, the bar, the deferred rows and the time to auto-compact (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()

    expect(await v.find({ type: 'Text', text: /^Context$/ }), 'bold title').toBeDefined()
    expect((await v.find({ type: 'Text', text: /^Context$/ }))?.props.bold, 'bold title').toBe(true)
    expect(await v.find({ type: 'Text', text: /^51% used$/ }), 'percent used').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^203\.6k \/ 400k$/ }), 'used over the window').toBeDefined()
    expect((await v.find({ type: 'Text', text: /^203\.6k \/ 400k$/ }))?.props.color, 'the window in dimmer text').toBe('subtle')

    const rows: [string, string, string][] = [
      ['Messages', '60.8k', '15.2%'],
      ['System tools', '22.3k', '5.6%'],
      ['MCP tools', '16.1k', '4.0%'],
      ['Skills', '10k', '2.5%'],
      ['System prompt', '8.7k', '2.2%'],
      ['Memory files', '7.2k', '1.8%'],
      ['MCP server instructions', '4.5k', '1.1%'],
      ['Since last update', '74k', '18.5%'],
      ['Autocompact buffer', '33.1k', '8.3%'],
      ['Free space', '163.3k', '40.8%'],
    ]
    const texts = await textsOf(v)
    for (const [label, tokens, pct] of rows) expect(hasRun(texts, [label, tokens, pct]), `${label} ${tokens} ${pct}`).toBe(true)

    const dash = surface === 'desktop' ? [] : ['–']
    expect(hasRun(texts, ['MCP tools (deferred)', '346.6k', ...dash]), 'MCP tools (deferred)').toBe(true)
    expect(hasRun(texts, ['System tools (deferred)', '25k', ...dash]), 'System tools (deferred)').toBe(true)
    if (surface === 'desktop') expect((await v.findAll({ type: 'Svg' })).filter(d => d.props.alt === '–'), 'two dashes').toHaveLength(2)

    expect((await v.find({ type: 'Text', text: /^Messages$/ }))?.props.color, 'dim label').toBe('subtle')
    expect((await v.find({ type: 'Text', text: /^Messages$/ }))?.props.size, 'smaller text').toBe('footnote')

    const says = await paneSays(v)
    const order = ['Messages', 'System tools', 'Since last update', 'Autocompact buffer', 'Free space', 'MCP tools (deferred)', 'System tools (deferred)'].map(l => says.indexOf(l))
    expect(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1]!)), `rows in the rail's order, got ${order.join(',')}`).toBe(true)
    expect(await v.find({ key: 'ctx-deferred' }), 'the deferred rows sit in a group of their own').toBeDefined()

    expect(await v.find({ type: 'Text', text: /^160k until auto-compact$/ }), 'time to auto-compact').toBeDefined()
    expect(await v.find({ key: 'compact' }), 'the Compact session button').toBeDefined()
    expect((await v.find({ key: 'compact' }))?.props.label, 'its label').toBe('Compact session')

    expect(await paneSays(v), 'just read: no age line').not.toContain('Last updated')

    if (surface === 'desktop') {

      const bar = (await v.findAll({ type: 'Svg' })).find(s => s.props.alt === 'Context 51% used')
      expect(bar, 'the bar').toBeDefined()
      const src = String(bar!.props.source)

      expect((src.match(/<rect x="/g) ?? []).length, 'Messages, System tools, MCP tools, the greys, Since last update, the buffer').toBe(6)
      for (const colour of ['#338CED', '#E76624', '#00A888', '#959595', 'rgba(128,128,128,0.67)']) expect(src, `bar colour ${colour}`).toContain(colour)
      expect(src, 'a rounded bar, clipped').toContain('clip-path')
      expect(src, 'Messages is 15.2% of the window: 53 of 351 px, less the gap').toContain('x="0" width="52.2"')
      expect(Number(bar!.props.height), '4 px, as the app').toBe(4)

      const all = await v.findAll({ type: 'Svg' })
      const sq = (label: string) => String(all.find(s => s.props.alt === label)?.props.source)
      expect(sq('Messages'), 'Messages is blue').toContain('#338CED')
      expect(sq('System tools'), 'System tools is orange').toContain('#E76624')
      expect(sq('MCP tools'), 'MCP tools is teal').toContain('#00A888')
      expect(sq('Skills'), 'the rest are grey').toContain('#959595')
      expect(sq('Autocompact buffer'), 'the buffer is darker').toContain('rgba(128,128,128,0.67)')
      expect(sq('Free space'), 'free space is the track grey').toContain('rgba(128,128,128,0.175)')
      expect(sq('Messages').length < 400, 'a square is a tiny drawing').toBe(true)
    } else {

      expect(await v.findAll({ type: 'Svg' }), 'no Svg on the terminal').toHaveLength(0)
      const squares = await v.findAll({ type: 'Text', text: /^■$/ })
      expect(squares, 'one square a row').toHaveLength(12)
      const colours = squares.map(s => String(s.props.color))
      for (const key of ['permission', 'claude', 'suggestion', 'promptBorder']) expect(colours, `theme colour ${key}`).toContain(key)

      const bar = (await v.findAll({ type: 'Text', text: /^━+$/ })).filter(b => b.props.wrap === undefined)
      const barColours = bar.map(b => String(b.props.color))
      for (const key of ['permission', 'claude', 'suggestion', 'subtle']) expect(barColours, `bar glyphs in ${key}`).toContain(key)
      expect(bar.map(b => b.text.length).reduce((n, m) => n + m, 0), 'the bar spans the card').toBe(56)
    }
  })

  test(`the Context card without a threshold leaves out the time to auto-compact, and without data says so (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage, writes } = rig(on, {})

    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await paneSays(v), 'no figures yet').toContain('No context figures yet')
    expect(await v.find({ key: 'compact' }), 'Compact session is still there').toBeDefined()
    expect(await paneSays(v), 'no connectors').toContain('No connector used yet in this chat.')

    writes.length = 0
    await clock.advance(3 * 60_000)
    expect(writes.filter(k => k === 'rail' || k === 'age'), 'no rail or age write').toHaveLength(0)
    expect(countsOf(usage), 'read when the pane first drew: the estimate, then one exact count, never again on a redraw').toEqual(['summary', 'full'])

    usage.breakdown = breakdownOf({ autoCompactThreshold: undefined, isAutoCompactEnabled: false })
    await firstLook($, clock, surface)
    expect(await v.find({ type: 'Text', text: /^51% used$/ }), 'the figures arrive').toBeDefined()
    expect(await paneSays(v), 'no time to auto-compact').not.toContain('until auto-compact')
    expect(await v.find({ key: 'compact' }), 'the button stays').toBeDefined()
  })

  test(`the rows go biggest first with "Since last update" after them, whatever order the engine gives (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})

    usage.breakdown = breakdownOf({
      categories: [
        cat('System prompt', 9_300, 'inactive', 'used'),
        cat('System tools', 36_200, 'claude', 'used'),
        cat('MCP tools', 20_200, 'suggestion', 'used'),
        cat('MCP server instructions', 4_200, 'inactive', 'used'),
        cat('Memory files', 6_100, 'inactive', 'used'),
        cat('Since last update', 50_000, 'inactive', 'used'),
        cat('Skills', 10_000, 'inactive', 'used'),
        cat('Messages', 6_200, 'permission', 'used'),
        cat('Free space', 274_900, 'promptBorder', 'free'),
        cat('Autocompact buffer', 33_000, 'inactive', 'buffer'),
      ],
    })
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    const texts = await textsOf(v)
    const want = ['System tools', 'MCP tools', 'Skills', 'System prompt', 'Messages', 'Memory files', 'MCP server instructions', 'Since last update', 'Autocompact buffer', 'Free space']
    const at = want.map(l => texts.indexOf(l))
    expect(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1]!)), `biggest first, got ${at.join(',')}`).toBe(true)
  })

  test(`the auto-compact row always shows, even under half the window, and says "soon" at the end (0.38.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})

    usage.breakdown = breakdownTo(92_100)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^23% used$/ }), 'the figures are in').toBeDefined()

    expect(await v.find({ key: 'compact' }), 'under half: Compact session is there').toBeDefined()
    expect((await v.find({ key: 'compact' }))?.props.label, 'under half: its label').toBe('Compact session')
    expect(await v.find({ type: 'Text', text: /^270k until auto-compact$/ }), 'under half: time to auto-compact is there').toBeDefined()

    usage.breakdown = breakdownTo(365_000)
    await firstLook($, clock, surface)
    expect(await v.find({ key: 'compact' }), 'near the end: the button').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^Auto-compacts soon$/ }), 'near the end: soon').toBeDefined()

    const reread = async () => {
      await clock.advance(6_000)
      await v.press({ key: 'group-sec-context' })
      await v.press({ key: 'group-sec-context' })
      await clock.settle()
    }

    usage.breakdown = breakdownTo(340_000)
    await reread()
    expect(await v.find({ type: 'Text', text: /^Auto-compacts soon$/ }), '26.9k left: soon').toBeDefined()

    usage.breakdown = breakdownTo(330_000, { autoCompactThreshold: 360_000 })
    await reread()
    expect(await v.find({ type: 'Text', text: /^30k until auto-compact$/ }), '30k left: the time').toBeDefined()

    usage.breakdown = breakdownTo(330_000, { autoCompactThreshold: undefined })
    await reread()
    expect(await v.find({ type: 'Text', text: /^36k until auto-compact$/ }), 'no threshold: the window less the buffer, cut to two figures').toBeDefined()

    usage.breakdown = breakdownTo(330_000, { autoCompactThreshold: 400_000 })
    await reread()
    expect(await v.find({ type: 'Text', text: /^36k until auto-compact$/ }), 'a threshold not under the window: the buffer').toBeDefined()
  })

  test(`the MCP tools and Memory files rows expand to their names, and only when the data gave the lists (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect((await v.find({ key: 'exp-row-mcp' }))?.text ?? '', 'MCP tools with its count').toMatch(/MCP tools.*3/)
    expect((await v.find({ key: 'exp-row-memory' }))?.text ?? '', 'Memory files with its count').toMatch(/Memory files.*2/)

    const arrows = async (alt: string) => (await v.findAll({ type: 'Svg' })).filter(a => a.props.alt === alt).length
    if (surface === 'desktop') expect(await arrows('Closed'), 'closed: two arrows').toBe(2)
    else expect((await v.find({ key: 'exp-row-mcp' }))?.text ?? '', 'closed: the arrow, in the column of the squares').toContain('›')
    expect(await v.find({ text: /^search_threads/ }), 'names hidden').toBeUndefined()

    await v.press({ key: 'exp-mcp' })
    if (surface === 'desktop') expect(await arrows('Open'), 'open: the arrow turns').toBe(1)
    else expect((await v.find({ key: 'exp-row-mcp' }))?.text ?? '', 'open: the arrow turns').toContain('▾')
    expect(await v.find({ text: /^search_threads\s+Gmail$/ }), 'a tool and its connector').toBeDefined()
    expect(await v.find({ text: /^create_draft/ }), 'every tool').toBeDefined()
    expect(await v.find({ text: /^list_issues\s+Linear$/ }), 'another connector').toBeDefined()
    await v.press({ key: 'exp-mcp' })
    expect(await v.find({ text: /^search_threads/ }), 'closed again').toBeUndefined()

    await v.press({ key: 'exp-memory' })
    expect(await v.find({ text: /^CLAUDE\.md\s+User$/ }), 'a memory file and where it came from').toBeDefined()
    expect(await v.find({ text: /^rules\.md\s+Project$/ }), 'the other').toBeDefined()

    usage.breakdown = breakdownOf({ mcpTools: [], memoryFiles: [] })
    await firstLook($, clock, surface)
    expect(await v.find({ key: 'exp-mcp' }), 'no MCP tools row without a list').toBeUndefined()
    expect(await v.find({ key: 'exp-memory' }), 'no Memory files row without a list').toBeUndefined()
  })

  test(`the figures are read when the pane first draws and again only when out of date, as the app's card: never on a timer, a user message, a request or a plain turn's end (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})

    const grown = { input_tokens: 2, output_tokens: 3, cache_read_input_tokens: 240_398, cache_creation_input_tokens: 0 }
    on('turn.step', async function* ($, e) {
      const { turnId, index } = e as { turnId: string; index: number }
      return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'end_turn', usage: grown } as never
    })
    on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    expect(asksFor(usage), 'nothing is read before the pane draws').toBe(0)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(countsOf(usage), 'the first draw: the estimate at once, then the exact count as the rail').toEqual(['summary', 'full'])

    await v.press({ key: 'group-sec-env' })
    await v.press({ key: 'group-sec-env' })
    await clock.advance(10 * 60_000)
    expect(asksFor(usage), 'no read on a redraw or on a timer').toBe(2)

    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await clock.settle()

    usage.breakdown = breakdownTo(240_400)
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(asksFor(usage), 'a helper turn and a plain turn end read nothing').toBe(2)

    await $.prompt.submit({ text: 'and the title too', asUser: true } as never)
    await clock.settle()
    let index = 0
    const step = async (agentId?: string, model = 'claude-opus-5-5') => {
      index += 1
      const st = $.turn.step({ turnId: 'm2', index, model, messageCount: 2, ...(agentId ? { agentId } : {}) } as never)
      for await (const chunk of st) void chunk
      await clock.settle()
    }
    await step('agent-a1')
    expect(asksFor(usage), "a user message and a helper's request read nothing").toBe(2)

    await step()
    expect(countsOf(usage).slice(2), 'a main response, rows over a minute old: read, exactly').toEqual(['full'])
    expect(await v.find({ type: 'Text', text: /^60% used$/ }), 'the new figures').toBeDefined()

    await step()
    await step('agent-a1')
    expect(asksFor(usage), 'responses within a minute of a reading read nothing').toBe(3)

    await firstLook($, clock, surface)
    expect(asksFor(usage), 'not while the turn runs').toBe(3)
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm2' } as never)
    await clock.settle()
    expect(countsOf(usage).slice(3), 'read at the turn end, exactly').toEqual(['full'])

    await firstLook($, clock, surface)
    await v.press({ key: 'group-sec-context' })
    await clock.settle()
    await $.prompt.submit({ text: 'next', asUser: true } as never)
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm3' } as never)
    await clock.settle()
    expect(asksFor(usage), 'coming back and a plain turn end read nothing').toBe(4)

    await $.prompt.submit({ text: 'with sonnet', asUser: true } as never)
    await step(undefined, 'claude-sonnet-5-5')
    expect(asksFor(usage), 'not mid-turn').toBe(4)
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm4' } as never)
    await clock.settle()
    expect(countsOf(usage).slice(4), 'another model: read at the turn end').toEqual(['full'])

    await $.session.measure({ context: { tokens: 241_600, window: 400_000, percent: 60 }, rateLimits: [], changed: ['context'] } as never)
    await clock.settle()
    await $.session.measure({ context: { window: 400_000 }, rateLimits: [], changed: ['context'] } as never)
    await clock.settle()
    expect(countsOf(usage).slice(5), 'a compaction: read again').toEqual(['full'])
  })

  test(`opening the Context card reads its rows again, as the app's card, never twice within 5 s; read mid-turn, once more at the turn's end (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(countsOf(usage), 'the first draw').toEqual(['summary', 'full'])

    await v.press({ key: 'group-sec-context' })
    await v.press({ key: 'group-sec-context' })
    await clock.settle()
    expect(asksFor(usage), 'not within 5 s').toBe(2)

    await clock.advance(6_000)
    await v.press({ key: 'group-sec-context' })
    await clock.settle()
    expect(asksFor(usage), 'folding reads nothing').toBe(2)
    await v.press({ key: 'group-sec-context' })
    await clock.settle()
    expect(countsOf(usage).slice(2), 'opening reads again').toEqual(['full'])

    await $.prompt.submit({ text: 'next', asUser: true } as never)
    await clock.settle()
    await clock.advance(6_000)
    await v.press({ key: 'group-sec-context' })
    await v.press({ key: 'group-sec-context' })
    await clock.settle()
    expect(countsOf(usage).slice(3), 'read mid-turn').toEqual(['full'])
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(countsOf(usage).slice(4), 'once more at the end of that turn').toEqual(['full'])
  })

  test(`a reading taken during a turn is read once more when the turn ends, as the app's card; the turns after it read nothing (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)

    await $.prompt.submit({ text: 'list the files with a subagent', asUser: true } as never)
    await clock.settle()
    const v = await mountPane($, surface)
    await clock.settle()
    expect(countsOf(usage), 'the first draw').toEqual(['summary', 'full'])

    expect(await paneSays(v), 'taken mid-turn, the turn running: the line').toContain('Last updated just now. Refreshes when this turn ends.')

    usage.breakdown = breakdownTo(240_400)
    await $.turn.complete({ answer: 'Started.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(countsOf(usage).slice(2), 'the turn it was read in ends: read once more').toEqual(['full'])
    expect(await v.find({ type: 'Text', text: /^60% used$/ }), 'the new figures').toBeDefined()

    expect(await paneSays(v), 'read again after the turn: no line').not.toContain('Last updated')

    await $.prompt.submit({ text: '<task-notification>done</task-notification>', origin: { kind: 'task-notification' } } as never)
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm2' } as never)
    await clock.settle()
    await $.prompt.submit({ text: 'thanks', asUser: true } as never)
    await $.turn.complete({ answer: 'OK.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm3' } as never)
    await clock.settle()
    expect(asksFor(usage), 'nothing after').toBe(3)
  })

  test(`opened by itself, the pane has Environment folded and Context and Connectors open; the user's folds hold while it is on screen (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage, opened } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.prompt.submit({ text: 'Fix the typo in the title', asUser: true } as never)
    await clock.settle()
    expect(opened, "the user's first prompt opens it").toEqual(['helpers'])
    const v = await mountPane($, surface)
    await clock.settle()
    const arrow = async (k: string) => (await v.find({ key: `group-sec-${k}` }))?.text ?? ''
    expect(await arrow('env'), 'Environment folded').toContain('▸')
    expect(await arrow('context'), 'Context open').toContain('▾')
    expect(await arrow('connectors'), 'Connectors open (0.8.0)').toContain('▾')
    expect(await v.find({ text: /^Messages$/ }), 'the Context rows show').toBeDefined()

    await v.press({ key: 'group-sec-env' })
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    expect(await arrow('env'), "the user's unfold holds").toContain('▾')

    await v.press({ key: 'group-sec-context' })
    await $.command.run({ command: 'side-panel', args: '' } as never)
    await clock.settle()
    expect(await arrow('context'), "the user's fold holds").toContain('▸')
  })

  test(`an exact count that fails shows the estimate, is logged once, and is not asked again until the turn ends (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock, usage } = rig(on, files)
    usage.breakdown = breakdownOf()
    usage.failFull = true
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^51% used$/ }), 'the estimate shows').toBeDefined()
    await v.press({ key: 'group-sec-env' })
    await v.press({ key: 'group-sec-env' })
    await clock.advance(5 * 60_000)
    expect(countsOf(usage), 'the estimate, the failed count, the estimate again; no retry on a redraw or a timer').toEqual(['summary', 'full', 'summary'])

    await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(countsOf(usage).slice(3), 'the turn end tries the exact count again').toEqual(['full', 'summary'])

    expect(logOf(files).split('\n').filter(l => l.includes('the exact count failed, showing the estimate')), 'logged once').toHaveLength(1)

    usage.failFull = false
    await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm2' } as never)
    await clock.settle()
    expect(countsOf(usage).slice(5), 'working again: exact').toEqual(['full'])
  })

  test(`"Last updated" moves in whole minutes, a redraw only when the shown minute changes, and a new reading starts it over (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const { clock, usage, writes } = rig(on, { '*/.claude/mods-state/side-panel-gemini-usage.json': JSON.stringify({ at: 1_000_000, failedAt: 1_000_000 }) })
    usage.breakdown = breakdownOf()

    usage.failFull = true
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    const line = (when: string, ends = 'Send a message to refresh.') => `Last updated ${when}. ${ends}`
    expect(await paneSays(v), 'out of date, just read: "just now" (0.11.12), no turn: send a message').toContain(line('just now'))

    writes.length = 0
    await clock.advance(55_000)
    expect(writes.filter(k => k === 'age'), 'nothing is written inside the first minute').toHaveLength(0)
    expect(await paneSays(v), 'still "just now"').toContain(line('just now'))
    await clock.advance(6_000)
    expect(writes.filter(k => k === 'age'), 'one write when the minute turns').toHaveLength(1)
    expect(await paneSays(v), 'the singular').toContain(line('1 minute ago'))
    await clock.advance(4 * 60_000)
    expect(writes.filter(k => k === 'age'), 'one write a minute, no more').toHaveLength(5)
    expect(writes.filter(k => k !== 'age'), 'nothing else is written').toHaveLength(0)
    expect(await paneSays(v), 'five minutes').toContain(line('5 minutes ago'))

    await $.prompt.submit({ text: 'carry on', asUser: true } as never)
    await clock.settle()
    expect(await paneSays(v), 'a turn runs: it refreshes when the turn ends').toContain(line('5 minutes ago', 'Refreshes when this turn ends.'))

    usage.failFull = false
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(await paneSays(v), 'read again: the line goes').not.toContain('Last updated')
    await clock.advance(10 * 60_000)
    expect(await paneSays(v), 'a current reading, however old: no line').not.toContain('Last updated')
  })

  test(`each section folds and unfolds from its header with one press, and a new draw keeps it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage, toolList } = rig(on, {})
    usage.breakdown = breakdownOf()
    toolList.push({ name: 'mcp__canva__create-design', description: '', mcp: true })
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const v = await mountPane($, surface)
    await clock.settle()

    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await callTool({ tool: 'mcp__canva__create-design', tool_use_id: 'c1' })
    await clock.settle()
    const keys = ['group-sec-subagents', 'group-sec-env', 'group-sec-context', 'group-sec-connectors']
    for (const k of keys) expect(await v.find({ key: k }), `header ${k}`).toBeDefined()

    expect((await v.find({ key: 'group-sec-env' }))?.text ?? '', 'opened by itself: Environment folded').toContain('▸')
    expect((await v.find({ key: 'group-sec-connectors' }))?.text ?? '', 'opened by itself: Connectors open').toContain('▾')
    expect((await v.find({ key: 'group-sec-context' }))?.text ?? '', 'opened by itself: Context open').toContain('▾')
    await v.press({ key: 'group-sec-env' })
    expect((await v.find({ key: 'group-sec-env' }))?.text ?? '', 'open: a down arrow').toContain('▾')

    expect(await v.find({ text: /^This computer$/ }), 'open').toBeDefined()
    await v.press({ key: 'group-sec-env' })
    expect(await v.find({ text: /^This computer$/ }), 'folded').toBeUndefined()
    expect((await v.find({ key: 'group-sec-env' }))?.text ?? '', 'folded: a side arrow').toContain('▸')
    expect(await v.find({ type: 'Text', text: /^vault$/ }), 'folded: the folder name beside the title, as the rail').toBeDefined()
    await v.press({ key: 'group-sec-env' })
    expect(await v.find({ type: 'Text', text: /^vault$/ }), 'open: no name beside the title (the row says it)').toBeUndefined()
    expect(await v.find({ text: /^This computer$/ }), 'open again').toBeDefined()

    expect(await v.find({ text: /^Messages$/ }), 'open').toBeDefined()
    await v.press({ key: 'group-sec-context' })
    expect(await v.find({ text: /^Messages$/ }), 'folded').toBeUndefined()
    expect(await v.find({ type: 'Text', text: /^51% used$/ }), 'folded: the header says the percent').toBeDefined()
    expect(await v.find({ key: 'compact' }), 'folded: no button').toBeUndefined()

    expect(await v.find({ text: /^Canva$/ }), 'open').toBeDefined()
    await v.press({ key: 'group-sec-connectors' })
    expect(await v.find({ text: /^Canva$/ }), 'folded').toBeUndefined()
    expect(await v.find({ type: 'Text', text: /^1 used$/ }), 'folded: the header says the count').toBeDefined()

    expect(await v.find({ text: /Build the landing page/ }), 'open').toBeDefined()
    await v.press({ key: 'group-sec-subagents' })
    expect(await v.find({ text: /Build the landing page/ }), 'folded').toBeUndefined()
    expect(await v.find({ key: 'hide' }), 'no Hide button any more (0.37.1)').toBeUndefined()
    expect(await v.find({ key: 'group-sec-subagents' }), 'the header stays').toBeDefined()

    await v.unmount()
    const again = await mountPane($, surface)
    await clock.settle()
    expect(await again.find({ text: /^This computer$/ }), 'Environment is open').toBeDefined()
    expect(await again.find({ text: /^Messages$/ }), 'Context is still folded').toBeUndefined()
    expect(await again.find({ text: /^Canva$/ }), 'Connectors is still folded').toBeUndefined()
    expect(await again.find({ text: /Build the landing page/ }), 'Subagents is still folded').toBeUndefined()
    await again.press({ key: 'group-sec-subagents' })
    await again.press({ key: 'group-sec-context' })
    expect(await again.find({ text: /Build the landing page/ }), 'Subagents unfolds').toBeDefined()
    expect(await again.find({ text: /^Messages$/ }), 'Context unfolds').toBeDefined()
  })

  test(`the helpers section is always there, empty or not: the tiles first, then the rail cards, then the subagents (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()

    expect(await v.find({ key: 'group-sec-subagents' }), 'no helpers: a Subagents card with 0').toBeDefined()
    expect(await v.find({ type: 'Text', text: /No subagent yet in this chat/ }), 'no helpers: its empty line').toBeDefined()
    expect(await v.find({ text: /Cards show up/ }), 'no helpers: no hint').toBeUndefined()

    const first = (await v.findAll({ type: 'Button' })).map(b => b.key)
    expect(first.slice(0, 2), 'the pane starts with the usage card, then Environment').toEqual(['group-sec-usage', 'group-sec-env'])

    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await clock.settle()

    expect(await v.find({ key: 'group-sec-subagents' }), 'same Subagents card button with helpers').toBeDefined()
    expect(await v.find({ key: 'group-sec-helpers' }), 'no old bare header key').toBeUndefined()
    expect((await v.find({ key: 'sec-head-subagents' }))?.text ?? '', 'header shows Subagents and 1').toMatch(/Subagents.*1/)
    expect(await v.find({ type: 'Text', text: /^1$/ }), 'the count 1 is shown').toBeDefined()
    expect(await v.find({ type: 'Text', text: /subagents? in this chat/ }), 'no old bare header text').toBeUndefined()
    const keys = (await v.findAll({ type: 'Button' })).map(b => b.key ?? '')
    const at = (k: string) => keys.indexOf(k)
    expect(at('group-sec-env') >= 0 && at('group-sec-env') < at('group-sec-context') && at('group-sec-context') < at('group-sec-connectors'), 'Environment, Context, Connectors').toBe(true)
    expect(at('group-sec-connectors') < at('group-sec-subagents') && at('group-sec-subagents') >= 0 && at('hide') === -1, 'then the Subagents card, and no Hide button').toBe(true)

    const texts = await textsOf(v)
    expect(texts.indexOf('Total tokens') >= 0 && texts.indexOf('Total tokens') < texts.indexOf('Environment'), 'the tiles above Environment').toBe(true)
  })

  test(`the Subagents card has the same header and fold behaviour with 0 and 2 subagents (0.38.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()

    const checkHeader = async (count: string) => {
      const title = await v.find({ type: 'Text', text: /^Subagents$/ })
      expect(title, `count ${count}: title Subagents`).toBeDefined()
      expect(title?.props.bold, `count ${count}: bold title`).toBe(true)
      expect(await v.find({ key: 'group-sec-subagents' }), `count ${count}: fold button`).toBeDefined()
      expect(await v.find({ key: 'group-sec-helpers' }), `count ${count}: no group-sec-helpers`).toBeUndefined()
      expect((await v.find({ key: 'sec-head-subagents' }))?.text ?? '', `count ${count}: header has count`).toMatch(new RegExp(`Subagents.*${count}`))
      expect(await v.find({ type: 'Text', text: /subagents? in this chat/ }), `count ${count}: no old header wording`).toBeUndefined()
    }

    await checkHeader('0')
    expect(await v.find({ type: 'Text', text: /No subagent yet in this chat/ }), '0 subagents: empty line').toBeDefined()

    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await $.agent.spawn({ tool_use_id: 's2', prompt: 'x', description: 'Check the links', subagentType: 'Explore' } as never)
    await clock.settle()

    await checkHeader('2')
    expect(await v.find({ text: /Build the landing page/ }), '2 subagents: first card visible by default').toBeDefined()
    expect(await v.find({ text: /Check the links/ }), '2 subagents: second card visible by default').toBeDefined()

    await v.press({ key: 'group-sec-subagents' })
    await checkHeader('2')
    expect(await v.find({ text: /Build the landing page/ }), 'folded: first card hidden').toBeUndefined()
    expect(await v.find({ text: /Check the links/ }), 'folded: second card hidden').toBeUndefined()

    await v.press({ key: 'group-sec-subagents' })
    await checkHeader('2')
    expect(await v.find({ text: /Build the landing page/ }), 'unfolded: first card back').toBeDefined()
    expect(await v.find({ text: /Check the links/ }), 'unfolded: second card back').toBeDefined()
  })

  test(`the folder row: its name, a dot, and where it sits with the home written ~ and the middle shortened (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, cwd } = rig(on, {})
    on('env.get', async ($, e) => ({ value: (e as { name: string }).name === 'USERPROFILE' ? 'C:\\Users\\user' : undefined }) as never)
    cwd.value = 'C:\\Users\\user\\Documents\\code\\mods\\my-mods'
    await $.session.start({ source: 'startup', cwd: cwd.value, surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^This computer$/ }), 'This computer').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^my-mods · ~\\Documents\\code\\mods$/ }), 'the name, a dot, the path with ~').toBeDefined()
    if (surface === 'desktop') {
      const icons = (await v.findAll({ type: 'Svg' })).map(s => s.props.alt)
      expect(icons, 'a laptop icon').toContain('Laptop')
      expect(icons, 'a folder icon').toContain('Folder')
    } else {
      expect(await v.find({ type: 'Text', text: /^▭$/ }), 'a plain glyph for the laptop').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^▤$/ }), 'a plain glyph for the folder').toBeDefined()
    }

    await v.unmount()
    const narrow = await mountPane($, surface, 32)
    await clock.settle()

    const cutPath = surface === 'desktop' ? /^my-mods · ~\\Docu\.\.\.mods$/ : /^my-mods · ~\\Docume\.\.\.mods$/
    expect(await narrow.find({ type: 'Text', text: cutPath }), 'the middle is shortened').toBeDefined()

    await narrow.unmount()
    cwd.value = 'D:\\Backups\\2026'
    const outside = await mountPane($, surface)
    await clock.settle()
    expect(await outside.find({ type: 'Text', text: /^2026 · D:\\Backups$/ }), 'outside the home: no ~').toBeDefined()
  })

  test(`the folder row on a Mac or Linux path keeps its slashes (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, cwd } = rig(on, {})
    on('env.get', async ($, e) => ({ value: (e as { name: string }).name === 'USERPROFILE' ? '/Users/user' : undefined }) as never)
    cwd.value = '/Users/user/work/notes'
    await $.session.start({ source: 'startup', cwd: cwd.value, surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^notes · ~\/work$/ }), 'the name, a dot, ~/work').toBeDefined()
  })

  test(`the Connectors card lists only the connectors this chat used, newest first, with the last tool in mono and its calls, three, then Show more (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, toolList } = rig(on, {})

    toolList.push(
      { name: 'mcp__claude_ai_Gmail__search_threads', description: '', mcp: true },
      { name: 'mcp__canva__create-design', description: '', mcp: true },
      { name: 'mcp__claude-in-chrome__navigate', description: '', mcp: true },
    )
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^Connectors$/ }), 'the title').toBeDefined()
    expect(await paneSays(v), 'nothing used yet').toContain('No connector used yet in this chat.')
    expect(await v.find({ text: /^Chrome$/ }), 'connected is not used').toBeUndefined()

    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await callTool({ tool: 'mcp__claude_ai_Gmail__search_threads', tool_use_id: 'g1' })
    await callTool({ tool: 'mcp__claude_ai_Gmail__create_draft', tool_use_id: 'g2' })
    await callTool({ tool: 'mcp__canva__create-design', tool_use_id: 'c1' })
    await callTool({ tool: 'mcp__00000000-0000-0000-0000-0000000000c3__notion-search', tool_use_id: 'n1' })
    await callTool({ tool: 'mcp__linear__list_issues', tool_use_id: 'l1' })

    await callTool({ tool: 'mcp__linear__list_issues', tool_use_id: 'l1' })
    await clock.settle()

    const texts = await textsOf(v)
    expect(hasRun(texts, ['Linear', 'list_issues']), 'the newest first: its name, then the tool it called').toBe(true)
    expect((await v.find({ type: 'Text', text: /^list_issues$/ }))?.props.mono, 'the tool in mono').toBe(true)
    const linearAt = texts.indexOf('Linear')
    expect(linearAt >= 0 && linearAt < texts.indexOf('Notion') && texts.indexOf('Notion') < texts.indexOf('Canva'), 'newest first').toBe(true)
    expect(await v.find({ text: /^Gmail$/ }), 'the fourth waits behind Show more').toBeUndefined()
    expect(await v.find({ text: /^Chrome$/ }), 'still not the unused one').toBeUndefined()
    expect((await v.find({ key: 'more-connectors' }))?.props.label, 'Show more').toBe('Show more')

    const one = (await v.findAll({ type: 'Text', text: /^1$/ })).find(t => t.props.color === 'claude')
    expect(one?.props.bold, 'the count in bold clay').toBe(true)
    expect(await v.find({ type: 'Text', text: /^1 call$/ }), 'one call').toBeDefined()
    expect(texts.join(' '), 'never the raw id').not.toContain('0000')
    if (surface === 'desktop') {
      const logos = (await v.findAll({ type: 'Svg' })).map(l => String(l.props.alt))
      for (const name of ['Linear', 'Notion', 'Canva']) expect(logos, `a logo for ${name}`).toContain(name)
    }

    await v.press({ key: 'more-connectors' })
    expect(await v.find({ text: /^Gmail$/ }), 'Show more: Gmail').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^create_draft$/ }), 'its last tool').toBeDefined()
    expect(await v.find({ type: 'Text', text: /^2 calls$/ }), 'two calls').toBeDefined()
    expect((await v.find({ key: 'more-connectors' }))?.props.label, 'Show less').toBe('Show less')

    await v.press({ key: 'group-sec-connectors' })
    expect(await v.find({ type: 'Text', text: /^4 used$/ }), 'folded: 4 used').toBeDefined()
  })

  test(`Compact session calls $.session.compact only on the user's press (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage, compacts, compactReply, toasts } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()

    await v.press({ key: 'group-sec-context' })
    await v.press({ key: 'group-sec-context' })
    await clock.advance(10 * 60_000)
    await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(compacts, 'nothing compacted without a press').toHaveLength(0)

    const before = asksFor(usage)
    await v.press({ key: 'compact' })
    await clock.settle()
    expect(compacts, 'one compaction for one press').toHaveLength(1)
    expect(toasts.some(t => /Chat compacted/.test(t)), `a toast says it is done, got ${toasts.join(' | ')}`).toBe(true)
    expect(asksFor(usage), 'the figures are read again afterwards').toBe(before + 1)

    compactReply.value = { skip: 'a plugin said no' }
    await v.press({ key: 'compact' })
    await clock.settle()
    expect(compacts, 'a second press, a second call').toHaveLength(2)
    expect(toasts.some(t => /Compact skipped: a plugin said no/.test(t)), 'the veto is said').toBe(true)
  })

  test(`at low context (5% used), Compact session and time until auto-compact show and pressing compacts once (0.38.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage, compacts, compactReply, toasts } = rig(on, {})
    usage.breakdown = breakdownOf({
      categories: [
        cat('System prompt', 8_000, 'inactive', 'used'),
        cat('Messages', 12_000, 'permission', 'used'),
        cat('Free space', 346_900, 'promptBorder', 'free'),
        cat('Autocompact buffer', 33_100, 'inactive', 'buffer'),
      ],
      totalTokens: 20_000,
      percentage: 5,
    })
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^5% used$/ }), 'low context: 5% used').toBeDefined()
    const btn = await v.find({ key: 'compact' })
    expect(btn, 'low context: Compact session button is there').toBeDefined()
    expect(btn?.props.label, 'low context: its label').toBe('Compact session')
    expect(await v.find({ type: 'Text', text: /^340k until auto-compact$/ }), 'low context: time until auto-compact is there').toBeDefined()

    await v.press({ key: 'compact' })
    await clock.settle()
    expect(compacts, 'one press calls $.session.compact once').toHaveLength(1)

    compactReply.value = { skip: 'context too small' }
    await v.press({ key: 'compact' })
    await clock.settle()
    expect(compacts, 'a second press still runs after the first finishes').toHaveLength(2)
    expect(toasts.some(t => /Compact skipped: context too small/.test(t)), 'skip toast shown').toBe(true)
  })

  test(`the user's first prompt of a session opens the pane, whatever it says, and the plugin keeps that it did (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { opened, clock, writes } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    expect(opened, 'not opened by itself').toEqual([])
    await $.prompt.submit({ text: 'Fix the typo in the title', asUser: true } as never)
    await clock.settle()
    expect(opened, 'the first prompt opens it').toEqual(['helpers'])
    expect(writes.filter(k => k === 'intro'), 'kept once').toHaveLength(1)
  })

  test(`a later prompt that asks for helpers still opens the pane (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { opened, clock, writes, seen } = rig(on, {})
    seen.intro = true
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.prompt.submit({ text: 'launch two more agents', asUser: true } as never)
    await clock.settle()
    expect(opened, 'asking for helpers opens it').toEqual(['helpers'])
    expect(writes.filter(k => k === 'intro'), 'already kept: not written again').toHaveLength(0)
  })

  test(`hidden, the user's first prompt opens nothing (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = { '*/.claude/mods/switches.json': JSON.stringify({ 'side-panel:hidden': true }) }
    const { opened, clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.prompt.submit({ text: 'Fix the typo in the title', asUser: true } as never)
    await clock.settle()
    expect(opened, 'hidden: no open, even for the first prompt').toEqual([])
  })
}

test('opening on a prompt: the first one opens it unless the user closed it by hand; a waiting pane and an ask for helpers still do', () => {
  const none = { intro: false, closedByHand: false, waiting: false, asks: false }
  expect(opensOnPrompt(none), "the user's first prompt").toBe(true)
  expect(opensOnPrompt({ ...none, intro: true }), 'a later prompt, nothing asked').toBe(false)
  expect(opensOnPrompt({ ...none, closedByHand: true }), 'closed by hand before the first prompt: left closed').toBe(false)
  expect(opensOnPrompt({ ...none, intro: true, closedByHand: true }), 'closed by hand, a later prompt: left closed').toBe(false)
  expect(opensOnPrompt({ ...none, closedByHand: true, asks: true }), 'closed by hand, then the user asks for helpers').toBe(true)
  expect(opensOnPrompt({ ...none, intro: true, closedByHand: true, waiting: true }), 'closed by hand while the pane was waiting undrawn').toBe(true)
  expect(opensOnPrompt({ ...none, intro: true, asks: true }), 'a later prompt that asks for helpers').toBe(true)
})

const logOf = (files: Record<string, string>) =>
  Object.entries(files)
    .filter(([k]) => k.includes('side-panel.log'))
    .map(([, v]) => v)
    .join('')
const ZERO = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

const noReply = (reason: 'empty-reply' | 'aborted') => ({ isAnswered: false, reason, usage: ZERO })

test(`the top card: the 5h ring in the app's blue with the window's use and reset time, and the chat cost in every chat`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()

  expect(await usageCells(v, 'five_hour'), 'no reading yet: no 5h row').toBeNull()

  expect(await v.find({ type: 'Text', text: /^\$0\.00$/ }), 'the cost, with no helper in the chat').toBeDefined()

  const resetsAt = new Date(clock.now() + 2 * 3_600_000).toISOString()
  await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 57.6, resetsAt }], cost: { usd: 1.5 }, changed: ['rateLimits', 'cost'] } as never)
  await clock.settle()
  const cells = await usageCells(v, 'five_hour')
  expect(cells?.slice(0, 2), 'the name and the whole percent').toEqual(['5h session', '58%'])
  expect(cells?.[2], 'when it resets').toMatch(/^\d{1,2}:\d\d [AP]M$/)
  const ring = (await v.findAll({ type: 'Svg' })).find(s => s.props.alt === '5h session: 58% used')
  expect(String(ring?.props.source), "the app's blue").toContain('#257DE0')

  expect(await v.find({ type: 'Text', text: /^\$1\.08$/ }), 'the cost follows the engine').toBeDefined()

  await clock.advance(2 * 3_600_000 + 1000)
  expect(await usageCells(v, 'five_hour'), 'past its reset with no new reading').toEqual(['5h session', '0%', 'New window'])
})

test(`Context files, Skills and Outputs: what the chat read, the skills it used, the files it wrote whole, each folded or open as the user chose`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const arrow = async (k: string) => (await v.find({ key: `group-sec-${k}` }))?.text ?? ''
  expect(await arrow('files'), 'Context files folded at start').toContain('▸')
  expect(await arrow('skills'), 'no skill used: Skills folded').toContain('▸')
  expect(await v.find({ key: 'group-sec-outputs' }), 'nothing written: the Outputs card stays, folded').toBeDefined()
  expect(await arrow('outputs'), 'Outputs folded at start').toContain('▸')

  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/user/vault/notes.md' })

  await callTool({ tool: 'Read', tool_use_id: 'r2', file_path: '/Users/user/.claude/projects/p/0b1c2d3e-0000-4000-8000-000000000000/tool-results/a.txt' })
  await callTool({ tool: 'Skill', tool_use_id: 'k1', skill: 'caveman' })
  await callTool({ tool: 'Write', tool_use_id: 'w1', file_path: '/Users/user/vault/report.md' })

  await callTool({ tool: 'Edit', tool_use_id: 'e1', file_path: '/Users/user/vault/other.md' })
  await callTool({ tool: 'Write', tool_use_id: 'w2', file_path: '/Users/user/tmp/scratchpad/x.py' })
  await clock.settle()

  expect(await arrow('skills'), 'a skill used: Skills open').toContain('▾')
  expect(await v.find({ type: 'Text', text: /^1 use$/ }), 'its uses').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^\/caveman$/ }), 'the skill with its slash').toBeDefined()
  expect(await arrow('files'), 'still folded until the user opens it').toContain('▸')
  expect(await arrow('outputs'), 'Outputs folded until the user opens it').toContain('▸')

  await v.press({ key: 'group-sec-files' })
  expect(await v.find({ type: 'Text', text: /^notes\.md/ }), 'the file read').toBeDefined()
  expect(await v.find({ text: /a\.txt/ }), 'no spill file').toBeUndefined()
  expect(hasRun(await textsOf(v), ['Files read', '1']), 'Files read 1').toBe(true)

  await v.press({ key: 'group-sec-outputs' })
  expect(await v.find({ type: 'Text', text: /^report\.md/ }), 'the file written whole').toBeDefined()
  expect(await v.find({ text: /other\.md/ }), 'not an edit').toBeUndefined()
  expect(await v.find({ text: /x\.py/ }), 'not the scratchpad').toBeUndefined()
})

test(`the Context card heads with the live fill, and what came in since the reading is "Since last update", taken from the free space`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock, usage } = rig(on, {})
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)

  type Cat = { name: string; tokens: number }
  const cats = (breakdownOf().categories as Cat[]).filter(c => c.name !== 'Since last update').map(c => (c.name === 'Free space' ? { ...c, tokens: 237_300 } : c))
  usage.breakdown = breakdownOf({ categories: cats, totalTokens: 129_600, percentage: 32 })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^32% used$/ }), 'no live figure yet: the reading').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^Since last update$/ }), 'no row yet').toBeUndefined()

  await $.session.measure({ context: { tokens: 150_400, window: 400_000, percent: 38 }, rateLimits: [], changed: ['context'] } as never)
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^38% used$/ }), 'the live percent').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^150\.4k \/ 400k$/ }), 'the live figure').toBeDefined()
  const texts = await textsOf(v)
  expect(hasRun(texts, ['Since last update', '20.8k', '5.2%']), 'the difference, as its own row').toBe(true)
  expect(hasRun(texts, ['Free space', '216.5k', '54.1%']), 'taken from the free space').toBe(true)
  expect((await v.findAll({ type: 'Svg' })).find(s => s.props.alt === 'Context 38% used'), 'the bar follows').toBeDefined()

  await $.session.measure({ context: { window: 400_000 }, rateLimits: [], changed: ['context'] } as never)
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^Since last update$/ }), 'no live figure: no row').toBeUndefined()
  expect(await v.find({ type: 'Text', text: /^32% used$/ }), 'the reading again').toBeDefined()
})

test(`each response on the main thread moves the header at once, as the app's; a helper's response does not`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock, usage } = rig(on, {})

  let stepUsage = { input_tokens: 2, output_tokens: 40, cache_read_input_tokens: 127_000, cache_creation_input_tokens: 619 }
  on('turn.step', async function* ($, e) {
    const { turnId, index } = e as { turnId: string; index: number }
    return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use', usage: stepUsage } as never
  })
  type Cat = { name: string; tokens: number }
  const cats = (breakdownOf().categories as Cat[]).filter(c => c.name !== 'Since last update').map(c => (c.name === 'Free space' ? { ...c, tokens: 237_300 } : c))
  usage.breakdown = breakdownOf({ categories: cats, totalTokens: 129_600, percentage: 32 })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  let index = 0
  const step = async (agentId?: string) => {
    index += 1
    const s = $.turn.step({ turnId: 'm1', index, model: 'claude-opus-5-5', messageCount: 2, ...(agentId ? { agentId } : {}) } as never)
    for await (const chunk of s) void chunk
    await clock.settle()
  }
  await step()

  expect(await v.find({ type: 'Text', text: /^127\.6k \/ 400k$/ }), 'the first response, under the reading').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^32% used$/ }), 'its percent').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^Since last update$/ }), 'under the reading: the rows as read').toBeUndefined()
  stepUsage = { input_tokens: 2, output_tokens: 40, cache_read_input_tokens: 139_000, cache_creation_input_tokens: 929 }
  await step()
  expect(await v.find({ type: 'Text', text: /^139\.9k \/ 400k$/ }), 'the next response, mid-turn').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^35% used$/ }), 'its percent').toBeDefined()
  expect(hasRun(await textsOf(v), ['Since last update', '10.3k']), 'over the rows as read').toBe(true)
  stepUsage = { input_tokens: 2, output_tokens: 40, cache_read_input_tokens: 20_000, cache_creation_input_tokens: 0 }
  expect(await v.find({ type: 'Text', text: /^268k$/ }), 'Total tokens: both responses, input, cache and output').toBeDefined()
  await step('agent-a1')
  expect(await v.find({ type: 'Text', text: /^139\.9k \/ 400k$/ }), 'a helper\'s response leaves it').toBeDefined()
})

test(`the first block of a main response moves the header, by the engine's figure asked for then; a helper's response and a response with no block leave it (0.11.12)`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock, usage } = rig(on, {})
  let chunks: object[] = [{ kind: 'text', index: 0, text: 'Hi' }]
  on('turn.step', async function* ($, e) {
    const { turnId, index } = e as { turnId: string; index: number }
    for (const c of chunks) yield c as never
    return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use' } as never
  })

  usage.breakdown = breakdownTo(129_600)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^129\.6k \/ 400k$/ }), 'the reading heads before any response').toBeDefined()
  let index = 0
  const step = async (agentId?: string) => {
    index += 1
    const s = $.turn.step({ turnId: 'm1', index, model: 'claude-opus-5-5', messageCount: 2, ...(agentId ? { agentId } : {}) } as never)
    for await (const chunk of s) void chunk
    await clock.settle()
  }
  usage.tokens = 150_400
  await step()
  expect(await v.find({ type: 'Text', text: /^150\.4k \/ 400k$/ }), "the header moved with the engine's figure, the step having none of its own").toBeDefined()
  expect(hasRun(await textsOf(v), ['Since last update', '20.8k', '5.2%']), 'over the rows as read').toBe(true)

  chunks = []
  usage.tokens = 160_000
  await step()
  expect(await v.find({ type: 'Text', text: /^150\.4k \/ 400k$/ }), 'a response with no block moves nothing').toBeDefined()

  chunks = [{ kind: 'text', index: 0, text: 'Hi' }]
  await step('agent-a1')
  expect(await v.find({ type: 'Text', text: /^150\.4k \/ 400k$/ }), "a helper's response leaves the header").toBeDefined()

  await step()
  expect(await v.find({ type: 'Text', text: /^160k \/ 400k$/ }), 'the next main response moves it on').toBeDefined()
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the Compact session button is dim while the main chat's turn runs, as the app's is off while Claude replies; a helper's work leaves it alone (0.11.12) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock, usage } = rig(on, {})

    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    const dim = async () => (await v.find({ key: 'compact' }))?.props.dimColor
    expect(await dim(), 'no turn: not dim').toBe(false)

    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await callTool({ tool: 'Read', tool_use_id: 'c1', file_path: '/Users/user/vault/a.md', agentId: 'agent-a1' })
    await clock.settle()
    expect(await dim(), 'a helper works: not dim').toBe(false)

    await $.prompt.submit({ text: 'go', asUser: true } as never)
    await clock.settle()
    expect(await dim(), 'a turn runs: dim').toBe(true)
    await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(await dim(), 'the turn ended: not dim').toBe(false)

    await callTool({ tool: 'Read', tool_use_id: 'c2', file_path: '/Users/user/vault/b.md' })
    await clock.settle()
    expect(await dim(), 'a main tool call: dim').toBe(true)

    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
    await clock.settle()
    expect(await dim(), "a helper's turn ends: still dim").toBe(true)
    await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm2' } as never)
    await clock.settle()
    expect(await dim(), 'the main turn ends: not dim').toBe(false)
  })
}

const cardBeneath = (on: On) => {
  const draws = { n: 0 }
  on('ui.render', { component: 'Pane', requestId: 'helpers' }, async ($, e) => {
    draws.n += 1
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box key="manager" flexDirection="column">
        <Text bold>Manager card</Text>
      </Box>
    ) as never
  })
  return draws
}

const boxKeys = async (v: View) => (await v.findAll({ type: 'Box' })).map(b => b.key).filter((k): k is string => !!k && k !== 'version')

for (const surface of ['terminal', 'desktop'] as const) {
  test(`what a hook beneath the pane draws comes first, above the usage card, and the rest of the pane is drawn (0.14.3) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const draws = cardBeneath(on)
    const { clock, usage } = rig(on, {})

    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(draws.n, 'the pane asked what lies beneath').toBeGreaterThan(0)
    const keys = await boxKeys(v)
    expect(keys[0], 'the card from beneath is the first keyed Box').toBe('manager')
    expect(keys.filter(k => k === 'manager'), 'drawn once').toHaveLength(1)
    expect(keys.indexOf('top'), 'the usage card is there, below it').toBeGreaterThan(0)
    expect((await textsOf(v))[0], 'its words are the first words of the pane').toBe('Manager card')
    expect(await v.find({ key: 'compact' }), 'the Compact session button is drawn').toBeDefined()
    expect(await paneSays(v), "the usage card's tile is drawn").toContain('Total chat cost')
    expect(await v.find({ text: /could not draw/ }), 'no failed draw').toBeUndefined()

    await v.press({ key: 'group-sec-context' })
    await v.press({ key: 'group-sec-context' })
    await clock.settle()
    expect((await boxKeys(v))[0], 'still first after a redraw').toBe('manager')
    expect(await v.find({ key: 'compact' }), 'the pane is still whole').toBeDefined()
  })

  for (const shape of ['after the card', 'alone'] as const) {
    test(`the engine's own node from beneath is left out and the pane draws, ${shape} (0.14.4) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      on('ui.render', { component: 'Pane', requestId: 'helpers' }, async ($, e) => {
        const { Box, Text } = $.ui.resolve(e)
        const engine = { type: 'engine', ref: 0 } as never
        if (shape === 'alone') return engine
        return (
          <>
            <Box key="manager" flexDirection="column">
              <Text bold>Manager card</Text>
            </Box>
            {engine}
          </>
        ) as never
      })
      const { clock, usage } = rig(on, {})
      usage.breakdown = breakdownOf()
      await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
      const v = await mountPane($, surface)
      await clock.settle()
      expect(await v.find({ text: /could not draw/ }), 'no failed draw').toBeUndefined()
      expect(await v.find({ type: 'engine' } as never), 'no engine node in the tree').toBeUndefined()
      const keys = await boxKeys(v)
      if (shape === 'alone') expect(keys[0], 'nothing above the usage card').toBe('top')
      else expect(keys.slice(0, 2), 'the card first, then the usage card').toEqual(['manager', 'top'])
      expect(await v.find({ key: 'compact' }), 'the Compact session button is drawn').toBeDefined()
      expect(await paneSays(v), "the usage card's tile is drawn").toContain('Total chat cost')
    })
  }

  test(`nothing answering beneath: the pane still draws in full, with no card in its place (0.14.3) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {

    const asked = { n: 0 }
    on('ui.render', { component: 'Pane', requestId: 'helpers' }, async () => {
      asked.n += 1
      throw new Error('no implementation for ui.render')
    })
    const { clock, usage } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(asked.n, 'the pane asked what lies beneath').toBeGreaterThan(0)
    expect(await v.find({ text: /could not draw/ }), 'no failed draw').toBeUndefined()
    expect(await v.find({ type: 'Box', key: 'manager' }), 'no card').toBeUndefined()
    expect((await boxKeys(v))[0], 'the usage card is the first keyed Box').toBe('top')
    expect(await v.find({ key: 'compact' }), 'the Compact session button is drawn').toBeDefined()
    expect(await paneSays(v), "the usage card's tile is drawn").toContain('Total chat cost')
  })

  test(`the Side Panel never runs /manager: no press of its own and no clock time does (0.14.3) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {

    const runs: string[] = []
    on('command.run', { command: 'manager' }, async ($, e) => {
      runs.push(e.args)
      return { text: 'Manager opened.' } as never
    })
    on('command.list', async () => ({ value: [{ name: 'manager', description: 'Open Manager', source: 'plugin', plugin: 'manager' }] }) as never)
    const { clock, usage } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()

    const keys = (await v.findAll({ type: 'Button' })).map(b => b.key).filter((k): k is string => !!k && k !== 'hide')
    expect(keys, 'Compact session is among them').toContain('compact')
    expect(keys, 'and the card folds').toContain('group-sec-context')
    for (const key of keys) {

      if (!(await v.find({ key }))) continue
      await v.press({ key })
      await clock.settle()
    }
    await clock.advance(10 * 60_000)
    expect(runs, 'no /manager, ever').toEqual([])
  })

  test(`turned off, the pane hands back what lies beneath, unchanged (0.14.3) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const draws = cardBeneath(on)
    const files: Record<string, string> = {}
    const { clock, usage } = rig(on, files)
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    expect(await v.find({ key: 'compact' }), 'on: the pane is drawn').toBeDefined()

    files['*/.claude/mods/switches.json'] = JSON.stringify({ 'side-panel': false })
    const before = draws.n
    await clock.advance(3_100)
    expect(draws.n, 'the draw while off asked beneath').toBeGreaterThan(before)

    const offSays = async (w: View, what: string) => {
      expect(await boxKeys(w), `${what}: the card's Box alone`).toEqual(['manager'])
      expect(await textsOf(w), `${what}: its words alone`).toEqual(['Manager card'])
      expect(await w.findAll({ type: 'Button' }), `${what}: no Button of the pane's`).toHaveLength(0)
    }
    await offSays(v, 'redrawn off')
    await v.unmount()

    const w = await mountPane($, surface)
    await clock.settle()
    await offSays(w, 'mounted off')
    await w.unmount()
  })
}

const shrinkRig = async ($: Parameters<NonNullable<Parameters<typeof test>[2]>>[0], on: On, interactive = true) => {
  const files: Record<string, string> = {}
  const { clock, usage, compactReply } = rig(on, files)
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  const live = { tokens: 347_200 }
  on('turn.step', async function* ($, e) {
    const { turnId, index } = e as { turnId: string; index: number }
    const usage = { input_tokens: 2, output_tokens: 40, cache_read_input_tokens: live.tokens - 2, cache_creation_input_tokens: 0 }
    return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use', usage } as never
  })
  const readingOf = (messages: number) => {
    const used = messages + 66_500
    return breakdownOf({
      categories: [
        cat('Messages', messages, 'permission', 'used'),
        cat('System tools', 22_700, 'claude', 'used'),
        cat('MCP tools', 15_500, 'suggestion', 'used'),
        cat('Skills', 9_700, 'warning', 'used'),
        cat('System prompt', 8_900, 'inactive', 'used'),
        cat('Memory files', 7_500, 'inactive', 'used'),
        cat('MCP server instructions', 2_200, 'inactive', 'used'),
        cat('Free space', 400_000 - 33_000 - used, 'promptBorder', 'free'),
        cat('Autocompact buffer', 33_000, 'inactive', 'buffer'),
      ],
      totalTokens: used,
      percentage: Math.round((used / 400_000) * 100),
    })
  }
  usage.breakdown = readingOf(280_700)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: interactive } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()

  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'Read', tool_use_id: 'r1', file_path: '/Users/user/vault/notes.md' })
  let index = 0
  const step = async (tokens: number) => {
    live.tokens = tokens
    index += 1
    const s = $.turn.step({ turnId: 'm1', index, model: 'claude-opus-5-5', messageCount: 2 } as never)
    for await (const chunk of s) void chunk
    await clock.settle()
  }
  await step(347_200)
  expect(await v.find({ type: 'Text', text: /^347\.2k \/ 400k$/ }), 'the reading and the live fill agree').toBeDefined()
  expect(hasRun(await textsOf(v), ['Messages', '280.7k', '70.2%']), 'the first rows').toBe(true)
  return { usage, v, step, readingOf, clock, compactReply, callTool, files }
}

test(`a window that shrank mid-turn is read again at once, and the rows add up to the header (0.11.11)`, { timeoutMs: 30000 }, async ($, on) => {
  const { usage, v, step, readingOf } = await shrinkRig($, on)
  const full = usage.calls.filter(c => c === 'full').length

  usage.breakdown = readingOf(187_700)
  await step(254_200)
  expect(usage.calls.filter(c => c === 'full').length, 'read again, mid-turn').toBe(full + 1)
  expect(await v.find({ type: 'Text', text: /^254\.2k \/ 400k$/ }), 'the live fill').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^64% used$/ }), 'its percent').toBeDefined()
  const texts = await textsOf(v)
  expect(hasRun(texts, ['Messages', '187.7k', '46.9%']), 'the rows read again').toBe(true)
  expect(hasRun(texts, ['Free space', '112.8k', '28.2%']), 'the free space read again').toBe(true)
  expect(texts.includes('Since last update'), 'nothing came in since').toBe(false)

  await $.session.measure({ context: { tokens: 254_200, window: 400_000, percent: 64 }, rateLimits: [], changed: ['context'] } as never)
  await step(254_200)
  expect(usage.calls.filter(c => c === 'full').length, 'once per shrink').toBe(full + 1)
})

test(`rows not yet read again after a shrink head with their own total, as the app's card (0.11.12)`, { timeoutMs: 30000 }, async ($, on) => {
  const { v, step } = await shrinkRig($, on)

  await step(254_200)

  expect(await v.find({ type: 'Text', text: /^254\.2k \/ 400k$/ }), 'the live fill heads').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^64% used$/ }), 'its percent').toBeDefined()
  const texts = await textsOf(v)
  expect(hasRun(texts, ['Messages', '280.7k', '70.2%']), 'Messages as read').toBe(true)
  expect(hasRun(texts, ['Free space', '19.8k', '5.0%']), 'the free space as read').toBe(true)
  expect(texts.includes('Since last update'), 'no Since row').toBe(false)
})

type ShrinkRig = Awaited<ReturnType<typeof shrinkRig>>
type TestEngine = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]

const idleThenSummary = async ($: TestEngine, r: ShrinkRig) => {
  r.compactReply.value = async () => {
    r.usage.breakdown = r.readingOf(40_000)
    return { messages: [{ role: 'user', text: 'The chat so far, summed up.', toolUses: [] }] }
  }
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
  await r.clock.settle()
}

const expectSummaryCard = async (r: ShrinkRig, why: string) => {
  expect(await r.v.find({ type: 'Text', text: /^106\.5k \/ 400k$/ }), `${why}: the rows read again head the card`).toBeDefined()
  expect(await r.v.find({ type: 'Text', text: /^27% used$/ }), `${why}: their percent`).toBeDefined()
  const texts = await textsOf(r.v)
  expect(hasRun(texts, ['Messages', '40k', '10.0%']), `${why}: the rows of the summary`).toBe(true)
  expect(texts.includes('Since last update'), `${why}: nothing came in since`).toBe(false)
}

for (const sdk of [true, false]) {
  const where = sdk ? 'the desktop app' : 'the terminal'
  test(`after the Compact session button the card heads with the rows read again, never the fill from before the compact (0.20.3) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
    compactCommand($, on)
    const r = await shrinkRig($, on, !sdk)
    await idleThenSummary($, r)
    await r.v.press({ key: 'compact' })
    await r.clock.settle()
    await expectSummaryCard(r, 'the user press')
    expect(logOf(r.files), 'the log says what dropped the fill (0.20.4)').toContain('rail: compacted on the user press: the live fill (347200) is dropped')
  })

  test(`after Claude's own compact with no then sentence the chat sits idle and the card heads with the rows read again (0.20.3) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
    const cmd = compactCommand($, on)
    const r = await shrinkRig($, on, !sdk)
    await r.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'the deck job: notes.md' })
    await idleThenSummary($, r)
    await r.clock.settle()
    if (sdk) expect(cmd.runs.map(x => x.args), 'the turn ended: /compact with keep').toEqual(['the deck job: notes.md'])
    await expectSummaryCard(r, 'the tool')
    expect(logOf(r.files), 'the log says what dropped the fill (0.20.4)').toContain('rail: compacted as Claude asked: the live fill (347200) is dropped')

    await r.step(112_500)
    expect(await r.v.find({ type: 'Text', text: /^112\.5k \/ 400k$/ }), 'the next response heads the card').toBeDefined()
    expect(hasRun(await textsOf(r.v), ['Since last update', '6k', '1.5%']), 'what came in since').toBe(true)
  })
}

test(`the user's own /compact, typed, drops the fill from before it and reads the rows again (0.20.3)`, { timeoutMs: 30000 }, async ($, on) => {
  compactCommand($, on)
  const r = await shrinkRig($, on, false)
  await idleThenSummary($, r)
  const full = r.usage.calls.filter(c => c === 'full').length
  await ($.command.run as unknown as (input: unknown) => Promise<unknown>)({ command: 'compact', args: '' })
  await r.clock.settle()
  expect(r.usage.calls.filter(c => c === 'full').length, 'read again').toBeGreaterThan(full)
  await expectSummaryCard(r, "the user's /compact")
  expect(logOf(r.files), 'the log says what dropped the fill (0.20.4)').toContain('rail: a /compact command ran: the live fill (347200) is dropped')
})

test(`a turn that was the user's /compact ends: the fill from before it is dropped and the rows are read again (0.20.3)`, { timeoutMs: 30000 }, async ($, on) => {
  const r = await shrinkRig($, on, false)
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
  await r.clock.settle()

  await $.prompt.submit({ text: '/compact', command: { name: 'compact', args: '' }, asUser: true } as never)
  await r.clock.settle()
  r.usage.breakdown = r.readingOf(40_000)
  const full = r.usage.calls.filter(c => c === 'full').length
  await $.turn.complete({ answer: '', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm2' } as never)
  await r.clock.settle()
  expect(r.usage.calls.filter(c => c === 'full').length, 'read again').toBeGreaterThan(full)
  await expectSummaryCard(r, 'the /compact turn')
  expect(logOf(r.files), 'the log says what dropped the fill (0.20.4)').toContain('rail: a /compact turn ended: the live fill (347200) is dropped')
})

test(`rows read far under the live fill with no response since drop that fill, whatever shrank the window (0.20.3)`, { timeoutMs: 30000 }, async ($, on) => {
  const r = await shrinkRig($, on)
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
  await r.clock.settle()

  r.usage.breakdown = r.readingOf(40_000)
  await r.clock.advance(6_000)
  await r.v.press({ key: 'group-sec-context' })
  await r.v.press({ key: 'group-sec-context' })
  await r.clock.settle()
  await expectSummaryCard(r, 'a reading under the fill')
  const log = logOf(r.files)
  expect(/rail: the rows read \(106500\) are under the live fill \(347200\) with no response since: the fill is dropped/.test(log), `logged, got ${log.split('\n').slice(-3).join(' | ')}`).toBe(true)
})

test(`rows read a little under the live fill keep it: only a window that shrank drops it (0.20.3)`, { timeoutMs: 30000 }, async ($, on) => {
  const r = await shrinkRig($, on)
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
  await r.clock.settle()

  r.usage.breakdown = r.readingOf(276_700)
  await r.clock.advance(6_000)
  await r.v.press({ key: 'group-sec-context' })
  await r.v.press({ key: 'group-sec-context' })
  await r.clock.settle()
  expect(await r.v.find({ type: 'Text', text: /^347\.2k \/ 400k$/ }), 'the live fill still heads').toBeDefined()
  expect(hasRun(await textsOf(r.v), ['Since last update', '4k', '1.0%']), 'the difference as its row').toBe(true)
})

test(`withLive: more than the reading is "Since last update", from the free space then the buffer; less leaves the reading`, () => {
  const row = (name: string, kind: RailRow['kind'], tokens: number): RailRow => ({ name, kind, tokens, color: 'inactive' })
  const rows = [row('Messages', 'used', 100_000), row('System tools', 'used', 20_000), row('Free space', 'free', 247_000), row('Autocompact buffer', 'buffer', 33_000)]
  const tokens = (rs: RailRow[]) => Object.fromEntries(rs.map(r => [r.name, r.tokens]))
  expect(tokens(withLive(rows, 120_000, null).rows), 'no live figure').toEqual(tokens(rows))
  expect(withLive(rows, 120_000, null).used, 'no live figure: the reading heads').toBe(120_000)
  expect(tokens(withLive(rows, 120_000, 130_000).rows), 'grown').toEqual({ Messages: 100_000, 'System tools': 20_000, 'Since last update': 10_000, 'Free space': 237_000, 'Autocompact buffer': 33_000 })
  expect(withLive(rows, 120_000, 130_000).used, 'grown: the live fill heads').toBe(130_000)
  expect(tokens(withLive(rows, 120_000, 90_000).rows), 'shrunk: as read').toEqual(tokens(rows))

  expect(withLive(rows, 120_000, 90_000).used, 'shrunk: the live fill heads').toBe(90_000)

  expect(tokens(withLive(rows, 120_000, 377_000).rows), 'past the free space').toEqual({ Messages: 100_000, 'System tools': 20_000, 'Since last update': 257_000, 'Free space': 0, 'Autocompact buffer': 23_000 })
  expect(withLive(rows, 120_000, 377_000).used, 'past the free space: the live fill heads').toBe(377_000)
})

test(`railColours: the chart's colours by size while 6 slices fit, else the first 5 less since and buffer, the rest grey (0.11.12)`, () => {
  const row = (name: string, kind: RailRow['kind'], tokens: number): RailRow => ({ name, kind, tokens, color: 'inactive' })

  const seven = ['Messages', 'System tools', 'MCP tools', 'Skills', 'System prompt', 'Memory files', 'MCP server instructions'].map((n, i) => row(n, 'used', 300_000 - i * 1000))
  const since = row('Since last update', 'used', 3_300)
  const buffer = row('Autocompact buffer', 'buffer', 33_000)
  const free = row('Free space', 'free', 7_700)
  const all = [...seven, since, buffer, free]
  const c = railColours(all)
  expect(all.map(c), 'with a since row').toEqual(['#338CED', '#E76624', '#00A888', '#959595', '#959595', '#959595', '#959595', '#959595', 'rgba(128,128,128,0.67)', 'rgba(128,128,128,0.175)'])

  const noSince = [...seven, buffer, free]
  expect(noSince.map(railColours(noSince)).slice(0, 5), 'no since row').toEqual(['#338CED', '#E76624', '#00A888', '#D28E05', '#959595'])

  const few = [row('Skills', 'used', 50_000), row('Messages', 'used', 20_000), buffer, free]
  expect(few.map(railColours(few)).slice(0, 2), 'by size, not by name').toEqual(['#338CED', '#E76624'])
})

test(`untilText: "Auto-compacts soon" under 30k, else two significant digits cut, as the app's rail`, () => {
  expect(untilText(29_999)).toBe('Auto-compacts soon')
  expect(untilText(7_700)).toBe('Auto-compacts soon')
  expect(untilText(30_000)).toBe('30k until auto-compact')
  expect(untilText(110_950)).toBe('110k until auto-compact')
  expect(untilText(169_900)).toBe('160k until auto-compact')
  expect(untilText(39_999)).toBe('39k until auto-compact')
})

test(`a reading's age is worded as the app's: "just now" under a minute, minutes rounded, from an hour whole hours, from a day whole days (0.11.12)`, () => {
  expect(ageMinutes(0), 'nothing').toBe(0)
  expect(ageMinutes(59_999), 'under a minute').toBe(0)
  expect(ageMinutes(60_000), 'a minute').toBe(1)
  expect(ageMinutes(89_000), '89 s rounds down').toBe(1)
  expect(ageMinutes(90_000), '90 s rounds up').toBe(2)
  expect(ageText(0)).toBe('just now')
  expect(ageText(1)).toBe('1 minute ago')
  expect(ageText(2)).toBe('2 minutes ago')
  expect(ageText(59)).toBe('59 minutes ago')
  expect(ageText(60)).toBe('1 hour ago')
  expect(ageText(89), '89 minutes rounds to one hour').toBe('1 hour ago')
  expect(ageText(90), '90 minutes rounds to two').toBe('2 hours ago')
  expect(ageText(23 * 60), 'the last whole hours').toBe('23 hours ago')
  expect(ageText(24 * 60)).toBe('1 day ago')
  expect(ageText(36 * 60)).toBe('2 days ago')
  expect(ageText(3 * 24 * 60)).toBe('3 days ago')
})

test(`the reading's total is its rows in the window added up when it lists the free space, else the engine's own total (0.11.12)`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock, usage } = rig(on, {})

  usage.breakdown = breakdownOf({ totalTokens: 208_000, percentage: 52 })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^203\.6k \/ 400k$/ }), 'the free space is listed: the rows added up').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^51% used$/ }), 'its percent').toBeDefined()

  expect(await v.find({ type: 'Text', text: /^160k until auto-compact$/ }), 'left by the header figure').toBeDefined()

  const noFree = breakdownOf().categories.filter(c => c.kind !== 'free')
  usage.breakdown = breakdownOf({ categories: noFree, totalTokens: 208_000, percentage: 52 })
  await firstLook($, clock, 'desktop')
  expect(await v.find({ type: 'Text', text: /^208k \/ 400k$/ }), 'no free space row: the engine\'s total').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^52% used$/ }), 'its percent').toBeDefined()
})

test(`each response, the main chat's or a helper's, moves both rings at once, with no wait for the turn's end (0.11.6)`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock, usage } = rig(on, {})
  on('turn.step', async function* ($, e) {
    const { turnId, index } = e as { turnId: string; index: number }
    return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use' } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  let index = 0
  const step = async (agentId?: string) => {
    index += 1
    const s = $.turn.step({ turnId: 'm1', index, model: 'claude-opus-5-5', messageCount: 2, ...(agentId ? { agentId } : {}) } as never)
    for await (const chunk of s) void chunk
    await clock.settle()
  }
  const hour = 3_600_000
  const reading = (five: number, week: number) => [
    { kind: 'five_hour', percentUsed: five, resetsAt: new Date(clock.now() + 2 * hour).toISOString() },
    { kind: 'seven_day', percentUsed: week, resetsAt: new Date(clock.now() + 50 * hour).toISOString() },
  ]

  const pctOf = async (id: string) => (await usageCells(v, id))?.[1]

  usage.rateLimits = reading(4, 36)
  await step()
  expect(await pctOf('five_hour'), 'the first response').toBe('4%')
  expect(await pctOf('seven_day'), 'the weekly ring with it').toBe('36%')
  usage.rateLimits = reading(16.2, 37.5)
  await step()
  expect(await pctOf('five_hour'), 'the next response, mid-turn, no session.measure').toBe('17%')
  expect(await pctOf('seven_day'), 'the weekly ring too').toBe('38%')
  usage.rateLimits = reading(18, 38)
  await step('agent-a1')
  expect(await pctOf('five_hour'), "a helper's response moves it too").toBe('18%')
})

test(`a crab is a few paths, not a rect per pixel: a chat with dozens of helpers stays drawable (0.11.8)`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  for (const n of [1, 2]) await $.agent.spawn({ tool_use_id: `s${n}`, prompt: 'x', description: `Helper ${n}`, subagentType: 'general-purpose' } as never)
  await $.turn.complete({ answer: 'ok', agentId: 'agent-a2', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't2' } as never)
  await clock.advance(6_000)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const pets = (await v.findAll({ type: 'Svg' })).filter(p => String(p.props.alt).startsWith('Claude crab')).map(p => String(p.props.source))
  const running = pets.find(s => s.includes('<style>')) ?? ''
  const still = pets.find(s => !s.includes('<style>')) ?? ''

  expect(running.length, 'a running crab, four frames').toBeLessThan(4_000)
  expect(still.length, 'a standing crab').toBeLessThan(1_000)
  expect(running.includes('<rect'), 'no rect per pixel').toBe(false)
  expect((running.match(/<path /g) ?? []).length, 'outline, body and eyes per frame').toBe(12)
})

test(`a pane draw that fails says so in the pane and the log, never a blank pane (0.11.6)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()

  stateBreak.key = 'helpers'
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: 'Side Panel could not draw' }), 'the pane says so').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^failed: .*filter/ }), 'with the reason').toBeDefined()
  const logged = Object.entries(files).find(([k]) => slash(k).endsWith('side-panel.log'))?.[1] ?? ''
  expect(logged, 'and the log has it').toMatch(/draw failed: .*filter/)
})

test(`the main chat's tokens are counted from its transcript once: each response once, a helper's lines and other rows left out`, async () => {
  const row = (o: object) => JSON.stringify(o)
  const u = (input: number, out: number, read: number, write: number) => ({ input_tokens: input, output_tokens: out, cache_read_input_tokens: read, cache_creation_input_tokens: write })
  const text = [
    row({ type: 'user', message: { role: 'user', content: 'hi' } }),

    row({ type: 'assistant', isSidechain: false, message: { id: 'msg_1', usage: u(10, 5, 1000, 200) } }),
    row({ type: 'assistant', isSidechain: false, message: { id: 'msg_1', usage: u(10, 40, 1000, 200) } }),
    row({ type: 'assistant', isSidechain: false, message: { id: 'msg_2', usage: u(3, 7, 1250, 0) } }),

    row({ type: 'assistant', isSidechain: true, message: { id: 'msg_3', usage: u(1, 1, 9000, 0) } }),
    '{"type":"assistant","message":{"id":"msg_4","usage":{"input_tok',
  ].join('\n')
  expect(mainTokensOf(text)).toBe(10 + 40 + 1000 + 200 + (3 + 7 + 1250))
  expect(mainTokensOf('')).toBe(0)
})

test(`a transcript fed in pieces counts as the whole file, a line cut between two pieces included (0.9.0)`, async () => {
  const row = (o: object) => JSON.stringify(o)
  const u = (input: number, out: number, read: number, write: number) => ({ input_tokens: input, output_tokens: out, cache_read_input_tokens: read, cache_creation_input_tokens: write })
  const text = [
    row({ type: 'assistant', isSidechain: false, message: { id: 'msg_1', usage: u(10, 40, 1000, 200) } }),
    row({ type: 'assistant', isSidechain: false, message: { id: 'msg_2', usage: u(3, 7, 1250, 0) } }),
    row({ type: 'assistant', isSidechain: false, message: { id: 'msg_3', usage: u(1, 2, 3, 4) } }),
  ].join(String.fromCharCode(10))
  for (const size of [1, 7, 50, 333]) {
    const counter = transcriptCounter()
    for (let i = 0; i < text.length; i += size) counter.push(text.slice(i, i + size))
    expect(counter.total(), `pieces of ${size}`).toBe(mainTokensOf(text))
  }
  expect(mainTokensOf(text)).toBe(1250 + 1260 + 10)
})

test(`the main chat's working spans: from the user's message to the end of the turn, tool calls inside it, idle between turns`, async () => {
  const at = (min: number) => new Date(Date.UTC(2026, 9, 28, 5, min)).toISOString()
  const t = (min: number) => Date.parse(at(min))
  const line = (o: object) => JSON.stringify(o)
  const user = (min: number, content: unknown, extra: object = {}) => line({ type: 'user', timestamp: at(min), message: { role: 'user', content }, ...extra })
  const said = (min: number, stop: string | null, extra: object = {}) => line({ type: 'assistant', timestamp: at(min), message: { id: `m${min}`, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }, ...extra })
  const text = [
    user(0, 'build it'),
    said(1, 'tool_use'),
    user(4, [{ type: 'tool_result', content: 'ok' }]),
    said(6, 'end_turn'),

    user(20, 'reminder', { isMeta: true }),
    user(30, [{ type: 'text', text: 'and the title' }]),

    said(32, 'tool_use', { isSidechain: true }),
    said(33, 'tool_use'),

    user(35, [{ type: 'tool_result', content: 'ok' }]),
  ].join(String.fromCharCode(10))
  const counter = transcriptCounter()
  counter.push(text)
  expect(counter.spans()).toEqual([[t(0), t(6)], [t(30), t(35)]])
  expect(counter.total(), 'the tokens still count, the helper line left out').toBe(3)
})

test(`the chat's last reply: the newest response a model wrote, not a helper's, not the app's own "No response requested." (0.14.8)`, async () => {
  const at = (min: number) => new Date(Date.UTC(2026, 10, 4, 5, min)).toISOString()
  const t = (min: number) => Date.parse(at(min))
  const line = (o: object) => JSON.stringify(o)
  const said = (min: number, extra: object = {}, model = 'claude-opus-5-5') =>
    line({ type: 'assistant', timestamp: at(min), message: { id: `m${min}`, model, stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }, ...extra })
  const text = [
    line({ type: 'user', timestamp: at(0), message: { role: 'user', content: 'build it' } }),
    said(2),

    said(9, { isSidechain: true }),

    said(50, {}, '<synthetic>'),

    line({ type: 'user', timestamp: at(51), message: { role: 'user', content: 'and the title' } }),

    line({ type: 'last-prompt' }),
  ].join(String.fromCharCode(10))
  for (const size of [1, 13, 10_000]) {
    const counter = transcriptCounter()
    for (let i = 0; i < text.length; i += size) counter.push(text.slice(i, i + size))
    expect(counter.lastReply(), `pieces of ${size}: the reply at 5:02`).toBe(t(2))
  }
  const none = transcriptCounter()
  none.push(line({ type: 'user', timestamp: at(0), message: { role: 'user', content: 'hi' } }))
  expect(none.lastReply(), 'a chat with no reply yet').toBeNull()
})

test(`overlapping spans count once: the main chat and two helpers at the same time are one stretch of time`, async () => {
  const min = 60_000
  expect(unionMs([[0, 10 * min], [5 * min, 20 * min], [6 * min, 8 * min]])).toBe(20 * min)
  expect(unionMs([[0, 10 * min], [30 * min, 35 * min]]), 'a gap is left out').toBe(15 * min)
  expect(unionMs([]), 'nothing').toBe(0)
})

test(`Total time: the minutes the main chat or a helper worked, overlaps once, in place of the helpers' Time (desktop)`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const timeTile = async () => {
    const texts = await textsOf(v)
    const i = texts.indexOf('Total time')
    return i < 0 ? null : texts[i + 1] ?? null
  }
  expect(await timeTile(), 'nothing worked yet').toBe('under 1 min')

  await $.prompt.submit({ text: 'research it with a subagent', asUser: true } as never)
  await clock.settle()
  await clock.advance(5 * 60_000)
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Research the topic', subagentType: 'general-purpose' } as never)
  await clock.settle()
  await clock.advance(5 * 60_000)
  await $.turn.complete({ answer: 'Started.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
  await clock.settle()
  expect(await timeTile(), 'the main turn: 10 min').toBe('10 min')
  await clock.advance(15 * 60_000)
  expect(await timeTile(), 'the helper alone after it: 25 min, never 10 + 20').toBe('25 min')
  await $.turn.complete({ answer: 'Found it.', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await clock.settle()

  await clock.advance(30 * 60_000)
  expect(await timeTile(), 'idle time is not counted').toBe('25 min')
  expect((await textsOf(v)).includes('Time'), 'no helpers-only Time tile').toBe(false)
})

test(`clock times read AM/PM everywhere`, async () => {
  expect(clockText(new Date(2026, 9, 28, 0, 5))).toBe('12:05 AM')
  expect(clockText(new Date(2026, 9, 28, 9, 30))).toBe('9:30 AM')
  expect(clockText(new Date(2026, 9, 28, 12, 0))).toBe('12:00 PM')
  expect(clockText(new Date(2026, 9, 28, 18, 20))).toBe('6:20 PM')
})

type Saved = { startedAt?: string; steps: { status: string }[]; app?: { statuses: string[] } }

const savedPlan = (files: Record<string, string>) => {
  const keys = Object.keys(files).filter(k => slash(k).endsWith('/.claude/mods-state/plan-sess1.json'))
  return JSON.parse(files[keys.find(k => !k.startsWith('*')) ?? keys[0]!]!) as Saved
}

const letters = (statuses: string[] | undefined) => (statuses ?? []).map(s => s[0]).join('')
const shownOf = (files: Record<string, string>) => letters(savedPlan(files).steps.map(st => st.status))
const keptOf = (files: Record<string, string>) => letters(savedPlan(files).app?.statuses)

async function attachAs($: unknown, clock: { settle: () => Promise<unknown> }, surface: string) {
  await ($ as { session: { attach: (e: object) => Promise<unknown> } }).session.attach({ surface, clientId: `${surface}:default` })
  await clock.settle()
}

test(`the desktop showing the chat opens the pane, Environment folded; a phone joining, hidden or off opens nothing (desktop)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { opened, clock } = rig(on, files)
  await $.session.start({ source: 'resume', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  expect(opened, 'nothing while no surface shows the chat').toEqual([])
  await attachAs($, clock, 'mobile')
  expect(opened, 'a phone joining opens nothing').toEqual([])
  await attachAs($, clock, 'desktop')
  expect(opened, 'the desktop showing the chat opens it').toEqual(['helpers'])
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect((await v.find({ key: 'group-sec-env' }))?.text ?? '', 'opened by itself: Environment folded').toContain('▸')

  files['*/.claude/mods/switches.json'] = JSON.stringify({ 'side-panel:hidden': true })
  await clock.advance(3_100)
  await attachAs($, clock, 'desktop')
  expect(opened, 'hidden: the next look opens nothing').toEqual(['helpers'])
  files['*/.claude/mods/switches.json'] = JSON.stringify({ 'side-panel': false })
  await clock.advance(3_100)
  await attachAs($, clock, 'desktop')
  expect(opened, 'off: nothing either').toEqual(['helpers'])
})

test(`a chat too narrow for it: the pane waits undrawn from the first look, the refusal is logged, and the user's first prompt opens it (desktop)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { opened, clock, pane, seen } = rig(on, files)

  seen.intro = true
  pane.placed = false
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await attachAs($, clock, 'desktop')
  expect(opened, 'tried with the first look').toEqual(['helpers'])
  expect(logOf(files), 'the refusal is logged').toContain('not placed: opened unasked under 144 columns')
  pane.placed = true
  await $.prompt.submit({ text: 'Fix the typo in the title', asUser: true } as never)
  await clock.settle()
  expect(opened, "the user's prompt opens the waiting pane").toEqual(['helpers', 'helpers'])
})

test(`the 5h ring is the app's blue, its yellow from RING_WARN_AT, its red from RING_DANGER_AT`, () => {
  const stroke = (p: number) => /<circle[^>]*stroke="(#[0-9A-Fa-f]{6})"[^>]*stroke-dasharray/.exec(ringSvg(36, p))?.[1]
  expect(stroke(10), 'low: blue').toBe('#257DE0')
  expect(stroke(RING_WARN_AT - 1), 'just under: blue').toBe('#257DE0')
  expect(stroke(RING_WARN_AT), 'warn: yellow').toBe(RING_WARN)
  expect(stroke(RING_DANGER_AT - 1), 'just under danger: yellow').toBe(RING_WARN)
  expect(stroke(RING_DANGER_AT), 'danger: red').toBe(RING_DANGER)
  expect(stroke(100), 'full: red').toBe(RING_DANGER)
  expect(ringSvg(36, 0).includes('stroke-dasharray'), 'empty: no arc').toBe(false)
})

test(`the 5h percent is rounded up as the app's: 74.2% reads "75% used" with the yellow ring, 89.4% "90% used" with the red`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const resetsAt = new Date(clock.now() + 2 * 3_600_000).toISOString()
  const measure = async (percentUsed: number) => {
    await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed, resetsAt }], cost: { usd: 1.5 }, changed: ['rateLimits'] } as never)
    await clock.settle()
  }
  const ringOf = async (n: number) => String((await v.findAll({ type: 'Svg' })).find(s => s.props.alt === `5h session: ${n}% used`)?.props.source)
  await measure(74.2)
  expect((await usageCells(v, 'five_hour'))?.[1], 'rounded up, as the app').toBe('75%')
  expect(await ringOf(75), 'yellow from 75%').toContain(RING_WARN)
  await measure(89.4)
  expect((await usageCells(v, 'five_hour'))?.[1], 'rounded up again').toBe('90%')
  expect(await ringOf(90), 'red from 90%').toContain(RING_DANGER)
  await measure(40)
  expect(await ringOf(40), 'back to blue').toContain('#257DE0')
})

const SHARED_END = '/.claude/mods-state/side-panel-five-hour-acct-1.json'

const sharedKey = (files: Record<string, string>) => Object.keys(files).find(k => slash(k).endsWith(SHARED_END) && !k.startsWith('*'))

test(`a chat's 5h reading is shared for its account, with its reset time and when it was read`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  expect(sharedKey(files), 'no reading yet: nothing shared').toBeUndefined()
  const resetsAt = new Date(clock.now() + 2 * 3_600_000).toISOString()
  await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 31.2, resetsAt }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
  await clock.settle()
  const shared = JSON.parse(files[sharedKey(files) ?? ''] ?? '{}') as { percent?: number; resetsAt?: number; at?: number }
  expect(shared.percent, 'the figure as the card shows it').toBe(32)
  expect(shared.resetsAt, 'its reset time').toBe(Date.parse(resetsAt))
  expect(shared.at, 'when it was read').toBe(clock.now())
})

test(`no account: a reading is not shared`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const resetsAt = new Date(clock.now() + 2 * 3_600_000).toISOString()
  await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 31, resetsAt }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
  await clock.settle()
  expect(Object.keys(files).some(k => k.includes('side-panel-five-hour')), 'nothing shared').toBe(false)
})

test(`a chat just restarted draws the shared 5h reading at once; a newer one replaces it, an older one never does`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  const hour = 3_600_000
  files[`*${SHARED_END}`] = JSON.stringify({ percent: 44, resetsAt: clock.now() + hour, at: clock.now() - 60_000 })
  await $.session.start({ source: 'resume', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const five = async () => (await usageCells(v, 'five_hour'))?.[1]
  expect(await five(), 'the shared reading, before any of its own').toBe('44%')
  const ring = (await v.findAll({ type: 'Svg' })).find(s => s.props.alt === '5h session: 44% used')
  expect(ring, 'with the ring').toBeDefined()

  files[`*${SHARED_END}`] = JSON.stringify({ percent: 47, resetsAt: clock.now() + hour, at: clock.now() })
  await clock.advance(3_100)
  expect(await five(), "another chat's newer reading").toBe('47%')

  await clock.advance(60_000)
  await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 50, resetsAt: new Date(clock.now() + hour).toISOString() }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
  await clock.settle()
  expect(await five(), 'its own reading').toBe('50%')
  files[sharedKey(files)!] = JSON.stringify({ percent: 10, resetsAt: clock.now() + hour, at: clock.now() - 30 * 60_000 })
  await clock.advance(3_100)
  expect(await five(), 'an older shared reading never replaces it').toBe('50%')
})

const DAY = /(Sun|Mon|Tue|Wed|Thu|Fri|Sat)/.source
const TIME = /\d{1,2}:\d\d [AP]M/.source

test(`the weekly ring sits at the 5h ring's right, with the same rounding and colours, its words fitted to its half`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const hour = 3_600_000
  const measure = async (week: number) => {
    const rateLimits = [
      { kind: 'five_hour', percentUsed: 3.2, resetsAt: new Date(clock.now() + 2 * hour).toISOString() },
      { kind: 'seven_day', percentUsed: week, resetsAt: new Date(clock.now() + 4 * 24 * hour).toISOString() },
    ]
    await $.session.measure({ context: { window: 400_000 }, rateLimits, cost: { usd: 1 }, changed: ['rateLimits'] } as never)
    await clock.settle()
  }
  await measure(41.2)

  const narrow = await mountPane($, 'desktop', 44)
  await clock.settle()
  const svgs = (await narrow.findAll({ type: 'Svg' })).map(s => String(s.props.alt))
  const five = svgs.indexOf('5h session: 4% used')
  const week = svgs.indexOf('Weekly: 42% used')
  expect(five >= 0 && week > five, 'the weekly row right after the 5h one').toBe(true)
  const fiveCells = await usageCells(narrow, 'five_hour')
  expect(fiveCells?.slice(0, 2), 'the 5h name and percent').toEqual(['5h session', '4%'])
  expect(new RegExp(`^${TIME}$`).test(fiveCells?.[2] ?? ''), `then when it ends: ${fiveCells?.join(' | ')}`).toBe(true)
  const weekCells = await usageCells(narrow, 'seven_day')
  expect(weekCells?.slice(0, 2), 'the weekly name and percent').toEqual(['Weekly', '42%'])
  expect(new RegExp(`^${DAY} ${TIME}$`).test(weekCells?.[2] ?? ''), 'then its day and time').toBe(true)
  await narrow.unmount()

  const wide = await mountPane($, 'desktop', 110)
  await clock.settle()
  expect((await usageCells(wide, 'seven_day'))?.slice(0, 2), 'the same row on a wide pane').toEqual(['Weekly', '42%'])

  const weekRing = async (n: number) => String((await wide.findAll({ type: 'Svg' })).find(s => s.props.alt === `Weekly: ${n}% used`)?.props.source)
  await measure(80)
  expect(await weekRing(80), 'yellow from 75%').toContain(RING_WARN)
  await measure(95)
  expect(await weekRing(95), 'red from 90%').toContain(RING_DANGER)

  await $.session.measure({
    context: { window: 400_000 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 95, resetsAt: new Date(clock.now() + hour).toISOString() }],
    cost: { usd: 1 },
    changed: ['rateLimits'],
  } as never)
  await clock.settle()
  await clock.advance(hour + 1000)
  expect((await wide.findAll({ type: 'Svg' })).some(s => s.props.alt === 'Weekly: a new window'), 'weekly past its reset').toBe(true)
})

test(`only a weekly reading: its ring alone, with the whole width`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop', 51)
  await clock.settle()
  const resetsAt = new Date(clock.now() + 3 * 24 * 3_600_000).toISOString()
  await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'seven_day', percentUsed: 12, resetsAt }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
  await clock.settle()

  const cells = await usageCells(v, 'seven_day')
  expect(cells?.slice(0, 2), 'its name and percent').toEqual(['Weekly', '12%'])
  expect(new RegExp(`^${DAY} ${TIME}$`).test(cells?.[2] ?? ''), 'and its end').toBe(true)
  expect(await usageCells(v, 'five_hour'), 'no 5h row without its reading').toBeNull()
})

const WEEK_END = '/.claude/mods-state/side-panel-seven-day-acct-1.json'

test(`the weekly reading is shared for the account in its own file, and a chat just restarted draws it at once`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  const hour = 3_600_000
  files[`*${WEEK_END}`] = JSON.stringify({ percent: 33, resetsAt: clock.now() + 50 * hour, at: clock.now() - 60_000 })
  await $.session.start({ source: 'resume', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect((await v.findAll({ type: 'Svg' })).some(s => s.props.alt === 'Weekly: 33% used'), 'the shared weekly reading, before any of its own').toBe(true)

  const resetsAt = new Date(clock.now() + 50 * hour).toISOString()
  await $.session.measure({
    context: { window: 400_000 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 10, resetsAt: new Date(clock.now() + hour).toISOString() },
      { kind: 'seven_day', percentUsed: 34.1, resetsAt },
    ],
    cost: { usd: 1 },
    changed: ['rateLimits'],
  } as never)
  await clock.settle()
  const own = Object.keys(files).find(k => slash(k).endsWith(WEEK_END) && !k.startsWith('*'))
  const shared = JSON.parse(files[own ?? ''] ?? '{}') as { percent?: number; resetsAt?: number; at?: number }
  expect(shared.percent, 'its own reading, shared').toBe(35)
  expect(shared.resetsAt, 'its reset time').toBe(Date.parse(resetsAt))
  expect(Object.keys(files).some(k => slash(k).endsWith('/.claude/mods-state/side-panel-five-hour-acct-1.json')), 'the 5h file as before').toBe(true)
})

function usageAnswer(five: number, fiveEnd: number, week: number, weekEnd: number) {
  return {
    plan: {
      status: 'ok',
      plan: 'Team',
      windows: [
        { label: '5-hour limit', percentUsed: five, resetsAt: new Date(fiveEnd - 459).toISOString(), resetsIn: '4h 50m' },
        { label: 'Weekly · all models', percentUsed: week, resetsAt: new Date(weekEnd - 459).toISOString(), resetsIn: '2d 14h' },
        { label: 'Weekly · Fable', percentUsed: 0, resetsAt: new Date(weekEnd).toISOString(), resetsIn: '2d 14h' },
      ],
      extraUsage: { enabled: false, currency: 'USD' },
    },
    context: { session: 'self', status: 'ok', tokensUsed: 1000, contextWindow: 444_000, percentUsed: 0 },
  }
}

test(`the app's usage card read as the engine's windows: the 5-hour one and the all-models weekly, on the whole second`, () => {
  const fiveEnd = Date.parse('2026-11-04T13:40:00.000Z')
  const weekEnd = Date.parse('2026-11-06T23:00:00.000Z')
  expect(polledLimits(usageAnswer(4, fiveEnd, 78, weekEnd))).toEqual([
    { kind: 'five_hour', percentUsed: 4, resetsAt: '2026-11-04T13:40:00.000Z' },
    { kind: 'seven_day', percentUsed: 78, resetsAt: '2026-11-06T23:00:00.000Z' },
  ])
  const late = { plan: { status: 'ok', windows: [{ label: '5-hour limit', percentUsed: 12, resetsAt: '2026-11-04T13:40:00.105Z' }] } }
  expect(polledLimits(late), 'a few ms after the second, as the app said at 2:39 PM').toEqual([{ kind: 'five_hour', percentUsed: 12, resetsAt: '2026-11-04T13:40:00.000Z' }])
  expect(polledLimits({ plan: { status: 'unavailable', windows: [] } }), 'unavailable').toBeNull()
  expect(polledLimits({ plan: { status: 'not_applicable' } }), 'no plan limits').toBeNull()
  expect(polledLimits(undefined), 'no answer').toBeNull()
  const perModel = { plan: { status: 'ok', windows: [{ label: 'Weekly · Fable', percentUsed: 3 }, { label: 'Weekly · Opus', percentUsed: 9 }] } }
  expect(polledLimits(perModel), 'per-model weeklies only').toBeNull()
  expect(polledLimits({ plan: { status: 'ok', windows: [{ label: 'Weekly limit', percentUsed: 12 }] } }), 'one weekly, whatever its name').toEqual([{ kind: 'seven_day', percentUsed: 12 }])
  expect(pollKind('5-hour limit', 2)).toBe('five_hour')
  expect(pollKind('Five hour', 0)).toBe('five_hour')
  expect(pollKind('Weekly · Fable', 2)).toBeNull()
  expect(answersOf({ content: [{ type: 'text', text: '{"a":1}' }] })).toEqual([{ a: 1 }])
  expect(answersOf({ content: [{ type: 'text', text: 'Session none not found.' }] }), 'not JSON').toEqual([])
  expect(answersOf({ content: [{ type: 'text', text: 'Usage: {"a":1} (read now)' }] }), 'an object inside words').toEqual([{ a: 1 }])
  expect(answersOf({ structuredContent: { result: { b: 2 } }, content: [{ type: 'text', text: '{"c":3}' }] }), 'structured, inside it, then the text').toEqual([{ result: { b: 2 } }, { b: 2 }, { c: 3 }])
  expect(answerSketch({ structuredContent: { x: 1, y: 2 }, content: [{ type: 'text', text: 'hello\n  world' }] })).toBe('structured keys x,y; text "hello world"')
  expect(answerSketch({ content: [] })).toBe('no structured result; text ""')
})

test(`a reading that holds is shared again with its new time once a minute, never more often (0.15.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)

  on('mcp.call', async () => ({ deny: 'MCP server "ccd_session_mgmt" not found' }) as never)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const hour = 3_600_000
  const resetsAt = new Date(clock.now() + 2 * hour).toISOString()
  const measure = () => $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 31.2, resetsAt }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
  const sharedAt = () => (JSON.parse(files[sharedKey(files) ?? ''] ?? '{}') as { at?: number }).at
  await measure()
  await clock.settle()
  const first = clock.now()
  expect(sharedAt(), 'the first reading').toBe(first)
  await clock.advance(30_000)
  await measure()
  await clock.settle()
  expect(sharedAt(), 'the same figures half a minute later: not written again').toBe(first)
  await clock.advance(31_000)
  await measure()
  await clock.settle()
  expect(sharedAt(), 'a minute later: written again with the new time').toBe(clock.now())
})

test(`an idle chat asks the app for the account's limits once its newest reading is a minute old, and shares them (0.15.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  const hour = 3_600_000
  const fiveEnd = clock.now() + 2 * hour
  const weekEnd = clock.now() + 50 * hour
  const app = { five: 40, week: 60 }
  const calls: string[] = []
  on('mcp.call', async ($, e) => {
    const { server, tool } = e as { server: string; tool: string }
    calls.push(`${server}/${tool}`)
    return { value: { content: [{ type: 'text', text: JSON.stringify(usageAnswer(app.five, fiveEnd, app.week, weekEnd)) }], isError: false } } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')

  await $.session.measure({
    context: { window: 400_000 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 41.3, resetsAt: new Date(fiveEnd).toISOString() },
      { kind: 'seven_day', percentUsed: 59.2, resetsAt: new Date(weekEnd).toISOString() },
    ],
    cost: { usd: 1 },
    changed: ['rateLimits'],
  } as never)
  await clock.settle()
  await clock.advance(50_000)
  expect(calls, 'a reading under a minute old: the app is not asked').toEqual([])

  await clock.advance(15_000)
  expect(calls, 'a minute old: asked once').toEqual(['ccd_session_mgmt/get_usage'])
  const shared = (end: string) => JSON.parse(files[Object.keys(files).find(k => slash(k).endsWith(end) && !k.startsWith('*')) ?? ''] ?? '{}') as { percent?: number; resetsAt?: number; at?: number }
  expect(shared(SHARED_END).percent, "the app's 40 is under the card's 42 in the same window: 42 stays").toBe(42)
  expect(shared(SHARED_END).resetsAt, 'its reset time on the whole second').toBe(fiveEnd)
  expect(clock.now() - (shared(SHARED_END).at ?? 0), 'with the time of the call (the tick of the minute, 3 s apart)').toBeLessThanOrEqual(6_000)
  expect(shared(WEEK_END).percent, 'the weekly').toBe(60)
  expect(shared(WEEK_END).resetsAt, "the weekly's reset time").toBe(weekEnd)
  const pollLines = () => (files[Object.keys(files).find(k => slash(k).endsWith('/.claude/mods-logs/side-panel.log')) ?? ''] ?? '').split('\n').filter(l => l.includes('poll:'))
  expect(pollLines(), 'one log line for the first answer').toHaveLength(1)
  expect(pollLines()[0], "with the app's own figures").toContain('poll: the app answers (five_hour 40%, seven_day 60%)')

  app.five = 47
  await clock.advance(61_000)
  expect(calls, 'asked again a minute later').toHaveLength(2)
  expect(shared(SHARED_END).percent).toBe(47)
  expect(pollLines(), 'no line for the next answers').toHaveLength(1)
  expect((await usageCells(v, 'five_hour'))?.[1], 'the ring').toBe('47%')

  for (let i = 0; i < 4; i++) {
    await clock.advance(40_000)
    await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 48, resetsAt: new Date(fiveEnd).toISOString() }, { kind: 'seven_day', percentUsed: 61, resetsAt: new Date(weekEnd).toISOString() }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
    await clock.settle()
  }
  expect(calls, 'while the chat answers: only the Fable ring is asked for, once a minute').toHaveLength(4)
})

test(`a chat's start never stamps the engine's last reading as just read, and asks the app at once when the account's is old (0.15.1)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock, usage } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  const hour = 3_600_000
  const fiveEnd = clock.now() + 3 * hour
  const weekEnd = clock.now() + 40 * hour

  files[`*${SHARED_END}`] = JSON.stringify({ percent: 48, resetsAt: fiveEnd, at: clock.now() - 10 * 60_000 })
  files[`*${WEEK_END}`] = JSON.stringify({ percent: 97, resetsAt: weekEnd, at: clock.now() - 10 * 60_000 })
  usage.rateLimits = [
    { kind: 'five_hour', percentUsed: 47.6, resetsAt: new Date(fiveEnd).toISOString() },
    { kind: 'seven_day', percentUsed: 96.2, resetsAt: new Date(weekEnd).toISOString() },
  ]
  const calls: number[] = []
  on('mcp.call', async () => {
    calls.push(clock.now())
    return { value: { content: [{ type: 'text', text: JSON.stringify(usageAnswer(53, fiveEnd, 97, weekEnd)) }], isError: false } } as never
  })
  const start = clock.now()
  await $.session.start({ source: 'resume', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  expect(sharedKey(files), 'the old reading is not written again as just read').toBeUndefined()
  await clock.advance(3_100)
  expect(calls, 'the app is asked at the first tick').toHaveLength(1)
  expect(calls[0]! - start).toBeLessThanOrEqual(3_100)
  const shared = JSON.parse(files[sharedKey(files) ?? ''] ?? '{}') as { percent?: number; at?: number }
  expect(shared.percent, "the app's figure").toBe(53)
  expect(shared.at, 'read now').toBe(calls[0])
})

test(`a failing ask (the terminal, the app's read failing) is tried after 2, 4, 8, then every 15 minutes, two log lines (0.15.2)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  const calls: number[] = []
  on('mcp.call', async () => {
    calls.push(clock.now())
    return { deny: 'MCP server "ccd_session_mgmt" not found' } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const start = clock.now()
  await clock.advance(60 * 60_000)
  const gaps = calls.map((t, i) => Math.round(((i === 0 ? t - start : t - calls[i - 1]!) / 60_000) * 10) / 10)
  expect(gaps.slice(1), 'the waits in minutes over the hour, to the 3 s tick').toEqual([2, 4, 8, 15, 15, 15])
  expect(calls[0]! - start, 'the first ask at the first tick').toBeLessThanOrEqual(3_000)
  const logKey = Object.keys(files).find(k => slash(k).endsWith('/.claude/mods-logs/side-panel.log'))
  const lines = (files[logKey ?? ''] ?? '').split('\n').filter(l => l.includes('poll:'))
  expect(lines, 'the first failure and the slow-down to 15 minutes, nothing more').toHaveLength(2)
  expect(pollWait(0)).toBe(60_000)
  expect(pollWait(3)).toBe(8 * 60_000)
  expect(pollWait(9)).toBe(15 * 60_000)
})

test(`a ring alone: the longest words that fit; text widths as measured in the panel's font`, () => {
  const at = new Date(2026, 9, 29, 11, 40).getTime()
  const week = new Date(2026, 10, 3, 9, 0).getTime()
  const chars = (n: number) => (s: string) => s.length <= n
  expect(quotaLabel('five_hour', at, false, chars(40))).toBe('5h session · resets at 11:40 AM')
  expect(quotaLabel('five_hour', at, false, chars(20))).toBe('5h · resets 11:40 AM')
  expect(quotaLabel('five_hour', at, false, chars(13))).toBe('5h · 11:40 AM')
  expect(quotaLabel('five_hour', at, true, chars(40))).toBe('5h session · reset at 11:40 AM')
  expect(quotaLabel('five_hour', 0, false, chars(40))).toBe('5h session')
  expect(quotaLabel('seven_day', week, false, chars(40))).toBe('Weekly · resets Tue 9:00 AM')
  expect(quotaLabel('seven_day', week, false, chars(20))).toBe('Weekly · Tue 9:00 AM')
  expect(quotaLabel('seven_day', week, false, chars(13))).toBe('Weekly · Tue')
  expect(quotaLabel('seven_day', week, false, chars(3))).toBe('Weekly')
  expect(resetParts(week), 'the day and the time').toEqual({ day: 'Tue', time: '9:00 AM' })
  expect(resetParts(0), 'no reset time').toBeNull()

  expect(Math.abs(textPx('resets 11:40 AM') - 98.6) < 1, 'resets 11:40 AM').toBe(true)
  expect(Math.abs(textPx('Tue 9:00 AM') - 77.5) < 1, 'Tue 9:00 AM').toBe(true)
  expect(Math.abs(textPx('Wed 12:59 PM') - 89.4) < 1, 'Wed 12:59 PM').toBe(true)
})

test(`a helper card's grey line starts with its model and version, then its type: "Opus 5.5 · workflow-subagent"`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)

  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Propose the demo', subagentType: 'workflow-subagent', model: 'opus' } as never)
  await clock.settle()

  const narrow = await mountPane($, 'desktop', 44)
  await clock.settle()
  const narrowTexts = await textsOf(narrow)
  expect(narrowTexts.includes('Opus 5.5 · workflow-subagent'), `the model and the type, whole: ${narrowTexts.join(' | ')}`).toBe(true)
  await narrow.unmount()
  const wide = await mountPane($, 'desktop', 110)
  await clock.settle()
  expect((await textsOf(wide)).includes('Opus 5.5 · workflow-subagent'), 'wide: both whole').toBe(true)
})

test(`model ids read as the family and its version`, () => {
  expect(shortModel('claude-opus-5-5')).toBe('Opus 5.5')
  expect(shortModel('claude-sonnet-5-5')).toBe('Sonnet 5.5')
  expect(shortModel('claude-haiku-5-5')).toBe('Haiku 5.5')
  expect(shortModel('claude-fable-5-1')).toBe('Fable 5.1')
  expect(shortModel('claude-opus-5-5[1m]'), 'the 1M context mark left out').toBe('Opus 5.5')
  expect(shortModel('claude-sonnet-4-5-20250929'), 'a date after the version').toBe('Sonnet 4.5')
  expect(shortModel('claude-opus-4-20250514'), 'a date is no minor version').toBe('Opus 4')
  expect(shortModel('claude-3-5-sonnet-20241022'), 'the older order').toBe('Sonnet 3.5')
  expect(shortModel('us.anthropic.claude-opus-4-1-20250805-v1:0'), 'a cloud id').toBe('Opus 4.1')
  expect(shortModel('haiku'), 'an alias').toBe('Haiku')
})

test(`a command reads in plain words: the folder change skipped, an inline script named`, () => {
  const live = (c: string) => commandWords(c).live
  expect(live('cd "C:/Users/user/Documents/x" && ffprobe a.mp4')).toBe('ffprobe a.mp4')
  expect(live("cd '/tmp/a b' && cd sub && ls -la"), 'two folder changes').toBe('ls -la')
  expect(live('cd /d C:\\work && dir')).toBe('dir')
  expect(live('pushd /tmp; make')).toBe('make')
  expect(live('Set-Location -LiteralPath "C:\\w"; Get-Item x')).toBe('Get-Item x')
  expect(live('cd /tmp'), 'a lone cd stays').toBe('cd /tmp')
  expect(live("python - <<'EOF' import os EOF")).toBe('Python script')
  expect(live('cd x && python3 -c "print(1)"')).toBe('Python script')
  expect(live('"C:/Python313/python.exe" -c "print(1)"'), 'a full path to the program').toBe('Python script')
  expect(live('node -e "console.log(1)"')).toBe('Node script')
  expect(live('powershell -Command "Get-Date"')).toBe('PowerShell script')
  expect(live('bash -c "ls"'), 'capital first letter').toBe('Shell script')
  expect(live('python runtests.py side-panel'), 'a script file is a real command').toBe('python runtests.py side-panel')
  expect(live('python -u x.py -e foo'), 'a flag of the script, not of python').toBe('python -u x.py -e foo')
  expect(live('powershell -NoProfile -Command "Get-Date"'), 'after its own flags').toBe('PowerShell script')
  expect(commandWords('cd a && python3 - <<EOF x EOF').label, 'the list says it too').toBe('Python script')
  expect(commandWords('').live, 'nothing').toBe('')
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`a helper card shows its model, type and effort whole, on rows of their own when they do not fit beside the tokens and time (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    on('turn.step', async function* ($, e) {
      const { turnId, index } = e as { turnId: string; index: number }
      return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use', usage: { input_tokens: 19_800_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never
    })
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)

    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'check:rhythm', subagentType: 'workflow-subagent', model: 'opus' } as never)
    await clock.settle()
    const st = $.turn.step({ turnId: 't1', index: 1, model: 'claude-opus-5-5', effort: 'xhigh', messageCount: 2, agentId: 'agent-a1' } as never)
    for await (const chunk of st) void chunk
    await clock.advance(36 * 60_000)
    const narrow = await mountPane($, surface, 44)
    await clock.settle()
    const texts = await textsOf(narrow)
    expect(texts.includes('19.8M tokens · 36 min'), `the tokens and time on their own row: ${texts.join(' | ')}`).toBe(true)

    const i = texts.indexOf('Opus 5.5 · Extra')
    expect(i >= 0 && texts[i + 1] === 'workflow-subagent', `two rows of whole parts: ${texts.join(' | ')}`).toBe(true)
    expect(texts.some(t => t.includes('xhigh')), 'never the raw "xhigh"').toBe(false)
    expect(texts.some(t => t.startsWith('Opus') && t.includes('…')), 'nothing cut').toBe(false)
    await narrow.unmount()
    const wide = await mountPane($, surface, 110)
    await clock.settle()
    const wideTexts = await textsOf(wide)

    const at = wideTexts.indexOf('Opus 5.5 · Extra · workflow-subagent')
    expect(at >= 0 && wideTexts[at + 1] === '19.8M tokens · 36 min', `wide: on one row with the tokens and time: ${wideTexts.join(' | ')}`).toBe(true)
  })
}

test(`packParts keeps every part whole, as few rows as fit`, () => {
  const fits = (n: number) => (s: string) => s.length <= n

  expect(packParts(['Opus 5.5', 'xhigh', 'workflow-subagent'], fits(40))).toEqual(['Opus 5.5 · xhigh · workflow-subagent'])
  expect(packParts(['Opus 5.5', 'xhigh', 'workflow-subagent'], fits(32))).toEqual(['Opus 5.5 · xhigh', 'workflow-subagent'])
  expect(packParts(['Opus 5.5', 'xhigh', 'workflow-subagent'], fits(10))).toEqual(['Opus 5.5', 'xhigh', 'workflow-subagent'])
  expect(packParts(['Haiku 5.5'], fits(4))).toEqual(['Haiku 5.5'])
  expect(packParts([], fits(4))).toEqual([])
})

const nearUsd = (got: number, want: number, what: string) => expect(Math.abs(got - want), `${what}: ${got} for ${want}`).toBeLessThan(1e-9)

const BIG: FileUsage = {
  input_tokens: 1000,
  output_tokens: 2000,
  cache_read_input_tokens: 1_000_000,
  cache_creation_input_tokens: 100_000,
  cache_creation: { ephemeral_5m_input_tokens: 60_000, ephemeral_1h_input_tokens: 40_000 },
}

test(`each model's price row: input, output, cache write 5 min and 1 h, cache read, per million tokens`, () => {

  nearUsd(responseUsd('claude-opus-5-5', BIG), 0.864, 'Opus 5.5')

  nearUsd(responseUsd('claude-sonnet-5-5', BIG), 0.432, 'Sonnet 5.5')
  nearUsd(responseUsd('claude-sonnet-5', BIG), 0.532, 'Sonnet 5, its cache read 0.2')

  nearUsd(responseUsd('claude-fable-5-1', BIG), 1.91, 'Fable 5.1')

  nearUsd(responseUsd('claude-opus-4-8', BIG), 1.33, 'Opus 4.8')

  const haiku: FileUsage = { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 40_000, cache_creation: { ephemeral_1h_input_tokens: 10_000 } }
  nearUsd(responseUsd('claude-haiku-5-5', haiku), 0.00735, 'Haiku 5.5')
})

test(`Haiku 5.5 above 100k tokens of prompt (input, cache read and cache write together) takes its long-prompt prices`, () => {

  nearUsd(responseUsd('claude-haiku-5-5', { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 40_000 }), 0.0056, 'at the line')

  nearUsd(responseUsd('claude-haiku-5-5', { input_tokens: 1, output_tokens: 0, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 40_000 }), 0.0280005, 'past the line')

  nearUsd(responseUsd('claude-haiku-5-5', { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 100_001 }), 0.062500625, 'the write counts')

  nearUsd(responseUsd('claude-haiku-4-5', { input_tokens: 200_000, output_tokens: 0 }), 0.2, 'Haiku 4.5 at its one price')
})

test(`a model is named the catalog's way: dated, provider-prefixed, [1m] and Vertex ids find their row; an unknown one is Opus 5.5`, () => {
  expect(modelKey('claude-haiku-4-5-20251001')).toBe('claude-haiku-4-5')
  expect(modelKey('claude-3-5-haiku-20241022')).toBe('claude-3-5-haiku')
  expect(modelKey('us.anthropic.claude-3-5-haiku-20241022-v1:0')).toBe('claude-3-5-haiku')
  expect(modelKey('anthropic.claude-3-5-haiku-20241022-v1:0')).toBe('claude-3-5-haiku')
  expect(modelKey('claude-3-5-haiku@20241022')).toBe('claude-3-5-haiku')
  expect(modelKey('claude-opus-5-5[1m]')).toBe('claude-opus-5-5')
  expect(modelKey('Claude-Opus-5-5')).toBe('claude-opus-5-5')
  expect(modelKey('claude-sonnet-4-20250514')).toBe('claude-sonnet-4')
  expect(modelKey('claude-opus-4-1-20250805')).toBe('claude-opus-4-1')
  expect(modelKey('claude-unknown-9')).toBe('claude-opus-5-5')
  expect(modelKey('')).toBe('claude-opus-5-5')

  nearUsd(responseUsd('claude-haiku-4-5-20251001', BIG), 0.266, 'Haiku 4.5, dated')

  for (const id of ['claude-3-5-haiku-20241022', 'us.anthropic.claude-3-5-haiku-20241022-v1:0', 'claude-3-5-haiku@20241022']) nearUsd(responseUsd(id, BIG), 0.2128, id)
  nearUsd(responseUsd('claude-opus-5-5[1m]', BIG), 0.864, 'Opus 5.5 [1m]')
  nearUsd(responseUsd('claude-unknown-9', BIG), 0.864, 'an unknown model, as Opus 5.5')
})

test(`fast mode takes the model's fast prices; a model with no fast row keeps its own`, () => {

  nearUsd(responseUsd('claude-opus-5-5', { ...BIG, speed: 'fast' }), 1.728, 'Opus 5.5 fast')

  nearUsd(responseUsd('claude-opus-4-7', { ...BIG, speed: 'fast' }), 7.98, 'Opus 4.7 fast')
  nearUsd(responseUsd('claude-opus-5-5', { ...BIG, speed: 'standard' }), 0.864, 'standard speed')
  nearUsd(responseUsd('claude-sonnet-5-5', { ...BIG, speed: 'fast' }), 0.432, 'Sonnet 5.5 has no fast row')
})

test(`a cache write is priced 1 h for its hour part, clamped to the write, and 5 min for the rest`, () => {

  nearUsd(responseUsd('claude-opus-5-5', { cache_creation_input_tokens: 1000, cache_creation: { ephemeral_1h_input_tokens: 5000 } }), 0.008, 'clamped')

  nearUsd(responseUsd('claude-opus-5-5', { cache_creation_input_tokens: 1000 }), 0.005, 'no split')
  nearUsd(responseUsd('claude-opus-5-5', { cache_creation_input_tokens: 1000, cache_creation: null }), 0.005, 'a null split')
  nearUsd(responseUsd('claude-opus-5-5', { cache_creation_input_tokens: 1000, cache_creation: { ephemeral_1h_input_tokens: -5 } }), 0.005, 'a negative hour part')

  nearUsd(responseUsd('claude-opus-5-5', { cache_creation_input_tokens: 1000, cache_creation: { ephemeral_5m_input_tokens: 500, ephemeral_1h_input_tokens: 500 } }), 0.0065, 'half and half')
})

test(`US-only inference costs 1.1 times the tokens; each web search is $0.01, not multiplied`, () => {
  nearUsd(responseUsd('claude-opus-5-5', { ...BIG, inference_geo: 'us', server_tool_use: { web_search_requests: 3 } }), 0.864 * 1.1 + 0.03, 'us')
  nearUsd(responseUsd('claude-opus-5-5', { ...BIG, inference_geo: 'global', server_tool_use: { web_search_requests: 3 } }), 0.894, 'global')
  nearUsd(responseUsd('claude-opus-5-5', { ...BIG, server_tool_use: null }), 0.864, 'no server tools')
  nearUsd(responseUsd('claude-opus-5-5', {}), 0, 'an empty usage')
})

test(`a response's tokens are its input, output, cache read and cache write`, () => {
  expect(fileTokens(BIG)).toBe(1000 + 2000 + 1_000_000 + 100_000)
  expect(fileTokens({ output_tokens: 7 })).toBe(7)
  expect(fileTokens({ input_tokens: Number.NaN, output_tokens: 7 })).toBe(7)
  expect(fileTokens({})).toBe(0)
})

function chatFileText() {
  const row = (o: object) => JSON.stringify(o)
  const u = (input: number, out: number, read: number, write: number) => ({ input_tokens: input, output_tokens: out, cache_read_input_tokens: read, cache_creation_input_tokens: write })
  return [
    row({ type: 'user', timestamp: '2026-10-31T01:00:00.000Z', message: { role: 'user', content: 'hi' } }),

    row({ type: 'assistant', timestamp: '2026-10-31T01:00:05.000Z', message: { id: 'm1', model: 'claude-opus-5-5', usage: u(10, 1, 0, 0) } }),
    row({ type: 'assistant', timestamp: '2026-10-31T01:00:06.000Z', message: { id: 'm1', model: 'claude-opus-5-5', usage: u(10, 100, 0, 0) } }),

    row({ type: 'assistant', timestamp: '2026-10-31T01:00:07.000Z', message: { id: 'm2', model: '<synthetic>', usage: u(0, 0, 0, 0) } }),

    row({ type: 'assistant', isSidechain: true, timestamp: '2026-10-31T01:00:08.000Z', message: { id: 'm3', model: 'claude-sonnet-5-5', usage: u(1000, 1000, 0, 0) } }),

    row({ type: 'user', timestamp: '2026-10-31T01:00:09.000Z', message: { role: 'user', content: [{ type: 'assistant', usage: { input_tokens: 5 } }] } }),
    row({ type: 'assistant', timestamp: '2026-10-31T01:00:10.000Z', message: { id: 'm4', model: 'claude-opus-5-5' } }),
    '{"type":"assistant","timestamp":"2026-10-31T01:00:20.000Z","message":{"id":"m5","model":"claude-opus-5-5","usage":{"input_tok',
  ].join('\n')
}

test(`a chat file's responses are priced each once by id: the last line wins, the engine's own messages and other rows left out`, () => {
  const counter = responseCounter()
  counter.push(chatFileText())
  const got = counter.end()
  expect([...got.byId.keys()], 'm1 once, the helper line m3, nothing else').toEqual(['m1', 'm3'])

  nearUsd(got.byId.get('m1')?.usd ?? -1, 0.00204, 'm1')
  expect(got.byId.get('m1')?.tokens).toBe(110)
  nearUsd(got.byId.get('m3')?.usd ?? -1, 0.012, 'm3')
  expect(got.byId.get('m3')?.tokens).toBe(2000)
  expect(got.first, 'the first response').toBe(Date.parse('2026-10-31T01:00:05.000Z'))
  expect(got.last, 'the last response counted, not the synthetic or cut line').toBe(Date.parse('2026-10-31T01:00:08.000Z'))
  const total = chatTotals([got])
  nearUsd(total.usd, 0.01404, 'the file')
  expect(total.tokens).toBe(2110)
  const empty = responseCounter().end()
  expect(empty.byId.size).toBe(0)
  expect(empty.first).toBe(null)
  expect(empty.last).toBe(null)
})

test(`a chat file fed in pieces counts as the whole file, whatever the piece size`, () => {
  const text = chatFileText()
  const whole = responseCounter()
  whole.push(text)
  const want = whole.end()
  for (const size of [1, 3, 7, 50, 333, text.length]) {
    const counter = responseCounter()
    for (let i = 0; i < text.length; i += size) counter.push(text.slice(i, i + size))
    const got = counter.end()
    expect([...got.byId.entries()], `pieces of ${size}`).toEqual([...want.byId.entries()])
    expect([got.first, got.last], `pieces of ${size}: the times`).toEqual([want.first, want.last])
  }
})

test(`every response line holds the mark big files are filtered on, so the filtered lines count the same`, () => {
  expect(RESPONSE_MARK).toBe('cache_read_input_tokens')
  const text = chatFileText()
  const whole = responseCounter()
  whole.push(text)
  const filtered = responseCounter()
  filtered.push(text.split('\n').filter(l => l.includes(RESPONSE_MARK)).join('\n'))
  expect([...filtered.end().byId.entries()]).toEqual([...whole.end().byId.entries()])
})

test(`a response line with no id counts on its own and never meets another file's; one with a uuid counts once`, () => {
  const line = JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-5-5', usage: { output_tokens: 1000 } } })
  const a = responseCounter()
  a.push(`${line}\n${line}\n`)
  const b = responseCounter()
  b.push(`${line}\n`)
  const ca = a.end()
  const cb = b.end()
  expect(ca.byId.size, 'two lines with no id are two responses').toBe(2)
  expect([...ca.byId.keys()].some(k => cb.byId.has(k)), 'no key shared with the other file').toBe(false)
  const total = chatTotals([ca, cb])
  expect(total.tokens).toBe(3000)

  nearUsd(total.usd, 0.06, 'three responses')
  const uuid = JSON.stringify({ type: 'assistant', uuid: 'u-1', message: { model: 'claude-opus-5-5', usage: { output_tokens: 1000 } } })
  const c = responseCounter()
  c.push(`${uuid}\n${uuid}\n`)
  expect([...c.end().byId.keys()]).toEqual(['u-1'])
})

test(`a chat's total counts a response found in two files once`, () => {
  const file = (entries: [string, number, number][]): FileCount => ({ byId: new Map(entries.map(([id, usd, tokens]) => [id, { usd, tokens }] as const)), first: null, last: null })
  const total = chatTotals([file([['dup', 1, 10], ['a', 2, 20]]), file([['dup', 1, 10], ['b', 4, 40]])])
  expect(total).toEqual({ usd: 7, tokens: 70 })
  expect(chatTotals([])).toEqual({ usd: 0, tokens: 0 })
})

const PROJECT = '*/.claude/projects/-Users-user-vault'
const MAIN = `${PROJECT}/sess1.jsonl`
const AGENT = `${PROJECT}/sess1/subagents/agent-a1.jsonl`
const WORKFLOW_AGENT = `${PROJECT}/sess1/subagents/workflows/wf_x/agent-w1.jsonl`

const responseLine = (id: string, model: string, usage: object, at = '2026-10-31T01:00:05.000Z') =>
  JSON.stringify({ type: 'assistant', timestamp: at, message: { id, model, role: 'assistant', content: [], usage } })

const BIG_USAGE = { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 100_000, cache_creation: { ephemeral_5m_input_tokens: 60_000, ephemeral_1h_input_tokens: 40_000 } }
const outputOnly = (n: number) => ({ input_tokens: 0, output_tokens: n, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

function chatDisk(on: On, texts: Record<string, string>, dirs: Record<string, string[]> = {}) {
  const reads: Record<string, number> = {}
  const mtimes: Record<string, number> = {}
  const files = new Proxy(texts, {
    get(t, k) {
      if (typeof k === 'string' && k.includes('/.claude/projects/')) reads[k] = (reads[k] ?? 0) + 1
      return Reflect.get(t, k)
    },
  })
  const tail = (path: string) => {
    const p = path.replace(/\\/g, '/').replace(/\/+$/, '')
    const at = p.indexOf('/.claude/projects/')
    return at < 0 ? null : p.slice(at)
  }

  const stat = (path: string) => {
    const t = tail(path)
    const key = t === null ? undefined : Object.keys(texts).find(k => k === `*${t}`)

    if (key === undefined) throw new Error(`ENOENT: ${path}`)
    return { value: { kind: 'file', size: texts[key]!.length, mtimeMs: mtimes[key] ?? 1, isLink: false } }
  }
  on('fs.list', async ($, e) => {
    const path = (e as { path: string }).path
    const t = tail(path)

    if (t === null) {
      const p = slash(path).replace(/\/+$/, '')
      const end = Object.keys(dirs).find(k => p.endsWith(k))
      return { value: (end === undefined ? [] : dirs[end]!).map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })) } as never
    }
    const entries = new Map<string, object>()
    for (const [key, text] of Object.entries(texts)) {
      if (t === null || !key.startsWith(`*${t}/`)) continue
      const rest = key.slice(t.length + 2)
      const name = rest.split('/')[0]!
      entries.set(name, rest.includes('/') ? { name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false } : { name, kind: 'file', size: text.length, mtimeMs: mtimes[key] ?? 1, isLink: false })
    }
    return { value: [...entries.values()] } as never
  })
  return { files, reads, mtimes, stat }
}

const cacheKey = (texts: Record<string, string>, name: string) =>
  Object.keys(texts).findLast(k => k.replace(/\\/g, '/').endsWith(`/.claude/mods-state/side-panel-counts/sess1/${name}`))

test('the count cache: each helper file counted is kept on disk with its size and time, the chat transcript is not (0.17.0)', { timeoutMs: 30000 }, async ($, on) => {
  const texts: Record<string, string> = {
    [MAIN]: responseLine('m1', 'claude-opus-5-5', BIG_USAGE),
    [AGENT]: responseLine('h1', 'claude-haiku-4-5-20251001', BIG_USAGE),
    [WORKFLOW_AGENT]: responseLine('w1', 'claude-sonnet-5-5', BIG_USAGE),
  }
  const disk = chatDisk(on, texts)
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const helper = cacheKey(texts, 'agent-a1.json')
  expect(helper, `the helper's count kept: ${Object.keys(texts).join(' | ')}`).toBeDefined()
  const kept = JSON.parse(texts[helper!]!) as { v: number; size: number; mtimeMs: number; byId: [string, { tokens: number; helper?: boolean }][] }
  expect([kept.v, kept.size, kept.mtimeMs], 'its format, size and time').toEqual([COUNT_CACHE_V, texts[AGENT]!.length, 1])
  expect(kept.byId.map(([id, c]) => [id, c.tokens, c.helper]), 'its responses').toEqual([['h1', 1_103_000, true]])
  expect(cacheKey(texts, 'workflows~wf_x~agent-w1.json'), "a workflow agent's too, named by its folders").toBeDefined()
  expect(Object.keys(texts).filter(k => k.includes('side-panel-counts')).length, 'nothing for the chat transcript').toBe(2)
  const v = await mountPane($, 'desktop')
  expect((await textsOf(v)).some(t => t.startsWith('Counting')), 'counted: no Counting line').toBe(false)
})

test('the count cache: a helper file unchanged since its count is not read again (0.17.0)', { timeoutMs: 30000 }, async ($, on) => {
  const texts: Record<string, string> = {

    [MAIN]: responseLine('m1', 'claude-opus-5-5', BIG_USAGE),

    [AGENT]: responseLine('h1', 'claude-haiku-4-5-20251001', outputOnly(1000)),
  }
  const kept = { v: COUNT_CACHE_V, size: texts[AGENT]!.length, mtimeMs: 1, first: 1, last: 1, byId: [['h1', { usd: 0.266, tokens: 1_103_000, model: 'claude-haiku-4-5', name: 'Haiku 4.5', helper: true }]] }
  texts['*/.claude/mods-state/side-panel-counts/sess1/agent-a1.json'] = JSON.stringify(kept)
  const disk = chatDisk(on, texts)
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^\$1\.13$/ }), `the kept count: ${(await textsOf(v)).join(' | ')}`).toBeDefined()
  expect(disk.reads[AGENT], 'the helper file not read').toBeUndefined()
})

test('the count cache: a kept count whose size no longer matches, or in another format, is read from the file again (0.17.0)', { timeoutMs: 30000 }, async ($, on) => {
  const texts: Record<string, string> = {
    [MAIN]: responseLine('m1', 'claude-opus-5-5', BIG_USAGE),
    [AGENT]: responseLine('h1', 'claude-haiku-4-5-20251001', BIG_USAGE),
    [WORKFLOW_AGENT]: responseLine('w1', 'claude-haiku-4-5-20251001', BIG_USAGE),
  }
  const stale = { v: COUNT_CACHE_V, size: 7, mtimeMs: 1, first: 1, last: 1, byId: [['h1', { usd: 9, tokens: 9 }]] }
  texts['*/.claude/mods-state/side-panel-counts/sess1/agent-a1.json'] = JSON.stringify(stale)
  texts['*/.claude/mods-state/side-panel-counts/sess1/workflows~wf_x~agent-w1.json'] = JSON.stringify({ ...stale, v: 0, size: texts[WORKFLOW_AGENT]!.length })
  const disk = chatDisk(on, texts)
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  expect([disk.reads[AGENT], disk.reads[WORKFLOW_AGENT]], 'both read').toEqual([1, 1])

  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^\$1\.40$/ }), `the files' own counts: ${(await textsOf(v)).join(' | ')}`).toBeDefined()
  const again = JSON.parse(texts[cacheKey(texts, 'agent-a1.json')!]!) as { size: number }
  expect(again.size, 'kept again, with its size now').toBe(texts[AGENT]!.length)
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the first count: a Counting line in the top card says how far it is (${surface}, 0.17.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const t = rig(on, {})
    t.team.counting = { done: 120, of: 562 }
    await t.clock.set(at11(11, 0))
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await t.clock.settle()
    const v = await mountPane($, surface)
    await t.clock.settle()
    const texts = await textsOf(v)
    expect(texts.includes("Counting this chat's files · 120 of 562"), `the line: ${texts.join(' | ')}`).toBe(true)
    expect(texts.indexOf("Counting this chat's files · 120 of 562") < texts.indexOf('Environment'), 'in the top card').toBe(true)
    await v.unmount()

    t.team.counting = { done: 0, of: 0 }
    const first = await mountPane($, surface)
    expect((await textsOf(first)).includes("Counting this chat's files…"), 'no number yet').toBe(true)
  })
}

test(`the tiles count the whole chat from its files: the transcript, a helper's, a workflow agent's, each response once and priced by its model; then what this app spends, until the chat rests and they are counted again (0.11.13)`, { timeoutMs: 30000 }, async ($, on) => {
  const texts: Record<string, string> = {
    [MAIN]: [
      JSON.stringify({ type: 'user', timestamp: '2026-10-31T01:00:00.000Z', message: { role: 'user', content: 'Make the demo.' } }),

      responseLine('m1', 'claude-opus-5-5', BIG_USAGE),
      responseLine('m2', 'claude-opus-5-5', outputOnly(1000), '2026-10-31T01:00:09.000Z'),
    ].join('\n'),
    [AGENT]: [

      responseLine('h1', 'claude-haiku-4-5-20251001', BIG_USAGE),
      responseLine('m1', 'claude-opus-5-5', BIG_USAGE),
    ].join('\n'),
    [`${PROJECT}/sess1/subagents/agent-a1.meta.json`]: '{"agentType":"Explore"}',

    [WORKFLOW_AGENT]: responseLine('s1', 'claude-sonnet-5-5', BIG_USAGE),

    [`${PROJECT}/sess1/subagents/workflows/wf_x/journal.jsonl`]: responseLine('j1', 'claude-opus-5-5', outputOnly(1_000_000)),
  }
  const disk = chatDisk(on, texts)
  const { clock, usage } = rig(on, disk.files, {}, disk.stat)
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)

  const stepUsage = { input_tokens: 2, output_tokens: 40, cache_read_input_tokens: 127_000, cache_creation_input_tokens: 619 }
  on('turn.step', async function* ($, e) {
    const { turnId, index } = e as { turnId: string; index: number }
    return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use', usage: stepUsage } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()

  expect(await v.find({ type: 'Text', text: /^\$1\.58$/ }), `the files' cost: ${(await textsOf(v)).join(' | ')}`).toBeDefined()
  expect(await v.find({ type: 'Text', text: /^3\.3M$/ }), "the files' tokens").toBeDefined()
  expect([disk.reads[MAIN], disk.reads[AGENT], disk.reads[WORKFLOW_AGENT]], 'each file read once').toEqual([1, 1, 1])
  expect(disk.reads[`${PROJECT}/sess1/subagents/workflows/wf_x/journal.jsonl`], 'no journal read').toBeUndefined()

  usage.usd = 0.92
  await $.session.measure({ context: { window: 400_000 }, rateLimits: [], cost: { usd: 0.92 }, changed: ['cost'] } as never)
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^\$2\.08$/ }), 'the engine spending since the count, on top').toBeDefined()

  const step = async (index: number, agentId?: string) => {
    const s = $.turn.step({ turnId: 'm1', index, model: 'claude-opus-5-5', messageCount: 2, ...(agentId ? { agentId } : {}) } as never)
    for await (const chunk of s) void chunk
    await clock.settle()
  }
  await step(1)
  expect(await v.find({ type: 'Text', text: /^3\.4M$/ }), 'a main response: 3,310,000 + 127,661').toBeDefined()
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Check the cut', subagentType: 'general-purpose', model: 'haiku' } as never)
  await clock.settle()
  await step(1, 'agent-a1')
  expect(await v.find({ type: 'Text', text: /^3\.6M$/ }), "a helper's response too: + 127,661").toBeDefined()

  texts[MAIN] = `${texts[MAIN]}\n${responseLine('m3', 'claude-opus-5-5', outputOnly(500_000), '2026-10-31T01:05:00.000Z')}`
  disk.mtimes[MAIN] = 2

  await $.turn.complete({ answer: 'Done.', agentId: 'agent-a1', reason: 'answer', durationMs: 1000, isAborted: false, turnId: 't1', usage: { ...stepUsage, model: 'claude-haiku-5-5' } } as never)
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^\$2\.08$/ }), 'not before the chat has rested a moment').toBeDefined()
  await clock.advance(2500)
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^\$11\.58$/ }), `the files' figures replace the app's own: ${(await textsOf(v)).join(' | ')}`).toBeDefined()
  expect(await v.find({ type: 'Text', text: /^3\.8M$/ }), "the files' tokens: 3,310,000 + 500,000").toBeDefined()
  expect([disk.reads[MAIN], disk.reads[AGENT], disk.reads[WORKFLOW_AGENT]], 'only the file that changed is read again').toEqual([2, 1, 1])
})

test(`a chat past a billion tokens shows them in billions (0.11.13)`, { timeoutMs: 30000 }, async ($, on) => {

  const disk = chatDisk(on, { [MAIN]: responseLine('m1', 'claude-opus-5-5', { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 2_020_000_000, cache_creation_input_tokens: 0 }) })
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^2\.02B$/ }), `in billions: ${(await textsOf(v)).join(' | ')}`).toBeDefined()

  expect(await v.find({ type: 'Text', text: /^\$404\.00$/ }), 'and its cost').toBeDefined()
})

const OLD = 'aaaaaaaa-1111-2222-3333-444444444444'
const OLDER = 'bbbbbbbb-1111-2222-3333-444444444444'

test(`the app card's path, from what the app hands the engine (0.18.2)`, () => {
  const env = { host: 'local_0a1b2c3d-e4f5', account: 'acct-1', org: 'org-1', exec: 'C:\\Users\\x\\AppData\\Roaming\\Claude-Work\\claude-code\\2.1.321\\d020\\claude.exe' }
  expect(chatCardPath(env), 'beside the app folder the engine sits in').toBe('C:/Users/x/AppData/Roaming/Claude-Work/claude-code-sessions/acct-1/org-1/local_0a1b2c3d-e4f5.json')
  expect(chatCardPath({ ...env, host: undefined }), 'a terminal: no card').toBeNull()
  expect(chatCardPath({ ...env, host: 'sess1' }), 'not an app card').toBeNull()
  expect(chatCardPath({ ...env, exec: 'C:\\tools\\claude.exe' }), 'not started by the app').toBeNull()
  expect(chatCardPath({ ...env, org: '../..' }), 'nothing but name characters').toBeNull()
})

test(`the app card's places: beside the engine when CLAUDE_CODE_EXECPATH says so, else each Claude folder under the app data (0.19.1)`, () => {
  const env = { host: 'local_0a1b2c3d-e4f5', account: 'acct-1', org: 'org-1' }
  const roaming = 'C:\\Users\\x\\AppData\\Roaming'
  const at = (app: string) => `C:/Users/x/AppData/Roaming/${app}/claude-code-sessions/acct-1/org-1/local_0a1b2c3d-e4f5.json`
  expect(chatCardPaths(env, roaming, ['npm', 'Claude-Home', 'Claude', 'Code']), 'each Claude folder, in name order').toEqual([at('Claude'), at('Claude-Home')])
  const exec = 'C:\\Users\\x\\AppData\\Roaming\\Claude-Work\\claude-code\\2.1.321\\d020\\claude.exe'
  expect(chatCardPaths({ ...env, exec }, roaming, ['Claude', 'Claude-Work']), "the engine's own folder first, once").toEqual([at('Claude-Work'), at('Claude')])
  expect(chatCardPaths({ ...env, host: undefined }, roaming, ['Claude']), 'a terminal: none').toEqual([])
  expect(chatCardPaths({ ...env, host: 'sess1' }, roaming, ['Claude']), 'not an app chat: none').toEqual([])
  expect(chatCardPaths(env, undefined, ['Claude']), 'no app data: none').toEqual([])
  expect(chatCardPaths(env, roaming, ['Claude/../x', 'Claude*']), 'only plain folder names').toEqual([])
})

test(`the chat's earlier transcripts, from its app card (0.18.2)`, () => {
  const NEW = 'cccccccc-1111-2222-3333-444444444444'

  const card = { cliSessionId: NEW, priorCliSessionIds: [OLDER, OLD], rewindEdges: [{ parent: OLD, child: OLDER }, { parent: OLD, child: NEW, forkPoint: 'x' }] }
  expect(earlierTranscripts(card, NEW).sort(), 'every other one the card names').toEqual([OLD, OLDER].sort())

  expect(earlierTranscripts({ cliSessionId: OLD, rewindEdges: [{ parent: OLD, child: NEW }] }, NEW), 'the rewind names this one').toEqual([OLD])
  expect(earlierTranscripts({ cliSessionId: OLD, priorCliSessionIds: [OLDER] }, NEW), "another transcript's card").toEqual([])
  expect(earlierTranscripts({ cliSessionId: NEW, priorCliSessionIds: ['../x', 7, null] }, NEW), 'only transcript ids').toEqual([])
  expect(earlierTranscripts(null, NEW), 'no card').toEqual([])
  expect(earlierTranscripts({ cliSessionId: NEW }, NEW), 'never rewound').toEqual([])
})

test(`a kept count's chat: a helper's under its chat's folder, a transcript its own (0.18.2)`, () => {
  expect(countCacheOwner(`C:\\Users\\x\\.claude\\projects\\p\\${OLD}\\subagents\\workflows\\wf_1\\agent-a1.jsonl`)).toBe(OLD)
  expect(countCacheOwner(`/Users/x/.claude/projects/p/${OLD}.jsonl`)).toBe(OLD)
  expect(EARLIER_CACHE_NAME.startsWith('agent-'), "never a helper's name").toBe(false)
})

test(`a kept count holds an earlier transcript's spans, and only one with sound spans is used (0.18.2)`, () => {
  const count = { byId: new Map(), first: 1, last: 9, spans: [[1, 5], [7, 9]] as [number, number][] }
  const text = encodeCount(10, 2, count)
  expect(decodeCount(text, 10, 2)?.spans, 'kept').toEqual([[1, 5], [7, 9]])
  expect('spans' in JSON.parse(encodeCount(10, 2, { byId: new Map(), first: 1, last: 9 })), "a helper's: no spans").toBe(false)
  expect(decodeCount(text.replace('[[1,5],[7,9]]', '[[1,"x"]]'), 10, 2), 'broken spans: read the file again').toBeNull()
})

test(`the Advisor card takes the newest advisor by time, whichever file holds it (0.18.2)`, () => {
  const now = { byId: new Map(), first: null, last: null, advisorTool: { value: 'claude-fable-5-2', at: 2000 } }
  const earlier = { byId: new Map(), first: null, last: null, advisorTool: { value: 'claude-opus-5-5', at: 1000 } }
  expect(advisorInfo([now, earlier])?.name, 'the earlier transcript counted after this one still loses').toBe('Fable 5.2')
})

test(`a rewound chat's tiles count its earlier transcript and that one's helpers, a copied reply once, and their worked time (0.18.2)`, { timeoutMs: 30000 }, async ($, on) => {
  const user = (at: string) => JSON.stringify({ type: 'user', timestamp: at, message: { role: 'user', content: 'Go on.' } })
  const reply = (id: string, usage: object, at: string) =>
    JSON.stringify({ type: 'assistant', timestamp: at, message: { id, model: 'claude-opus-5-5', role: 'assistant', stop_reason: 'end_turn', content: [], usage } })
  const OLD_MAIN = `${PROJECT}/${OLD}.jsonl`
  const OLD_AGENT = `${PROJECT}/${OLD}/subagents/agent-o1.jsonl`
  const texts: Record<string, string> = {

    [MAIN]: [user('2026-11-10T01:00:00.000Z'), reply('m1', BIG_USAGE, '2026-11-10T01:00:05.000Z'), user('2026-11-10T04:00:00.000Z'), reply('m9', outputOnly(1000), '2026-11-10T04:12:00.000Z')].join('\n'),

    [OLD_MAIN]: [user('2026-11-10T01:00:00.000Z'), reply('m1', BIG_USAGE, '2026-11-10T01:00:05.000Z'), user('2026-11-10T02:00:00.000Z'), reply('m2', outputOnly(2000), '2026-11-10T02:30:00.000Z')].join('\n'),

    [OLD_AGENT]: responseLine('o1', 'claude-opus-5-5', outputOnly(1000)),

    '*/claude-code-sessions/acct-1/org-1/local_card1.json': JSON.stringify({ cliSessionId: 'sess1', priorCliSessionIds: [OLD], rewindEdges: [{ parent: OLD, child: 'sess1' }] }),
  }
  const helperStart = Date.parse('2026-11-10T03:00:00.000Z')
  texts[`*/.claude/mods-state/side-panel-counts/${OLD}/agent-o1.json`] = JSON.stringify({
    v: COUNT_CACHE_V,
    size: texts[OLD_AGENT]!.length,
    mtimeMs: 1,
    first: helperStart,
    last: helperStart + 20 * 60_000,
    byId: [['o1', { usd: 5, tokens: 5_000_000, model: 'claude-opus-5-5', name: 'Opus 5.5', helper: true }]],
  })
  const disk = chatDisk(on, texts)
  const appEnv: Record<string, string> = {
    CLAUDE_CODE_HOST_SESSION_ID: 'local_card1',
    CLAUDE_CODE_ACCOUNT_UUID: 'acct-1',
    CLAUDE_CODE_ORGANIZATION_UUID: 'org-1',
    CLAUDE_CODE_EXECPATH: 'C:\\Apps\\Claude-Test\\claude-code\\2.1.321\\abc\\claude.exe',
  }
  on('env.get', async ($, e, next) => {
    const name = (e as { name: string }).name
    return name in appEnv ? ({ value: appEnv[name] } as never) : next(e)
  })
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const says = (await textsOf(v)).join(' | ')

  const usd = responseUsd('claude-opus-5-5', BIG_USAGE as FileUsage) + responseUsd('claude-opus-5-5', outputOnly(1000) as FileUsage) + responseUsd('claude-opus-5-5', outputOnly(2000) as FileUsage) + 5
  expect(await v.find({ type: 'Text', text: new RegExp(`^\\$${usd.toFixed(2).replace('.', '\\.')}$`) }), `the whole chat's cost, $${usd.toFixed(2)}: ${says}`).toBeDefined()

  expect(await v.find({ type: 'Text', text: /^6\.1M$/ }), `the whole chat's tokens: ${says}`).toBeDefined()

  const i = (await textsOf(v)).indexOf('Total time')
  expect((await textsOf(v))[i + 1], 'the whole chat worked 1 h 02 min').toBe('1 h 02 min')
  expect(disk.reads[OLD_AGENT], "the earlier helper's count kept under its own chat: not read").toBeUndefined()
  expect(disk.reads[OLD_MAIN], 'the earlier transcript read once').toBe(1)
  const keptKey = Object.keys(texts).find(k => slash(k).endsWith(`/.claude/mods-state/side-panel-counts/${OLD}/${EARLIER_CACHE_NAME}`))
  expect(keptKey, "the earlier transcript's count kept beside its helpers'").toBeDefined()
  const kept = JSON.parse(texts[keptKey!]!) as { spans: [number, number][]; byId: [string, unknown][] }
  expect([kept.spans.length, kept.byId.map(([id]) => id)], 'with its two turns and its two replies').toEqual([2, ['m1', 'm2']])
  expect(Object.keys(texts).some(k => slash(k).endsWith('/side-panel-counts/sess1/transcript.json')), "this chat's own transcript is never kept").toBe(false)
})

const DESKTOP_ENV: Record<string, string> = {
  CLAUDE_CODE_HOST_SESSION_ID: 'local_card1',
  CLAUDE_CODE_ACCOUNT_UUID: 'acct-1',
  CLAUDE_CODE_ORGANIZATION_UUID: 'org-1',
  APPDATA: 'C:\\Users\\user\\AppData\\Roaming',
}

test(`the desktop app hands the engine no CLAUDE_CODE_EXECPATH: the card is found in the app's folder under APPDATA, and the chat counts its earlier transcript (0.19.1)`, { timeoutMs: 30000 }, async ($, on) => {
  const user = (at: string) => JSON.stringify({ type: 'user', timestamp: at, message: { role: 'user', content: 'Go on.' } })
  const reply = (id: string, usage: object, at: string) =>
    JSON.stringify({ type: 'assistant', timestamp: at, message: { id, model: 'claude-opus-5-5', role: 'assistant', stop_reason: 'end_turn', content: [], usage } })
  const OLD_MAIN = `${PROJECT}/${OLD}.jsonl`
  const texts: Record<string, string> = {
    [MAIN]: [user('2026-11-10T04:00:00.000Z'), reply('m9', outputOnly(1000), '2026-11-10T04:12:00.000Z')].join('\n'),
    [OLD_MAIN]: [user('2026-11-10T02:00:00.000Z'), reply('m2', outputOnly(2000), '2026-11-10T02:30:00.000Z')].join('\n'),

    '*/AppData/Roaming/Claude-Home/claude-code-sessions/acct-1/org-1/local_card1.json': JSON.stringify({ cliSessionId: 'sess1', priorCliSessionIds: [OLD], rewindEdges: [{ parent: OLD, child: 'sess1' }] }),
  }
  const disk = chatDisk(on, texts, { '/AppData/Roaming': ['Claude', 'Claude-Home', 'npm'] })
  on('env.get', async ($, e, next) => {
    const name = (e as { name: string }).name
    return name in DESKTOP_ENV ? ({ value: DESKTOP_ENV[name] } as never) : next(e)
  })
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const says = (await textsOf(v)).join(' | ')
  const usd = responseUsd('claude-opus-5-5', outputOnly(1000) as FileUsage) + responseUsd('claude-opus-5-5', outputOnly(2000) as FileUsage)
  expect(await v.find({ type: 'Text', text: new RegExp(`^\\$${usd.toFixed(2).replace('.', '\\.')}$`) }), `the whole chat's cost, $${usd.toFixed(2)}: ${says}`).toBeDefined()
  expect(disk.reads[OLD_MAIN], 'the earlier transcript read once').toBe(1)
  expect(logOf(texts), 'the log names it').toContain(`rewind: this chat's earlier transcripts, from its app card: ${OLD.slice(0, 8)}`)
})

test(`an app chat whose card is in no app folder says where it looked, once, in its log (0.19.1)`, { timeoutMs: 30000 }, async ($, on) => {
  const texts: Record<string, string> = { [MAIN]: responseLine('m1', 'claude-opus-5-5', outputOnly(1000)) }
  const disk = chatDisk(on, texts, { '/AppData/Roaming': ['Claude', 'npm'] })
  on('env.get', async ($, e, next) => {
    const name = (e as { name: string }).name
    return name in DESKTOP_ENV ? ({ value: DESKTOP_ENV[name] } as never) : next(e)
  })
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't9' } as never)
  await clock.settle()
  const lines = logOf(texts).split('\n').filter(l => l.includes('rewind:'))
  expect(lines.length, `one line: ${lines.join(' / ')}`).toBe(1)
  expect(lines[0], 'the card it looked for, and where').toContain('/AppData/Roaming/Claude/claude-code-sessions/acct-1/org-1/local_card1.json')
  await v.unmount()
})

type Engine = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]
const HOUR_MS = 3_600_000

const TURNS_SEED = '*/.claude/mods-state/side-panel-turns/sess1.json'
const turnsWritten = (files: Record<string, string>) => {
  const key = Object.keys(files).find(k => !k.startsWith('*') && slash(k).endsWith('/.claude/mods-state/side-panel-turns/sess1.json'))
  return key ? (JSON.parse(files[key]!) as { account: string; at: number }) : null
}

async function saveChat(
  $: Engine,
  on: On,
  surface: 'desktop' | 'terminal',
  opts: {
    shared?: number
    sent?: boolean
    refuse?: boolean
    sharedResetsAt?: number
    failRead?: boolean
    failStart?: boolean
    sdk?: boolean
    reply?: number | null
    synthetic?: number
    turns?: { account: string; ago: number } | null
    sharedWeek?: number
    noAccount?: boolean
    windows?: boolean
  } = {},
) {
  const files: Record<string, string> = {}
  const base = rig(on, files)
  const { clock, seen } = base
  const reply = opts.reply === undefined ? 5 * 60_000 : opts.reply
  if (reply !== null) {
    const before = (ms: number) => new Date(clock.now() - ms).toISOString()
    const rows = [
      JSON.stringify({ type: 'user', timestamp: before(reply + 5_000), message: { role: 'user', content: 'Make the demo.' } }),
      responseLine('r0', 'claude-opus-5-5', outputOnly(1000), before(reply)),
    ]
    if (opts.synthetic !== undefined) {
      rows.push(JSON.stringify({ type: 'assistant', timestamp: before(opts.synthetic), message: { id: 'syn', model: '<synthetic>', role: 'assistant', content: [{ type: 'text', text: 'No response requested.' }], stop_reason: 'stop_sequence', usage: outputOnly(0) } }))
    }
    files[MAIN] = rows.join('\n')
  }
  const turns = opts.turns === undefined ? (reply === null ? null : { account: 'acct-1', ago: reply }) : opts.turns
  if (turns) files[TURNS_SEED] = JSON.stringify({ account: turns.account, at: clock.now() - turns.ago })
  mock.env(on, { ...(opts.noAccount ? {} : { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' }), ...(opts.windows ? { USERPROFILE: HOME_WIN } : {}) })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)

  const runs: { command: string; args: string }[] = []

  const gate = { refuse: !!opts.refuse }
  on('command.run', { command: 'handoff' }, async ($, e) => {
    runs.push({ command: e.command, args: e.args })
    if (gate.refuse) throw new Error('Unknown command: handoff')
    return { text: '' } as never
  })
  const resetsAt = clock.now() + 2 * HOUR_MS
  const weekEnd = clock.now() + 50 * HOUR_MS
  if (opts.sent) seen.save = { five_hour: resetsAt, seven_day: null }
  if (opts.shared !== undefined) {
    files[`*${SHARED_END}`] = JSON.stringify({ percent: opts.shared, resetsAt: opts.sharedResetsAt ?? resetsAt, at: clock.now() - 1000 })
  }
  if (opts.sharedWeek !== undefined) files[`*${WEEK_END}`] = JSON.stringify({ percent: opts.sharedWeek, resetsAt: weekEnd, at: clock.now() - 1000 })
  if (opts.failRead) seen.failSave = true
  if (opts.failStart) seen.failRegister = true

  const started = $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: !opts.sdk } as never)
  if (opts.failStart) await started.catch(() => undefined)
  else await started
  await clock.settle()
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<{ result?: unknown; context?: string[] }>

  const read = (n: number, extra: object = {}) => callTool({ tool: 'Read', tool_use_id: `c${n}`, file_path: '/Users/user/vault/a.md', ...extra })

  const measure = async (percentUsed: number, o: { kind?: 'five_hour' | 'seven_day'; resetsAt?: number } = {}) => {
    const kind = o.kind ?? 'five_hour'
    const at = o.resetsAt ?? (kind === 'seven_day' ? weekEnd : resetsAt)
    await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind, percentUsed, resetsAt: new Date(at).toISOString() }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
    await clock.settle()
  }
  const endMain = async (id: string, answer = 'ok') => {
    await $.turn.complete({ answer, reason: 'answer', durationMs: 1, isAborted: false, turnId: id } as never)
    await clock.settle()
  }

  const saveLog = () => logOf(files).split('\n').filter(l => l.includes(' save: '))
  const time = clockText(new Date(resetsAt))
  return { ...base, files, runs, gate, resetsAt, weekEnd, read, measure, endMain, saveLog, time, callTool }
}

for (const surface of ['terminal', 'desktop'] as const) {
  test(`an idle chat is sent /handoff auto Claude: 5-hour at N%, resets h:mm AM once, at 95% (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.measure(80)
    await t.measure(94)
    expect(t.runs, 'under the line: nothing').toEqual([])
    await t.measure(95)
    expect(t.runs, 'at 95%: the command, with the figure and when the window resets').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 95%, resets ${t.time}` }])
    expect(t.time, 'AM or PM').toMatch(/^\d{1,2}:\d\d [AP]M$/)
    await t.measure(96)
    await t.measure(99)
    await t.clock.advance(10 * 60_000)
    expect(t.runs, 'never again for the same window').toHaveLength(1)
    expect(t.prompts, 'a command, not a message').toEqual([])
    expect(t.stateSets.save, 'the window is kept in $.state, so a reload sends nothing twice').toEqual({ five_hour: t.resetsAt, seven_day: null })
    expect(t.saveLog(), 'one log line, with the chat, the window and the percent').toHaveLength(1)
    expect(t.saveLog()[0], 'what it says').toMatch(/ save: chat sess1 five_hour at 95% \(limit\), idle: \/handoff auto Claude: 5-hour at 95%, resets \d{1,2}:\d\d [AP]M$/)
    expect(t.saveLog()[0], 'no long dash').not.toContain(String.fromCharCode(0x2014))
  })

  test(`a new window arms it again: a reset time that is not the last one's (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.measure(96)
    expect(t.runs, 'the first window: once').toHaveLength(1)

    await t.measure(97, { resetsAt: t.resetsAt + 7 })
    expect(t.runs, 'a reset time that moved by milliseconds is not a new window').toHaveLength(1)
    const next = t.resetsAt + 5 * HOUR_MS
    await t.measure(95, { resetsAt: next })
    expect(t.runs, 'the next window at 95%: told again').toHaveLength(2)
    expect(t.runs[1]?.args, 'with its own reset time').toBe(`auto Claude: 5-hour at 95%, resets ${clockText(new Date(next))}`)
    expect(t.stateSets.save, 'the new window is the one kept').toEqual({ five_hour: next, seven_day: null })
    await t.measure(99, { resetsAt: next })
    expect(t.runs, 'and once for it').toHaveLength(2)
  })

  test(`the weekly window is told at 97%, not before: weekly at N%, resets Day h:mm AM (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.measure(96, { kind: 'seven_day' })
    expect(t.runs, 'weekly at 96%: nothing yet').toEqual([])
    await t.measure(97, { kind: 'seven_day' })
    const reset = resetParts(t.weekEnd)
    expect(reset, 'the weekly reset names its day').not.toBeNull()
    expect(t.runs, 'weekly at 97%: the command').toEqual([{ command: 'handoff', args: `auto Claude: weekly at 97%, resets ${reset?.day} ${reset?.time}` }])
    await t.measure(99, { kind: 'seven_day' })
    expect(t.runs, 'once').toHaveLength(1)
    expect(t.stateSets.save, 'only the weekly window is marked').toEqual({ five_hour: null, seven_day: t.weekEnd })
    expect(t.saveLog()[0], 'the log names the weekly window').toMatch(/ save: chat sess1 seven_day at 97% \(limit\), idle:/)

    await t.measure(95)
    expect(t.runs, 'the 5-hour window after the weekly one: told too').toHaveLength(2)
  })

  test(`the five-hour pace counts: two readings a minute or more apart that reach 95 within 1 minute (0.13.0, 1 minute since 0.20.1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.measure(88)
    await t.clock.advance(60_000)

    await t.measure(92)
    expect(t.runs, 'the pace reaches 95 within 1 minute').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 92%, resets ${t.time}` }])
    expect(t.saveLog()[0], 'the log says the pace made it').toMatch(/ save: chat sess1 five_hour at 92% \(pace\), idle:/)
  })

  test(`a restarted job's first burst is not a pace to 95: the readings of a long job, told at 67% by 0.20.0 (0.20.1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)

    await t.measure(50)
    await t.clock.advance(60_000)
    await t.measure(67)
    expect(t.runs, '67 + 17 = 84: not 95 within 1 minute').toEqual([])

    await t.clock.advance(60_000)
    await t.measure(75)
    expect(t.runs, '75 + 8 = 83: still nothing').toEqual([])

    await t.clock.advance(60_000)
    await t.measure(85)
    expect(t.runs, '85 + 10 = 95: told').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 85%, resets ${t.time}` }])
    expect(t.saveLog()[0], 'the pace made it').toMatch(/ save: chat sess1 five_hour at 85% \(pace\), idle:/)
  })

  test(`no pace from readings seconds apart (a whole percent jumps a point), or from a slow pace (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.measure(85)
    await t.clock.advance(5_000)

    await t.measure(90)
    expect(t.runs, 'readings 5 seconds apart give no pace').toEqual([])
    await t.clock.advance(120_000)

    await t.measure(91)
    expect(t.runs, 'a slow pace does not reach 95 within 1 minute').toEqual([])

    await t.measure(70, { kind: 'seven_day' })
    await t.clock.advance(60_000)
    await t.measure(94, { kind: 'seven_day' })
    expect(t.runs, 'no pace for the weekly window').toEqual([])

    await t.measure(95)
    expect(t.runs, '95% itself still sends it').toHaveLength(1)
  })

  test(`a chat with a turn running gets one line after its next tool result, never a command after it (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)

    expect((await t.read(1)).context, 'no reading yet: nothing after the result').toBeUndefined()
    await t.measure(96)
    expect(t.runs, 'a turn runs: no command now').toEqual([])
    expect(t.prompts, 'and no message either, it would wait for the turn to end').toEqual([])
    const second = await t.read(2)
    expect(second.result, "the tool's own result is untouched").toBe('ok')
    expect(second.context, 'one line after the next tool result, which only the model reads').toEqual([
      `Side Panel: Claude 5-hour usage at 96% (resets ${t.time}). Run /handoff SAVE now.`,
    ])
    expect((await t.read(3)).context, 'once').toBeUndefined()
    await t.endMain('m1')
    expect(t.runs, 'the turn ends after the line: no command for the same window').toEqual([])
    await t.measure(98)
    expect((await t.read(4)).context, 'a later reading of the same window: still nothing').toBeUndefined()
    await t.endMain('m2')
    expect([t.runs.length, t.prompts.length], 'never both for one window').toEqual([0, 0])
    expect(t.saveLog(), 'one log line').toHaveLength(1)
    expect(t.saveLog()[0], 'which way it went').toMatch(/ save: chat sess1 five_hour at 96% \(limit\), context line after a tool result$/)
    expect(t.stateSets.save, 'kept in $.state').toEqual({ five_hour: t.resetsAt, seven_day: null })
  })

  test(`a turn that ends with no tool call after the reading gets the command at its end (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.read(1)
    await t.measure(97)
    expect(t.runs, 'a turn runs: nothing yet').toEqual([])
    await t.endMain('m1')
    expect(t.runs, 'the turn ended with no tool call since: the command goes now').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 97%, resets ${t.time}` }])
    expect((await t.read(2)).context, 'and no line after the next tool result').toBeUndefined()
    await t.endMain('m2')
    expect(t.runs, 'once').toHaveLength(1)
    expect(t.saveLog()[0], 'the log says it went at the turn end').toMatch(/ save: chat sess1 five_hour at 97% \(limit\), turn end: \/handoff auto/)
  })

  test(`a turn is running from its turn.start, with no tool call yet; a helper's turn start is not the chat's (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await $.turn.start({ text: 'go', turnId: 't1' } as never)
    await t.measure(96)
    expect(t.runs, 'a main turn started: busy, even before its first tool call').toEqual([])
    await t.endMain('t1')
    expect(t.runs, 'the turn ended: the command').toHaveLength(1)
  })

  test(`a helper's turn start alone leaves the main chat idle (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await $.turn.start({ text: 'go', turnId: 'h1', agentId: 'agent-a1' } as never)
    await t.measure(96)
    expect(t.runs, "a helper's turn start does not make the main chat busy: the command goes at once").toHaveLength(1)
  })

  test(`a helper's tool calls never carry the line, and a helper's turn ending sends nothing (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Build the landing page', subagentType: 'general-purpose' } as never)
    await t.read(1)
    await t.measure(96)
    const helper = await t.read(2, { agentId: 'agent-a1' })
    expect(helper.context, "a helper's tool result: no line").toBeUndefined()
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'h1' } as never)
    await t.clock.settle()
    expect(t.runs, "a helper's turn ending is not the chat's: no command").toEqual([])
    const main = await t.read(3)
    expect(main.context?.[0], "the main chat's next call carries it").toMatch(/^Side Panel: Claude 5-hour usage at 96% \(resets \d{1,2}:\d\d [AP]M\)\. Run \/handoff SAVE now\.$/)
    expect((await t.read(4, { agentId: 'agent-a1' })).context, 'and a helper after it still gets none').toBeUndefined()
  })

  test(`a chat that starts under a window already at 95% is told once, after its start (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { shared: 96 })
    expect(t.runs, "another chat's reading, read at the start: the command, once").toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 96%, resets ${t.time}` }])
    await t.clock.advance(10_000)
    expect(t.runs, 'not again').toHaveLength(1)
  })

  test(`a reload does not send it again: the window is kept in $.state; the next window arms it (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { shared: 96, sent: true })
    expect(t.runs, 'the window was kept by the load before: nothing sent').toEqual([])
    await t.measure(98)
    expect(t.runs, 'and a later reading of it: nothing').toEqual([])

    const next = t.resetsAt + 5 * HOUR_MS
    await t.clock.advance(1_000)
    t.files[sharedKey(t.files) ?? `*${SHARED_END}`] = JSON.stringify({ percent: 96, resetsAt: next, at: t.clock.now() })
    await t.clock.advance(3_100)
    expect(t.runs, "the next window, read from another chat's file").toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 96%, resets ${clockText(new Date(next))}` }])
  })

  test(`a reading past its reset time is the old window's: nothing is sent for it (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { shared: 99, sharedResetsAt: 1_000_000 - 60_000 })
    expect(t.runs, 'a window that already reset').toEqual([])

    await t.clock.advance(1_000)
    t.files[sharedKey(t.files) ?? `*${SHARED_END}`] = JSON.stringify({ percent: 99, resetsAt: t.resetsAt, at: t.clock.now() })
    await t.clock.advance(3_100)
    expect(t.runs, 'a window still running at 99%: told').toHaveLength(1)
  })

  test(`/handoff refused: the same words go as a message the model reads, once (0.13.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { refuse: true })
    await t.measure(96)
    expect(t.runs, 'the command was tried').toHaveLength(1)
    expect(t.prompts, 'then the same words as a message, which cannot begin with a slash').toEqual([`Side Panel: run /handoff auto Claude: 5-hour at 96%, resets ${t.time}`])
    await t.measure(97)
    expect([t.runs.length, t.prompts.length], 'once, not retried at the next reading').toEqual([1, 1])
    expect(t.saveLog(), 'one log line').toHaveLength(1)
    expect(t.saveLog()[0], 'it says why it fell back').toMatch(/ save: chat sess1 five_hour at 96% \(limit\), idle: \/handoff refused \(\S[^)]*\), sent as a message$/)
  })

  test(`a typed local command raises prompt.submit but no turn: the chat is idle, 95% is sent at once (0.13.0 round 1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)

    await $.prompt.submit({ text: 'context', asUser: true, command: { name: 'context', args: '' } } as never)
    await t.clock.settle()
    await t.measure(96)
    expect(t.runs, 'no turn runs: the command goes now, not never').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 96%, resets ${t.time}` }])
    expect(t.saveLog()[0], 'sent as an idle chat is').toMatch(/ save: chat sess1 five_hour at 96% \(limit\), idle: \/handoff auto/)

    await $.prompt.submit({ text: 'go on', asUser: true } as never)
    await $.turn.start({ text: 'go on', turnId: 'r1' } as never)
    await t.measure(97, { kind: 'seven_day' })
    expect(t.runs, 'a turn runs: the weekly window waits').toHaveLength(1)
    await t.endMain('r1')
    expect(t.runs, 'the turn ended: the command').toHaveLength(2)
  })

  test(`an interrupted turn's turn.complete clears busy, with a reading waiting or not (0.13.0 round 1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await $.prompt.submit({ text: 'go', asUser: true } as never)
    await $.turn.start({ text: 'go', turnId: 'a1' } as never)
    await t.measure(96)
    expect(t.runs, 'a turn runs: waiting').toEqual([])

    await $.turn.complete({ answer: '', reason: 'aborted', durationMs: 1, isAborted: true, turnId: 'a1' } as never)
    await t.clock.settle()
    expect(t.runs, 'the interrupted turn ended: what waited goes now').toHaveLength(1)

    await t.measure(97, { kind: 'seven_day' })
    expect(t.runs, 'idle again: the weekly window at once').toHaveLength(2)
    expect(t.runs[1]?.args, 'it is the weekly one').toMatch(/^auto Claude: weekly at 97%, resets /)
  })

  test(`60 identical readings in 30 s do not push out the minute-old one: the pace still fires on the rise (0.13.0 round 1) (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const t = await saveChat($, on, surface)

    for (let i = 0; i < 60; i++) {
      await t.measure(88)
      await t.clock.advance(500)
    }
    expect(t.runs, 'a flat 88%: nothing').toEqual([])
    await t.clock.advance(40_000)

    await t.measure(92)
    expect(t.runs, 'the pace reaches 95 within 1 minute').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 92%, resets ${t.time}` }])
    expect(t.saveLog()[0], 'the pace made it').toMatch(/ \(pace\), idle:/)
  })

  test(`neither the command nor the message went: the window is tried again after 3 minutes, one log line each try (0.13.0 round 1) (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { refuse: true })
    t.promptFails.on = true
    await t.measure(96)
    expect([t.runs.length, t.prompts.length], 'the command was tried, then the message').toEqual([1, 1])
    expect(t.stateSets.save, 'a window nothing was sent for is not kept as told').toEqual({ five_hour: null, seven_day: null })
    expect(t.saveLog(), 'one log line for the try').toHaveLength(1)
    expect(t.saveLog()[0], 'it says it will try again').toMatch(/ not sent, \/handoff refused \(\S[^)]*\), message refused \(\S[^)]*\), trying again in 3 minutes$/)

    await t.measure(97)
    await t.clock.advance(170_000)
    expect(t.runs, 'not before 3 minutes').toHaveLength(1)
    await t.clock.advance(10_000)
    expect(t.runs, '3 minutes after the first try: tried again, with the newest figure').toHaveLength(2)
    expect(t.runs[1]?.args, 'at 97%').toBe(`auto Claude: 5-hour at 97%, resets ${t.time}`)
    expect(t.saveLog(), 'one more line for the second try').toHaveLength(2)

    t.gate.refuse = false
    await t.clock.advance(180_000)
    expect(t.runs, 'the third try').toHaveLength(3)
    expect(t.stateSets.save, 'told: kept').toEqual({ five_hour: t.resetsAt, seven_day: null })
    expect(t.saveLog()[2], 'the line says it went').toMatch(/ save: chat sess1 five_hour at 97% \(limit\), idle: \/handoff auto/)
    await t.clock.advance(600_000)
    expect(t.runs, 'told once it is told').toHaveLength(3)
  })

  test(`a chat nothing can be sent to is not asked for ever: 5 tries, the last stays marked (0.13.0 round 1) (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { refuse: true })
    t.promptFails.on = true
    await t.measure(96)
    for (let i = 0; i < 8; i++) await t.clock.advance(180_000)
    expect(t.runs, 'five tries, no more').toHaveLength(5)
    expect(t.saveLog(), 'one log line each').toHaveLength(5)
    expect(t.saveLog()[4], 'the last says it gave up').toMatch(/ message refused \(\S[^)]*\), giving up after 5 tries$/)
    expect(t.stateSets.save, 'the last try stays marked').toEqual({ five_hour: t.resetsAt, seven_day: null })
  })

  test(`the note says the percent read when it is attached, not the one that made it due (0.13.0 round 1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.read(1)
    await t.measure(96)
    await t.measure(98)
    expect((await t.read(2)).context, 'the window moved on while the turn ran: the note says 98').toEqual([
      `Side Panel: Claude 5-hour usage at 98% (resets ${t.time}). Run /handoff SAVE now.`,
    ])
    await t.clock.settle()
    expect(t.saveLog()[0], 'and the log line').toMatch(/ five_hour at 98% \(limit\), context line after a tool result$/)

    await t.measure(97, { kind: 'seven_day' })
    await t.measure(99, { kind: 'seven_day' })
    await t.endMain('m1')
    expect(t.runs, 'the weekly window at the turn end, at 99').toEqual([{ command: 'handoff', args: `auto Claude: weekly at 99%, resets ${resetParts(t.weekEnd)?.day} ${resetParts(t.weekEnd)?.time}` }])
  })

  test(`a state read that fails at the start is caught, and a start that throws still leaves the save ready (0.13.0 round 1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const failed = await saveChat($, on, surface, { failRead: true })
    await failed.measure(96)
    expect(failed.runs, 'the read of the windows told failed: the chat starts and is told').toHaveLength(1)
  })

  test(`a step of the start that throws does not leave the save off for the whole chat (0.13.0 round 1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { failStart: true })
    await t.measure(96)
    expect(t.runs, 'the start threw at command.register: the save is ready all the same').toHaveLength(1)
  })

  test(`this chat's own readings and another chat's in one tick tell the chat once (0.13.0 round 1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)

    t.files[`*${SHARED_END}`] = JSON.stringify({ percent: 98, resetsAt: t.resetsAt, at: t.clock.now() + 500 })
    await Promise.all([t.measure(96), t.measure(97), t.clock.advance(3_100)])
    await t.clock.settle()
    expect(t.runs, 'three readings at once: the command once').toHaveLength(1)
    await t.clock.advance(10_000)
    expect(t.runs, 'and no more after').toHaveLength(1)

    const WEEK_END = '/.claude/mods-state/side-panel-seven-day-acct-1.json'
    t.files[`*${WEEK_END}`] = JSON.stringify({ percent: 98, resetsAt: t.weekEnd, at: t.clock.now() + 500 })
    await Promise.all([t.clock.advance(3_100), t.measure(97, { kind: 'seven_day' }), t.measure(97, { kind: 'seven_day' })])
    await t.clock.settle()
    expect(t.runs, 'the weekly window once too, 2 in all').toHaveLength(2)
    expect(t.runs[1]?.args, 'the weekly one').toMatch(/^auto Claude: weekly at 9[78]%/)
    await t.clock.advance(10_000)
    expect(t.runs, 'and no more').toHaveLength(2)
  })

  test(`the weekly window crossing 97% during a save turn waits for the turn's next tool result, one line, no command (0.13.0 round 1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.measure(96)
    expect(t.runs, 'the five-hour window: the save turn is started by this command').toHaveLength(1)

    await $.turn.start({ text: 'handoff', turnId: 's1' } as never)
    await t.measure(97, { kind: 'seven_day' })
    expect(t.runs, 'a turn runs: the weekly window waits').toHaveLength(1)
    const week = resetParts(t.weekEnd)
    const next = await t.read(1)
    expect(next.context, 'one line after the next tool result of that turn, naming the weekly window and its day').toEqual([
      `Side Panel: Claude weekly usage at 97% (resets ${week?.day} ${week?.time}). Run /handoff SAVE now.`,
    ])
    await t.endMain('s1')
    expect(t.runs, 'no command at the end for it: never both').toHaveLength(1)
    expect(t.stateSets.save, 'both windows are kept as told').toEqual({ five_hour: t.resetsAt, seven_day: t.weekEnd })
  })

  test(`a chat the user only opened, its last reply hours old, gets nothing at its stop line; when the user types in it, that turn is told, once (0.14.8) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { reply: 3 * HOUR_MS })
    await t.measure(96)
    await t.measure(97)
    await t.clock.advance(10 * 60_000)
    expect([t.runs.length, t.prompts.length], 'a cold chat: no command, no message').toEqual([0, 0])
    expect(t.stateSets.save, 'and the window is not kept as told').toBeUndefined()
    expect(t.saveLog(), 'one log line for the window, not one at every reading').toHaveLength(1)
    expect(t.saveLog()[0], 'it says why').toMatch(/ save: chat sess1 five_hour at 96% \(limit\), cold \(last reply 3 h 00 min ago\): not told now, told at its next turn$/)
    expect(t.saveLog()[0], 'no long dash').not.toContain(String.fromCharCode(0x2014))

    await $.prompt.submit({ text: 'go on', asUser: true } as never)
    await $.turn.start({ text: 'go on', turnId: 'w1' } as never)
    await t.clock.settle()
    expect((await t.read(1)).context, 'the line after the next tool result, with the newest figure').toEqual([
      `Side Panel: Claude 5-hour usage at 97% (resets ${t.time}). Run /handoff SAVE now.`,
    ])
    await t.endMain('w1')
    await t.measure(98)
    expect(t.runs, 'never a command after the line').toEqual([])
    expect(t.stateSets.save, 'now kept as told').toEqual({ five_hour: t.resetsAt, seven_day: null })

    await $.turn.start({ text: 'and then', turnId: 'w2' } as never)
    await t.clock.settle()
    expect((await t.read(2)).context, 'not told twice').toBeUndefined()
    await t.endMain('w2')
    expect(t.runs, 'still no command').toEqual([])
    expect(t.prompts, "and no message of ours, only the user's own").toEqual(['go on'])
  })

  test(`a cold chat's next turn with no tool call gets the command at its end (0.14.8) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { reply: 2 * HOUR_MS })
    await t.measure(96)
    expect(t.runs, 'cold: nothing').toEqual([])
    await $.turn.start({ text: 'hi', turnId: 'w1' } as never)
    await t.clock.settle()
    expect(t.runs, 'a turn runs: nothing yet').toEqual([])
    await t.endMain('w1')
    expect(t.runs, 'the turn ended with no tool call: the command goes now').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 96%, resets ${t.time}` }])
    await t.measure(99)
    expect(t.runs, 'once').toHaveLength(1)
  })

  test(`a chat with no reply at all is cold too; a chat mid-turn gets the line whatever its transcript says (0.14.8) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { reply: null })
    await t.measure(96)
    expect(t.runs, 'no reply yet: nothing').toEqual([])
    expect(t.saveLog()[0], 'the log says so').toMatch(/, cold \(no reply yet\): not told now, told at its next turn$/)

    await $.turn.start({ text: 'go', turnId: 'w1' } as never)
    await t.clock.settle()
    await t.measure(97, { kind: 'seven_day' })
    expect(t.runs, 'a turn runs: no command').toEqual([])
    expect((await t.read(1)).context, 'mid-turn: one line after the next tool result, naming the first window due').toEqual([
      `Side Panel: Claude 5-hour usage at 96% (resets ${t.time}). Run /handoff SAVE now.`,
    ])
    expect(t.stateSets.save, 'both windows told by that one line').toEqual({ five_hour: t.resetsAt, seven_day: t.weekEnd })
    await t.endMain('w1')
    expect([t.runs.length, t.prompts.length], 'nothing at its end: never both').toEqual([0, 0])
  })

  test(`warm for an hour after the last reply: told at 50 minutes, not past the hour, until a turn of its own (0.14.8) (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { reply: 50 * 60_000 })
    await t.measure(96)
    expect(t.runs, 'its last reply 50 minutes old: warm, told at once').toHaveLength(1)

    await t.clock.advance(15 * 60_000)
    const next = t.resetsAt + 5 * HOUR_MS
    await t.measure(96, { resetsAt: next })
    expect(t.runs, 'past the hour: nothing').toHaveLength(1)
    expect(t.saveLog().at(-1), 'logged cold').toMatch(/ five_hour at 96% \(limit\), cold \(last reply 1 h 05 min ago\)/)

    await $.turn.start({ text: 'go', turnId: 'w1' } as never)
    await t.clock.settle()
    await t.endMain('w1')
    expect(t.runs, 'that turn was told at its end').toHaveLength(2)
    expect(t.runs[1]?.args, 'for the new window').toBe(`auto Claude: 5-hour at 96%, resets ${clockText(new Date(next))}`)
    await t.clock.advance(59 * 60_000)
    await t.measure(97, { kind: 'seven_day' })
    expect(t.runs, '59 minutes after that turn ended: warm, the weekly window is told at once').toHaveLength(3)
  })

  test(`the turn ended an hour ago is cold: a turn of this load counts only while its cache is warm (0.14.8) (${surface})`, { timeoutMs: 60000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { reply: null })
    await $.turn.start({ text: 'go', turnId: 'w1' } as never)
    await t.endMain('w1')
    await t.clock.advance(61 * 60_000)
    await t.measure(96)
    expect(t.runs, '61 minutes after the turn ended: cold, nothing').toEqual([])
    await t.clock.advance(60_000)

    await $.turn.start({ text: 'again', turnId: 'w2' } as never)
    await t.clock.settle()
    await t.endMain('w2')
    expect(t.runs, 'the turn was told at its end').toHaveLength(1)
  })

  test(`an old chat opened again: the app's own "No response requested." row a minute ago is not a reply, the chat is cold (0.14.8) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { reply: 17 * HOUR_MS, synthetic: 60_000 })
    await t.measure(96)
    expect([t.runs.length, t.prompts.length], 'nothing sent').toEqual([0, 0])
    expect(t.saveLog()[0], 'its last real reply 17 hours ago').toMatch(/, cold \(last reply 17 h 00 min ago\)/)
  })

  test(`a chat that starts under a window already at 95% with its last reply hours old is told nothing at its start (0.14.8) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { shared: 96, reply: 5 * HOUR_MS })
    await t.clock.advance(10_000)
    expect([t.runs.length, t.prompts.length], 'opened, not typed in: nothing').toEqual([0, 0])
    expect(t.saveLog(), 'one cold line').toHaveLength(1)
  })

  test(`a chat another app is running, opened here on a seat at 100%: nothing is sent; the user's turn here is told (0.19.4) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { sharedWeek: 100, reply: 3_000, turns: { account: 'acct-b', ago: 80 * 60_000 } })
    await t.clock.advance(10_000)
    expect([t.runs.length, t.prompts.length], 'its turns run in the other app: no command, no message').toEqual([0, 0])
    expect(t.stateSets.save, 'and the window is not kept as told').toBeUndefined()
    expect(t.saveLog(), 'one log line, not one every 3 s').toHaveLength(1)
    expect(t.saveLog()[0], 'it says why').toMatch(/ save: chat sess1 seven_day at 100% \(limit\), cold here \(its turns run in another app\): not told now, told at its next turn$/)
    expect(turnsWritten(t.files), 'opening it here writes nothing').toBeNull()

    await $.turn.start({ text: 'hi', turnId: 'h1' } as never)
    await t.clock.settle()
    expect(turnsWritten(t.files), 'the record names this app from the turn start').toEqual({ account: 'acct-1', at: t.clock.now() })
    await t.clock.advance(5_000)
    await t.endMain('h1')
    expect(turnsWritten(t.files), 'and again at its end').toEqual({ account: 'acct-1', at: t.clock.now() })
    const week = resetParts(t.weekEnd)
    expect(t.runs, 'that turn is told at its end, once').toEqual([{ command: 'handoff', args: `auto Claude: weekly at 100%, resets ${week?.day} ${week?.time}` }])
  })

  test(`a chat with no record of its turns (none since the install) is cold here until a turn of its own; a helper's turn writes none (0.19.4) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { turns: null })
    await t.measure(96)
    expect([t.runs.length, t.prompts.length], 'no record: nothing').toEqual([0, 0])
    expect(t.saveLog()[0], 'the log says so').toMatch(/ five_hour at 96% \(limit\), cold here \(no turn of its own here yet\): not told now, told at its next turn$/)
    await $.turn.start({ text: 'look', turnId: 'x1', agentId: 'agent-a1' } as never)
    await t.clock.settle()
    expect(turnsWritten(t.files), "a helper's turn is not the chat's").toBeNull()
    await $.turn.start({ text: 'go on', turnId: 'n1' } as never)
    await t.clock.settle()
    await t.endMain('n1')
    expect(t.runs, 'its own turn is told at its end').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 96%, resets ${t.time}` }])
  })

  test(`another app runs the chat after this one: this copy, idle and still warm, tells it nothing (0.19.4) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { reply: 2 * 60_000 })

    t.files[TURNS_SEED] = JSON.stringify({ account: 'acct-b', at: t.clock.now() })
    await t.clock.advance(3_000)
    await t.measure(96)
    expect([t.runs.length, t.prompts.length], 'nothing from this app').toEqual([0, 0])
    expect(t.saveLog()[0], 'the log says why').toMatch(/, cold here \(its turns run in another app\)/)
  })

  test(`a chat with no account (a terminal, an API key) keeps the rule before 0.19.4: warm by its last reply (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface, { noAccount: true, turns: null })
    await t.measure(96)
    expect(t.runs, 'told at once').toEqual([{ command: 'handoff', args: `auto Claude: 5-hour at 96%, resets ${t.time}` }])
  })
}

const COMPACT_TOOL = 'mcp__side-panel__compact'
const OK_COMPACT = { messages: [{ role: 'user', text: 'The chat so far, summed up.', toolUses: [] }] }

const compactLog = (files: Record<string, string>) => logOf(files).split('\n').filter(l => l.includes(' compact: '))

const compactKeeps = (compacts: unknown[]) => compacts.map(c => (c as { instructions?: string }).instructions)

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the compact tool sits in front with keep required; a call mid-turn only queues, the main turn's end runs it, a helper's does not (0.14.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    specs = []
    const t = await saveChat($, on, surface)
    const spec = specs.find(s => (s as { name?: string }).name === 'compact') as
      | { isDeferred?: boolean; inputSchema?: { required?: string[]; properties?: Record<string, unknown> } }
      | undefined
    expect(spec, 'registered').toBeDefined()
    expect(spec?.isDeferred, 'not behind ToolSearch').toBe(false)
    expect(spec?.inputSchema?.required, 'keep is required, then is not').toEqual(['keep'])
    expect(Object.keys(spec?.inputSchema?.properties ?? {}).sort(), 'its two inputs').toEqual(['keep', 'then'])

    await t.read(1)
    const said = await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'the deck job: notes.md' })
    expect(String(said.result), 'the answer').toMatch(/^Queued: this chat compacts as soon as this turn ends\./)
    expect(String(said.result), 'it tells Claude never to ask the user').toContain('never ask the user to compact')
    await t.clock.advance(10 * 60_000)
    expect(t.compacts, 'mid-turn: nothing compacted').toHaveLength(0)
    await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'h1' } as never)
    await t.clock.settle()
    expect(t.compacts, "a helper's turn end: nothing").toHaveLength(0)
    await t.endMain('m1')
    expect(compactKeeps(t.compacts), 'the main turn ended: compacted once, keeping what was asked').toEqual(['the deck job: notes.md'])
    expect(t.toasts.some(x => /^Compacting this chat/.test(x)), `a toast says it starts, got ${t.toasts.join(' | ')}`).toBe(true)
    expect(t.toasts, 'a toast says it is done').toContain('Chat compacted.')
    expect(t.prompts, 'no then: no message').toEqual([])
    expect(compactLog(t.files).some(l => / compact: chat sess1 compacted/.test(l)), 'logged').toBe(true)
    await t.endMain('m2')
    expect(t.compacts, 'once: the next turn end compacts nothing').toHaveLength(1)
  })

  test(`a second call replaces the first; the carry-on line goes after the compact as a message that does not begin with a slash, and the then sentence ends the summary (0.14.0, 0.14.2) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'first', then: 'Do the first thing.' })
    const second = await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k2', keep: 'second', then: 'Read notes.md and carry on with step 4.' })
    expect(String(second.result), 'the second says it replaces the first').toContain('replaces the request queued before')
    expect(t.compacts, 'still mid-turn').toHaveLength(0)
    await t.endMain('m1')
    expect(compactKeeps(t.compacts), 'one compaction, the newest request, its summary told to end with the then sentence (0.14.2)').toEqual([
      'second\n\nEnd the summary with this next step, word for word: Read notes.md and carry on with step 4.',
    ])
    expect(t.prompts, "one short line after the compact, as a message, always the same (0.14.2)").toEqual(["Side Panel: compacted, carrying on with the summary's next step."])
    expect(t.prompts[0]?.startsWith('/'), 'never a slash first').toBe(false)
    expect(t.prompts.join(' '), 'the then sentence is not in the message').not.toContain('Read notes.md')
  })

  test(`a helper cannot queue it, and an empty keep queues nothing (0.14.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    const helper = await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'x', agentId: 'agent-a1' })
    expect(String(helper.result), 'a helper is told no').toMatch(/^Only the main chat can compact itself/)
    const empty = await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k2', keep: '   ' })
    expect(String(empty.result), 'an empty keep').toMatch(/^Not queued/)
    await t.endMain('m1')
    expect(t.compacts, 'nothing compacted').toHaveLength(0)
  })

  test(`a veto and a failure are said in a toast and logged, with no then message; a turn that started first keeps it queued (0.14.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    t.compactReply.value = { skip: 'a plugin said no' }
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'a', then: 'Carry on.' })
    await t.endMain('m1')
    expect(t.compacts, 'tried').toHaveLength(1)
    expect(t.toasts, 'the veto is said').toContain('Compact skipped: a plugin said no')
    expect(compactLog(t.files).some(l => / compact: chat sess1 skipped: a plugin said no$/.test(l)), 'and logged').toBe(true)

    t.compactReply.value = new Error('the summary request failed: 529 overloaded')
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k2', keep: 'b', then: 'Carry on.' })
    await t.endMain('m2')
    expect(t.compacts, 'tried again').toHaveLength(2)
    expect(t.toasts.some(x => /^Could not compact: \S/.test(x)), `the failure is said, got ${t.toasts.join(' | ')}`).toBe(true)
    expect(compactLog(t.files).some(l => / compact: chat sess1 failed: \S/.test(l)), 'and logged').toBe(true)
    expect(t.prompts, 'no then message after either').toEqual([])
    await t.endMain('m3')
    expect(t.compacts, 'neither is tried again by itself').toHaveLength(2)
    expect(t.toasts.some(x => /^Compact waits/.test(x)), 'a failure is not a running turn: it does not wait').toBe(false)
  })

  test(`the 95% save at the same turn end, or told in the turn, goes first and the compact is dropped, with a toast (0.14.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.read(1)
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'a', then: 'Carry on.' })
    await t.measure(97)
    await t.endMain('m1')
    expect(t.runs, 'the save went at the turn end').toHaveLength(1)
    expect(t.compacts, 'the compact did not').toHaveLength(0)
    expect(t.toasts, 'said').toContain('Compact dropped: the 95% save goes first.')
    expect(compactLog(t.files).some(l => / compact: chat sess1 dropped, the 95% save goes first$/.test(l)), 'logged').toBe(true)
    expect(t.prompts, 'no then message').toEqual([])
    await t.endMain('m2')
    expect(t.compacts, 'dropped, not kept for later').toHaveLength(0)

    const next = t.resetsAt + 5 * HOUR_MS
    await t.read(2)
    await t.measure(96, { resetsAt: next })
    const queued = await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k2', keep: 'b' })
    expect((queued.context ?? []).join(' '), 'the save line rides on the compact tool result').toContain('Run /handoff SAVE now.')
    await t.endMain('m3')
    expect(t.compacts, 'dropped').toHaveLength(0)
    expect(t.runs, 'no command for that window: the line told it').toHaveLength(1)

    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k3', keep: 'c' })
    await t.endMain('m4')
    expect(compactKeeps(t.compacts), 'a turn with no save: it runs').toEqual(['c'])
  })

  test(`a turn that asks the user a question compacts nothing: the app's box with a question, or a reply that ends on one (0.14.7) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    const WRAP_UP = 'mcp__ccd_turn__wrap_up'

    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'a', then: 'Carry on.' })
    const box = await t.callTool({ tool: WRAP_UP, tool_use_id: 'w1', recap: 'The page is ready.', ask: 'Is the page good as it is?', actions: [{ label: 'Yes' }] })
    expect((box.context ?? []).join(' '), 'Claude is told at once').toContain('the compact queued in this turn is dropped')
    await t.endMain('m1', 'The page is ready.')
    expect(t.compacts, 'nothing compacted').toHaveLength(0)
    expect(t.prompts, "no carry-on line takes the user's turn").toEqual([])
    expect(t.toasts, 'said').toContain('Compact dropped: this turn asks you a question.')
    expect(compactLog(t.files).some(l => / compact: chat sess1 dropped, this turn asks you a question$/.test(l)), 'logged').toBe(true)
    await t.endMain('m2')
    expect(t.compacts, 'not kept for later').toHaveLength(0)

    await t.callTool({ tool: WRAP_UP, tool_use_id: 'w2', recap: 'Two takes.', ask: 'Which take?', blocked: true })
    const late = await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k2', keep: 'b' })
    expect(String(late.result), 'refused after the question').toMatch(/^Not queued: this turn asks the user a question/)
    await t.endMain('m3')
    expect(t.compacts, 'nothing').toHaveLength(0)

    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k3', keep: 'c', then: 'Carry on.' })
    await t.endMain('m4', 'The deck is done.\n\n**Do you want the dark version too?**')
    expect(t.compacts, 'a question at the end of the reply: dropped').toHaveLength(0)
    expect(t.prompts, 'and no carry-on line').toEqual([])

    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k4', keep: 'd' })
    await t.callTool({ tool: WRAP_UP, tool_use_id: 'w3', recap: 'Done and checked.' })
    await t.endMain('m5', 'Is it done? Yes: every file is checked.')
    expect(compactKeeps(t.compacts), 'no question waits on the user: it runs').toEqual(['d'])
  })

  test(`a turn the user stops drops the queued compact (0.14.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'a', then: 'Carry on.' })
    await $.turn.complete({ answer: '', reason: 'aborted', durationMs: 1, isAborted: true, turnId: 'a1' } as never)
    await t.clock.settle()
    expect(t.compacts, 'nothing compacted').toHaveLength(0)
    expect(t.toasts, 'said').toContain('Compact dropped: the turn was stopped.')
    await t.endMain('m2')
    expect(t.compacts, 'not kept for later').toHaveLength(0)
    expect(t.prompts, 'no message').toEqual([])
  })

  test(`the 95% save told while it compacts: the chat is compacted, the then message is not sent (0.14.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await saveChat($, on, surface)
    t.compactReply.value = async () => {
      await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 96, resetsAt: new Date(t.resetsAt).toISOString() }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
      return OK_COMPACT
    }
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'a', then: 'Carry on with step 4.' })
    await t.endMain('m1')
    expect(t.compacts, 'compacted').toHaveLength(1)
    expect(t.runs, 'the save went: the chat is idle while it compacts').toHaveLength(1)
    expect(t.prompts, 'no then message: the save stops the work').toEqual([])
    expect(compactLog(t.files).some(l => / compact: chat sess1 then not sent, the 95% save went while it compacted$/.test(l)), 'logged').toBe(true)
  })
}

test(`a compact refused because a turn runs is told apart by the engine's own words, any other refusal is not (0.14.0)`, () => {

  expect(turnRunning('side-panel: $.session.compact: a turn is running (t9); the conversation compacts between turns, so call it from turn.complete or later')).toBe(true)
  expect(turnRunning('side-panel: $.session.compact: compaction is switched off in this session (DISABLE_COMPACT), for /compact and plugins alike')).toBe(false)
  expect(turnRunning('the summary request failed: 529 overloaded')).toBe(false)
  expect(turnRunning('side-panel: $.turn.abort: no turn is running (asked for t9)')).toBe(false)
})

function compactCommand($: Engine, on: On) {
  const runs: { args: string; promptsBefore: number }[] = []
  const fail = { on: false }
  const seen: { prompts: string[] } = { prompts: [] }
  on('command.run', { command: 'compact' }, async (_$, e) => {
    runs.push({ args: e.args, promptsBefore: seen.prompts.length })
    if (fail.on) throw new Error('the command queue is closed')
    await $.session.compact({ trigger: 'manual', messages: CHAT_SO_FAR, ...(e.args ? { instructions: e.args } : {}) } as never)
    return { text: '' } as never
  })
  return { runs, fail, seen }
}

const CHAT_SO_FAR = [{ role: 'user', text: 'The chat so far.', toolUses: [], handle: 'h1' }]

const compactTriggers = (compacts: unknown[]) => compacts.map(c => (c as { trigger?: string }).trigger)

const NEXT_STEP = 'End the summary with this next step, word for word: '
const CARRY_ON = "Side Panel: compacted, carrying on with the summary's next step."

function hooksOf() {
  const hooks: { event: string; fn: (...args: unknown[]) => unknown }[] = []

  const chain: { catch: () => unknown } = { catch: () => chain }
  register(((event: string, a: unknown, b: unknown) => {
    hooks.push({ event, fn: (typeof a === 'function' ? a : b) as (...args: unknown[]) => unknown })
    return chain
  }) as never, {} as never)
  return hooks
}

test(`the mod hooks no session.compact and no settings.read event: the advisor in the settings file applies (0.14.2, 0.19.0)`, () => {
  const hooked = hooksOf().map(h => h.event)
  expect(hooked.length, 'the mod does register hooks').toBeGreaterThan(5)
  expect(hooked, 'session.start is one of them (the recorder sees the real list)').toContain('session.start')
  expect(hooked.filter(h => h === 'session.compact'), 'none on session.compact').toEqual([])
  expect(hooked.filter(h => h === 'settings.read'), 'none on settings.read').toEqual([])
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`in the desktop app (an SDK chat) the main turn's end runs /compact with keep and the next step as its words, then sends one short line that never holds the then sentence (0.14.2) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const cmd = compactCommand($, on)
    const t = await saveChat($, on, surface, { sdk: true })
    cmd.seen.prompts = t.prompts
    await t.read(1)
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'the deck job: notes.md', then: 'Read notes.md and carry on with step 4.' })
    expect(cmd.runs, 'mid-turn: nothing').toEqual([])
    await t.endMain('m1')
    expect(cmd.runs.map(r => r.args), 'the turn ended: /compact with keep, a blank line, then the next step').toEqual([
      `the deck job: notes.md\n\n${NEXT_STEP}Read notes.md and carry on with step 4.`,
    ])
    expect(compactTriggers(t.compacts), "the one compaction is the engine's own /compact, never the mod's $.session.compact (the engine refuses it there)").toEqual(['manual'])
    expect(compactKeeps(t.compacts), 'the summarizer is told those words').toEqual([`the deck job: notes.md\n\n${NEXT_STEP}Read notes.md and carry on with step 4.`])
    expect(cmd.runs[0]?.promptsBefore, 'the command goes before the carry-on line').toBe(0)
    expect(t.prompts, 'then, after it, one short line').toEqual([CARRY_ON])
    expect(t.prompts[0], 'the exact words').toBe("Side Panel: compacted, carrying on with the summary's next step.")
    expect(t.prompts.join(' '), 'the then sentence is never in it').not.toContain('Read notes.md')
    expect(t.toasts.some(x => /^Compacting this chat, as Claude asked/.test(x)), 'a toast says it starts').toBe(true)
    const lines = compactLog(t.files)
    expect(lines.some(l => / compact: chat sess1 sent as \/compact, keeping: the deck job: notes\.md$/.test(l)), 'logged, with keep alone').toBe(true)
    expect(lines.some(l => / compact: chat sess1 then sent in the summary: Read notes\.md and carry on with step 4\.$/.test(l)), 'the carry-on logged').toBe(true)

    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k2', keep: 'the other job', then: 'Wait for the three helpers, then review each.' })
    await t.endMain('m2')
    expect(cmd.runs[1]?.args, 'its own next step in the words').toBe(`the other job\n\n${NEXT_STEP}Wait for the three helpers, then review each.`)
    expect(t.prompts, 'the message is the same whatever the then sentence').toEqual([CARRY_ON, CARRY_ON])
    await t.endMain('m3')
    expect(cmd.runs, 'once each').toHaveLength(2)
  })

  test(`in the desktop app a compact with no then: /compact holds keep alone and no carry-on line goes (0.14.2) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const cmd = compactCommand($, on)
    const t = await saveChat($, on, surface, { sdk: true })
    cmd.seen.prompts = t.prompts
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'the deck job: notes.md' })
    await t.endMain('m1')
    expect(cmd.runs.map(r => r.args), 'keep alone, no next step').toEqual(['the deck job: notes.md'])
    expect(compactKeeps(t.compacts), 'the summarizer is told keep alone').toEqual(['the deck job: notes.md'])
    expect(t.prompts, 'nothing to carry on with: no message').toEqual([])
  })

  test(`in the desktop app a refused /compact is said in a toast and logged, with no then message (0.14.1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const cmd = compactCommand($, on)
    const t = await saveChat($, on, surface, { sdk: true })
    cmd.seen.prompts = t.prompts
    cmd.fail.on = true
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k1', keep: 'a', then: 'Carry on.' })
    await t.endMain('m1')
    expect(cmd.runs, 'tried').toHaveLength(1)
    expect(t.toasts.some(x => /^Could not compact: \S/.test(x)), `said, got ${t.toasts.join(' | ')}`).toBe(true)
    expect(compactLog(t.files).some(l => / compact: chat sess1 failed: \S/.test(l)), 'logged').toBe(true)
    expect(t.prompts, 'no then message').toEqual([])
  })

  test(`in the desktop app the Compact session button runs /compact too, only on the user's press (0.14.1) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const cmd = compactCommand($, on)
    const { clock, usage, compacts } = rig(on, {})
    usage.breakdown = breakdownOf()
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: false } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.settle()
    expect(cmd.runs, 'nothing without a press').toEqual([])
    await v.press({ key: 'compact' })
    await clock.settle()
    expect(cmd.runs.map(r => r.args), "the user's press: /compact, with no words of its own").toEqual([''])
    expect(compactTriggers(compacts), "only the engine's own /compact raised a compaction, never the mod's $.session.compact there").toEqual(['manual'])
    expect(compactKeeps(compacts), 'and the summarizer was handed nothing of ours').toEqual([undefined])
  })
}

async function carryChat($: Engine, on: On, surface: 'desktop' | 'terminal', sdk: boolean) {
  const cmd = sdk ? compactCommand($, on) : null
  const t = await saveChat($, on, surface, { sdk })
  if (cmd) cmd.seen.prompts = t.prompts

  const compactThen = async (n: number) => {
    await t.callTool({ tool: COMPACT_TOOL, tool_use_id: `k${n}`, keep: `job ${n}`, then: `Carry on with step ${n}.` })
    await t.endMain(`m${n}`)
  }

  const whileCompacting = (during: () => Promise<unknown>) => {
    t.compactReply.value = async () => {
      await during()
      return OK_COMPACT
    }
  }
  const sent = () => compactLog(t.files).filter(l => / then sent in the summary: /.test(l))
  const notSent = () => compactLog(t.files).filter(l => / then not sent, the chat already went on after the compact /.test(l))
  return { ...t, cmd, compactThen, whileCompacting, sent, notSent }
}

for (const surface of ['terminal', 'desktop'] as const) {
  for (const sdk of [false, true]) {
    const where = `${sdk ? 'desktop app' : 'REPL'}, ${surface}`

    test(`no prompt comes in while it compacts: the carry-on line goes as before (0.14.9) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
      const t = await carryChat($, on, surface, sdk)
      await t.compactThen(1)
      expect(t.compacts, 'compacted').toHaveLength(1)
      expect(t.prompts, 'the one line after it').toEqual([CARRY_ON])
      expect(t.sent(), 'logged as sent').toHaveLength(1)
      expect(t.notSent(), 'no line says it was held back').toEqual([])
    })

    test(`a user prompt comes in while it compacts: no carry-on line, and the log says why (0.14.9) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
      const t = await carryChat($, on, surface, sdk)
      t.whileCompacting(() => $.prompt.submit({ text: 'wait, use the blue one', origin: { kind: 'composer' } } as never))
      await t.compactThen(1)
      expect(t.compacts, 'compacted all the same').toHaveLength(1)
      expect(t.prompts, "the user's words went in, the line did not").toEqual(['wait, use the blue one'])
      expect(t.notSent(), 'one line says so').toHaveLength(1)
      expect(t.notSent()[0], 'naming what came in first').toMatch(/ compact: chat sess1 then not sent, the chat already went on after the compact \(first in: composer\)$/)
      expect(t.sent(), 'never logged as sent').toEqual([])
      expect(t.toasts.some(x => /next message could not be sent/.test(x)), 'no toast about it').toBe(false)
    })

    test(`a task notification that comes in while it compacts holds the line back too (0.14.9) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
      const t = await carryChat($, on, surface, sdk)
      t.whileCompacting(() => $.prompt.submit({ text: '<task-notification>done</task-notification>', origin: { kind: 'task-notification' } } as never))
      await t.compactThen(1)
      expect(t.prompts, 'the notification went in, the line did not').toEqual(['<task-notification>done</task-notification>'])
      expect(t.notSent()[0], 'logged').toMatch(/\(first in: task-notification\)$/)
    })

    test(`a /compact prompt while it compacts is not the chat going on: the line still goes (0.14.9) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
      const t = await carryChat($, on, surface, sdk)
      t.whileCompacting(() => $.prompt.submit({ text: '/compact', command: { name: 'compact', args: '' }, origin: { kind: 'composer' } } as never))
      await t.compactThen(1)
      expect(t.prompts, 'the /compact line, then the carry-on line').toEqual(['/compact', CARRY_ON])
      expect(t.notSent(), 'not held back').toEqual([])
    })

    test(`after a line held back, the next compact sends its line as before; a prompt before the compact does not count (0.14.9) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
      const t = await carryChat($, on, surface, sdk)
      t.whileCompacting(() => $.prompt.submit({ text: 'one more thing', origin: { kind: 'composer' } } as never))
      await t.compactThen(1)
      expect(t.prompts, 'held back').toEqual(['one more thing'])

      t.compactReply.value = OK_COMPACT
      await $.prompt.submit({ text: 'go on', origin: { kind: 'composer' } } as never)
      await $.turn.start({ text: 'go on', turnId: 'g1' } as never)
      await t.compactThen(2)
      expect(t.compacts, 'both compacted').toHaveLength(2)
      expect(t.prompts, 'this time the line goes').toEqual(['one more thing', 'go on', CARRY_ON])
      expect([t.notSent().length, t.sent().length], 'one held back, one sent').toEqual([1, 1])

      t.whileCompacting(() => $.prompt.submit({ text: 'thanks', origin: { kind: 'composer' } } as never))
      await t.callTool({ tool: COMPACT_TOOL, tool_use_id: 'k3', keep: 'job 3' })
      await t.endMain('m3')
      expect(t.prompts.slice(3), "the user's words only").toEqual(['thanks'])
      expect(t.notSent(), 'no new line: there was no carry-on to hold back').toHaveLength(1)
    })

    test(`a prompt that never gets in (a hook beneath drops it) does not hold the line back (0.14.9) (${where})`, { timeoutMs: 30000 }, async ($, on) => {
      const t = await carryChat($, on, surface, sdk)

      t.promptDrops.add('drop me')
      let got: unknown
      t.whileCompacting(async () => {
        got = await $.prompt.submit({ text: 'drop me', origin: { kind: 'composer' } } as never)
      })
      await t.compactThen(1)
      expect(got, 'it was dropped').toEqual({ drop: 'refused' })
      expect(t.prompts, 'nothing of it went in, the line did').toEqual([CARRY_ON])
      expect(t.notSent(), 'not held back').toEqual([])
    })
  }
}

type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

const wordsOf = (n: unknown): string =>
  typeof n === 'string' ? n : n && typeof n === 'object' ? ((n as Drawn).children ?? []).map(wordsOf).join('') : ''

function keyedIn(n: unknown, key: string): Drawn | undefined {
  if (!n || typeof n !== 'object') return undefined
  const node = n as Drawn
  if (node.props?.key === key) return node
  for (const c of node.children ?? []) {
    const hit = keyedIn(c, key)
    if (hit) return hit
  }
  return undefined
}

const treeOf = async (v: View) => (v as unknown as { drawn: () => Promise<unknown> }).drawn()

const usageCells = async (v: View, id: string) => {
  const r = keyedIn(await treeOf(v), `use-${id}`)
  return r ? (r.children ?? []).filter(c => c && typeof c === 'object').map(wordsOf).slice(1) : null
}

const wordsAt = async (v: View, key: string) => {
  const hit = keyedIn(await treeOf(v), key)
  return hit ? wordsOf(hit) : ''
}

const textsUnder = async (v: View, key: string) => (keyedIn(await treeOf(v), key)?.children ?? []).filter(c => (c as Drawn)?.type === 'Text').map(wordsOf)

const answerOf = async (v: View) => {
  const [label = '', words = ''] = await textsUnder(v, 'adv-answer')
  return { label, words }
}

const rowCells = async (v: View, i: number) => {
  const r = keyedIn(await treeOf(v), `bm-row-${i}`)
  return r ? (r.children ?? []).filter(c => c && typeof c === 'object' && (c as Drawn).props?.display !== 'none').map(wordsOf).slice(1) : null
}

const at11 = (h: number, m: number) => new Date(2026, 10, 6, h, m, 0).getTime()

const splitRow = (name: string, model: string, role: SplitRow['role'], effort: string, tokens: number, usd: number, share: number, more: Partial<SplitRow> = {}): SplitRow => ({
  name,
  model,
  role,
  effort,
  fast: false,
  tokens,
  usd,
  share,
  tip: '',
  ...more,
})

const SPLIT_4: ChatSplit = {
  rows: [
    splitRow('Sonnet 5.5', 'claude-sonnet-5-5', 'lead', 'Extra', 860_000, 0.46, 0.48, { tip: 'Extra until 10:50 AM, Max 10:50 to 10:56 AM, Extra since 10:56 AM' }),
    splitRow('Opus 5.5', 'claude-opus-5-5', 'earlier lead', 'Max', 180_000, 0.12, 0.1, { fast: true }),
    splitRow('Opus 5.5', 'claude-opus-5-5', 'advisor', '', 432_000, 0.47, 0.24, { tip: 'The advisor has no effort setting' }),
    splitRow('Haiku 4.5', 'claude-haiku-4-5', 'helpers', 'High, Medium', 326_000, 0.07, 0.18, { tip: '2 helpers' }),
  ],
  tokens: 1_798_000,
  usd: 1.12,
  allOnLead: { name: 'Opus', usd: 1.96 },
}

const call = (at: number | null, text: string, kind: AdvisorCall['kind'] = 'answer'): AdvisorCall => ({ at, kind, text, by: 'lead' })
const ANSWERS_3 = [
  call(at11(10, 42), 'Start from the failing login test, not from auth.ts.'),
  call(at11(10, 51), 'Same error twice means the test reads the old config.'),
  call(at11(10, 58), 'The fix looks right. Run the full suite before saying done.'),
]
const advisorOf = (calls: AdvisorCall[]): AdvisorInfo => ({ name: 'Opus 5.5', lead: 'Sonnet 5.5', leadEffort: 'Extra', calls, start: at11(10, 38) })

type Dollar = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]

async function teamChat($: Dollar, on: On, surface: 'desktop' | 'terminal', split: unknown, advisor: unknown, columns = 60, tiles?: { tokens: number; cost: number }) {
  const t = rig(on, {})
  t.team.split = split
  t.team.advisor = advisor
  if (tiles) {
    t.team.tokens = tiles.tokens
    t.team.cost = tiles.cost
  }
  await t.clock.set(at11(11, 0))
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
  await t.clock.settle()
  const v = await mountPane($, surface, columns)
  await t.clock.settle()
  return { ...t, v }
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`By model: while the totals run ahead, a Not counted yet row holds the difference (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { v } = await teamChat($, on, surface, { ...SPLIT_4, at: at11(10, 42) }, null, 60, { tokens: 2_000_000, cost: 1.38 })
    expect(await rowCells(v, 3), 'the model rows unchanged').toEqual(['Haiku 4.5 · High, Medium · helpers', '326k', '$0.07'])
    expect(await rowCells(v, 4), 'the difference, since the last count').toEqual(['Not counted yet · since 10:42 AM', '202k', '$0.26'])
    expect(await rowCells(v, 5), 'one row more, no other').toBeNull()
    if (surface === 'desktop') {
      const bar = (await v.findAll({ type: 'Svg' })).find(s => String(s.props.alt).startsWith('By model:'))
      expect(bar?.props.alt, 'the bar says its share too').toBe('By model: Opus 5.5 22%, Sonnet 5.5 43%, Opus 5.5 9%, Haiku 4.5 16%, Not counted yet 10%')
      const fills = [...String(bar?.props.source).matchAll(/<rect x="[\d.]+" width="[\d.]+" height="6" fill="([^"]+)"/g)].map(m => m[1])
      expect(fills.at(-1), 'its part last, in the Free space grey').toBe('rgba(128,128,128,0.175)')
      const squares = (await v.findAll({ type: 'Svg' })).filter(s => /rx="2\.5" fill="/.test(String(s.props.source))).map(s => /fill="([^"]+)"/.exec(String(s.props.source))?.[1])
      expect(squares.at(-1), 'its square the same grey').toBe('rgba(128,128,128,0.175)')
    }
  })
}

test('By model: no Not counted yet row once the chat rests and the rows add up to the tiles, nor a time when the count has none', { timeoutMs: 30000 }, async ($, on) => {
  const { v, team } = await teamChat($, on, 'desktop', { ...SPLIT_4, at: at11(10, 42) }, null, 60, { tokens: 1_798_000, cost: 1.12 })
  expect(await rowCells(v, 4), 'equal: no row').toBeNull()
  team.tokens = 1_798_400
  team.cost = 1.124
  await v.unmount()
  const near = await mountPane($, 'desktop')
  expect(await rowCells(near, 4), 'a few hundred tokens and under a cent: no row').toBeNull()
  await near.unmount()
  team.split = SPLIT_4
  team.tokens = 2_000_000
  team.cost = 1.38
  const noTime = await mountPane($, 'desktop')
  expect(await rowCells(noTime, 4), 'a count with no time: no "since"').toEqual(['Not counted yet', '202k', '$0.26'])
})

for (const surface of ['desktop', 'terminal'] as const) {

  test(`By model: under the tiles, one row per model and role, dearest first (0.20.2), the bar, and what it would cost all on one model (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { v } = await teamChat($, on, surface, SPLIT_4, null)
    const texts = await textsOf(v)
    expect(texts.includes('By model'), `the header: ${texts.join(' | ')}`).toBe(true)
    expect(texts.indexOf('Total tokens') < texts.indexOf('By model'), 'under the tiles').toBe(true)
    expect(texts.indexOf('By model') < texts.indexOf('Environment'), 'inside the top card, above the rest').toBe(true)
    expect(await rowCells(v, 0), 'the dearest first; the advisor has no effort: none shown').toEqual(['Opus 5.5 · advisor', '432k', '$0.47'])
    expect(await rowCells(v, 1), 'the lead: name, effort, role; tokens; cost').toEqual(['Sonnet 5.5 · Extra · lead', '860k', '$0.46'])
    expect(await rowCells(v, 2), 'fast mode said after the role').toEqual(['Opus 5.5 · Max · earlier lead · fast', '180k', '$0.12'])
    expect(await rowCells(v, 3), 'the cheapest last: the helpers, every effort they used').toEqual(['Haiku 4.5 · High, Medium · helpers', '326k', '$0.07'])
    expect(await rowCells(v, 4), 'four rows, no more').toBeNull()
    expect(texts.includes('All on Opus ≈ $1.96 · this mix ≈ 43% less'), 'what the chat would cost all on one model').toBe(true)

    const tree = await treeOf(v)
    const tipOf = (i: number) => (keyedIn(tree, `bm-row-${i}`)?.children ?? []).find(c => (c as Drawn)?.props?.display === 'none') as Drawn | undefined
    expect(wordsOf(tipOf(1)), 'the lead: its effort stretches').toBe('Extra until 10:50 AM, Max 10:50 to 10:56 AM, Extra since 10:56 AM')
    expect(tipOf(1)?.props?.position, 'in the flow, over nothing (0.19.0)').toBeUndefined()
    expect(JSON.stringify(tipOf(1)), 'shown on hover').toContain('"display":"flex"')
    expect(tipOf(2), 'no tip, no card').toBeUndefined()
    expect(wordsOf(tipOf(0)), 'the advisor: its words moved with its row').toBe('The advisor has no effort setting')
    expect(wordsOf(tipOf(3)), 'the helpers: how many').toBe('2 helpers')
    if (surface === 'desktop') {
      const bar = (await v.findAll({ type: 'Svg' })).find(s => String(s.props.alt).startsWith('By model:'))
      expect(bar?.props.alt, 'the bar says each share, dearest first too').toBe('By model: Opus 5.5 24%, Sonnet 5.5 48%, Opus 5.5 10%, Haiku 4.5 18%')
      const src = String(bar?.props.source)

      expect([...src.matchAll(/<rect x="[\d.]+" width="[\d.]+" height="6" fill="([^"]+)"/g)].map(m => m[1]), 'the parts in order').toEqual(['#00A888', '#338CED', '#E76624', '#959595'])
      expect(bar?.props.height, '6 px high').toBe(6)
      const squares = (await v.findAll({ type: 'Svg' })).filter(s => /rx="2\.5" fill="#/.test(String(s.props.source))).map(s => /fill="([^"]+)"/.exec(String(s.props.source))?.[1])
      expect(squares, "each row's square in its colour").toEqual(['#00A888', '#338CED', '#E76624', '#959595'])
    }

    await v.press({ key: 'group-sec-bymodel' })
    expect((await textsOf(v)).includes('By model'), 'the header stays').toBe(true)
    expect(await rowCells(v, 0), 'no rows').toBeNull()
    expect((await textsOf(v)).some(t => t.startsWith('All on')), 'no All on line').toBe(false)
    await v.press({ key: 'group-sec-bymodel' })
    expect(await rowCells(v, 0), 'open again').toEqual(['Opus 5.5 · advisor', '432k', '$0.47'])
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`By model: outside prices and plan tips (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const split: ChatSplit = {
      ...SPLIT_4,
      rows: [
        ...SPLIT_4.rows,
        splitRow('GPT-5.6 Luna', 'gpt-5.6-luna', 'helpers', '', 100_000, 8.2, 0.05, { api: true, priced: true, via: 'openai', tip: '1 helper' }),
        splitRow('Gemini 4 Neon', 'gemini-4-neon-high', 'helpers', '', 100_000, 1.5, 0.05, { api: true, priced: true, via: 'perplexity', tip: '1 helper' }),
        splitRow('Gemini 4 Carbon', 'gemini-4-carbon-high', 'helpers', '', 100_000, 0, 0.05, { api: true, priced: false, tip: '1 helper' }),
      ],
      tokens: SPLIT_4.tokens + 300_000,
      usd: SPLIT_4.usd + 8.2 + 1.5,
      allOnLead: { name: 'Opus', usd: 20 },
    }
    const { v } = await teamChat($, on, surface, split, null, 60)
    expect((await textsOf(v)).includes('All on Opus ≈ $20.00 · this mix ≈ 46% less')).toBe(true)
    expect(await rowCells(v, 0)).toEqual(['GPT-5.6 Luna · helpers', '100k', '≈$8.20'])
    expect(await rowCells(v, 1)).toEqual(['Gemini 4 Neon · helpers', '100k', '≈$1.50'])
    expect(await rowCells(v, 6)).toEqual(['Gemini 4 Carbon · helpers', '100k', 'n/a'])
    const tree = await treeOf(v)
    const tipOf = (i: number) => wordsOf((keyedIn(tree, `bm-row-${i}`)?.children ?? []).find(c => (c as Drawn)?.props?.display === 'none'))
    expect(tipOf(0)).toBe('1 helper · API price (OpenAI list), paid by your ChatGPT plan')
    expect(tipOf(1)).toBe('1 helper · API price (via perplexity), paid by your Google AI Pro plan')
    expect(tipOf(6)).toBe('1 helper · API price (not listed), paid by your Google AI Pro plan')
    const gptCost = (keyedIn(tree, 'bm-row-0')?.children ?? []).filter(c => (c as Drawn)?.type === 'Box').at(-1) as Drawn | undefined
    expect(JSON.stringify(gptCost)).toContain('"color":"subtle"')
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`By model: a real chat, dearest first, and a long cost widens its column so it never meets the tokens (0.20.2, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const drafts = [
      splitRow('Fable 5.2', 'claude-fable-5-2', 'lead', 'High', 46_900_000, 48.59, 0),
      splitRow('Opus 5.5', 'claude-opus-5-5', 'earlier lead', 'Max', 990_500_000, 484.22, 0),
      splitRow('Fable 5.2', 'claude-fable-5-2', 'advisor', '', 10_000_000, 97.6, 0),
      splitRow('Opus 5.5', 'claude-opus-5-5', 'advisor', '', 695_000, 3.52, 0),
      splitRow('Opus 5.5', 'claude-opus-5-5', 'helpers', 'Max', 17_050_000_000, 7296.5, 0),
      splitRow('Fable 5.2', 'claude-fable-5-2', 'helpers', 'High', 374_000_000, 351.82, 0),
      splitRow('Sonnet 5.5', 'claude-sonnet-5-5', 'helpers', 'Max, Medium', 6_700_000, 2.56, 0),
      splitRow('Fable 5.1', 'claude-fable-5-1', 'helpers', 'Max', 2_500_000, 10.01, 0),
    ]
    const tokens = drafts.reduce((n, r) => n + r.tokens, 0)
    const usd = drafts.reduce((n, r) => n + r.usd, 0)
    const rows = drafts.map(r => ({ ...r, share: r.tokens / tokens }))
    const { v } = await teamChat($, on, surface, { rows, tokens, usd, allOnLead: null }, null, 44)
    const cells: string[][] = []
    for (let i = 0; i < 9; i++) {
      const c = await rowCells(v, i)
      if (c) cells.push(c)
    }
    expect(cells.map(c => c[2]), 'the costs, dearest first').toEqual(['$7296.50', '$484.22', '$351.82', '$97.60', '$48.59', '$10.01', '$3.52', '$2.56'])
    expect(cells[0], 'the dearest row whole').toEqual(['Opus 5.5 · Max · helpers', '17.05B', '$7296.50'])
    expect(cells[7], 'the cheapest row whole').toEqual(['Sonnet 5.5 · Max, Medium · helpers', '6.7M', '$2.56'])

    const tree = await treeOf(v)
    const widths = cells.map((_, i) => (keyedIn(tree, `bm-row-${i}`)?.children ?? []).slice(0, 4).map(c => Number((c as Drawn)?.props?.width)))
    const [square = 0, name = 0, tok = 0, cost = 0] = widths[0] ?? []
    expect(widths.every(w => w.join() === [square, name, tok, cost].join()), `one set of columns: ${JSON.stringify(widths)}`).toBe(true)
    expect(cost, 'the cost column: "$7296.50" and one column between it and the tokens').toBe(9)
    expect(tok, 'the tokens column: "17.05B" fits').toBe(6)
    expect(square + name + tok + cost, 'the row as wide as the card').toBe(Number(keyedIn(tree, 'bm-row-0')?.props?.width))
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`By model: a row's hover words open on a line of their own under it, in the flow, covering nothing (0.19.0, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { v } = await teamChat($, on, surface, { ...SPLIT_4, at: at11(10, 42) }, null, 60, { tokens: 2_000_000, cost: 1.38 })
    const tree = await treeOf(v)
    const placed: string[] = []
    const walk = (n: unknown) => {
      if (!n || typeof n !== 'object') return
      const d = n as Drawn
      if (d.props?.position === 'absolute') placed.push(String(d.props?.key ?? d.type))
      for (const c of d.children ?? []) walk(c)
    }
    const bymodel = keyedIn(tree, 'bymodel')
    expect(bymodel, 'By model drawn').toBeDefined()
    walk(bymodel)
    expect(placed, 'nothing in By model drawn over the rest').toEqual([])
    const words: [number, string][] = [
      [0, 'The advisor has no effort setting'],
      [1, 'Extra until 10:50 AM, Max 10:50 to 10:56 AM, Extra since 10:56 AM'],
      [3, '2 helpers'],
      [4, 'Spent since the chat last rested. Sorted into its models when it rests again.'],
    ]
    for (const [i, said] of words) {
      const row = keyedIn(tree, `bm-row-${i}`)
      const tip = (row?.children ?? []).find(c => (c as Drawn)?.props?.display === 'none') as Drawn | undefined
      expect(wordsOf(tip), `row ${i}: its words`).toBe(said)
      expect(row?.props?.flexWrap, `row ${i} wraps, so its words take a line of their own`).toBe('wrap')
      expect(tip?.props?.width, `row ${i}: the words as wide as the row`).toBe(row?.props?.width)
      expect(tip?.props?.paddingLeft, `row ${i}: under the name, past the square`).toBe(3)
      expect([tip?.props?.top, tip?.props?.left], `row ${i}: no offsets`).toEqual([undefined, undefined])

      expect(JSON.stringify((tip as { hover?: unknown } | undefined)?.hover), `row ${i}: shown on hover`).toBe('{"display":"flex"}')
      const text = (tip?.children ?? []).find(c => (c as Drawn)?.type === 'Text') as Drawn | undefined
      expect(text?.props?.color, `row ${i}: subtle, as the "All on" line is`).toBe('subtle')
    }
    expect(await rowCells(v, 0), 'the row itself as before').toEqual(['Opus 5.5 · advisor', '432k', '$0.47'])
    expect(await rowCells(v, 4), 'the Not counted yet row as before').toEqual(['Not counted yet · since 10:42 AM', '202k', '$0.26'])
  })
}

test(`By model is left out until the chat has a counted reply; the All on line only when it would cost more`, { timeoutMs: 30000 }, async ($, on) => {
  const { v, team } = await teamChat($, on, 'desktop', { rows: [], tokens: 0, usd: 0, allOnLead: null }, null)
  expect((await textsOf(v)).includes('By model'), 'no rows: no By model').toBe(false)
  await v.unmount()
  team.split = null
  const none = await mountPane($, 'desktop')
  expect((await textsOf(none)).includes('By model'), 'nothing counted yet: none').toBe(false)
  await none.unmount()

  team.split = { rows: [splitRow('Opus 5.5', 'claude-opus-5-5', 'lead', 'Extra', 1_800_000, 0.97, 1)], tokens: 1_800_000, usd: 0.97, allOnLead: null }
  const one = await mountPane($, 'desktop')
  expect(await rowCells(one, 0), 'the one row').toEqual(['Opus 5.5 · Extra · lead', '1.8M', '$0.97'])
  expect((await textsOf(one)).some(t => t.startsWith('All on')), 'one model: no All on line').toBe(false)
  await one.unmount()

  team.split = { ...SPLIT_4, allOnLead: { name: 'Haiku 4.5', usd: 0.3 } }
  const cheaper = await mountPane($, 'desktop')
  expect((await textsOf(cheaper)).some(t => t.startsWith('All on')), 'cheaper all on one: no line').toBe(false)
  await cheaper.unmount()
  team.split = { ...SPLIT_4, allOnLead: { name: 'Opus', usd: 1.12 } }
  const same = await mountPane($, 'desktop')
  expect((await textsOf(same)).some(t => t.startsWith('All on')), 'the same: no line').toBe(false)
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the Advisor card once asked is one line: who advises, how often, when it last answered (0.19.2) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { v, team } = await teamChat($, on, surface, null, advisorOf(ANSWERS_3))
    const texts = await textsOf(v)
    expect(texts.indexOf('Advisor') >= 0 && texts.indexOf('Advisor') < texts.indexOf('Environment'), `right after the top card: ${texts.join(' | ')}`).toBe(true)
    expect(await wordsAt(v, 'adv-head'), 'one line').toBe('AdvisorOpus 5.5 · asked 3 times · last 10:58 AM')
    expect(await wordsAt(v, 'adv-more-0'), 'nothing under it').toBe('')
    expect(texts.some(t => t.includes('The fix looks right')), 'no answer words').toBe(false)
    for (const key of ['adv-pair', 'adv-time', 'adv-answer', 'adv-how', 'adv-earlier', 'adv-under']) expect(await wordsAt(v, key), `no ${key}`).toBe('')
    const buttons = (await v.findAll({ type: 'Button' })).map(b => String(b.key))
    expect(buttons.filter(k => k.startsWith('adv-') || k === 'group-sec-advisor'), 'no dot, no arrow').toEqual([])
    await v.unmount()
    team.advisor = advisorOf([ANSWERS_3[0]!])
    const once = await mountPane($, surface)
    expect(await wordsAt(once, 'adv-head'), 'once').toBe('AdvisorOpus 5.5 · asked once · last 10:42 AM')
    await once.unmount()

    team.advisor = { ...FABLE_ADV, calls: ANSWERS_3 }
    const fable = await mountPane($, surface)
    expect(await wordsAt(fable, 'adv-head'), 'Fable 5.2').toBe('AdvisorFable 5.2 · asked 3 times · last 10:58 AM')
    expect(await wordsAt(fable, 'adv-under'), 'one line, ultracode or not').toBe('')
  })
}

test(`the Advisor line's last part: a failed answer and why, an encrypted one by its time, none when its time is unknown (0.19.2)`, { timeoutMs: 30000 }, async ($, on) => {
  const { v, team } = await teamChat($, on, 'desktop', null, advisorOf([ANSWERS_3[0]!, call(at11(10, 45), 'overloaded', 'error')]))
  expect(await wordsAt(v, 'adv-head'), 'the last one failed, and why').toBe('AdvisorOpus 5.5 · asked 2 times · last failed (overloaded)')
  await v.unmount()
  const forms: [AdvisorCall[], string][] = [
    [[call(at11(10, 40), '', 'error')], 'AdvisorOpus 5.5 · asked once · last failed'],
    [[ANSWERS_3[0]!, { ...call(at11(10, 50), '', 'redacted'), outTokens: 16_701 }], 'AdvisorOpus 5.5 · asked 2 times · last 10:50 AM'],
    [[ANSWERS_3[0]!, call(null, 'Ship it.')], 'AdvisorOpus 5.5 · asked 2 times'],
  ]
  for (const [calls, said] of forms) {
    team.advisor = advisorOf(calls)
    const w = await mountPane($, 'desktop')
    expect(await wordsAt(w, 'adv-head'), said).toBe(said)
    await w.unmount()
  }
})

test(`a narrow pane: the Advisor line goes on part by part under it, so its last part is never cut (0.19.2)`, { timeoutMs: 30000 }, async ($, on) => {
  const calls = [...ANSWERS_3, call(at11(10, 59), 'overloaded', 'error')]
  const { v, team } = await teamChat($, on, 'desktop', null, advisorOf(calls), 36)
  expect(await wordsAt(v, 'adv-head'), 'what fits beside the title').toBe('AdvisorOpus 5.5 · asked 4 times')
  expect(await wordsAt(v, 'adv-more-0'), 'the last part whole, under it').toBe('last failed (overloaded)')
  await v.unmount()

  const nine = Array.from({ length: 9 }, (_, i) => call(at11(11, 23 + i), 'x'))
  team.advisor = { ...FABLE_ADV, calls: nine }
  const pane = await mountPane($, 'desktop', 44)
  expect(await wordsAt(pane, 'adv-head'), 'one line in the pane').toBe('AdvisorFable 5.2 · asked 9 times · last 11:31 AM')
  expect(await wordsAt(pane, 'adv-more-0'), 'nothing under it').toBe('')
})

test(`the Advisor card with 20 answers is still one line (0.19.2)`, { timeoutMs: 30000 }, async ($, on) => {
  const calls = Array.from({ length: 20 }, (_, i) => call(at11(10, 39) + i * 60_000, `Answer ${i + 1}: ${'Keep the change small. '.repeat(40)}`))
  const { v } = await teamChat($, on, 'desktop', SPLIT_4, advisorOf(calls))
  expect(await wordsAt(v, 'adv-head')).toBe('AdvisorOpus 5.5 · asked 20 times · last 10:58 AM')
  expect(JSON.stringify(await treeOf(v)).includes('Keep the change small'), 'no answer drawn').toBe(false)
})

test(`a count of the chat's files writes By model and the Advisor card to the panel's state (0.16.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const texts: Record<string, string> = {
    [MAIN]: responseLine('m1', 'claude-opus-5-5', BIG_USAGE),
    [AGENT]: responseLine('h1', 'claude-haiku-4-5-20251001', BIG_USAGE),
  }
  const disk = chatDisk(on, texts)
  const { clock, stateSets } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await v.find({ type: 'Text', text: /^Total chat cost$/ }), 'counted').toBeDefined()
  const split = stateSets.split as ChatSplit | undefined
  expect(Array.isArray(split?.rows), `split written: ${JSON.stringify(split)}`).toBe(true)
  expect('advisor' in stateSets, 'advisor written (null: none attached)').toBe(true)
})

test(`a running helper's glide goes on where the clock puts it when the pane draws again, so it never starts over (0.16.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Glide', subagentType: 'general-purpose' } as never)
  await clock.settle()

  const delays = async () => {
    const v = await mountPane($, 'desktop')
    await clock.settle()
    const src = String((await v.findAll({ type: 'Svg' })).find(s => s.props.alt === 'Working')?.props.source)
    await v.unmount()
    const now = clock.now()
    const want = `-${(Math.floor((((now % 1800) + 1800) % 1800) / 100) / 10).toFixed(1)}s`
    return { got: `${/animation-delay:(-\d+\.\d)s/.exec(src)?.[1]}s`, want }
  }
  const first = await delays()
  expect(first.got, 'the delay is the time into the pass').toBe(first.want)
  await clock.advance(700)
  const later = await delays()
  expect(later.got, '0.7 s later, 0.7 s further on').toBe(later.want)
  expect(later.got === first.got, 'so it moved').toBe(false)
})

test(`no /advisor-fable any more: /side-panel is the mod's only command (0.19.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const t = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await t.clock.settle()
  const names = t.commands.map(c => c.name)
  expect(names, '/side-panel').toContain('side-panel')
  expect(names, 'no /advisor-fable').not.toContain('advisor-fable')
})

const FABLE_ADV: AdvisorInfo = { name: 'Fable', id: 'claude-fable-5-2', lead: 'Opus 5.5', leadEffort: 'Max', calls: [], start: at11(10, 38), ultracode: true }

const fableButtons = async (v: View) => (await v.findAll({ type: 'Button' })).filter(b => String(b.key).startsWith('fable-')).map(b => String(b.key))

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the Advisor card names the advisor by its full id, "Fable 5.2 on standby", ultracode under it while on, and no Fable button (0.19.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { v, team } = await teamChat($, on, surface, null, FABLE_ADV)
    expect(await wordsAt(v, 'adv-head'), 'the full id, not the alias').toBe('AdvisorFable 5.2 on standby')
    expect(await wordsAt(v, 'adv-under'), 'ultracode on: said under it').toBe('advises Opus 5.5 · Max · ultracode')
    expect(await fableButtons(v), 'no Fable button').toEqual([])
    await v.unmount()
    team.advisor = { ...FABLE_ADV, ultracode: false }
    const plain = await mountPane($, surface)
    expect(await wordsAt(plain, 'adv-head'), 'one line').toBe('AdvisorFable 5.2 on standby')
    expect(await wordsAt(plain, 'adv-under'), 'ultracode off: nothing under it').toBe('')
    await plain.unmount()

    team.advisor = advisorOf([])
    const old = await mountPane($, surface)
    expect(await wordsAt(old, 'adv-head'), 'no id: its name').toBe('AdvisorOpus 5.5 on standby')
    await old.unmount()
    team.advisor = { ...advisorOf([]), id: 'claude-fable-5-2' }
    const named = await mountPane($, surface)
    expect(await wordsAt(named, 'adv-head'), "a versioned name: the replies' own").toBe('AdvisorOpus 5.5 on standby')
    await named.unmount()

    team.advisor = { ...FABLE_ADV, calls: ANSWERS_3 }
    const asked = await mountPane($, surface)
    expect(await wordsAt(asked, 'adv-head'), 'one line').toBe('AdvisorFable 5.2 · asked 3 times · last 10:58 AM')
    expect(await fableButtons(asked), 'no Fable button').toEqual([])
  })
}

test(`a chat whose advisor came from the settings file's \`fable\` alias: its count shows "Fable 5.2" from the advisor tool's id (0.19.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const tool = JSON.stringify({ type: 'attachment', isSidechain: false, timestamp: '2026-11-10T06:00:01.000Z', attachment: { type: 'advisor_tool', available: true, model: 'claude-fable-5-2', toolChange: 'add' } })
  const reply = JSON.stringify({ type: 'assistant', isSidechain: false, effort: 'max', advisorModel: 'fable', timestamp: '2026-11-10T06:00:05.000Z', message: { id: 'm1', model: 'claude-opus-5-5', role: 'assistant', content: [], usage: USAGE } })
  const disk = chatDisk(on, { [MAIN]: `${tool}\n${reply}\n` })
  const { clock, stateSets } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const adv = stateSets.advisor as AdvisorInfo | null | undefined
  expect([adv?.name, adv?.id], `counted: ${JSON.stringify(adv)}`).toEqual(['Fable', 'claude-fable-5-2'])
  const v = await mountPane($, 'desktop')
  await clock.settle()
  expect(await wordsAt(v, 'adv-head'), 'the card').toBe('AdvisorFable 5.2 on standby')
})

test(`a chat that stays busy is counted again every 10 minutes, and a moment after a helper finishes (0.18.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const disk = chatDisk(on, { [MAIN]: responseLine('m1', 'claude-opus-5-5', BIG_USAGE) })
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const counts = () => logOf(disk.files).split('\n').filter(l => / totals: \$/.test(l)).length
  const first = counts()
  expect(first, 'counted at load').toBeGreaterThan(0)
  await $.prompt.submit({ text: 'a long job', asUser: true } as never)
  await clock.settle()
  await clock.advance(9 * 60_000)
  expect(counts(), 'busy for 9 minutes: no count').toBe(first)
  await clock.advance(60_000)
  expect(counts(), 'busy for 10 minutes: counted again').toBe(first + 1)
  await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Look around', subagentType: 'general-purpose' } as never)
  await clock.settle()
  await $.turn.complete({ answer: 'ok', agentId: 'agent-a1', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await clock.advance(3000)
  expect(counts(), 'a helper finished while the chat works: counted a moment later').toBe(first + 2)
  await clock.advance(10 * 60_000)
  expect(counts(), 'and again 10 minutes on').toBeGreaterThanOrEqual(first + 3)
})

test(`an old copy that an install left running stops at its next timer and writes nothing more (0.19.2)`, { timeoutMs: 30000 }, async ($, on) => {
  const disk = chatDisk(on, { [MAIN]: responseLine('m1', 'claude-opus-5-5', BIG_USAGE) })
  const t = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await t.clock.settle()
  const mark = (t.stateSets.copy as { mark?: unknown } | undefined)?.mark
  expect(typeof mark === 'string' && mark.length > 0, `its mark, written at its start: ${JSON.stringify(t.stateSets.copy)}`).toBe(true)
  const counts = () => logOf(disk.files).split('\n').filter(l => / totals: \$/.test(l)).length
  const grow = (id: string, at: number) => {
    disk.files[MAIN] += responseLine(id, 'claude-opus-5-5', BIG_USAGE)
    disk.mtimes[MAIN] = at
  }
  await $.prompt.submit({ text: 'a long job', asUser: true } as never)
  await t.clock.settle()

  const first = counts()
  grow('m2', 2)
  let writes = t.writes.length
  await t.clock.advance(10 * 60_000)
  expect(counts(), 'its own mark: counted').toBe(first + 1)
  expect(t.writes.slice(writes), 'the new cost written').toContain('cost')

  t.team.copy = { mark: 'the-new-copy' }
  grow('m3', 3)
  writes = t.writes.length
  const prompts = t.prompts.length
  const lines = logOf(disk.files).split('\n').length
  await t.clock.advance(10 * 60_000)
  expect(counts(), 'replaced: no count').toBe(first + 1)
  await t.clock.advance(60 * 60_000)
  expect(counts(), 'and none later').toBe(first + 1)
  expect(t.writes.slice(writes), 'nothing written to the state').toEqual([])
  expect(t.prompts.length, 'no prompt sent').toBe(prompts)
  expect(logOf(disk.files).split('\n').length, 'silent: no log line').toBe(lines)
})

const FABLE_SHARED_END = '/.claude/mods-state/side-panel-fable-acct-1.json'
const FABLE_MARK_END = '/.claude/mods-state/side-panel-fable-chats/sess1.acct-1.json'
const FABLE_TEST_FILE = '*/.claude/mods-state/side-panel-fable-test.json'
const FABLE_CARRY = 'Side Panel: the Fable usage is over, so this chat now runs on Opus 5.5 at max effort. Carry on from where you stopped.'
const TO_OPUS = [
  { command: 'model', args: 'claude-opus-5-5' },
  { command: 'effort', args: 'max' },
]
const TO_FABLE = [
  { command: 'model', args: 'claude-fable-5-2' },
  { command: 'effort', args: 'high' },
]

const writtenJson = (files: Record<string, string>, end: string): unknown => {
  const key = Object.keys(files).find(k => !k.startsWith('*') && slash(k).endsWith(end))
  return key ? JSON.parse(files[key]!) : undefined
}

async function fableChat(
  $: Engine,
  on: On,
  surface: 'desktop' | 'terminal',
  opts: { model?: string; fable?: number | null; noApp?: boolean; mark?: object; shared?: object; testVar?: boolean; refuse?: boolean; windows?: boolean; linux?: boolean; stat?: (path: string) => unknown } = {},
) {
  const files: Record<string, string> = {}
  const base = rig(on, files, {}, opts.stat)
  const { clock } = base
  const before = (ms: number) => new Date(clock.now() - ms).toISOString()
  files[MAIN] = [
    JSON.stringify({ type: 'user', timestamp: before(65_000), message: { role: 'user', content: 'Make the demo.' } }),
    responseLine('r0', 'claude-fable-5-2', outputOnly(1000), before(60_000)),
  ].join('\n')
  if (opts.mark) files[`*${FABLE_MARK_END}`] = JSON.stringify(opts.mark)
  if (opts.shared) files[`*${FABLE_SHARED_END}`] = JSON.stringify(opts.shared)
  mock.env(on, {
    CLAUDE_CODE_ACCOUNT_UUID: 'acct-1',
    ...(opts.testVar ? { SIDE_PANEL_FABLE_TEST: '1' } : {}),
    ...(opts.windows ? { USERPROFILE: HOME_WIN } : {}),
    ...(opts.linux ? { HOME: HOME_LINUX, PATH: '/usr/local/bin:/usr/bin' } : {}),
  })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  const chat = { model: opts.model ?? 'claude-fable-5-2' }
  on('session.model', async () => ({ value: chat.model }) as never)
  const runs: { command: string; args: string }[] = []
  const gate = { refuse: !!opts.refuse }
  on('command.run', { command: 'model' }, async ($, e) => {
    runs.push({ command: e.command, args: e.args })
    if (gate.refuse) throw new Error('model switch denied by a hook')
    chat.model = e.args
    return { text: `Set model to \`${e.args}\` for this session only` } as never
  })
  on('command.run', { command: 'effort' }, async ($, e) => {
    runs.push({ command: e.command, args: e.args })
    return { text: `Set effort level to ${e.args} (this session only)` } as never
  })
  const fiveEnd = clock.now() + 2 * HOUR_MS
  const weekEnd = clock.now() + 30 * HOUR_MS
  const app = { fable: opts.fable === undefined ? 13 : opts.fable, fableEnd: weekEnd }
  const calls: string[] = []
  on('mcp.call', async ($, e) => {
    const { server, tool } = e as { server: string; tool: string }
    calls.push(`${server}/${tool}`)
    if (opts.noApp) return { deny: 'MCP server "ccd_session_mgmt" not found' } as never
    const answer = usageAnswer(20, fiveEnd, 60, weekEnd)
    const windows = answer.plan.windows.filter(w => !/Fable/.test(w.label))
    if (app.fable !== null) windows.push({ label: 'Weekly · Fable', percentUsed: app.fable, resetsAt: new Date(app.fableEnd + 385).toISOString(), resetsIn: '1d 6h' })
    return { value: { content: [{ type: 'text', text: JSON.stringify({ ...answer, plan: { ...answer.plan, windows } }) }], isError: false } } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: false } as never)
  await clock.settle()

  const mainTurn = async (id: string, o: { reason?: string; row?: string; during?: () => void; isAborted?: boolean } = {}) => {
    await $.turn.start({ text: 'go on', turnId: id } as never)
    await clock.settle()
    await clock.advance(1_000)
    if (o.row) files[MAIN] += `\n${o.row}`
    o.during?.()
    await $.turn.complete({ answer: '', reason: o.reason ?? 'answer', durationMs: 1, isAborted: o.isAborted === true, turnId: id } as never)
    await clock.settle()
  }

  const refusedRow = (resetsAt?: number) =>
    JSON.stringify({
      type: 'assistant',
      timestamp: new Date(clock.now()).toISOString(),
      error: 'rate_limit',
      isApiErrorMessage: true,
      apiErrorStatus: 429,
      apiError: 'model_requires_usage_credits',
      apiErrorParams: { rate_limit_info: { status: 'rejected', ...(resetsAt ? { resetsAt: Math.round(resetsAt / 1000), rateLimitType: 'seven_day_overage_included' } : {}), isUsingOverage: false } },
      message: { id: 'err', role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'Fable 5.2 requires usage credits' }], usage: outputOnly(0) },
    })
  const fableLog = () => logOf(files).split('\n').filter(l => l.includes(' fable: '))
  return { ...base, files, chat, runs, gate, app, calls, weekEnd, mainTurn, refusedRow, fableLog }
}

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a chat on Fable goes to Opus 5.5 at max once the card shows the Fable window used up, says so in the panel, and goes back to Fable 5.2 at high after the reset (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: 99 })
    await t.clock.advance(70_000)
    expect(t.calls.length, 'the app is asked for the card').toBeGreaterThan(0)
    expect(t.runs, '99%: Fable still usable, nothing run').toEqual([])
    expect(t.stateSets.fableOver, 'and nothing on the panel').toBeUndefined()
    t.app.fable = 100
    await t.clock.advance(70_000)
    expect(t.runs, 'used up: the engine is told /model claude-opus-5-5, then /effort max').toEqual(TO_OPUS)
    expect(t.chat.model).toBe('claude-opus-5-5')
    expect(t.stateSets.fableOver, 'the panel gets the reset time of the Fable window').toEqual({ until: t.weekEnd })
    expect({ ...(writtenJson(t.files, FABLE_MARK_END) as object), at: 0 }, 'the mark says what the chat had').toEqual({ at: 0, from: 'claude-fable-5-2', effort: 'high', carried: false })
    expect((writtenJson(t.files, FABLE_SHARED_END) as { percent: number; resetsAt: number }).percent, "the reading is shared with the account's chats").toBe(100)
    expect(t.prompts, 'an idle chat is sent no message').toEqual([])
    const v = await mountPane($, surface)
    const line = (await textsOf(v)).find(s => s.startsWith('Fable usage over'))
    const r = resetParts(t.weekEnd)
    expect(line, 'one plain line, with the day and the time, AM or PM').toBe(`Fable usage over: Opus 5.5 · Max until ${new Date(t.clock.now()).toDateString() === new Date(t.weekEnd).toDateString() ? r?.time : `${r?.day} ${r?.time}`}`)
    expect(line, 'the rule on times').toMatch(/\d{1,2}:\d\d [AP]M$/)
    expect(t.fableLog().some(l => / fable: chat sess1 \(tick\) Fable over \(card\): now claude-opus-5-5 at max, was claude-fable-5-2 at high, until /.test(l)), 'the log says it').toBe(true)
    await t.clock.advance(10 * 60_000)
    expect(t.runs, 'still over: nothing more, however long').toHaveLength(2)

    t.app.fable = 0
    t.app.fableEnd = t.weekEnd + 168 * HOUR_MS
    await t.clock.advance(70_000)
    expect(t.runs.slice(2), 'Fable usable again: /model claude-fable-5-2, then /effort high').toEqual(TO_FABLE)
    expect(t.chat.model).toBe('claude-fable-5-2')
    expect(t.stateSets.fableOver, 'the line goes').toBeNull()
    expect(writtenJson(t.files, FABLE_MARK_END), 'and the mark').toBeNull()
    expect((await textsOf(v)).some(s => s.startsWith('Fable usage over')), 'no line on the panel').toBe(false)
    await t.clock.advance(10 * 60_000)
    expect(t.runs, 'and nothing more').toHaveLength(4)
  })

  test(`a chat the user put on another model is never touched, whether Fable is over or usable (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { model: 'claude-opus-5-5', fable: 100 })
    await t.clock.advance(5 * 60_000)
    expect(t.runs, "on Opus by the user's own pick, Fable over: nothing").toEqual([])
    t.app.fable = 0
    await t.clock.advance(5 * 60_000)
    expect(t.runs, 'and it is not moved to Fable either').toEqual([])
    expect(writtenJson(t.files, FABLE_MARK_END), 'no mark was ever written').toBeUndefined()
  })

  test(`a chat this mod moved, which the user then put on a third model, loses its mark and is left alone (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { model: 'claude-sonnet-5-5', fable: 100, mark: { at: 1, from: 'claude-fable-5-2', effort: 'high', carried: false } })
    await t.clock.advance(5 * 60_000)
    expect(t.runs, 'no command').toEqual([])
    expect(writtenJson(t.files, FABLE_MARK_END), 'the mark is gone').toBeNull()
    expect(t.stateSets.fableOver ?? null, 'no line').toBeNull()
  })

  test(`nothing known about the Fable window (no app to ask, no shared reading) never moves a chat (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { noApp: true })
    await t.clock.advance(10 * 60_000)
    await t.mainTurn('n1')
    expect(t.runs, 'never a switch on a guess').toEqual([])
    expect(t.prompts).toEqual([])
  })

  test(`a card with no Fable window (a plan without one) never moves a chat (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: null })
    await t.clock.advance(5 * 60_000)
    expect(t.calls.length, 'the app answered').toBeGreaterThan(0)
    expect(t.runs, 'nothing').toEqual([])
  })

  test(`a turn that died on the Fable limit: the chat is moved to Opus 5.5 at max and carried on by one message, once, never in a loop (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: 96 })
    await t.clock.advance(4_000)
    expect(t.runs, 'the card says 96%: nothing yet').toEqual([])
    await t.mainTurn('d1', { reason: 'error', row: t.refusedRow(t.weekEnd) })
    expect(t.runs, 'the API refused: moved').toEqual(TO_OPUS)
    expect(t.prompts, 'and carried on with one short message').toEqual([FABLE_CARRY])
    const shared = writtenJson(t.files, FABLE_SHARED_END) as { refusedAt: number; refusedUntil: number }
    expect([shared.refusedAt > 0, shared.refusedUntil], "the refusal is shared with the account's chats, with the window's reset").toEqual([true, t.weekEnd])
    expect(t.stateSets.fableOver, 'the panel line, until the reset the refusal named').toEqual({ until: t.weekEnd })
    expect((writtenJson(t.files, FABLE_MARK_END) as { carried: boolean }).carried, 'the mark remembers the message went').toBe(true)

    await t.mainTurn('d2', { reason: 'error', row: t.refusedRow(t.weekEnd) })
    await t.mainTurn('d3', { reason: 'error' })
    await t.clock.advance(5 * 60_000)
    expect(t.prompts, 'never again for this limit').toHaveLength(1)
    expect(t.runs, 'and no command again').toHaveLength(2)
  })

  test(`a turn that ends on another error, a stopped turn, and a 5-hour limit row are not the Fable limit: nothing is moved or sent (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: 40 })
    await t.mainTurn('e1', { reason: 'error' })
    const fiveHour = JSON.stringify({ type: 'assistant', timestamp: new Date(t.clock.now() + 500).toISOString(), error: 'rate_limit', isApiErrorMessage: true, apiError: 'usage_limit_reached', apiErrorParams: { rate_limit_info: { status: 'rejected', resetsAt: 1792489800, rateLimitType: 'five_hour' } }, message: { id: 'e', role: 'assistant', model: '<synthetic>', content: [], usage: outputOnly(0) } })
    await t.mainTurn('e2', { reason: 'error', row: fiveHour })
    expect([t.runs, t.prompts], 'nothing').toEqual([[], []])

    await t.mainTurn('e3', { reason: 'error', row: t.refusedRow(t.weekEnd), isAborted: true })
    expect(t.runs, 'moved').toEqual(TO_OPUS)
    expect(t.prompts, "not carried on after the user's stop").toEqual([])
  })

  test(`after an app restart a moved chat starts on Fable again (the card's model): it is moved again at its start, with no message (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, {
      mark: { at: 5, from: 'claude-fable-5-2', effort: 'high', carried: true },
      shared: { percent: 100, resetsAt: 1_000_000 + 30 * HOUR_MS, at: 999_000, refusedAt: 0, refusedUntil: 0 },
    })
    expect(t.runs, 'at the start, before any tick').toEqual(TO_OPUS)
    expect(t.calls, 'from the reading another chat shared: the app was not asked first').toEqual([])
    expect(t.stateSets.fableOver).toEqual({ until: t.weekEnd })
    expect(t.prompts).toEqual([])
    expect(t.fableLog().some(l => l.includes('(start) Fable over (card)')), 'logged as the start').toBe(true)
  })

  test(`the engine's own move off Fable during a turn is taken over: max effort, the mark, Fable again later (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: 40 })
    const swapped = () => JSON.stringify({ type: 'system', subtype: 'model_consent_fallback', timestamp: new Date(t.clock.now()).toISOString(), content: 'Switched to Opus 5.5 for this session', originalModel: 'claude-fable-5-2', originalModelName: 'Fable 5.2', fallbackModel: 'claude-opus-5-5' })
    await $.turn.start({ text: 'go on', turnId: 's1' } as never)
    await t.clock.settle()
    await t.clock.advance(1_000)
    t.files[MAIN] += `\n${swapped()}`
    t.chat.model = 'claude-opus-5-5'
    await $.turn.complete({ answer: 'done', reason: 'answer', durationMs: 1, isAborted: false, turnId: 's1' } as never)
    await t.clock.settle()
    expect(t.runs, 'already on Opus 5.5: only the effort').toEqual([{ command: 'effort', args: 'max' }])
    expect({ ...(writtenJson(t.files, FABLE_MARK_END) as object), at: 0 }, 'the mark: it was on Fable, no message needed').toEqual({ at: 0, from: 'claude-fable-5-2', effort: 'high', carried: true })
    expect(t.prompts, 'the turn went on by itself').toEqual([])
    expect(t.stateSets.fableOver, 'the line, with no reset time known').toEqual({ until: 0 })

    await t.clock.advance(62 * 60_000)
    expect(t.runs.slice(1), 'back to Fable 5.2 at high').toEqual(TO_FABLE)
  })

  test(`the test-only word moves a chat only when the test variable is set: over, then back (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: 5, testVar: true })
    await t.clock.advance(4_000)
    expect(t.runs, 'no word yet').toEqual([])
    t.files[FABLE_TEST_FILE] = JSON.stringify({ state: 'over', until: t.clock.now() + 3 * HOUR_MS })
    await t.clock.advance(4_000)
    expect(t.runs, 'over').toEqual(TO_OPUS)
    t.files[FABLE_TEST_FILE] = JSON.stringify({ state: 'back' })
    await t.clock.advance(4_000)
    expect(t.runs.slice(2), 'back').toEqual(TO_FABLE)
  })

  test(`without the test variable, as in real use, the test-only word says nothing (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: 5 })
    t.files[FABLE_TEST_FILE] = JSON.stringify({ state: 'over', until: t.clock.now() + 3 * HOUR_MS })
    await t.clock.advance(60_000)
    expect(t.runs, 'ignored').toEqual([])
  })

  test(`a /model the engine refuses moves nothing, sends nothing, and is tried again only after 5 minutes (0.20.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { fable: 100, refuse: true })
    await t.clock.advance(2 * 60_000)
    expect(t.runs, 'one try, no /effort after a refused /model').toEqual([{ command: 'model', args: 'claude-opus-5-5' }])
    expect(t.stateSets.fableOver ?? null, 'no line: the chat is still on Fable').toBeNull()
    expect(t.prompts).toEqual([])
    t.gate.refuse = false
    await t.clock.advance(5 * 60_000)
    expect(t.runs.slice(1), 'the next try moves it').toEqual(TO_OPUS)
  })

  for (const [model, known] of [['claude-fable-5-2', false], ['claude-opus-5-5', true], ['claude-opus-5-5', false]] as const) {
    test(`while its own replies keep the rings fresh, a chat on Fable, or one that knows the card has a Fable window, still asks the app for the card every minute; another does not: ${model}${known ? ', a Fable window known' : ''} (0.20.0, 0.21.0) (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
      const t = await fableChat($, on, surface, { model, fable: 13, ...(known ? { shared: { percent: 13, resetsAt: 0, at: 1, refusedAt: 0, refusedUntil: 0 } } : {}) })
      const resetsAt = new Date(t.clock.now() + HOUR_MS).toISOString()
      const measure = async (i: number) => {
        await $.session.measure({
          context: { window: 400_000 },
          rateLimits: [
            { kind: 'five_hour', percentUsed: 20 + i, resetsAt },
            { kind: 'seven_day', percentUsed: 60, resetsAt: new Date(t.weekEnd).toISOString() },
          ],
          cost: { usd: 1 },
          changed: ['rateLimits'],
        } as never)
        await t.clock.settle()
      }
      await measure(0)
      const before = t.calls.length
      for (let i = 1; i <= 8; i++) {
        await t.clock.advance(30_000)
        await measure(i)
      }
      const asked = t.calls.length - before
      if (model === 'claude-fable-5-2' || known) expect(asked, 'on Fable, or with a Fable ring to keep fresh: about once a minute over 4 minutes').toBeGreaterThanOrEqual(3)
      else expect(asked, 'on Opus with no Fable window known: the rings are fresh, the app is not asked').toBe(0)
      expect(t.runs, 'at 13% nothing is moved').toEqual([])
    })
  }
}

test(`the Fable ring sits at the weekly ring's right: at the default width three in a row, each percent beside its ring, its name and end time under it (0.21.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const t = await fableChat($, on, 'desktop', { fable: 12.4 })
  await t.clock.advance(70_000)
  expect(t.stateSets.fableRing, 'the card\'s Fable window, rounded up as the two other rings').toEqual({ percent: 13, resetsAt: t.weekEnd, past: false })

  const minute = Math.ceil(t.weekEnd / 60_000) * 60_000 + 5 * 60_000
  t.app.fableEnd = minute - 1000
  await t.clock.advance(70_000)
  const end = resetParts(minute)
  const weekEnd = resetParts(Math.round(t.weekEnd / 60_000) * 60_000)

  const narrow = await mountPane($, 'desktop', 44)
  await t.clock.settle()
  const alts = (await narrow.findAll({ type: 'Svg' })).map(s => String(s.props.alt))
  const at = ['5h session: 20% used', 'Weekly: 60% used', 'Fable: 13% used'].map(a => alts.indexOf(a))
  expect(at[0]! >= 0 && at[1]! > at[0]! && at[2]! > at[1]!, `the 5h ring, the weekly ring, then the Fable ring: ${alts.slice(0, 8).join(' | ')}`).toBe(true)

  const fiveCells = await usageCells(narrow, 'five_hour')
  expect(fiveCells?.slice(0, 2), 'the 5h row').toEqual(['5h session', '20%'])
  expect(new RegExp(`^${TIME}$`).test(fiveCells?.[2] ?? ''), 'then when it ends').toBe(true)
  expect(await usageCells(narrow, 'seven_day'), 'the weekly row, with its day').toEqual(['Weekly', '60%', `${weekEnd?.day} ${weekEnd?.time}`])
  expect(await usageCells(narrow, 'fable'), 'the Fable row last, its end to the nearest minute').toEqual(['Fable', '13%', `${end?.day} ${end?.time}`])
  expect((await textsOf(narrow)).some(s => / used$/.test(s) && /^\d/.test(s) && !/Context/.test(s)), 'no "N% used" words: the ring says it').toBe(false)
  await narrow.unmount()

  const wide = await mountPane($, 'desktop', 110)
  await t.clock.settle()
  expect(await usageCells(wide, 'fable'), 'the Fable row on a wide pane').toEqual(['Fable', '13%', `${end?.day} ${end?.time}`])

  const fableRing = async (n: number) => String((await wide.findAll({ type: 'Svg' })).find(s => s.props.alt === `Fable: ${n}% used`)?.props.source)
  t.app.fable = 80
  await t.clock.advance(70_000)
  expect(await fableRing(80), 'yellow from 75%').toContain(RING_WARN)
  t.app.fable = 95
  await t.clock.advance(70_000)
  expect(await fableRing(95), 'red from 90%').toContain(RING_DANGER)
  expect(t.runs, 'under 100% nothing is moved').toEqual([])
  await wide.unmount()

  t.app.fableEnd = t.clock.now() + HOUR_MS / 2
  await t.clock.advance(70_000)
  const past = await mountPane($, 'desktop', 44)
  await t.clock.advance(HOUR_MS / 2)
  expect((await past.findAll({ type: 'Svg' })).some(s => s.props.alt === 'Fable: a new window'), 'the Fable ring past its reset').toBe(true)
  expect(await usageCells(past, 'fable'), 'and its words').toEqual(['Fable', '0%', 'New window'])
})

test(`a card with no Fable window: no third ring, the two rings with their words beside them as before (0.21.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const t = await fableChat($, on, 'desktop', { fable: null })
  await t.clock.advance(70_000)
  expect(t.stateSets.fableRing ?? null, 'nothing to draw').toBeNull()
  const v = await mountPane($, 'desktop', 44)
  await t.clock.settle()
  expect((await v.findAll({ type: 'Svg' })).some(s => String(s.props.alt).startsWith('Fable')), 'no Fable ring').toBe(false)
  expect((await usageCells(v, 'five_hour'))?.slice(0, 2), 'the 5h row').toEqual(['5h session', '20%'])
  expect((await usageCells(v, 'seven_day'))?.slice(0, 2), 'the weekly row').toEqual(['Weekly', '60%'])
  expect(await usageCells(v, 'fable'), 'no Fable row').toBeNull()
})

test(`a chat just started draws the Fable ring a chat of the account shared, before any reading of its own (0.21.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const t = await fableChat($, on, 'desktop', { noApp: true, shared: { percent: 37, resetsAt: 0, at: 1, refusedAt: 0, refusedUntil: 0 } })
  expect(t.stateSets.fableRing, 'the shared reading, at the start').toEqual({ percent: 37, resetsAt: 0, past: false })
  const v = await mountPane($, 'desktop', 44)
  await t.clock.settle()
  expect((await v.findAll({ type: 'Svg' })).some(s => s.props.alt === 'Fable: 37% used'), 'its ring').toBe(true)
  expect((await usageCells(v, 'fable'))?.slice(0, 2), 'its row').toEqual(['Fable', '37%'])
})

test(`a chat on another model draws the Fable ring too (0.21.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5', fable: 42 })
  await t.clock.advance(70_000)
  expect(t.stateSets.fableRing, 'the ring is the account\'s, not the chat\'s model').toEqual({ percent: 42, resetsAt: t.weekEnd, past: false })
  expect(t.runs, 'and the chat is left on its model').toEqual([])
})

test(`the Fable ring alone: the weekly words under its own name (0.21.0)`, () => {
  const week = new Date(2026, 10, 3, 9, 0).getTime()
  const chars = (n: number) => (s: string) => s.length <= n
  expect(quotaLabel('fable', week, false, chars(40))).toBe('Fable · resets Tue 9:00 AM')
  expect(quotaLabel('fable', week, false, chars(20))).toBe('Fable · Tue 9:00 AM')
  expect(quotaLabel('fable', week, false, chars(13))).toBe('Fable · Tue')
  expect(quotaLabel('fable', week, true, chars(40))).toBe('Fable · reset Tue 9:00 AM')
  expect(quotaLabel('fable', 0, false, chars(40))).toBe('Fable')
})

test(`the lines: 95% of the 5-hour window, 97% of the weekly one, 100% of the Fable one (0.22.0)`, () => {
  expect(NEXT_AT).toEqual({ five_hour: 95, seven_day: 97, fable: 100 })
})

test(`when a window reaches its line: what is left, divided by the pace of its last stretch, read off the kept readings (0.22.0)`, () => {
  const H = 3_600_000
  const M = 60_000
  const now = new Date(2026, 10, 20, 10, 0).getTime()
  const near = (r: unknown, at: number) => r !== null && r !== 'never' && Math.abs((r as { at: number }).at - at) < 1000 && !(r as { reached: boolean }).reached

  const five: PaceTrack = { resetsAt: now + 3 * H, points: [[now - 2 * H + M, 1], [now - 30 * M, 15]] }
  expect(near(paceEta('five_hour', now, 35, now + 3 * H, five), now + 90 * M), 'the pace of the last 30 minutes').toBe(true)

  const between: PaceTrack = { resetsAt: now + 3 * H, points: [[now - 40 * M, 5], [now - 20 * M, 25]] }
  expect(near(paceEta('five_hour', now, 35, now + 3 * H, between), now + 90 * M), 'between two readings').toBe(true)

  expect(paceEta('five_hour', now, 35, now + 3 * H, { resetsAt: now + 3 * H, points: [[now - 40 * M, 35]] }), 'idle').toBe('never')

  expect(paceEta('five_hour', now, 35, now + 30 * M, { resetsAt: now + 30 * M, points: [[now - 30 * M, 34]] }), 'the reset comes first').toBe('never')

  expect(paceEta('seven_day', now, 50, now + 48 * H, null), 'the weekly pace from the window start alone').toBe('never')

  expect(near(paceEta('seven_day', now, 90, now + 48 * H, null), now + (7 / 18) * 24 * H), 'the weekly line, from the window start').toBe(true)

  expect(near(paceEta('fable', now, 80, now + 48 * H, { resetsAt: now - 120 * H, points: [[now - 130 * H, 99]] }), now + (20 / 16) * 24 * H), 'Fable, the old window left out').toBe(true)

  expect(paceEta('five_hour', now, 96, now + H, null)).toEqual({ at: now, reached: true })
  expect(paceEta('five_hour', now, 94, now + H, { resetsAt: now + H, points: [[now - 5 * M, 95]] })).toEqual({ at: now, reached: true })

  expect(paceEta('five_hour', now, 40, now - M, null)).toBeNull()
  expect(paceEta('five_hour', now, 40, 0, null)).toBeNull()
  expect(paceEta('five_hour', now, 1, now + 5 * H - 30_000, null)).toBeNull()

  const history = { ...emptyPace(), five_hour: five }
  const readings = { five_hour: { percent: 35, resetsAt: now + 3 * H }, seven_day: { percent: 90, resetsAt: now + 48 * H }, fable: { percent: 80, resetsAt: now + 48 * H } }

  const first = nextLimit(now, readings, history)
  expect(first !== null && first !== 'none' && first.kind === 'five_hour' && near(first, now + 90 * M), 'the 5-hour window first').toBe(true)
  expect(nextLimitText(now, first), 'in words, to 5 minutes, AM or PM').toBe('5h session reaches 95% ~11:30 AM')
  const later = nextLimit(now, { ...readings, five_hour: { percent: 35, resetsAt: now + 30 * M } }, emptyPace())
  expect(later !== null && later !== 'none' && later.kind, 'then the weekly one').toBe('seven_day')
  expect(nextLimitText(now, later), 'under a day away: to 15 minutes').toBe('Weekly reaches 97% ~7:15 PM')
  expect(nextLimit(now, { fable: { percent: 80, resetsAt: now + 48 * H } }, emptyPace()), 'the Fable window is not watched (0.22.2)').toBeNull()
  expect(nextLimit(now, { seven_day: { percent: 50, resetsAt: now + 48 * H }, fable: { percent: 99, resetsAt: now + 48 * H } }, emptyPace()), 'Fable about to end changes nothing').toBe('none')
  const tomorrow = nextLimit(now, { seven_day: { percent: 77, resetsAt: now + 48 * H } }, emptyPace())
  expect(nextLimitText(now, tomorrow), 'another day: its day, to the hour').toBe(`Weekly reaches 97% ~${resetParts(now + 32 * H)?.day} 5:00 PM`)
  expect(nextLimit(now, { seven_day: { percent: 50, resetsAt: now + 48 * H } }, emptyPace()), 'none reaches its line').toBe('none')
  expect(nextLimitText(now, 'none')).toBe('At this pace: no limit before the resets')
  expect(nextLimit(now, {}, emptyPace()), 'no reading: nothing').toBeNull()
  expect(nextLimitText(now, null)).toBe('')
  expect(nextLimitText(now, { kind: 'fable', at: now, reached: true })).toBe('Fable has reached 100%')
  expect(nextLimitText(now, { kind: 'five_hour', at: now + M, reached: false }), 'never a time before now').toBe('5h session reaches 95% ~10:05 AM')
})

test(`the kept readings: only a higher one is kept, a new window starts over, two chats' readings merge, the file reads back (0.22.0)`, () => {
  const H = 3_600_000
  const end = 10 * H
  let t = paceAdd(null, 1000, 10, end)
  expect(t).toEqual({ resetsAt: end, points: [[1000, 10]] })
  expect(paceAdd(t, 2000, 10, end), 'the same percent: the same track').toBe(t)
  expect(paceAdd(t, 2000, 9, end), 'a point under (another chat\'s reading): the same track').toBe(t)
  expect(paceAdd(t, 2000, 12, 0), 'no reset time: the same track').toBe(t)
  t = paceAdd(t, 2000, 12, end + 500)
  expect(t?.points, 'a higher one, the reset time a little off: the same window').toEqual([[1000, 10], [2000, 12]])
  expect(paceAdd(t, 3000, 50, end - 5 * H), 'an older window\'s reading: left out').toBe(t)
  expect(paceAdd(t, 3000, 2, end + 5 * H), 'a new window starts over').toEqual({ resetsAt: end + 5 * H, points: [[3000, 2]] })
  const other: PaceTrack = { resetsAt: end, points: [[1500, 11], [2500, 12], [3000, 14]] as PacePoint[] }
  expect(paceMerge(t, other)?.points, 'merged in time order, each higher than the one before').toEqual([[1000, 10], [1500, 11], [2000, 12], [3000, 14]])
  expect(paceMerge(t, { resetsAt: end + 5 * H, points: [[9000, 1]] })?.resetsAt, 'two windows: the newer').toBe(end + 5 * H)
  expect(paceMerge(null, t)).toBe(t)
  const back = paceParse(JSON.stringify({ ...emptyPace(), five_hour: t, fable: { resetsAt: 'x' } }))
  expect(back.five_hour, 'read back').toEqual(t)
  expect(back.fable, 'what does not read is left out').toBeNull()
  expect(paceParse('not json')).toEqual(emptyPace())
})

const PACE_END = '/.claude/mods-state/side-panel-pace-acct-1.json'

test(`under the rings: the limit that comes first and when, from the account's readings, which are kept in a file per account (0.22.0)`, { timeoutMs: 30000 }, async ($, on) => {

  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5', fable: 13 })
  await t.clock.advance(70_000)

  expect(t.stateSets.nextLimit ?? null, 'no line under the rings').toBeNull()
  const kept = writtenJson(t.files, PACE_END) as { five_hour: PaceTrack; seven_day: PaceTrack; fable: PaceTrack }
  expect([kept.five_hour.points.length, kept.seven_day.points.length, kept.fable], 'one reading of the 5-hour and weekly windows kept for the account, none of Fable').toEqual([1, 1, null])

  t.app.fable = 99
  await t.clock.advance(70_000)
  expect(t.stateSets.fableRing, 'the ring follows').toEqual({ percent: 99, resetsAt: t.weekEnd, past: false })
  expect(t.stateSets.nextLimit ?? null, 'still no line').toBeNull()
  expect((writtenJson(t.files, PACE_END) as { fable: unknown }).fable, 'and no Fable reading is kept').toBeNull()
  const v = await mountPane($, 'desktop', 44)
  await t.clock.settle()
  const texts = await textsOf(v)
  expect(texts.some(x => /reaches \d+%|At this pace/.test(x)), `no pace line on the card: ${texts.slice(0, 14).join(' | ')}`).toBe(false)
})

test(`a chat just started knows the account's kept readings from their file (0.22.0)`, { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock, stateSets } = rig(on, files)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  const fiveEnd = clock.now() + 3 * HOUR_MS

  files[`*${PACE_END}`] = JSON.stringify({ ...emptyPace(), five_hour: { resetsAt: fiveEnd, points: [[clock.now() - 30 * 60_000, 15]] } })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const began = clock.now()
  await $.session.measure({ context: { window: 400_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 35, resetsAt: new Date(fiveEnd).toISOString() }], cost: { usd: 1 }, changed: ['rateLimits'] } as never)
  await clock.settle()
  await clock.advance(4_000)

  expect(stateSets.nextLimit ?? null, 'no line under the rings').toBeNull()
  expect(nextLimitText(began, { kind: 'five_hour', at: began + 90 * 60_000, reached: false }).startsWith('5h session reaches 95% ~'), 'the words are still there for the day it comes back').toBe(true)
})

test('the mounted pane shows only signed-in ChatGPT accounts on each status tick, never a signed-out one (0.30.1)', { timeoutMs: 30000 }, async ($, on) => {
  const quota = { rate_limits: { primary: { used_percent: 37, window_minutes: 300 } } }
  const free = { id: 'free', state: 'ready', planType: 'free', quota }
  const paid = { id: 'paid', state: 'needs-login', planType: 'team' }
  const hidden = { id: 'hidden', needsReauth: true, planType: 'FREE', quota }
  let list: object[] | null | undefined = [free, hidden, paid]
  let polls = 0
  on('http.fetch', async ($, e) => {
    if (e.url !== 'http://127.0.0.1:8791/api/status') return { deny: 'not the status request' } as never
    polls++
    const chatgpt = { accounts: list === null ? {} : list && { 'chatgpt-subscription': list }, quota: { 'chatgpt-subscription': quota } }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ chatgpt }) } } as never
  })
  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5' })
  await t.clock.advance(70_000)
  const v = await mountPane($, 'desktop', 44)
  const labels = async () => (await textsOf(v)).filter(text => text.startsWith('ChatGPT'))
  const nextPoll = async () => {
    const before = polls
    await t.clock.advance(30_000)
    await t.clock.settle()
    expect(polls, 'exactly one new status reply').toBe(before + 1)
  }
  try {
    const first = ['ChatGPT · free']
    expect(await labels(), 'signed-out accounts are not shown, even subscribed ones').toEqual(first)
    expect((await textsOf(v)).some(s => s.includes('signed out')), 'no signed-out line anywhere').toBe(false)
    for (const paused of [{ paused: true }, { state: 'paused' }]) {
      list = [free, hidden, paid, { id: 'new', ...paused, planType: 'free', quota }]
      await nextPoll()
      expect(await labels(), 'a signed-in paused account keeps a labelled ring').toEqual([...first, 'ChatGPT · new · paused'])
      const texts = await textsOf(v)
      expect(texts.slice(texts.indexOf('ChatGPT · new · paused')).includes('37%')).toBe(true)
    }
    list = [{ id: 'pending', paused: true }]
    await nextPoll()
    expect(await labels(), 'paused without quota still gets placeholder rings').toEqual(['ChatGPT · pending · paused'])
    list = [hidden, { id: 'no-plan', state: 'needs-login' }]
    await nextPoll()
    expect(await labels(), 'no account block or current-plan fallback').toEqual([])
    list = []
    await nextPoll()
    expect(await labels(), 'an empty account list is not a quota-only reply').toEqual([])
    list = null
    await nextPoll()
    expect(await labels(), 'an accounts object without the subscription key is not a legacy reply').toEqual([])
    list = undefined
    await nextPoll()
    expect(await labels(), 'an older quota-only reply keeps its block').toEqual(['ChatGPT'])
  } finally {
    await v.unmount()
  }
})

test('Gemini visibility follows agy answers, including recovery on the normal retry', { timeoutMs: 30000 }, async ($, on) => {
  const group = { name: 'Gemini Models', buckets: [{ window: '5h', remaining_fraction: 0.63 }] }
  let answer = { status: 'FAILED', command: { data: { groups: [group] } } }
  let calls = 0
  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5', windows: true })
  t.agy.usage = () => { calls++; return answer }
  const v = await mountPane($, 'desktop', 44)
  const labels = async () => (await textsOf(v)).filter(s => s.startsWith('Gemini'))
  const tick = async (ms: number) => { await t.clock.advance(ms); await t.clock.settle() }
  try {
    await tick(4_000)
    expect(await labels(), 'no answer yet: show the placeholder rings').toEqual(['Gemini'])
    t.files['*/AppData/Local/agy/bin/agy.exe'] = ''
    await tick(60_000)
    expect(calls).toBeGreaterThan(0)
    expect(await labels(), 'a failed status is unusable even with buckets').toEqual([])
    answer = { status: 'SUCCESS', command: { data: { groups: [{ ...group, buckets: [] }] } } }
    await tick(60_000)
    expect(await labels(), 'success with no buckets is still unusable').toEqual([])
    answer.command.data.groups = [{ name: 'Other models', buckets: group.buckets }]
    await tick(60_000)
    expect(await labels(), 'a bucket proves the account is usable even without Gemini percentages').toEqual(['Gemini'])
    answer.command.data.groups = [group]
    await tick(120_000)
    expect((await textsOf(v)).includes('37%'), 'Gemini rings recover without remounting').toBe(true)
    answer.status = 'FAILED'
    await tick(150_000)

    expect(await labels()).toEqual(['Gemini'])
    const texts = await textsOf(v)
    expect(texts[texts.indexOf('Gemini') + 1]).toMatch(/^\d+ min ago$/)
    expect((await textsOf(v)).includes('37%'), 'a transient failure keeps the recent reading').toBe(true)
  } finally {
    await v.unmount()
  }
})

test('a kept Gemini failure hides only after the last success is more than one hour old', { timeoutMs: 30000 }, async ($, on) => {
  let polledAt = 0
  let now = () => 0
  on('http.fetch', async ($, e, next) => {
    if (e.url !== 'http://127.0.0.1:8791/api/status') return next(e)
    polledAt = now()
    return { value: { status: 200, ok: true, headers: {}, text: '{}' } } as never
  })
  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5' })
  await t.clock.advance(70_000)
  const v = await mountPane($, 'desktop', 44)
  const geminiKey = () => Object.keys(t.files).find(k => !k.startsWith('*') && slash(k).endsWith('/.claude/mods-state/side-panel-gemini-usage.json')) ?? '*/.claude/mods-state/side-panel-gemini-usage.json'
  now = () => t.clock.now()
  await t.clock.advance(30_000)
  const successAt = polledAt + 30_000 - HOUR_MS
  const kept = { at: polledAt, successAt, readAt: successAt, text: 'Gemini: 5h 17%' }
  const visible = async () => (await textsOf(v)).some(s => s.startsWith('Gemini'))
  try {
    t.files[geminiKey()] = JSON.stringify({ ...kept, failedAt: polledAt })
    await t.clock.advance(30_000)
    expect(polledAt - successAt).toBe(HOUR_MS)
    expect(await visible(), 'still visible at exactly one hour').toBe(true)
    await t.clock.advance(30_000)
    expect(await visible(), 'no Gemini block after the grace period').toBe(false)
    t.files[geminiKey()] = JSON.stringify(kept)
    await t.clock.advance(30_000)
    expect(await visible(), 'an old success alone keeps its placeholder rings').toBe(true)
  } finally {
    await v.unmount()
  }
})

test('each Gemini usage refresh keeps the last authenticated email from the newest logs', { timeoutMs: 30000 }, async ($, on) => {
  const dir = '/.gemini/antigravity-cli/log'
  const names = ['cli-20261130_120000.log', 'cli-20261129_220000.log']
  on('fs.list', async ($, e, next) => slash(e.path).endsWith(dir)
    ? { value: names.map(name => ({ name, kind: 'file', size: 1, mtimeMs: 1, isLink: false })) } as never : next(e))
  const t = await fableChat($, on, 'desktop', { windows: true })
  t.agy.usage = () => ({ status: 'SUCCESS', command: { data: { groups: [{ name: 'Other', buckets: [{}] }] } } })
  const login = (email: string) => `I1130 10:15:27.650796 1 server_oauth.go:226] OAuth: authenticated successfully as ${email}`
  t.files['*/AppData/Local/agy/bin/agy.exe'] = ''
  t.files[`*${dir}/${names[1]}`] = login('old@example.com')
  t.files[`*${dir}/${names[0]}`] = `${login('first@example.com')}\r\n${login('last@example.com')}\r\n`
  const v = await mountPane($, 'desktop', 44)
  const label = async () => (await textsOf(v)).find(x => x.startsWith('Gemini'))
  try {
    await t.clock.advance(70_000)

    expect(await label()).toBe('Gemini')
    expect((writtenJson(t.files, '/side-panel-gemini-usage.json') as { email: string }).email).toBe('last@example.com')
    names.push('cli-20261201_010000.log')
    t.files[`*${dir}/${names[2]}`] = login('switched@example.com')
    await t.clock.advance(150_000)
    expect(await label()).toBe('Gemini')
    expect((writtenJson(t.files, '/side-panel-gemini-usage.json') as { email: string }).email).toBe('switched@example.com')
    names.push('cli-20261201_020000.log')
    t.files[`*${dir}/${names[3]}`] = 'no login line'
    await t.clock.advance(150_000)
    expect(await label()).toBe('Gemini')
    expect((writtenJson(t.files, '/side-panel-gemini-usage.json') as { email: string }).email).toBe('switched@example.com')
  } finally { await v.unmount() }
})

for (const kind of ['5h', 'weekly'] as const) {
  const week = kind === 'weekly'
  const line = week ? 97 : 95
  const name = week ? 'weekly' : '5-hour'
  test(`ChatGPT ${name} saves only when every available account reaches ${line}%, once per reset`, { timeoutMs: 30000 }, async ($, on) => {
    let second = line - 0.1
    let reset = 0
    on('http.fetch', async ($, e, next) => {
      if (!e.url.startsWith('http://127.0.0.1:8791/api/status')) return next(e)
      const account = (id: string, percent: number, end: number) => ({ id, quota: { rate_limits: { [week ? 'secondary' : 'primary']: { window_minutes: week ? 10080 : 300, used_percent: percent, reset_at: end / 1000 } } } })
      const list = [account('first', 100, reset + HOUR_MS), account('second', second, reset), { ...account('paused', 0, reset), paused: true }]
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ chatgpt: { accounts: { 'chatgpt-subscription': list } } }) } } as never
    })
    const t = await saveChat($, on, 'desktop')
    reset = week ? t.weekEnd : t.resetsAt
    await t.clock.advance(65_000)
    expect(t.runs).toEqual([])
    second = line
    await t.clock.advance(65_000)
    const when = resetParts(reset)!
    expect(t.runs).toEqual([{ command: 'handoff', args: `auto ChatGPT only: ${name} at ${line}%, resets ${week ? when.day + ' ' : ''}${when.time}` }])
    reset += week ? 7 * 24 * HOUR_MS : 5 * HOUR_MS
    await t.clock.advance(65_000)
    expect(t.runs.length).toBe(2)
  })
  test(`Gemini ${name} uses the bucket's actual ${line}% stop line once per reset`, { timeoutMs: 30000 }, async ($, on) => {
    let remaining = (100 - line + 0.1) / 100
    let reset = 0
    const t = await saveChat($, on, 'desktop', { windows: true })
    t.agy.usage = () => {
      const buckets = [{ window: kind, remaining_fraction: remaining, reset_time: new Date(reset).toISOString() }]
      return { status: 'SUCCESS', command: { data: { groups: [{ name: 'Gemini Models', buckets }] } } }
    }
    reset = week ? t.weekEnd : t.resetsAt
    t.files['*/AppData/Local/agy/bin/agy.exe'] = ''
    await t.clock.advance(70_000)
    expect(t.runs).toEqual([])
    remaining = (100 - line) / 100
    await t.clock.advance(210_000)
    const when = resetParts(reset)!
    expect(t.runs).toEqual([{ command: 'handoff', args: `auto Gemini only: ${name} at ${line}%, resets ${week ? when.day + ' ' : ''}${when.time}` }])
    reset += week ? 7 * 24 * HOUR_MS : 5 * HOUR_MS
    await t.clock.advance(150_000)
    expect(t.runs.length).toBe(2)
  })
}

test('a busy chat is told a Gemini line as Gemini work only, with its own figure (0.45.2)', { timeoutMs: 30000 }, async ($, on) => {
  const t = await saveChat($, on, 'desktop')
  await $.turn.start({ text: 'go on', turnId: 'busy' } as never)
  const path = '*/.claude/mods-state/side-panel-gemini-usage.json'
  const now = t.clock.now()
  t.files[path] = JSON.stringify({ at: now, readAt: now, successAt: now, text: 'Gemini: Weekly 99%', windows: [{ name: 'Weekly', pct: 99, resetAt: t.weekEnd }] })
  await t.clock.advance(35_000)
  expect(t.runs).toEqual([])
  const week = resetParts(t.weekEnd)!
  const note = (await t.read(1)).context?.find(s => s.includes('/handoff')) ?? ''
  expect(note).toBe(`Side Panel: Gemini weekly usage at 99% (resets ${week.day} ${week.time}). Run /handoff SAVE for Gemini work only.`)
  expect(note.includes('95%'), 'never the 95% of the Claude line').toBe(false)
  await t.endMain('busy')
  expect(t.runs, 'told once, by the note').toEqual([])
})

test('a queued Gemini save disappears if the provider is hidden before the next tool result', { timeoutMs: 30000 }, async ($, on) => {
  const t = await saveChat($, on, 'desktop')
  await $.turn.start({ text: 'go on', turnId: 'busy' } as never)
  const path = '*/.claude/mods-state/side-panel-gemini-usage.json'
  const now = t.clock.now()
  const kept = { at: now, readAt: now, successAt: now, text: 'Gemini: 5h 95%', windows: [{ name: '5h', pct: 95, resetAt: t.resetsAt }] }
  t.files[path] = JSON.stringify(kept)
  await t.clock.advance(35_000)
  expect(t.runs).toEqual([])
  t.files[path] = JSON.stringify({ ...kept, successAt: now - HOUR_MS, failedAt: t.clock.now() })
  await t.clock.advance(35_000)
  expect((await t.read(1)).context?.some(s => s.includes('/handoff')) ?? false).toBe(false)
  await t.endMain('busy')
  expect(t.runs).toEqual([])
})

test('provider readings use the same rings as Claude in beside and stacked layouts', { timeoutMs: 30000 }, async ($, on) => {
  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5', fable: 13 })
  await t.clock.advance(70_000)
  outsideStub.value = {
    text: 'ChatGPT: 5h 0%, resets 6:05 PM · Weekly 29%, resets Tue 11:49 AM',
    gemini: 'Gemini: 5h 0%, resets 5:50 PM · Weekly 29%, resets Fri 11:49 AM (4 min ago)',
    tables: [
      { label: 'ChatGPT', age: '', rows: [{ name: '5h session', pct: 0, past: false, reset: '6:05 PM' }, { name: 'Weekly', pct: 75, past: false, reset: 'Tue 11:49 AM' }] },
      { label: 'Gemini', age: '4 min ago', rows: [{ name: '5h session', pct: 0, past: true, reset: '' }, { name: 'Weekly', pct: 90, past: false, reset: 'Fri 11:49 AM' }] },
    ],
  }
  try {
    for (const cols of [44, 90]) {
      const v = await mountPane($, 'desktop', cols)
      await t.clock.settle()
      const texts = await textsOf(v)
      const from = texts.indexOf('ChatGPT')
      const gem = texts.indexOf('Gemini')
      expect(from >= 0 && gem > from, 'each provider has its own header').toBe(true)

      expect(texts[gem + 1], 'the Gemini age beside its header').toBe('4 min ago')
      const claude = texts.indexOf('Claude')
      expect(claude >= 0 && claude < from, 'the top rings have a Claude header (0.27.4)').toBe(true)
      expect(await usageCells(v, 'chatgpt-0'), `the ChatGPT 5h row at ${cols}`).toEqual(['5h session', '0%', '6:05 PM'])
      expect(await usageCells(v, 'chatgpt-1'), `the ChatGPT weekly row at ${cols}`).toEqual(['Weekly', '75%', 'Tue 11:49 AM'])
      expect(await usageCells(v, 'gemini-0'), `the Gemini 5h row at ${cols}`).toEqual(['5h session', '0%', 'New window'])
      expect(await usageCells(v, 'gemini-1'), `the Gemini weekly row at ${cols}`).toEqual(['Weekly', '90%', 'Fri 11:49 AM'])
      const svgs = await v.findAll({ type: 'Svg' })
      for (const [alt, pct] of [['Weekly: 75% used', 75], ['Weekly: 90% used', 90], ['5h session: a new window', 0]] as const)
        expect(svgs.find(s => s.props.alt === alt)?.props.source, alt).toBe(ringSvg(14, pct))
      expect(texts.some(x => x.startsWith('ChatGPT: ') || x.startsWith('Gemini: ')), 'no duplicate fallback line').toBe(false)
      await v.unmount()
    }
    const signedOut = 'ChatGPT: signed out, sign in to ClaudeRipple again'
    const oldLine = 'Gemini: 5h 29%'
    outsideStub.value = { text: signedOut, gemini: oldLine, tables: [
      { label: 'Gemini', age: '', rows: [{ name: '5h', pct: '29%', reset: '' }] },
    ] }
    const fallback = await mountPane($, 'desktop', 44)
    const lines = await textsOf(fallback)
    expect(lines.includes(signedOut), 'the signed-out ChatGPT line keeps its text').toBe(true)
    expect(lines.includes(oldLine), 'the Gemini text reading is drawn as rings, not as a line (0.28.0)').toBe(false)
    expect(lines.includes('Claude'), 'the Claude header shows with the Gemini rings (0.28.0)').toBe(true)
    expect(lines.includes('5h session') && lines.includes('29%'), 'the Gemini 5h ring shows its percent (0.28.0)').toBe(true)
    await fallback.unmount()
  } finally {
    outsideStub.value = undefined
  }
})

test('ChatGPT and Gemini reset times drifting within 10 minutes stay the same save window', { timeoutMs: 30000 }, async ($, on) => {
  let gptReset = 0
  let gemReset = 0
  on('http.fetch', async ($, e, next) => {
    if (!e.url.startsWith('http://127.0.0.1:8791/api/status')) return next(e)
    const list = [{ id: 'acct', quota: { rate_limits: { primary: { window_minutes: 300, used_percent: 95, reset_at: gptReset / 1000 } } } }]
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ chatgpt: { accounts: { 'chatgpt-subscription': list } } }) } } as never
  })
  const t = await saveChat($, on, 'desktop', { windows: true })
  gptReset = t.resetsAt
  gemReset = t.resetsAt
  t.files['*/AppData/Local/agy/bin/agy.exe'] = ''
  t.agy.usage = () => ({
    status: 'SUCCESS',
    command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ window: '5h', remaining_fraction: 0.05, reset_time: new Date(gemReset).toISOString() }] }] } },
  })

  await t.clock.advance(70_000)
  expect(t.runs.map(r => r.args)).toHaveLength(2)

  gptReset += 9 * 60_000
  gemReset += 2 * 60_000
  await t.clock.advance(150_000)
  expect(t.runs, 'drift within 10 minutes does not fire /handoff again').toHaveLength(2)

  await $.turn.start({ text: 'go on', turnId: 'drift' } as never)
  gptReset = t.resetsAt + 15 * 60_000
  await t.clock.advance(35_000)
  gptReset += 90_000
  await t.clock.advance(35_000)
  const tool = await t.read(1)
  expect(tool.context?.some(s => s.includes('ChatGPT 5-hour') && s.includes('/handoff SAVE')), 'drifted reset still matches savePending and stillDue').toBe(true)
  await t.endMain('drift')
  expect(t.runs, 'already sent in-turn, no duplicate command at turn end').toHaveLength(2)
})

test('missing agy.exe records a failure with retry spacing and applies the hide-after-1-hour rule', { timeoutMs: 30000 }, async ($, on) => {
  const rawFiles: Record<string, string> = {}
  let existsChecks = 0
  const files = new Proxy(rawFiles, {
    has(target, prop) {
      if (typeof prop === 'string' && slash(prop).endsWith('/agy.exe')) existsChecks++
      return Reflect.has(target, prop)
    },
  })
  const { clock } = rig(on, files)
  mock.env(on, { USERPROFILE: HOME_WIN })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop', 44)
  const visible = async () => (await textsOf(v)).some(s => s.startsWith('Gemini'))
  const geminiKey = () => Object.keys(rawFiles).find(k => !k.startsWith('*') && slash(k).endsWith('/.claude/mods-state/side-panel-gemini-usage.json'))!
  try {
    await clock.advance(4_000)
    expect(existsChecks, 'checked once on the first tick').toBe(1)
    const first = writtenJson(rawFiles, '/side-panel-gemini-usage.json') as { at?: number; failedAt?: number } | undefined
    expect(typeof first?.failedAt, 'failedAt recorded when agy.exe is missing').toBe('number')
    expect(typeof first?.at, 'at recorded for retry spacing').toBe('number')
    expect((first?.failedAt ?? 0) - (first?.at ?? 0), 'uses normal 30 s retry spacing').toBe(90_000)

    await clock.advance(35_000)
    expect(await visible(), 'hidden after missing-agy failure with no prior success').toBe(false)
    expect(existsChecks, 'only retried after the normal 30 s spacing, not every 3 s tick').toBe(2)

    const recent = clock.now() - 59 * 60_000
    rawFiles[geminiKey()] = JSON.stringify({ at: recent, readAt: recent, successAt: recent, text: 'Gemini: 5h 20%' })
    await clock.advance(35_000)
    expect(await visible(), 'recent success stays visible during the 1-hour grace').toBe(true)
    await clock.advance(90_000)
    expect(await visible(), 'hides once the last success is more than 1 hour old').toBe(false)
  } finally {
    await v.unmount()
  }
})

test('geminiEmail scans at most 5 newest logs and keeps the previous email when none has a login', { timeoutMs: 30000 }, async ($, on) => {
  const dir = '/.gemini/antigravity-cli/log'
  const names = [
    'cli-20261130_010000.log',
    'cli-20261130_020000.log',
    'cli-20261130_030000.log',
    'cli-20261130_040000.log',
    'cli-20261130_050000.log',
    'cli-20261130_060000.log',
  ]
  on('fs.list', async ($, e, next) => slash(e.path).endsWith(dir)
    ? { value: names.map(name => ({ name, kind: 'file', size: 1, mtimeMs: 1, isLink: false })) } as never : next(e))
  const t = await fableChat($, on, 'desktop', { windows: true })
  t.agy.usage = () => ({ status: 'SUCCESS', command: { data: { groups: [{ name: 'Other', buckets: [{}] }] } } })
  const login = (email: string) => `I1130 10:15:27.650796 1 server_oauth.go:226] OAuth: authenticated successfully as ${email}`
  t.files['*/AppData/Local/agy/bin/agy.exe'] = ''

  t.files[`*${dir}/${names[0]}`] = login('too-old@example.com')
  for (const n of names.slice(1)) t.files[`*${dir}/${n}`] = 'no login line'
  const v = await mountPane($, 'desktop', 44)
  const label = async () => (await textsOf(v)).find(x => x.startsWith('Gemini'))
  try {
    await t.clock.advance(70_000)
    expect(await label(), '6th newest log is not scanned').toBe('Gemini')

    t.files[`*${dir}/${names[1]}`] = login('fifth@example.com')
    await t.clock.advance(150_000)

    expect(await label(), 'no email in the header').toBe('Gemini')
    expect((writtenJson(t.files, '/side-panel-gemini-usage.json') as { email: string }).email, '5th newest log is scanned').toBe('fifth@example.com')

    names.push('cli-20261130_070000.log')
    t.files[`*${dir}/cli-20261130_070000.log`] = 'no login line'
    await t.clock.advance(150_000)
    expect(await label(), 'no email in the header').toBe('Gemini')
    expect((writtenJson(t.files, '/side-panel-gemini-usage.json') as { email: string }).email).toBe('fifth@example.com')
  } finally {
    await v.unmount()
  }
})

test('a failed RIPPLE_STATUS fetch keeps last known ChatGPT save windows for stillDue', { timeoutMs: 30000 }, async ($, on) => {
  let mode: 'ok-high' | 'http-500' | 'throw' | 'ok-low' = 'ok-high'
  let reset = 0
  let weekReset = 0
  on('http.fetch', async ($, e, next) => {
    if (!e.url.startsWith('http://127.0.0.1:8791/api/status')) return next(e)
    if (mode === 'throw') throw new Error('ECONNREFUSED')
    if (mode === 'http-500') return { value: { status: 500, ok: false, headers: {}, text: '' } } as never
    const pct5 = mode === 'ok-high' ? 95 : 50
    const pct7 = mode === 'ok-high' ? 97 : 50
    const list = [{
      id: 'acct',
      quota: {
        rate_limits: {
          primary: { window_minutes: 300, used_percent: pct5, reset_at: reset / 1000 },
          secondary: { window_minutes: 10080, used_percent: pct7, reset_at: weekReset / 1000 },
        },
      },
    }]
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ chatgpt: { accounts: { 'chatgpt-subscription': list } } }) } } as never
  })
  const t = await saveChat($, on, 'desktop')
  reset = t.resetsAt
  weekReset = t.weekEnd
  await $.turn.start({ text: 'go on', turnId: 'busy1' } as never)
  await t.clock.advance(35_000)
  expect(t.runs, 'queued during turn').toEqual([])

  mode = 'http-500'
  await t.clock.advance(35_000)
  mode = 'throw'
  await t.clock.advance(35_000)
  const res1 = await t.read(1)
  expect(res1.context?.some(s => s.includes('ChatGPT 5-hour') && s.includes('/handoff SAVE')), 'queued save survives failed fetches').toBe(true)
  await t.endMain('busy1')

  reset = t.resetsAt + 5 * HOUR_MS
  weekReset = t.weekEnd + 7 * 24 * HOUR_MS
  mode = 'ok-high'
  await $.turn.start({ text: 'go on', turnId: 'busy2' } as never)
  await t.clock.advance(35_000)
  mode = 'ok-low'
  await t.clock.advance(35_000)
  const res2 = await t.read(2)
  expect(res2.context?.some(s => s.includes('/handoff')) ?? false, 'successful low reading clears queued save').toBe(false)
  await t.endMain('busy2')
})

test('the Claude API credit is a 4th Claude row: its ring the share used, "$399 left", the next credit day; no strip (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5' })
  const v = await mountPane($, 'desktop', 44)
  const tick = async (ms: number) => { await t.clock.advance(ms); await t.clock.settle() }
  const renew = new Date(t.clock.now() + 6 * 86_400_000)
  const two = (n: number) => String(n).padStart(2, '0')
  const ymd = `${renew.getFullYear()}-${two(renew.getMonth() + 1)}-${two(renew.getDate())}`
  try {
    await tick(35_000)
    expect(await usageCells(v, 'api'), 'no file, no row').toBeNull()
    t.files['*/.claude/api-credit_v1.json'] = JSON.stringify({
      updated_at: new Date(t.clock.now()).toISOString(), credit_left_usd: 399.12, credit_total_usd: 500, next_credit_date: ymd,
      workspaces: [{ name: 'Team A', spent_usd: 0.88, limit_usd: 400 }],
    })
    await tick(35_000)
    expect(await usageCells(v, 'api'), 'the row: whole dollars left, then the short day').toEqual(['API credit', '$399 left', `${two(renew.getDate())}/${two(renew.getMonth() + 1)}`])

    const ring = (await v.findAll({ type: 'Svg' })).find(s => String(s.props.alt).startsWith('API credit:'))
    expect(ring?.props.source, 'the share of the credit used').toBe(ringSvg(14, 21))

    const texts = await textsOf(v)
    const at = texts.indexOf('API credit')
    expect(at > texts.indexOf('Claude') && at > texts.indexOf('Fable'), 'after the Claude windows').toBe(true)
    const firstTile = texts.findIndex(x => /^Total /.test(x))
    expect(firstTile === -1 || firstTile > at, 'above the totals tiles').toBe(true)
    const says = texts.join(' ')
    for (const word of ['API credit left', 'Claude API', 'Team A', 'used of', 'Workspace limits reset', 'resets ']) expect(says, word).not.toContain(word)
    t.files['*/.claude/api-credit_v1.json'] = '{ not json'
    await tick(35_000)
    expect(await usageCells(v, 'api'), 'a broken file hides the row').toBeNull()
  } finally {
    await v.unmount()
  }
})

test('with an Admin key file the panel asks the cost report itself, shares the answer in the file, and never logs the key (0.35.0)', { timeoutMs: 30000 }, async ($, on) => {
  const KEY = 'sk-ant-admin01-TESTKEYTESTKEYTESTKEYTESTKEY'
  const asked: { url: string; key: string; version: string }[] = []
  let fail = false
  on('http.fetch', async ($, e, next) => {
    const url = String((e as { url?: string }).url ?? '')
    if (!url.startsWith('https://api.anthropic.com/')) return next(e)
    const headers = ((e as { init?: { headers?: Record<string, string> } }).init?.headers ?? (e as { headers?: Record<string, string> }).headers ?? {})
    asked.push({ url, key: headers['x-api-key'] ?? '', version: headers['anthropic-version'] ?? '' })
    if (fail) return { value: { status: 401, ok: false, headers: {}, text: `{"error":"bad key ${KEY}"}` } } as never
    const body = url.includes('/workspaces')
      ? { data: [{ id: 'w-rip', name: 'Team A' }, { id: 'w-red', name: 'Team B' }] }
      : { data: [{ starting_at: new Date(Date.now()).toISOString().slice(0, 10) + 'T00:00:00Z', results: [{ amount: '2500', workspace_id: 'w-rip' }] }], has_more: false }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } } as never
  })
  const t = await fableChat($, on, 'desktop', { model: 'claude-opus-5-5' })
  const v = await mountPane($, 'desktop', 60)
  const tick = async (ms: number) => { await t.clock.advance(ms); await t.clock.settle() }
  const key = '*/.claude/mods-state/side-panel-admin-key.txt'

  const creditText = () => t.files[Object.keys(t.files).find(k => !k.startsWith('*') && slash(k).endsWith('/.claude/api-credit_v1.json')) ?? ''] ?? 'null'
  try {
    await tick(65_000)
    expect(asked, 'no key file, no ask').toEqual([])
    t.files[key] = `${KEY}\n`
    t.files['*/.claude/mods-state/side-panel-api-credit-config.json'] = JSON.stringify({ credit_total_usd: 500, credit_day: 9, workspaces: [{ name: 'Team A', limit_usd: 400 }] })
    await tick(35_000)
    expect(asked.length, 'the workspace list, then the cost report').toBeGreaterThanOrEqual(2)
    expect(asked.every(a => a.key === KEY && a.version === '2023-06-01'), 'the key and version go in the headers').toBe(true)
    expect(asked.some(a => /cost_report\?starting_at=\d{4}-\d{2}-\d{2}T00:00:00Z&ending_at=.*group_by\[\]=workspace_id/.test(a.url)), 'the report by workspace').toBe(true)
    const written = JSON.parse(creditText()) as { credit_left_usd?: number; source?: string; workspaces?: { name: string; spent_usd: number }[] } | null
    expect(written?.source).toBe('admin-api')
    expect(written?.credit_left_usd, '500 minus the $25 of the report').toBe(475)
    expect(written?.workspaces?.find(w => w.name === 'Team A')?.spent_usd).toBe(25)
    await tick(35_000)
    const says = await paneSays(v)

    expect(says).toContain('$475 left')
    expect(says).not.toContain('Team A')

    const before = asked.length
    await tick(120_000)
    expect(asked.length, 'a fresh file is kept for 15 minutes').toBe(before)
    fail = true
    await tick(16 * 60_000)
    expect(asked.length, 'asked again once old').toBeGreaterThan(before)
    expect(JSON.parse(creditText())?.credit_left_usd, 'the old file stays').toBe(475)
    expect(logOf(t.files), 'a refusal is logged by its status').toContain('api credit: no refresh: Error: /v1/organizations/workspaces 401')
    expect(logOf(t.files), 'the key is never logged').not.toContain('TESTKEY')
  } finally {
    await v.unmount()
  }
})

test('an Opera Neon research call gets a card, done when the command ends (0.33.0)', { timeoutMs: 30000 }, async ($, on) => {
  const { clock } = rig(on, {})
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'Bash', tool_use_id: 'op1', command: 'opera-browser-cli opera_research "What is X?" --researchType one-minute' } as never)

  await callTool({ tool: 'Bash', tool_use_id: 'op2', command: 'opera-browser-cli status' } as never)
  await callTool({ tool: 'Bash', tool_use_id: 'op3', command: 'opera-browser-cli opera_do "click"' } as never)
  await clock.settle()
  const v = await $.ui.mount({ plugin: 'side-panel', surface: 'desktop', component: 'Pane', requestId: 'helpers', props: props() })
  expect(await v.find({ text: /Opera Neon: What is X\?/ }), 'the card is named from the question').toBeDefined()
  expect(await v.find({ text: /Research \(one-minute\) · Opera Neon/ }), 'the research type, then Opera Neon').toBeDefined()
  expect(await v.find({ text: /Done · 1 step/ }), 'done once the command ended').toBeDefined()
  expect(await v.find({ type: 'Text', text: /^Finished · 1\s*$/ }), 'only the one Opera call got a card').toBeDefined()
})

const API_AGENTS_FILE = '*/.claude/api-agents_v1.json'

function apiAgentsFixture(now: number, over: Partial<Record<string, unknown>> = {}) {
  return {
    updated_at: new Date(now).toISOString(),
    run: 'Demo build v2',
    state: 'running',
    total_usd: 34.62,
    cap_total_usd: 380.4,
    cap_agent_usd: 60.0,
    agents: [
      { label: 'arch', state: 'done', calls: 36, usd: 3.2302, model: 'claude-opus-5-5' },
      { label: 'build:camera_rig', state: 'working', calls: 33, usd: 5.6385, model: 'claude-opus-5-5' },
      { label: 'build:figure', state: 'working', calls: 44, usd: 5.3347, model: 'claude-opus-5-5' },
      { label: 'build:hair', state: 'stopped', calls: 12, usd: 1.5, model: 'claude-opus-5-5' },
      { label: 'review:ui', state: 'failed', model: 'claude-opus-5-5' },
      null,
      { state: 'working', calls: 9, usd: 1.0 },
    ],
    ...over,
  }
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`API agents card: rows, colours, footer, 44-column fit, and placement after Subagents (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    files[API_AGENTS_FILE] = JSON.stringify(apiAgentsFixture(clock.now()))
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface, 44)
    try {
      await clock.settle()
      const title = await v.find({ type: 'Text', text: /^API agents$/ })
      expect(title, 'bold API agents header').toBeDefined()
      expect(title?.props.bold, 'header is bold').toBe(true)
      expect(await v.find({ type: 'Text', text: /^2 working$/ }), 'header note counts working rows').toBeDefined()

      const texts = await textsOf(v)

      const expectedRows: [string, string, string, string][] = [
        ['arch', 'done', '36', '$3.23'],
        ['camera_rig', 'working', '33', '$5.64'],
        ['figure', 'working', '44', '$5.33'],
        ['hair', 'stopped', '12', '$1.50'],
        ['review:ui', 'failed', '0', '$0.00'],
      ]
      let prev = -1
      for (const row of expectedRows) {
        const at = texts.findIndex((t, i) => i > prev && row.every((cell, k) => texts[i + k] === cell))
        expect(at, `row ${row.join(' ')} in file order`).toBeGreaterThan(prev)
        prev = at
      }
      const says = texts.join(' ')
      expect(says, 'leading build: stripped').not.toContain('build:camera_rig')
      expect(says, 'run name is not drawn').not.toContain('Demo build v2')

      expect((await v.find({ type: 'Text', text: /^working$/ }))?.props.color, 'working is claude').toBe('claude')
      expect((await v.find({ type: 'Text', text: /^done$/ }))?.props.color, 'done is subtle').toBe('subtle')
      expect((await v.find({ type: 'Text', text: /^stopped$/ }))?.props.color, 'stopped is warning').toBe('warning')
      expect((await v.find({ type: 'Text', text: /^failed$/ }))?.props.color, 'failed is error').toBe('error')

      const total = await v.find({ type: 'Text', text: /^\$34 of \$380$/ })
      expect(total, 'footer total and cap').toBeDefined()
      expect(total?.props.color, 'footer is subtle').toBe('subtle')

      const iw = surface === 'desktop' ? 38 : 40
      for (let i = 0; i < expectedRows.length; i += 1) {
        const rowBox = await v.find({ key: `api-agent-${i}` })
        expect(rowBox?.props.width, `row ${i} fits iw=${iw}`).toBe(iw)
      }

      const keys = ((await v.findAll({ type: 'Button' })) as { key?: string }[]).map(b => b.key)
      const subIdx = keys.indexOf('group-sec-subagents')
      const apiIdx = keys.indexOf('group-sec-apiagents')
      expect(subIdx, 'Subagents button exists').toBeGreaterThan(-1)
      expect(apiIdx, 'API agents button exists').toBeGreaterThan(subIdx)
    } finally {
      await v.unmount()
    }
  })

  test(`API agents card: note reads "all done" when no row is working (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    files[API_AGENTS_FILE] = JSON.stringify(
      apiAgentsFixture(clock.now(), {
        state: 'idle',
        agents: [
          { label: 'arch', state: 'done', calls: 10, usd: 1.25 },
          { label: 'build:ui', state: 'stopped', calls: 4, usd: 0.5 },
        ],
      }),
    )
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface, 44)
    try {
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^all done$/ }), 'all done note').toBeDefined()
      expect(await v.find({ type: 'Text', text: /working$/ }), 'no working note').toBeUndefined()
    } finally {
      await v.unmount()
    }
  })

  test(`API agents card: hidden when missing, stale (> 10 min), empty agents, or invalid JSON (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface, 44)
    const assertHidden = async (why: string) => {
      expect(await v.find({ key: 'group-sec-apiagents' }), `${why}: no button`).toBeUndefined()
      expect(await paneSays(v), `${why}: no title`).not.toContain('API agents')
    }
    try {

      await clock.settle()
      await assertHidden('missing file')

      files[API_AGENTS_FILE] = JSON.stringify(apiAgentsFixture(clock.now()))

      await clock.advance(30_000)
      await clock.settle()
      expect(await v.find({ key: 'group-sec-apiagents' }), 'shown while fresh').toBeDefined()
      await clock.advance(10 * 60_000 + 10_000)
      await clock.settle()
      await assertHidden('stale over 10 minutes')

      files[API_AGENTS_FILE] = JSON.stringify(apiAgentsFixture(clock.now(), { agents: [] }))
      await clock.advance(30_000)
      await clock.settle()
      await assertHidden('empty agents')

      files[API_AGENTS_FILE] = '{ not json'
      await clock.advance(30_000)
      await clock.settle()
      await assertHidden('invalid JSON')
    } finally {
      await v.unmount()
    }
  })

  test(`API agents card: open by default and folds/unfolds via group-sec-apiagents (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock } = rig(on, files)
    files[API_AGENTS_FILE] = JSON.stringify(apiAgentsFixture(clock.now()))
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface, 44)
    try {
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^camera_rig$/ }), 'open by default').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^\$34 of \$380$/ }), 'footer visible when open').toBeDefined()

      await v.press({ key: 'group-sec-apiagents' })
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^API agents$/ }), 'header stays when folded').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^2 working$/ }), 'note stays when folded').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^camera_rig$/ }), 'rows hidden when folded').toBeUndefined()
      expect(await v.find({ type: 'Text', text: /^\$34 of \$380$/ }), 'footer hidden when folded').toBeUndefined()

      await v.press({ key: 'group-sec-apiagents' })
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^camera_rig$/ }), 'rows back when unfolded').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^\$34 of \$380$/ }), 'footer back when unfolded').toBeDefined()
    } finally {
      await v.unmount()
    }
  })

  test(`API agents card: refreshes while open when a row changes, and ignores updated_at-only writes (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock, writes } = rig(on, files)
    const base = apiAgentsFixture(clock.now())
    files[API_AGENTS_FILE] = JSON.stringify(base)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface, 44)
    try {
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^2 working$/ }), 'starts with 2 working').toBeDefined()

      writes.length = 0
      files[API_AGENTS_FILE] = JSON.stringify({ ...base, updated_at: new Date(clock.now() + 5_000).toISOString() })
      await clock.advance(10_000)
      await clock.settle()
      expect(writes.filter(k => k === 'clock'), 'no clock redraw when only updated_at changed').toHaveLength(0)

      files[API_AGENTS_FILE] = JSON.stringify(
        apiAgentsFixture(clock.now(), {
          total_usd: 37.9,
          agents: [
            { label: 'arch', state: 'done', calls: 36, usd: 3.23 },
            { label: 'build:camera_rig', state: 'done', calls: 38, usd: 6.12 },
            { label: 'build:figure', state: 'working', calls: 44, usd: 5.33 },
          ],
        }),
      )
      await clock.advance(10_000)
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^1 working$/ }), 'header note updated to 1 working').toBeDefined()
      expect(hasRun(await textsOf(v), ['camera_rig', 'done', '38', '$6.12']), 'updated row shown').toBe(true)
      expect(await v.find({ type: 'Text', text: /^\$37 of \$380$/ }), 'updated footer shown').toBeDefined()
    } finally {
      await v.unmount()
    }
  })

  test(`API agents card: never writes the file and makes no network request for it (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const rawFiles: Record<string, string> = {}
    const fetched: string[] = []
    const writtenPaths: string[] = []
    on('http.fetch', async ($, e, next) => {
      fetched.push(String((e as { url?: string }).url ?? ''))
      return next(e)
    })
    const trackedFiles = new Proxy(rawFiles, {
      set(target, prop, value) {
        if (typeof prop === 'string') writtenPaths.push(slash(prop))
        target[String(prop)] = value as string
        return true
      },
    })
    const { clock } = rig(on, trackedFiles)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    const v = await mountPane($, surface, 44)
    try {

      await clock.advance(5_000)
      await clock.settle()
      const fetchesBefore = fetched.length

      rawFiles[API_AGENTS_FILE] = JSON.stringify(apiAgentsFixture(clock.now()))

      await clock.advance(30_000)
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^API agents$/ }), 'card appeared').toBeDefined()

      rawFiles[API_AGENTS_FILE] = JSON.stringify(apiAgentsFixture(clock.now(), { total_usd: 40.0 }))
      await clock.advance(10_000)
      await clock.settle()
      expect(await v.find({ type: 'Text', text: /^\$40 of \$380$/ }), 'card refreshed').toBeDefined()

      expect(
        writtenPaths.filter(p => p.endsWith('/.claude/api-agents_v1.json')),
        'never writes api-agents_v1.json',
      ).toEqual([])
      expect(
        Object.keys(rawFiles).filter(k => !k.startsWith('*') && slash(k).endsWith('/.claude/api-agents_v1.json')),
        'fake file layer has no write to api-agents_v1.json',
      ).toEqual([])

      const own = fetched.slice(fetchesBefore).filter(u => !u.startsWith('http://127.0.0.1:8791/') && !u.startsWith('https://raw.githubusercontent.com/'))
      expect(own, 'no network request for API agents').toEqual([])
    } finally {
      await v.unmount()
    }
  })
}

const isoAt = (ms: number) => new Date(ms).toISOString()
const userAt = (at: number, meta = false) => JSON.stringify({ type: 'user', timestamp: isoAt(at), ...(meta ? { isMeta: true } : {}), message: { role: 'user', content: 'go on' } })
const replyAt = (id: string, at: number, model = 'claude-opus-5-5', stop = 'end_turn', usage: object = outputOnly(10)) =>
  JSON.stringify({ type: 'assistant', timestamp: isoAt(at), message: { id, model, role: 'assistant', stop_reason: stop, content: [], usage } })
const MIN_MS = 60_000

const splitRoles = (stateSets: Record<string, unknown>) => ((stateSets.split as ChatSplit | undefined)?.rows ?? []).map(r => `${r.name} ${r.role}`)

async function mainStep($: Dollar, clock: { settle: () => Promise<void> }, model: string, index = 1) {
  const s = $.turn.step({ turnId: 'm1', index, model, messageCount: 2 } as never)
  for await (const chunk of s) void chunk
  await clock.settle()
}

test('chatSplit: the model the chat answers with now leads, the counted one before it reads earlier lead (0.39.0)', () => {
  const T0 = Date.UTC(2026, 11, 3, 9, 0)
  const countOf = (lines: string[]) => {
    const c = responseCounter()
    c.push(`${lines.join('\n')}\n`)
    return c.end()
  }
  const sonnet = [replyAt('s1', T0, 'claude-sonnet-5-5', 'end_turn', outputOnly(1000)), replyAt('s2', T0 + MIN_MS, 'claude-sonnet-5-5', 'end_turn', outputOnly(1000))]
  const rolesOf = (s: ChatSplit) => s.rows.map(r => [r.name, r.role, r.tokens])
  expect(rolesOf(chatSplit([countOf(sonnet)])), 'no live model: the latest counted reply leads').toEqual([['Sonnet 5.5', 'lead', 2000]])
  expect(rolesOf(chatSplit([countOf(sonnet)], 'claude-opus-5-5')), 'after /model, before its reply is counted').toEqual([['Opus 5.5', 'lead', 0], ['Sonnet 5.5', 'earlier lead', 2000]])
  const both = [...sonnet, replyAt('o1', T0 + 2 * MIN_MS, 'claude-opus-5-5', 'end_turn', outputOnly(500))]
  expect(rolesOf(chatSplit([countOf(both)], 'claude-opus-5-5')), 'once counted').toEqual([['Opus 5.5', 'lead', 500], ['Sonnet 5.5', 'earlier lead', 2000]])
  expect(rolesOf(chatSplit([countOf(both)], 'opus')).length, 'an alias with no version is a family: it still leads').toBe(2)
  expect(rolesOf(chatSplit([countOf(sonnet)], 'gpt-6-sol')), 'an outside model never leads').toEqual([['Sonnet 5.5', 'lead', 2000]])
})

test('By model: a reply from a new model (after /model) counts the chat again about 2 s later, new lead and earlier lead at once (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const T0 = Date.UTC(2026, 11, 3, 9, 0)
  const texts: Record<string, string> = { [MAIN]: [userAt(T0), replyAt('s1', T0 + 1000, 'claude-sonnet-5-5', 'end_turn', outputOnly(1000))].join('\n') }
  const disk = chatDisk(on, texts)
  const { clock, stateSets } = rig(on, disk.files, {}, disk.stat)
  on('turn.step', async function* ($, e) {
    const { turnId, index } = e as { turnId: string; index: number }
    return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use', usage: outputOnly(500) } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  expect(splitRoles(stateSets), 'Sonnet leads').toEqual(['Sonnet 5.5 lead'])

  texts[MAIN] += `\n${replyAt('o1', T0 + 5 * MIN_MS, 'claude-opus-5-5', 'tool_use', outputOnly(500))}`
  await mainStep($, clock, 'claude-opus-5-5')
  expect(splitRoles(stateSets), 'not yet: the count waits 2 s').toEqual(['Sonnet 5.5 lead'])
  await clock.advance(2_100)
  await clock.settle()
  expect(splitRoles(stateSets), 'counted again: Opus leads, Sonnet is the earlier lead').toEqual(['Opus 5.5 lead', 'Sonnet 5.5 earlier lead'])
})

test('transcriptCounter: a message another chat sent (isMeta) starts a turn only when a reply follows it (0.39.0)', () => {
  const T0 = Date.UTC(2026, 11, 3, 9, 0)
  const lines = [
    userAt(T0), replyAt('r1', T0 + 2 * MIN_MS),

    userAt(T0 + 5 * MIN_MS, true), userAt(T0 + 30 * MIN_MS), replyAt('r2', T0 + 31 * MIN_MS),

    userAt(T0 + 40 * MIN_MS, true), replyAt('r3', T0 + 41 * MIN_MS),

    userAt(T0 + 60 * MIN_MS, true), replyAt('r4', T0 + 60 * MIN_MS + 1000, '<synthetic>', 'stop_sequence'),
  ]
  const c = transcriptCounter()
  c.push(`${lines.join('\n')}\n`)
  expect(c.spans()).toEqual([[T0, T0 + 2 * MIN_MS], [T0 + 30 * MIN_MS, T0 + 31 * MIN_MS], [T0 + 40 * MIN_MS, T0 + 41 * MIN_MS]])
})

test('Total time after a reload counts the kept Gemini runs and a turn a cross-session message started (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const T0 = Date.UTC(2026, 11, 3, 9, 0)
  const texts: Record<string, string> = {
    [MAIN]: [
      userAt(T0), replyAt('r1', T0 + 2 * MIN_MS),
      userAt(T0 + 30 * MIN_MS, true), replyAt('r2', T0 + 31 * MIN_MS),
    ].join('\n'),

    '*/.claude/mods-state/side-panel-gemini-runs-sess1.json': JSON.stringify([{
      id: 'g1', at: T0 + 10 * MIN_MS,
      steps: [{ model: 'gemini-4-neon', input: 100, cached: 0, output: 10, at: T0 + 10 * MIN_MS }, { model: 'gemini-4-neon', input: 100, cached: 0, output: 10, at: T0 + 16 * MIN_MS }],
    }]),
  }
  const disk = chatDisk(on, texts)
  const { clock, stateSets } = rig(on, disk.files, {}, disk.stat)
  await $.session.start({ source: 'resume', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()

  expect(stateSets.time, 'the main turns, the cross-session one and the Gemini run').toEqual({ min: 9 })
})

test('Not counted yet: each live response is priced by the mod, so its cost moves with its tokens (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const texts: Record<string, string> = { [MAIN]: responseLine('m1', 'claude-opus-5-5', BIG_USAGE) }
  const disk = chatDisk(on, texts)
  const { clock, stateSets } = rig(on, disk.files, {}, disk.stat)
  on('turn.step', async function* ($, e) {
    const { turnId, index } = e as { turnId: string; index: number }
    return { turnId, index, answer: 'ok', toolUses: [], stopReason: 'tool_use', usage: BIG_USAGE } as never
  })
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const one = responseUsd('claude-opus-5-5', BIG_USAGE)
  expect((stateSets.cost as { usd: number }).usd, 'the file').toBe(Math.round(one * 100) / 100)

  await mainStep($, clock, 'claude-opus-5-5')
  expect((stateSets.cost as { usd: number }).usd, 'the file and the live response').toBe(Math.round(2 * one * 100) / 100)
  expect((stateSets.tokens as { total: number }).total, 'its tokens too').toBe(2 * 1_103_000)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const cells = await rowCells(v, 1)
  expect(cells?.[0], 'the Not counted yet row').toMatch(/^Not counted yet/)
  expect(cells?.slice(1), 'its tokens and its cost').toEqual(['1.1M', `$${(Math.round(2 * one * 100) / 100 - Math.round(one * 100) / 100).toFixed(2)}`])
  await v.unmount()
})

const API_RUNS_END = '/.claude/mods-state/side-panel-api-runs-sess1.json'
const API_SPEND_END = '/.claude/mods-state/side-panel-api-spend.json'

const ARCH_KEY = 'agent|arch|2026-12-03T09:07:59.000Z|claude-opus-5-5'
const FIGURE_KEY = 'agent|build:figure|2026-12-03T09:20:23.000Z|claude-opus-5-5'
const RUN_A_KEYS = [ARCH_KEY, FIGURE_KEY]
function apiRunFixture(now: number, over: Partial<Record<string, unknown>> = {}) {
  return {
    updated_at: isoAt(now), run: 'Demo build v2', state: 'running', session_id: 'sess1', cwd: '/Users/user/vault',
    total_usd: 8.73, cap_total_usd: 380, cap_agent_usd: 60,
    agents: [
      { label: 'arch', state: 'done', calls: 36, usd: 3.2302, model: 'claude-opus-5-5', started_at: '2026-12-03T09:07:59Z', input_tokens: 1000, output_tokens: 2000, cache_read_tokens: 300_000, cache_write_tokens: 50_000 },
      { label: 'build:figure', state: 'working', calls: 10, usd: 5.5, model: 'claude-opus-5-5', started_at: '2026-12-03T09:20:23Z', input_tokens: 500, output_tokens: 1500, cache_read_tokens: 100_000, cache_write_tokens: 20_000 },
    ],
    ...over,
  }
}

const creditFile = (now: number, over: Partial<Record<string, unknown>> = {}) => JSON.stringify({
  updated_at: isoAt(now), source: 'admin-api', credit_left_usd: 399.12, credit_total_usd: 500, next_credit_date: '2026-12-09',
  days: { '2026-11-20': 100.83, '2026-12-03': 0.05 }, ...over,
})

test('the API credit left: per UTC day of the cycle the larger of the report and the local runs, never twice (0.39.0)', () => {
  const now = Date.UTC(2026, 11, 3, 12)
  const file = JSON.parse(creditFile(now)) as Record<string, unknown>
  expect(apiCreditLeft(file, {}, now), 'no local run: the report').toBe(399.12)
  expect(apiCreditLeft(file, { '2026-12-03': 34.62 }, now), 'report behind: the run counts at once').toBe(364.55)
  const caught = { ...file, credit_left_usd: 364.5, days: { '2026-11-20': 100.83, '2026-12-03': 34.67 } }
  expect(apiCreditLeft(caught, { '2026-12-03': 34.62 }, now), 'report caught up: not twice').toBe(364.5)
  const ahead = { ...file, credit_left_usd: 354.5, days: { '2026-11-20': 100.83, '2026-12-03': 44.67 } }
  expect(apiCreditLeft(ahead, { '2026-12-03': 34.62 }, now), 'report ahead (more spend that day): the report').toBe(354.5)
  expect(apiCreditLeft(file, { '2026-11-01': 50, '2026-12-10': 50 }, now), 'days outside the cycle are not counted').toBe(399.12)
  const old = { ...file, days: undefined }
  expect(apiCreditLeft(old, { '2026-12-03': 34.62 }, now), 'a file from before 0.39.0, its total larger: the report').toBe(399.12)
  expect(apiCreditLeft(old, { '2026-12-03': 50.62, '2026-11-20': 60 }, now), 'local larger than the whole report').toBe(389.38)
  expect(apiCredit(file, now, { '2026-12-03': 34.62 })?.value, 'what apiCredit shows').toBe('$364.55')
})

test('apiRunFrom: each agent keyed by its label, start and model, with its dollars, calls and tokens, its dollars per UTC day (0.39.0, 0.45.1)', () => {
  const seen = apiRunFrom(apiRunFixture(Date.UTC(2026, 11, 3, 9, 30)))!
  expect([seen.session, seen.runs.map(r => r.key), seen.usd]).toEqual(['sess1', RUN_A_KEYS, 8.7302])
  expect(seen.runs.map(r => r.models)).toEqual([
    [{ model: 'claude-opus-5-5', usd: 3.2302, calls: 36, tokens: 353_000 }],
    [{ model: 'claude-opus-5-5', usd: 5.5, calls: 10, tokens: 122_000 }],
  ])
  expect(seen.days).toEqual({ '2026-12-03': 8.7302 })
  expect(seen.spend).toEqual({ [ARCH_KEY]: { usd: 3.2302, days: { '2026-12-03': 3.2302 } }, [FIGURE_KEY]: { usd: 5.5, days: { '2026-12-03': 5.5 } } })
  const noTokens = apiRunFrom({ ...apiRunFixture(0), agents: [{ label: 'a', calls: 3, usd: 1, model: 'claude-opus-5-5', started_at: '2026-12-03T09:00:00Z' }] })!
  expect(noTokens.runs[0]?.models[0]?.tokens, 'no token field: null').toBeNull()
  expect(apiRunFrom({ agents: [] }), 'no agent').toBeNull()
})

test('API agents: a run renamed as folders join and leave counts each agent once, in the credit and in By model (0.45.1)', () => {
  const agent = (label: string, start: string, usd: number, calls: number) =>
    ({ label, state: 'working', calls, usd, model: 'claude-opus-5-5', started_at: start, input_tokens: 0, output_tokens: calls * 1000, cache_read_tokens: 0, cache_write_tokens: 0 })
  const file = (run: string, agents: unknown[]) => ({ updated_at: '2026-12-04T06:00:00Z', run, state: 'running', session_id: 'sess1', cwd: '/x', agents })
  const snapshots = [
    file('jobs/run_v1', [agent('body', '2026-12-04T04:56:30Z', 10, 10)]),
    file('jobs/run_v1, jobs/run_v2', [agent('body', '2026-12-04T04:56:30Z', 12, 12), agent('hair', '2026-12-04T05:23:47Z', 3, 3)]),

    file('jobs/run_v1, jobs/run_v2', [agent('body (jobs/run_v1)', '2026-12-04T04:56:30Z', 12.5, 13), agent('body (jobs/run_v2)', '2026-12-04T05:40:26Z', 1, 1), agent('hair', '2026-12-04T05:23:47Z', 4, 4)]),
    file('jobs/run_build_v1, jobs/run_v1, jobs/run_v2', [agent('body (jobs/run_v1)', '2026-12-04T04:56:30Z', 13, 14), agent('body (jobs/run_v2)', '2026-12-04T05:40:26Z', 2, 2), agent('hair', '2026-12-04T05:23:47Z', 5, 5), agent('finalize', '2026-12-04T05:23:50Z', 4, 4)]),

    file('jobs/run_v2', [agent('body', '2026-12-04T05:40:26Z', 2.5, 3), agent('hair', '2026-12-04T05:23:47Z', 6, 6)]),
  ]
  let spend = apiSpendFrom(null)
  let runs: ApiRun[] = []
  for (const snap of snapshots) {
    const seen = apiRunFrom(snap)!
    spend = apiSpendWith(spend, seen) ?? spend
    runs = apiRunsWith(runs, seen.runs).runs
  }

  expect(Object.keys(spend.runs).length, 'four agents').toBe(4)
  expect(apiSpendDays(spend), 'the credit counts each agent once').toEqual({ '2026-12-04': 25.5 })
  expect(runs.length, 'four agents in By model').toBe(4)
  const counted = [...apiRunsCount(runs).byId.values()]
  expect(Math.round(counted.reduce((n, c) => n + c.usd, 0) * 100) / 100, 'By model counts each agent once').toBe(25.5)
  expect(apiSpendWith(spend, apiRunFrom(snapshots[4])!), 'the same file again: nothing to write').toBeNull()

  const old = { runs: { ...spend.runs, 'jobs/run_v1|2026-12-04T04:56:30.000Z': { usd: 10, days: { '2026-12-04': 10 } } } }
  expect(apiSpendDays(apiSpendFrom(old)), 'an old run entry is not counted').toEqual({ '2026-12-04': 25.5 })
  expect(apiRunsFrom([...runs, { key: 'jobs/run_v1|2026-12-04T04:56:30.000Z', run: 'jobs/run_v1', at: 0, models: [{ model: 'claude-opus-5-5', usd: 10, calls: 1, tokens: null }] }]).length, 'nor in By model').toBe(4)
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`API agents of this chat: a By model row "Opus 5.5 · API · agents", its billed cost with no ≈, in the totals (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock, stateSets } = rig(on, files)
    files[API_AGENTS_FILE] = JSON.stringify(apiRunFixture(clock.now()))
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const v = await mountPane($, surface, 44)
    try {
      await clock.settle()
      expect(await rowCells(v, 0), 'the row, its tokens and its cost').toEqual(['Opus 5.5 · API · agents', '475k', '$8.73'])
      expect((stateSets.cost as { usd: number }).usd, 'in Total chat cost').toBe(8.73)
      expect((stateSets.tokens as { total: number }).total, 'in Total tokens').toBe(475_000)
      expect((writtenJson(files, API_RUNS_END) as { key: string }[]).map(r => r.key), 'kept in its runs file').toEqual(RUN_A_KEYS)
      expect(Object.keys((writtenJson(files, API_SPEND_END) as { runs: object }).runs), 'and in the shared spend file').toEqual(RUN_A_KEYS)
    } finally {
      await v.unmount()
    }
  })
}

for (const session of ['other-chat', undefined]) {
  test(`API agents of ${session ?? 'no chat'}: no By model row, nothing in the totals, the card still shows (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    const { clock, stateSets } = rig(on, files)
    files[API_AGENTS_FILE] = JSON.stringify(apiRunFixture(clock.now(), { session_id: session }))
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
    await clock.settle()
    const v = await mountPane($, 'desktop', 44)
    await clock.settle()
    expect(await rowCells(v, 0), `${session ?? 'no session_id'}: no row`).toBeNull()
    expect((stateSets.cost as { usd: number }).usd, 'nothing in the cost').toBe(0)
    expect(await v.find({ type: 'Text', text: /^API agents$/ }), 'the card as built').toBeDefined()
    expect(writtenJson(files, API_RUNS_END), 'no runs file for this chat').toBeUndefined()
    expect(Object.keys((writtenJson(files, API_SPEND_END) as { runs: object }).runs), 'the shared spend still has it (the credit)').toEqual(RUN_A_KEYS)
    await v.unmount()
  })
}

test('API agents: a run replaced by the next keeps both in By model and the totals, followed every 2 s while it runs (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock, stateSets } = rig(on, files)
  files[API_AGENTS_FILE] = JSON.stringify(apiRunFixture(clock.now()))
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop', 44)
  try {
    await clock.settle()
    files[API_AGENTS_FILE] = JSON.stringify(apiRunFixture(clock.now(), {
      run: 'Next run', total_usd: 2,
      agents: [{ label: 'b', state: 'working', calls: 4, usd: 2, model: 'claude-opus-5-5', started_at: '2026-12-03T11:00:00Z', input_tokens: 10, output_tokens: 20, cache_read_tokens: 24_970, cache_write_tokens: 0 }],
    }))
    await clock.advance(2_100)
    await clock.settle()
    expect(await rowCells(v, 0), 'both runs').toEqual(['Opus 5.5 · API · agents', '500k', '$10.73'])
    expect((stateSets.cost as { usd: number }).usd).toBe(10.73)
    expect((writtenJson(files, API_RUNS_END) as unknown[]).length, 'both runs kept, one entry per agent').toBe(3)
  } finally {
    await v.unmount()
  }
})

test('API agents and the credit are kept across sessions: a fresh load with only the kept files shows the row and the credit (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock, stateSets } = rig(on, files)
  files[`*${API_RUNS_END}`] = JSON.stringify([
    { key: ARCH_KEY, run: 'Demo build v2', at: Date.parse('2026-12-03T09:07:59Z'), models: [{ model: 'claude-opus-5-5', usd: 3.2302, calls: 36, tokens: 353_000 }] },
    { key: FIGURE_KEY, run: 'Demo build v2', at: Date.parse('2026-12-03T09:20:23Z'), models: [{ model: 'claude-opus-5-5', usd: 5.5, calls: 10, tokens: 122_000 }] },
  ])
  files[`*${API_SPEND_END}`] = JSON.stringify({ runs: { [ARCH_KEY]: { usd: 3.2302, days: { '2026-12-03': 3.2302 } }, [FIGURE_KEY]: { usd: 5.5, days: { '2026-12-03': 5.5 } } } })
  files['*/.claude/api-credit_v1.json'] = creditFile(clock.now())
  await $.session.start({ source: 'resume', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop', 44)
  try {
    await clock.advance(35_000)
    await clock.settle()
    expect(await rowCells(v, 0), 'the row from the kept runs').toEqual(['Opus 5.5 · API · agents', '475k', '$8.73'])
    expect((stateSets.cost as { usd: number }).usd).toBe(8.73)

    expect(await usageCells(v, 'api'), 'the credit with the kept spend').toEqual(['API credit', '$390 left', '09/12'])
  } finally {
    await v.unmount()
  }
})

test('the API credit row moves at once with a new local spend, and nothing redraws while the run file says the same (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const files: Record<string, string> = {}
  const { clock, writes } = rig(on, files)
  files['*/.claude/api-credit_v1.json'] = creditFile(clock.now())
  files[API_AGENTS_FILE] = JSON.stringify(apiRunFixture(clock.now()))
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
  await clock.settle()
  const v = await mountPane($, 'desktop', 44)
  try {
    await clock.settle()
    expect(await usageCells(v, 'api'), 'at once, before the 30 s tick').toEqual(['API credit', '$390 left', '09/12'])
    const grown = apiRunFixture(clock.now())
    grown.agents[1]!.usd = 25.5
    files[API_AGENTS_FILE] = JSON.stringify(grown)
    await clock.advance(2_100)
    await clock.settle()

    expect(await usageCells(v, 'api'), 'within 2 s of the new spend').toEqual(['API credit', '$370 left', '09/12'])
    writes.length = 0
    await clock.advance(6_000)
    await clock.settle()
    expect(writes.filter(k => ['clock', 'outsideLine', 'split', 'cost', 'tokens'].includes(k)), 'no redraw with nothing changed').toEqual([])
  } finally {
    await v.unmount()
  }
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the usage list rows at 44 columns: every row fits, columns lined up, no email, the API credit row, no strip, ring colours (${surface}) (0.39.0)`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface, { model: 'claude-opus-5-5', fable: 13 })
    await t.clock.advance(70_000)
    const now = t.clock.now()
    outsideStub.value = {
      accounts: [{ id: 'chatgpt', text: '', table: { label: 'ChatGPT · user@example.com', age: '5 min ago', rows: [{ name: '5h session', pct: 3, past: false, reset: '6:19 PM' }, { name: 'Weekly', pct: 80, past: false, reset: 'Thu 1:19 PM' }] } }],
      tables: [{ label: 'Gemini · someone@example.com', age: '', rows: [{ name: '5h session', pct: 11, past: false, reset: '7:32 PM' }, { name: 'Weekly', pct: 95, past: false, reset: 'Tue 11:52 AM' }] }],
      api: apiCredit({ updated_at: isoAt(now), credit_left_usd: 399.12, credit_total_usd: 500, next_credit_date: '2026-12-09' }, now),
    }
    const v = await mountPane($, surface, 44)
    try {
      await t.clock.settle()
      const iw = surface === 'desktop' ? 38 : 40
      const tree = await treeOf(v)
      const ids = ['five_hour', 'seven_day', 'fable', 'api', 'chatgpt-0', 'chatgpt-1', 'gemini-0', 'gemini-1']
      const ends: number[] = []
      for (const id of ids) {
        const row = keyedIn(tree, `use-${id}`)
        expect(row?.props?.width,`${id}: as wide as the card`).toBe(iw)
        const widths = (row?.children ?? []).map(c => Number((c as Drawn).props?.width ?? 0))
        expect(widths.reduce((n, w) => n + w, 0), `${id}: its columns fit`).toBeLessThanOrEqual(iw)

        ends.push(iw - (widths.at(-1) ?? 0))
      }
      expect(new Set(ends).size, 'the bold and end columns line up across providers and the API credit row').toBe(1)
      expect(await usageCells(v, 'api'), 'the API credit row').toEqual(['API credit', '$399 left', '09/12'])
      expect(await usageCells(v, 'chatgpt-1'), 'a ChatGPT row').toEqual(['Weekly', '80%', 'Thu 1:19 PM'])
      const texts = await textsOf(v)
      expect(texts.some(x => x.includes('@')), 'no email anywhere').toBe(false)
      expect(texts[texts.indexOf('ChatGPT') + 1], 'its reading age at the right of its header').toBe('5 min ago')
      expect(texts.some(x => /API credit left|resets \d/.test(x)), 'no strip').toBe(false)
      if (surface === 'desktop') {
        const svgs = await v.findAll({ type: 'Svg' })
        for (const [alt, pct] of [['Weekly: 80% used', 80], ['Weekly: 95% used', 95], ['5h session: 3% used', 3]] as const)
          expect(svgs.find(s => s.props.alt === alt)?.props.source, alt).toBe(ringSvg(14, pct))
      } else {
        const glyph = (id: string) => (keyedIn(tree, `use-${id}`)?.children?.[0] as Drawn | undefined)?.children?.[0] as Drawn | undefined
        expect(glyph('chatgpt-1')?.props?.color, 'yellow from 75').toBe(RING_WARN)
        expect(glyph('gemini-1')?.props?.color, 'red from 90').toBe(RING_DANGER)
        expect(glyph('five_hour')?.props?.color, 'blue under 75').toBe('#257DE0')
        expect(wordsOf(glyph('seven_day')), 'a glyph for 60%').toBe('◑')
      }
    } finally {
      outsideStub.value = undefined
      await v.unmount()
    }
  })
}

test('the top card at 44 columns for the picture: Claude 2% / 0% / 0%, the API credit, ChatGPT, Gemini, By model with API agents (0.39.0)', { timeoutMs: 30000 }, async ($, on) => {
  const at = Date.parse('2026-12-03T12:30:00Z')
  const T0 = at - 40 * MIN_MS
  const texts: Record<string, string> = { [MAIN]: [userAt(T0), replyAt('o1', T0 + 30_000, 'claude-opus-5-5', 'end_turn', BIG_USAGE)].join('\n') }
  const disk = chatDisk(on, texts)
  const { clock } = rig(on, disk.files, {}, disk.stat)
  await clock.set(at)
  mock.env(on, { CLAUDE_CODE_ACCOUNT_UUID: 'acct-1' })
  on('session.measure', async ($, e) => ({ changed: (e as { changed: string[] }).changed }) as never)
  on('session.model', async () => ({ value: 'claude-opus-5-5' }) as never)
  const fiveEnd = Date.parse('2026-12-03T16:30:00Z')
  const weekEnd = Date.parse('2026-12-04T10:00:00Z')
  on('mcp.call', async () => ({ value: { content: [{ type: 'text', text: JSON.stringify(usageAnswer(2, fiveEnd, 0, weekEnd)) }], isError: false } }) as never)
  texts[API_AGENTS_FILE] = JSON.stringify(apiRunFixture(at, { state: 'idle', agents: apiRunFixture(at).agents.map(a => ({ ...a, state: 'done' })) }))
  await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: false } as never)
  await clock.settle()
  await clock.advance(70_000)
  const now = clock.now()
  outsideStub.value = {
    accounts: [{ id: 'chatgpt', text: '', table: { label: 'ChatGPT · user@example.com', age: '5 min ago', rows: [{ name: '5h session', pct: 3, past: false, reset: '6:19 PM' }, { name: 'Weekly', pct: 0, past: false, reset: 'Thu 1:19 PM' }] } }],
    tables: [{ label: 'Gemini', age: '', rows: [{ name: '5h session', pct: 11, past: false, reset: '7:32 PM' }, { name: 'Weekly', pct: 68, past: false, reset: 'Tue 11:52 AM' }] }],
    api: apiCredit({ updated_at: isoAt(now), credit_left_usd: 399.12, credit_total_usd: 500, next_credit_date: '2026-12-09' }, now),
  }
  const v = await mountPane($, 'desktop', 44)
  try {
    await clock.settle()
    expect(await usageCells(v, 'five_hour'), 'Claude 5h, in local time').toEqual(['5h session', '2%', clockText(new Date(fiveEnd))])
    expect(await usageCells(v, 'api')).toEqual(['API credit', '$399 left', '09/12'])
    expect((await rowCells(v, 0))?.[0] ?? '', 'By model: the API agents row (the dearest)').toBe('Opus 5.5 · API · agents')
    expect(keyedIn(await treeOf(v), 'top'), 'the top card is drawn').toBeDefined()
  } finally {
    outsideStub.value = undefined
    await v.unmount()
  }
})

const bumped = (v: string, i: number, by = 1) =>
  v
    .split('.')
    .map((p, k) => (k < i ? Number(p) : k === i ? Math.max(0, Number(p) + by) : 0))
    .join('.')

const INSTALLED_KEY_ANY = '*/.claude/plugins/installed_plugins.json'
const installedFile = (version: string): Record<string, string> => ({
  [INSTALLED_KEY_ANY]: JSON.stringify({
    version: 2,
    plugins: { 'side-panel@freeshop': [{ scope: 'user', installPath: `C:/x/cache/freeshop/side-panel/${version}`, version }] },
  }),
})

function reloadCommand(on: On, listed = true) {
  const runs: string[] = []
  const lists = { n: 0 }
  const fail = { on: false }
  on('command.list', async () => {
    lists.n += 1
    return {
      value: listed
        ? [{ name: 'reload-plugins', description: 'Reload plugins', source: 'builtin' }]
        : [{ name: 'help', description: 'Help', source: 'builtin' }],
    } as never
  })
  on('command.run', { command: 'reload-plugins' }, async (_$, e) => {
    runs.push(String(e.args ?? ''))
    if (fail.on) throw new Error('the command queue is closed')
    return { text: 'Reloaded 5 plugins' } as never
  })
  return { runs, lists, fail }
}
const versionLines = (files: Record<string, string>) => logOf(files).split('\n').filter(l => l.includes(' version: '))

test('version.ts: versions compared by their numbers, the installed one read from installed_plugins.json (0.40.0)', async () => {
  expect(isNewerVersion('0.41.0', '0.40.0')).toBe(true)
  expect(isNewerVersion('0.40.10', '0.40.9'), 'by number, not by text').toBe(true)
  expect(isNewerVersion('1.0.0', '0.99.99')).toBe(true)
  expect(isNewerVersion('0.40.0', '0.40.0'), 'the same').toBe(false)
  expect(isNewerVersion('0.39.0', '0.40.0'), 'older').toBe(false)
  expect(isNewerVersion('abc', '0.40.0'), 'not a version').toBe(false)
  expect(installedVersionOf(installedFile('0.41.0')[INSTALLED_KEY_ANY]!)).toBe('0.41.0')
  const two = JSON.stringify({ plugins: { 'side-panel@freeshop': [{ version: '0.40.0' }, { version: '0.42.1' }, { version: 'x' }] } })
  expect(installedVersionOf(two), 'the highest row').toBe('0.42.1')
  expect(installedVersionOf('{ broken'), 'a broken file').toBeUndefined()
  expect(installedVersionOf(JSON.stringify({ plugins: { 'other@freeshop': [{ version: '9.0.0' }] } })), 'no row for it').toBeUndefined()
  expect(staleText('0.41.0', '0.40.0')).toBe('Side Panel 0.41.0 is installed, this chat runs 0.40.0. Quit and reopen Claude to load it.')
  expect(staleText('0.41.0', '0.40.0'), 'no long dash').not.toContain('\u2014')
  expect(logPrefix('0.40.0', '0a0b0c0d-0000-4000-8000-000000000001')).toBe('0.40.0 0a0b0c0d ')
  expect(BUILD_VERSION, 'build.ts names a version').toMatch(/^\d+\.\d+\.\d+$/)
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`a newer version installed, chat idle: one /reload-plugins, logged, never again; still old 2 minutes later, the top line shows (0.40.0, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const newer = bumped(BUILD_VERSION, 1)
    const files: Record<string, string> = { ...installedFile(newer) }
    const { clock } = rig(on, files)
    mock.env(on, { USERPROFILE: 'C:\\Users\\user' })
    const cmd = reloadCommand(on)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await clock.settle()
    expect(cmd.runs, 'one reload asked at load').toHaveLength(1)
    const lines = versionLines(files).filter(l => l.includes('asking /reload-plugins'))
    expect(lines, 'logged once').toHaveLength(1)
    expect(lines[0], 'in plain words').toContain(`version: ${newer} is installed, this chat runs ${BUILD_VERSION}: asking /reload-plugins once`)
    expect(versionLines(files).filter(l => l.includes('version: /reload-plugins ran')), 'and that it ran').toHaveLength(1)
    expect(lines[0]!.startsWith(`${BUILD_VERSION} sess1--- `), 'the line starts with the version and the chat').toBe(true)

    const v = await mountPane($, surface, 60)
    try {
      const stale = staleText(newer, BUILD_VERSION)
      expect(await paneSays(v), 'no line while the reload has its 2 minutes').not.toContain(stale)
      await clock.advance(61_000)
      expect(await paneSays(v), 'still none a minute later').not.toContain(stale)
      expect(cmd.runs, 'not asked again').toHaveLength(1)
      await clock.advance(61_000)
      await clock.settle()
      const texts = await textsOf(v)
      expect(texts[0], 'the line, first in the panel').toBe(stale)
      await clock.advance(10 * 60_000)
      expect(cmd.runs, 'never a second try for the same version').toHaveLength(1)
      expect(versionLines(files).filter(l => l.includes('asking /reload-plugins')), 'nor a second log of one').toHaveLength(1)
      expect(versionLines(files).filter(l => l.includes('the line shows')), 'the line logged once').toHaveLength(1)

      const next = bumped(BUILD_VERSION, 1, 2)
      Object.assign(files, installedFile(next))
      await clock.advance(61_000)
      expect(cmd.runs, 'one try for the next version').toHaveLength(2)
    } finally {
      await v.unmount()
    }
  })

  test(`the same or an older version installed: no reload, no line, nothing logged (0.40.0, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const older = bumped(BUILD_VERSION, 1, -1)

    const files: Record<string, string> = { ...installedFile(BUILD_VERSION) }
    const { clock, writes } = rig(on, files)
    mock.env(on, { USERPROFILE: 'C:\\Users\\user' })
    const cmd = reloadCommand(on)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await clock.settle()
    await clock.advance(3 * 61_000)
    Object.assign(files, installedFile(older))
    await clock.advance(3 * 61_000)
    expect(cmd.runs, 'no reload').toHaveLength(0)
    expect(cmd.lists.n, 'the commands are not even listed').toBe(0)
    expect(writes.filter(k => k === 'stale' || k === 'reloadTry'), 'nothing written').toEqual([])
    expect(versionLines(files), 'nothing logged').toEqual([])
    const v = await mountPane($, surface, 60)
    try {
      expect(await paneSays(v), 'no line').not.toContain('Quit and reopen Claude')
    } finally {
      await v.unmount()
    }
  })

  test(`a turn running: the reload waits for the chat to be idle (0.40.0, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const newer = bumped(BUILD_VERSION, 2)
    const files: Record<string, string> = { ...installedFile(newer) }
    const { clock } = rig(on, files)
    mock.env(on, { USERPROFILE: 'C:\\Users\\user' })
    const cmd = reloadCommand(on)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.turn.start({ text: 'go', turnId: 'm1' } as never)
    await clock.settle()
    await clock.advance(3 * 61_000)
    expect(cmd.runs, 'nothing while the turn runs').toHaveLength(0)
    await $.turn.complete({ answer: 'Done.', reason: 'answer', durationMs: 1, isAborted: false, turnId: 'm1' } as never)
    await clock.advance(61_000)
    expect(cmd.runs, 'asked once the chat is idle').toHaveLength(1)
    await clock.advance(5 * 61_000)
    expect(cmd.runs, 'and only once').toHaveLength(1)
  })

  test(`no /reload-plugins in the chat: the top line at once, no loop (0.40.0, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const newer = bumped(BUILD_VERSION, 0)
    const files: Record<string, string> = { ...installedFile(newer) }
    const { clock } = rig(on, files)
    mock.env(on, { USERPROFILE: 'C:\\Users\\user' })
    const cmd = reloadCommand(on, false)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const v = await mountPane($, surface, 60)
    try {
      expect((await textsOf(v))[0], 'the line at once').toBe(staleText(newer, BUILD_VERSION))
      await clock.advance(5 * 61_000)
      expect(cmd.runs, 'nothing run').toHaveLength(0)
      expect(cmd.lists.n, 'listed once').toBe(1)
      expect(versionLines(files)[0], 'logged').toContain('no /reload-plugins in this chat')
    } finally {
      await v.unmount()
    }
  })

  test(`/reload-plugins refused: logged, the top line at once, never tried again (0.40.0, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const newer = bumped(BUILD_VERSION, 1)
    const files: Record<string, string> = { ...installedFile(newer) }
    const { clock } = rig(on, files)
    mock.env(on, { USERPROFILE: 'C:\\Users\\user' })
    const cmd = reloadCommand(on)
    cmd.fail.on = true
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await clock.settle()
    const v = await mountPane($, surface, 60)
    try {
      expect((await textsOf(v))[0], 'the line at once').toBe(staleText(newer, BUILD_VERSION))
      await clock.advance(5 * 61_000)
      expect(cmd.runs, 'one try only').toHaveLength(1)
      expect(versionLines(files).some(l => l.includes('/reload-plugins refused: ')), 'the refusal logged').toBe(true)
    } finally {
      await v.unmount()
    }
  })

  test(`the pane's title holds the version this copy runs, and the newer one installed while it is old; every log line starts with the version and the chat (0.40.0, ${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const newer = bumped(BUILD_VERSION, 1)
    const files: Record<string, string> = { ...installedFile(BUILD_VERSION) }
    const { clock, titles, opened } = rig(on, files)
    mock.env(on, { USERPROFILE: 'C:\\Users\\user' })

    on('ui.panes', async () => ({ value: titles.length ? [{ id: 'helpers', title: titles[titles.length - 1] ?? 'helpers', isShown: true, isFocused: false, isPlaced: true }] : [] }) as never)
    const cmd = reloadCommand(on, false)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface, isInteractive: true } as never)
    await $.command.run({ command: 'side-panel', args: '' } as never)
    await clock.settle()
    expect(titles[0], 'opened with its version in the title').toBe(`Side Panel ${BUILD_VERSION}`)
    await clock.advance(3 * 61_000)
    expect(opened, 'the same version installed: never opened again').toHaveLength(1)
    const v = await mountPane($, surface, 60)
    try {

      const line = keyedIn(await treeOf(v), 'version')
      expect(line ? wordsOf(line) : '', 'the name and version at the top').toBe(`Side Panel · v${BUILD_VERSION}`)
      expect(line?.props?.justifyContent, 'centred').toBe('center')
      expect((((await treeOf(v)) as Drawn).children?.find(c => c && typeof c === 'object') as Drawn | undefined)?.props?.key, 'the first thing drawn').toBe('version')
    } finally {
      await v.unmount()
    }

    Object.assign(files, installedFile(newer))
    await clock.advance(61_000)
    expect(titles[titles.length - 1], 'retitled').toBe(`Side Panel ${BUILD_VERSION} (${newer} installed)`)
    const n = titles.length
    await clock.advance(3 * 61_000)
    expect(titles, 'not retitled again while it says so').toHaveLength(n)
    expect(cmd.runs, 'nothing run').toHaveLength(0)
    const old = await mountPane($, surface, 60)
    try {
      const line = keyedIn(await treeOf(old), 'version')
      expect(line ? wordsOf(line) : '', 'the newer one after it (0.44.0)').toBe(`Side Panel · v${BUILD_VERSION} · ${newer} installed`)
      const yellow = (await old.findAll({ type: 'Text' })).find(t => String(t.text ?? '').includes(`${newer} installed`) && t.props.color === 'warning')
      expect(yellow, 'in yellow').toBeDefined()
    } finally {
      await old.unmount()
    }

    Object.assign(files, installedFile(BUILD_VERSION))
    await clock.advance(61_000)
    expect(titles[titles.length - 1], 'its own version alone again').toBe(`Side Panel ${BUILD_VERSION}`)
    const logged = logOf(files).split('\n').filter(Boolean)
    expect(logged.length, 'something was logged').toBeGreaterThan(0)
    const start = new RegExp(`^${BUILD_VERSION.replace(/\./g, '\\.')} (sess1---|--------) \\d{4}-\\d\\d-\\d\\dT`)
    for (const line of logged) expect(line, 'version, chat, then the time').toMatch(start)
  })
}

const WIN_DIR = 'C:\\Users\\user\\vault'
const winFile = (n: number) => `${WIN_DIR}\\note ${String(n).padStart(2, '0')}.md`
const HOME_WIN = 'C:\\Users\\user'
const HOME_LINUX = '/home/user'

function expectExplorerOnly(o: { argv: string[]; env: Record<string, string> }, path: string, why: string) {
  expect(o.argv.slice(0, 4), `${why}: PowerShell runs the script`).toEqual(['powershell', '-NoProfile', '-NonInteractive', '-Command'])
  expect(o.env, `${why}: the full path alone, in the env`).toEqual({ SIDE_PANEL_OPEN: path })
  const script = o.argv[4] ?? ''
  expect(script, `${why}: Explorer, the file selected`).toContain(`[Diagnostics.Process]::Start('explorer.exe', '/select,' + $q)`)
  expect(script, `${why}: a folder opened on itself`).toContain(`-PathType Container) { [void][Diagnostics.Process]::Start('explorer.exe', $q)`)
  expect(script, `${why}: quoted by the script itself`).toContain('$q = [string][char]34 + $p + [char]34')
  expect(script, `${why}: no double quote in the command`).not.toContain('"')
  expect(script, `${why}: never Notepad`).not.toMatch(/notepad/i)
  expect(script, `${why}: never the default app`).not.toMatch(/UseShellExecute|Verbs|Invoke-Item|Start-Process/)
  expect(o.argv.join(' '), `${why}: the path never in the command`).not.toContain(path)
}

test(`0.42.0: what a press shows: the full Windows path, every kind alike; a quote, a line break or no drive refused`, async () => {
  expect(revealPlan('C:\\Users\\user\\a b.md')).toEqual({ path: 'C:\\Users\\user\\a b.md' })
  expect(revealPlan('C:/Users/user/a.pdf'), 'forward slashes turned back').toEqual({ path: 'C:\\Users\\user\\a.pdf' })
  expect(revealPlan('C:\\Users\\user\\setup.EXE'), 'a program: the same, shown only').toEqual({ path: 'C:\\Users\\user\\setup.EXE' })
  expect(revealPlan('C:\\Users\\user\\x.py'), 'a script: the same, shown only').toEqual({ path: 'C:\\Users\\user\\x.py' })
  expect(revealPlan('C:\\Users\\user\\vault'), 'a folder').toEqual({ path: 'C:\\Users\\user\\vault' })
  expect('refused' in revealPlan('C:\\Users\\user\\a"b.md'), 'a quote').toBe(true)
  expect('refused' in revealPlan('C:\\Users\\user\\a\nb.md'), 'a line break').toBe(true)
  expect('refused' in revealPlan('/Users/user/a.md'), 'not a full Windows path').toBe(true)
  expect('refused' in revealPlan('notes.md'), 'a bare name').toBe(true)
  expect('refused' in revealPlan('\\\\server\\share\\a.md'), 'a network share').toBe(true)
})

test(`0.42.0: where a skill or a connector may be defined`, async () => {
  const plugins = pluginsOf(
    JSON.stringify({
      version: 2,
      plugins: {
        'superpowers@claude-plugins-official': [{ scope: 'user', installPath: 'C:\\P\\superpowers\\7.0.2' }],
        'github@claude-plugins-official': [{ scope: 'user', installPath: 'C:\\P\\github\\e5' }],
        'side-panel@freeshop': [{ scope: 'user', installPath: 'C:\\P\\side-panel\\0.42.0' }],
        'broken@x': [{ scope: 'user' }],
      },
    }),
  )
  expect(plugins.map(p => p.name), 'one per plugin with a folder').toEqual(['superpowers', 'github', 'side-panel'])
  expect(pluginsOf('not json'), 'unreadable: none').toEqual([])
  expect(skillPlaces('ripple', 'C:/Users/user', 'C:\\vault', plugins), "a bare name: the user's skills, the folder, then commands").toEqual([
    'C:/Users/user/.claude/skills/ripple/SKILL.md',
    'C:\\vault/.claude/skills/ripple/SKILL.md',
    'C:/Users/user/.claude/commands/ripple.md',
    'C:\\vault/.claude/commands/ripple.md',
  ])
  expect(skillPlaces('superpowers:brainstorming', 'C:/Users/user', '', plugins), 'a plugin skill: its own folder').toEqual([
    'C:\\P\\superpowers\\7.0.2/skills/brainstorming/SKILL.md',
    'C:\\P\\superpowers\\7.0.2/commands/brainstorming.md',
  ])
  expect(skillPlaces('anthropic-skills:docx', 'C:/Users/user', '', plugins), 'a plugin not installed here: nowhere').toEqual([])
  expect(skillPlaces('../evil', 'C:/Users/user', '', plugins), 'no climbing out').toEqual([])
  const cfg = JSON.stringify({ mcpServers: { 'desktop-commander': {}, 'claude.ai x': {} }, projects: { 'C:/Users/user/vault': { mcpServers: { obsidian: {} } } } })
  expect(definesServer(cfg, 'desktop-commander', ''), 'a top-level entry').toBe(true)
  expect(definesServer(cfg, 'claude_ai_x', ''), 'spelt as its tools spell it').toBe(true)
  expect(definesServer(cfg, 'obsidian', 'C:\\Users\\user\\vault\\'), "the chat folder's own entry").toBe(true)
  expect(definesServer(cfg, 'obsidian', 'C:\\Users\\user\\other'), "another folder's entry: not this chat's").toBe(false)
  expect(definesServer('{', 'x', ''), 'unreadable').toBe(false)
  expect(serverKind('plugin_github_github', plugins), "a plugin's server").toEqual({ kind: 'plugin', plugin: plugins[1] })
  expect(serverKind('plugin_exa_exa', plugins), 'a plugin not installed here').toEqual({ kind: 'none' })
  expect(serverKind('0d0c0000-0000-4000-8000-00000000d0c5', plugins), 'a claude.ai connector').toEqual({ kind: 'none' })
  expect(serverKind('claude_ai_Gmail', plugins), 'a claude.ai connector by name').toEqual({ kind: 'none' })
  expect(serverKind('desktop-commander', plugins), 'a configured server').toEqual({ kind: 'config', plugin: null })
  expect(serverKind('side-panel', plugins), "a plugin's own registered tools").toEqual({ kind: 'config', plugin: plugins[2] })
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`0.42.0: each Context files row is one Button, name then subtle folder; a press shows the file in Explorer once; Up and Down still page (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const files: Record<string, string> = {}
    for (let n = 1; n <= 23; n++) files[winFile(n)] = 'x'
    const { clock, opens, toasts } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: WIN_DIR, surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    for (let n = 1; n <= 23; n++) await callTool({ tool: 'Read', tool_use_id: `r${n}`, file_path: winFile(n) })
    await clock.settle()
    await v.press({ key: 'group-sec-files' })
    const rowKeys = async () => (await v.findAll({ type: 'Button' })).map(b => String(b.key)).filter(k => k.startsWith('open-files-'))
    expect(await rowKeys(), 'newest first, ten rows, the full path in each key').toEqual(Array.from({ length: 10 }, (_, i) => `open-files-${winFile(23 - i)}`))
    expect(await v.find({ type: 'Text', text: /^1 to 10 of 23$/ }), 'the count under the rows').toBeDefined()
    const row = await v.find({ key: `open-files-${winFile(23)}` })
    expect(row?.text, 'the name first').toMatch(/^note 23\.md/)
    expect(row?.text, 'then its folder').toContain(WIN_DIR)
    expect(row?.props.plain, 'a plain button, as before').toBe(true)
    const dir = (await v.findAll({ type: 'Text' })).find(t => t.text.trim() === WIN_DIR)
    expect(dir?.props.color, 'the folder stays subtle').toBe('subtle')

    await v.press({ key: `open-files-${winFile(23)}` })
    await clock.settle()
    expect(opens.length, 'one run per press').toBe(1)
    expectExplorerOnly(opens[0]!, winFile(23), 'a Context file')
    expect(toasts, 'nothing to say').toEqual([])

    await v.press({ key: 'files-down' })
    expect(await v.find({ type: 'Text', text: /^6 to 15 of 23$/ }), 'Down moves five').toBeDefined()
    expect((await rowKeys())[0], 'the first row after Down').toBe(`open-files-${winFile(18)}`)
    await v.press({ key: `open-files-${winFile(9)}` })
    expect(opens.length, 'a row shown after Down is shown too').toBe(2)
    expect(opens[1]!.env).toEqual({ SIDE_PANEL_OPEN: winFile(9) })
    await v.press({ key: 'files-up' })
    expect(await v.find({ type: 'Text', text: /^1 to 10 of 23$/ }), 'Up moves back').toBeDefined()
  })

  test(`0.42.0: a missing file says so, a quote is refused, Outputs rows, programs and scripts are all only shown in Explorer, the Environment folder too (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const report = `${WIN_DIR}\\report v1.html`
    const tool = `${WIN_DIR}\\tool.exe`
    const script = `${WIN_DIR}\\fix_v1.py`
    const sub = `${WIN_DIR}\\photos`
    const files: Record<string, string> = { [report]: 'x', [tool]: 'x', [script]: 'x', [sub]: '', [WIN_DIR]: '' }
    const { clock, opens, openSays, toasts, cwd } = rig(on, files)

    cwd.value = WIN_DIR
    await $.session.start({ source: 'startup', cwd: WIN_DIR, surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    const gone = `${WIN_DIR}\\gone.md`
    const quoted = `${WIN_DIR}\\a"b.md`
    await callTool({ tool: 'Read', tool_use_id: 'r1', file_path: gone })
    await callTool({ tool: 'Read', tool_use_id: 'r2', file_path: quoted })
    await callTool({ tool: 'Read', tool_use_id: 'r3', file_path: script })
    await callTool({ tool: 'Read', tool_use_id: 'r4', file_path: sub })
    await callTool({ tool: 'Write', tool_use_id: 'w1', file_path: report })
    await callTool({ tool: 'Write', tool_use_id: 'w2', file_path: tool })
    await clock.settle()
    await v.press({ key: 'group-sec-files' })
    await v.press({ key: 'group-sec-outputs' })

    await v.press({ key: `open-files-${gone}` })
    expect(opens.length, 'a missing file: nothing run').toBe(0)
    expect(toasts.pop(), 'a toast instead').toBe('File not found: gone.md')
    await v.press({ key: `open-files-${quoted}` })
    expect(opens.length, 'a quote: nothing run').toBe(0)
    expect(toasts.pop(), 'refused, said').toBe(`Can't show a"b.md: its path has a quote or a line break`)

    await v.press({ key: `open-outputs-${report}` })
    expect(opens.length, 'an Outputs row: one run').toBe(1)
    expectExplorerOnly(opens[0]!, report, 'an Outputs file')
    await v.press({ key: `open-outputs-${tool}` })
    expectExplorerOnly(opens[1]!, tool, 'a program, never run')
    await v.press({ key: `open-files-${script}` })
    expectExplorerOnly(opens[2]!, script, 'a script, never run')
    await v.press({ key: `open-files-${sub}` })
    expectExplorerOnly(opens[3]!, sub, 'a folder row')
    expect(toasts, 'nothing to say when Explorer shows it').toEqual([])

    const envRow = await v.find({ key: 'open-env-folder' })
    expect(envRow, 'the folder row is a button').toBeDefined()
    expect(envRow?.props.plain, 'plain, as the other rows').toBe(true)
    expect(envRow?.text, 'its name, as before').toMatch(/^vault/)
    await v.press({ key: 'open-env-folder' })
    expectExplorerOnly(opens[4]!, WIN_DIR, "the chat's folder")

    openSays.value = 'missing'
    await v.press({ key: `open-outputs-${report}` })
    expect(toasts.pop(), 'gone by the time Windows looked').toBe('File not found: report v1.html')
    expect(opens.length, 'one run per press').toBe(6)
  })

  test(`0.42.0: Skills and Connectors rows with a local file show it in Explorer; a built-in skill and a claude.ai connector are no buttons (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const plugins = `${HOME_WIN}\\.claude\\plugins\\cache\\o`
    const own = `${HOME_WIN}\\work\\skills\\mine\\SKILL.md`
    const odd = `${HOME_WIN}\\a"b\\skills\\oddone\\SKILL.md`
    const files: Record<string, string> = {
      '*/.claude/plugins/installed_plugins.json': JSON.stringify({
        version: 2,
        plugins: {
          'superpowers@claude-plugins-official': [{ scope: 'user', installPath: `${plugins}\\superpowers\\7.0.2` }],
          'github@claude-plugins-official': [{ scope: 'user', installPath: `${plugins}\\github\\e5` }],
        },
      }),
      '*/user/.claude/skills/ripple/SKILL.md': 'x',
      '*/superpowers/7.0.2/skills/brainstorming/SKILL.md': 'x',
      '*/github/e5/.mcp.json': '{}',
      '*/Roaming/Claude/claude_desktop_config.json': JSON.stringify({ mcpServers: { 'desktop-commander': { command: 'npx' } } }),
      '*/user/.claude.json': JSON.stringify({ projects: { 'C:/Users/user/vault': { mcpServers: { obsidian: {} } } } }),
      [own]: 'x',
    }
    const { clock, opens, toasts, cwd } = rig(on, files)

    cwd.value = WIN_DIR
    mock.env(on, { USERPROFILE: HOME_WIN, APPDATA: `${HOME_WIN}\\AppData\\Roaming` })
    await $.session.start({ source: 'startup', cwd: WIN_DIR, surface, isInteractive: true } as never)
    const v = await mountPane($, surface)
    await clock.settle()
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await callTool({ tool: 'Skill', tool_use_id: 's1', skill: 'ripple' })
    await callTool({ tool: 'Skill', tool_use_id: 's2', skill: 'superpowers:brainstorming' })
    await callTool({ tool: 'Skill', tool_use_id: 's3', skill: 'built-in-thing' })
    await callTool({ tool: 'Read', tool_use_id: 's4', file_path: own })
    await callTool({ tool: 'Read', tool_use_id: 's5', file_path: odd })
    await callTool({ tool: 'mcp__desktop-commander__read_file', tool_use_id: 'c1', path: 'x' })
    await callTool({ tool: 'mcp__plugin_github_github__search_code', tool_use_id: 'c2' })
    await callTool({ tool: 'mcp__obsidian__search', tool_use_id: 'c3' })
    await callTool({ tool: 'mcp__0d0c0000-0000-4000-8000-00000000d0c5__list_meetings', tool_use_id: 'c4' })
    await callTool({ tool: 'mcp__claude_ai_Gmail__search_threads', tool_use_id: 'c5' })
    await clock.settle()
    if (!(await v.find({ key: 'more-connectors' }))) await v.press({ key: 'group-sec-connectors' })
    await v.press({ key: 'more-connectors' })
    const keys = async (lead: string) => (await v.findAll({ type: 'Button' })).map(b => String(b.key)).filter(k => k.startsWith(lead)).sort()
    expect(await keys('open-skill-'), 'a button for each skill with a file here, the built-in one left out').toEqual(
      ['open-skill-mine', 'open-skill-oddone', 'open-skill-ripple', 'open-skill-superpowers:brainstorming'].sort(),
    )
    expect(await v.find({ type: 'Text', text: /built-in-thing/ }), 'the built-in skill still listed, as text').toBeDefined()
    expect(await keys('open-conn-'), 'a button for each connector with a local file').toEqual(['open-conn-desktopcommander', 'open-conn-github', 'open-conn-obsidian'])
    expect(await v.find({ type: 'Text', text: /^Gmail$/ }), 'a claude.ai connector still listed, as text').toBeDefined()
    const skillBtn = await v.find({ key: 'open-skill-ripple' })
    expect(skillBtn?.props.plain, 'a plain button').toBe(true)
    expect(skillBtn?.text, 'the same words: the slash, then the name').toBe('/ripple')
    expect((await v.find({ key: 'open-conn-desktopcommander' }))?.text, 'the connector name, as before').toBe('Desktop Commander')

    const want: [string, string][] = [
      ['open-skill-ripple', `${HOME_WIN}\\.claude\\skills\\ripple\\SKILL.md`],
      ['open-skill-superpowers:brainstorming', `${plugins}\\superpowers\\7.0.2\\skills\\brainstorming\\SKILL.md`],
      ['open-skill-mine', own],
      ['open-conn-desktopcommander', `${HOME_WIN}\\AppData\\Roaming\\Claude\\claude_desktop_config.json`],
      ['open-conn-github', `${plugins}\\github\\e5\\.mcp.json`],
      ['open-conn-obsidian', `${HOME_WIN}\\.claude.json`],
    ]
    for (const [key, path] of want) {
      const before = opens.length
      await v.press({ key })
      await clock.settle()
      expect(opens.length - before, `${key}: one run`).toBe(1)
      expectExplorerOnly(opens[opens.length - 1]!, path, key)
    }
    expect(toasts, 'nothing to say').toEqual([])
    await v.press({ key: 'open-skill-oddone' })
    expect(opens.length, 'a quote in the path: nothing run').toBe(want.length)
    expect(toasts.pop(), 'refused, said').toBe(`Can't show SKILL.md: its path has a quote or a line break`)

    delete files['*/user/.claude/skills/ripple/SKILL.md']
    await v.press({ key: 'open-skill-ripple' })
    expect(toasts.pop(), 'gone, said').toBe('File not found: SKILL.md')
    expect(opens.length, 'and nothing run').toBe(want.length)
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`0.43.0: each totals tile is centred in its column, a thin line between two tiles (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const { clock } = rig(on, {})
    await $.session.start({ source: 'startup', cwd: WIN_DIR, surface, isInteractive: true } as never)
    const v = await mountPane($, surface, 44)
    await clock.settle()
    expect(await v.find({ type: 'Text', text: /^Total chat cost$/ }), 'the tile is drawn').toBeDefined()
    const boxes = await v.findAll({ type: 'Box' })
    const centred = (t: RegExp) => boxes.some(b => b.props.justifyContent === 'center' && t.test(String(b.text ?? '').trim()))
    expect(centred(/^Total chat cost$/), 'the label centred').toBe(true)
    expect(centred(/^\$0\.00$/), 'the value centred').toBe(true)
    const tiles = boxes.filter(b => /^tile-Total /.test(String(b.key ?? '')))
    const rules = boxes.filter(b => /^tile-rule-\d+$/.test(String(b.key ?? '')))
    expect(tiles.length, 'some tiles').toBeGreaterThan(0)
    expect(rules.length, 'one line between each two tiles').toBe(tiles.length - 1)
    for (const r of rules) expect(r.props.width, 'a line takes one column').toBe(1)
  })

  test(`0.43.0: a helper's File read and File write steps are plain buttons that show the file in Explorer; other steps stay words (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const notes = `${WIN_DIR}\\notes v1.md`
    const out = `${WIN_DIR}\\report_v2.md`
    const files: Record<string, string> = { [notes]: 'x', [out]: 'x' }
    const { clock, opens, toasts } = rig(on, files)
    await $.session.start({ source: 'startup', cwd: WIN_DIR, surface, isInteractive: true } as never)
    const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
    await $.agent.spawn({ tool_use_id: 's1', prompt: 'x', description: 'Write the report', subagentType: 'general-purpose' } as never)
    await clock.settle()
    const calls = [
      { tool: 'Read', file_path: notes },
      { tool: 'Bash', command: 'ls', description: 'List the folder' },
      { tool: 'Write', file_path: out, content: 'x' },
    ]
    let n = 0
    for (const c of calls) await callTool({ ...c, tool_use_id: `c${(n += 1)}`, agentId: 'agent-a1' } as never)
    await clock.advance(5_000)
    const v = await mountPane($, surface, 70)
    await v.press({ key: 'steps-agent-a1' })
    const keys = (await v.findAll({ type: 'Button' })).map(b => String(b.key)).filter(k => k.startsWith('open-step-'))
    expect(keys, 'the two file steps, by helper and place; not the command').toEqual(['open-step-agent-a1-0', 'open-step-agent-a1-2'])
    const btn = await v.find({ key: 'open-step-agent-a1-0' })
    expect(btn?.props.plain, 'a plain button').toBe(true)
    expect(btn?.text, 'the same words: the name first').toMatch(/^notes v1\.md/)
    expect(await v.find({ text: /^List the folder/ }), 'the command still listed').toBeDefined()

    await v.press({ key: 'open-step-agent-a1-0' })
    await clock.settle()
    expect(opens.length, 'one run').toBe(1)
    expectExplorerOnly(opens[0]!, notes, 'a File read step')
    await v.press({ key: 'open-step-agent-a1-2' })
    await clock.settle()
    expect(opens.length, 'one more').toBe(2)
    expectExplorerOnly(opens[1]!, out, 'a File write step')
    expect(toasts, 'nothing to say').toEqual([])

  })

}

test(`0.43.1: a file step kept before 0.43.0 (no path) gets its folder and name put back together; a search or a command none`, async () => {
  const H = 'C:/Users/user'
  expect(stepPathOf({ kind: 'File read', label: 'brief_v2b.md', dim: '~/Documents/x', live: '' }, H), 'under the home folder').toBe('C:/Users/user/Documents/x/brief_v2b.md')
  expect(stepPathOf({ kind: 'File write', label: 'notes v1.md', dim: 'D:/work', live: '' }, H), 'elsewhere').toBe('D:/work/notes v1.md')
  expect(revealPlan(stepPathOf({ kind: 'File write', label: 'a.md', dim: '~/b', live: '' }, H)), 'shown as a Windows path').toEqual({ path: 'C:\\Users\\user\\b\\a.md' })
  expect(stepPathOf({ kind: 'File read', label: 'a.md', dim: 'x', live: '', path: 'C:\\y\\a.md' }, H), 'its own path first').toBe('C:\\y\\a.md')
  expect(stepPathOf({ kind: 'File read', label: 'Search "x"', dim: 'C:/v', live: '' }, H), 'a search').toBe('')
  expect(stepPathOf({ kind: 'Command', label: 'List', dim: '', live: '' }, H), 'a command').toBe('')
  expect(stepPathOf({ kind: 'File read', label: 'a file', dim: '', live: '' }, H), 'no file named').toBe('')
  expect(stepPathOf({ kind: 'File read', label: 'a.md', dim: '~/b', live: '' }, ''), 'no home known').toBe('')
})

for (const surface of ['terminal', 'desktop'] as const) {
  kitTest(`with the default settings the mod reaches no network, runs no program and calls no model, and still draws the Claude rings (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const fetched: string[] = []
    on('http.fetch', async ($, e) => {
      fetched.push(String((e as { url?: string }).url))
      return { deny: 'no network in this test' } as never
    })
    const t = await fableChat($, on, surface, { model: 'claude-fable-5-2', fable: 100 })
    await t.clock.advance(10 * 60_000)
    await t.clock.settle()
    const v = await mountPane($, surface, 44)
    try {
      const texts = await textsOf(v)
      expect(texts.some(s => /\d+%/.test(String(s))), 'the usage rings are drawn').toBe(true)
      expect(texts.some(s => String(s).startsWith('ChatGPT')), 'no ChatGPT block').toBe(false)
    } finally {
      await v.unmount()
    }
    expect(fetched, 'no network request').toEqual([])
    expect(t.ran, 'no program run').toEqual([])
    expect(t.asks, 'no model.complete call').toEqual([])
    expect(t.forks, 'no model.fork call').toEqual([])
    expect(t.runs, 'Fable at 100%: no /model switch while the setting is off').toEqual([])
  })
}

// ---- Linux: the same features with Linux programs and folders ----
test('Linux: a full path is shown through the file manager D-Bus call, then xdg-open on its folder; anything else is refused', () => {
  expect(fileUri("/home/user/vault/a b's (1).md"), 'spaces, quotes and brackets encoded').toBe('file:///home/user/vault/a%20b%27s%20%281%29.md')
  expect(fileUri('/home/user/été/#1?.md'), 'accents, # and ? encoded').toBe('file:///home/user/%C3%A9t%C3%A9/%231%3F.md')
  const show = (method: string, uri: string) => ['gdbus', 'call', '--session', '--dest', 'org.freedesktop.FileManager1', '--object-path', '/org/freedesktop/FileManager1',
    '--method', `org.freedesktop.FileManager1.${method}`, `['${uri}']`, '']
  expect(linuxRevealPlan("/home/user/vault/a b's.md", false), 'a file: selected in its folder').toEqual({
    path: "/home/user/vault/a b's.md",
    tries: [show('ShowItems', 'file:///home/user/vault/a%20b%27s.md'), ['xdg-open', '/home/user/vault']],
  })
  expect(linuxRevealPlan('/home/user/vault/', true), 'a folder: opened on itself').toEqual({
    path: '/home/user/vault',
    tries: [show('ShowFolders', 'file:///home/user/vault'), ['xdg-open', '/home/user/vault']],
  })
  expect(linuxRevealPlan('/notes.md', false), 'a file at the root').toEqual({ path: '/notes.md', tries: [show('ShowItems', 'file:///notes.md'), ['xdg-open', '/']] })
  expect('refused' in linuxRevealPlan('notes.md', false), 'a bare name').toBe(true)
  expect('refused' in linuxRevealPlan('/', true), 'the root alone').toBe(true)
  expect('refused' in linuxRevealPlan('//server/share/a.md', false), 'a network path').toBe(true)
  expect('refused' in linuxRevealPlan('/home/user/a"b.md', false), 'a double quote').toBe(true)
  expect('refused' in linuxRevealPlan('/home/user/a\nb.md', false), 'a line break').toBe(true)
  expect(linuxRevealPlan('/home/user/\uD800.md', false), 'a broken character: refused, never thrown').toEqual({ refused: 'its path has a character that cannot be put in an address' })
})

test('Linux: a Context file row shows the file in the file manager; xdg-open opens its folder when that fails; a toast when nothing could', { timeoutMs: 30000 }, async ($, on) => {
  const dir = `${HOME_LINUX}/vault`
  const note = `${dir}/a b's note.md`
  const gone = `${dir}/gone.md`
  const files: Record<string, string> = { [note]: 'x' }
  const kinds: Record<string, 'file' | 'dir'> = { [note]: 'file', [dir]: 'dir' }
  mock.env(on, { HOME: HOME_LINUX })
  const stat = (path: string) => {
    const kind = kinds[path]
    if (!kind) throw new Error(`ENOENT: ${path}`)
    return { value: { kind, size: 1, mtimeMs: 1, isLink: false } }
  }
  const { clock, ran, exitOf, cannotStart, toasts, cwd } = rig(on, files, {}, stat)
  cwd.value = dir
  await $.session.start({ source: 'startup', cwd: dir, surface: 'desktop', isInteractive: true } as never)
  const v = await mountPane($, 'desktop')
  await clock.settle()
  const callTool = $.tool.call as unknown as (input: unknown) => Promise<unknown>
  await callTool({ tool: 'Read', tool_use_id: 'r1', file_path: note })
  await callTool({ tool: 'Read', tool_use_id: 'r2', file_path: gone })
  await callTool({ tool: 'Read', tool_use_id: 'r3', file_path: dir })
  await clock.settle()
  await v.press({ key: 'group-sec-files' })
  const shows = () => ran.filter(a => a[0] === 'gdbus' || a[0] === 'xdg-open' || a[0] === 'powershell')
  const dbus = ['gdbus', 'call', '--session', '--dest', 'org.freedesktop.FileManager1', '--object-path', '/org/freedesktop/FileManager1',
    '--method', 'org.freedesktop.FileManager1.ShowItems', "['file:///home/user/vault/a%20b%27s%20note.md']", '']

  await v.press({ key: `open-files-${note}` })
  await clock.settle()
  expect(shows(), 'one D-Bus call, the file selected, never PowerShell').toEqual([dbus])
  expect(toasts, 'nothing to say').toEqual([])

  exitOf.gdbus = 1
  await v.press({ key: `open-files-${note}` })
  await clock.settle()
  expect(shows().slice(1), 'no file manager answers: xdg-open opens the folder').toEqual([dbus, ['xdg-open', dir]])
  expect(toasts, 'still nothing to say').toEqual([])

  exitOf['xdg-open'] = 4
  await v.press({ key: `open-files-${note}` })
  await clock.settle()
  expect(shows().length, 'both tried again').toBe(5)
  expect(toasts.pop(), 'said once nothing could').toBe(`Couldn't show a b's note.md in its folder`)

  await v.press({ key: `open-files-${gone}` })
  await clock.settle()
  expect(shows().length, 'a missing file: nothing run').toBe(5)
  expect(toasts.pop()).toBe('File not found: gone.md')

  delete exitOf.gdbus
  delete exitOf['xdg-open']
  await v.press({ key: `open-files-${dir}` })
  await clock.settle()
  expect(shows().slice(5), 'a folder row: the folder itself shown').toEqual([
    ['gdbus', 'call', '--session', '--dest', 'org.freedesktop.FileManager1', '--object-path', '/org/freedesktop/FileManager1',
      '--method', 'org.freedesktop.FileManager1.ShowFolders', "['file:///home/user/vault']", ''],
  ])

  cannotStart.add('gdbus')
  await v.press({ key: `open-files-${note}` })
  await clock.settle()
  expect(shows().slice(6), 'no gdbus installed: xdg-open opens the folder').toEqual([dbus, ['xdg-open', dir]])
  expect(toasts, 'nothing to say').toEqual([])
  await v.unmount()
})

test(`Linux: Gemini usage is read with the agy found on PATH, in /snap/bin or ~/.local/bin, and the account from a snap install's own logs`, { timeoutMs: 30000 }, async ($, on) => {
  const snap = `${HOME_LINUX}/snap/antigravity-cli/common/.gemini/antigravity-cli`
  const names = ['cli-20261216_120000.log']
  on('fs.list', async ($, e, next) => slash(e.path) === `${snap}/log`
    ? { value: names.map(name => ({ name, kind: 'file', size: 1, mtimeMs: 1, isLink: false })) } as never : next(e))
  const own = `${HOME_LINUX}/.gemini/antigravity-cli`
  // Both folders exist: the own one's runs are newer, but the snap's log was written last, so the snap's is used.
  const dirs: Record<string, number> = { [`${own}/brain`]: 3, [`${own}/log`]: 4, [`${snap}/brain`]: 2, [`${snap}/log`]: 5, '/usr/local/bin/agy': 1 }
  const disk: { files: Record<string, string> } = { files: {} }
  const stat = (path: string) => {
    const p = slash(path)
    if (p in dirs) return { value: { kind: 'dir', size: 0, mtimeMs: dirs[p], isLink: false } }
    if (p in disk.files) return { value: { kind: 'file', size: 0, mtimeMs: 1, isLink: false } }
    throw new Error(`ENOENT: ${path}`)
  }
  const t = await fableChat($, on, 'desktop', { linux: true, stat })
  disk.files = t.files
  t.agy.usage = () => ({ status: 'SUCCESS', command: { data: { groups: [{ name: 'Other', buckets: [{}] }] } } })
  t.files[`${snap}/log/${names[0]}`] = 'I1216 12:00:01.000000 1 server_oauth.go:226] OAuth: authenticated successfully as snap@example.com'
  const v = await mountPane($, 'desktop', 44)
  const usageRuns = () => t.ran.filter(a => a.includes('/usage'))
  try {
    await t.clock.advance(70_000)
    expect(usageRuns(), 'no agy anywhere (a folder named agy is no program): never run').toEqual([])
    t.files['/snap/bin/agy'] = ''
    await t.clock.advance(150_000)
    expect([...new Set(usageRuns().map(a => a[0]))], "the snap's agy, every time").toEqual(['/snap/bin/agy'])
    expect(usageRuns()[0], 'the usage question').toEqual(['/snap/bin/agy', '-p', '/usage', '--output-format', 'json', '--print-timeout', '1m'])
    expect((writtenJson(t.files, '/side-panel-gemini-usage.json') as { email: string }).email, "the account, from the snap's logs").toBe('snap@example.com')
    expect((await textsOf(v)).some(x => x.startsWith('Gemini')), 'the Gemini rings').toBe(true)
    t.files['/usr/bin/agy'] = ''
    await t.clock.advance(150_000)
    expect(usageRuns().at(-1)?.[0], 'an agy on PATH comes first').toBe('/usr/bin/agy')
  } finally { await v.unmount() }
})

for (const xdg of [undefined, `${HOME_LINUX}/conf`]) {
  test(`Linux: with no CLAUDE_CODE_EXECPATH and no APPDATA, the app card is found in ${xdg ? 'XDG_CONFIG_HOME' : '~/.config'}/Claude and the chat counts its earlier transcript`, { timeoutMs: 30000 }, async ($, on) => {
    const config = xdg ? '/conf' : '/.config'
    const user = (at: string) => JSON.stringify({ type: 'user', timestamp: at, message: { role: 'user', content: 'Go on.' } })
    const reply = (id: string, usage: object, at: string) =>
      JSON.stringify({ type: 'assistant', timestamp: at, message: { id, model: 'claude-opus-5-5', role: 'assistant', stop_reason: 'end_turn', content: [], usage } })
    const OLD_MAIN = `${PROJECT}/${OLD}.jsonl`
    const texts: Record<string, string> = {
      [MAIN]: [user('2026-11-10T04:00:00.000Z'), reply('m9', outputOnly(1000), '2026-11-10T04:12:00.000Z')].join('\n'),
      [OLD_MAIN]: [user('2026-11-10T02:00:00.000Z'), reply('m2', outputOnly(2000), '2026-11-10T02:30:00.000Z')].join('\n'),
      [`*${config}/Claude/claude-code-sessions/acct-1/org-1/local_card1.json`]: JSON.stringify({ cliSessionId: 'sess1', priorCliSessionIds: [OLD], rewindEdges: [{ parent: OLD, child: 'sess1' }] }),
    }
    const disk = chatDisk(on, texts, { [config]: ['autostart', 'Claude', 'gtk-3.0'] })
    const env: Record<string, string | undefined> = {
      CLAUDE_CODE_HOST_SESSION_ID: 'local_card1',
      CLAUDE_CODE_ACCOUNT_UUID: 'acct-1',
      CLAUDE_CODE_ORGANIZATION_UUID: 'org-1',
      HOME: HOME_LINUX,
      XDG_CONFIG_HOME: xdg,
      USERPROFILE: undefined,
      APPDATA: undefined,
      CLAUDE_CODE_EXECPATH: undefined,
    }
    on('env.get', async ($, e, next) => {
      const name = (e as { name: string }).name
      return name in env ? ({ value: env[name] } as never) : next(e)
    })
    const { clock } = rig(on, disk.files, {}, disk.stat)
    await $.session.start({ source: 'startup', cwd: '/Users/user/vault', surface: 'desktop', isInteractive: true } as never)
    await clock.settle()
    const v = await mountPane($, 'desktop')
    await clock.settle()
    const says = (await textsOf(v)).join(' | ')
    const usd = responseUsd('claude-opus-5-5', outputOnly(1000) as FileUsage) + responseUsd('claude-opus-5-5', outputOnly(2000) as FileUsage)
    expect(await v.find({ type: 'Text', text: new RegExp(`^\\$${usd.toFixed(2).replace('.', '\\.')}$`) }), `the whole chat's cost, $${usd.toFixed(2)}: ${says}`).toBeDefined()
    expect(disk.reads[OLD_MAIN], 'the earlier transcript read once').toBe(1)
    expect(logOf(texts), 'the log names it').toContain(`rewind: this chat's earlier transcripts, from its app card: ${OLD.slice(0, 8)}`)
    await v.unmount()
  })
}

test('each chat downloads the price list to a file of its own and deletes it once read', { timeoutMs: 30000 }, async ($, on) => {
  const downloads: string[][] = []
  const prices = JSON.stringify({ 'gemini/gemini-4-carbon': { input_cost_per_token: 1e-6, output_cost_per_token: 5e-6 } })
  const box: { files: Record<string, string> } = { files: {} }
  on('process.spawn', async function* ($, e) {
    const argv = [...((e as { argv: readonly string[] }).argv)]
    downloads.push(argv)
    const out = argv[argv.indexOf('-o') + 1]
    if (out) box.files[unresolved(out)] = prices
    return { value: { code: 0, signal: null } }
  } as never)
  const t = await fableChat($, on, 'desktop', { linux: true })
  box.files = t.files
  // A list kept more than a day ago: the next check downloads a new one.
  t.files[`${HOME_LINUX}/.claude/mods-state/side-panel-api-prices.json`] = JSON.stringify({ at: -90_000_000, prices: {} })
  const v = await mountPane($, 'desktop', 44)
  try {
    await t.clock.advance(70_000)
    const curl = downloads.find(a => a[0] === 'curl')
    expect(curl, 'curl ran').toBeDefined()
    const out = curl![curl!.indexOf('-o') + 1]!
    expect(out, "this chat's own file").toBe(`${HOME_LINUX}/.claude/mods-state/side-panel-api-prices-download-sess1.json`)
    expect(t.removed, 'deleted once read').toContain(out)
    expect(out in t.files, 'nothing left behind').toBe(false)
    expect((writtenJson(t.files, '/side-panel-api-prices.json') as { prices: Record<string, unknown> }).prices, 'the prices kept').toHaveProperty(['gemini-4-carbon'])
  } finally { await v.unmount() }
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the usage card is folded by default, its head keeping the 5h and weekly use; a press opens it and another folds it (${surface})`, { timeoutMs: 30000 }, async ($, on) => {
    const t = await fableChat($, on, surface)
    await t.clock.advance(70_000)
    const v = await mountPane($, surface, 60, false)
    try {
      const texts = async () => (await textsOf(v)).join(' | ')
      const head = await v.find({ key: 'group-sec-usage' })
      expect(head?.props.label, 'folded at first').toBe('▸')
      expect(await v.find({ type: 'Text', text: /^Usage$/ }), 'its title').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^5h \d+% · Weekly \d+%$/ }), `the 5h and weekly use in its head: ${await texts()}`).toBeDefined()
      expect(await v.find({ type: 'Text', text: /^5h session$/ }), 'no ring while folded').toBeUndefined()
      expect(await v.find({ type: 'Text', text: /^Total chat cost$/ }), 'no totals while folded').toBeUndefined()

      await v.press({ key: 'group-sec-usage' })
      expect((await v.find({ key: 'group-sec-usage' }))?.props.label, 'open').toBe('▾')
      expect(await v.find({ type: 'Text', text: /^5h session$/ }), `the rings: ${await texts()}`).toBeDefined()
      expect(await v.find({ type: 'Text', text: /^Total chat cost$/ }), 'the totals').toBeDefined()
      expect(await v.find({ type: 'Text', text: /^5h \d+% · Weekly \d+%$/ }), 'no summary while open').toBeUndefined()

      await v.press({ key: 'group-sec-usage' })
      expect((await v.find({ key: 'group-sec-usage' }))?.props.label, 'folded again').toBe('▸')
      expect(await v.find({ type: 'Text', text: /^5h session$/ })).toBeUndefined()
    } finally { await v.unmount() }
  })
}
