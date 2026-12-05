import { expect, test } from 'claude-code/testing'
import {
  GEMINI_ACP_TYPE,
  apiHelper,
  chatSplit,
  chatTotals,
  dropModelTag,
  geminiHelper,
  geminiName,
  geminiWorkerName,
  gptHelper,
  outsideModel,
  responseCounter,
  setOutsidePrices,
  shortModel,
} from './rail'

const NEON = 'gemini-4-neon'
const line = (model: string, id = 'r') =>
  JSON.stringify({ type: 'assistant', effort: 'high', message: { id, model, usage: { input_tokens: 500000, output_tokens: 100000 } } })

test('ACP model ids and worker names read as Gemini, without taking other providers or Claude', () => {
  expect(shortModel(NEON)).toBe('Gemini 4 Neon')
  expect(shortModel('gemini-3-8-flash')).toBe('Gemini 3.8 Flash')
  expect(shortModel('google:gemini-4-carbon')).toBe('Gemini 4 Carbon')
  expect(shortModel('google#3f2a9c1b:gemini-4-hydrogen')).toBe('Gemini 4 Hydrogen')
  expect(shortModel('claude-api:claude-opus-5-5')).toBe('Opus 5.5')
  expect(geminiName('gemini-pro-orchestrator-neon')).toBe('Orchestrator Neon')
  expect(geminiName('gemini-pro-orchestrator')).toBe('Orchestrator Carbon')
  expect(geminiName('gemini-pro-orchestrator-argon')).toBe('Orchestrator Argon')
  expect(geminiWorkerName('gemini-4-neon-google@xhigh')).toBe('Gemini 4 Neon')
  expect(geminiWorkerName('gpt-6-sol')).toBe('')
  expect(geminiWorkerName('claude-opus-5-5-claude-api')).toBe('')
  for (const id of [NEON, 'gemini-4-hydrogen', 'gemini-pro-orchestrator-argon', 'gemini-5-zinc-preview']) expect(outsideModel(id)).toBe(true)
  for (const id of ['other:gemini-3.8-flash', 'claude-opus-5-5', 'claude-api:claude-opus-5-5', 'qwen3:8b']) expect(outsideModel(id)).toBe(false)
})

test('an ACP Gemini helper reads its marker like a GPT helper, and other markers stay theirs', () => {
  expect(geminiHelper('[[ripple: gemini-4-neon@low]]\nDo X')).toEqual({ model: 'Gemini 4 Neon', effort: 'low', type: GEMINI_ACP_TYPE })
  expect(geminiHelper('[[ripple: gemini-3-8-flash]]\nDo X')).toEqual({ model: 'Gemini 3.8 Flash', effort: 'high', type: GEMINI_ACP_TYPE })
  expect(geminiHelper('[[ripple: gemini-pro-orchestrator-neon@medium]]\nDo X')?.model).toBe('Orchestrator Neon')
  expect(geminiHelper('[[ripple: gpt-6-sol@high]]\nDo X')).toBeNull()
  expect(geminiHelper('[[ripple: claude-opus-5-5-claude-api@high]]\nDo X')).toBeNull()
  expect(geminiHelper('Do X')).toBeNull()
  expect(gptHelper('[[ripple: gemini-4-neon@low]]\nDo X')).toBeNull()
  expect(apiHelper('[[ripple: gemini-4-neon@low]]\nDo X', 'gemini-4-neon')).toBeNull()
  expect(GEMINI_ACP_TYPE).not.toBe('Antigravity')
  expect(dropModelTag('Neon·low · Fix the panel')).toBe('Fix the panel')
  expect(dropModelTag('(Neon)·high · Plan the job')).toBe('Plan the job')
})

test('a Claude API helper reads under ClaudeRipple real worker names too', () => {
  expect(apiHelper('[[ripple: claude-opus-5-5-claude-api@medium]]\nDo X')).toEqual({ model: 'Opus 5.5', effort: 'medium', type: 'Claude API' })
  expect(apiHelper('Do X', 'claude-sonnet-5-5-claude-api')).toEqual({ model: 'Sonnet 5.5', effort: '', type: 'Claude API' })
  expect(apiHelper('Do X', 'claude-opus-5-5')).toBeNull()
})

test('an ACP Gemini lead keeps its list estimate in its row, matching the chat total; never a Claude price', () => {
  const count = responseCounter()
  count.push(line(NEON) + '\n')
  const file = count.end()
  expect(file.byId.get('r')?.usd).toBe(0)
  expect(chatSplit([file]).rows[0]?.priced).toBe(false)
  expect(chatSplit([file]).rows[0]?.usd).toBe(0)
  setOutsidePrices({ [NEON]: { input: 2, cached: 1, output: 5, via: 'gemini' } })
  try {
    const row = chatSplit([file]).rows[0]
    expect([row?.name, row?.model, row?.effort, row?.role, row?.api, row?.priced, row?.usd]).toEqual(['Gemini 4 Neon', NEON, 'High', 'lead', true, true, 1.5])
    expect(chatTotals([file]).usd).toBe(1.5)
    expect(chatSplit([file]).usd).toBe(1.5)
  } finally {
    setOutsidePrices({})
  }
})

test('an ACP Gemini helper has its marker effort, not the parent one, and the reply model wins', () => {
  const marker = JSON.stringify({ type: 'user', message: { content: '[[ripple: gemini-4-neon@low]]\nDo X' } })
  const count = responseCounter(true)
  count.push(marker + '\n' + line(NEON) + '\n')
  const row = chatSplit([count.end()]).rows[0]
  expect([row?.name, row?.effort, row?.role, row?.api]).toEqual(['Gemini 4 Neon', 'Low', 'helpers', true])
  const fallback = responseCounter(true)
  fallback.push(marker + '\n' + line('claude-sonnet-5-5') + '\n')
  const claude = chatSplit([fallback.end()]).rows[0]
  expect([claude?.name, claude?.api]).toEqual(['Sonnet 5.5', undefined])
})
