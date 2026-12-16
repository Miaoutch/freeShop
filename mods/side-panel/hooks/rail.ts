// Pure helpers for the Side Panel: text formatting, the context bar and usage rings (drawn as SVG strings),
// Claude and GPT/Gemini pricing, transcript counting for the cost split, pace forecasts for the usage limits,
// ChatGPT and Gemini usage readings, and the Claude API credit.
// Nothing in this file reads files, runs programs or contacts hosts: register.tsx does that and passes the
// text or JSON in, so every function here can be unit-tested on its own.
import type { SessionContextBreakdown, SessionRateLimit } from 'claude-code'

import type { ApiCredit, OutsideTable, Rail, RailConnector, RailContext, RailRow, UsageRing } from '../types'
import { connectorName, OTHER, splitTool } from './connectors'

// ---- Context counting modes and limits ----
/** Breakdown modes passed to $.session.usage: an exact count, or a quicker summary estimate. */
export const EXACT = 'full' as const
export const ESTIMATE = 'summary' as const

/** An exact context count slower than this (ms) is written to the log. */
export const SLOW_COUNT_MS = 5000

/** Most MCP tool names kept for the context section. */
export const LIST_MAX = 60

/** Connectors listed before the "Show more" button. */
export const CONNECTORS_SHOWN = 3

const ORDER: Record<RailRow['kind'], number> = { used: 0, buffer: 1, free: 2, deferred: 3 }

// ---- Context rows: the "Since last update" row ----
const SINCE = /^since last update$/i
export const isSince = (name: string) => SINCE.test(name)
export const SINCE_NAME = 'Since last update'

/** Adds a "Since last update" row for tokens added since the last exact count, taking them from the free row. */
export function withSince(rows: readonly RailRow[], since: number): RailRow[] {
  if (!(since > 0) || rows.some(r => SINCE.test(r.name))) return [...rows]
  const out = rows.map(r => (r.kind === 'free' ? { ...r, tokens: Math.max(0, r.tokens - since) } : r))
  const at = out.reduce((last, r, i) => (r.kind === 'used' ? i : last), -1) + 1
  const grey = rows.find(r => /^system prompt$/i.test(r.name))?.color ?? 'subtle'
  out.splice(at, 0, { name: SINCE_NAME, kind: 'used', tokens: since, color: grey })
  return out
}

/** Applies a live token total on top of the last breakdown; past the free space, the buffer row shrinks. Returns the rows and the used total. */
export function withLive(rows: readonly RailRow[], used: number, live: number | null): { rows: RailRow[]; used: number } {
  const since = live === null ? 0 : Math.max(0, live - used)
  if (!(since > 0) || rows.some(r => SINCE.test(r.name))) return { rows: [...rows], used: live ?? used }
  const free = rows.find(r => r.kind === 'free')?.tokens ?? 0
  const over = Math.max(0, since - free)
  const out = withSince(rows, since).map(r => (r.kind === 'buffer' && over > 0 ? { ...r, tokens: Math.max(0, r.tokens - over) } : r))
  return { rows: out, used: live ?? used }
}

/** Formats a time as "h:mm AM" or "h:mm PM" in local time. */
export function clockText(d: Date): string {
  const h = d.getHours()
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

// ---- Main transcript reading: tokens and busy time ----
/** A busy period: [start ms, end ms]. */
export type Span = [number, number]

/** Splits streamed text into whole lines and calls line() for each one. */
function lineFeed(line: (text: string) => void) {
  let rest = ''
  return {
    push(text: string) {
      const lines = (rest + text).split('\n')
      rest = lines.pop() ?? ''
      for (const l of lines) line(l)
    },
    end() {
      if (rest) line(rest)
      rest = ''
    },
  }
}

/** The fields read from one transcript (JSONL) line. */
type Row = {
  type?: string
  isSidechain?: boolean
  isMeta?: boolean
  timestamp?: string
  message?: {
    id?: string
    model?: string
    stop_reason?: string | null
    content?: unknown
    usage?: Partial<Record<'input_tokens' | 'output_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens', number>>
  }
}

/**
 * Streaming reader of the main chat transcript (JSONL). Sums the tokens of main-chain assistant messages
 * (once per message id) and records busy spans, from each user prompt to the reply that ends the turn.
 */
export function transcriptCounter() {
  const byId = new Map<string, number>()
  let loose = 0
  const spans: Span[] = []
  let open: number | null = null
  let last = 0
  let reply: number | null = null

  let pending: number | null = null
  const feed = lineFeed(line => {
    if (!line.includes('"type":"assistant"') && !line.includes('"type":"user"')) return
    let row: Row
    try {
      row = JSON.parse(line) as Row
    } catch {

      return
    }
    if (row.isSidechain) return
    const at = Date.parse(row.timestamp ?? '')
    if (row.type === 'user' && Number.isFinite(at)) {
      pending = null
      const content = row.message?.content
      const result = Array.isArray(content) && content.some(c => (c as { type?: string } | null)?.type === 'tool_result')
      if (open !== null) last = at
      else if (!result && !row.isMeta) open = last = at
      else if (!result) pending = at
    }
    if (row.type !== 'assistant') return

    if (open === null && pending !== null && row.message?.model !== '<synthetic>') open = last = pending
    pending = null

    if (Number.isFinite(at) && row.message?.model !== '<synthetic>' && (reply === null || at > reply)) reply = at
    const u = row.message?.usage
    if (u) {
      const t = (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
      const id = row.message?.id
      if (id) byId.set(id, t)
      else loose += t
    }
    if (open === null || !Number.isFinite(at)) return
    last = at
    const stop = row.message?.stop_reason
    if (stop && stop !== 'tool_use') {
      spans.push([open, at])
      open = null
    }
  })
  return {
    push: feed.push,

    /** Total tokens counted so far. */
    total() {
      feed.end()
      let n = loose
      for (const t of byId.values()) n += t
      return n
    },

    /** Busy spans; a turn still open ends at its last activity. */
    spans(): Span[] {
      feed.end()
      if (open !== null) spans.push([open, last])
      open = null
      return spans
    },

    /** Time of the newest real (non-synthetic) assistant reply, or null. */
    lastReply(): number | null {
      feed.end()
      return reply
    },
  }
}

/** Milliseconds covered by the spans, counting overlaps once. */
export function unionMs(spans: readonly Span[]): number {
  const sorted = spans.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0])
  let total = 0
  let from = -Infinity
  let to = -Infinity
  for (const [s, e] of sorted) {
    if (s > to) {
      if (to > from) total += to - from
      from = s
      to = e
    } else if (e > to) to = e
  }
  if (to > from) total += to - from
  return total
}

/** Token total of a whole transcript text. */
export function mainTokensOf(text: string): number {
  const counter = transcriptCounter()
  counter.push(text)
  return counter.total()
}

// ---- Claude pricing ----
/** [input, output, 5-minute cache write, 1-hour cache write, cache read], in USD per million tokens. */
type Price = readonly [number, number, number, number, number]

const T2_10: Price = [2, 10, 2.5, 4, 0.2]
const T3_15: Price = [3, 15, 3.75, 6, 0.3]
const T5_25: Price = [5, 25, 6.25, 10, 0.5]
const T10_50: Price = [10, 50, 12.5, 20, 1]
const T15_75: Price = [15, 75, 18.75, 30, 1.5]
/** List prices by model id. */
const PRICES: Record<string, Price> = {
  'claude-3-5-haiku': [0.8, 4, 1, 1.6, 0.08],
  'claude-haiku-4-5': [1, 5, 1.25, 2, 0.1],
  'claude-haiku-5-5': [0.1, 0.5, 0.125, 0.2, 0.01],
  'claude-3-5-sonnet': T3_15,
  'claude-3-7-sonnet': T3_15,
  'claude-sonnet-4': T3_15,
  'claude-sonnet-4-0': T3_15,
  'claude-sonnet-4-5': T3_15,
  'claude-sonnet-4-6': T3_15,
  'claude-sonnet-5': T2_10,
  'claude-sonnet-5-5': [2, 10, 2.5, 4, 0.1],
  'claude-opus-4': T15_75,
  'claude-opus-4-0': T15_75,
  'claude-opus-4-1': T15_75,
  'claude-opus-4-5': T5_25,
  'claude-opus-4-6': T5_25,
  'claude-opus-4-7': T5_25,
  'claude-opus-4-8': T5_25,
  'claude-opus-5': T5_25,
  'claude-opus-5-5': [4, 20, 5, 8, 0.2],
  'claude-fable-5': T10_50,
  'claude-fable-5-1': [10, 50, 12.5, 20, 0.25],
  'claude-mythos-5': T10_50,
  'claude-mythos-5-1': [10, 50, 12.5, 20, 0.25],

  'claude-fable-5-2': [8, 40, 10, 16, 0.2],
  'claude-mythos-5-2': [8, 40, 10, 16, 0.2],
}

/** Prices in fast mode, for the models that offer it. */
const FAST: Record<string, Price> = {
  'claude-opus-5-5': [8, 40, 10, 16, 0.4],
  'claude-opus-5': T10_50,
  'claude-opus-4-8': T10_50,
  'claude-opus-4-6': [30, 150, 37.5, 60, 3],
  'claude-opus-4-7': [30, 150, 37.5, 60, 3],
}

/** Price for Haiku 5.5 when the prompt is above HAIKU_LONG_ABOVE tokens. */
const HAIKU_LONG: Price = [0.5, 2.5, 0.625, 1, 0.05]
const HAIKU_LONG_ABOVE = 100_000

/** Model assumed when an id has no recognised family. */
const DEFAULT_MODEL = 'claude-opus-5-5'

/** Model family named in an id (fable, mythos, opus, sonnet or haiku), or null. */
const familyOf = (id: string) => /\b(fable|mythos|opus|sonnet|haiku)\b/.exec(id)?.[1] ?? null

/** True when id a carries a higher version number than id b. */
function newerId(a: string, b: string): boolean {
  const va = (a.match(/\d+/g) ?? []).map(Number)
  const vb = (b.match(/\d+/g) ?? []).map(Number)
  for (let i = 0; i < Math.max(va.length, vb.length); i += 1) {
    const d = (va[i] ?? 0) - (vb[i] ?? 0)
    if (d) return d > 0
  }
  return false
}

/** Newest priced model id of each family, used for ids missing from the price table. */
const NEWEST: Record<string, string> = {}
for (const id of Object.keys(PRICES)) {
  const fam = familyOf(id)
  const had = fam ? NEWEST[fam] : undefined
  if (fam && (!had || newerId(id, had))) NEWEST[fam] = id
}

/**
 * Normalises a model id (drops a "[...]" suffix, cloud provider prefixes and version or date suffixes) to a price table key.
 * An unknown id maps to the newest model of its family, else to DEFAULT_MODEL.
 */
export function modelKey(model: string): string {
  const id = model.toLowerCase().replace(/\[.*\]$/, '').replace(/^(?:[a-z]{2}\.)?anthropic\./, '').replace(/(?:-v\d+(?::\d+)?)$/, '').replace(/[@-]\d{8}$/, '')
  if (PRICES[id]) return id
  const fam = familyOf(id)
  return (fam && NEWEST[fam]) || DEFAULT_MODEL
}

/** The usage block of an assistant message as written in the transcript. */
export type FileUsage = {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number } | null
  server_tool_use?: { web_search_requests?: number } | null
  inference_geo?: string | null
  speed?: string | null

  /** Sub-calls made inside one response, such as advisor messages. */
  iterations?: unknown
}

/** A finite number, or 0. */
const n0 = (n: number | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)

// ---- GPT and Gemini pricing ----
/** Price of a GPT or Gemini model in USD per million tokens, and the provider the price was taken from. */
export type OutsidePrice = { input: number; cached: number; output: number; via: string }
/** Current GPT/Gemini price table, replaced by setOutsidePrices. */
let OUTSIDE_PRICES: Record<string, OutsidePrice> = {}

/** Price table key of a GPT/Gemini model: lower case, without effort or account suffixes, with "gpt-5-1-x" written "gpt-5.1-x". */
function outsideKey(model: string): string {
  let key = model.trim().toLowerCase().replace(/@(?:low|medium|high|xhigh|max)$/, '')
  key = key.replace(/-[0-9a-f]{8}$/, '').replace(/-(?:low|medium|high|xhigh|max)$/, '').replace(/-[0-9a-f]{8}$/, '')
  return key.replace(/^(gpt-\d+)-(\d+)-/, '$1.$2-')
}

/** Builds the GPT/Gemini price table from a LiteLLM-style price list (JSON downloaded by the caller); plain ids win over provider-prefixed ones. */
export function outsidePricesFrom(json: unknown): Record<string, OutsidePrice> {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return {}
  const prices: Record<string, OutsidePrice> = {}
  const ranks: Record<string, number> = {}
  for (const [raw, value] of Object.entries(json)) {
    if (!value || typeof value !== 'object') continue
    const parts = raw.toLowerCase().split('/')
    const id = outsideKey(parts[parts.length - 1] ?? '')
    if (!gptName(id) && !geminiName(id)) continue
    const v = value as Record<string, unknown>
    const input = v.input_cost_per_token
    const output = v.output_cost_per_token
    const cached = v.cache_read_input_token_cost
    if (typeof input !== 'number' || !Number.isFinite(input) || input < 0 || typeof output !== 'number' || !Number.isFinite(output) || output < 0) continue
    const rank = parts.length === 1 ? 0 : parts[0] === 'gemini' && parts.length === 2 ? 1 : parts[0] === 'vertex_ai' && parts.length === 2 ? 2 : 3
    if (ranks[id] !== undefined && ranks[id] <= rank) continue
    ranks[id] = rank
    prices[id] = {
      input: input * 1e6,
      cached: (typeof cached === 'number' && Number.isFinite(cached) && cached >= 0 ? cached : input) * 1e6,
      output: output * 1e6,
      via: parts.length === 1 ? String(v.litellm_provider ?? '') : parts[0]!,
    }
  }
  return prices
}

/** Replaces the module's GPT/Gemini price table. */
export function setOutsidePrices(table: Record<string, OutsidePrice>): void {
  OUTSIDE_PRICES = table
}

/** Provider the GPT/Gemini price of a model comes from, or "" when the model has no price. */
export const outsideVia = (model: string) => OUTSIDE_PRICES[outsideKey(model)]?.via ?? ''

/** What a GPT/Gemini response would cost at API prices, or null when the model has no price. */
export function outsideUsd(model: string, u: FileUsage): number | null {
  const p = OUTSIDE_PRICES[outsideKey(model)]
  if (!p) return null
  return (n0(u.input_tokens) * p.input + n0(u.cache_read_input_tokens) * p.cached + n0(u.cache_creation_input_tokens) * p.input + n0(u.output_tokens) * p.output) / 1e6
}

/** All tokens of a usage block: input, output, cache reads and cache writes. */
export const fileTokens = (u: FileUsage) =>
  n0(u.input_tokens) + n0(u.output_tokens) + n0(u.cache_read_input_tokens) + n0(u.cache_creation_input_tokens)

/** API list price of one Claude response, with fast mode, long Haiku prompts, 1-hour cache writes, US-only inference (+10%) and web searches ($0.01 each). */
export function responseUsd(model: string, u: FileUsage): number {
  const key = modelKey(model)
  const prompt = n0(u.input_tokens) + n0(u.cache_read_input_tokens) + n0(u.cache_creation_input_tokens)
  const p =
    (u.speed === 'fast' ? FAST[key] : undefined) ??
    (key === 'claude-haiku-5-5' && prompt > HAIKU_LONG_ABOVE ? HAIKU_LONG : (PRICES[key] ?? T5_25))
  const write = n0(u.cache_creation_input_tokens)
  const hour = Math.min(Math.max(n0(u.cache_creation?.ephemeral_1h_input_tokens), 0), write)
  const usd = (n0(u.input_tokens) * p[0] + n0(u.output_tokens) * p[1] + (write - hour) * p[2] + hour * p[3] + n0(u.cache_read_input_tokens) * p[4]) / 1e6
  return usd * (u.inference_geo === 'us' ? 1.1 : 1) + n0(u.server_tool_use?.web_search_requests) * 0.01
}

// ---- Counted responses: shapes shared by the cost split ----
/** A cost in USD and a token count. */
export type Priced = { usd: number; tokens: number }

/** One advisor sub-call inside a response, priced on its own. */
export type AdvisorPart = { model: string; name: string; usage: FileUsage; usd: number; tokens: number; id?: string }

/** An advisor tool result found in a response. */
export type FoundCall = { id: string; at: number | null; kind: AdvisorCall['kind']; text: string }

/** What is kept about each priced response. */
export type ResponseFacts = {

  model: string

  /** API-price cost of a GPT/Gemini response; it is not part of the Claude spend. */
  apiUsd?: number
  name: string

  effort: string

  fast: boolean

  at: number | null

  /** True for a response from a helper transcript or a sidechain. */
  helper: boolean

  /** Helper agent id, or "". */
  agent: string

  /** Advisor model set on the transcript row, or "". */
  advisorModel: string

  usage: FileUsage

  advisors: readonly AdvisorPart[]

  calls: readonly FoundCall[]

  /** True for a row that stands for an API agent run, with its number of API calls. */
  apiAgents?: boolean

  apiCalls?: number
}

