import { atom, read, update } from 'claude-code'
import type { Hook, McpContentBlock, Register } from 'claude-code'

import type { Data, Folder, Session } from '../types'

type Engine = Parameters<Hook<'session.start'>>[0]

const PANE = 'sidebar-organizer'
const TITLE = 'Organizer'
const NO_FOLDER = '__none__'

const data = atom({ plugin: 'sidebar-organizer', key: 'data' } as const, { folders: [], sessions: [], loadedAt: '' } as Data, {
  shape: 'data-1',
})
const selected = atom({ plugin: 'sidebar-organizer', key: 'selected' } as const, [] as string[], { shape: 'selected-1' })
const status = atom({ plugin: 'sidebar-organizer', key: 'status' } as const, '', { shape: 'status-1' })
const filter = atom({ plugin: 'sidebar-organizer', key: 'filter' } as const, '', { shape: 'filter-1' })
const collapsed = atom({ plugin: 'sidebar-organizer', key: 'collapsed' } as const, [] as string[], { shape: 'collapsed-1' })
// Folder whose action dialog is open ('' none), and what the dialog or bottom bar is asking for.
const menuFolder = atom({ plugin: 'sidebar-organizer', key: 'menuFolder' } as const, '', { shape: 'menuFolder-1' })
const dialogMode = atom({ plugin: 'sidebar-organizer', key: 'dialogMode' } as const, '', { shape: 'dialogMode-1' })
const barMode = atom({ plugin: 'sidebar-organizer', key: 'barMode' } as const, '', { shape: 'barMode-1' })
// The order the person gave the groups (folder ids and project:<name>), and the group selected to move.
// The order is also kept in $.store so it outlasts the session.
const groupOrder = atom({ plugin: 'sidebar-organizer', key: 'groupOrder' } as const, [] as string[], { shape: 'groupOrder-1' })
const movingGroup = atom({ plugin: 'sidebar-organizer', key: 'movingGroup' } as const, '', { shape: 'movingGroup-1' })
// "Inactive for more than N days": the text of the field, kept in $.store too.
const oldDays = atom({ plugin: 'sidebar-organizer', key: 'oldDays' } as const, '7', { shape: 'oldDays-1' })
const ORDER_KEY = 'groupOrder'
const DAYS_KEY = 'oldDays'

// Moves one group among the groups as drawn, then saves the whole order.
async function moveGroup($: Engine, keys: string[], key: string, to: 'up' | 'down' | 'top') {
  const i = keys.indexOf(key)
  if (i < 0) return
  const j = to === 'top' ? 0 : to === 'up' ? Math.max(0, i - 1) : Math.min(keys.length - 1, i + 1)
  if (i === j) return
  const next = keys.filter(k => k !== key)
  next.splice(j, 0, key)
  await update($, groupOrder, () => next)
  try {
    await $.store.set(ORDER_KEY, next)
  } catch {
    await setStatus($, 'The new order could not be saved: it lasts until this session ends')
  }
}

const LIMIT = 200
// True while a batch action runs, so a second click does not start it twice.
let busy = false

// Calls one of the desktop app's own tools (sidebar, sessions) and returns its text.
async function ccd($: Engine, server: string, tool: string, args: Record<string, unknown> = {}): Promise<string> {
  try {
    const r = await $.mcp.call(server, tool, args)
    const text = r.content.map((b: McpContentBlock) => b.text ?? '').join('\n')
    if (r.isError) throw new Error(text || `${tool} failed`)
    return text
  } catch (first) {
    const r = await $.tool.call({ tool: `mcp__${server}__${tool}`, ...args } as never)
    if (r.deny) throw new Error(r.deny)
    if (r.isError) throw new Error(String(r.text ?? first))
    return String(r.text ?? '')
  }
}

