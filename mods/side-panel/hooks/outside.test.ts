import { expect, test } from 'claude-code/testing'
import {
  COUNT_CACHE_V,
  HELPER_COUNT_MARKS,
  chatSplit,
  chatgptAccounts,
  chatgptDown,
  chatgptLine,
  chatgptReadAt,
  chatgptWindows,
  geminiWindows,
  outsideText,
  outsideTable,
  readingAge,
  geminiLine,
  chatTotals,
  geminiCall,
  operaCall,
  backgroundTaskId,
  cardsNamedIn,
  commandKey,
  apiCredit,
  apiConfigFrom,
  apiPeriod,
  apiFileFrom,
  API_CONFIG_DEFAULT,
  apiUpdatedText,
  pastGeminiCalls,
  geminiProgress,
  agyProcessList,
  agyRunning,
  agyPlaces,
  agyDataPlaces,
  psAgyList,
  usageSummary,
  geminiAsked,
  geminiEnding,
  geminiName,
  geminiTranscript,
  geminiRunsCount,
  gptHelper,
  apiHelper,
  dropModelTag,
  gptName,
  outsideModel,
  outsidePricesFrom,
  outsideUsd,
  responseCounter,
  setOutsidePrices,
  rippleMarker,
  shortModel,
} from './rail'

const OPUS = 'claude-opus-5-5'
const GPT = 'gpt-5.6-luna'

function reply(id: string, model: string, usage: object, helper = false): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp: '2026-11-27T10:00:00.000Z',
    isSidechain: helper,
    ...(helper ? { agentId: 'gpt-helper' } : {}),
    effort: 'max',
    advisorModel: OPUS,
    message: { id, model, role: 'assistant', content: [{ type: 'text', text: 'Done.' }], usage },
  })
}

test('GPT ids name their model, including dotted versions, agent ids and marker effort', () => {
  expect(gptName('gpt-5.6-luna')).toBe('GPT-5.6 Luna')
  expect(gptName('gpt-5-6-luna')).toBe('GPT-5.6 Luna')
  expect(gptName('gpt-5-6-luna-abc12345')).toBe('GPT-5.6 Luna')
  expect(gptName('gpt-6-sol')).toBe('GPT-6 Sol')
  expect(gptName('gpt-6-1-sol')).toBe('GPT-6.1 Sol')
  expect(gptName('gpt-6-astra@high')).toBe('GPT-6 Astra')
  expect(gptName(OPUS)).toBe('')
})

test('Gemini ids name their model without effort, and never name GPT', () => {
  expect(geminiName('gemini-4-neon-high')).toBe('Gemini 4 Neon')
  expect(geminiName('gemini-3.8-flash-high')).toBe('Gemini 3.8 Flash')
  expect(geminiName('gemini-4-hydrogen-xhigh')).toBe('Gemini 4 Hydrogen')
  expect(geminiName('gpt-6-sol')).toBe('')
})

test('outside models have their own short names while Claude keeps its name', () => {
  expect(shortModel(OPUS)).toBe('Opus 5.5')
  expect(shortModel(GPT)).toBe('GPT-5.6 Luna')
  expect(shortModel('gemini-4-carbon-high')).toBe('Gemini 4 Carbon')
  expect(outsideModel(GPT)).toBe(true)
  expect(outsideModel('gemini-4-carbon-high')).toBe(true)
  expect(outsideModel(OPUS)).toBe(false)
  expect(COUNT_CACHE_V).toBe(4)
})

test('a Ripple marker must start the prompt and carries its model and effort', () => {
  expect(rippleMarker('[[ripple: gpt-6-sol@high]]\nDo X')).toEqual({ name: 'gpt-6-sol', effort: 'high' })
  expect(rippleMarker('Do X')).toBeNull()
  expect(rippleMarker('Do X\n[[ripple: gpt-6-sol@high]]')).toBeNull()
  expect(rippleMarker('\n[[ripple: gpt-6-sol@high]]\nDo X')).toBeNull()
})

test('a GPT helper uses its marker and defaults to high effort', () => {
  expect(gptHelper('[[ripple: gpt-5-6-luna@low]]\nDo X')).toEqual({ model: 'GPT-5.6 Luna', effort: 'low', type: 'ChatGPT' })
  expect(gptHelper('[[ripple: gpt-6-sol]]\nDo X')).toEqual({ model: 'GPT-6 Sol', effort: 'high', type: 'ChatGPT' })
  expect(gptHelper('Do X')).toBeNull()
  expect(dropModelTag('Luna·low · live card test')).toBe('live card test')
  expect(dropModelTag('Sol·in.example.user·high · Fix the panel')).toBe('Fix the panel')
  expect(dropModelTag('Build the landing page')).toBe('Build the landing page')
  expect(dropModelTag('Luna·low · ')).toBe('Luna·low · ')
  expect(gptHelper('[[ripple: claude-opus-5-5@high]]\nDo X')).toBeNull()
})

test('Gemini calls read PowerShell paths, prompts, model options and effort', () => {
  const executable = String.raw`& 'C:\Users\user\AppData\Local\agy\bin\agy.exe' -p "Say hi" --print-timeout 10m`
  expect(geminiCall(executable)).toEqual({ model: 'Gemini 4 Neon', effort: 'high', prompt: 'Say hi' })
  expect(geminiCall(`${executable} --model gemini-4-carbon-high`)).toEqual({ model: 'Gemini 4 Carbon', effort: 'high', prompt: 'Say hi' })
  expect(geminiCall(String.raw`cd "C:\x" && agy -p 'hello there' --model=gemini-3.8-flash-high`)).toEqual({ model: 'Gemini 3.8 Flash', effort: 'high', prompt: 'hello there' })
  expect(geminiCall("$S='C:\\x'; $p = @'\nReview a change.\nRead only.\n'@; & 'C:\\a\\agy.exe' -p $p --model gemini-4-neon-high --print-timeout 20m")).toEqual({ model: 'Gemini 4 Neon', effort: 'high', prompt: 'Review a change. Read only.' })
  expect(geminiCall('$q = "Say hi"; agy -p $q')?.prompt).toBe('Say hi')
  expect(geminiCall('agy -p $unset')?.prompt).toBe('$unset')
  expect(geminiCall('agy models')).toBeNull()
  expect(geminiCall('echo agyle -p x')).toBeNull()
  expect(geminiCall('git log -p')).toBeNull()

  expect(geminiCall("cd $env:TEMP; & 'C:\\agy\\agy.exe' -p @'\nResearch task, read-only.\nWrite one file.\n'@ --print-timeout 10m")?.prompt).toBe('Research task, read-only. Write one file.')
})

