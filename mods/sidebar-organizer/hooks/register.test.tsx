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
  { sessionId: 's4', title: 'Pinned one', lastActivityAt: new Date().toISOString(), pinned: true, group: null },
  { sessionId: 's5', title: 'Undated', lastActivityAt: '', group: null },
  { sessionId: 's3', title: 'Old draft', lastActivityAt: new Date(Date.now() - 30 * 86400000).toISOString(), group: null },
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
  expect((await ui.find({ type: 'Text', text: /selected/ }))?.text).toContain('5 selected')
  expect((await ui.find({ type: 'Button', key: 'sel-all' } as never))?.text).toContain('Deselect all')
  await ui.press({ key: 'sel-all' } as never)
  expect((await ui.find({ type: 'Text', text: /selected/ }))?.text).toContain('0 selected')

  // A pinned session is skipped by the batch archive instead of being sent to the app.
  await ui.press({ key: 's-s4' } as never)
  await ui.press({ key: 'archive' } as never)
  await ui.press({ key: 'archive-confirm' } as never)
  expect(calls.some(c => c.tool === 'archive_session' && (c.args as { session_id: string }).session_id === 's4')).toBe(false)
  expect((await ui.find({ type: 'Text', text: /skipped/ }))?.text).toContain('skipped 1')
  await ui.press({ key: 's-s4' } as never)

  await ui.press({ key: 'sel-old' } as never)
  expect((await ui.find({ type: 'Text', text: /selected/ }))?.text).toContain('1 selected')
  await ui.press({ key: 'sel-old' } as never)
  expect((await ui.find({ type: 'Text', text: /selected/ }))?.text).toContain('0 selected')

  await ui.input({ key: 'filter', text: 'acme', kind: 'change' } as never)
  expect(await ui.find({ type: 'Button', key: 's-s2' } as never)).toBeFalsy()
  expect(await ui.find({ type: 'Button', key: 's-s1' } as never)).toBeTruthy()
  await ui.input({ key: 'filter', text: 'client', kind: 'change' } as never)
  expect(await ui.find({ type: 'Button', key: 's-s1' } as never)).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 's-s2' } as never)).toBeFalsy()

  await ui.input({ key: 'filter', text: 'zzz', kind: 'change' } as never)
  expect((await ui.find({ type: 'Text', text: /No results/ }))?.text).toContain('zzz')
  await ui.input({ key: 'filter', text: '', kind: 'change' } as never)

  await ui.press({ key: 'ren-g1' } as never)
  await ui.input({ key: 'ren-input-g1', text: 'VIP clients' } as never)
  const ren = calls.find(c => c.tool === 'rename_group')
  expect(ren?.args).toEqual({ group_id: 'g1', name: 'VIP clients' })
  await ui.press({ key: 'create-folder' } as never)
  await ui.input({ key: 'create-folder-input', text: 'Personal' } as never)
  expect(calls.find(c => c.tool === 'create_group')?.args).toEqual({ name: 'Personal' })

  await ui.press({ key: 'del-g1' } as never)
  expect(calls.some(c => c.tool === 'delete_group')).toBe(false)
  await ui.press({ key: 'del-confirm-g1' } as never)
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

test('delete asks first, skips running and pinned sessions, and sends the rest in batches of 25', async ($, on) => {
  let live = [
    ...Array.from({ length: 30 }, (_, n) => ({
      sessionId: `d${n}`,
      title: `Old ${n}`,
      lastActivityAt: new Date().toISOString(),
      group: null,
    })),
    { sessionId: 'run', title: 'Busy', lastActivityAt: new Date().toISOString(), isRunning: true, group: null },
    { sessionId: 'pin', title: 'Kept', lastActivityAt: new Date().toISOString(), pinned: true, group: null },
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
      live = live.filter(s => !ids.includes(s.sessionId))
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

  expect(batches.map(b => b.length)).toEqual([25, 5])
  expect(batches.flat()).not.toContain('run')
  expect(batches.flat()).not.toContain('pin')
  expect((await ui.find({ type: 'Text', text: /Deleted/ }))?.text).toContain('Deleted 30 session(s), skipped 2')
  await ui.unmount()
})

test('sessions with no folder are grouped by project, and search finds a project by name', async ($, on) => {
  const now = new Date().toISOString()
  const live = [
    { sessionId: 'p1', title: 'Screen recording', cwd: '/work/webshop', lastActivityAt: now, group: null },
    { sessionId: 'p2', title: 'Hidden product', cwd: '/work/webshop', lastActivityAt: now, group: null },
    { sessionId: 'p3', title: 'Bot reply', cwd: '/work/Telegram', lastActivityAt: now, group: null },
    { sessionId: 'p4', title: 'Quick test', cwd: '/home/u/.config/Claude/scratch-workspaces/a/b/scratch-2026-12-05-x', lastActivityAt: now, group: null },
    { sessionId: 'p5', title: 'Filed one', cwd: '/work/webshop', lastActivityAt: now, group: { id: 'g1' } },
  ]
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const { tool } = e as unknown as { tool: string }
    const body = tool === 'list_groups' ? [{ id: 'g1', name: 'Clients' }] : tool === 'list_sessions' ? live : { ok: true }
    return { value: { content: [{ type: 'text', text: JSON.stringify(body) }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)

  expect((await ui.find({ type: 'Button', key: 'fold-project:webshop' } as never))?.text).toContain('2')
  expect(await ui.find({ type: 'Button', key: 'fold-project:Telegram' } as never)).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 'fold-project:Scratch' } as never)).toBeTruthy()
  // A filed session stays in its folder, not under its project.
  expect((await ui.find({ type: 'Button', key: 'fold-g1' } as never))?.text).toContain('1')

  await ui.input({ key: 'filter', text: 'webshop', kind: 'change' } as never)
  expect(await ui.find({ type: 'Button', key: 's-p1' } as never)).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 's-p2' } as never)).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 's-p3' } as never)).toBeFalsy()
  await ui.unmount()
})