/** A priced response with whatever facts were recorded for it. */
export type Counted = Priced & Partial<ResponseFacts>

/** A value with the time it was seen. */
export type Latest<T> = { value: T; at: number | null }

/** The count of one transcript file: responses by id, first and last timestamps, the latest ultracode and advisor switches, and busy spans. */
export type FileCount = {
  byId: Map<string, Counted>
  first: number | null
  last: number | null
  ultracode?: Latest<boolean> | null
  advisorTool?: Latest<string> | null

  spans?: Span[]
}

// ---- Gemini runs through the Antigravity CLI (agy) ----
/** One finished model step of a Gemini run, with its token counts. */
export type GeminiStep = { model: string; input: number; cached: number; output: number; at: number }
/** One Gemini run: its id and the steps it took. */
export type GeminiRun = { id: string; at: number; steps: GeminiStep[] }

/** Letters and digits of a text, cut to n characters (0 keeps all); used to match a prompt with a Gemini run. */
export function askKey(text: string, n = 60): string {
  const key = text.replace(/[^A-Za-z0-9]+/g, '')
  return n > 0 ? key.slice(0, n) : key
}

/** Whether an agy process for this prompt is still running: matched on its command line, or on start time when the prompt was a shell variable. */
export function agyRunning(prompt: string, startedAt: number, procs: readonly { at: number; cmd: string }[]): boolean {

  const ask = /^\$\w+$/.test(prompt.trim()) ? '' : askKey(prompt, 40)
  return procs.some(p => (ask ? askKey(p.cmd, 0).includes(ask) : !/\/usage\b/.test(p.cmd) && Math.abs(p.at - startedAt) < 120_000))
}

/** Whether a Gemini transcript's first explicit user request starts with this prompt. */
export function geminiAsked(text: string, prompt: string): boolean {
  const request = askKey(prompt)
  if (!request) return false
  for (const line of text.split('\n')) {
    if (!line.includes('USER_EXPLICIT')) continue
    const row = parseLine<{ source?: string; type?: string; content?: string }>(line)
    if (!row || row.source !== 'USER_EXPLICIT' || row.type !== 'USER_INPUT') continue
    const content = row.content ?? ''
    const user = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/.exec(content)?.[1] ?? content
    return askKey(user).startsWith(request)
  }
  return false
}

/** Token usage of each finished model step of the Gemini run whose user request matches the prompt; null when it does not match. */
export function geminiTranscript(text: string, prompt: string): GeminiStep[] | null {
  const request = askKey(prompt)
  if (!request) return null
  let matched = false
  const steps: GeminiStep[] = []
  for (const line of text.split('\n')) {
    if (!line.includes('USER_EXPLICIT') && !line.includes('"source":"MODEL"')) continue
    const row = parseLine<{ source?: string; type?: string; status?: string; content?: string; model?: string; input_tokens?: number; cache_read_tokens?: number; output_tokens?: number; created_at?: string }>(line)
    if (!row) continue
    if (row.source === 'USER_EXPLICIT' && row.type === 'USER_INPUT' && !matched) {
      const content = row.content ?? ''
      const user = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/.exec(content)?.[1] ?? content
      matched = askKey(user).startsWith(request)
    }
    if (!matched || row.source !== 'MODEL' || row.status !== 'DONE' || !geminiName(row.model ?? '')) continue
    const input = row.input_tokens
    const cached = row.cache_read_tokens
    const output = row.output_tokens
    const at = Date.parse(row.created_at ?? '')
    if (![input, cached, output].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0) || !Number.isFinite(at)) continue
    steps.push({ model: row.model!, input: input!, cached: cached!, output: output!, at })
  }
  return matched && steps.length ? steps : null
}

/** Turns Gemini runs into helper responses for the cost split, priced at API rates. */
export function geminiRunsCount(runs: readonly GeminiRun[]): FileCount {
  const byId = new Map<string, Counted>()
  let first: number | null = null
  let last: number | null = null
  for (const run of runs) {
    for (const [i, step] of run.steps.entries()) {
      const model = step.model.toLowerCase().replace(/-(?:low|medium|high|xhigh|max)$/, '')
      const effort = /-(low|medium|high|xhigh|max)$/i.exec(step.model)?.[1]?.toLowerCase() ?? 'high'
      const usage: FileUsage = { input_tokens: step.input, cache_read_input_tokens: step.cached, output_tokens: step.output }
      const apiUsd = outsideUsd(model, usage)
      byId.set(`gemini:${run.id}:${i}`, {
        model, name: geminiName(model), effort, helper: true, agent: run.id, usd: 0,
        tokens: fileTokens(usage), usage, at: step.at,
        ...(apiUsd === null ? {} : { apiUsd }),
      })
      first = first === null ? step.at : Math.min(first, step.at)
      last = last === null ? step.at : Math.max(last, step.at)
    }
  }
  return { byId, first, last }
}

// ---- Per-response counting of transcript files (cost split and advisor card) ----
/** The fields read from one transcript line when pricing responses. */
type ResponseRow = {
  type?: string
  uuid?: string
  timestamp?: string
  isSidechain?: boolean
  agentId?: unknown
  effort?: unknown
  advisorModel?: unknown
  message?: { id?: string; model?: string; usage?: FileUsage; content?: unknown }
}

/** Number of counters made so far; gives each responseCounter its own fallback keys. */
let counters = 0

/** Substring present in every line that carries token usage. */
export const RESPONSE_MARK = 'cache_read_input_tokens'

/** Substrings that main chat transcript lines worth parsing contain; for big files the caller reads only lines with one of them. */
export const COUNT_MARKS: readonly string[] = [RESPONSE_MARK, 'ultra_effort_', 'advisor_tool']

/** The same for helper transcripts, which also carry the ripple marker of the helper prompt. */
export const HELPER_COUNT_MARKS: readonly string[] = [RESPONSE_MARK, 'ripple:']

/** Parses one JSON line into an object, or null. */
function parseLine<T>(line: string): T | null {
  try {
    const v = JSON.parse(line) as unknown
    return v && typeof v === 'object' ? (v as T) : null
  } catch {
    return null
  }
}

function timeOf(t: unknown): number | null {
  const ms = typeof t === 'string' ? Date.parse(t) : NaN
  return Number.isFinite(ms) ? ms : null
}

type AttachmentRow = {
  type?: unknown
  isSidechain?: unknown
  timestamp?: unknown
  attachment?: { type?: unknown; model?: unknown; toolChange?: unknown } | null
}

/** An ultracode or advisor switch, recorded as an attachment row in the main transcript. */
type MainAttachment = { kind: 'ultracode'; on: boolean; at: number | null } | { kind: 'advisor'; model: string; at: number | null }

/** Reads such a switch from a line, or null. */
function mainAttachment(line: string): MainAttachment | null {
  if (!line.includes('"ultra_effort_') && !line.includes('"advisor_tool"')) return null
  const row = parseLine<AttachmentRow>(line)
  if (row?.type !== 'attachment' || row.isSidechain === true) return null
  const a = row.attachment
  const at = timeOf(row.timestamp)
  if (a?.type === 'ultra_effort_enter' || a?.type === 'ultra_effort_exit') return { kind: 'ultracode', on: a.type === 'ultra_effort_enter', at }
  const model = typeof a?.model === 'string' ? a.model.trim() : ''
  if (a?.type === 'advisor_tool' && model && a.toolChange !== 'remove') return { kind: 'advisor', model, at }
  return null
}

const NO_PARTS: readonly AdvisorPart[] = []
const NO_CALLS: readonly FoundCall[] = []

const nameOf = (model: string) => shortModel(model || DEFAULT_MODEL)

/** Keeps only the usage fields that pricing needs, so cached counts stay small. */
function lean(u: FileUsage): FileUsage {
  const hour = n0(u.cache_creation?.ephemeral_1h_input_tokens)
  const searches = n0(u.server_tool_use?.web_search_requests)
  return {
    input_tokens: n0(u.input_tokens),
    output_tokens: n0(u.output_tokens),
    cache_read_input_tokens: n0(u.cache_read_input_tokens),
    cache_creation_input_tokens: n0(u.cache_creation_input_tokens),
    ...(hour ? { cache_creation: { ephemeral_1h_input_tokens: hour } } : {}),
    ...(searches ? { server_tool_use: { web_search_requests: searches } } : {}),
    ...(u.inference_geo ? { inference_geo: u.inference_geo } : {}),
    ...(u.speed ? { speed: u.speed } : {}),
  }
}

/** Advisor sub-calls listed in a response's usage iterations, each one priced. */
function advisorParts(u: FileUsage): readonly AdvisorPart[] {
  if (!Array.isArray(u.iterations)) return NO_PARTS
  let out: AdvisorPart[] | null = null
  for (const it of u.iterations as unknown[]) {
    if (!it || typeof it !== 'object' || (it as { type?: unknown }).type !== 'advisor_message') continue
    const i = it as FileUsage & { model?: unknown }
    const model = typeof i.model === 'string' ? i.model : ''
    const usage: FileUsage = {
      input_tokens: i.input_tokens,
      output_tokens: i.output_tokens,
      cache_read_input_tokens: i.cache_read_input_tokens,
      cache_creation_input_tokens: i.cache_creation_input_tokens,
      cache_creation: i.cache_creation ?? null,
      inference_geo: u.inference_geo ?? null,
      speed: null,
      server_tool_use: null,
    }
    ;(out ??= []).push({ model: modelKey(model), name: nameOf(model), usage: lean(usage), usd: responseUsd(model, usage), tokens: fileTokens(usage), id: model })
  }
  return out ?? NO_PARTS
}

/** Adds the advisor tool results found in message content to the calls already seen. */
function callsOf(content: unknown, at: number | null, had: readonly FoundCall[] | undefined): readonly FoundCall[] {
  let out = had ?? NO_CALLS
  if (!Array.isArray(content)) return out
  for (const b of content as unknown[]) {
    if (!b || typeof b !== 'object') continue
    const block = b as { type?: unknown; tool_use_id?: unknown; content?: unknown }
    const id = block.tool_use_id
    if (block.type !== 'advisor_tool_result' || typeof id !== 'string' || out.some(c => c.id === id)) continue
    const c = (block.content && typeof block.content === 'object' ? block.content : {}) as { type?: unknown; text?: unknown; error_code?: unknown }
    const call: FoundCall | null =
      c.type === 'advisor_result'
        ? { id, at, kind: 'answer', text: typeof c.text === 'string' ? c.text : '' }
        : c.type === 'advisor_redacted_result'
          ? { id, at, kind: 'redacted', text: '' }
          : c.type === 'advisor_tool_result_error'
            ? { id, at, kind: 'error', text: typeof c.error_code === 'string' ? c.error_code : 'unknown' }
            : null
    if (call) out = [...out, call]
  }
  return out
}

/**
 * Streaming reader of one transcript file that prices each assistant response (keyed by message id).
 * Main chat files also yield ultracode and advisor switches; helper files (helper = true) take the effort
 * from the ripple marker at the start of the helper prompt. end() returns the FileCount.
 */
export function responseCounter(helper = false) {
  const byId = new Map<string, Counted>()
  let first: number | null = null
  let last: number | null = null
  let ultracode: Latest<boolean> | null = null
  let advisorTool: Latest<string> | null = null

  const tag = (counters += 1)
  let loose = 0
  let rippleEffort = ''
  const feed = lineFeed(line => {
    if (helper && !rippleEffort && line.includes('ripple:') && line.includes('"type":"user"')) {
      const user = parseLine<ResponseRow>(line)
      const content = user?.type === 'user' ? user.message?.content : null
      const prompt = typeof content === 'string' ? content : Array.isArray(content) && content[0]?.type === 'text' ? content[0].text : ''
      const mark = typeof prompt === 'string' ? rippleMarker(prompt) : null
      if (mark && (gptName(mark.name) || geminiWorkerName(mark.name))) rippleEffort = mark.effort || 'high'
    }
    if (!line.includes('"type":"assistant"')) {

      const a = helper || !line.includes('"type":"attachment"') ? null : mainAttachment(line)
      if (a?.kind === 'ultracode') ultracode = { value: a.on, at: a.at }
      else if (a) advisorTool = { value: a.model, at: a.at }
      return
    }
    let row: ResponseRow
    try {
      row = JSON.parse(line) as ResponseRow
    } catch {
      return
    }
    const u = row.message?.usage
    const model = row.message?.model ?? ''

    if (row.type !== 'assistant' || !u || model === '<synthetic>') return
    const key = row.message?.id || row.uuid || `#${tag}.${(loose += 1)}`
    const time = Date.parse(row.timestamp ?? '')
    const at = Number.isFinite(time) ? time : null

    const outside = outsideModel(model)
    const side = helper || row.isSidechain === true
    const apiUsd = outside ? outsideUsd(model, u) : null
    byId.set(key, {
      usd: outside ? 0 : responseUsd(model, u),
      ...(apiUsd !== null ? { apiUsd } : {}),
      tokens: fileTokens(u),
      model: outside ? model.trim().toLowerCase() : modelKey(model),
      name: nameOf(model),
      effort: outside && helper ? rippleEffort : (!outside || !side) && typeof row.effort === 'string' ? row.effort : '',
      fast: u.speed === 'fast',
      at,
      helper: helper || row.isSidechain === true,
      agent: typeof row.agentId === 'string' ? row.agentId : '',
      advisorModel: typeof row.advisorModel === 'string' ? row.advisorModel : '',
      usage: lean(u),
      advisors: outside ? NO_PARTS : advisorParts(u),

      calls: callsOf(row.message?.content, at, byId.get(key)?.calls),
    })
    if (at !== null) {
      first ??= at
      last = at
    }
  })
  return {
    push: feed.push,
    end(): FileCount {
      feed.end()
      return { byId, first, last, ultracode, advisorTool }
    },
  }
}

/** All responses of several files, deduplicated by id (a later file wins), with the index of their file. */
function responsesOf(files: Iterable<FileCount>): { p: Counted; file: number }[] {
  const all = new Map<string, { p: Counted; file: number }>()
  let file = 0
  for (const f of files) {
    for (const [id, p] of f.byId) all.set(id, { p, file })
    file += 1
  }
  return [...all.values()]
}

// ---- Cached per-file counts (the caller stores them on disk) ----
/** Format version of a cached count; a cache written with another version is ignored. */
export const COUNT_CACHE_V = 4