test('0.26.2: earlier Gemini calls are found in the chat record, and a run shows its steps', () => {
  const use = (id: string, name: string, command: string, at: string) =>
    JSON.stringify({ timestamp: at, message: { content: [{ type: 'tool_use', id, name, input: { command } }] } })
  const chat = [
    use('t2', 'PowerShell', "& 'C:\\agy\\agy.exe' -p \"Second\" --model gemini-3.8-flash-high", '2026-11-27T10:00:00Z'),
    use('t1', 'Bash', 'agy -p "First question"', '2026-11-27T09:00:00Z'),
    use('t3', 'Bash', 'grep -n "agy" notes.md', '2026-11-27T11:00:00Z'),
    use('t1', 'Bash', 'agy -p "First question"', '2026-11-27T09:00:00Z'),
  ].join('\n')
  expect(pastGeminiCalls(chat).map(c => [c.id, c.prompt])).toEqual([['t1', 'First question'], ['t2', 'Second']])
  const row = (calls: string[]) =>
    JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', model: 'gemini-4-neon-high', tool_calls: calls.map(name => ({ name })) })
  const tool = JSON.stringify({ source: 'MODEL', type: 'GENERIC', status: 'DONE' })
  expect(geminiProgress([row(['search_web', 'read_url_content']), tool, tool].join('\n'))).toEqual({ steps: 2, last: 'read_url_content', done: false })
  expect(geminiProgress([row(['search_web']), tool, row([])].join('\n'))).toEqual({ steps: 1, last: 'search_web', done: true })

  expect(agyProcessList('1795000000000|"C:\\agy.exe" -p "a | b"\r\n\r\nnot a row\r\n')).toEqual([{ at: 1795000000000, cmd: '"C:\\agy.exe" -p "a | b"' }])
})