function parseJson<T>(text: string, fallback: T): T {
  const start = text.search(/[[{]/)
  if (start < 0) return fallback
  try {
    return JSON.parse(text.slice(start)) as T
  } catch {
    return fallback
  }
}

async function setStatus($: Engine, text: string) {
  await update($, status, () => text)
}

type SessionRow = {
  sessionId: string
  title?: string
  lastActivityAt?: string
  isRunning?: boolean
  pinned?: boolean
  cwd?: string
  group?: { id: string } | null
}

// The sidebar groups sessions by project: the folder the session runs in. The app's throwaway
// scratch folders are all shown as one "Scratch" project.
function projectOf(cwd: string | undefined): string {
  if (!cwd) return ''
  if (cwd.includes('/scratch-workspaces/')) return 'Scratch'
  return cwd.replace(/\/+$/, '').split('/').pop() ?? ''
}

const MIN_LIMIT = 10

// Each answer from the app is capped in size. With many sessions, list_sessions sends a short
// "exceeds maximum allowed tokens" note in place of the list, so ask again for fewer sessions.
async function listSessions($: Engine): Promise<{ rows: SessionRow[]; limit: number }> {
  let limit = LIMIT
  for (;;) {
    const text = await ccd($, 'ccd_session_mgmt', 'list_sessions', { limit })
    const rows = parseJson<SessionRow[] | null>(text, null)
    if (Array.isArray(rows)) return { rows, limit }
    if (limit <= MIN_LIMIT) throw new Error(text.trim().slice(0, 160) || 'the session list could not be read')
    limit = Math.max(MIN_LIMIT, Math.floor(limit * 0.7))
  }
}

async function refresh($: Engine) {
  await setStatus($, 'Loading…')
  try {
    const groups = parseJson<{ id: string; name: string }[]>(await ccd($, 'ccd_sidebar', 'list_groups'), [])
    const { rows, limit } = await listSessions($)
    const folders: Folder[] = groups.map(g => ({ id: g.id, name: g.name }))
    const sessions: Session[] = rows.map(s => ({
      id: s.sessionId,
      title: s.title || 'Untitled',
      folderId: s.group?.id ?? null,
      lastActivityAt: s.lastActivityAt ?? '',
      isRunning: !!s.isRunning,
      pinned: !!s.pinned,
      project: projectOf(s.cwd),
    }))
    await update($, data, () => ({ folders, sessions, loadedAt: new Date().toISOString() }))
    const ids = new Set(sessions.map(s => s.id))
    await update($, selected, list => list.filter(id => ids.has(id)))
    await setStatus(
      $,
      limit < LIMIT
        ? `Showing the ${sessions.length} most recent sessions: the full list is too long for the app to send at once`
        : sessions.length >= LIMIT
          ? `Showing the ${LIMIT} most recent sessions only`
          : '',
    )
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

async function createFolder($: Engine, name: string) {
  const clean = name.trim()
  if (!clean) return
  try {
    await ccd($, 'ccd_sidebar', 'create_group', { name: clean })
    await refresh($)
    await setStatus($, `Folder “${clean}” created`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

async function moveSelected($: Engine, folderId: string) {
  if (busy) return
  const ids = await read($, selected)
  if (ids.length === 0) return setStatus($, 'No session selected')
  busy = true
  try {
    await ccd($, 'ccd_sidebar', 'move_sessions', {
      session_ids: ids,
      group_id: folderId === NO_FOLDER ? null : folderId,
    })
    await update($, selected, () => [])
    await refresh($)
    await setStatus($, `Moved ${ids.length} session(s)`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  } finally {
    busy = false
  }
}

// Running and pinned sessions are refused by the app, so they are skipped up front.
function blocked(s: Session | undefined): string {
  if (!s) return ''
  if (s.isRunning) return 'running'
  if (s.pinned) return 'pinned'
  return ''
}

async function archiveSelected($: Engine) {
  if (busy) return
  const ids = await read($, selected)
  if (ids.length === 0) return setStatus($, 'No session selected')
  const { sessions } = await read($, data)
  const byId = new Map(sessions.map(s => [s.id, s]))
  const skipped = ids.filter(id => blocked(byId.get(id)))
  const todo = ids.filter(id => !skipped.includes(id))
  busy = true
  let done = 0
  const failed: string[] = []
  try {
    for (const id of todo) {
      await setStatus($, `Archiving ${done + failed.length + 1}/${todo.length}…`)
      try {
        await ccd($, 'ccd_session_mgmt', 'archive_session', {
          session_id: id,
          reason: 'Batch archive from Organizer',
        })
        done++
      } catch {
        failed.push(id)
      }
    }
  } finally {
    busy = false
  }
  await update($, selected, () => [...skipped, ...failed])
  await refresh($)
  const parts = [`Archived ${done} session(s)`]
  if (skipped.length) parts.push(`skipped ${skipped.length} (running or pinned)`)
  if (failed.length) parts.push(`${failed.length} refused (open on screen or declined)`)
  await setStatus($, parts.join(', '))
}

// The app takes up to 25 sessions per delete call and shows one approval card for each call.
const DELETE_BATCH = 25

async function deleteSelected($: Engine) {
  if (busy) return
  const ids = await read($, selected)
  if (ids.length === 0) return setStatus($, 'No session selected')
  const { sessions } = await read($, data)
  const byId = new Map(sessions.map(s => [s.id, s]))
  const skipped = ids.filter(id => blocked(byId.get(id)))
  const todo = ids.filter(id => !skipped.includes(id))
  busy = true
  let error = ''
  try {
    for (let i = 0; i < todo.length; i += DELETE_BATCH) {
      await setStatus($, `Deleting… waiting for your approval in the app (${i + 1}-${Math.min(i + DELETE_BATCH, todo.length)} of ${todo.length})`)
      try {
        await ccd($, 'ccd_session_mgmt', 'delete_session', {
          session_ids: todo.slice(i, i + DELETE_BATCH),
          reason: 'Batch delete from Organizer',
        })
      } catch (err) {
        error = (err as Error).message
      }
    }
  } finally {
    busy = false
  }
  await refresh($)
  // What is still listed was not deleted (declined, open on screen, worktree with changes...).
  const left = new Set((await read($, data)).sessions.map(s => s.id))
  const kept = todo.filter(id => left.has(id))
  await update($, selected, () => [...skipped, ...kept])
  const parts = [`Deleted ${todo.length - kept.length} session(s)`]
  if (skipped.length) parts.push(`skipped ${skipped.length} (running or pinned)`)
  if (kept.length) parts.push(`${kept.length} not deleted (declined or in use)`)
  if (error && kept.length) parts.push(error.slice(0, 120))
  await setStatus($, parts.join(', '))
}

async function deleteFolder($: Engine, folder: Folder) {
  await closeMenu($)
  try {
    await ccd($, 'ccd_sidebar', 'delete_group', { group_id: folder.id })
    await refresh($)
    await setStatus($, `Folder “${folder.name}” deleted`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

async function renameFolder($: Engine, folder: Folder, name: string) {
  const clean = name.trim()
  if (!clean || clean === folder.name) return
  try {
    await ccd($, 'ccd_sidebar', 'rename_group', { group_id: folder.id, name: clean })
    await refresh($)
    await setStatus($, `Folder renamed to “${clean}”`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

function matches(s: Session, q: string, folders: Folder[] = []): boolean {
  if (!q) return true
  const needle = q.toLowerCase()
  if (s.title.toLowerCase().includes(needle)) return true
  if (s.project && s.project.toLowerCase().includes(needle)) return true
  const folder = folders.find(f => f.id === s.folderId)
  return !!folder && folder.name.toLowerCase().includes(needle)
}

const DAY = 86400000

// A whole number of days, 1 or more; 0 for anything else.
function parseDays(text: string): number {
  const clean = text.trim()
  return /^\d{1,5}$/.test(clean) ? Number(clean) : 0
}

async function renameSession($: Engine, id: string, title: string) {
  const clean = title.trim()
  await update($, barMode, () => '')
  if (!clean) return
  try {
    await ccd($, 'ccd_session_mgmt', 'set_session_title', { session_id: id, title: clean })
    await refresh($)
    await setStatus($, `Session renamed to “${clean}”`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}


// Palette of the mockup (Claude Code dark, terracotta accent).
const C = {
  surface: '#1b1c21',
  raised: '#23242a',
  border: '#272930',
  text: '#e5e7eb',
  muted: '#9ca3af',
  accent: '#da7756',
  amber: '#fbbf24',
  green: '#34d399',
  rose: '#fda4af',
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter(x => x !== id) : [...list, id]
}

function ageMs(iso: string): number {
  const t = Date.parse(iso)
  return t ? Date.now() - t : 0
}

function ago(iso: string): string {
  const t = Date.parse(iso)
  if (!t) return ''
  const min = Math.round((Date.now() - t) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min}m`
  const h = Math.round(min / 60)
  if (h < 48) return `${h}h`
  return `${Math.round(h / 24)}d`
}

async function closeMenu($: Engine) {
  await update($, menuFolder, () => '')
  await update($, dialogMode, () => '')
}

async function createAndMove($: Engine, name: string) {
  const clean = name.trim()
  if (!clean) return
  try {
    const created = await ccd($, 'ccd_sidebar', 'create_group', { name: clean })
    await refresh($)
    const { folders } = await read($, data)
    const id = parseJson<{ id?: string }>(created, {}).id
    const folder = folders.find(f => f.id === id) ?? folders.filter(f => f.name === clean).pop()
    if (folder) await moveSelected($, folder.id)
    else await setStatus($, `Folder “${clean}” created, but it could not be found to move sessions into`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'organizer',
      description: 'Open the Organizer pane: sidebar folders and batch actions',
    })

    return next(e)
  })

  on('command.run', { command: 'organizer' }, async $ => {
    try {
      const stored = await $.store.get(ORDER_KEY)
      if (Array.isArray(stored)) await update($, groupOrder, () => stored.map(String))
    } catch {
      // No saved order: the default one.
    }
    try {
      const stored = await $.store.get(DAYS_KEY)
      if (typeof stored === 'string' && parseDays(stored)) await update($, oldDays, () => stored)
    } catch {
      // No saved number: 7 days.
    }
    await $.ui.open({ id: PANE, title: TITLE, closeOnEscape: true })
    void refresh($)

    return { text: 'Organizer pane opened.' }
  })

  // Escape (the person's close) first clears the selection; with nothing selected it closes the pane.
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE && e.origin.kind === 'person') {
      try {
        if (await read($, movingGroup)) {
          await update($, movingGroup, () => '')
          return { value: undefined }
        }
        const sel = await read($, selected)
        if (sel.length > 0) {
          await update($, selected, () => [])
          await update($, barMode, () => '')
          return { value: undefined }
        }
      } catch {
        // fall through: close the pane
      }
    }
    return next(e)
  })

  // ── Main pane ────────────────────────────────────────────────────────────
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input, Select } = $.ui.resolve(e)
    const d = await read($, data)
    const sel = await read($, selected)
    const msg = await read($, status)
    const q = await read($, filter)
    const closed = await read($, collapsed)
    // Columns the pane body has, to stretch each group's title button across its row.
    const cols = Math.max(20, Number((e.props as { bodyColumns?: number }).bodyColumns) || 60)
    const order = await read($, groupOrder)
    const moving = await read($, movingGroup)
    const mode = await read($, barMode)
    const openFid = await read($, menuFolder)
    const dmode = await read($, dialogMode)

    const visible = d.sessions.filter(s => matches(s, q, d.folders))
    const visibleIds = visible.map(s => s.id)
    const daysText = await read($, oldDays)
    const days = parseDays(daysText)
    const olderThan = (s: Session, n: number) => n > 0 && !blocked(s) && ageMs(s.lastActivityAt) > n * DAY
    const isOld = (s: Session) => olderThan(s, days)
    // Selects exactly the visible sessions older than that; the button pressed twice lets go of them.
    const selectOld = async (text: string, canClear: boolean) => {
      const n = parseDays(text)
      if (!n) return setStatus($, 'Type a number of days, 1 or more')
      await update($, oldDays, () => String(n))
      const ids = visible.filter(s => olderThan(s, n)).map(s => s.id)
      await update($, selected, list =>
        canClear && list.length === ids.length && ids.every(id => list.includes(id)) ? [] : ids,
      )
      await setStatus($, ids.length ? '' : `No session inactive for more than ${n} days`)
      try {
        await $.store.set(DAYS_KEY, String(n))
      } catch {
        // Not saved: the number still holds for this session.
      }
    }

    // Sessions in no folder are grouped by project, most recently used project first.
    const unfiled = visible.filter(s => !s.folderId || !d.folders.some(f => f.id === s.folderId))
    const projects = [...new Set(unfiled.map(s => s.project || ''))]
    const allSections: { folder: Folder | null; project?: string; sessions: Session[] }[] = [
      ...d.folders.map(f => ({ folder: f, sessions: visible.filter(s => s.folderId === f.id) })),
      ...projects.map(p => ({ folder: null, project: p || undefined, sessions: unfiled.filter(s => (s.project || '') === p) })),
    ]
    // While searching, only folders with a match; otherwise every folder, and "No folder" when it has sessions.
    // Groups the person placed come first, in their order; the others keep the default order after them.
    const keyOf = (x: { folder: Folder | null; project?: string }) => x.folder?.id ?? (x.project ? `project:${x.project}` : NO_FOLDER)
    const rank = (k: string) => {
      const i = order.indexOf(k)
      return i < 0 ? order.length : i
    }
    allSections.sort((a, b) => rank(keyOf(a)) - rank(keyOf(b)))
    const shown = allSections.filter(x => x.folder || x.sessions.length > 0)
    const groupKeys = shown.map(keyOf)
    const sections = q ? allSections.filter(x => x.sessions.length > 0) : shown
    const selTitles = sel.map(id => d.sessions.find(s => s.id === id)?.title ?? id)
    const moveOptions = [
      ...d.folders.map(f => ({ value: f.id, label: f.name })),
      { value: NO_FOLDER, label: 'No folder' },
      { value: '__new__', label: '＋ New folder…' },
    ]
    const one = sel.length === 1 ? d.sessions.find(s => s.id === sel[0]) : undefined

    const chip = (key: string, label: string, onPress: () => unknown) => (
      <Button key={key} plain onPress={onPress}>
        <Text size="footnote" color={C.text}>
          {label}
        </Text>
      </Button>
    )

    return (
      <Box flexDirection="column" gap={1}>
        {/* Header: title, counts, search, refresh — one line */}
        <Box flexDirection="row" alignItems="center" gap={1} flexWrap="nowrap">
          <Text weight="semibold" color={C.text} wrap="truncate-end">
            Organizer
          </Text>
          <Text mono size="caption" color={C.muted} wrap="truncate-end">
            {d.loadedAt ? `${d.sessions.length} sessions · ${d.folders.length} folders` : 'not loaded'}
          </Text>
          <Box flexGrow={1} flexShrink={1} minWidth={10}>
            <Input
              key="filter"
              placeholder="Search…"
              value={q}
              onInput={value => update($, filter, () => value)}
              onSubmit={value => update($, filter, () => value)}
            />
          </Box>
          <Button
            key="create-folder"
            plain
            label="New folder"
            onPress={() => update($, barMode, m => (m === 'create' ? '' : 'create'))}
          >
            <Text color={mode === 'create' ? C.accent : C.text}>＋</Text>
          </Button>
          <Button key="fold-all" plain label="Fold all" onPress={() => update($, collapsed, () => [...groupKeys])}>
            <Text color={C.muted}>⊟</Text>
          </Button>
          <Button key="unfold-all" plain label="Unfold all" onPress={() => update($, collapsed, () => [])}>
            <Text color={C.muted}>⊞</Text>
          </Button>
          <Button key="refresh" plain label="Refresh" onPress={() => refresh($)}>
            <Text color={C.muted}>↻</Text>
          </Button>
        </Box>
        {mode === 'create' && (
          <Input
            key="create-folder-input"
            label="New folder"
            placeholder="Folder name"
            submitLabel="Create"
            autoFocus
            onSubmit={async value => {
              await update($, barMode, () => '')
              await createFolder($, value)
            }}
          />
        )}

        {/* Selection chips + counter on the right, one line */}
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" flexWrap="nowrap" gap={1}>
          <Box flexDirection="row" gap={1} flexShrink={1}>
            {(() => {
              const allSel = visibleIds.length > 0 && visibleIds.every(id => sel.includes(id))
              return chip('sel-all', allSel ? 'Deselect all' : 'Select all', () =>
                update($, selected, list =>
                  allSel ? list.filter(id => !visibleIds.includes(id)) : [...new Set([...list, ...visibleIds])],
                ),
              )
            })()}
            <Button key="sel-old" plain label={`Select sessions inactive for more than ${days || '?'} days`} onPress={() => selectOld(daysText, true)}>
              <Text size="footnote" color={C.amber}>
                ● &gt; {days || '?'}d
              </Text>
            </Button>
            <Box width={8}>
              <Input
                key="old-days"
                placeholder="days"
                value={daysText}
                submitLabel="select"
                onInput={value => update($, oldDays, () => value)}
                onSubmit={value => selectOld(value, false)}
              />
            </Box>
          </Box>
          <Text mono size="footnote" color={sel.length ? C.accent : C.muted} wrap="truncate-end">
            {sel.length} selected
          </Text>
        </Box>

        {/* Batch actions, only while something is selected */}
        {sel.length > 0 && (
          <Box flexDirection="column" gap={1}>
            <Box flexDirection="row" justifyContent="flex-end" gap={2}>
              <Button key="bar-move" plain label="Move" onPress={() => update($, barMode, m => (m === 'move' ? '' : 'move'))}>
                <Text size="footnote" color={C.text}>
                  ⇪ Move
                </Text>
              </Button>
              {one && (
                <Button key="bar-rename" plain label="Rename" onPress={() => update($, barMode, m => (m === 'rename' ? '' : 'rename'))}>
                  <Text size="footnote" color={C.text}>
                    ✎ Rename
                  </Text>
                </Button>
              )}
              <Button key="archive" plain label="Archive" onPress={() => update($, barMode, m => (m === 'confirm' ? '' : 'confirm'))}>
                <Text size="footnote" color={C.rose}>
                  ⌫ Archive
                </Text>
              </Button>
              <Button key="delete" plain label="Delete" onPress={() => update($, barMode, m => (m === 'confirm-delete' ? '' : 'confirm-delete'))}>
                <Text size="footnote" color={C.rose}>
                  ✕ Delete
                </Text>
              </Button>
            </Box>
            {mode === 'confirm-delete' && (
              <Box flexDirection="row" justifyContent="flex-end" alignItems="center" gap={2}>
                <Text size="footnote" color={C.rose} wrap="truncate-end">
                  Delete {sel.length} session(s) for good, transcripts included: {selTitles.slice(0, 3).join(', ')}
                  {sel.length > 3 ? '…' : ''}. This cannot be undone.
                </Text>
                <Button
                  key="delete-confirm"
                  variant="primary"
                  label="Delete"
                  onPress={async () => {
                    await update($, barMode, () => '')
                    await deleteSelected($)
                  }}
                />
                <Button key="delete-cancel" label="Cancel" onPress={() => update($, barMode, () => '')} />
              </Box>
            )}
            {mode === 'confirm' && (
              <Box flexDirection="row" justifyContent="flex-end" alignItems="center" gap={2}>
                <Text size="footnote" color={C.rose} wrap="truncate-end">
                  Archive {sel.length} session(s): {selTitles.slice(0, 3).join(', ')}
                  {sel.length > 3 ? '…' : ''} ?
                </Text>
                <Button
                  key="archive-confirm"
                  variant="primary"
                  label="Confirm"
                  onPress={async () => {
                    await update($, barMode, () => '')
                    await archiveSelected($)
                  }}
                />
                <Button key="archive-cancel" label="Cancel" onPress={() => update($, barMode, () => '')} />
              </Box>
            )}
            {mode === 'move' && (
              <Select
                key="move-to"
                label="Move to"
                options={moveOptions}
                onSelect={async value => {
                  if (value === '__new__') return update($, barMode, () => 'new')
                  await update($, barMode, () => '')
                  await moveSelected($, value)
                }}
              />
            )}
            {mode === 'new' && (
              <Input
                key="new-folder"
                label="New folder"
                placeholder="Folder name"
                submitLabel="Create and move"
                autoFocus
                onSubmit={async value => {
                  await update($, barMode, () => '')
                  await createAndMove($, value)
                }}
              />
            )}
            {one && mode === 'rename' && (
              <Input
                key="rename-session"
                label="New title"
                value={one.title}
                submitLabel="Rename"
                autoFocus
                onSubmit={value => renameSession($, one.id, value)}
              />
            )}
          </Box>
        )}

        {msg ? (
          <Text size="caption" color={C.muted}>
            {msg}
          </Text>
        ) : null}

        {d.loadedAt && d.sessions.length === 0 && d.folders.length === 0 && (
          <Text italic size="caption" color={C.muted}>
            No other sessions. This one is not listed.
          </Text>
        )}
        {q && sections.length === 0 && (
          <Text italic size="caption" color={C.muted}>
            No results for “{q}”
          </Text>
        )}

        {/* Folders */}
        {sections.map(({ folder, project, sessions }) => {
          const fid = folder?.id ?? (project ? `project:${project}` : NO_FOLDER)
          const heading = folder?.name ?? project ?? 'No folder'
          const isOpen = q ? sessions.length > 0 : !closed.includes(fid)
          const isMoving = moving === fid
          const selectGroup = () => update($, movingGroup, m => (m === fid ? '' : fid))
          // Pad the title so its button covers the row up to the buttons on the right: a click in the
          // empty part of the row selects the group too.
          const used = 8 + heading.length + String(sessions.length).length + (folder ? 6 : 0) + (isMoving && !q ? 9 : 0)
          const filler = '\u00a0'.repeat(Math.max(0, cols - used))
          return (
            <Box key={`folder-${fid}`} flexDirection="column" borderStyle="round" borderColor={isMoving ? C.accent : C.border}>
              <Box flexDirection="row" justifyContent="space-between" alignItems="center" paddingX={1} flexWrap="nowrap">
                {/* Left: the arrow in a fixed width, so every title starts at the same place, then the title. */}
                <Box flexDirection="row" alignItems="center" gap={1} flexGrow={1} flexShrink={1} minWidth={0} flexWrap="nowrap">
                  <Box width={2} flexShrink={0}>
                    <Button key={`chev-${fid}`} plain label={isOpen ? 'Fold' : 'Unfold'} onPress={() => update($, collapsed, list => toggle(list, fid))}>
                      <Text color={C.muted}>{isOpen ? '⌄' : '›'}</Text>
                    </Button>
                  </Box>
                  <Button key={`fold-${fid}`} plain label={heading} onPress={selectGroup}>
                    {folder ? '📁' : '📂'}{' '}
                    <Text weight="semibold" color={isMoving ? C.accent : C.text}>
                      {heading}
                    </Text>{' '}
                    <Text mono size="caption" color={C.muted}>
                      {sessions.length}
                    </Text>
                    <Text wrap="truncate-end">{filler}</Text>
                  </Button>
                </Box>
                {/* Right: every action of the group, side by side. */}
                <Box flexDirection="row" alignItems="center" gap={2} flexShrink={0}>
                  {isMoving && !q && (
                    <Box flexDirection="row" gap={1}>
                      <Button key="group-top" plain label="Move to the top" hotkey="t" onPress={() => moveGroup($, groupKeys, fid, 'top')}>
                        <Text color={C.accent}>⤒</Text>
                      </Button>
                      <Button key="group-up" plain label="Move up (h)" hotkey="h" onPress={() => moveGroup($, groupKeys, fid, 'up')}>
                        <Text color={C.accent}>▲</Text>
                      </Button>
                      <Button key="group-down" plain label="Move down (b)" hotkey="b" onPress={() => moveGroup($, groupKeys, fid, 'down')}>
                        <Text color={C.accent}>▼</Text>
                      </Button>
                    </Box>
                  )}
                  {folder && (
                    <Button
                      key={`ren-${fid}`}
                      plain
                      label="Rename folder"
                      onPress={async () => {
                        const isEditing = openFid === fid && dmode === 'rename'
                        await update($, menuFolder, () => (isEditing ? '' : fid))
                        await update($, dialogMode, () => (isEditing ? '' : 'rename'))
                      }}
                    >
                      <Text color={openFid === fid ? C.accent : C.muted}>✎</Text>
                    </Button>
                  )}
                  {folder && (
                    <Button
                      key={`del-${fid}`}
                      plain
                      label="Delete folder"
                      onPress={async () => {
                        const isAsking = openFid === fid && dmode === 'delete'
                        await update($, menuFolder, () => (isAsking ? '' : fid))
                        await update($, dialogMode, () => (isAsking ? '' : 'delete'))
                      }}
                    >
                      <Text color={C.rose}>✕</Text>
                    </Button>
                  )}
                </Box>
              </Box>
              {folder && openFid === fid && dmode === 'delete' && (
                <Box flexDirection="row" alignItems="center" gap={2} paddingX={2}>
                  <Text size="footnote" color={C.rose}>
                    Delete “{folder.name}”? Its sessions move to No folder.
                  </Text>
                  <Button key={`del-confirm-${fid}`} variant="primary" label="Delete" onPress={() => deleteFolder($, folder)} />
                  <Button key={`del-cancel-${fid}`} label="Cancel" onPress={() => closeMenu($)} />
                </Box>
              )}
              {folder && openFid === fid && dmode === 'rename' && (
                <Box paddingX={2}>
                  <Input
                    key={`ren-input-${fid}`}
                    label="New name"
                    value={folder.name}
                    submitLabel="Rename"
                    autoFocus
                    onSubmit={async value => {
                      await closeMenu($)
                      await renameFolder($, folder, value)
                    }}
                  />
                </Box>
              )}
              {isOpen && sessions.length === 0 && (
                <Box paddingX={2}>
                  <Button key={`empty-${fid}`} plain label={`Select ${heading}`} onPress={selectGroup}>
                    <Text italic size="caption" color={C.muted}>
                      No sessions in this folder
                    </Text>
                    <Text wrap="truncate-end">{'\u00a0'.repeat(Math.max(0, cols - 34))}</Text>
                  </Button>
                </Box>
              )}
              {isOpen &&
                sessions.map(s => (
                  <Box key={`row-${s.id}`} paddingX={1} hover={{ backgroundColor: C.raised }}>
                    <Button key={`s-${s.id}`} plain onPress={() => update($, selected, list => toggle(list, s.id))}>
                      <Text color={sel.includes(s.id) ? C.accent : C.muted}>{sel.includes(s.id) ? '☑' : '☐'}</Text>{' '}
                      <Text color={C.text}>{s.title}</Text>{' '}
                      {s.isRunning ? (
                        <Text mono size="caption" color={C.green}>
                          ● running{' '}
                        </Text>
                      ) : null}
                      {s.pinned ? <Text size="caption">📌 </Text> : null}
                      <Text mono size="caption" color={isOld(s) ? C.amber : C.muted}>
                        {ago(s.lastActivityAt)}
                      </Text>
                    </Button>
                  </Box>
                ))}
            </Box>
          )
        })}
      </Box>
    )
  })

}
