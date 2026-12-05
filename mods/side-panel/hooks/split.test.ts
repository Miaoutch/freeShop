import { expect, test } from 'claude-code/testing'

import * as fable020 from './rail'

import {
  COUNT_CACHE_V,
  COUNT_MARKS,
  RESPONSE_MARK,
  advisorHold,
  advisorInfo,
  chatSplit,
  chatTotals,
  decodeCount,
  effortWord,
  encodeCount,
  fileTokens,
  isFableModel,
  modelKey,
  responseCounter,
  responseUsd,
} from './rail'
import type { FileCount, FileUsage } from './rail'

const nearUsd = (got: number, want: number, what: string) => expect(Math.abs(got - want), `${what}: ${got} for ${want}`).toBeLessThan(1e-9)

const t = (h: number, m: number, s = 0) => new Date(2026, 10, 6, h, m, s).toISOString()
const ms = (h: number, m: number, s = 0) => new Date(2026, 10, 6, h, m, s).getTime()

function use(input: number, output: number, read: number, write: number, more: { speed?: string; geo?: string; advisors?: object[] } = {}) {
  const own = { input_tokens: input, output_tokens: output, cache_read_input_tokens: read, cache_creation_input_tokens: write }
  return {
    ...own,
    output_tokens_details: { thinking_tokens: 0 },
    server_tool_use: { web_search_requests: 0, web_fetch_requests: 0 },
    service_tier: 'standard',
    cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: write },
    inference_geo: more.geo ?? 'global',
    iterations: [{ type: 'message', ...own, cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: write } }, ...(more.advisors ?? [])],
    speed: more.speed ?? 'standard',
  }
}

const advisorIteration = (model: string, input: number, output: number, read: number, write: number) => ({
  type: 'advisor_message',
  model,
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: write,
  cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: write },
})

let uuids = 0

type Line = {
  id: string
  model: string
  time: string
  usage: object
  effort?: string
  advisorModel?: string
  sidechain?: boolean
  agentId?: string
  block?: object
  stop?: string | null
}

function line(o: Line): string {
  uuids += 1
  return JSON.stringify({
    parentUuid: `p-${uuids}`,
    isSidechain: o.sidechain ?? false,
    ...(o.agentId ? { agentId: o.agentId } : {}),
    apiBlockIndex: 0,
    requestedModel: o.model,
    type: 'assistant',
    uuid: `u-${uuids}`,
    timestamp: o.time,
    ...(o.advisorModel ? { advisorModel: o.advisorModel } : {}),
    ...(o.effort ? { effort: o.effort, perTurnEffort: o.effort } : {}),
    userType: 'external',
    entrypoint: 'claude-desktop',
    version: '2.1.318',
    message: {
      model: o.model,
      id: o.id,
      type: 'message',
      role: 'assistant',
      content: [o.block ?? { type: 'text', text: 'Done.' }],
      stop_reason: o.stop === undefined ? 'end_turn' : o.stop,
      usage: o.usage,
    },
  })
}

function count(lines: string[], helper = false): FileCount {
  const c = responseCounter(helper)
  c.push(`${lines.join('\n')}\n`)
  return c.end()
}

const SONNET = 'claude-sonnet-5-5'
const OPUS = 'claude-opus-5-5'
const HAIKU = 'claude-haiku-5-5'

test(`the app's effort words: xhigh reads Extra, unknown words stay`, () => {
  expect(['low', 'medium', 'high', 'xhigh', 'max'].map(effortWord)).toEqual(['Low', 'Medium', 'High', 'Extra', 'Max'])
  expect(effortWord(' XHIGH ')).toBe('Extra')
  expect(effortWord('turbo')).toBe('turbo')
  expect(effortWord('')).toBe('')
})

test(`a counted response keeps its model, effort, time, fast mode, helper and usage; the old call still counts`, () => {
  const file = count([

    line({ id: 'm1', model: `${OPUS}[1m]`, time: t(9, 0), effort: 'xhigh', advisorModel: OPUS, usage: use(10, 1, 0, 0), block: { type: 'thinking', thinking: '' }, stop: null }),
    line({ id: 'm1', model: `${OPUS}[1m]`, time: t(9, 0, 5), effort: 'xhigh', advisorModel: OPUS, usage: use(10, 100, 0, 0, { speed: 'fast' }) }),
  ])
  const m1 = file.byId.get('m1')
  expect(m1?.tokens).toBe(110)

  nearUsd(m1?.usd ?? -1, 0.00408, 'm1 at the fast price')
  expect([m1?.model, m1?.name, m1?.effort, m1?.fast, m1?.helper, m1?.agent, m1?.advisorModel]).toEqual([OPUS, 'Opus 5.5', 'xhigh', true, false, '', OPUS])
  expect(m1?.at).toBe(ms(9, 0, 5))
  expect(m1?.usage).toEqual({ input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, inference_geo: 'global', speed: 'fast' })
  expect(m1?.advisors).toEqual([])
  expect(m1?.calls).toEqual([])

  const old = count([JSON.stringify({ type: 'assistant', timestamp: t(9, 1), message: { id: 'm2', model: SONNET, usage: { input_tokens: 1, output_tokens: 1 } } })]).byId.get('m2')
  expect([old?.effort, old?.advisorModel, old?.fast, old?.at]).toEqual(['', '', false, ms(9, 1)])
})

test(`one lead that changed effort is one row: its latest effort on the row, the stretches in the hover`, () => {
  const file = count([
    line({ id: 'a', model: SONNET, time: t(10, 38), effort: 'xhigh', usage: use(100, 200, 1000, 0) }),
    line({ id: 'b', model: SONNET, time: t(10, 45), effort: 'xhigh', usage: use(100, 200, 2000, 0) }),
    line({ id: 'c', model: SONNET, time: t(10, 50), effort: 'max', usage: use(100, 300, 3000, 0) }),
    line({ id: 'd', model: SONNET, time: t(10, 53), effort: 'max', usage: use(100, 300, 4000, 0) }),
    line({ id: 'e', model: SONNET, time: t(10, 56), effort: 'xhigh', usage: use(100, 200, 5000, 0) }),
    line({ id: 'f', model: SONNET, time: t(11, 1), effort: 'xhigh', usage: use(100, 200, 6000, 500) }),
  ])
  const split = chatSplit([file])
  expect(split.rows).toHaveLength(1)
  const lead = split.rows[0]
  expect(lead?.name).toBe('Sonnet 5.5')
  expect(lead?.model).toBe(SONNET)
  expect(lead?.role).toBe('lead')
  expect(lead?.effort).toBe('Extra')
  expect(lead?.fast).toBe(false)
  expect(lead?.share).toBe(1)
  expect(lead?.tip).toBe('Extra until 10:50 AM, Max 10:50 to 10:56 AM, Extra since 10:56 AM')
  const total = chatTotals([file])
  expect(split.tokens).toBe(total.tokens)
  expect(lead?.tokens).toBe(total.tokens)
  nearUsd(split.usd, total.usd, 'the rows add up to the total')
  expect(split.allOnLead, 'one model: nothing to compare').toBe(null)

  expect(chatSplit([count([line({ id: 'x', model: SONNET, time: t(10, 0), effort: 'high', usage: use(1, 1, 0, 0) })])]).rows[0]?.tip).toBe('')
})