test('Antigravity transcripts match their first user prompt and sum only completed model usage', () => {
  const row = (value: object) => JSON.stringify(value)
  const lines = [
    row({ step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', content: '<USER_REQUEST>\nExplain  the result\nplease\n</USER_REQUEST>\n<ADDITIONAL_METADATA>ignored</ADDITIONAL_METADATA>' }),
    row({ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-11-27T13:22:17Z', model: 'gemini-4-neon-high', input_tokens: 2317, cache_read_tokens: 13592, output_tokens: 952 }),
    row({ step_index: 2, source: 'MODEL', type: 'GENERIC', status: 'DONE', created_at: '2026-11-27T13:22:18Z', content: 'A tool result' }),
    row({ step_index: 3, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-11-27T13:22:19Z', model: 'gemini-4-carbon-medium', input_tokens: 10, cache_read_tokens: 30, output_tokens: 20 }),
    row({ step_index: 4, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'ERROR', created_at: '2026-11-27T13:22:20Z', model: 'gemini-4-neon-high', input_tokens: 999, cache_read_tokens: 999, output_tokens: 999 }),
  ].join('\n') + '\n{incomplete'
  expect(geminiTranscript(lines, 'Explain the result please')).toEqual([
    { model: 'gemini-4-neon-high', input: 2317, cached: 13592, output: 952, at: Date.parse('2026-11-27T13:22:17Z') },
    { model: 'gemini-4-carbon-medium', input: 10, cached: 30, output: 20, at: Date.parse('2026-11-27T13:22:19Z') },
  ])
  expect(geminiTranscript(lines, 'A different request')).toBeNull()
})

test('Gemini steps appear in total and By model with effort and an API estimate', () => {
  setOutsidePrices({ 'gemini-4-neon': { input: 2, cached: 0.5, output: 8, via: 'gemini' } })
  try {
    const run = { id: 'run-one', at: Date.parse('2026-11-27T13:22:00Z'), steps: [
      { model: 'gemini-4-neon-high', input: 1_000_000, cached: 2_000_000, output: 1_000_000, at: Date.parse('2026-11-27T13:22:17Z') },
      { model: 'gemini-4-neon-high', input: 10, cached: 20, output: 30, at: Date.parse('2026-11-27T13:22:19Z') },
    ] }
    const file = geminiRunsCount([run])
    expect(file.byId.size).toBe(2)
    expect(file.byId.get('gemini:run-one:0')?.usage).toEqual({ input_tokens: 1_000_000, cache_read_input_tokens: 2_000_000, output_tokens: 1_000_000 })
    const first = file.byId.get('gemini:run-one:0')
    expect([first?.name, first?.model, first?.effort, first?.helper, first?.usd, first?.apiUsd, first?.tokens]).toEqual(['Gemini 4 Neon', 'gemini-4-neon', 'high', true, 0, 11, 4_000_000])
    expect(chatTotals([file]).tokens).toBe(4_000_060)
    expect(chatTotals([file]).usd).toBe(11 + (10 * 2 + 20 * 0.5 + 30 * 8) / 1e6)
    const row = chatSplit([file]).rows[0]
    expect([row?.name, row?.model, row?.effort, row?.role, row?.api, row?.priced, row?.usd]).toEqual(['Gemini 4 Neon', 'gemini-4-neon', 'High', 'helpers', true, true, chatTotals([file]).usd])
    expect(outsideUsd('gemini-4-neon-high', first!.usage!)).toBe(11)
    const noSuffix = geminiRunsCount([{ id: 'run-two', at: run.at, steps: [
      { model: 'gemini-4-neon', input: 1, cached: 2, output: 3, at: run.at },
      { model: 'gemini-4-neon-low', input: 1, cached: 2, output: 3, at: run.at + 1 },
    ] }])
    expect(chatSplit([noSuffix]).rows[0]?.effort).toBe('High, Low')
  } finally {
    setOutsidePrices({})
  }
})

test('a GPT helper reply counts tokens, costs no Claude dollars, and has its own helpers row', () => {
  const claudeUsage = { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 }
  const gptUsage = {
    input_tokens: 20, output_tokens: 200, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0,
    iterations: [{ type: 'advisor_message', model: OPUS, input_tokens: 10, output_tokens: 10 }],
  }
  const lead = responseCounter()
  lead.push(`${reply('lead', OPUS, claudeUsage)}\n`)
  const main = lead.end()
  const helper = responseCounter(true)
  helper.push(`${reply('helper', GPT, gptUsage, true)}\n`)
  const outside = helper.end().byId.get('helper')
  expect(outside?.usd).toBe(0)
  expect(outside?.apiUsd).toBeUndefined()
  expect(outside?.tokens).toBe(2220)
  expect([outside?.model, outside?.name, outside?.effort, outside?.helper]).toEqual([GPT, 'GPT-5.6 Luna', '', true])
  expect(outside?.advisors).toEqual([])

  const helperFile = responseCounter(true)
  helperFile.push(`${reply('helper', GPT, gptUsage, true)}\n`)
  const files = [main, helperFile.end()]
  const total = chatTotals(files)
  expect(total.usd).toBe(main.byId.get('lead')?.usd)
  expect(total.usd).toBeGreaterThan(0)
  expect(total.tokens).toBe(3330)
  const split = chatSplit(files)
  expect(split.usd).toBe(total.usd)
  expect(split.tokens).toBe(total.tokens)
  const gptRow = split.rows.find(row => row.model === GPT)
  expect([gptRow?.name, gptRow?.role, gptRow?.usd, gptRow?.effort, gptRow?.tokens, gptRow?.api, gptRow?.priced]).toEqual(['GPT-5.6 Luna', 'helpers', 0, '', 2220, true, false])
})

test('a GPT helper gets effort from its first Ripple marker, not its reply line', () => {
  const marker = (id: string, prompt: string) => JSON.stringify({ type: 'user', message: { id, content: prompt } })
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 1, cache_creation_input_tokens: 0 }
  const lines = [marker('first', '[[ripple: gpt-5-6-luna@low]]\nDo X'), reply('gpt-low', GPT, usage, true), marker('later', '[[ripple: gpt-5-6-luna@max]]\nDo Y'), reply('gpt-still-low', GPT, usage, true)]
  const filtered = lines.filter(l => HELPER_COUNT_MARKS.some(m => l.includes(m)))
  expect(filtered).toHaveLength(lines.length)
  const helper = responseCounter(true)
  helper.push(`${filtered.join('\n')}\n`)
  const file = helper.end()
  expect([file.byId.get('gpt-low')?.effort, file.byId.get('gpt-still-low')?.effort]).toEqual(['low', 'low'])
  expect(chatSplit([file]).rows[0]?.effort).toBe('Low')
  const defaultEffort = responseCounter(true)
  defaultEffort.push(`${marker('first', '[[ripple: gpt-5-6-luna]]\nDo X')}\n${reply('gpt-high', GPT, usage, true)}\n`)
  expect(defaultEffort.end().byId.get('gpt-high')?.effort).toBe('high')
})

test('LiteLLM prices prefer direct keys, then Gemini and Vertex, then reseller, with cache fallback', () => {
  const entry = (input: number, output: number, provider: string, cached: number | null = null) => ({ input_cost_per_token: input / 1e6, output_cost_per_token: output / 1e6, cache_read_input_token_cost: cached === null ? null : cached / 1e6, litellm_provider: provider })
  const prices = outsidePricesFrom({
    'reseller/gpt-5.6-luna': entry(90, 90, 'reseller'),
    'gpt-5.6-luna': entry(2, 8, 'openai', 0.5),
    'vertex_ai/gemini-4-carbon': entry(3, 12, 'vertex_ai'),
    'gemini/gemini-4-carbon': entry(1, 5, 'gemini'),
    'perplexity/google/gemini-4-neon': entry(4, 20, 'perplexity'),
    'vertex_ai/gemini-4-argon': entry(2, 9, 'vertex_ai'),
    'reseller/other': entry(1, 1, 'reseller'),
  })
  expect(prices[GPT]).toEqual({ input: 2, cached: 0.5, output: 8, via: 'openai' })
  expect(prices['gemini-4-carbon']).toEqual({ input: 1, cached: 1, output: 5, via: 'gemini' })
  expect(prices['gemini-4-argon']?.via).toBe('vertex_ai')
  expect(prices['gemini-4-neon']?.via).toBe('perplexity')
  expect(prices.other).toBeUndefined()
  const usage = { input_tokens: 1_000_000, cache_read_input_tokens: 2_000_000, cache_creation_input_tokens: 3_000_000, output_tokens: 4_000_000 }
  expect(outsideUsd(GPT, usage)).toBeNull()
  setOutsidePrices(prices)
  try {
    expect(outsideUsd(GPT, usage)).toBe(41)
    expect(outsideUsd('gpt-5-6-luna-abc12345', usage)).toBe(41)
    expect(outsideUsd('gemini-4-neon-high-abc12345', usage)).toBe(104)
    expect(outsideUsd('gpt-99-unknown', usage)).toBeNull()
  } finally {
    setOutsidePrices({})
  }
})

test('an already counted reply picks up a price when the shared table refreshes', () => {
  const helper = responseCounter(true)
  helper.push(`${reply('old', GPT, { input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, true)}\n`)
  const file = helper.end()
  expect(file.byId.get('old')?.apiUsd).toBeUndefined()
  setOutsidePrices({ [GPT]: { input: 2, cached: 0.5, output: 8, via: 'openai' } })
  try {
    expect(chatTotals([file]).usd).toBe(2)
    expect(chatSplit([file]).rows[0]?.usd).toBe(2)
  } finally {
    setOutsidePrices({})
  }
})

test('a priced GPT helper adds its API estimate to the total and the all-on comparison', () => {
  setOutsidePrices({ [GPT]: { input: 2, cached: 0.5, output: 8, via: 'openai' } })
  try {
    const lead = responseCounter()
    lead.push(`${reply('lead', OPUS, { input_tokens: 100, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })}\n`)
    const helper = responseCounter(true)
    const gptUsage = { input_tokens: 100_000, cache_read_input_tokens: 200_000, cache_creation_input_tokens: 300_000, output_tokens: 400_000 }
    helper.push(`${reply('gpt-1', GPT, gptUsage, true)}\n`)
    helper.push(`${reply('gpt-2', GPT, gptUsage, true)}\n`)
    const main = lead.end()
    const outside = helper.end()
    expect(outside.byId.get('gpt-1')?.apiUsd).toBe(4.1)
    expect(outside.byId.get('gpt-1')?.usd).toBe(0)
    const files = [main, outside]
    const total = chatTotals(files)
    const split = chatSplit(files)
    expect(total.usd).toBe((main.byId.get('lead')?.usd ?? 0) + 8.2)
    expect(split.usd).toBe(total.usd)
    const gptRow = split.rows.find(row => row.model === GPT)
    expect([gptRow?.api, gptRow?.priced, gptRow?.usd]).toEqual([true, true, 8.2])
    expect(split.allOnLead?.name).toBe('Opus 5.5')
    expect(split.allOnLead?.usd).toBeGreaterThan(split.usd)
  } finally {
    setOutsidePrices({})
  }
})

test('chatgptLine reads both ChatGPT windows, and says when ChatGPT is signed out', () => {
  const ready = { needsReauth: false, state: 'ready' }
  const limits = {
    primary: { used_percent: 2, window_minutes: 300 },
    secondary: { used_percent: 0.4, window_minutes: 10080 },
  }
  const status = (accounts: object[], quota: object | null) => ({
    chatgpt: { quota: { 'chatgpt-subscription': quota }, accounts: { 'chatgpt-subscription': accounts } },
  })
  expect(chatgptLine(status([ready], { rate_limits: limits }))).toBe('ChatGPT: 5h 2% · Weekly 0%')
  expect(chatgptDown(status([ready], { rate_limits: limits }))).toBe(false)

  expect(chatgptLine(status([ready], null))).toBe('')

  const out = status([{ needsReauth: true, state: 'needs-login' }], null)
  expect(chatgptDown(out)).toBe(true)
  expect(chatgptLine(out)).toBe('ChatGPT: signed out, sign in to ClaudeRipple again')

  expect(chatgptLine({})).toBe('')
  expect(chatgptDown({})).toBe(false)
})

function accountStatus(accounts: object[], activeQuota?: object) {
  return { chatgpt: { accounts: { 'chatgpt-subscription': accounts }, quota: { 'chatgpt-subscription': activeQuota } } }
}

test('two ready ChatGPT accounts keep their own windows and reading times in status order', () => {
  const plus = { at: 12001, rate_limits: {
    primary: { used_percent: 2.4, window_minutes: 300, reset_at: 30 },
    secondary: { used_percent: 0, window_minutes: 10080, reset_at: 90 },
  } }
  const team = { at: 23002, rate_limits: {
    primary: { used_percent: 71.6, reset_at: 40 }, secondary: { used_percent: 31, reset_at: 99 },
  } }
  const ready = { state: 'ready', needsReauth: false, paused: false }
  expect(chatgptAccounts(accountStatus([
    { ...ready, id: 'z', email: 'z@example.com', label: 'Plus', quota: plus },
    { ...ready, email: 'a@example.com', label: 'Team', quota: team },
  ], plus))).toEqual([
    { id: 'z', label: 'z@example.com', signedIn: true, subscribed: false, down: false, readAt: 12001, windows: [
      { name: '5h', pct: 2, resetAt: 30000 }, { name: 'Weekly', pct: 0, resetAt: 90000 },
    ] },
    { id: 'a@example.com', label: 'a@example.com', signedIn: true, subscribed: false, down: false, readAt: 23002, windows: [
      { name: '5h', pct: 72, resetAt: 40000 }, { name: 'Weekly', pct: 31, resetAt: 99000 },
    ] },
  ])
})

test('a ChatGPT account that needs sign-in keeps its last reading without marking its neighbour down', () => {
  const quota = { at: 7000, rate_limits: { secondary: { used_percent: 42, reset_at: 88 } } }
  const rows = chatgptAccounts(accountStatus([{ id: 'one' }, { id: 'two', label: 'Team', needsReauth: true, quota }]))
  expect(rows[0]?.down).toBe(false)
  expect(rows[1]).toEqual({ id: 'two', label: 'Team', signedIn: false, subscribed: false, down: true, readAt: 7000, windows: [{ name: 'Weekly', pct: 42, resetAt: 88000 }] })
})

test('a paused ChatGPT account is down even when it does not need sign-in', () => {
  expect(chatgptAccounts(accountStatus([{ id: 'paused', paused: true, needsReauth: false }]))[0]?.down).toBe(true)
})

test('a ChatGPT account in needs-login state is down, as chatgptDown already says', () => {
  expect(chatgptAccounts(accountStatus([{ id: 'login', state: 'needs-login', needsReauth: false, paused: false }]))[0]?.down).toBe(true)
})

test('ChatGPT sign-in and subscription are independent, including for paused accounts', () => {
  const accounts = chatgptAccounts(accountStatus([
    { paused: true, needsReauth: false, planType: 'FrEe' },
    { state: 'needs-login', needsReauth: false, planType: 'Plus' },
    { state: 'ready', needsReauth: true, planType: 'team' },
    { state: 'needs-login', planType: '   ' },
    { needsReauth: true, planType: 1 },
  ]))
  expect(accounts.map(a => [a.signedIn, a.subscribed])).toEqual([
    [true, false], [false, true], [false, true], [false, false], [false, false],
  ])
})

test('a ChatGPT account paused by flag or by state is down but still signed in', () => {
  const accounts = chatgptAccounts(accountStatus([{ paused: true }, { state: 'paused' }, { state: 'ready' }]))
  expect(accounts.map(a => [a.signedIn, a.down])).toEqual([[true, true], [true, true], [true, false]])
})

test('an empty or missing ChatGPT account list has no readings', () => {
  expect(chatgptAccounts(accountStatus([]))).toEqual([])
  expect(chatgptAccounts(null)).toEqual([])
  expect(chatgptAccounts({ chatgpt: { accounts: {} } })).toEqual([])
})

test('an account without quota stays listed and does not borrow the active quota', () => {
  const active = { at: 12345, rate_limits: { primary: { used_percent: 82, window_minutes: 300 } } }
  expect(chatgptAccounts(accountStatus([{ id: 'waiting' }], active))).toEqual([
    { id: 'waiting', label: 'waiting', signedIn: true, subscribed: false, down: false, readAt: 0, windows: [] },
  ])
})

test('geminiLine reads the Gemini group of Antigravity usage, used percent rounded', () => {
  const answer = {
    status: 'SUCCESS',
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Gemini Models',
            buckets: [
              { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.9868569374084473, reset_time: '2026-12-04T06:19:06Z' },
              { id: 'gemini-5h', window: '5h', remaining_fraction: 0.9995675086975098, reset_time: '2026-11-27T18:07:07Z' },
            ],
          },
          { name: 'Claude and GPT models', buckets: [{ id: '3p-5h', window: '5h', remaining_fraction: 0.2 }] },
        ],
      },
    },
  }
  expect(geminiLine(answer)).toBe('Gemini: 5h 0% · Weekly 1%')

  expect(geminiLine({ command: { data: { groups: [answer.command.data.groups[1]] } } })).toBe('')
  expect(geminiLine({})).toBe('')
})

test('0.27.0: each usage line says its age once it is 2 minutes old, and the ChatGPT reading time is ClaudeRipple\'s', () => {
  const now = 1_795_789_200_000
  expect(readingAge(now - 90_000, now)).toBe('')
  expect(readingAge(now - 4 * 60_000 - 5000, now)).toBe(' (4 min ago)')
  expect(readingAge(now - 75 * 60_000, now)).toBe(' (1 h ago)')
  expect(readingAge(0, now)).toBe('')
  expect(chatgptReadAt({ chatgpt: { quota: { 'chatgpt-subscription': { at: 1795789140991 } } } })).toBe(1795789140991)
  expect(chatgptReadAt({ chatgpt: {} })).toBe(0)
})

test('0.27.1: each window says when it resets; a window past its reset reads 0%', () => {
  const now = new Date(2026, 10, 28, 9, 0).getTime()
  const status = { chatgpt: { quota: { 'chatgpt-subscription': { rate_limits: {
    primary: { used_percent: 100, window_minutes: 300, reset_at: new Date(2026, 10, 28, 12, 55).getTime() / 1000 },
    secondary: { used_percent: 29, window_minutes: 10080, reset_at: new Date(2026, 11, 1, 11, 49).getTime() / 1000 },
  } } } } }
  const gpt = chatgptWindows(status)
  expect(outsideText('ChatGPT', gpt, now)).toBe('ChatGPT: 5h 100%, resets 12:55 PM · Weekly 29%, resets Tue 11:49 AM')

  expect(outsideText('ChatGPT', gpt, new Date(2026, 10, 28, 13, 0).getTime())).toBe('ChatGPT: 5h 0% · Weekly 29%, resets Tue 11:49 AM')
  const answer = { command: { data: { groups: [{ name: 'Gemini Models', buckets: [
    { window: 'weekly', remaining_fraction: 0.71, reset_time: new Date(2026, 11, 4, 11, 49).toISOString() },
    { window: '5h', remaining_fraction: 0, reset_time: new Date(2026, 10, 28, 12, 50).toISOString() },
  ] }] } } }
  expect(outsideText('Gemini', geminiWindows(answer), now)).toBe('Gemini: 5h 100%, resets 12:50 PM · Weekly 29%, resets Fri 11:49 AM')
  expect(outsideText('Gemini', [], now)).toBe('')
})

test('provider rings distinguish a fresh 0% from a past reset and put the reading age in the header', () => {
  const now = new Date(2026, 10, 27, 9).getTime()
  const weekly = { name: 'Weekly', pct: 75, resetAt: new Date(2026, 10, 27, 11).getTime() }
  const windows = [{ name: '5h', pct: 98, resetAt: now }, weekly]
  expect(outsideTable('ChatGPT', windows, now - 120_000, now)).toEqual({ label: 'ChatGPT', age: '2 min ago', rows: [
    { name: '5h session', pct: 0, past: true, reset: '' },
    { name: 'Weekly', pct: 75, past: false, reset: 'Fri 11:00 AM' },
  ] })
  expect(outsideTable('Gemini', [{ name: '5h', pct: 0, resetAt: 0 }], now, now)).toEqual({ label: 'Gemini', age: '', rows: [
    { name: '5h session', pct: 0, past: false, reset: '' },
  ] })
  expect(outsideTable('Gemini', [], now, now)).toBeNull()
})

test('0.30.2: a running agy.exe is found whatever quotes, escapes and line breaks its command line holds', () => {
  const at = 1_795_000_000_000
  const exe = String.raw`"C:\Users\user\AppData\Local\agy\bin\agy.exe"`
  const win = (s: string) => s.replace(/"/g, '\\"')
  const line = (inner: string) => ({ at, cmd: `${exe} -p "${inner}" --model gemini-4-neon-high` })
  const ask = 'You are helper "body" on the demo page (a three.js page). Read the brief.'

  const escaped = [line(win(ask))]
  expect(agyRunning(ask, at, escaped)).toBe(true)

  expect(agyRunning('"Quoted start" then more words to read here.', at, [line(win('"Quoted start" then more words to read here.'))])).toBe(true)
  expect(agyRunning('You are helper \\"body\\" on the demo page (a three.js page).', at, escaped)).toBe(true)

  const multi = 'Review a change.\nRead only.\n  Write one file called "out.md".'
  expect(agyRunning(multi, at, [line(win('Review a change.\r\nRead only.\r\n  Write one file called "out.md".'))])).toBe(true)
  expect(agyRunning(multi, at, [line(win('Review a change. Read only. Write one file called "out.md".'))])).toBe(true)

  expect(agyRunning('\u201cCaf\u00e9 list\u201d C:\\x\\y now please', at, [line(win('"Caf? list" C:\\x\\y now please'))])).toBe(true)

  const sibs = ['body', 'bgD', 'camera'].map(n => line(win(`You are helper "${n}" on the demo page (a three.js page).`)))
  const camera = 'You are helper "camera" on the demo page (a three.js page).'
  expect(agyRunning(camera, at, [sibs[0]!, sibs[1]!])).toBe(false)
  expect(agyRunning(camera, at, sibs)).toBe(true)

  expect(agyRunning(ask, at, [line('Say hi'), { at, cmd: `${exe} -p /usage` }])).toBe(false)
  expect(agyRunning(ask, at, [])).toBe(false)

  expect(agyRunning('', at, [{ ...line('anything'), at: at + 5000 }])).toBe(true)
  expect(agyRunning('$p', at, [{ ...line('anything'), at: at + 5000 }])).toBe(true)
  expect(agyRunning('', at, [{ at: at + 5000, cmd: `${exe} -p /usage` }])).toBe(false)
  expect(agyRunning('', at, [{ ...line('anything'), at: at + 600_000 }])).toBe(false)
})

test('0.30.2: a transcript is matched to its card when the prompt holds quotes or line breaks', () => {
  const user = (content: string) => JSON.stringify({ source: 'USER_EXPLICIT', type: 'USER_INPUT', content: `<USER_REQUEST>\n${content}\n</USER_REQUEST>` })
  const ask = 'You are helper "body" on the demo page.\nRead the brief.'

  const open = [user(ask), JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'IN_PROGRESS' })].join('\n')
  expect(geminiAsked(open, ask)).toBe(true)
  expect(geminiAsked(open, 'You are helper \\"body\\" on the demo page. Read the brief.')).toBe(true)
  expect(geminiAsked(open, 'You are helper "camera" on the demo page.')).toBe(false)
  expect(geminiAsked('', ask)).toBe(false)
  expect(geminiAsked(open, '')).toBe(false)

  const step = JSON.stringify({ source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-01T10:00:00Z', model: 'gemini-4-neon-high', input_tokens: 1, cache_read_tokens: 2, output_tokens: 3 })
  expect(geminiTranscript([user(ask), step].join('\n'), 'You are helper \\"body\\" on the demo page. Read the brief.')?.length).toBe(1)
})

test('0.30.3: a card stays working while its agy.exe lives, whatever the transcript says', () => {
  const row = (o: object) => JSON.stringify({ source: 'MODEL', status: 'DONE', ...o })
  const waiting = [
    row({ type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'run_command' }] }),
    row({ type: 'GENERIC', status: 'RUNNING', content: 'Tool is running as a background task with task id: x/task-31' }),
    row({ type: 'PLANNER_RESPONSE', content: 'Capturing BEFORE screenshots for all 9 backgrounds. Waiting for it to finish.' }),
  ].join('\n')

  expect(geminiProgress(waiting).done).toBe(true)

  expect(geminiEnding({ done: true, look: 'alive', idleMs: 0, staleMs: 600_000 })).toBeNull()
  expect(geminiEnding({ done: true, look: 'alive', idleMs: 3_600_000, staleMs: 600_000 })).toBeNull()
  expect(geminiEnding({ done: false, look: 'alive', idleMs: 3_600_000, staleMs: 600_000 })).toBeNull()

  expect(geminiEnding({ done: true, look: 'gone', idleMs: 0, staleMs: 600_000 })).toBe('done')
  expect(geminiEnding({ done: false, look: 'gone', idleMs: 0, staleMs: 600_000 })).toBe('failed')

  expect(geminiEnding({ done: true, look: 'unknown', idleMs: 5_000, staleMs: 600_000 })).toBeNull()
  expect(geminiEnding({ done: true, look: 'unknown', idleMs: 130_000, staleMs: 600_000 })).toBe('done')
  expect(geminiEnding({ done: false, look: 'unknown', idleMs: 130_000, staleMs: 600_000 })).toBeNull()
  expect(geminiEnding({ done: false, look: 'unknown', idleMs: 700_000, staleMs: 600_000 })).toBe('failed')
})

