import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

/** Answers what the mod asks of the engine; returns the context each prompt carried. */
function setup(on: On, entries: Record<string, unknown> = {}) {
  mock.store(on, entries)
  const seen: Array<readonly string[]> = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('prompt.submit', (_, e) => {
    seen.push(e.context ?? [])
    return { text: e.text, context: e.context }
  })
  return seen
}

/** The person types a prompt. */
const say = ($: Engine, text: string) => $.prompt.submit({ text, origin: { kind: 'composer' } } as never)

const lang = ($: Engine, args: string) =>
  $.command.run({
    command: 'lang',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })

const ours = (context: readonly string[] | undefined) => context?.find(c => c.startsWith('Always answer the user in'))

test('adds a French instruction to each prompt by default', async ($, on) => {
  const seen = setup(on)
  await say($, 'hello')
  expect(ours(seen[0])).toContain('Always answer the user in French')
  expect(ours(seen[0])).toContain('commit messages')
})

test('/lang changes the language and /lang off removes the instruction', async ($, on) => {
  const seen = setup(on)
  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false })
  expect((await lang($, 'Spanish')).text).toContain('Spanish')
  await say($, 'one')
  expect(ours(seen.at(-1))).toContain('Always answer the user in Spanish')

  await lang($, 'off')
  await say($, 'two')
  expect(ours(seen.at(-1))).toBeUndefined()
  expect((await lang($, '')).text).toContain('off')

  await lang($, 'default')
  await say($, 'three')
  expect(ours(seen.at(-1))).toContain('French')
})

test('a stored "off" adds nothing', async ($, on) => {
  const seen = setup(on, { language: 'off' })
  await say($, 'hello')
  expect(seen[0]).toEqual([])
})

test('an option sets the default language', { options: { language: 'German' } }, async ($, on) => {
  const seen = setup(on)
  await say($, 'hello')
  expect(ours(seen[0])).toContain('German')
})