test(`a lead whose model changed: the latest reply's model leads, the other is an earlier lead with its own stretches`, () => {
  const file = count([
    line({ id: 'o1', model: OPUS, time: t(11, 40), effort: 'xhigh', usage: use(10, 1000, 10_000, 0) }),
    line({ id: 'o2', model: OPUS, time: t(11, 50), effort: 'max', usage: use(10, 1000, 20_000, 0) }),
    line({ id: 'o3', model: OPUS, time: t(12, 10), effort: 'max', usage: use(10, 1000, 30_000, 0) }),
    line({ id: 's1', model: SONNET, time: t(12, 20), effort: 'high', usage: use(10, 2000, 40_000, 1000) }),
    line({ id: 's2', model: SONNET, time: t(12, 30), effort: 'high', usage: use(10, 2000, 50_000, 0) }),
  ])
  const split = chatSplit([file])
  expect(split.rows.map(r => [r.name, r.role, r.effort, r.tip])).toEqual([
    ['Sonnet 5.5', 'lead', 'High', ''],
    ['Opus 5.5', 'earlier lead', 'Max', 'Extra until 11:50 AM, Max 11:50 AM to 12:10 PM'],
  ])
  const opusTokens = 3 * 1010 + 60_000
  const sonnetTokens = 2 * 2010 + 90_000 + 1000
  expect(split.rows.map(r => r.tokens)).toEqual([sonnetTokens, opusTokens])
  nearUsd(split.rows[0]?.share ?? -1, sonnetTokens / (sonnetTokens + opusTokens), 'the lead share')
  const total = chatTotals([file])
  expect(split.tokens).toBe(total.tokens)
  nearUsd(split.usd, total.usd, 'the rows add up to the total')

  const allOpus = (5 * 10 * 4 + (3 * 1000 + 2 * 2000) * 20 + 1000 * 5 + (60_000 + 90_000) * 0.2) / 1e6
  expect(split.allOnLead?.name).toBe('Opus 5.5')
  nearUsd(split.allOnLead?.usd ?? -1, allOpus, 'all on Opus')
})

test(`helpers are grouped by model: from agent files and from isSidechain lines, every effort first seen first, counted by helper`, () => {
  const main = count([
    line({ id: 'L1', model: OPUS, time: t(10, 0), effort: 'xhigh', usage: use(10, 100, 1000, 0) }),

    line({ id: 'S1', model: SONNET, time: t(10, 4), effort: 'high', sidechain: true, agentId: 'old1', usage: use(10, 100, 1000, 0) }),
    line({ id: 'L2', model: OPUS, time: t(10, 9), effort: 'xhigh', usage: use(10, 100, 2000, 0) }),
  ])
  const a1 = count(
    [
      line({ id: 'H1', model: HAIKU, time: t(10, 1), effort: 'high', sidechain: true, agentId: 'a1', usage: use(10, 500, 5000, 0) }),
      line({ id: 'H2', model: HAIKU, time: t(10, 5), effort: 'high', sidechain: true, agentId: 'a1', usage: use(10, 500, 6000, 0) }),
    ],
    true,
  )

  const a2 = count([line({ id: 'H3', model: HAIKU, time: t(10, 2), effort: 'medium', usage: use(10, 500, 7000, 0) }), line({ id: 'H4', model: HAIKU, time: t(10, 3), effort: 'high', usage: use(10, 500, 8000, 0) })], true)
  expect(a2.byId.get('H3')?.helper).toBe(true)
  expect(main.byId.get('S1')?.helper).toBe(true)
  expect(main.byId.get('L1')?.helper).toBe(false)
  const split = chatSplit([main, a1, a2])
  expect(split.rows.map(r => [r.name, r.role, r.effort, r.tip])).toEqual([
    ['Opus 5.5', 'lead', 'Extra', ''],
    ['Haiku 5.5', 'helpers', 'High, Medium', '2 helpers'],
    ['Sonnet 5.5', 'helpers', 'High', '1 helper'],
  ])
  expect(split.rows[1]?.tokens).toBe(4 * 510 + 26_000)
  const total = chatTotals([main, a1, a2])
  expect(split.tokens).toBe(total.tokens)
  nearUsd(split.usd, total.usd, 'the rows add up to the total')
  nearUsd(
    split.rows.reduce((n, r) => n + r.share, 0),
    1,
    'the shares',
  )
})

test(`the advisor's own calls are priced at its model on top of the reply, in chatTotals and in its own row`, () => {
  const advised = use(100, 1000, 50_000, 2000, { geo: 'us', advisors: [advisorIteration(OPUS, 2000, 500, 10_000, 0)] })
  const file = count([
    line({ id: 'r1', model: SONNET, time: t(10, 40), effort: 'xhigh', advisorModel: OPUS, usage: advised, block: { type: 'server_tool_use', id: 'srvtoolu_1', name: 'advisor', input: {} }, stop: null }),
    line({ id: 'r1', model: SONNET, time: t(10, 42), effort: 'xhigh', advisorModel: OPUS, usage: advised, block: { type: 'advisor_tool_result', tool_use_id: 'srvtoolu_1', content: { type: 'advisor_result', text: 'Start from the failing test.' } } }),
  ])
  const r1 = file.byId.get('r1')

  nearUsd(r1?.usd ?? -1, 0.0202 * 1.1, 'the reply alone')
  expect(r1?.tokens).toBe(53_100)

  expect(r1?.advisors?.length).toBe(1)
  const part = r1?.advisors?.[0]
  expect([part?.model, part?.name, part?.tokens]).toEqual([OPUS, 'Opus 5.5', 12_500])
  nearUsd(part?.usd ?? -1, 0.02 * 1.1, 'the advisor call')
  nearUsd(part?.usd ?? -1, responseUsd(OPUS, { input_tokens: 2000, output_tokens: 500, cache_read_input_tokens: 10_000, inference_geo: 'us' }), 'as responseUsd prices it')
  const total = chatTotals([file])
  expect(total.tokens).toBe(53_100 + 12_500)
  nearUsd(total.usd, 0.0202 * 1.1 + 0.02 * 1.1, 'the chat')
  const split = chatSplit([file])
  expect(split.rows.map(r => [r.name, r.role, r.effort, r.tip, r.tokens])).toEqual([
    ['Sonnet 5.5', 'lead', 'Extra', '', 53_100],
    ['Opus 5.5', 'advisor', '', 'The advisor has no effort setting', 12_500],
  ])
  expect(split.rows[1]?.fast).toBe(false)
  nearUsd(split.rows[1]?.usd ?? -1, 0.02 * 1.1, 'the advisor row')
  expect(split.tokens).toBe(total.tokens)
  nearUsd(split.usd, total.usd, 'the rows add up to the total')

  expect(split.allOnLead?.name).toBe('Opus 5.5')
  nearUsd(split.allOnLead?.usd ?? -1, 0.0404 * 1.1 + 0.02 * 1.1, 'all on Opus')

  const plain = count([line({ id: 'p1', model: SONNET, time: t(10, 0), usage: use(100, 1000, 50_000, 2000) })])
  expect(chatTotals([plain]).tokens).toBe(fileTokens({ input_tokens: 100, output_tokens: 1000, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 2000 }))
})