test('the API credit file gives the tile (dollars left, renewal day, age) and the workspace rings (0.34.1)', () => {
  const now = new Date(2026, 11, 3, 10, 0).getTime()
  const file = {
    updated_at: new Date(2026, 11, 3, 7, 40).toISOString(), credit_left_usd: 399.12, credit_total_usd: 500, next_credit_date: '2026-12-09',
    workspaces: [{ name: 'Team A', spent_usd: 0.88, limit_usd: 400 }, { name: 'Team B', spent_usd: 25.4, limit_usd: 100 }, { name: 'Third', spent_usd: 1, limit_usd: 1 }],
  }
  const c = apiCredit(file, now)!
  expect([c.value, c.reset, c.resetShort, c.due, c.days]).toEqual(['$399.12', '09/12/2026', '09/12', false, 0])
  expect(Math.round(c.share * 1000)).toBe(798)
  expect(c.table?.label).toBe('Claude API')
  expect(c.table?.age).toBe('updated 7:40 AM')
  expect(c.table?.rows.map(r => [r.name, r.pct, r.value, r.reset])).toEqual([
    ['Team A', 0, '$0.88', 'used of $400'],
    ['Team B', 25, '$25', 'used of $100'],
  ])
  expect(c.table?.note).toBe('Workspace limits reset 1 Jan')

  const old = apiCredit({ ...file, workspaces: undefined, updated_at: new Date(2026, 11, 1, 18, 5).toISOString(), next_credit_date: '2026-12-02' }, now)!
  expect([old.days, old.due, old.table]).toEqual([1, true, null])
  expect(apiCredit({ ...file, credit_left_usd: undefined }, now)).toBeNull()
  expect(apiCredit({ ...file, updated_at: 'never' }, now)).toBeNull()
  expect(apiCredit(null, now)).toBeNull()
  expect(apiCredit({ ...file, next_credit_date: undefined }, now)).toMatchObject({ reset: '', resetShort: '' })
  expect(apiUpdatedText(new Date(2026, 11, 1, 18, 5).getTime(), now)).toBe('updated 01/12/2026 6:05 PM · 1 day ago')
})