test('a clicked group moves with the arrows and h/b, and the order is kept for later sessions', async ($, on) => {
  const now = new Date().toISOString()
  const live = [
    { sessionId: 'a1', title: 'Claude work', cwd: '/w/Claude', lastActivityAt: now, group: null },
    { sessionId: 'a2', title: 'Telegram bot', cwd: '/w/Telegram', lastActivityAt: now, group: null },
    { sessionId: 'a3', title: 'Filed', cwd: '/w/x', lastActivityAt: now, group: { id: 'g1' } },
  ]
  const saved: Record<string, unknown> = {}
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.set', (_, e) => {
    const { key, value } = e as unknown as { key: string; value: unknown }
    saved[key] = value
    return { value: undefined }
  })
  on('store.get', (_, e) => ({ value: saved[(e as unknown as { key: string }).key] }))
  on('mcp.call', (_, e) => {
    const { tool } = e as unknown as { tool: string }
    const body = tool === 'list_groups' ? [{ id: 'g1', name: 'Clients' }] : tool === 'list_sessions' ? live : { ok: true }
    return { value: { content: [{ type: 'text', text: JSON.stringify(body) }], isError: false } }
  })
  const order = async () =>
    (await ui.findAll({ type: 'Button' })).map(b => (b as unknown as { key?: string }).key ?? '').filter(k => k.startsWith('fold-') && k !== 'fold-all')

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)
  expect(await order()).toEqual(['fold-g1', 'fold-project:Claude', 'fold-project:Telegram'])

  await ui.press({ key: 'fold-project:Telegram' } as never)
  await ui.press({ key: 'group-up' } as never)
  expect(await order()).toEqual(['fold-g1', 'fold-project:Telegram', 'fold-project:Claude'])
  await ui.press({ key: 'group-top' } as never)
  expect(await order()).toEqual(['fold-project:Telegram', 'fold-g1', 'fold-project:Claude'])
  await ui.press({ key: 'group-down' } as never)
  expect(await order()).toEqual(['fold-g1', 'fold-project:Telegram', 'fold-project:Claude'])
  expect(saved.groupOrder).toEqual(['g1', 'project:Telegram', 'project:Claude'])
  await ui.unmount()
})