function advisedChat(): string[] {
  const u = (n: number) => use(100, 100 * n, 1000 * n, 0, { advisors: [advisorIteration(OPUS, 1000, 100, 0, 0)] })
  const ask = (n: number) => ({ type: 'server_tool_use', id: `srvtoolu_${n}`, name: 'advisor', input: {} })
  const base = { model: SONNET, effort: 'xhigh', advisorModel: OPUS }
  return [
    line({ ...base, id: 'r1', time: t(10, 38), usage: u(1), block: { type: 'thinking', thinking: '', signature: 's' }, stop: null }),
    line({ ...base, id: 'r1', time: t(10, 41), usage: u(1), block: ask(1), stop: null }),
    line({ ...base, id: 'r1', time: t(10, 42), usage: u(1), block: { type: 'advisor_tool_result', tool_use_id: 'srvtoolu_1', content: { type: 'advisor_result', text: 'Start from the failing login test, not from auth.ts.', stop_reason: 'end_turn' } }, stop: null }),
    line({ ...base, id: 'r1', time: t(10, 50), usage: u(1), block: ask(2), stop: null }),
    line({ ...base, id: 'r1', time: t(10, 51), usage: u(1), block: { type: 'advisor_tool_result', tool_use_id: 'srvtoolu_2', content: { type: 'advisor_redacted_result', encrypted_content: 'xyz' } }, stop: null }),
    line({ ...base, id: 'r1', time: t(10, 52), usage: u(1), block: { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'ls' } }, stop: 'tool_use' }),
    line({ ...base, id: 'r2', time: t(10, 57), usage: u(2), block: ask(3), stop: null }),
    line({ ...base, id: 'r2', time: t(10, 58), usage: u(2), block: { type: 'advisor_tool_result', tool_use_id: 'srvtoolu_3', content: { type: 'advisor_tool_result_error', error_code: 'overloaded' } }, stop: null }),
    line({ ...base, id: 'r2', time: t(10, 59), usage: u(2), block: { type: 'text', text: 'Done.' } }),
  ]
}

test(`the advisor's answers are read from every block line of a reply, each once, oldest first, word for word`, () => {
  const file = count(advisedChat())
  expect(file.byId.get('r1')?.calls?.map(c => c.id)).toEqual(['srvtoolu_1', 'srvtoolu_2'])
  const info = advisorInfo([file])
  expect(info?.calls).toEqual([
    { at: ms(10, 42), kind: 'answer', text: 'Start from the failing login test, not from auth.ts.', by: 'lead' },
    { at: ms(10, 51), kind: 'redacted', text: '', by: 'lead' },
    { at: ms(10, 58), kind: 'error', text: 'overloaded', by: 'lead' },
  ])
  expect([info?.name, info?.lead, info?.leadEffort, info?.start]).toEqual(['Opus 5.5', 'Sonnet 5.5', 'Extra', ms(10, 38)])

  const lines = advisedChat()
  const again = count([lines[2]!, lines[2]!, lines[7]!])
  expect(advisorInfo([file, again])?.calls.map(c => c.kind)).toEqual(['answer', 'redacted', 'error'])

  const text = lines.join('\n')
  const filtered = count(text.split('\n').filter(l => l.includes(RESPONSE_MARK)))
  expect(advisorInfo([filtered])?.calls).toEqual(info?.calls)

  for (const size of [1, 7, 333]) {
    const c = responseCounter()
    for (let i = 0; i < text.length; i += size) c.push(text.slice(i, i + size))
    expect(advisorInfo([c.end()])?.calls, `pieces of ${size}`).toEqual(info?.calls)
  }

  const split = chatSplit([file])
  expect(split.rows.map(r => [r.role, r.tokens])).toEqual([
    ['lead', 100 + 100 + 1000 + (100 + 200 + 2000)],
    ['advisor', 2 * 1100],
  ])
  expect(split.tokens).toBe(chatTotals([file]).tokens)
})

test(`each advisor answer keeps its size: the reply's advisor iterations in order, only when they match its answers (0.19.1)`, () => {
  const FABLE = 'claude-fable-5-2'
  const base = { model: OPUS, effort: 'max', advisorModel: FABLE }
  const ask = (n: number) => ({ type: 'server_tool_use', id: `srvtoolu_${n}`, name: 'advisor', input: {} })
  const hidden = (n: number) => ({ type: 'advisor_tool_result', tool_use_id: `srvtoolu_${n}`, content: { type: 'advisor_redacted_result', encrypted_content: 'xyz' } })
  const one = use(100, 100, 1000, 0, { advisors: [advisorIteration(FABLE, 5000, 16_701, 0, 0)] })
  const two = use(100, 100, 1000, 0, { advisors: [advisorIteration(FABLE, 5000, 9000, 0, 0), advisorIteration(FABLE, 6000, 12_000, 0, 0)] })
  const file = count([
    line({ ...base, id: 'r1', time: t(11, 0), usage: one, block: ask(1), stop: null }),
    line({ ...base, id: 'r1', time: t(11, 1), usage: one, block: hidden(1), stop: null }),
    line({ ...base, id: 'r2', time: t(11, 10), usage: two, block: hidden(2), stop: null }),
    line({ ...base, id: 'r2', time: t(11, 12), usage: two, block: hidden(3), stop: null }),
  ])
  expect(advisorInfo([file])?.calls.map(c => [c.kind, c.outTokens]), 'one size each, in order').toEqual([
    ['redacted', 16_701],
    ['redacted', 9000],
    ['redacted', 12_000],
  ])

  const kept = decodeCount(encodeCount(1, 1, file), 1, 1)
  expect(kept && advisorInfo([kept])?.calls.map(c => c.outTokens), 'from a kept count').toEqual([16_701, 9000, 12_000])

  expect(advisorInfo([count(advisedChat())])?.calls.map(c => 'outTokens' in c), 'no size when they do not match').toEqual([false, false, false])
})