test('the API credit periods: the cycle starts on the last credit day, the report on the earlier of it and the 1st (0.35.0)', () => {
  const at = (y: number, m: number, d: number, h = 12) => Date.UTC(y, m - 1, d, h)
  expect(apiPeriod(at(2026, 12, 3), 9)).toMatchObject({ cycleStart: at(2026, 11, 9, 0), monthStart: at(2026, 12, 1, 0), nextCredit: '2026-12-09', startAt: '2026-11-09T00:00:00Z', endAt: '2026-12-04T00:00:00Z' })
  expect(apiPeriod(at(2026, 12, 9), 9)).toMatchObject({ cycleStart: at(2026, 12, 9, 0), nextCredit: '2027-01-09', startAt: '2026-12-01T00:00:00Z' })
  expect(apiPeriod(at(2026, 12, 20), 9)).toMatchObject({ cycleStart: at(2026, 12, 9, 0), nextCredit: '2027-01-09', startAt: '2026-12-01T00:00:00Z', endAt: '2026-12-21T00:00:00Z' })

  expect(apiPeriod(at(2027, 1, 3), 9)).toMatchObject({ cycleStart: at(2026, 12, 9, 0), nextCredit: '2027-01-09', startAt: '2026-12-09T00:00:00Z' })
  expect(apiPeriod(at(2027, 3, 1), 31)).toMatchObject({ cycleStart: at(2027, 2, 28, 0), nextCredit: '2027-03-31' })
})

