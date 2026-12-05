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
const newFolder = atom({ plugin: 'sidebar-organizer', key: 'newFolder' } as const, '', { shape: 'newFolder-1' })
const filter = atom({ plugin: 'sidebar-organizer', key: 'filter' } as const, '', { shape: 'filter-1' })
const renaming = atom({ plugin: 'sidebar-organizer', key: 'renaming' } as const, '', { shape: 'renaming-1' })
const collapsed = atom({ plugin: 'sidebar-organizer', key: 'collapsed' } as const, [] as string[], { shape: 'collapsed-1' })
// Folder whose action dialog is open ('' none), and what the dialog or bottom bar is asking for.
const menuFolder = atom({ plugin: 'sidebar-organizer', key: 'menuFolder' } as const, '', { shape: 'menuFolder-1' })
const dialogMode = atom({ plugin: 'sidebar-organizer', key: 'dialogMode' } as const, '', { shape: 'dialogMode-1' })
const barMode = atom({ plugin: 'sidebar-organizer', key: 'barMode' } as const, '', { shape: 'barMode-1' })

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
  group?: { id: string } | null
}

const LIMIT = 200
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
    }))
    await update($, data, () => ({ folders, sessions, loadedAt: new Date().toISOString() }))
    const ids = new Set(sessions.map(s => s.id))
    await update($, selected, list => list.filter(id => ids.has(id)))
    await setStatus(
      $,
      limit < LIMIT
        ? `Showing the ${sessions.length} most recent sessions: the full list is too long for the app to send at once`
        : `${sessions.length} sessions, ${folders.length} folders`,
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
    await update($, newFolder, () => '')
    await refresh($)
    await setStatus($, `Folder “${clean}” created`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

async function moveSelected($: Engine, folderId: string) {
  const ids = await read($, selected)
  if (ids.length === 0) return setStatus($, 'No session selected')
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
  }
}

async function archiveSelected($: Engine) {
  const ids = await read($, selected)
  if (ids.length === 0) return setStatus($, 'No session selected')
  let done = 0
  const failed: string[] = []
  for (const id of ids) {
    await setStatus($, `Archiving ${done + failed.length + 1}/${ids.length}…`)
    try {
      await ccd($, 'ccd_session_mgmt', 'archive_session', {
        session_id: id,
        reason: 'Bulk archive from the Organizer mod',
      })
      done++
    } catch {
      failed.push(id)
    }
  }
  await update($, selected, () => failed)
  await refresh($)
  await setStatus(
    $,
    failed.length
      ? `${done} archived, ${failed.length} refused (open, pinned or running)`
      : `Archived ${done} session(s)`,
  )
}

// The app takes up to 25 sessions per delete call and shows one approval card for each call.
const DELETE_BATCH = 25
let deleting = false

async function deleteSelected($: Engine) {
  if (deleting) return
  const ids = await read($, selected)
  if (ids.length === 0) return setStatus($, 'No session selected')
  const { sessions } = await read($, data)
  const running = new Set(sessions.filter(s => s.isRunning).map(s => s.id))
  const skipped = ids.filter(id => running.has(id))
  const todo = ids.filter(id => !running.has(id))
  deleting = true
  let error = ''
  try {
    for (let i = 0; i < todo.length; i += DELETE_BATCH) {
      await setStatus(
        $,
        `Deleting… waiting for your approval in the app (${i + 1}-${Math.min(i + DELETE_BATCH, todo.length)} of ${todo.length})`,
      )
      try {
        await ccd($, 'ccd_session_mgmt', 'delete_session', {
          session_ids: todo.slice(i, i + DELETE_BATCH),
          reason: 'Bulk delete from the Organizer mod',
        })
      } catch (err) {
        error = (err as Error).message
      }
    }
  } finally {
    deleting = false
  }
  await refresh($)
  // Whatever is still listed was not deleted (declined, pinned, open on screen, worktree with changes).
  const left = new Set((await read($, data)).sessions.map(s => s.id))
  const kept = todo.filter(id => left.has(id))
  await update($, selected, () => [...skipped, ...kept])
  const parts = [`Deleted ${todo.length - kept.length} session(s)`]
  if (skipped.length) parts.push(`skipped ${skipped.length} (running)`)
  if (kept.length) parts.push(`${kept.length} not deleted (declined, pinned or in use)`)
  if (error && kept.length) parts.push(error.slice(0, 120))
  await setStatus($, parts.join(', '))
}

async function deleteFolder($: Engine, folder: Folder) {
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
  await update($, renaming, () => '')
  if (!clean || clean === folder.name) return
  try {
    await ccd($, 'ccd_sidebar', 'rename_group', { group_id: folder.id, name: clean })
    await refresh($)
    await setStatus($, `Folder renamed to “${clean}”`)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

function matches(s: Session, q: string): boolean {
  return !q || s.title.toLowerCase().includes(q.toLowerCase())
}

const DAY = 86400000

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
  if (min < 60) return `${min} min`
  const h = Math.round(min / 60)
  if (h < 48) return `${h} h`
  return `${Math.round(h / 24)} d`
}

async function closeMenu($: Engine) {
  await update($, menuFolder, () => '')
  await update($, dialogMode, () => '')
}

async function createAndMove($: Engine, name: string) {
  const clean = name.trim()
  if (!clean) return
  try {
    await ccd($, 'ccd_sidebar', 'create_group', { name: clean })
    await refresh($)
    const folder = (await read($, data)).folders.find(f => f.name === clean)
    if (folder) await moveSelected($, folder.id)
  } catch (err) {
    await setStatus($, `Error: ${(err as Error).message}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'organizer',
      description: 'Open the Organizer pane: sidebar folders and bulk actions on sessions',
    })

    return next(e)
  })

  on('command.run', { command: 'organizer' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE, closeOnEscape: true })
    void refresh($)

    return { text: 'Organizer pane opened.' }
  })

  // Escape (the person's close) first clears the selection; with nothing selected it closes the pane.
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE && e.origin.kind === 'person') {
      const sel = await read($, selected)
      if (sel.length > 0) {
        await update($, selected, () => [])
        await update($, barMode, () => '')
        return { value: undefined }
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
    const mode = await read($, barMode)
    const openFid = await read($, menuFolder)
    const dmode = await read($, dialogMode)

    const visible = d.sessions.filter(s => matches(s, q))
    const visibleIds = visible.map(s => s.id)
    const isOld = (s: Session) => !s.isRunning && ageMs(s.lastActivityAt) > 7 * DAY

    const sections: { folder: Folder | null; sessions: Session[] }[] = [
      ...d.folders.map(f => ({ folder: f, sessions: visible.filter(s => s.folderId === f.id) })),
      { folder: null, sessions: visible.filter(s => !s.folderId || !d.folders.some(f => f.id === s.folderId)) },
    ]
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
            label="Create folder"
            onPress={() => update($, barMode, m => (m === 'create' ? '' : 'create'))}
          >
            <Text color={mode === 'create' ? C.accent : C.text}>＋</Text>
          </Button>
          <Button key="refresh" plain label="Refresh" onPress={() => refresh($)}>
            <Text color={C.muted}>↻</Text>
          </Button>
        </Box>
        {mode === 'create' && (
          <Input
            key="create-folder-input"
            label="Create folder"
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
            <Button key="sel-old" plain onPress={() => update($, selected, () => visible.filter(isOld).map(s => s.id))}>
              <Text size="footnote" color={C.amber}>
                ● &gt; 7d
              </Text>
            </Button>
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
                <Text size="footnote" color={C.rose}>
                  Delete {sel.length} session(s) for good, transcripts included? This cannot be undone.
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
                <Text size="footnote" color={C.rose}>
                  Archive {sel.length} session(s)?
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

        {/* Folders */}
        {sections.map(({ folder, sessions }) => {
          const fid = folder?.id ?? NO_FOLDER
          const isOpen = q ? sessions.length > 0 : !closed.includes(fid)
          return (
            <Box key={`folder-${fid}`} flexDirection="column" borderStyle="round" borderColor={C.border}>
              <Box flexDirection="row" justifyContent="space-between" alignItems="center" paddingX={1}>
                <Box flexDirection="row" alignItems="center" gap={1}>
                  <Button key={`fold-${fid}`} plain label={folder?.name ?? 'No folder'} onPress={() => update($, collapsed, list => toggle(list, fid))}>
                    <Text color={C.muted}>{isOpen ? '⌄' : '›'}</Text> {folder ? '📁' : '📂'}{' '}
                    <Text weight="semibold" color={C.text}>
                      {folder?.name ?? 'No folder'}
                    </Text>{' '}
                    <Text mono size="caption" color={C.muted}>
                      {sessions.length}
                    </Text>
                  </Button>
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
                </Box>
                {folder && (
                  <Button key={`del-${fid}`} plain label="Delete folder" onPress={() => deleteFolder($, folder)}>
                    <Text color={C.rose}>✕</Text>
                  </Button>
                )}
              </Box>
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
                  <Text italic size="caption" color={C.muted}>
                    No sessions in this folder
                  </Text>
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