test(`a helper's advisor call says the helper asked`, () => {
  const main = count([line({ id: 'L1', model: OPUS, time: t(9, 0), effort: 'xhigh', advisorModel: OPUS, usage: use(1, 1, 0, 0) })])
  const helper = count(
    [
      line({ id: 'H1', model: SONNET, time: t(9, 5), effort: 'high', sidechain: true, agentId: 'a1', advisorModel: OPUS, usage: use(1, 1, 0, 0, { advisors: [advisorIteration(OPUS, 10, 10, 0, 0)] }), block: { type: 'advisor_tool_result', tool_use_id: 'srvtoolu_h', content: { type: 'advisor_result', text: 'Check the cache.' } } }),
    ],
    true,
  )

  expect(advisorInfo([main, helper])?.calls).toEqual([{ at: ms(9, 5), kind: 'answer', text: 'Check the cache.', by: 'helper', outTokens: 10 }])
})

test(`no advisor card without an advisor; "on standby" when one is attached but never asked`, () => {
  const none = count([line({ id: 'a', model: OPUS, time: t(9, 0), effort: 'xhigh', usage: use(1, 1, 0, 0) })])
  expect(advisorInfo([none])).toBe(null)
  expect(advisorInfo([])).toBe(null)

  const helperOnly = count([line({ id: 'h', model: SONNET, time: t(9, 1), sidechain: true, advisorModel: OPUS, usage: use(1, 1, 0, 0) })], true)
  expect(advisorInfo([none, helperOnly])).toBe(null)
  const standby = count([
    line({ id: 'a', model: SONNET, time: t(9, 0), effort: 'max', advisorModel: OPUS, usage: use(1, 1, 0, 0) }),
    line({ id: 'b', model: SONNET, time: t(9, 30), effort: 'xhigh', advisorModel: OPUS, usage: use(1, 1, 0, 0) }),
  ])
  expect(advisorInfo([standby])).toEqual({ name: 'Opus 5.5', lead: 'Sonnet 5.5', leadEffort: 'Extra', calls: [], start: ms(9, 0), id: OPUS, ultracode: false })

  const byHand: FileCount = { byId: new Map([['x', { usd: 1, tokens: 10 }]]), first: null, last: null }
  expect(advisorInfo([byHand])).toBe(null)
  expect(chatSplit([byHand]).tokens).toBe(10)
  expect(chatSplit([])).toEqual({ rows: [], tokens: 0, usd: 0, allOnLead: null })
})

test(`"All on the lead" only when two models or more worked`, () => {
  const lead = count([line({ id: 'a', model: OPUS, time: t(9, 0), effort: 'xhigh', usage: use(10, 1000, 0, 0) })])
  const sameModel = count([line({ id: 'h1', model: OPUS, time: t(9, 1), effort: 'high', sidechain: true, agentId: 'h', usage: use(10, 1000, 0, 0) })], true)
  expect(chatSplit([lead, sameModel]).allOnLead, 'Opus lead and Opus helpers').toBe(null)
  const haiku = count([line({ id: 'h2', model: HAIKU, time: t(9, 2), effort: 'high', sidechain: true, agentId: 'k', usage: use(10, 1000, 0, 0) })], true)
  const split = chatSplit([lead, sameModel, haiku])
  expect(split.rows.map(r => [r.name, r.role])).toEqual([
    ['Opus 5.5', 'lead'],
    ['Opus 5.5', 'helpers'],
    ['Haiku 5.5', 'helpers'],
  ])

  expect(split.allOnLead?.name).toBe('Opus 5.5')
  nearUsd(split.allOnLead?.usd ?? -1, 3 * (10 * 4 + 1000 * 20) / 1e6, 'all on Opus')
  expect(split.usd).toBeLessThan(split.allOnLead?.usd ?? 0)
})

test(`a row is fast when any of its replies ran in fast mode, and is priced at the fast price`, () => {
  const file = count([
    line({ id: 'a', model: OPUS, time: t(9, 0), effort: 'xhigh', usage: use(0, 1000, 0, 0) }),
    line({ id: 'b', model: OPUS, time: t(9, 1), effort: 'xhigh', usage: use(0, 1000, 0, 0, { speed: 'fast' }) }),
    line({ id: 'h', model: HAIKU, time: t(9, 2), effort: 'low', sidechain: true, agentId: 'x', usage: use(0, 1000, 0, 0) }),
  ])
  const split = chatSplit([file])
  expect(split.rows.map(r => [r.role, r.fast])).toEqual([
    ['lead', true],
    ['helpers', false],
  ])

  nearUsd(split.rows[0]?.usd ?? -1, (1000 * 20 + 1000 * 40) / 1e6, 'the lead')
})

test(`a usage's own fields price the same once kept small`, () => {
  const u: FileUsage = { input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 11, cache_creation_input_tokens: 13, cache_creation: { ephemeral_1h_input_tokens: 3 }, server_tool_use: { web_search_requests: 2 }, inference_geo: 'us', speed: 'fast' }
  const kept = count([line({ id: 'k', model: OPUS, time: t(9, 0), usage: u })]).byId.get('k')?.usage
  expect(kept).toBeDefined()
  nearUsd(responseUsd(SONNET, kept ?? {}), responseUsd(SONNET, u), 'Sonnet')
  nearUsd(responseUsd(OPUS, kept ?? {}), responseUsd(OPUS, u), 'Opus')
})

const FABLE = 'claude-fable-5-2'

function attachment(a: object, time: string, sidechain = false): string {
  uuids += 1
  return JSON.stringify({
    parentUuid: `p-${uuids}`,
    isSidechain: sidechain,
    attachment: a,
    type: 'attachment',
    uuid: `u-${uuids}`,
    timestamp: time,
    rendered: [{ content: '<system-reminder>\nUltracode is on.\n</system-reminder>' }],
    renderedRole: 'system',
    userType: 'external',
    entrypoint: 'claude-desktop',
    version: '2.1.321',
  })
}
const enter = (time: string, reminderType = 'full') => attachment({ type: 'ultra_effort_enter', reminderType }, time)
const exit = (time: string) => attachment({ type: 'ultra_effort_exit' }, time)
const advisorTool = (time: string, model?: string, toolChange?: string) =>
  attachment({ type: 'advisor_tool', available: toolChange !== 'remove', ...(model ? { model } : {}), ...(toolChange ? { toolChange } : {}) }, time)

function boundary(time: string, sidechain = false): string {
  uuids += 1
  return JSON.stringify({
    parentUuid: null,
    logicalParentUuid: `p-${uuids}`,
    isSidechain: sidechain,
    type: 'system',
    subtype: 'compact_boundary',
    content: 'Conversation compacted',
    isMeta: false,
    timestamp: time,
    uuid: `u-${uuids}`,
    level: 'info',
    compactMetadata: { trigger: 'auto', preTokens: 367_452, postTokens: 32_464 },
  })
}

const said = (text: string, time: string) => JSON.stringify({ parentUuid: null, isSidechain: false, type: 'user', message: { role: 'user', content: text }, uuid: `said-${time}`, timestamp: time })

const reply = (id: string, time: string, more: Partial<Line> = {}) => line({ id, model: OPUS, time, effort: 'xhigh', advisorModel: OPUS, usage: use(1, 1, 0, 0), ...more })