test('sessions older than a chosen number of days are selected, archived, and the number is kept', async ($, on) => {
  const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
  const live = [
    { sessionId: 'd1', title: 'One day', lastActivityAt: ago(1), group: null },
    { sessionId: 'd10', title: 'Ten days', lastActivityAt: ago(10), group: null },
    { sessionId: 'd40', title: 'Forty days', lastActivityAt: ago(40), group: null },
    { sessionId: 'd50', title: 'Pinned old', lastActivityAt: ago(50), pinned: true, group: null },
    { sessionId: 'd0', title: 'Undated', lastActivityAt: '', group: null },
  ]
  const saved: Record<string, unknown> = {}
  const archived: string[] = []
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.set', (_, e) => {
    const { key, value } = e as unknown as { key: string; value: unknown }
    saved[key] = value
    return { value: undefined }
  })
  on('store.get', (_, e) => ({ value: saved[(e as unknown as { key: string }).key] }))
  on('mcp.call', (_, e) => {
    const { tool, args } = e as unknown as { tool: string; args: { session_id: string } }
    if (tool === 'archive_session') archived.push(args.session_id)
    const body = tool === 'list_groups' ? [] : tool === 'list_sessions' ? live : { ok: true }
    return { value: { content: [{ type: 'text', text: JSON.stringify(body) }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)
  const ticked = async () =>
    (await ui.findAll({ type: 'Button' })).filter(b => b.text?.includes('☑')).map(b => (b as unknown as { key?: string }).key)

  // 7 days until the person says otherwise.
  await ui.press({ key: 'sel-old' } as never)
  expect(await ticked()).toEqual(['s-d10', 's-d40'])

  // A larger number narrows the selection to the older sessions; it never keeps the newer ones.
  await ui.input({ key: 'old-days', text: '30', kind: 'change' } as never)
  expect((await ui.find({ type: 'Button', key: 'sel-old' } as never))?.text).toContain('> 30d')
  await ui.press({ key: 'sel-old' } as never)
  expect(await ticked()).toEqual(['s-d40'])
  await ui.press({ key: 'sel-old' } as never)
  expect(await ticked()).toEqual([])

  // Something that is not a number of days selects nothing and says so.
  for (const text of ['', 'abc', '0', '-3']) {
    await ui.input({ key: 'old-days', text, kind: 'change' } as never)
    await ui.press({ key: 'sel-old' } as never)
    expect(await ticked()).toEqual([])
    expect((await ui.find({ type: 'Text', text: /number of days/ }))?.text).toBeTruthy()
  }
  expect(saved.oldDays).toBe('30')

  // Enter in the field selects too, and the selection can be archived.
  await ui.input({ key: 'old-days', text: '5' } as never)
  expect(await ticked()).toEqual(['s-d10', 's-d40'])
  expect(saved.oldDays).toBe('5')
  await ui.press({ key: 'archive' } as never)
  await ui.press({ key: 'archive-confirm' } as never)
  expect(archived).toEqual(['d10', 'd40'])

  // The number comes back when the pane is opened again.
  saved.oldDays = '12'
  await $.command.run({ command: 'organizer', args: '' } as never)
  expect((await ui.find({ type: 'Button', key: 'sel-old' } as never))?.text).toContain('> 12d')
  await ui.unmount()
})

test('fold all and unfold all close and open every group at once', async ($, on) => {
  const now = new Date().toISOString()
  const live = [
    { sessionId: 'f1', title: 'In folder', cwd: '/w/x', lastActivityAt: now, group: { id: 'g1' } },
    { sessionId: 'f2', title: 'In project', cwd: '/w/Telegram', lastActivityAt: now, group: null },
  ]
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const { tool } = e as unknown as { tool: string }
    const body = tool === 'list_groups' ? [{ id: 'g1', name: 'Clients' }] : tool === 'list_sessions' ? live : { ok: true }
    return { value: { content: [{ type: 'text', text: JSON.stringify(body) }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)
  expect(await ui.find({ type: 'Button', key: 's-f1' } as never)).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 's-f2' } as never)).toBeTruthy()

  await ui.press({ key: 'fold-all' } as never)
  expect(await ui.find({ type: 'Button', key: 's-f1' } as never)).toBeFalsy()
  expect(await ui.find({ type: 'Button', key: 's-f2' } as never)).toBeFalsy()

  await ui.press({ key: 'unfold-all' } as never)
  expect(await ui.find({ type: 'Button', key: 's-f1' } as never)).toBeTruthy()
  expect(await ui.find({ type: 'Button', key: 's-f2' } as never)).toBeTruthy()
  await ui.unmount()
})

test('a group is selected from anywhere on its title row, or from the empty space of an empty folder', async ($, on) => {
  const now = new Date().toISOString()
  const live = [{ sessionId: 't1', title: 'Bot', cwd: '/w/Telegram', lastActivityAt: now, group: null }]
  on('command.register', () => ({ value: { command: 'organizer' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.call', (_, e) => {
    const { tool } = e as unknown as { tool: string }
    const body = tool === 'list_groups' ? [{ id: 'g1', name: 'Empty one' }] : tool === 'list_sessions' ? live : { ok: true }
    return { value: { content: [{ type: 'text', text: JSON.stringify(body) }], isError: false } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'organizer', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'refresh' } as never)

  // The title button reaches across the row (the pane is 60 columns wide).
  const row = await ui.find({ type: 'Button', key: 'fold-project:Telegram' } as never)
  expect((row?.text ?? '').length).toBeGreaterThan(40)

  // The empty space of an empty folder selects that folder.
  await ui.press({ key: 'empty-g1' } as never)
  expect(await ui.find({ type: 'Button', key: 'group-up' } as never)).toBeTruthy()
  await ui.press({ key: 'empty-g1' } as never)
  expect(await ui.find({ type: 'Button', key: 'group-up' } as never)).toBeFalsy()
  await ui.unmount()
})