/** Cache file name for a helper transcript under "subagents/" (folders joined with "~"), or null for other paths. */
export function countCacheName(path: string): string | null {
  const p = path.replace(/\\/g, '/')
  const at = p.lastIndexOf('/subagents/')
  if (at < 0) return null
  const rel = p.slice(at + '/subagents/'.length)
  if (!/(^|\/)agent-[^/]*\.jsonl$/.test(rel) || rel.split('/').some(part => !part || part === '..')) return null
  return rel.replace(/\//g, '~').replace(/\.jsonl$/, '.json')
}

/** Serialises a file count with the size and modification time of the transcript it came from. */
export function encodeCount(size: number, mtimeMs: number, c: FileCount): string {
  return JSON.stringify({
    v: COUNT_CACHE_V,
    size,
    mtimeMs,
    first: c.first,
    last: c.last,
    byId: [...c.byId],
    ultracode: c.ultracode ?? null,
    advisorTool: c.advisorTool ?? null,

    ...(c.spans ? { spans: c.spans } : {}),
  })
}

/** Valid busy spans from cached JSON, or null. */
function keptSpans(x: unknown): Span[] | null {
  if (!Array.isArray(x)) return null
  const out: Span[] = []
  for (const s of x) {
    if (!Array.isArray(s) || s.length !== 2 || !s.every(t => typeof t === 'number' && Number.isFinite(t))) return null
    out.push([s[0] as number, s[1] as number])
  }
  return out
}

// ---- Earlier transcripts of the same chat, found through the desktop app's session card ----
/** A transcript id (UUID). */
const TRANSCRIPT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Path of the desktop app's session card for this chat, beside the app install, built from environment values
 * the caller reads (host session, account, organization, executable path); null outside the desktop app.
 */
export function chatCardPath(env: { host?: string; account?: string; org?: string; exec?: string }): string | null {
  const clean = (s: string | undefined) => (s ?? '').replace(/[^0-9A-Za-z_-]/g, '')
  const host = clean(env.host)
  const account = clean(env.account)
  const org = clean(env.org)
  const exec = (env.exec ?? '').replace(/\\/g, '/')
  const at = exec.toLowerCase().lastIndexOf('/claude-code/')
  if (!host.startsWith('local_') || !account || !org || at <= 0) return null
  return `${exec.slice(0, at)}/claude-code-sessions/${account}/${org}/${host}.json`
}

/** Candidate session card paths: the one beside the app, then one per "claude*" folder of the app data folder (names listed by the caller). */
export function chatCardPaths(env: { host?: string; account?: string; org?: string; exec?: string }, appData: string | undefined, folders: readonly string[]): string[] {
  const out: string[] = []
  const beside = chatCardPath(env)
  if (beside) out.push(beside)
  const clean = (s: string | undefined) => (s ?? '').replace(/[^0-9A-Za-z_-]/g, '')
  const host = clean(env.host)
  const account = clean(env.account)
  const org = clean(env.org)
  const root = (appData ?? '').replace(/\\/g, '/').replace(/\/+$/, '')
  if (!host.startsWith('local_') || !account || !org || !root) return out
  for (const name of folders.filter(n => /^claude[0-9A-Za-z _.-]*$/i.test(n)).sort()) {
    const path = `${root}/${name}/claude-code-sessions/${account}/${org}/${host}.json`
    if (!out.includes(path)) out.push(path)
  }
  return out
}

/** Ids of the other transcripts of the same chat (earlier sessions and rewind branches) named in a session card; empty when the card is another chat's. */
export function earlierTranscripts(card: unknown, own: string): string[] {
  if (!card || typeof card !== 'object') return []
  const c = card as { cliSessionId?: unknown; priorCliSessionIds?: unknown; rewindEdges?: unknown }
  const edges = (Array.isArray(c.rewindEdges) ? c.rewindEdges : []) as { parent?: unknown; child?: unknown }[]
  if (c.cliSessionId !== own && !edges.some(e => e?.child === own)) return []
  const ids = new Set<string>()
  const add = (v: unknown) => {
    if (typeof v === 'string' && TRANSCRIPT_ID.test(v)) ids.add(v)
  }
  add(c.cliSessionId)
  if (Array.isArray(c.priorCliSessionIds)) c.priorCliSessionIds.forEach(add)
  for (const e of edges) {
    add(e?.parent)
    add(e?.child)
  }
  ids.delete(own)
  return [...ids]
}

/** Chat id a transcript path belongs to, used to group cached counts by chat. */
export function countCacheOwner(path: string): string | null {
  const p = path.replace(/\\/g, '/')
  const at = p.lastIndexOf('/subagents/')
  const seg = at < 0 ? (p.split('/').pop() ?? '').replace(/\.jsonl$/, '') : (p.slice(0, at).split('/').pop() ?? '')
  const owner = seg.replace(/[^0-9A-Za-z-]/g, '')
  return owner || null
}

/** Cache file name for the count of a chat's earlier transcripts. */
export const EARLIER_CACHE_NAME = 'transcript.json'

/** A timed value from cached JSON when its value passes the check, or null. */
function keptLatest<T>(x: unknown, ok: (v: unknown) => v is T): Latest<T> | null {
  if (!x || typeof x !== 'object') return null
  const { value, at } = x as { value?: unknown; at?: unknown }
  return ok(value) ? { value, at: typeof at === 'number' && Number.isFinite(at) ? at : null } : null
}

/** Reads a cached count back; null when it is malformed or when the version, size or modification time do not match. */
export function decodeCount(text: string, size: number, mtimeMs: number): FileCount | null {
  let v: { v?: unknown; size?: unknown; mtimeMs?: unknown; first?: unknown; last?: unknown; byId?: unknown; ultracode?: unknown; advisorTool?: unknown; spans?: unknown }
  try {
    v = JSON.parse(text) as typeof v
  } catch {
    return null
  }
  if (!v || typeof v !== 'object' || v.v !== COUNT_CACHE_V || v.size !== size || v.mtimeMs !== mtimeMs || !Array.isArray(v.byId)) return null
  const time = (t: unknown) => (typeof t === 'number' && Number.isFinite(t) ? t : null)
  const byId = new Map<string, Counted>()
  for (const entry of v.byId as unknown[]) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string') return null
    const c = entry[1] as Partial<Counted> | null
    if (!c || typeof c !== 'object' || typeof c.usd !== 'number' || typeof c.tokens !== 'number') return null
    byId.set(entry[0], c as Counted)
  }
  const spans = v.spans === undefined ? null : keptSpans(v.spans)
  if (v.spans !== undefined && !spans) return null
  return {
    byId,
    first: time(v.first),
    last: time(v.last),
    ultracode: keptLatest(v.ultracode, (x): x is boolean => typeof x === 'boolean'),
    advisorTool: keptLatest(v.advisorTool, (x): x is string => typeof x === 'string' && x !== ''),
    ...(spans ? { spans } : {}),
  }
}

/** API-price cost of a GPT/Gemini response, priced again with the current table when possible. */
const apiCost = (p: Counted) => p.usage && outsideModel(p.model ?? '') ? outsideUsd(p.model ?? '', p.usage) : p.apiUsd ?? null

/** Total USD and tokens of a chat across its files, advisor sub-calls and GPT/Gemini API costs included. */
export function chatTotals(files: Iterable<FileCount>): Priced {
  let usd = 0
  let tokens = 0
  for (const { p } of responsesOf(files)) {
    usd += p.usd + (apiCost(p) ?? 0)
    tokens += p.tokens
    for (const a of p.advisors ?? NO_PARTS) {
      usd += a.usd
      tokens += a.tokens
    }
  }
  return { usd, tokens }
}

/** Last part of a path. */
const base = (p: string) => p.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? p

// ---- Pane behaviour ----
/**
 * Whether a prompt from the user opens the pane: the first prompt unless the user closed the pane by hand,
 * or any prompt while the pane waits on something or when the prompt asks for helpers.
 */
export const opensOnPrompt = (s: { intro: boolean; closedByHand: boolean; waiting: boolean; asks: boolean }) =>
  (!s.intro && !s.closedByHand) || s.waiting || s.asks

/** Whether a $.session.compact error says a turn is running, so the compact has to wait. */
export const turnRunning = (message: string) => /\$\.session\.compact: a turn is running\b/.test(message)

// ---- Context window rail ----
/** Token count at which auto-compact fires, or null when it is off or unknown. */
function compactAt(b: SessionContextBreakdown): number | null {
  const window = b.rawMaxTokens > 0 ? b.rawMaxTokens : b.maxTokens
  if (!(window > 0) || b.isAutoCompactEnabled === false) return null
  const t = b.autoCompactThreshold
  if (typeof t === 'number' && t > 0 && t < window) return t
  const buffer = b.categories.find(c => c.kind === 'buffer')?.tokens ?? 0
  return buffer > 0 && buffer < window ? window - buffer : null
}

/** Context section data from the app's breakdown: sorted rows, used and window sizes, room before auto-compact, MCP tools and memory files. */
function contextOf(b: SessionContextBreakdown): RailContext | null {
  const window = b.maxTokens > 0 ? b.maxTokens : b.rawMaxTokens
  if (!(window > 0) || !Array.isArray(b.categories)) return null

  const bySize = (r: RailRow) => (r.kind === 'used' && !SINCE.test(r.name) ? r.tokens : -1)
  const rows: RailRow[] = b.categories
    .map((c, i) => ({ i, row: { name: c.name, kind: c.isDeferred ? 'deferred' : c.kind, tokens: c.tokens, color: c.color } as RailRow }))
    .sort((a, z) => (ORDER[a.row.kind] ?? 0) - (ORDER[z.row.kind] ?? 0) || bySize(z.row) - bySize(a.row) || a.i - z.i)
    .map(x => x.row)
  const mcpTools = Array.isArray(b.mcpTools) ? b.mcpTools : []
  const files = Array.isArray(b.memoryFiles) ? b.memoryFiles : []
  const percent = Number.isFinite(b.percentage) ? Math.round(b.percentage) : Math.round((b.totalTokens / window) * 100)
  const at = compactAt(b)

  const inWindow = rows.filter(r => r.kind === 'used').reduce((n, r) => n + r.tokens, 0)
  const used = rows.some(r => r.kind === 'free') ? inWindow : b.totalTokens
  return {
    used,
    window,
    percent,

    until: at === null ? null : Math.max(0, at - used),
    rows,
    mcp: mcpTools.length
      ? {
          count: mcpTools.length,
          names: mcpTools.slice(0, LIST_MAX).map(t => {
            const { server, name } = splitTool(t.name)
            return { name: name || t.name, from: server ? connectorName(server, name) : '' }
          }),
        }
      : null,
    memory: files.length ? files.map(f => ({ name: base(f.path), from: f.type })) : null,
  }
}

/** One connector label per MCP server found in tool names, sorted; a repeated label gets a number ("Slack 2"). */
export function connectorsOf(names: readonly string[]): RailConnector[] {
  const byServer = new Map<string, string>()
  const seen = new Set<string>()
  for (const full of names) {
    if (!full.startsWith('mcp__') || seen.has(full)) continue
    seen.add(full)
    const { server, name } = splitTool(full)
    if (!server) continue
    const label = connectorName(server, name)
    const had = byServer.get(server)

    if (had === undefined || (had === OTHER && label !== OTHER)) byServer.set(server, label)
  }
  const sorted = [...byServer.values()].sort((a, z) => a.localeCompare(z, 'en', { sensitivity: 'base' }))

  const count = new Map<string, number>()
  return sorted.map(name => {
    const n = (count.get(name) ?? 0) + 1
    count.set(name, n)
    return { name: n === 1 ? name : `${name} ${n}` }
  })
}

/** Rail data (context and connectors) from the breakdown and the session's tool names; null when there is nothing to show. */
export function buildRail(breakdown: SessionContextBreakdown | undefined, toolNames: readonly string[], at: number): Rail | null {
  const connectors = connectorsOf([...toolNames, ...(breakdown && Array.isArray(breakdown.mcpTools) ? breakdown.mcpTools.map(t => t.name) : [])])
  const context = breakdown ? contextOf(breakdown) : null
  return context || connectors.length ? { at, context, connectors } : null
}

// ---- Text formatting ----
const trim = (s: string) => s.replace(/\.0$/, '')

/** Token count as "950", "12.5k" or "1.2M". */
export function kText(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0'
  if (n < 1000) return String(Math.round(n))
  if (n < 1_000_000) return `${trim((n / 1000).toFixed(1))}k`
  return `${trim((n / 1_000_000).toFixed(1))}M`
}

/** Share of the window as a percentage with one decimal. */
export const pctText = (tokens: number, window: number) => `${((Math.max(0, tokens) / window) * 100).toFixed(1)}%`

const SOON_TOKENS = 30_000

/** "N until auto-compact", rounded down to two significant digits, or "Auto-compacts soon" under 30k tokens. */
export function untilText(n: number): string {
  if (n < SOON_TOKENS) return 'Auto-compacts soon'
  const whole = Math.floor(n)
  const p = 10 ** (String(whole).length - 2)
  return `${kText(Math.floor(whole / p) * p)} until auto-compact`
}

/** "just now", "5 minutes ago", "2 hours ago" or "3 days ago". */
export function ageText(minutes: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'} ago`
  if (minutes < 1) return 'just now'
  if (minutes < 60) return unit(minutes, 'minute')
  if (minutes < 24 * 60) return unit(Math.round(minutes / 60), 'hour')
  return unit(Math.round(minutes / (24 * 60)), 'day')
}

/** Whole minutes of an age in ms: 0 under a minute, else at least 1. */
export const ageMinutes = (ms: number) => (ms < 60_000 ? 0 : Math.max(1, Math.round(ms / 60_000)))

/** Shortens text to max characters by cutting out the middle ("start...end"). */
export function middleCut(text: string, max: number): string {
  if (max <= 0) return ''
  if (text.length <= max) return text
  if (max < 6) return text.slice(0, max)
  const keep = max - 3
  const head = Math.ceil(keep * 0.6)
  return `${text.slice(0, head)}...${text.slice(text.length - (keep - head))}`
}