test(`Fable 5.2 and Mythos 5.2 are priced at the engine's 8, 40, 10, 16 and 0.2`, () => {

  const u: FileUsage = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }
  for (const m of [FABLE, 'claude-mythos-5-2']) {
    expect(modelKey(m)).toBe(m)
    nearUsd(responseUsd(m, u), 8 + 40 + 10 + 16 + 0.2, m)
  }

  nearUsd(responseUsd('claude-fable-5-1', { output_tokens: 1e6 }), 50, 'Fable 5.1')
})

test(`a model the table does not know is priced as the newest of its family, else as the default model`, () => {
  expect(modelKey('claude-fable-5-3')).toBe(FABLE)
  expect(modelKey('claude-fable-6')).toBe(FABLE)
  expect(modelKey('us.anthropic.claude-fable-5-3-v1:0')).toBe(FABLE)
  expect(modelKey('claude-fable-5-3[1m]')).toBe(FABLE)
  expect(modelKey('fable')).toBe(FABLE)
  expect(modelKey('claude-mythos-6-0')).toBe('claude-mythos-5-2')
  expect(modelKey('claude-opus-6')).toBe(OPUS)
  expect(modelKey('claude-sonnet-6-1-20270101')).toBe(SONNET)
  expect(modelKey('claude-haiku-7')).toBe(HAIKU)
  expect(modelKey('claude-4-haiku')).toBe(HAIKU)

  expect(modelKey('claude-opus-4-1-20250805')).toBe('claude-opus-4-1')
  expect(modelKey('claude-3-5-haiku-20241022')).toBe('claude-3-5-haiku')
  expect(modelKey(OPUS)).toBe(OPUS)

  expect(modelKey('claude-unknown-9')).toBe(OPUS)
  expect(modelKey('<synthetic>')).toBe(OPUS)
  expect(modelKey('')).toBe(OPUS)
  const u: FileUsage = { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 3000, cache_creation_input_tokens: 4000 }
  nearUsd(responseUsd('claude-fable-5-3', u), responseUsd(FABLE, u), 'a later Fable at Fable 5.2')
  nearUsd(responseUsd('claude-opus-6', u), responseUsd(OPUS, u), 'a later Opus at Opus 5.5')

  const r = count([line({ id: 'f', model: 'claude-fable-5-3', time: t(9, 0), usage: use(0, 1000, 0, 0) })]).byId.get('f')
  expect([r?.model, r?.name]).toEqual([FABLE, 'Fable 5.3'])
  nearUsd(r?.usd ?? -1, (1000 * 40) / 1e6, 'its output at 40')
})

test(`ultracode: the main chat's latest enter or exit wins; none is off; a helper's never counts`, () => {
  const on = (lines: string[], helper = false) => advisorInfo([count(lines, helper)])?.ultracode
  expect(on([reply('a', t(9, 0))]), 'no attachment').toBe(false)
  expect(on([enter(t(9, 0)), reply('a', t(9, 1)), enter(t(9, 2), 'sparse'), reply('b', t(9, 3))]), 'on').toBe(true)
  expect(on([enter(t(9, 0)), reply('a', t(9, 1)), exit(t(9, 2)), reply('b', t(9, 3))]), 'then off').toBe(false)
  expect(on([enter(t(9, 0)), exit(t(9, 2)), reply('a', t(9, 3)), enter(t(9, 4), 'full'), reply('b', t(9, 5))]), 'on again').toBe(true)

  expect(on([enter(t(9, 0)), exit(t(9, 1)), enter(t(9, 0)), exit(t(9, 1)), reply('a', t(9, 2))])).toBe(false)

  expect(on([reply('a', t(9, 0)), attachment({ type: 'ultra_effort_enter', reminderType: 'full' }, t(9, 1), true)]), 'isSidechain').toBe(false)
  const main = count([reply('a', t(9, 0)), exit(t(9, 1))])
  const helper = count([enter(t(9, 2)), line({ id: 'h', model: SONNET, time: t(9, 3), sidechain: true, advisorModel: OPUS, usage: use(1, 1, 0, 0) })], true)
  expect(helper.ultracode, 'a helper file keeps none').toBe(null)
  expect(advisorInfo([main, helper])?.ultracode).toBe(false)

  const kept = count([enter(t(9, 0)), '{"type":"attachment","attachment":{"type":"ultra_effort_exit"', 'not json "ultra_effort_exit" "type":"attachment"', said('"ultra_effort_exit"', t(9, 1)), reply('a', t(9, 2))])
  expect(kept.ultracode).toEqual({ value: true, at: ms(9, 0) })

  expect(advisorInfo([count([enter(t(9, 0)), line({ id: 'n', model: OPUS, time: t(9, 1), usage: use(1, 1, 0, 0) })])])).toBe(null)
})

test(`ultracode and the advisor_tool attachment read the same fed in pieces and filtered on COUNT_MARKS`, () => {
  const lines = [enter(t(9, 0)), reply('a', t(9, 1)), advisorTool(t(9, 2), FABLE, 'add'), reply('b', t(9, 3)), exit(t(9, 4)), reply('c', t(9, 5)), enter(t(9, 6), 'sparse')]
  const text = lines.join('\n')
  const whole = count(lines)
  expect([whole.ultracode, whole.advisorTool]).toEqual([
    { value: true, at: ms(9, 6) },
    { value: FABLE, at: ms(9, 2) },
  ])
  for (const size of [1, 7, 333]) {
    const c = responseCounter()
    for (let i = 0; i < text.length; i += size) c.push(text.slice(i, i + size))
    const got = c.end()
    expect([got.ultracode, got.advisorTool], `pieces of ${size}`).toEqual([whole.ultracode, whole.advisorTool])
  }

  const filtered = count(text.split('\n').filter(l => COUNT_MARKS.some(m => l.includes(m))))
  expect(advisorInfo([filtered])).toEqual(advisorInfo([whole]))
  expect(COUNT_MARKS).toContain(RESPONSE_MARK)
  expect(
    COUNT_MARKS.some(m => m.includes('"')),
    'no quotes, for findstr',
  ).toBe(false)

  const responsesOnly = count(text.split('\n').filter(l => l.includes(RESPONSE_MARK)))
  expect([responsesOnly.ultracode, responsesOnly.advisorTool]).toEqual([null, null])
})