const TEST_CFG = { creditTotalUsd: 500, creditDay: 9, workspaces: [{ name: 'Team A', limitUsd: 400 }, { name: 'Team B', limitUsd: 100 }] }

test('the API credit file from the cost report: credit left is the grant minus the cycle spend, workspaces their month (0.35.0)', () => {
  const now = Date.UTC(2026, 11, 3, 12)
  const buckets = [
    { starting_at: '2026-11-08T00:00:00Z', results: [{ amount: '5000', workspace_id: 'w-red' }] },
    { starting_at: '2026-11-20T00:00:00Z', results: [{ amount: '10027.16', workspace_id: 'w-red' }, { amount: '55.89', workspace_id: null }] },
    { starting_at: '2026-12-02T00:00:00Z', results: [{ amount: '5.32', workspace_id: 'w-red' }, { amount: '12', workspace_id: 'w-rip' }, { amount: 'oops', workspace_id: 'w-rip' }] },
    { starting_at: '2026-12-03T00:00:00Z', results: [] },
  ]
  const file = apiFileFrom(buckets, { 'w-red': 'Team B', 'w-rip': 'Team A' }, TEST_CFG, now)
  expect(file).toEqual({
    updated_at: new Date(now).toISOString(), source: 'admin-api',
    credit_left_usd: 399.0, credit_total_usd: 500, next_credit_date: '2026-12-09',

    days: { '2026-11-20': 100.8305, '2026-12-02': 0.1732 },
    workspaces: [{ name: 'Team A', spent_usd: 0.12, limit_usd: 400 }, { name: 'Team B', spent_usd: 0.0532, limit_usd: 100 }],
  })

  const c = apiCredit(file, now)!
  expect([c.value, c.reset, c.days]).toEqual(['$399.00', '09/12/2026', 0])
  expect(c.table?.rows.map(r => [r.name, r.value, r.reset])).toEqual([['Team A', '$0.12', 'used of $400'], ['Team B', '$0.05', 'used of $100']])

  expect(apiFileFrom([{ starting_at: '2026-12-01T00:00:00Z', results: [{ amount: '99999999', workspace_id: 'w-red' }] }], {}, TEST_CFG, now).credit_left_usd).toBe(0)
})

