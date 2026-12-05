import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'sidebar-organizer',
  component: 'Pane',
  requestId: 'sidebar-organizer',
  props: {
    title: 'Organizer',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const GROUPS = [{ id: 'g1', name: 'Clients' }]
const SESSIONS = [
  { sessionId: 's1', title: 'Quote for Acme', lastActivityAt: new Date().toISOString(), group: { id: 'g1' } },
  { sessionId: 's2', title: 'Bot experiments', lastActivityAt: new Date().toISOString(), group: null },
]

test('the pane lists folders and sessions, and selection drives move and archive', async ($, on) => {
  const calls: { tool: string; args: unknown }[] = []
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const { tool, args } = e as unknown as { tool: string; args: unknown }
    calls.push({ tool, args })
    const body = tool === 'list_groups' ? GROUPS : tool === 'list_sessions' ? SESSIONS : { ok: true }
    return { value: { content: [{ type: 'text', text: JSON.stringify(body) }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)

  expect((await ui.find({ type: 'Text', text: /Clients/ }))?.text).toContain('Clients')
  expect((await ui.find({ type: 'Button', key: 's-s1' } as never))?.text).toContain('Quote for Acme')

  await ui.press({ key: 's-s2' } as never)
  expect((await ui.find({ type: 'Text', text: /selected/ }))?.text).toContain('1 selected')

  await ui.press({ key: 'bar-move' } as never)
  await ui.select({ key: 'move-to', value: 'g1' } as never)
  const move = calls.find(c => c.tool === 'move_sessions')
  expect(move?.args).toEqual({ session_ids: ['s2'], group_id: 'g1' })

  await ui.press({ key: 's-s1' } as never)
  await ui.press({ key: 'archive' } as never)
  expect(calls.some(c => c.tool === 'archive_session')).toBe(false)
  await ui.press({ key: 'archive-confirm' } as never)
  expect(calls.some(c => c.tool === 'archive_session')).toBe(true)

  await ui.press({ key: 'sel-all' } as never)
  expect((await ui.find({ type: 'Text', text: /selected/ }))?.text).toContain('2 selected')
  expect((await ui.find({ type: 'Button', key: 'sel-all' } as never))?.text).toContain('Deselect all')
  await ui.press({ key: 'sel-all' } as never)
  expect((await ui.find({ type: 'Text', text: /selected/ }))?.text).toContain('0 selected')

  await ui.input({ key: 'filter', text: 'acme', kind: 'change' } as never)
  expect(await ui.find({ type: 'Button', key: 's-s2' } as never)).toBeFalsy()
  expect(await ui.find({ type: 'Button', key: 's-s1' } as never)).toBeTruthy()

  await ui.press({ key: 'ren-g1' } as never)
  await ui.input({ key: 'ren-input-g1', text: 'Key clients' } as never)
  const ren = calls.find(c => c.tool === 'rename_group')
  expect(ren?.args).toEqual({ group_id: 'g1', name: 'Key clients' })
  await ui.press({ key: 'create-folder' } as never)
  await ui.input({ key: 'create-folder-input', text: 'Personal' } as never)
  expect(calls.find(c => c.tool === 'create_group')?.args).toEqual({ name: 'Personal' })

  await ui.press({ key: 'del-g1' } as never)
  expect(calls.find(c => c.tool === 'delete_group')?.args).toEqual({ group_id: 'g1' })
  await ui.unmount()
})

test('a session list too long for one answer is loaded in a smaller batch', async ($, on) => {
  const many = Array.from({ length: 120 }, (_, n) => ({
    sessionId: `s${n}`,
    title: `Session ${n}`,
    lastActivityAt: new Date().toISOString(),
    group: null,
  }))
  const limits: number[] = []
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const { tool, args } = e as unknown as { tool: string; args: { limit?: number } }
    if (tool === 'list_groups') return { value: { content: [{ type: 'text', text: '[]' }], isError: false } }
    const limit = args.limit ?? 20
    limits.push(limit)
    // Like the real app: past the size cap, a note replaces the list.
    const text =
      limit > 80
        ? 'Error: result (50,181 characters across 1,800 lines) exceeds maximum allowed tokens. Output has been saved to /tmp/x.txt.'
        : JSON.stringify(many.slice(0, limit))
    return { value: { content: [{ type: 'text', text }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)

  expect(limits[0]).toBe(200)
  expect(limits[limits.length - 1]).toBeLessThanOrEqual(80)
  expect(await ui.find({ type: 'Button', key: 's-s0' } as never)).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /most recent/ }))?.text).toContain('most recent')
  await ui.unmount()
})

test('an unreadable session list shows an error instead of an empty pane', async ($, on) => {
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const { tool } = e as unknown as { tool: string }
    const text = tool === 'list_groups' ? '[]' : 'Something went wrong'
    return { value: { content: [{ type: 'text', text }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)

  expect((await ui.find({ type: 'Text', text: /Error/ }))?.text).toContain('Something went wrong')
  await ui.unmount()
})

test('delete asks first, skips running sessions, and sends the rest in batches of 25', async ($, on) => {
  let live = [
    ...Array.from({ length: 30 }, (_, n) => ({
      sessionId: `d${n}`,
      title: `Old ${n}`,
      lastActivityAt: new Date().toISOString(),
      group: null,
    })),
    { sessionId: 'run', title: 'Busy', lastActivityAt: new Date().toISOString(), isRunning: true, group: null },
    { sessionId: 'pin', title: 'Kept', lastActivityAt: new Date().toISOString(), group: null },
  ]
  const batches: string[][] = []
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const { tool, args } = e as unknown as { tool: string; args: { session_ids?: string[] } }
    if (tool === 'delete_session') {
      const ids = args.session_ids ?? []
      batches.push(ids)
      // Like the app: a pinned session is skipped and stays.
      live = live.filter(s => s.sessionId === 'pin' || !ids.includes(s.sessionId))
    }
    const body = tool === 'list_groups' ? [] : tool === 'list_sessions' ? live : { ok: true }
    return { value: { content: [{ type: 'text', text: JSON.stringify(body) }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)

  await ui.press({ key: 'sel-all' } as never)
  await ui.press({ key: 'delete' } as never)
  expect(batches.length).toBe(0)
  expect((await ui.find({ type: 'Text', text: /cannot be undone/ }))?.text).toContain('32')
  await ui.press({ key: 'delete-confirm' } as never)

  expect(batches.map(b => b.length)).toEqual([25, 6])
  expect(batches.flat()).not.toContain('run')
  expect((await ui.find({ type: 'Text', text: /Deleted/ }))?.text).toContain(
    'Deleted 30 session(s), skipped 1 (running), 1 not deleted (declined, pinned or in use)',
  )
  await ui.unmount()
})