/** Folder name and its parent folder, with the home folder shown as "~". */
export function folderParts(cwd: string, home: string): { name: string; dir: string } {
  const sep = cwd.includes('\\') ? '\\' : '/'
  const parts = cwd.replace(/\\/g, '/').replace(/\/+$/, '').split('/')
  const name = parts.pop() || '/'
  const dir = parts.join('/')
  const h = home.replace(/\\/g, '/').replace(/\/+$/, '')

  const drive = /^[a-z]:/i.test(dir)
  const same = (a: string, b: string) => (drive ? a.toLowerCase() === b.toLowerCase() : a === b)
  let shown = dir
  if (h && dir.length >= h.length && same(dir.slice(0, h.length), h) && (dir.length === h.length || dir[h.length] === '/')) shown = `~${dir.slice(h.length)}`
  return { name, dir: shown.replace(/\//g, sep) }
}

// ---- Colours and SVG drawing (every image is returned as an SVG string) ----
const BLUE = '#338CED'
const ORANGE = '#E76624'
const TEAL = '#00A888'
const GREY = '#959595'
const AMBER = '#D28E05'

const GREY_DARK = 'rgba(128,128,128,0.67)'
/** Colour of an empty track. */
export const TRACK_GREY = 'rgba(128,128,128,0.175)'

const DIM = '#9C9C9C'

/** Colours given to the largest context rows, in order. */
const SERIES = [BLUE, ORANGE, TEAL, AMBER, '#D55181', '#008300', '#9085E9', '#E66767']
/** Most slices the bar shows; smaller rows share grey. */
const SLICES_MAX = 6

/** Colour picker for context rows: series colours for the largest used rows, grey for the rest, track grey for free space. */
export function railColours(rows: readonly RailRow[]): (row: RailRow) => string {
  const used = rows.filter(r => r.kind === 'used' && !SINCE.test(r.name))
  const extra = +rows.some(r => r.kind === 'buffer') + +rows.some(r => SINCE.test(r.name) && r.tokens > 0)
  const own = used.length + extra > SLICES_MAX ? SLICES_MAX - 1 - extra : used.length
  const byRow = new Map(used.map((r, i): [RailRow, string] => [r, i < own ? (SERIES[i] ?? GREY_DARK) : GREY]))
  return row => byRow.get(row) ?? (row.kind === 'used' ? GREY : row.kind === 'free' ? TRACK_GREY : GREY_DARK)
}

/** One stacked bar segment: a fraction of the window and its colour. */
export type Seg = { frac: number; color: string }

/** Turns fractions into whole-pixel ranges over a width. */
export function spans(segs: readonly Seg[], total: number): { from: number; to: number; color: string }[] {
  const out: { from: number; to: number; color: string }[] = []
  let cum = 0
  for (const s of segs) {
    const from = Math.round(Math.min(1, cum) * total)
    cum += Math.max(0, s.frac)
    const to = Math.round(Math.min(1, cum) * total)
    if (to > from) out.push({ from, to, color: s.color })
  }
  return out
}

/** Bar segments for used and buffer rows; neighbours of the same colour merge, except the "Since last update" row. */
export function barSegs(rows: readonly RailRow[], window: number, colorOf: (r: RailRow) => string): Seg[] {

  const out: (Seg & { since: boolean })[] = []
  for (const r of rows) {
    if (r.kind !== 'used' && r.kind !== 'buffer') continue
    const color = colorOf(r)
    const since = SINCE.test(r.name)
    const last = out[out.length - 1]
    if (last && last.color === color && !last.since && !since) last.frac += r.tokens / window
    else out.push({ frac: r.tokens / window, color, since })
  }
  return out.map(({ frac, color }) => ({ frac, color }))
}

const XMLNS = 'xmlns="http://www.w3.org/2000/svg"'

/** Width the bar SVG declares; it is drawn at its real width and stretched to fit (preserveAspectRatio none). */
const BAR_MARKUP_W = 2000
/** Generated SVG strings by key, so an identical image is built once. */
const cache = new Map<string, string>()

function memo(key: string, make: () => string): string {
  const hit = cache.get(key)
  if (hit) return hit
  const svg = make()
  cache.set(key, svg)
  return svg
}

/** The context bar: a rounded track with coloured segments. */
export function barSvg(w: number, high: number, segs: readonly Seg[]): string {
  const rects = spans(segs, w)
    .map(s => {
      const width = s.to - s.from

      return `<rect x="${s.from}" width="${width > 2 ? width - 0.8 : width}" height="${high}" fill="${s.color}"/>`
    })
    .join('')
  return memo(
    `bar|${w}|${high}|${rects}`,
    () =>
      `<svg ${XMLNS} width="${BAR_MARKUP_W}" height="${high}" viewBox="0 0 ${w} ${high}" preserveAspectRatio="none"><defs><clipPath id="c"><rect width="${w}" height="${high}" rx="${high / 2}"/></clipPath></defs>` +
      `<g clip-path="url(#c)"><rect width="${w}" height="${high}" fill="${TRACK_GREY}"/>${rects}</g></svg>`,
  )
}

/** A transparent spacer of the given height. */
export function spaceSvg(px: number): string {
  return `<svg ${XMLNS} width="8" height="${px}" viewBox="0 0 8 ${px}"><rect width="8" height="${px}" fill="#000" fill-opacity="0"/></svg>`
}

/** Small inline icons used in the pane rows. */
export const DASH_SVG = `<svg ${XMLNS} width="14" height="4" viewBox="0 0 14 4"><rect y="1.6" width="14" height="0.8" fill="${DIM}"/></svg>`

export const chevronSvg = (open: boolean) =>
  `<svg ${XMLNS} width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="${DIM}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="${open ? 'M2 3.75 5 6.75 8 3.75' : 'M3.75 2 6.75 5 3.75 8'}"/></svg>`

export const swatchSvg = (color: string) => memo(`sw|${color}`, () => `<svg ${XMLNS} width="10" height="10" viewBox="0 0 10 10"><rect width="10" height="10" rx="2.5" fill="${color}"/></svg>`)

const LINE = 'fill="none" stroke="#8a8a8a" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"'
export const LAPTOP_SVG = `<svg ${XMLNS} width="16" height="16" viewBox="0 0 16 16" ${LINE}><rect x="3" y="3.5" width="10" height="7" rx="1.2"/><path d="M1.5 12.5h13"/></svg>`
export const FOLDER_SVG = `<svg ${XMLNS} width="16" height="16" viewBox="0 0 16 16" ${LINE}><path d="M2 4.5a1 1 0 0 1 1-1h3.2l1.5 1.5H13a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/></svg>`

export const CODE_SVG = `<svg ${XMLNS} width="16" height="16" viewBox="0 0 16 16" ${LINE}><path d="M5 4.5 1.5 8 5 11.5M11 4.5 14.5 8 11 11.5M9.2 3 6.8 13"/></svg>`
export const PAGE_SVG = `<svg ${XMLNS} width="16" height="16" viewBox="0 0 16 16" ${LINE}><path d="M4 2h5l3.5 3.5V14H4z"/><path d="M9 2v3.5h3.5"/></svg>`

export const MANAGER_SVG = `<svg ${XMLNS} width="16" height="16" viewBox="0 0 16 16" ${LINE}><path d="M2 3.5h1.4M6.6 3.5H14M2 8h6.9M12.1 8H14M2 12.5h2.9M8.1 12.5H14"/><circle cx="5" cy="3.5" r="1.6"/><circle cx="10.5" cy="8" r="1.6"/><circle cx="6.5" cy="12.5" r="1.6"/></svg>`
/** File extensions shown with the code icon. */
const CODE_EXT = /\.(py|ts|tsx|js|jsx|mjs|cjs|json|css|scss|html?|sh|ps1|bat|cmd|go|rs|java|kt|c|cc|cpp|h|hpp|cs|rb|php|swift|sql|ya?ml|toml|xml|lua)$/i
export const isCode = (name: string) => CODE_EXT.test(name)

// ---- Usage rings ----
const RING_BLUE = '#257DE0'
const RING_TRACK = 'rgba(128,128,128,0.44)'

/** Percent used at which a ring turns amber, then red. */
export const RING_WARN_AT = 75
export const RING_DANGER_AT = 90
export const RING_WARN = '#FFBF14'
export const RING_DANGER = '#D03B3B'
/** Ring colour for a percentage used: blue, amber from 75, red from 90. */
/**
 * Head of the folded usage card: the 5h and weekly use ("5h 21% · Weekly 41%"), a window past its reset at 0% as
 * the open card shows it, and whether one of them is at the danger mark.
 */
export function usageSummary(lines: readonly { id: string; pct: number | null; past: boolean }[]): { text: string; warn: boolean } {
  const parts: string[] = []
  let warn = false
  for (const [id, name] of [['five_hour', '5h'], ['seven_day', 'Weekly']] as const) {
    const l = lines.find(x => x.id === id)
    const pct = !l ? null : l.past ? 0 : l.pct
    if (pct === null) continue
    parts.push(`${name} ${pct}%`)
    if (pct >= RING_DANGER_AT) warn = true
  }
  return { text: parts.join(' · '), warn }
}

export const ringColour = (p: number) => (p >= RING_DANGER_AT ? RING_DANGER : p >= RING_WARN_AT ? RING_WARN : RING_BLUE)

/** A ring of px pixels filled to the given percent. */
export function ringSvg(px: number, percent: number): string {
  const p = Math.max(0, Math.min(100, Math.round(percent)))
  return memo(`ring|${px}|${p}`, () => {
    const sw = px / 7
    const r = (px - sw) / 2
    const c = px / 2
    const len = 2 * Math.PI * r
    const on = ((p / 100) * len).toFixed(2)
    const arc = p > 0 ? `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${ringColour(p)}" stroke-width="${sw}" stroke-dasharray="${on} ${len.toFixed(2)}" transform="rotate(-90 ${c} ${c})"/>` : ''
    return `<svg ${XMLNS} width="${px}" height="${px}" viewBox="0 0 ${px} ${px}"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${RING_TRACK}" stroke-width="${sw}"/>${arc}</svg>`
  })
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Label under a usage ring: the longest variant that fits, from "5h session · resets at 3:00 PM" down to "5h". */
export function quotaLabel(kind: 'five_hour' | 'seven_day' | 'fable', resetsAt: number, past: boolean, fits: (s: string) => boolean): string {
  const r = resetParts(resetsAt)
  const verb = past ? 'reset' : 'resets'

  const week = kind === 'fable' ? 'Fable' : 'Weekly'
  const options =
    kind === 'five_hour'
      ? r
        ? [`5h session · ${verb} at ${r.time}`, `5h · ${verb} ${r.time}`, `5h · ${r.time}`, '5h session', '5h']
        : ['5h session', '5h']
      : r
        ? [`${week} · ${verb} ${r.day} ${r.time}`, `${week} · ${r.day} ${r.time}`, `${week} · ${r.day}`, week]
        : [week]
  return options.find(fits) ?? options[options.length - 1] ?? ''
}

// ---- Polling the plan's usage limits ----
/** Normal wait between polls of the usage limits, and the longest wait after failures. */
export const POLL_EVERY_MS = 60_000
export const POLL_SLOW_MS = 15 * 60_000

/** Wait before the next poll: doubles after each failure, up to POLL_SLOW_MS. */
export const pollWait = (fails: number) => Math.min(POLL_SLOW_MS, POLL_EVERY_MS * 2 ** Math.min(Math.max(0, fails), 4))

/** Which limit a window label names: the 5-hour one, or the weekly one (the "all models" weekly, or the only weekly). */
export function pollKind(label: string, weeklies: number): 'five_hour' | 'seven_day' | null {
  if (/\b(5|five)[\s-]?hour/i.test(label)) return 'five_hour'
  if (!/week/i.test(label)) return null

  return /all models/i.test(label) || weeklies === 1 ? 'seven_day' : null
}

/** Rate limits from the answer of the app's usage tool ({ plan: { status: "ok", windows } }); null when it is unusable. */
export function polledLimits(answer: unknown): SessionRateLimit[] | null {
  const plan = answer && typeof answer === 'object' ? (answer as { plan?: unknown }).plan : undefined
  if (!plan || typeof plan !== 'object' || (plan as { status?: unknown }).status !== 'ok') return null
  const windows = (plan as { windows?: unknown }).windows
  if (!Array.isArray(windows)) return null
  type Row = { label: string; percentUsed: number; resetsAt?: unknown }
  const rows = windows.filter(
    (w): w is Row => !!w && typeof w === 'object' && typeof (w as Row).label === 'string' && typeof (w as Row).percentUsed === 'number' && Number.isFinite((w as Row).percentUsed),
  )
  const weeklies = rows.filter(w => /week/i.test(w.label)).length
  const out: SessionRateLimit[] = []
  for (const w of rows) {
    const kind = pollKind(w.label, weeklies)
    if (!kind || out.some(l => l.kind === kind)) continue
    const ms = typeof w.resetsAt === 'string' ? Date.parse(w.resetsAt) : NaN
    const limit: SessionRateLimit = { kind, percentUsed: Math.max(0, w.percentUsed) }
    if (Number.isFinite(ms)) limit.resetsAt = new Date(Math.round(ms / 1000) * 1000).toISOString()
    out.push(limit)
  }
  return out.length ? out : null
}

/** Text blocks of an MCP tool result, joined. */
function answerText(result: { content?: unknown }): string {
  const blocks: unknown[] = Array.isArray(result.content) ? result.content : []
  return blocks.map(b => (b && typeof b === 'object' && (b as { type?: unknown }).type === 'text' ? String((b as { text?: unknown }).text ?? '') : '')).join('')
}

/** JSON.parse, falling back to the outermost {...} found in the text. */
function parseLoose(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    const from = text.indexOf('{')
    const to = text.lastIndexOf('}')
    if (from < 0 || to <= from) return undefined
    try {
      return JSON.parse(text.slice(from, to + 1))
    } catch {
      return undefined
    }
  }
}

/** Candidate JSON answers in an MCP tool result: structured content, its result/data/usage fields, and JSON found in the text. */
export function answersOf(result: { content?: unknown; structuredContent?: unknown }): unknown[] {
  const out: unknown[] = []
  const s = result.structuredContent
  if (s && typeof s === 'object') {
    out.push(s)
    for (const key of ['result', 'data', 'usage']) {
      const inner = (s as Record<string, unknown>)[key]
      if (inner && typeof inner === 'object') out.push(inner)
    }
  }
  const parsed = parseLoose(answerText(result))
  if (parsed !== undefined) out.push(parsed)
  return out
}

/** Short description of a tool result, for the log. */
export function answerSketch(result: { content?: unknown; structuredContent?: unknown }): string {
  const s = result.structuredContent
  const keys = s && typeof s === 'object' ? `structured keys ${Object.keys(s).slice(0, 8).join(',') || 'none'}` : 'no structured result'
  const text = answerText(result).replace(/\s+/g, ' ').slice(0, 160)
  return `${keys}; text "${text}"`
}

/** Weekday and clock time of a reset, or null. */
export function resetParts(resetsAt: number): { day: string; time: string } | null {
  const d = resetsAt ? new Date(resetsAt) : null
  if (!d || !Number.isFinite(d.getTime())) return null
  return { day: DAYS[d.getDay()] ?? '', time: clockText(d) }
}

// ---- Text width estimates for SVG rows ----
/** Pixel width of one text column. */
export const COL_PX = 8
/** Approximate pixel widths of the characters used in ring labels; other characters count as 8. */
const CHAR_PX: Record<string, number> = {
  ' ': 3.83, ':': 3.04, '·': 3.04, '%': 11.46, '0': 7.55, '1': 7.55, '2': 7.55, '3': 7.55, '4': 7.55, '5': 7.55, '6': 7.55, '7': 7.55, '8': 7.55, '9': 7.55,
  A: 9.03, F: 6.84, M: 12.57, P: 7.84, S: 7.44, T: 7.33, W: 13.08,
  a: 7.12, d: 8.24, e: 7.32, h: 7.92, i: 3.39, k: 6.96, l: 3.39, n: 7.92, o: 8.2, r: 4.87, s: 5.94, t: 4.74, u: 7.92, y: 6.77,
}

/** Estimated pixel width of a text. */
export const textPx = (s: string) => [...s].reduce((n, ch) => n + (CHAR_PX[ch] ?? 8), 0)

/** Joins parts with " · " on as few rows as fit. */
export function packParts(parts: string[], fits: (s: string) => boolean): string[] {
  const rows: string[] = []
  for (const p of parts) {
    const last = rows[rows.length - 1]
    if (last !== undefined && fits(`${last} · ${p}`)) rows[rows.length - 1] = `${last} · ${p}`
    else rows.push(p)
  }
  return rows
}

// ---- GPT, Gemini and Claude API helper names ----
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1).toLowerCase()

/** Display name of a GPT model id ("gpt-5-1-codex" gives "GPT-5.1 Codex"), or "". */
export function gptName(s: string): string {
  const m = /^gpt-(\d{1,2})(?:[-.](\d{1,2}))?-([a-z]+)(?:-[0-9a-f]{8})?(?:@\w+)?$/i.exec(s.trim())
  return m ? `GPT-${m[1]}${m[2] ? `.${m[2]}` : ''} ${cap(m[3]!)}` : ''
}

/** Display name of a Gemini model id ("gemini-3-pro-high" gives "Gemini 3 Pro"), or "". */
export function geminiName(s: string): string {
  const m = /^gemini-(\d{1,2}(?:\.\d{1,2})?)-([a-z]+)(?:-(?:low|medium|high|xhigh|max))?(?:-[0-9a-f]{8})?$/i.exec(s.trim())
  if (m) return `Gemini ${m[1]} ${cap(m[2]!)}`

  const o = /^gemini-pro-orchestrator(?:-(?!(?:low|medium|high|xhigh|max)$)([a-z]+))?(?:-(?:low|medium|high|xhigh|max))?$/i.exec(s.trim())
  return o ? `Orchestrator ${cap(o[1] ?? 'carbon')}` : ''
}

/** Display name from a Gemini helper type such as "gemini-3-pro", or "". */
export function geminiWorkerName(name: string): string {
  const s = name.trim().replace(/@\w+$/, '')
  const m = /^gemini-(\d{1,2})(?:[-.](\d{1,2}))?-([a-z]+)(?:-[a-z0-9-]+)?$/i.exec(s)
  if (m) return `Gemini ${m[1]}${m[2] ? `.${m[2]}` : ''} ${cap(m[3]!)}`
  return /^gemini-pro-orchestrator(?:-[a-z]+)?$/i.test(s) ? geminiName(s) : ''
}

/** Whether a model id is a GPT or Gemini model (never priced as Claude). */
export const outsideModel = (model: string) => !!(gptName(model) || geminiName(model)) || /^gemini-/i.test(model.trim())

/** Reads the "[[ripple: name@effort]]" marker that starts a helper prompt and sends the helper to another model, or null. */
export function rippleMarker(prompt: string): { name: string; effort: string } | null {
  const m = /^[ \t]*\[\[\s*ripple:\s*([\w.:-]+)(?:@(\w+))?\s*\]\]/i.exec(prompt)
  return m ? { name: m[1]!, effort: (m[2] ?? '').toLowerCase() } : null
}

/** Model, effort and type label of a helper whose ripple marker names a GPT model, or null. */
export function gptHelper(prompt: string): { model: string; effort: string; type: string } | null {
  const mark = rippleMarker(prompt)
  const model = mark ? gptName(mark.name) : ''
  return model ? { model, effort: mark!.effort || 'high', type: 'ChatGPT' } : null
}

/** Type label of Gemini helpers that run through the Antigravity ACP bridge. */
export const GEMINI_ACP_TYPE = 'Antigravity ACP'

/** Model, effort and type label of a helper whose ripple marker names a Gemini model, or null. */
export function geminiHelper(prompt: string): { model: string; effort: string; type: string } | null {
  const mark = rippleMarker(prompt)
  const model = mark ? geminiWorkerName(mark.name) : ''
  return model ? { model, effort: mark!.effort || 'high', type: GEMINI_ACP_TYPE } : null
}

/** A helper that runs Claude on an API key, recognised from the ripple marker or the subagent type ("claude-api:..." or "...-claude-api"), or null. */
export function apiHelper(prompt: string, subagentType = ''): { model: string; effort: string; type: string } | null {
  const mark = rippleMarker(prompt)
  for (const name of [mark?.name ?? '', subagentType.trim()]) {

    const m = /^claude-api(?:[-:_]+(.*))?$/i.exec(name) ?? /^(claude-.+)-claude-api$/i.exec(name)
    if (!m) continue
    const rest = (m[1] ?? '').trim()
    const model = rest ? shortModel(/claude/i.test(rest) ? rest : `claude-${rest}`) : ''
    return { model, effort: mark?.effort ?? '', type: 'Claude API' }
  }
  return null
}

/** Removes a leading "Model·effort · " tag from a helper description. */
export function dropModelTag(description: string): string {

  const rest = description.replace(/^\(?[A-Za-z][\w.-]*\)?(?:·[^·\s]+)*·(?:minimal|none|low|medium|high|xhigh|max) · /i, '')
  return rest.trim() ? rest : description
}

// ---- Gemini CLI (agy) and Opera CLI calls ----
/** Parses "startMs|command line" rows of a process listing (the caller runs the listing). */
export function agyProcessList(stdout: string): { at: number; cmd: string }[] {
  const out: { at: number; cmd: string }[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const bar = line.indexOf('|')
    const at = Number(line.slice(0, bar))
    if (bar > 0 && Number.isFinite(at)) out.push({ at, cmd: line.slice(bar + 1) })
  }
  return out
}

/** Seconds in a ps elapsed time ("[[dd-]hh:]mm:ss"), or NaN. */
function elapsedSeconds(text: string): number {
  const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(text)
  if (!m) return NaN
  return ((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3])) * 60 + Number(m[4])
}

/**
 * The agy processes in a Linux process listing ("ps -C agy -ww -o etime= -o comm= -o args=", run by the caller):
 * elapsed time, program name, command line. Each gets its start time from its elapsed time; a row whose
 * program is not agy is left out.
 */
export function psAgyList(stdout: string, now: number): { at: number; cmd: string }[] {
  const out: { at: number; cmd: string }[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^\s*(\S+)\s+(\S+)\s+(\S.*?)\s*$/.exec(line)
    if (!m) continue
    const seconds = elapsedSeconds(m[1]!)
    if (Number.isFinite(seconds) && /^agy(?:\.exe)?$/i.test(m[2]!.split('/').pop() ?? '')) out.push({ at: now - seconds * 1000, cmd: m[3]! })
  }
  return out
}

/** Where to look for the agy program: its Windows install folder; elsewhere each folder of PATH, then the snap folder and ~/.local/bin. */
export function agyPlaces(home: string, path: string | undefined, windows: boolean): string[] {
  if (windows) return [`${home}/AppData/Local/agy/bin/agy.exe`]
  const dirs = [...(path ?? '').split(':'), '/snap/bin', home ? `${home}/.local/bin` : '']
  const out: string[] = []
  for (const d of dirs) {
    const dir = d.replace(/\/+$/, '')
    if (dir.startsWith('/') && !out.includes(`${dir}/agy`)) out.push(`${dir}/agy`)
  }
  return out
}