test('the API credit config: defaults, then the file over them, bad parts ignored (0.35.0)', () => {
  expect(apiConfigFrom(null)).toEqual(API_CONFIG_DEFAULT)
  expect(apiConfigFrom({ credit_total_usd: 250, credit_day: 15, workspaces: [{ name: 'A', limit_usd: 50 }, { name: 'B' }, 7] }))
    .toEqual({ creditTotalUsd: 250, creditDay: 15, workspaces: [{ name: 'A', limitUsd: 50 }] })
  expect(apiConfigFrom({ credit_total_usd: 'x', credit_day: 40, workspaces: [] })).toEqual(API_CONFIG_DEFAULT)
})

test('Opera Neon calls read the kind, the research type and the question (0.33.0)', () => {
  expect(operaCall('opera-browser-cli opera_research "What is X?" --researchType one-minute')).toEqual({ kind: 'research', mode: 'one-minute', prompt: 'What is X?' })
  expect(operaCall("opera-browser-cli opera_research 'Compare A and B' --researchType=deep")).toEqual({ kind: 'research', mode: 'deep', prompt: 'Compare A and B' })
  expect(operaCall('opera-browser-cli opera_research "Best cafes" --researchType local --json')).toEqual({ kind: 'research', mode: 'local', prompt: 'Best cafes' })
  expect(operaCall('opera-browser-cli opera_research "No type"')).toEqual({ kind: 'research', mode: '', prompt: 'No type' })
  expect(operaCall('opera-browser-cli opera_chat "Hello there"')).toEqual({ kind: 'chat', mode: '', prompt: 'Hello there' })
  expect(operaCall(String.raw`cd C:\x && opera-browser-cli.cmd opera_research "A question" --researchType deep`)?.mode).toBe('deep')
  expect(operaCall(String.raw`& 'C:\npm\opera-browser-cli.cmd' opera_research "Win path" --researchType one-minute`)?.prompt).toBe('Win path')
  expect(operaCall('npx opera-browser-cli opera_research "Via npx" --researchType deep')?.prompt).toBe('Via npx')
  expect(operaCall("$q = 'Set earlier'; opera-browser-cli opera_research $q --researchType deep")?.prompt).toBe('Set earlier')
  expect(operaCall("opera-browser-cli opera_research @'\nA long\nquestion\n'@ --researchType deep")?.prompt).toBe('A long question')

  expect(operaCall('opera-browser-cli opera_do "click the button"')).toBeNull()
  expect(operaCall('opera-browser-cli opera_make "a page"')).toBeNull()
  expect(operaCall('opera-browser-cli status')).toBeNull()
  expect(operaCall('echo opera_research')).toBeNull()
  expect(operaCall('echo "opera-browser-cli is a tool"')).toBeNull()
})

test('a background command is found by its id; a TaskStop answer names the card it stopped (0.36.1)', () => {
  expect(backgroundTaskId('Command running in background with ID: bwhrd6hlt. Output is being written to: x')).toBe('bwhrd6hlt')
  expect(backgroundTaskId('Command was moved to the background (ID: b4task01x) so that a message')).toBe('b4task01x')
  expect(backgroundTaskId('exit 0, all done')).toBeUndefined()
  const prompt = `Video tools: when the reference clip is a simple 3D render of a box`
  const cards: [string, string][] = [['opera-1', commandKey(prompt)], ['opera-2', commandKey('Find a video tutorial about color grading')]]
  const answer = JSON.stringify({ message: `Successfully stopped task: b4task01x (cd "C:/x" && opera-browser-cli opera_research 'Video tools: when the reference clip is a simple 3D render of a box (three.js)')` })
  expect(cardsNamedIn(cards, answer)).toEqual(['opera-1'])
  expect(cardsNamedIn(cards, 'Successfully stopped task: zzz (sleep 5)')).toEqual([])
  expect(cardsNamedIn([['opera-3', commandKey('hi')]], 'hi hi hi hi hi hi')).toEqual([])
})