test(`the advisor's id: the advisor_tool attachment, else the advisor's own call, else a full advisorModel; '' for an alias`, () => {
  const id = (lines: string[]) => advisorInfo([count(lines)])?.id

  expect(id([reply('a', t(9, 0))])).toBe(OPUS)

  const alias = advisorInfo([count([reply('a', t(9, 0), { advisorModel: 'fable' })])])
  expect([alias?.name, alias?.id]).toEqual(['Fable', ''])

  const called = count([reply('a', t(9, 0), { advisorModel: 'fable', usage: use(1, 1, 0, 0, { advisors: [advisorIteration('claude-fable-5-3', 1000, 100, 0, 0)] }) })])
  expect(advisorInfo([called])?.id).toBe('claude-fable-5-3')
  const part = called.byId.get('a')?.advisors?.[0]
  expect([part?.model, part?.name, part?.id]).toEqual([FABLE, 'Fable 5.3', 'claude-fable-5-3'])

  const lines = [
    reply('a', t(9, 0), { usage: use(1, 1, 0, 0, { advisors: [advisorIteration(OPUS, 10, 10, 0, 0)] }) }),
    advisorTool(t(9, 1), FABLE, 'add'),
    advisorTool(t(9, 2), OPUS, 'remove'),
    attachment({ type: 'advisor_tool', available: false }, t(9, 3)),
    reply('b', t(9, 4)),
  ]
  expect(id(lines)).toBe(FABLE)
  expect(id([...lines, advisorTool(t(9, 5), 'fable', 'add')]), 'an alias: the next full id').toBe(OPUS)
  expect(id([lines[0]!, advisorTool(t(9, 2), FABLE, 'remove'), lines[4]!]), 'only a remove: the call').toBe(OPUS)

  expect(id([reply('a', t(9, 0)), attachment({ type: 'advisor_tool', available: true, model: FABLE, abbreviated: true, toolChange: 'add' }, t(9, 1))])).toBe(FABLE)

  const fresh = advisorInfo([count([advisorTool(t(9, 0), FABLE, 'add'), line({ id: 'x', model: OPUS, time: t(9, 1), usage: use(1, 1, 0, 0) })])])
  expect([fresh?.name, fresh?.id, fresh?.calls]).toEqual(['Fable 5.2', FABLE, []])

  const main = count([reply('a', t(9, 0))])
  const helper = count([advisorTool(t(9, 1), FABLE, 'add'), line({ id: 'h', model: SONNET, time: t(9, 2), sidechain: true, advisorModel: OPUS, usage: use(1, 1, 0, 0) })], true)
  expect(advisorInfo([main, helper])?.id).toBe(OPUS)
  expect(id([reply('a', t(9, 0)), attachment({ type: 'advisor_tool', available: true, model: FABLE, toolChange: 'add' }, t(9, 1), true)]), 'isSidechain').toBe(OPUS)
})

test(`a kept count holds the new facts in format 2; a format 1 count is read again`, () => {
  expect(COUNT_CACHE_V).toBe(4)
  const c = count([enter(t(9, 0)), advisorTool(t(9, 1), FABLE, 'add'), reply('a', t(9, 2), { usage: use(1, 1, 0, 0, { advisors: [advisorIteration(FABLE, 10, 10, 0, 0)] }) })])
  const back = decodeCount(encodeCount(100, 5, c), 100, 5)
  expect(back?.ultracode).toEqual({ value: true, at: ms(9, 0) })
  expect(back?.advisorTool).toEqual({ value: FABLE, at: ms(9, 1) })
  expect(back?.byId.get('a')?.advisors?.[0]?.id).toBe(FABLE)
  expect(back && advisorInfo([back])).toEqual(advisorInfo([c]))

  const h = decodeCount(encodeCount(1, 1, count([line({ id: 'h', model: SONNET, time: t(9, 0), sidechain: true, usage: use(1, 1, 0, 0) })], true)), 1, 1)
  expect([h?.ultracode, h?.advisorTool, h?.byId.size]).toEqual([null, null, 1])
  const old = JSON.stringify({ v: 1, size: 100, mtimeMs: 5, first: null, last: null, byId: [] })
  expect(decodeCount(old, 100, 5)).toBe(null)
})

test(`advisorHold: the main chat's replies and attached advisor since its last compact boundary`, () => {
  const before = [said('Hi', t(8, 0)), reply('a', t(8, 1)), advisorTool(t(8, 2), OPUS, 'add'), reply('b', t(8, 3))]

  expect(advisorHold(before.join('\n'))).toEqual({ replies: 2, attached: OPUS, boundary: false })

  const after = [
    said('Go on', t(9, 0)),
    reply('c', t(9, 1), { block: { type: 'thinking', thinking: '' }, stop: null }),
    reply('c', t(9, 1, 5)),
    line({ id: 'h', model: SONNET, time: t(9, 2), sidechain: true, usage: use(1, 1, 0, 0) }),
    JSON.stringify({ type: 'assistant', isSidechain: false, timestamp: t(9, 3), message: { model: '<synthetic>', content: [{ type: 'text', text: 'No response requested.' }] } }),
  ]
  expect(advisorHold([...before, boundary(t(8, 30)), ...after].join('\n'))).toEqual({ replies: 2, attached: null, boundary: true })

  const two = [...before, boundary(t(8, 30)), reply('x', t(8, 31)), boundary(t(8, 50)), advisorTool(t(8, 51), FABLE, 'add'), advisorTool(t(8, 52), OPUS, 'remove'), ...after]
  expect(advisorHold(two.join('\n'))).toEqual({ replies: 2, attached: FABLE, boundary: true })

  expect(advisorHold([...before, boundary(t(9, 0))].join('\n'))).toEqual({ replies: 0, attached: null, boundary: true })
  expect(advisorHold(`${[...before, boundary(t(9, 0))].join('\n')}\n`)).toEqual({ replies: 0, attached: null, boundary: true })

  expect(advisorHold([boundary(t(8, 0)), reply('a', t(8, 1))].join('\n'))).toEqual({ replies: 1, attached: null, boundary: true })
})

test(`advisorHold: a helper's boundary, quoted words and broken lines are no boundary; it never throws`, () => {
  const before = [reply('a', t(8, 1)), advisorTool(t(8, 2), OPUS, 'add')]

  expect(advisorHold([...before, boundary(t(8, 30), true), reply('b', t(8, 31))].join('\n'))).toEqual({ replies: 2, attached: OPUS, boundary: false })

  const quoted = said('{"type":"system","subtype":"compact_boundary"}', t(8, 40))
  const nested = JSON.stringify({ type: 'user', isSidechain: false, timestamp: t(8, 41), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] }, toolUseResult: { type: 'system', subtype: 'compact_boundary' } })
  expect(nested.includes('"subtype":"compact_boundary"'), 'the nested words are unescaped').toBe(true)
  expect(advisorHold([...before, quoted, nested, reply('b', t(8, 42))].join('\n'))).toEqual({ replies: 2, attached: OPUS, boundary: false })

  expect(advisorHold([reply('a', t(8, 0)), boundary(t(8, 1)), ...before, quoted, nested].join('\n'))).toEqual({ replies: 1, attached: OPUS, boundary: true })

  const broken = [
    boundary(t(8, 0)),
    reply('a', t(8, 1)),
    boundary(t(8, 2)).slice(0, 120),
    reply('b', t(8, 3)).slice(0, 200),
    '{"type":"assistant" "type":"attachment" "advisor_tool" "subtype":"compact_boundary"',
    '',
    advisorTool(t(8, 4), FABLE, 'add'),
    reply('c', t(8, 5)),
  ]
  expect(advisorHold(broken.join('\n'))).toEqual({ replies: 2, attached: FABLE, boundary: true })

  const last = reply('c', t(8, 33))
  const text = [...before, boundary(t(8, 30)), reply('b', t(8, 31)), advisorTool(t(8, 32), FABLE, 'add'), last].join('\n')
  for (let i = 0; i < text.length; i += 37) expect(() => advisorHold(text.slice(i))).not.toThrow()
  expect(advisorHold(text.slice(text.indexOf('\n') + 1))).toEqual(advisorHold(text))
  expect(advisorHold(text.slice(-last.length))).toEqual({ replies: 1, attached: null, boundary: false })
  expect(advisorHold('')).toEqual({ replies: 0, attached: null, boundary: false })
  expect(advisorHold('\n\n')).toEqual({ replies: 0, attached: null, boundary: false })
  expect(advisorHold(text.replace(/\n/g, '\r\n'))).toEqual(advisorHold(text))
})

