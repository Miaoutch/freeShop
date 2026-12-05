import { expect, test } from 'claude-code/testing'

// Fake keys are assembled at runtime so this file holds no key-shaped text.
const GH = 'gh' + 'p_' + 'a'.repeat(36)
const AWS = 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP'
const PEM = '-----BEGIN RSA ' + 'PRIVATE KEY-----'

test('Write with a GitHub token is denied', async ($, on) => {
  const toasts: string[] = []
  on('ui.toast', (_, e) => { toasts.push(String(e.text)); return { value: undefined } })
  const ran = await $.tool.call({ tool: 'Write', file_path: '/tmp/x.ts', content: `const t = "${GH}"` })
  expect(ran.deny ?? ran.text).toContain('GitHub token')
  expect(toasts.length).toBe(1)
})

test('Edit adding a private key is denied', async ($, on) => {
  on('ui.toast', () => ({ value: undefined }))
  const ran = await $.tool.call({ tool: 'Edit', file_path: '/tmp/k.pem', old_string: 'x', new_string: PEM })
  expect(ran.deny ?? ran.text).toContain('Private key')
})

test('Bash echoing an AWS key is denied', async ($, on) => {
  on('ui.toast', () => ({ value: undefined }))
  const ran = await $.tool.call({ tool: 'Bash', command: `echo ${AWS} >> .env` })
  expect(ran.deny ?? ran.text).toContain('AWS access key')
})

test('clean code passes through', async ($, on) => {
  let reached = false
  on('tool.call', { tool: 'Write' }, () => {
    reached = true
    return { result: { type: 'create', filePath: '/tmp/ok.ts', content: '', structuredPatch: [] } as never }
  })
  const ran = await $.tool.call({ tool: 'Write', file_path: '/tmp/ok.ts', content: 'const key = process.env.API_KEY' })
  expect(reached).toBe(true)
  expect(ran.deny).toBeUndefined()
})