test('a helper through the Claude API key reads "Claude API", with its model and effort from the marker or the type (0.37.0)', () => {
  expect(apiHelper('[[ripple: claude-api-opus-5-5@medium]]\nDo X')).toEqual({ model: 'Opus 5.5', effort: 'medium', type: 'Claude API' })
  expect(apiHelper('[[ripple: claude-api:claude-sonnet-5-5@high]]\nDo X')).toEqual({ model: 'Sonnet 5.5', effort: 'high', type: 'Claude API' })
  expect(apiHelper('Do X', 'claude-api-opus-5-5')).toEqual({ model: 'Opus 5.5', effort: '', type: 'Claude API' })
  expect(apiHelper('[[ripple: claude-api@low]]\nDo X')).toEqual({ model: '', effort: 'low', type: 'Claude API' })
  expect(apiHelper('[[ripple: gpt-6-sol@high]]\nDo X', 'gpt-6-sol')).toBeNull()
  expect(apiHelper('Do X', 'general-purpose')).toBeNull()
})

test('Linux: the agy processes of a ps listing (elapsed time, program, command line), with their start time; other programs are left out', () => {
  const now = 1_800_000_000_000
  // What "ps -C agy -ww -o etime= -o comm= -o args=" prints, plus rows of other programs, which -C keeps out anyway.
  const listing = [
    '      00:02 agy             /snap/antigravity-cli/29/bin/agy -p Compte de 1 à 5 --model gemini-4-neon-low --print-timeout 1m',
    '      00:02 timeout         timeout 60 agy -p Compte de 1 à 5 --model gemini-4-neon-low',
    '   01:05:09 agy             /home/user/.local/bin/agy -p "Review the change" --print-timeout 20m',
    ' 1-02:03:04 bash            /usr/bin/bash',
    '      12:00 grep            grep -n agy notes.md',
    '      00:07 agy             /home/my user/tools/agy -p hello',
    '      00:01 agy             /usr/bin/agy',
    'not a row',
    '',
  ].join('\n')
  expect(psAgyList(listing, now)).toEqual([
    { at: now - 2_000, cmd: '/snap/antigravity-cli/29/bin/agy -p Compte de 1 à 5 --model gemini-4-neon-low --print-timeout 1m' },
    { at: now - 3_909_000, cmd: '/home/user/.local/bin/agy -p "Review the change" --print-timeout 20m' },
    { at: now - 7_000, cmd: '/home/my user/tools/agy -p hello' },
    { at: now - 1_000, cmd: '/usr/bin/agy' },
  ])
  expect(psAgyList(' 2-00:00:00 agy /snap/bin/agy -p x\r\n', now), 'days count, a Windows line end is fine').toEqual([{ at: now - 172_800_000, cmd: '/snap/bin/agy -p x' }])
  expect(psAgyList('', now), 'none running').toEqual([])
})

test('Linux: a card stays working while its agy is in the ps listing, and stops once it is gone', () => {
  const now = 1_800_000_000_000
  const procs = psAgyList('      00:04 agy             /snap/antigravity-cli/29/bin/agy -p Analyse src/foo.py et liste les bugs probables --model gemini-4-neon-high\n', now)
  expect(agyRunning('Analyse src/foo.py et liste les bugs probables', now - 4_000, procs), 'matched on its prompt').toBe(true)
  expect(agyRunning('Another question', now - 4_000, procs), 'another prompt').toBe(false)
  expect(agyRunning('$p', now - 5_000, procs), 'a shell variable prompt: matched on its start time').toBe(true)
  expect(agyRunning('Analyse src/foo.py et liste les bugs probables', now, psAgyList('', now)), 'gone').toBe(false)
  expect(agyRunning('$p', now, psAgyList('      00:03 agy /snap/bin/agy -p /usage --output-format json\n', now)), 'the usage reading is not a run').toBe(false)
})

test('agy is looked for in its Windows folder, else on PATH, in /snap/bin and in ~/.local/bin', () => {
  expect(agyPlaces('C:/Users/user', '/usr/bin', true)).toEqual(['C:/Users/user/AppData/Local/agy/bin/agy.exe'])
  expect(agyPlaces('/home/user', '/usr/local/bin:/usr/bin/:relative/bin::/snap/bin', false), 'PATH first, no relative folder, no repeat').toEqual([
    '/usr/local/bin/agy',
    '/usr/bin/agy',
    '/snap/bin/agy',
    '/home/user/.local/bin/agy',
  ])
  expect(agyPlaces('/home/user', undefined, false), 'no PATH').toEqual(['/snap/bin/agy', '/home/user/.local/bin/agy'])
  expect(agyPlaces('', '', false), 'no home').toEqual(['/snap/bin/agy'])
})

test("agy's logs and runs: ~/.gemini/antigravity-cli, and outside Windows also the snap's own home", () => {
  expect(agyDataPlaces('C:/Users/user', true)).toEqual(['C:/Users/user/.gemini/antigravity-cli'])
  expect(agyDataPlaces('/home/user', false)).toEqual([
    '/home/user/.gemini/antigravity-cli',
    '/home/user/snap/antigravity-cli/common/.gemini/antigravity-cli',
  ])
})

test('the folded usage card head: 5h and weekly use, 0% once a window is past its reset, a warning from 90%', () => {
  const line = (id: string, pct: number | null, past = false) => ({ id, pct, past })
  expect(usageSummary([line('five_hour', 21), line('seven_day', 41), line('fable', 49)])).toEqual({ text: '5h 21% · Weekly 41%', warn: false })
  expect(usageSummary([line('seven_day', 41), line('five_hour', 97, true)]), 'a window past its reset: 0%, as the open card says').toEqual({ text: '5h 0% · Weekly 41%', warn: false })
  expect(usageSummary([line('five_hour', 90), line('seven_day', 41)]), 'at 90%: a warning').toEqual({ text: '5h 90% · Weekly 41%', warn: true })
  expect(usageSummary([line('five_hour', 12), line('seven_day', 95, true)]), 'a full week past its reset is no warning').toEqual({ text: '5h 12% · Weekly 0%', warn: false })
  expect(usageSummary([line('fable', 99)]), 'Fable alone: nothing in the head').toEqual({ text: '', warn: false })
  expect(usageSummary([line('five_hour', null)]), 'no reading').toEqual({ text: '', warn: false })
})
