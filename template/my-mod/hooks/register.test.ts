import { expect, test } from 'claude-code/testing'

test('/hello answers with a greeting', async ($, on) => {
  on('command.register', () => ({ value: { command: 'hello' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const result = await $.command.run({ command: 'hello', args: '' } as never)

  expect(JSON.stringify(result)).toContain('Hello from freeShop')
})