/** Folders agy may keep its logs and runs in: ~/.gemini/antigravity-cli and, outside Windows, the home a Linux snap install gives it. */
export function agyDataPlaces(home: string, windows: boolean): string[] {
  const own = `${home}/.gemini/antigravity-cli`
  return windows ? [own] : [own, `${home}/snap/antigravity-cli/common/.gemini/antigravity-cli`]
}

/** Model used when an agy call names none. */
const GEMINI_DEFAULT = 'gemini-4-neon-high'

/** Model, effort and prompt of an "agy -p" call in a shell command (quoted, here-string or $variable prompt), or null. */
export function geminiCall(command: string): { model: string; effort: string; prompt: string } | null {
  const c = command.replace(/\s+/g, ' ')
  const at = /(?:^|[\s&'"\\/(])agy(?:\.exe)?['"]?(?=\s)/i.exec(c)
  if (!at) return null
  const rest = c.slice(at.index + at[0].length)

  const p = /\s(?:-p|--print|--prompt)(?:\s+|=)(?:@'\s?([\s\S]*?)\s?'@|@"\s?([\s\S]*?)\s?"@|"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|(\S+))?/.exec(rest)
  if (!p) return null
  const id = (/\s--model(?:\s+|=)['"]?([\w.-]+)/i.exec(rest)?.[1] ?? GEMINI_DEFAULT).toLowerCase()
  const effort = (/\s--effort(?:\s+|=)['"]?(low|medium|high|xhigh|max)/i.exec(rest)?.[1] ?? /-(low|medium|high|xhigh|max)$/.exec(id)?.[1] ?? 'high').toLowerCase()
  let prompt = (p[1] ?? p[2] ?? p[3] ?? p[4] ?? p[5] ?? '').trim()

  const v = /^\$(\w+)$/.exec(prompt)
  if (v) {
    const set = new RegExp(`\\$${v[1]}\\s*=\\s*(?:@'\\s?([\\s\\S]*?)\\s?'@|@"\\s?([\\s\\S]*?)\\s?"@|"((?:[^"\\\\]|\\\\.)*)"|'((?:[^']|'')*)')`, 'i').exec(c)
    if (set) prompt = (set[1] ?? set[2] ?? set[3] ?? set[4] ?? '').trim()
  }
  return { model: geminiName(id) || id, effort, prompt }
}

/** Kind, research mode and prompt of an opera-browser-cli opera_research or opera_chat call in a shell command, or null. */
export function operaCall(command: string): { kind: 'research' | 'chat'; mode: string; prompt: string } | null {
  const c = command.replace(/\s+/g, ' ')
  const at = /(?:^|[\s&'"\\/(;|])opera-browser-cli(?:\.cmd|\.ps1|\.exe)?['"]?\s+(?:--?\S+\s+)*(opera_research|opera_chat)(?=\s|$)/i.exec(c)
  if (!at) return null
  const kind = at[1]!.toLowerCase() === 'opera_chat' ? 'chat' : 'research'
  const rest = c.slice(at.index + at[0].length).trim()
  const arg = /^(?:@'\s?([\s\S]*?)\s?'@|@"\s?([\s\S]*?)\s?"@|"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|(?!--)(\S+))/.exec(rest)
  let prompt = (arg?.[1] ?? arg?.[2] ?? arg?.[3] ?? arg?.[4] ?? arg?.[5] ?? '').trim()

  const v = /^\$(\w+)$/.exec(prompt)
  if (v) {
    const set = new RegExp(`\\$${v[1]}\\s*=\\s*(?:@'\\s?([\\s\\S]*?)\\s?'@|@"\\s?([\\s\\S]*?)\\s?"@|"((?:[^"\\\\]|\\\\.)*)"|'((?:[^']|'')*)')`, 'i').exec(c)
    if (set) prompt = (set[1] ?? set[2] ?? set[3] ?? set[4] ?? '').trim()
  }
  const mode = kind === 'research' ? (/\s--researchType(?:\s+|=)['"]?(one-minute|deep|local)\b/i.exec(rest)?.[1] ?? '').toLowerCase() : ''
  return { kind, mode, prompt }
}

/** "agy -p" calls made through Bash or PowerShell tool calls in a transcript text, oldest first. */
export function pastGeminiCalls(text: string): { id: string; prompt: string; at: number }[] {
  const out: { id: string; prompt: string; at: number }[] = []
  const seen = new Set<string>()
  for (const line of text.split('\n')) {
    if (!line.includes('agy') || !line.includes('tool_use')) continue
    const row = parseLine<{ timestamp?: string; message?: { content?: unknown } }>(line)
    const at = Date.parse(row?.timestamp ?? '')
    const content = row?.message?.content
    if (!Number.isFinite(at) || !Array.isArray(content)) continue
    for (const b of content as { type?: string; id?: string; name?: string; input?: { command?: unknown } }[]) {
      if (b?.type !== 'tool_use' || (b.name !== 'Bash' && b.name !== 'PowerShell') || typeof b.input?.command !== 'string') continue
      const id = b.id ?? `${at}`
      if (seen.has(id)) continue
      const call = geminiCall(b.input.command)
      if (!call || !call.prompt) continue
      seen.add(id)
      out.push({ id, prompt: call.prompt, at })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

/** Progress of a Gemini run from its transcript: tool calls so far, the last tool name, and whether the latest step called no tool. */
export function geminiProgress(text: string): { steps: number; last: string; done: boolean } {
  let steps = 0
  let last = ''
  let done = false
  for (const line of text.split('\n')) {
    if (!line.includes('PLANNER_RESPONSE')) continue
    const row = parseLine<{ source?: string; type?: string; status?: string; tool_calls?: unknown }>(line)
    if (!row || row.source !== 'MODEL' || row.type !== 'PLANNER_RESPONSE' || row.status !== 'DONE') continue
    const calls = Array.isArray(row.tool_calls) ? (row.tool_calls as { name?: unknown }[]) : []
    steps += calls.length
    const n = calls[calls.length - 1]?.name
    if (typeof n === 'string' && n) last = n
    done = calls.length === 0
  }
  return { steps, last, done }
}

/** Whether a Gemini run has ended (done or failed) from its process state and idle time; null while it may still be working. */
export function geminiEnding(a: { done: boolean; look: 'alive' | 'gone' | 'unknown'; idleMs: number; staleMs: number }): 'done' | 'failed' | null {
  if (a.look === 'alive') return null
  if (a.look === 'gone') return a.done ? 'done' : 'failed'
  if (a.done && a.idleMs > 120_000) return 'done'
  return a.idleMs > a.staleMs ? 'failed' : null
}

// ---- ChatGPT and Gemini usage readings ----
/** One usage window: name, percent used and reset time (ms, 0 when unknown). */
export type OutsideWindow = { name: string; pct: number; resetAt: number }

/** Quota block of one ChatGPT account in the status of the local ChatGPT proxy (ClaudeRipple). */
type ChatgptQuota = {
  at?: number
  rate_limits?: Record<string, { used_percent?: unknown; window_minutes?: unknown; reset_at?: unknown }>
}

/** Usage windows from a ChatGPT quota block (its primary and secondary rate limits). */
function chatgptQuotaWindows(quota: ChatgptQuota | undefined, primary = 'Now', secondary = 'Now'): OutsideWindow[] {
  const out: OutsideWindow[] = []
  for (const [w, fallback] of [[quota?.rate_limits?.primary, primary], [quota?.rate_limits?.secondary, secondary]] as const) {
    if (typeof w?.used_percent !== 'number' || !Number.isFinite(w.used_percent)) continue
    const mins = typeof w.window_minutes === 'number' ? w.window_minutes : 0
    const reset = typeof w.reset_at === 'number' && Number.isFinite(w.reset_at) ? w.reset_at * 1000 : 0
    out.push({ name: mins >= 1440 ? 'Weekly' : mins ? `${Math.round(mins / 60)}h` : fallback, pct: Math.round(w.used_percent), resetAt: reset })
  }
  return out
}

/** Usage windows from the older single-account proxy status (the status JSON is fetched by the caller). */
export function chatgptWindows(status: unknown): OutsideWindow[] {
  const q = (status as { chatgpt?: { quota?: Record<string, ChatgptQuota> } })?.chatgpt?.quota
  return chatgptQuotaWindows(q?.['chatgpt-subscription'] ?? (q ? Object.values(q)[0] : undefined))
}

/** One ChatGPT account as read from the proxy status. */
export interface ChatgptAccountReading {
  id: string
  label: string
  signedIn: boolean
  subscribed: boolean
  down: boolean
  windows: OutsideWindow[]
  readAt: number
}

/** Every ChatGPT account in the proxy status, with its sign-in state, plan and usage windows. */
export function chatgptAccounts(status: unknown): ChatgptAccountReading[] {
  const list = (status as { chatgpt?: { accounts?: Record<string, unknown> } })?.chatgpt?.accounts?.['chatgpt-subscription']
  if (!Array.isArray(list)) return []
  const out: ChatgptAccountReading[] = []
  for (const a of list) {
    if (!a || typeof a !== 'object') continue
    const email = typeof a.email === 'string' ? a.email : ''
    const id = (typeof a.id === 'string' && a.id) || email
    const label = email || (typeof a.label === 'string' && a.label) || id
    const quota = a.quota as ChatgptQuota | undefined
    const signedIn = a.needsReauth !== true && a.state !== 'needs-login'
    const plan = typeof a.planType === 'string' ? a.planType.trim().toLowerCase() : ''
    out.push({ id, label, signedIn, subscribed: plan !== '' && plan !== 'free', down: !signedIn || a.paused === true || a.state === 'paused', windows: chatgptQuotaWindows(quota, '5h', 'Weekly'), readAt: n0(quota?.at) })
  }
  return out
}

/** 5-hour and weekly Gemini windows from the JSON answer of "agy -p /usage" (run by the caller). */
export function geminiWindows(answer: unknown): OutsideWindow[] {
  const groups = (answer as { command?: { data?: { groups?: unknown } } })?.command?.data?.groups
  if (!Array.isArray(groups)) return []
  const g = groups.find(x => /gemini/i.test(String((x as { name?: unknown })?.name ?? ''))) as { buckets?: unknown } | undefined
  const buckets = Array.isArray(g?.buckets) ? (g!.buckets as { window?: unknown; remaining_fraction?: unknown; reset_time?: unknown }[]) : []
  const out: OutsideWindow[] = []
  for (const [w, name] of [['5h', '5h'], ['weekly', 'Weekly']] as const) {
    const b = buckets.find(x => x?.window === w)
    const f = b?.remaining_fraction
    if (typeof f !== 'number' || !Number.isFinite(f)) continue
    const reset = typeof b?.reset_time === 'string' ? Date.parse(b.reset_time) : NaN
    out.push({ name, pct: Math.max(0, Math.min(100, Math.round((1 - f) * 100))), resetAt: Number.isFinite(reset) && reset > 0 ? reset : 0 })
  }
  return out
}

/** Reset time as a clock time today, or as weekday and clock time on another day. */
export function resetWhen(at: number, now: number): string {
  const d = new Date(at)
  return new Date(now).toDateString() === d.toDateString() ? clockText(d) : `${DAYS[d.getDay()]} ${clockText(d)}`
}

/** One text line for a provider's windows ("ChatGPT: 5h 12% · Weekly 40%, resets ..."); a window past its reset shows 0%. */
export function outsideText(label: string, windows: readonly OutsideWindow[], now: number): string {
  const parts = windows.map(w =>
    w.resetAt && w.resetAt <= now ? `${w.name} 0%` : `${w.name} ${w.pct}%${w.resetAt ? `, resets ${resetWhen(w.resetAt, now)}` : ''}`)
  return parts.length ? `${label}: ${parts.join(' · ')}` : ''
}

/** Usage table (rings) for a provider's windows, with the age of the reading; null without windows. */
export function outsideTable(label: string, windows: readonly OutsideWindow[], readAt: number, now: number): OutsideTable | null {
  if (!windows.length) return null
  const rows = windows.map(w => {
    const past = w.resetAt > 0 && w.resetAt <= now
    const end = past ? null : resetParts(w.resetAt)
    return {
      name: w.name === '5h' ? '5h session' : w.name,
      pct: past ? 0 : Math.max(0, Math.min(100, w.pct)),
      past,
      reset: !end ? '' : w.name === 'Weekly' ? `${end.day} ${end.time}` : end.time,
    }
  })
  return { label, age: readingAgeText(readAt, now), rows }
}

// ---- Claude API credit ----
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** Dollar text: whole dollars from $10, else dollars and cents. */
const dollars = (n: number) => `$${n >= 10 ? Math.round(n) : (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '')}`
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)

/** "updated 3:05 PM" for today, else with the date and how many days ago. */
export function apiUpdatedText(at: number, now: number): string {
  const d = new Date(at)
  const t = new Date(now)
  const sameDay = d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate()
  if (sameDay) return `updated ${clockText(d)}`
  const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  const days = Math.floor((now - at) / 86_400_000)
  return `updated ${date} ${clockText(d)}${days >= 1 ? ` · ${days} day${days === 1 ? '' : 's'} ago` : ''}`
}

/** API credit ring and workspace table from the credit file (JSON read by the caller); local holds per-day spend seen from API agent runs. */
export function apiCredit(raw: unknown, now: number, local: Readonly<Record<string, number>> = {}): ApiCredit | null {
  const f = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null

  const left = f ? apiCreditLeft(f, local, now) : null
  const at = Date.parse(String(f?.updated_at ?? ''))
  if (!f || left === null || !Number.isFinite(at)) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f.next_credit_date ?? ''))
  const renew = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
  const rows: UsageRing[] = []
  const spaces = Array.isArray(f.workspaces) ? (f.workspaces as unknown[]) : []
  for (const w of spaces.slice(0, 2)) {
    const o = (w && typeof w === 'object' ? w : {}) as Record<string, unknown>
    const spent = num(o.spent_usd)
    const limit = num(o.limit_usd)
    if (typeof o.name !== 'string' || !o.name || spent === null) continue
    rows.push({
      name: o.name,
      pct: limit ? Math.max(0, Math.min(100, Math.round((spent / limit) * 100))) : null,
      past: false,
      reset: limit ? `used of ${dollars(limit)}` : 'used',
      value: dollars(spent),
    })
  }
  const first = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 1))
  const table: OutsideTable | null = rows.length
    ? { label: 'Claude API', age: apiUpdatedText(at, now), rows, note: `Workspace limits reset ${first.getUTCDate()} ${MONTHS[first.getUTCMonth()] ?? ''}` }
    : null
  const total = num(f.credit_total_usd) || API_CONFIG_DEFAULT.creditTotalUsd
  return {
    value: `$${left.toFixed(2)}`,
    share: Math.max(0, Math.min(1, left / total)),
    reset: m ? `${m[3]}/${m[2]}/${m[1]}` : '',
    resetShort: m ? `${m[3]}/${m[2]}` : '',
    due: !!renew && renew.getTime() + 86_400_000 <= now,
    days: Math.max(0, Math.floor((now - at) / 86_400_000)),
    table,
  }
}

/** Credit settings: monthly credit in USD, day of the month it renews, and spend limits per workspace. */
export type ApiConfig = { creditTotalUsd: number; creditDay: number; workspaces: { name: string; limitUsd: number }[] }
/** Settings used when the config file is missing or incomplete. */
export const API_CONFIG_DEFAULT: ApiConfig = {
  creditTotalUsd: 100, creditDay: 1, workspaces: [],
}

/** Credit settings from a config JSON value, with defaults for missing or invalid fields. */
export function apiConfigFrom(raw: unknown): ApiConfig {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const total = num(f.credit_total_usd)
  const day = typeof f.credit_day === 'number' && Number.isInteger(f.credit_day) && f.credit_day >= 1 && f.credit_day <= 31 ? f.credit_day : null
  const spaces = Array.isArray(f.workspaces)
    ? (f.workspaces as unknown[]).flatMap(w => {
        const o = (w && typeof w === 'object' ? w : {}) as Record<string, unknown>
        const limit = num(o.limit_usd)
        return typeof o.name === 'string' && o.name && limit ? [{ name: o.name, limitUsd: limit }] : []
      })
    : []
  return {
    creditTotalUsd: total || API_CONFIG_DEFAULT.creditTotalUsd,
    creditDay: day ?? API_CONFIG_DEFAULT.creditDay,
    workspaces: spaces.length ? spaces : API_CONFIG_DEFAULT.workspaces,
  }
}

const utcDay = (y: number, m: number, d: number) => Date.UTC(y, m, Math.min(d, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Current credit cycle (from the renewal day) and calendar month in UTC, plus the start and end times for a cost report request. */
export function apiPeriod(now: number, creditDay: number): { cycleStart: number; monthStart: number; nextCredit: string; startAt: string; endAt: string } {
  const t = new Date(now)
  const y = t.getUTCFullYear()
  const m = t.getUTCMonth()
  const today = Date.UTC(y, m, t.getUTCDate())
  const thisMonth = utcDay(y, m, creditDay)
  const cycleStart = thisMonth <= today ? thisMonth : utcDay(y, m - 1, creditDay)
  const nextCredit = thisMonth <= today ? utcDay(y, m + 1, creditDay) : thisMonth
  const monthStart = Date.UTC(y, m, 1)
  return {
    cycleStart, monthStart, nextCredit: ymd(nextCredit),
    startAt: `${ymd(Math.min(cycleStart, monthStart))}T00:00:00Z`,
    endAt: `${ymd(today + 86_400_000)}T00:00:00Z`,
  }
}

/** Credit file content from cost report buckets (Admin API, fetched by the caller; amounts in cents): credit left, spend per day and per workspace. */
export function apiFileFrom(
  buckets: readonly { starting_at?: string; results?: readonly { amount?: string; workspace_id?: string | null }[] }[],
  names: Readonly<Record<string, string>>,
  cfg: ApiConfig,
  now: number,
): Record<string, unknown> {
  const p = apiPeriod(now, cfg.creditDay)
  let cycle = 0
  const month: Record<string, number> = {}

  const days: Record<string, number> = {}
  for (const b of buckets) {
    const at = Date.parse(b.starting_at ?? '')
    if (!Number.isFinite(at)) continue
    for (const r of b.results ?? []) {
      const usd = Number(r.amount) / 100
      if (!Number.isFinite(usd)) continue
      if (at >= p.cycleStart) {
        cycle += usd
        days[ymd(at)] = (days[ymd(at)] ?? 0) + usd
      }
      if (at >= p.monthStart) {
        const name = (r.workspace_id ? names[r.workspace_id] : undefined) ?? (r.workspace_id ? r.workspace_id : 'Default')
        month[name] = (month[name] ?? 0) + usd
      }
    }
  }
  return {
    updated_at: new Date(now).toISOString(),
    source: 'admin-api',
    credit_left_usd: Math.max(0, Math.round((cfg.creditTotalUsd - cycle) * 100) / 100),
    credit_total_usd: cfg.creditTotalUsd,
    next_credit_date: p.nextCredit,
    days: Object.fromEntries(Object.entries(days).map(([d, usd]) => [d, Math.round(usd * 10_000) / 10_000])),
    workspaces: cfg.workspaces.map(w => ({ name: w.name, spent_usd: Math.round((month[w.name] ?? 0) * 10_000) / 10_000, limit_usd: w.limitUsd })),
  }
}

// ---- Matching helper cards to tool results ----
/** Id of a background task named in a tool result text. */
export function backgroundTaskId(text: string): string | undefined {
  return /(?:running in background with ID|moved to the background \(ID): ([\w-]+)/i.exec(text)?.[1]
}

/** Letters and digits of a command, lower case, first 40; used to recognise it later. */
export function commandKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40)
}

/** Ids of the cards whose command key (12 characters or more) appears in the text. */
export function cardsNamedIn(cards: readonly (readonly [string, string])[], text: string): string[] {
  const said = text.toLowerCase().replace(/[^a-z0-9]+/g, '')
  return cards.filter(([, key]) => key.length >= 12 && said.includes(key)).map(([id]) => id)
}

// ---- One-line ChatGPT and Gemini usage text ----
/** "Gemini: 5h N% · Weekly N%" from the agy usage answer, or "". */
export function geminiLine(answer: unknown): string {
  const groups = (answer as { command?: { data?: { groups?: unknown } } })?.command?.data?.groups
  if (!Array.isArray(groups)) return ''
  const g = groups.find(x => /gemini/i.test(String((x as { name?: unknown })?.name ?? ''))) as { buckets?: unknown } | undefined
  const buckets = Array.isArray(g?.buckets) ? (g!.buckets as { window?: unknown; remaining_fraction?: unknown }[]) : []
  const used = (w: string) => {
    const f = buckets.find(b => b?.window === w)?.remaining_fraction
    return typeof f === 'number' && Number.isFinite(f) ? Math.max(0, Math.min(100, Math.round((1 - f) * 100))) : null
  }
  const parts = [['5h', used('5h')], ['Weekly', used('weekly')]].filter(([, n]) => n !== null).map(([w, n]) => `${w} ${n}%`)
  return parts.length ? `Gemini: ${parts.join(' · ')}` : ''
}

/** Whether every ChatGPT account in the proxy status is signed out or paused. */
export function chatgptDown(status: unknown): boolean {
  const c = (status as { chatgpt?: { accounts?: Record<string, unknown> } })?.chatgpt
  const list = c?.accounts?.['chatgpt-subscription']
  if (!Array.isArray(list) || !list.length) return false
  return list.every(a => {
    const x = (a ?? {}) as { needsReauth?: unknown; state?: unknown; paused?: unknown }
    return x.needsReauth === true || x.state === 'needs-login' || x.paused === true
  })
}

/** One line of ChatGPT usage from the proxy status, or a sign-in notice. */
export function chatgptLine(status: unknown): string {
  if (chatgptDown(status)) return 'ChatGPT: signed out, sign in to ClaudeRipple again'
  const q = (status as { chatgpt?: { quota?: Record<string, { rate_limits?: Record<string, { used_percent?: unknown; window_minutes?: unknown }> }> } })?.chatgpt?.quota
  const sub = q?.['chatgpt-subscription'] ?? (q ? Object.values(q)[0] : undefined)
  const parts: string[] = []
  for (const w of [sub?.rate_limits?.primary, sub?.rate_limits?.secondary]) {
    const pct = typeof w?.used_percent === 'number' && Number.isFinite(w.used_percent) ? Math.round(w.used_percent) : null
    if (pct === null) continue
    const mins = typeof w?.window_minutes === 'number' ? w.window_minutes : 0
    parts.push(`${mins >= 1440 ? 'Weekly' : mins ? `${Math.round(mins / 60)}h` : 'Now'} ${pct}%`)
  }
  return parts.length ? `ChatGPT: ${parts.join(' · ')}` : ''
}

/** When the proxy last read the ChatGPT quota (ms), or 0. */
export function chatgptReadAt(status: unknown): number {
  const q = (status as { chatgpt?: { quota?: Record<string, { at?: unknown }> } })?.chatgpt?.quota
  const sub = q?.['chatgpt-subscription'] ?? (q ? Object.values(q)[0] : undefined)
  return typeof sub?.at === 'number' && Number.isFinite(sub.at) ? sub.at : 0
}

/** " (N min ago)" for a reading at least 2 minutes old, else "". */
export function readingAge(at: number, now: number): string {
  const age = readingAgeText(at, now)
  return age ? ` (${age})` : ''
}

function readingAgeText(at: number, now: number): string {
  if (!at || now - at < 2 * 60_000) return ''
  const mins = Math.floor((now - at) / 60_000)
  return mins < 60 ? `${mins} min ago` : `${Math.floor(mins / 60)} h ago`
}

// ---- Model names and step labels ----
/** Short display name of a model ("claude-opus-4-5" gives "Opus 4.5"); GPT and Gemini ids get their own names. */
export function shortModel(model: string) {

  const bare = model.trim().replace(/^[\w.-]+(?:#[\w.-]+)?:(?=(?:gpt|gemini)-)/i, '')
  const other = gptName(bare) || geminiName(bare) || geminiWorkerName(bare)
  if (other) return other
  const fam = (s: string) => s[0]!.toUpperCase() + s.slice(1).toLowerCase()
  const now = /(opus|sonnet|haiku|fable)(?:[-_ ](\d{1,2})(?!\d))?(?:[-_.](\d{1,2})(?!\d))?/i.exec(model)
  const old = /claude-(\d{1,2})(?:-(\d{1,2}))?-(opus|sonnet|haiku)/i.exec(model)
  if (old && (!now || old.index < now.index)) return `${fam(old[3]!)} ${old[1]}${old[2] ? `.${old[2]}` : ''}`
  if (!now) return model
  return now[2] ? `${fam(now[1]!)} ${now[2]}${now[3] ? `.${now[3]}` : ''}` : fam(now[1]!)
}

/** Interpreters whose inline scripts are labelled "<language> script". */
const SCRIPT_LANG: Record<string, string> = {
  python: 'Python', python3: 'Python', py: 'Python', node: 'Node', deno: 'Deno', bun: 'Bun',
  bash: 'shell', sh: 'shell', pwsh: 'PowerShell', powershell: 'PowerShell', ruby: 'Ruby', perl: 'Perl',
}
/** A leading "cd <folder> &&" (or similar) to drop from a command label. */
const CD = /^(?:cd(?:\s+\/d)?|pushd|set-location|sl)\s+(?:-(?:literal)?path\s+)?(?:"[^"]*"|'[^']*'|[^\s&;]+)\s*(?:&&|;)\s*/i

/** Label for a shell command step: a leading cd is dropped, and an inline interpreter script reads "Python script" or similar. */
export function commandWords(command: string): { label: string; live: string } {
  let c = command.replace(/\s+/g, ' ').trim()
  for (let m = CD.exec(c); m; m = CD.exec(c)) c = c.slice(m[0].length)
  if (!c) return { label: '', live: '' }
  const prog = (/^\S+/.exec(c)?.[0] ?? '').replace(/^["']|["']$/g, '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase()
  const lang = SCRIPT_LANG[prog]
  if (lang) {

    const INLINE = /^-(?:c|e|command)$/i
    const args = c.split(' ').slice(1)
    let i = 0
    while (args[i] && /^-[A-Za-z]/.test(args[i]!) && !INLINE.test(args[i]!)) i += 1
    const a = args[i] ?? ''
    if (INLINE.test(a) || a === '-' || a.startsWith('<<')) return { label: `${lang} script`, live: `${lang[0]!.toUpperCase()}${lang.slice(1)} script` }
  }
  return { label: c, live: c }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** An 18 px badge with the first letter or digit of a name. */
export function badgeSvg(name: string): string {
  const letter = esc(([...name.trim()].find(ch => /[\p{L}\p{N}]/u.test(ch)) ?? '?').toUpperCase())
  return memo(
    `badge|${letter}`,
    () =>
      `<svg ${XMLNS} width="18" height="18" viewBox="0 0 18 18"><rect width="18" height="18" rx="4.5" fill="${TRACK_GREY}"/>` +
      `<text x="9" y="12.8" font-size="10" font-weight="600" text-anchor="middle" fill="#8a8a8a" font-family="system-ui,Segoe UI,sans-serif">${letter}</text></svg>`,
  )
}

/** First letter or digit of a name, upper case, or "?". */
export const letterOf = (name: string) => ([...name.trim()].find(ch => /[\p{L}\p{N}]/u.test(ch)) ?? '?').toUpperCase()

// ---- Cost split by model and role ----
import type { AdvisorCall, AdvisorInfo, ChatSplit, SplitRow } from '../types'

const EFFORT_WORDS: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max' }

/** Display word for an effort level ("xhigh" gives "Extra"). */
export function effortWord(raw: string): string {
  const k = raw.trim().toLowerCase()
  return EFFORT_WORDS[k] ?? raw.trim()
}

/** A counted response with defaults filled in and the index of its file. */
type Reply = Priced & Omit<ResponseFacts, 'usage'> & { usage: FileUsage | null; file: number }

/** Every response of the files, oldest first. */
function repliesOf(files: Iterable<FileCount>): Reply[] {
  return responsesOf(files)
    .map(({ p, file }): Reply => {

      const apiUsd = apiCost(p)
      return {
        usd: p.usd,
        ...(apiUsd !== null ? { apiUsd } : {}),
        tokens: p.tokens,
        model: p.model ?? DEFAULT_MODEL,
        name: p.name ?? nameOf(p.model ?? ''),
        effort: p.effort ?? '',
        fast: p.fast ?? false,
        at: p.at ?? null,
        helper: p.helper ?? false,
        agent: p.agent ?? '',
        advisorModel: p.advisorModel ?? '',
        usage: p.usage ?? null,
        advisors: p.advisors ?? NO_PARTS,
        calls: p.calls ?? NO_CALLS,
        ...(p.apiAgents ? { apiAgents: true, apiCalls: p.apiCalls ?? 0 } : {}),
        file,
      }
    })
    .sort((a, z) => (a.at ?? 0) - (z.at ?? 0))
}

const sum = <T>(xs: readonly T[], of: (x: T) => number) => xs.reduce((n, x) => n + of(x), 0)

function groupBy<T>(xs: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    const list = out.get(k)
    if (list) list.push(x)
    else out.set(k, [x])
  }
  return out
}

/** Time range such as "1:00 to 2:30 PM". */
function rangeText(from: number, to: number): string {
  const a = clockText(new Date(from))
  const b = clockText(new Date(to))
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`
}

/** Tooltip listing effort changes over time; empty when the effort never changed. */
function effortTip(rs: readonly Reply[], lead: boolean): string {
  const runs: { word: string; from: number; to: number }[] = []
  for (const r of rs) {
    if (r.at === null) continue
    const word = effortWord(r.effort)
    const run = runs[runs.length - 1]
    if (run && run.word === word) run.to = r.at
    else runs.push({ word, from: r.at, to: r.at })
  }
  if (runs.length < 2) return ''
  return runs
    .map((run, i) => {
      const next = runs[i + 1]
      if (i === 0 && next) return `${run.word} until ${clockText(new Date(next.from))}`
      if (next) return `${run.word} ${rangeText(run.from, next.from)}`
      return lead ? `${run.word} since ${clockText(new Date(run.from))}` : `${run.word} ${rangeText(run.from, run.to)}`
    })
    .join(', ')
}

type RowDraft = Omit<SplitRow, 'share'>

/** Split row for the lead model (or an earlier lead) of the main chat. */
function leadRow(rs: readonly Reply[], role: 'lead' | 'earlier lead'): RowDraft {
  const latest = rs[rs.length - 1]
  const named = rs.filter(r => r.effort)

  const api = outsideModel(latest?.model ?? '')
  return {
    name: latest?.name ?? '',
    model: latest?.model ?? DEFAULT_MODEL,
    role,
    effort: effortWord(named[named.length - 1]?.effort ?? ''),
    fast: rs.some(r => r.fast),
    tokens: sum(rs, r => r.tokens),
    usd: sum(rs, r => api ? r.apiUsd ?? 0 : r.usd),
    ...(api ? { api: true, priced: rs.some(r => r.apiUsd !== undefined), via: outsideVia(latest?.model ?? '') } : {}),
    tip: effortTip(named, role === 'lead'),
  }
}

/** Split row for all helpers on one model. */
function helperRow(rs: readonly Reply[]): RowDraft {
  const words: string[] = []
  for (const r of rs) {
    const w = effortWord(r.effort)
    if (w && !words.includes(w)) words.push(w)
  }
  const helpers = new Set(rs.map(r => (r.agent ? `agent ${r.agent}` : `file ${r.file}`))).size
  const api = outsideModel(rs[0]?.model ?? '')
  return {
    name: rs[rs.length - 1]?.name ?? '',
    model: rs[0]?.model ?? DEFAULT_MODEL,
    role: 'helpers',
    effort: words.join(', '),
    fast: rs.some(r => r.fast),
    tokens: sum(rs, r => r.tokens),
    usd: sum(rs, r => api ? r.apiUsd ?? 0 : r.usd),
    ...(api ? { api: true, priced: rs.some(r => r.apiUsd !== undefined), via: outsideVia(rs[0]?.model ?? '') } : {}),
    tip: helpers === 1 ? '1 helper' : `${helpers} helpers`,
  }
}

/** Split row for advisor calls on one model. */
function advisorRow(parts: readonly AdvisorPart[]): RowDraft {
  return {
    name: parts[parts.length - 1]?.name ?? '',
    model: parts[0]?.model ?? DEFAULT_MODEL,
    role: 'advisor',
    effort: '',
    fast: false,
    tokens: sum(parts, a => a.tokens),
    usd: sum(parts, a => a.usd),
    tip: 'The advisor has no effort setting',
  }
}

/** Split row for API agent runs on one model, billed to the API credit. */
function agentsRow(rs: readonly Reply[]): RowDraft {
  const runs = new Set(rs.map(r => r.agent)).size
  return {
    name: rs[rs.length - 1]?.name ?? '',
    model: rs[0]?.model ?? DEFAULT_MODEL,
    role: 'agents',
    effort: 'API',
    fast: false,
    tokens: sum(rs, r => r.tokens),
    usd: sum(rs, r => r.usd),
    calls: sum(rs, r => r.apiCalls ?? 0),
    tip: `${runs === 1 ? '1 run' : `${runs} runs`} of API agents, billed to the API credit`,
  }
}

const biggestFirst = (a: RowDraft, z: RowDraft) => z.tokens - a.tokens

/**
 * The "what this chat cost" table: the lead (the live model when given), earlier leads, advisors, helpers
 * and API agent runs, each with tokens, USD and share. allOnLead is what the whole chat would cost on the
 * priciest Claude model used; it is set when more than one model took part.
 */
export function chatSplit(files: Iterable<FileCount>, liveModel = ''): ChatSplit {
  const replies = repliesOf(files)
  const main = replies.filter(r => !r.helper)
  const last = main[main.length - 1]

  const live = liveModel && familyOf(liveModel.toLowerCase()) && !outsideModel(liveModel) ? modelKey(liveModel) : ''
  const leadModel = live || last?.model
  const drafts: RowDraft[] = []
  if (last && leadModel) {
    const byModel = groupBy(main, r => r.model)
    const own = byModel.get(leadModel)
    drafts.push(own ? leadRow(own, 'lead') : { name: shortModel(leadModel), model: leadModel, role: 'lead', effort: '', fast: false, tokens: 0, usd: 0, tip: '' })
    const earlier = [...byModel].filter(([m]) => m !== leadModel).map(([, rs]) => rs)
    const lastAt = (rs: readonly Reply[]) => rs[rs.length - 1]?.at ?? 0
    for (const rs of earlier.sort((a, z) => lastAt(z) - lastAt(a))) drafts.push(leadRow(rs, 'earlier lead'))
  }
  const parts = replies.flatMap(r => r.advisors)
  drafts.push(...[...groupBy(parts, a => a.model).values()].map(advisorRow).sort(biggestFirst))
  const helpers = replies.filter(r => r.helper && !r.apiAgents)
  drafts.push(...[...groupBy(helpers, r => r.model).values()].map(helperRow).sort(biggestFirst))

  drafts.push(...[...groupBy(replies.filter(r => r.apiAgents), r => r.model).values()].map(agentsRow).sort(biggestFirst))
  const tokens = sum(drafts, d => d.tokens)
  const usd = sum(drafts, d => d.usd)
  const rows = drafts.map((d): SplitRow => ({ ...d, share: tokens > 0 ? d.tokens / tokens : 0 }))
  const models = new Set(rows.map(r => r.model))

  const asLead = (m: string) => sum(replies, r => (r.usage ? responseUsd(m, r.usage) : r.usd) + sum(r.advisors, a => responseUsd(m, a.usage)))

  const dearest = [...models].filter(m => !outsideModel(m)).sort((a, z) => (PRICES[z]?.[1] ?? 0) - (PRICES[a]?.[1] ?? 0))[0]
  const allOnLead = last && dearest && models.size >= 2 ? { name: shortModel(dearest), usd: asLead(dearest) } : null
  return { rows, tokens, usd, allOnLead }
}

/** The newest of several timed values. */
function latestOf<T>(xs: Iterable<Latest<T> | null | undefined>): Latest<T> | null {
  let out: Latest<T> | null = null
  for (const x of xs) if (x && (!out || x.at === null || out.at === null || x.at >= out.at)) out = x
  return out
}

const fullId = (model: string | undefined) => (model && /claude-/i.test(model) ? model.trim() : '')

/** Full id of the advisor model, from the newest source that has one. */
function advisorId(tool: Latest<string> | null, replies: readonly Reply[], main: readonly Reply[]): string {
  const part = replies.flatMap(r => r.advisors).at(-1)
  const named = (rs: readonly Reply[]) => rs.findLast(r => r.advisorModel)?.advisorModel
  return fullId(tool?.value) || fullId(part?.id) || fullId(named(main)) || fullId(named(replies))
}

/** Advisor card data: advisor and lead models, every advisor call with its result, start time, and whether ultracode is on; null without an advisor. */
export function advisorInfo(files: Iterable<FileCount>): AdvisorInfo | null {
  const list = [...files]
  const replies = repliesOf(list)
  const main = replies.filter(r => !r.helper)
  const tool = latestOf(list.map(f => f.advisorTool))

  const seen = new Set<string>()
  const calls: AdvisorCall[] = []
  for (const f of list)
    for (const p of f.byId.values()) {
      const own = p.calls ?? NO_CALLS

      const answered = own.filter(c => c.kind !== 'error')
      const parts = p.advisors ?? NO_PARTS
      const sizeOf = new Map<string, number>()
      if (answered.length === parts.length)
        answered.forEach((c, i) => {
          const out = parts[i]!.usage.output_tokens
          if (typeof out === 'number' && out > 0) sizeOf.set(c.id, out)
        })
      for (const c of own) {
        if (seen.has(c.id)) continue
        seen.add(c.id)
        const outTokens = sizeOf.get(c.id)
        calls.push({ at: c.at, kind: c.kind, text: c.text, by: p.helper ? 'helper' : 'lead', ...(outTokens === undefined ? {} : { outTokens }) })
      }
    }
  if (!main.some(r => r.advisorModel) && !calls.length && !tool) return null

  calls.sort((a, z) => (a.at === null ? (z.at === null ? 0 : 1) : z.at === null ? -1 : a.at - z.at))
  const lead = main[main.length - 1]
  const advisor = main.findLast(r => r.advisorModel)?.advisorModel || replies.findLast(r => r.advisorModel)?.advisorModel || ''
  const part = replies.flatMap(r => r.advisors).at(-1)
  let start: number | null = null
  for (const t of [...list.map(f => f.first), ...replies.map(r => r.at)]) if (t !== null && (start === null || t < start)) start = t
  return {
    name: advisor ? shortModel(advisor) : (part?.name ?? (tool ? shortModel(tool.value) : '')),
    lead: lead?.name ?? '',
    leadEffort: effortWord(main.findLast(r => r.effort)?.effort ?? ''),
    calls,
    start,
    id: advisorId(tool, replies, main),
    ultracode: latestOf(list.map(f => f.ultracode))?.value ?? false,
  }
}

// ---- Advisor state after a compact ----
/** Main replies since the last compact boundary, the advisor model attached since then, and whether a boundary exists. */
export type AdvisorHold = { replies: number; attached: string | null; boundary: boolean }

const BOUNDARY_MARK = '"subtype":"compact_boundary"'

type SystemRow = { type?: unknown; subtype?: unknown; isSidechain?: unknown }
type ReplyRow = { type?: unknown; isSidechain?: unknown; message?: { model?: unknown } | null }

/** Offset just after the last main-chain compact boundary line, or -1. */
function afterLastBoundary(text: string): number {
  let at = text.lastIndexOf(BOUNDARY_MARK)
  while (at >= 0) {
    const start = text.lastIndexOf('\n', at) + 1
    const nl = text.indexOf('\n', at)
    const row = parseLine<SystemRow>(text.slice(start, nl < 0 ? text.length : nl))
    if (row?.type === 'system' && row.subtype === 'compact_boundary' && row.isSidechain !== true) return nl < 0 ? text.length : nl + 1
    at = start > 0 ? text.lastIndexOf(BOUNDARY_MARK, start - 1) : -1
  }
  return -1
}

function isMainReply(line: string): boolean {
  const row = parseLine<ReplyRow>(line)
  return row?.type === 'assistant' && row.isSidechain !== true && row.message?.model !== '<synthetic>'
}

/** Reads the AdvisorHold of a main transcript text. */
export function advisorHold(text: string): AdvisorHold {
  if (typeof text !== 'string') return { replies: 0, attached: null, boundary: false }
  const after = afterLastBoundary(text)
  let replies = 0
  let attached: string | null = null
  for (let start = Math.max(after, 0); start < text.length; ) {
    const nl = text.indexOf('\n', start)
    const end = nl < 0 ? text.length : nl
    const line = text.slice(start, end)
    start = end + 1
    if (line.includes('"type":"assistant"')) {
      if (isMainReply(line)) replies += 1
    } else if (line.includes('"type":"attachment"')) {
      const a = mainAttachment(line)
      if (a?.kind === 'advisor') attached = a.model
    }
  }
  return { replies, attached, boundary: after >= 0 }
}

// ---- Fable fallback: move the chat to another model while the Fable allowance is used up, and back ----
/** Whether a model id is a Fable model. */
export function isFableModel(model: string): boolean {
  return typeof model === 'string' && /\bfable\b/i.test(model)
}

/** Model and effort to return to, and the model and effort used while the Fable allowance is over. */
export const FABLE_MODEL = 'claude-fable-5-2'
export const FABLE_EFFORT = 'high'
export const OVER_MODEL = 'claude-opus-5-5'
export const OVER_EFFORT = 'max'

/** Transcript words that mark a refusal for Fable usage reasons. */
export const FABLE_REFUSAL_WORDS = ['model_requires_usage_credits', 'seven_day_overage_included', 'consent_unanswered', 'model_consent_fallback'] as const

/** How long a refusal with no reset time keeps Fable marked as unusable. */
export const FABLE_REFUSAL_HOLD_MS = 3_600_000

/** The latest Fable window reading and when it was read. */
export type FableReading = { percent: number | null; resetsAt: number; at: number }

/** When Fable was refused and when that refusal ends (0 when unknown). */
export type FableRefusal = { at: number; resetsAt: number }

/** A manual test override that forces the "over" or "back" state. */
export type FableOverride = { state: 'over' | 'back'; until: number }

/** Whether Fable can be used now, until when it cannot, and why. */
export type FableUse = { usable: boolean; until: number; why: '' | 'test' | 'refused' | 'card' }

/** A chat's record of its move away from Fable: when, the model and effort it came from, and whether the carry-on prompt was sent. */
export type FableMark = { at: number; from: string; effort: string; carried: boolean }

/** The Fable window from the answer of the app's usage tool, or null. */
export function fableWindow(answer: unknown): { percent: number; resetsAt: number } | null {
  const plan = answer && typeof answer === 'object' ? (answer as { plan?: unknown }).plan : undefined
  if (!plan || typeof plan !== 'object' || (plan as { status?: unknown }).status !== 'ok') return null
  const windows = (plan as { windows?: unknown }).windows
  if (!Array.isArray(windows)) return null
  for (const w of windows) {
    if (!w || typeof w !== 'object') continue
    const { label, percentUsed, resetsAt } = w as { label?: unknown; percentUsed?: unknown; resetsAt?: unknown }
    if (typeof label !== 'string' || !/\bfable\b/i.test(label)) continue
    if (typeof percentUsed !== 'number' || !Number.isFinite(percentUsed)) continue
    const ms = typeof resetsAt === 'string' ? Date.parse(resetsAt) : NaN

    return { percent: Math.max(0, percentUsed), resetsAt: Number.isFinite(ms) ? Math.round(ms / 1000) * 1000 : 0 }
  }
  return null
}

/** Whether Fable is usable: a test override wins, then a recent refusal (until its reset, or for one hour), then a full Fable ring. */
export function fableUsable(now: number, reading: FableReading | null, refusal: FableRefusal | null, override: FableOverride | null = null): FableUse {
  const ok: FableUse = { usable: true, until: 0, why: '' }
  if (override) return override.state === 'over' ? { usable: false, until: override.until > now ? override.until : 0, why: 'test' } : ok
  const card = reading && typeof reading.percent === 'number' && Number.isFinite(reading.percent) ? reading : null
  const full = card !== null && (card.percent as number) >= 100 && (card.resetsAt === 0 || card.resetsAt > now)
  const cardEnd = full && card.resetsAt > now ? card.resetsAt : 0
  if (refusal && refusal.at <= now) {

    if (refusal.resetsAt > now) return { usable: false, until: refusal.resetsAt, why: 'refused' }

    if (!refusal.resetsAt && now - refusal.at < FABLE_REFUSAL_HOLD_MS) return { usable: false, until: cardEnd, why: 'refused' }
  }
  if (full) return { usable: false, until: cardEnd, why: 'card' }
  return ok
}

const modelBase = (model: string) => model.toLowerCase().replace(/\[[^\]]*\]$/, '').trim()

/** Whether a model id is the given id or a variant of it. */
export function sameModel(model: string, id: string): boolean {
  const m = modelBase(model)
  const want = modelBase(id)
  return m !== '' && (m === want || m.startsWith(`${want}-`))
}

/** What the chat should do now: "over" (leave Fable), "back" (return to Fable), "forget" (drop the stored mark) or "none". */
export function fableStep(model: string, usable: boolean, mark: FableMark | null): 'over' | 'back' | 'forget' | 'none' {
  if (!model) return 'none'
  const onFable = isFableModel(model)
  if (!mark) return onFable && !usable ? 'over' : 'none'
  if (onFable) return usable ? 'forget' : 'over'
  if (sameModel(model, OVER_MODEL)) return usable ? 'back' : 'none'
  return 'forget'
}

/** Model to return to: the one recorded in the mark when it is a Fable model, else FABLE_MODEL. */
export const fableBackModel = (mark: FableMark | null) => (mark && isFableModel(mark.from) && /^claude-/i.test(mark.from) ? mark.from : FABLE_MODEL)

/** Effort to return to: the recorded one when valid, else FABLE_EFFORT. */
export const fableBackEffort = (mark: FableMark | null) => (mark && /^(low|medium|high|xhigh|max)$/.test(mark.effort) ? mark.effort : FABLE_EFFORT)

/** A Fable refusal found in a transcript, or an automatic swap from Fable to another model. */
export type FableRefusalFound =

  | { kind: 'refused'; resetsAt: number }

  | { kind: 'swapped'; from: string; to: string }

/** The last Fable refusal or swap in transcript lines written since the given time, or null. */
export function fableRefusalOf(text: string, since: number): FableRefusalFound | null {
  let found: FableRefusalFound | null = null
  for (const line of text.split('\n')) {
    if (!FABLE_REFUSAL_WORDS.some(w => line.includes(w))) continue
    let row: Record<string, unknown>
    try {
      row = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }
    if (!row || typeof row !== 'object') continue
    const at = typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : NaN
    if (Number.isFinite(at) && at < since) continue
    if (row.type === 'system' && row.subtype === 'model_consent_fallback') {
      const from = typeof row.originalModel === 'string' ? row.originalModel : ''
      const to = typeof row.fallbackModel === 'string' ? row.fallbackModel : ''
      if (isFableModel(from) || isFableModel(String(row.originalModelName ?? ''))) found = { kind: 'swapped', from, to }
      continue
    }
    if (row.type !== 'assistant' || row.isApiErrorMessage !== true) continue
    const params = row.apiErrorParams && typeof row.apiErrorParams === 'object' ? (row.apiErrorParams as { rate_limit_info?: unknown }).rate_limit_info : undefined
    const info = params && typeof params === 'object' ? (params as { rateLimitType?: unknown; resetsAt?: unknown }) : {}
    const fableWindowHit = info.rateLimitType === 'seven_day_overage_included'
    if (row.apiError !== 'model_requires_usage_credits' && row.apiError !== 'consent_unanswered' && !fableWindowHit) continue

    const secs = fableWindowHit && typeof info.resetsAt === 'number' && Number.isFinite(info.resetsAt) ? info.resetsAt : 0
    found = { kind: 'refused', resetsAt: secs > 0 ? secs * 1000 : 0 }
  }
  return found
}

/** Parses the test override file content ({ state, until }), or null. */
export function fableOverrideOf(text: string): FableOverride | null {
  try {
    const v = JSON.parse(text) as { state?: unknown; until?: unknown }
    if (!v || (v.state !== 'over' && v.state !== 'back')) return null
    return { state: v.state, until: typeof v.until === 'number' && Number.isFinite(v.until) ? v.until : 0 }
  } catch {
    return null
  }
}

/** Status line while the Fable allowance is over, with the time it resets. */
export function fableLine(until: number, now: number): string {
  const head = `Fable usage over: ${shortModel(OVER_MODEL)} · ${effortWord(OVER_EFFORT)}`
  const r = until > now ? resetParts(until) : null
  if (!r) return head
  const today = new Date(now).toDateString() === new Date(until).toDateString()
  return `${head} until ${today ? r.time : `${r.day} ${r.time}`}`
}

/** Prompt sent to the chat after it was moved to the fallback model, so the work goes on. */
export const FABLE_CARRY_ON = `Side Panel: the Fable usage is over, so this chat now runs on ${shortModel(OVER_MODEL)} at max effort. Carry on from where you stopped.`

// ---- Pace forecasts: when a usage limit will be reached ----
/** The limits that keep a pace history. */
export type PaceKind = 'five_hour' | 'seven_day' | 'fable'

/** One reading: [time ms, percent used]. */
export type PacePoint = [at: number, percent: number]

/** Readings of one limit window, identified by its reset time. */
export type PaceTrack = { resetsAt: number; points: PacePoint[] }
/** One track per limit. */
export type PaceHistory = Record<PaceKind, PaceTrack | null>
export const PACE_KINDS: readonly PaceKind[] = ['five_hour', 'seven_day', 'fable']

/** Limits considered for the "next limit" line. */
export const NEXT_KINDS: readonly PaceKind[] = ['five_hour', 'seven_day']

/** Percent at which each limit counts as reached for the forecast. */
export const NEXT_AT: Record<PaceKind, number> = { five_hour: 95, seven_day: 97, fable: 100 }
const PACE_NAME: Record<PaceKind, string> = { five_hour: '5h session', seven_day: 'Weekly', fable: 'Fable' }
const HOUR = 3_600_000

/** Length of each window, and how far back the pace is measured. */
export const PACE_WINDOW_MS: Record<PaceKind, number> = { five_hour: 5 * HOUR, seven_day: 168 * HOUR, fable: 168 * HOUR }
export const PACE_LOOK_MS: Record<PaceKind, number> = { five_hour: HOUR / 2, seven_day: 24 * HOUR, fable: 24 * HOUR }

/** Reset times closer than this belong to the same window. */
const PACE_SAME_MS = HOUR
const PACE_MIN_SPAN_MS = 60_000
const PACE_KEEP = 150
/** A history with no readings. */
export const emptyPace = (): PaceHistory => ({ five_hour: null, seven_day: null, fable: null })

/** Adds a reading to a track: a new reset time starts a new track; only rising readings are kept (the last 150). */
export function paceAdd(track: PaceTrack | null, at: number, percent: number, resetsAt: number): PaceTrack | null {
  if (!resetsAt || !Number.isFinite(at) || !Number.isFinite(percent)) return track
  if (!track || Math.abs(track.resetsAt - resetsAt) > PACE_SAME_MS) {
    if (track && resetsAt < track.resetsAt) return track
    return { resetsAt, points: [[at, percent]] }
  }
  const last = track.points[track.points.length - 1]
  if (last && (at <= last[0] || percent <= last[1])) return track
  return { resetsAt: track.resetsAt, points: [...track.points, [at, percent] as PacePoint].slice(-PACE_KEEP) }
}

/** Merges two tracks of the same window; when the windows differ, the newer one wins. */
export function paceMerge(a: PaceTrack | null, b: PaceTrack | null): PaceTrack | null {
  if (!a || !b) return a ?? b
  if (Math.abs(a.resetsAt - b.resetsAt) > PACE_SAME_MS) return a.resetsAt > b.resetsAt ? a : b
  const all = [...a.points, ...b.points].sort((x, y) => x[0] - y[0] || x[1] - y[1])
  const points: PacePoint[] = []
  for (const p of all) {
    const last = points[points.length - 1]
    if (!last || (p[0] > last[0] && p[1] > last[1])) points.push(p)
  }
  return { resetsAt: a.resetsAt, points: points.slice(-PACE_KEEP) }
}

/** Reads a stored pace history (JSON text read by the caller); invalid parts are dropped. */
export function paceParse(text: string): PaceHistory {
  const out = emptyPace()
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return out
  }
  if (!v || typeof v !== 'object') return out
  for (const kind of PACE_KINDS) {
    const t = (v as Record<string, unknown>)[kind] as { resetsAt?: unknown; points?: unknown } | null | undefined
    if (!t || typeof t !== 'object' || typeof t.resetsAt !== 'number' || !Array.isArray(t.points)) continue
    let track: PaceTrack | null = null
    for (const p of t.points) {
      if (Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number') track = paceAdd(track, p[0], p[1], t.resetsAt)
    }
    out[kind] = track
  }
  return out
}

/** When a limit reaches its NEXT_AT line at the recent pace: a time, "never" before the reset, or null without enough data. */
export function paceEta(kind: PaceKind, now: number, percent: number, resetsAt: number, track: PaceTrack | null): { at: number; reached: boolean } | 'never' | null {
  if (!resetsAt || resetsAt <= now || !Number.isFinite(percent)) return null
  const line = NEXT_AT[kind]
  const kept = track && Math.abs(track.resetsAt - resetsAt) <= PACE_SAME_MS ? track.points.filter(p => p[0] < now) : []

  const used = Math.max(percent, ...kept.map(p => p[1]))
  if (used >= line) return { at: now, reached: true }
  const start = resetsAt - PACE_WINDOW_MS[kind]
  if (start >= now) return null
  const pts: PacePoint[] = [[start, 0]]
  for (const p of kept) {
    const last = pts[pts.length - 1]!
    if (p[0] > last[0] && p[1] >= last[1]) pts.push(p)
  }
  pts.push([now, used])
  const from = Math.max(start, now - PACE_LOOK_MS[kind])
  if (now - from < PACE_MIN_SPAN_MS) return null

  let before = 0
  for (let i = 1; i < pts.length; i++) {
    const [a, pa] = pts[i - 1]!
    const [b, pb] = pts[i]!
    if (from <= b) {
      before = b === a ? pb : pa + ((pb - pa) * (from - a)) / (b - a)
      break
    }
  }
  const pace = (used - before) / (now - from)
  if (!(pace > 0)) return 'never'
  const at = now + (line - used) / pace
  return at >= resetsAt ? 'never' : { at, reached: false }
}

/** The soonest limit to be reached, "none" when no limit is reached before its reset, or null. */
export type NextLimit = { kind: PaceKind; at: number; reached: boolean } | 'none' | null

/** Forecasts the 5-hour and weekly limits and returns the soonest. */
export function nextLimit(now: number, readings: Partial<Record<PaceKind, { percent: number; resetsAt: number } | null>>, history: PaceHistory): NextLimit {
  let best: { kind: PaceKind; at: number; reached: boolean } | null = null
  let never = false
  for (const kind of NEXT_KINDS) {
    const r = readings[kind]
    if (!r) continue
    const eta = paceEta(kind, now, r.percent, r.resetsAt, history[kind])
    if (eta === 'never') never = true
    else if (eta && (!best || eta.at < best.at)) best = { kind, ...eta }
  }
  return best ?? (never ? 'none' : null)
}

/** Text for the forecast, its time rounded to 5, 15 or 60 minutes depending on how far away it is. */
export function nextLimitText(now: number, next: NextLimit): string {
  if (!next) return ''
  if (next === 'none') return 'At this pace: no limit before the resets'
  const line = NEXT_AT[next.kind]
  if (next.reached) return `${PACE_NAME[next.kind]} has reached ${line}%`

  const left = next.at - now
  const step = left < 3 * HOUR ? 5 : left < 24 * HOUR ? 15 : 60
  const d = new Date(next.at)
  const mins = d.getHours() * 60 + d.getMinutes()
  let when = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.round(mins / step) * step)
  if (when.getTime() <= now) when = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.ceil((mins + 1) / step) * step)
  const sameDay = new Date(now).toDateString() === when.toDateString()
  return `${PACE_NAME[next.kind]} reaches ${line}% ~${sameDay ? '' : `${DAYS[when.getDay()]} `}${clockText(when)}`
}

// ---- API agent runs (status file written by an external API agent runner) ----
/** State of one API agent. */
export type ApiAgentState = 'working' | 'done' | 'stopped' | 'failed'

/** One API agent as shown in the pane. */
export type ApiAgentRow = {
  label: string
  state: ApiAgentState
  calls: number
  usd: number
}

/** The API agents status: update time, spend so far, spend cap, the agents, and whether a run is live. */
export type ApiAgents = {
  updatedAt: number
  totalUsd: number
  capTotalUsd: number
  agents: ApiAgentRow[]

  live?: boolean
}

/** A status file older than this is ignored. */
export const API_AGENTS_STALE_MS = 10 * 60_000

const API_AGENT_STATES: readonly ApiAgentState[] = ['working', 'done', 'stopped', 'failed']

const nonNeg = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)

/** Parses the API agents status JSON (read by the caller); null when invalid or empty. */
export function parseApiAgents(raw: unknown): ApiAgents | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const f = raw as Record<string, unknown>
  const updatedAt = typeof f.updated_at === 'string' ? Date.parse(f.updated_at) : NaN
  if (!Number.isFinite(updatedAt)) return null
  if (!Array.isArray(f.agents)) return null
  const agents: ApiAgentRow[] = []
  for (const item of f.agents as unknown[]) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const o = item as Record<string, unknown>
    const rawLabel = typeof o.label === 'string' ? o.label.trim() : ''
    if (!rawLabel) continue
    const stripped = rawLabel.startsWith('build:') ? rawLabel.slice(6) : rawLabel
    const label = stripped || rawLabel
    const rawState = typeof o.state === 'string' ? o.state : ''
    const state: ApiAgentState = (API_AGENT_STATES as readonly string[]).includes(rawState) ? (rawState as ApiAgentState) : 'done'
    agents.push({
      label,
      state,
      calls: Math.round(nonNeg(o.calls)),
      usd: nonNeg(o.usd),
    })
  }
  if (!agents.length) return null
  return {
    updatedAt,
    totalUsd: nonNeg(f.total_usd),
    capTotalUsd: nonNeg(f.cap_total_usd),
    agents,
    live: f.state === 'running' || agents.some(a => a.state === 'working'),
  }
}

/** Whether the status exists and is recent enough to show. */
export function apiAgentsFresh(data: ApiAgents | null, now: number): data is ApiAgents {
  return !!data && Number.isFinite(data.updatedAt) && now - data.updatedAt <= API_AGENTS_STALE_MS
}

/** A signature of the visible status, used to redraw only when it changes. */
export function apiAgentsSig(data: ApiAgents | null, now: number): string {
  if (!apiAgentsFresh(data, now)) return 'null'
  return JSON.stringify({
    totalUsd: Math.floor(data.totalUsd),
    capTotalUsd: Math.round(data.capTotalUsd),
    agents: data.agents.map(a => [a.label, a.state, a.calls, a.usd.toFixed(2)]),
  })
}

/** Spend of one model within an API agent run. */
export type ApiRunModel = { model: string; usd: number; calls: number; tokens: number | null }

/** One API agent run, with a stable key. */
export type ApiRun = { key: string; run: string; at: number; models: ApiRunModel[] }

/** What one status file says about runs: chat session, folder, runs, and spend per run and per day. */
export type ApiRunSeen = {
  session: string
  cwd: string
  runs: ApiRun[]
  spend: Record<string, { usd: number; days: Record<string, number> }>
  usd: number
  days: Record<string, number>
}

const tokenField = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)

/** Prefix of every API agent run key. */
export const API_AGENT_KEY = 'agent|'

/** Stable key of an API agent run: its label without a trailing "(folder)", start time and model. */
export function apiAgentKey(label: string, started: number, model: string, run: string): string {
  let name = label.trim()
  for (const folder of run.split(',').map(x => x.trim()).filter(Boolean))
    if (name.endsWith(` (${folder})`) && name.length > folder.length + 3) {
      name = name.slice(0, -(folder.length + 3))
      break
    }
  return `${API_AGENT_KEY}${name}|${Number.isFinite(started) ? new Date(started).toISOString() : `run:${run}`}|${model}`
}

/** Runs and spend from the API agents status JSON, or null when it lists no agents. */
export function apiRunFrom(raw: unknown): ApiRunSeen | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const f = raw as Record<string, unknown>
  if (!Array.isArray(f.agents)) return null
  const updated = typeof f.updated_at === 'string' ? Date.parse(f.updated_at) : NaN
  const name = typeof f.run === 'string' ? f.run : ''
  const byKey = new Map<string, ApiRun>()
  const spend: ApiRunSeen['spend'] = {}
  const days: Record<string, number> = {}
  let usd = 0
  for (const item of f.agents as unknown[]) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const o = item as Record<string, unknown>
    if (typeof o.label !== 'string' || !o.label.trim()) continue
    const model = typeof o.model === 'string' && o.model.trim() ? o.model.trim() : DEFAULT_MODEL
    const spent = nonNeg(o.usd)
    const started = typeof o.started_at === 'string' ? Date.parse(o.started_at) : NaN
    const fields = [o.input_tokens, o.output_tokens, o.cache_read_tokens, o.cache_write_tokens].map(tokenField)
    const tokens = fields.some(x => x !== null) ? fields.reduce<number>((n, x) => n + (x ?? 0), 0) : null
    const key = apiAgentKey(o.label, started, model, name)

    const at = Number.isFinite(started) ? started : Number.isFinite(updated) ? updated : 0
    const run = byKey.get(key) ?? { key, run: name, at, models: [{ model, usd: 0, calls: 0, tokens: null }] }
    const m = run.models[0]!
    m.usd += spent
    m.calls += Math.round(nonNeg(o.calls))
    if (tokens !== null) m.tokens = (m.tokens ?? 0) + tokens
    byKey.set(key, run)
    usd += spent

    const when = Number.isFinite(started) ? started : updated
    const s = spend[key] ?? { usd: 0, days: {} }
    s.usd += spent
    if (Number.isFinite(when) && spent > 0) {
      days[ymd(when)] = (days[ymd(when)] ?? 0) + spent
      s.days[ymd(when)] = (s.days[ymd(when)] ?? 0) + spent
    }
    spend[key] = s
  }
  if (!byKey.size) return null
  return {
    session: typeof f.session_id === 'string' ? f.session_id : '',
    cwd: typeof f.cwd === 'string' ? f.cwd : '',
    runs: [...byKey.values()],
    spend,
    usd,
    days,
  }
}

/** Valid runs from a stored list (JSON read by the caller). */
export function apiRunsFrom(raw: unknown): ApiRun[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((r): r is ApiRun =>
    !!r && typeof r === 'object' && typeof r.key === 'string' && r.key.startsWith(API_AGENT_KEY) && typeof r.run === 'string' && typeof r.at === 'number' && Array.isArray(r.models) &&
    (r.models as unknown[]).every(m => {
      const x = m as Partial<ApiRunModel> | null
      return !!x && typeof x.model === 'string' && typeof x.usd === 'number' && typeof x.calls === 'number' && (x.tokens === null || typeof x.tokens === 'number')
    }))
}

/** Adds or replaces runs by key; changed says whether anything differs. */
export function apiRunsWith(runs: readonly ApiRun[], seen: readonly ApiRun[]): { runs: ApiRun[]; changed: boolean } {
  const out = [...runs]
  let changed = false
  for (const run of seen) {
    const i = out.findIndex(r => r.key === run.key)
    if (i >= 0 && JSON.stringify(out[i]) === JSON.stringify(run)) continue
    if (i >= 0) out[i] = run
    else out.push(run)
    changed = true
  }
  return { runs: out, changed }
}

/** Turns API agent runs into responses for the cost split. */
export function apiRunsCount(runs: readonly ApiRun[]): FileCount {
  const byId = new Map<string, Counted>()
  for (const run of runs)
    for (const m of run.models)
      byId.set(`api:${run.key}:${m.model}`, {
        model: modelKey(m.model), name: shortModel(m.model), effort: '', helper: true, agent: `api:${run.key}`,
        usd: m.usd, tokens: m.tokens ?? 0, at: run.at, apiAgents: true, apiCalls: m.calls,
      })
  return { byId, first: null, last: null }
}

/** Stored spend of API agent runs, by run key, in total and per day. */
export type ApiSpend = { runs: Record<string, { usd: number; days: Record<string, number> }> }

/** Valid spend from a stored JSON value. */
export function apiSpendFrom(raw: unknown): ApiSpend {
  const runs: ApiSpend['runs'] = {}
  const r = (raw as { runs?: unknown } | null)?.runs
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { runs }
  for (const [key, v] of Object.entries(r as Record<string, unknown>)) {
    const o = (v && typeof v === 'object' ? v : null) as { usd?: unknown; days?: unknown } | null
    if (!o || typeof o.usd !== 'number' || !o.days || typeof o.days !== 'object') continue
    const days: Record<string, number> = {}
    for (const [d, usd] of Object.entries(o.days as Record<string, unknown>)) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && typeof usd === 'number' && usd >= 0) days[d] = usd
    runs[key] = { usd: o.usd, days }
  }
  return { runs }
}

/** Merges the spend seen in a status file; null when nothing changed. */
export function apiSpendWith(spend: ApiSpend, seen: ApiRunSeen): ApiSpend | null {
  const r4 = (n: number) => Math.round(n * 10_000) / 10_000
  const runs = { ...spend.runs }
  let changed = false
  for (const [key, s] of Object.entries(seen.spend)) {
    const entry = { usd: r4(s.usd), days: Object.fromEntries(Object.entries(s.days).map(([d, u]) => [d, r4(u)])) }
    if (JSON.stringify(runs[key]) === JSON.stringify(entry)) continue
    runs[key] = entry
    changed = true
  }
  return changed ? { runs } : null
}

/** Spend per day across all API agent runs. */
export function apiSpendDays(spend: ApiSpend): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [key, r] of Object.entries(spend.runs))
    if (key.startsWith(API_AGENT_KEY)) for (const [d, usd] of Object.entries(r.days)) out[d] = (out[d] ?? 0) + usd
  return out
}

/** Credit left from the credit file, lowered by locally seen API agent spend on days the report has not caught up with yet. */
export function apiCreditLeft(f: Readonly<Record<string, unknown>>, local: Readonly<Record<string, number>>, now: number): number | null {
  const left = num(f.credit_left_usd)
  if (left === null) return null
  const total = num(f.credit_total_usd) || API_CONFIG_DEFAULT.creditTotalUsd
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f.next_credit_date ?? ''))
  const p = apiPeriod(now, API_CONFIG_DEFAULT.creditDay)
  const end = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : Date.parse(`${p.nextCredit}T00:00:00Z`)
  const start = m ? utcDay(Number(m[1]), Number(m[2]) - 2, Number(m[3])) : p.cycleStart
  const inCycle = (d: string) => {
    const t = Date.parse(`${d}T00:00:00Z`)
    return Number.isFinite(t) && t >= start && t < end
  }
  const mine = Object.entries(local).filter(([d, usd]) => inCycle(d) && Number.isFinite(usd) && usd > 0)
  if (!mine.length) return left
  const report = f.days && typeof f.days === 'object' && !Array.isArray(f.days) ? (f.days as Record<string, unknown>) : null
  let spent = 0
  if (report) {
    const all = new Set([...Object.keys(report).filter(inCycle), ...mine.map(([d]) => d)])
    for (const d of all) spent += Math.max(num(report[d]) ?? 0, local[d] ?? 0)
  } else spent = Math.max(total - left, mine.reduce((n, [, usd]) => n + usd, 0))
  return Math.max(0, Math.round((total - spent) * 100) / 100)
}