test(`isFableModel: any Fable by alias, id or name, whatever the case; never Mythos or another model`, () => {
  for (const m of ['fable', 'FABLE', 'Fable', FABLE, 'Fable 5.2', 'claude-fable-5-3', 'claude-fable-6-0[1m]', 'us.anthropic.claude-fable-5-2-v1:0', 'Claude-Fable-5-2'])
    expect(isFableModel(m), m).toBe(true)
  for (const m of ['claude-mythos-5-2', 'mythos', 'Mythos 5.2', OPUS, SONNET, 'opus', 'fabled', 'claude-fables-1', '']) expect(isFableModel(m), m).toBe(false)
})

const HOUR_020 = 3_600_000

const card020 = (fable: number, fableEnd = '2026-11-13T10:00:00.385Z') => ({
  plan: {
    status: 'ok',
    plan: 'Team',
    windows: [
      { label: '5-hour limit', percentUsed: 28, resetsAt: '2026-11-12T04:40:00.385Z', resetsIn: '4h 48m' },
      { label: 'Weekly · all models', percentUsed: 90, resetsAt: '2026-11-13T10:00:00.385Z', resetsIn: '1d 10h' },
      { label: 'Weekly · Fable', percentUsed: fable, resetsAt: fableEnd, resetsIn: '1d 10h' },
    ],
    extraUsage: { enabled: false, currency: 'USD' },
  },
})

test('fableWindow: the Fable window of the app usage card, on the whole second; none on a card without one (0.20.0)', () => {
  expect(fable020.fableWindow(card020(13))).toEqual({ percent: 13, resetsAt: Date.parse('2026-11-13T10:00:00.000Z') })
  expect(fable020.fableWindow(card020(100)), 'used up').toEqual({ percent: 100, resetsAt: Date.parse('2026-11-13T10:00:00.000Z') })
  const noFable = { plan: { status: 'ok', windows: [{ label: '5-hour limit', percentUsed: 28 }, { label: 'Weekly · all models', percentUsed: 90 }] } }
  expect(fable020.fableWindow(noFable), 'a plan with no Fable window').toBeNull()
  expect(fable020.fableWindow({ plan: { status: 'unavailable', windows: [] } }), 'the card could not be read').toBeNull()
  expect(fable020.fableWindow(undefined), 'no answer').toBeNull()
  expect(fable020.fableWindow({ plan: { status: 'ok', windows: [{ label: 'Weekly · Fable', percentUsed: 7 }] } }), 'no reset time').toEqual({ percent: 7, resetsAt: 0 })
})

test('fableUsable: usable unless the card shows 100% not yet reset, the API refused, or the test word says over; nothing known is usable (0.20.0)', () => {
  const now = Date.parse('2026-11-12T08:00:00.000Z')
  const end = now + 26 * HOUR_020
  const use = fable020.fableUsable
  expect(use(now, null, null), 'nothing read: never a switch on a guess').toEqual({ usable: true, until: 0, why: '' })
  expect(use(now, { percent: null, resetsAt: 0, at: now }, null).usable, 'a plan with no Fable window').toBe(true)
  expect(use(now, { percent: 13, resetsAt: end, at: now }, null).usable, '13%').toBe(true)
  expect(use(now, { percent: 99, resetsAt: end, at: now }, null).usable, '99%').toBe(true)
  expect(use(now, { percent: 100, resetsAt: end, at: now - 5 * HOUR_020 }, null), '100%, even read hours ago: over until the reset').toEqual({ usable: false, until: end, why: 'card' })
  expect(use(end + 1, { percent: 100, resetsAt: end, at: now }, null).usable, 'past its reset time: usable again').toBe(true)
  expect(use(now, { percent: 100, resetsAt: 0, at: now }, null), '100% with no reset time').toEqual({ usable: false, until: 0, why: 'card' })

  expect(use(now, { percent: 97, resetsAt: end, at: now }, { at: now - 1000, resetsAt: end }), 'refused, the card behind: over until the refusal says').toEqual({ usable: false, until: end, why: 'refused' })
  expect(use(end + 1, null, { at: now, resetsAt: end }).usable, 'that window reset').toBe(true)
  expect(use(now + 10 * 60_000, { percent: 40, resetsAt: end, at: now + 5 * 60_000 }, { at: now, resetsAt: 0 }), 'refused with no reset time: over for an hour').toEqual({ usable: false, until: 0, why: 'refused' })
  expect(use(now + 61 * 60_000, { percent: 40, resetsAt: end, at: now + 60 * 60_000 }, { at: now, resetsAt: 0 }).usable, 'an hour later the card decides: usable').toBe(true)
  expect(use(now + 61 * 60_000, { percent: 100, resetsAt: end, at: now + 60 * 60_000 }, { at: now, resetsAt: 0 }), 'or still over').toEqual({ usable: false, until: end, why: 'card' })

  expect(use(now, { percent: 3, resetsAt: end, at: now }, null, { state: 'over', until: end }), 'test: over').toEqual({ usable: false, until: end, why: 'test' })
  expect(use(now, { percent: 100, resetsAt: end, at: now }, { at: now, resetsAt: end }, { state: 'back', until: 0 }).usable, 'test: back').toBe(true)
})

test('fableStep: only a chat on Fable, or one this mod moved, is ever touched (0.20.0)', () => {
  const step = fable020.fableStep
  const mark = { at: 1, from: 'claude-fable-5-2', effort: 'high', carried: false }
  expect(step('claude-fable-5-2', true, null), 'on Fable, Fable usable').toBe('none')
  expect(step('claude-fable-5-2', false, null), 'on Fable, Fable over').toBe('over')
  expect(step('claude-fable-5-2[1m]', false, null), 'the 1M form too').toBe('over')
  expect(step('claude-opus-5-5', false, null), 'the user put it on Opus: never touched').toBe('none')
  expect(step('claude-opus-5-5', true, null), 'nor moved to Fable').toBe('none')
  expect(step('claude-sonnet-5-5', false, null), 'another model').toBe('none')
  expect(step('', false, null), 'model not known').toBe('none')
  expect(step('claude-opus-5-5', false, mark), 'moved by this mod, Fable still over').toBe('none')
  expect(step('claude-opus-5-5', true, mark), 'moved by this mod, Fable usable again').toBe('back')
  expect(step('claude-fable-5-2', false, mark), 'on Fable again after an app restart, Fable still over').toBe('over')
  expect(step('claude-fable-5-2', true, mark), 'on Fable again, Fable usable: the mark goes').toBe('forget')
  expect(step('claude-sonnet-5-5', true, mark), 'the user moved it to a third model: the mark goes').toBe('forget')
  expect(step('claude-sonnet-5-5', false, mark), 'whatever Fable does').toBe('forget')
  expect(fable020.sameModel('claude-opus-5-5[1m]', 'claude-opus-5-5')).toBe(true)
  expect(fable020.sameModel('claude-opus-5-5-20261101', 'claude-opus-5-5')).toBe(true)
  expect(fable020.sameModel('claude-opus-5', 'claude-opus-5-5')).toBe(false)
  expect(fable020.sameModel('', 'claude-opus-5-5')).toBe(false)
  expect([fable020.fableBackModel(mark), fable020.fableBackEffort(mark)], 'back to what it had').toEqual(['claude-fable-5-2', 'high'])
  expect([fable020.fableBackModel({ ...mark, from: 'fable', effort: 'ultra' }), fable020.fableBackEffort({ ...mark, effort: 'ultra' })], 'an alias or an unknown effort: Fable 5.2 at high').toEqual(['claude-fable-5-2', 'high'])
  expect(fable020.fableBackEffort({ ...mark, effort: 'max' }), 'a chat the user had on max goes back to max').toBe('max')
  expect([fable020.FABLE_MODEL, fable020.FABLE_EFFORT, fable020.OVER_MODEL, fable020.OVER_EFFORT], 'the models and efforts').toEqual(['claude-fable-5-2', 'high', 'claude-opus-5-5', 'max'])
})

test('fableRefusalOf: the rows the engine writes at the Fable limit, since the turn began (0.20.0)', () => {
  const since = Date.parse('2026-11-12T08:00:00.000Z')
  const at = (s: number) => new Date(since + s * 1000).toISOString()

  const refused = (when: string, type: string | undefined, resetsAt: number | undefined, apiError = 'model_requires_usage_credits') =>
    JSON.stringify({
      type: 'assistant',
      timestamp: when,
      error: 'rate_limit',
      isApiErrorMessage: true,
      apiErrorStatus: 429,
      apiError,
      apiErrorParams: { rate_limit_info: { status: 'rejected', ...(resetsAt ? { resetsAt } : {}), ...(type ? { rateLimitType: type } : {}), isUsingOverage: false } },
      message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'Fable 5.2 requires usage credits' }] },
    })
  const reply = JSON.stringify({ type: 'assistant', timestamp: at(1), message: { role: 'assistant', model: 'claude-fable-5-2', content: [{ type: 'text', text: 'the words seven_day_overage_included in a reply are no refusal' }] } })
  const of = fable020.fableRefusalOf
  expect(of('', since), 'nothing').toBeNull()
  expect(of(reply, since), 'a reply that only names it').toBeNull()
  expect(of([reply, refused(at(5), 'seven_day_overage_included', 1794650400)].join('\n'), since), 'refused, with the Fable window and its reset').toEqual({ kind: 'refused', resetsAt: 1794650400000 })
  expect(of(refused(at(5), undefined, undefined), since), 'refused, no window named').toEqual({ kind: 'refused', resetsAt: 0 })
  expect(of(refused(at(5), 'five_hour', 1794650400), since), "another window's reset time says nothing of Fable's").toEqual({ kind: 'refused', resetsAt: 0 })
  expect(of(refused(at(5), 'seven_day_overage_included', 1794650400, 'usage_limit_reached'), since), 'a limit row that names the Fable window').toEqual({ kind: 'refused', resetsAt: 1794650400000 })
  expect(of(refused(at(5), undefined, undefined, 'consent_unanswered'), since), "the engine's question went unanswered").toEqual({ kind: 'refused', resetsAt: 0 })
  expect(of(refused(at(5), 'five_hour', 1794650400, 'usage_limit_reached'), since), 'the 5-hour limit is not the Fable limit').toBeNull()
  expect(of(refused(at(-60), 'seven_day_overage_included', 1794650400), since), 'a row from before this turn').toBeNull()
  const swapped = JSON.stringify({ type: 'system', subtype: 'model_consent_fallback', timestamp: at(3), content: 'Switched to Opus 5.5 for this session', originalModel: 'claude-fable-5-2', originalModelName: 'Fable 5.2', fallbackModel: 'claude-opus-5-5' })
  expect(of(swapped, since), "the engine's own move").toEqual({ kind: 'swapped', from: 'claude-fable-5-2', to: 'claude-opus-5-5' })
  expect(of(`${swapped}\n{"broken model_consent_fallback`, since), 'a broken line is passed over').toEqual({ kind: 'swapped', from: 'claude-fable-5-2', to: 'claude-opus-5-5' })
})

test('fableLine and the test word: the panel line in plain words, AM or PM, no long dash (0.20.0)', () => {
  const now = new Date(2026, 10, 12, 8, 0, 0).getTime()
  const today = new Date(2026, 10, 12, 21, 30, 0).getTime()
  const friday = new Date(2026, 10, 13, 15, 30, 0).getTime()
  expect(fable020.fableLine(today, now)).toBe('Fable usage over: Opus 5.5 · Max until 9:30 PM')
  expect(fable020.fableLine(friday, now), 'another day: the day too').toBe('Fable usage over: Opus 5.5 · Max until Fri 3:30 PM')
  expect(fable020.fableLine(0, now), 'no reset time known').toBe('Fable usage over: Opus 5.5 · Max')
  expect(fable020.fableLine(now - 1, now), 'a reset time already past').toBe('Fable usage over: Opus 5.5 · Max')
  for (const s of [fable020.fableLine(friday, now), fable020.FABLE_CARRY_ON]) expect(s, 'no long dash').not.toContain(String.fromCharCode(0x2014))
  expect(fable020.FABLE_CARRY_ON.startsWith('/'), 'never a slash first: the host refuses that message').toBe(false)
  expect(fable020.FABLE_CARRY_ON).toContain('Opus 5.5 at max effort')
  expect(fable020.fableOverrideOf('{"state":"over","until":123}')).toEqual({ state: 'over', until: 123 })
  expect(fable020.fableOverrideOf('{"state":"back"}')).toEqual({ state: 'back', until: 0 })
  expect(fable020.fableOverrideOf('{"state":"maybe"}'), 'any other word').toBeNull()
  expect(fable020.fableOverrideOf('not json'), 'not JSON').toBeNull()
})
