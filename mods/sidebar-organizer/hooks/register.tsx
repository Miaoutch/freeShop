import { atom, read, update } from 'claude-code'
import type { Hook, McpContentBlock, Register } from 'claude-code'

import type { Data, Folder, Session } from '../types'

type Engine = Parameters<Hook<'session.start'>>[0]

const PANE = 'sidebar-organizer'
const TITLE = 'Sidebar organizer'
const NO_FOLDER = '__none__'

const data = atom({ plugin: 'sidebar-organizer', key: 'data' } as const, { folders: [], sessions: [], loadedAt: '' } as Data, {
  shape: 'data-1',
})
const selected = atom({ plugin: 'sidebar-organizer', key: 'selected' } as const, [] as string[], { shape: 'selected-1' })
const status = atom({ plugin: 'sidebar-organizer', key: 'status' } as const, '', { shape: 'status-1' })
const newFolder = atom({ plugin: 'sidebar-organizer', key: 'newFolder' } as const, '', { shape: 'newFolder-1' })
const filter = atom({ plugin: 'sidebar-organizer', key: 'filter' } as const, '', { shape: 'filter-1' })
const renaming = atom({ plugin: 'sidebar-organizer', key: 'renaming' } as const, '', { shape: 'renaming-1' })

// Calls one of the Claude desktop app's own tools (sidebar, sessions) and returns its text.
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

async function refresh($: Engine) {
  await setStatus($, 'Loading…')
  try {
    const groups = parseJson<{ id: string; name: string }[]>(await ccd($, 'ccd_sidebar', 'list_groups'), [])
    const rows = parseJson<
      {
        sessionId: string
        title?: string
        lastActivityAt?: string
        isRunning?: boolean
        group?: { id: string } | null
      }[]
    >(await ccd($, 'ccd_session_mgmt', 'list_sessions', { limit: 200 }), [])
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
    await setStatus($, `${sessions.length} sessions, ${folders.length} folders`)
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
        reason: 'Bulk archive from Sidebar organizer',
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

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter(x => x !== id) : [...list, id]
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'organizer',
      description: 'Open the Sidebar organizer pane: sidebar folders and bulk archive',
    })

    return next(e)
  })

  on('command.run', { command: 'organizer' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    void refresh($)

    return { text: 'Sidebar organizer pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input, Select } = $.ui.resolve(e)
    const d = await read($, data)
    const sel = await read($, selected)
    const msg = await read($, status)
    const draft = await read($, newFolder)
    const q = await read($, filter)
    const editing = await read($, renaming)
    const visible = d.sessions.filter(s => matches(s, q))
    const visibleIds = visible.map(s => s.id)

    const sections: { folder: Folder | null; sessions: Session[] }[] = [
      ...d.folders.map(f => ({ folder: f, sessions: visible.filter(s => s.folderId === f.id) })),
      { folder: null, sessions: visible.filter(s => !s.folderId || !d.folders.some(f => f.id === s.folderId)) },
    ]

    const moveOptions = [
      ...d.folders.map(f => ({ value: f.id, label: f.name })),
      { value: NO_FOLDER, label: 'No folder' },
    ]

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" gap={1}>
          <Button key="refresh" onPress={() => refresh($)}>
            Refresh
          </Button>
          <Text dimColor>{msg || (d.loadedAt ? '' : 'Press Refresh to load your sessions.')}</Text>
        </Box>

        <Input
          key="new-folder"
          label="New folder"
          placeholder="Folder name"
          submitLabel="Create"
          value={draft}
          onInput={value => update($, newFolder, () => value)}
          onSubmit={value => createFolder($, value)}
        />

        <Input
          key="filter"
          label="Search"
          placeholder="Filter by title"
          value={q}
          onInput={value => update($, filter, () => value)}
          onSubmit={value => update($, filter, () => value)}
        />

        <Box flexDirection="row" gap={1}>
          <Button key="sel-all" onPress={() => update($, selected, list => [...new Set([...list, ...visibleIds])])}>
            Select all
          </Button>
          <Button key="sel-none" onPress={() => update($, selected, () => [])}>
            None
          </Button>
          <Button
            key="sel-invert"
            onPress={() =>
              update($, selected, list => [
                ...list.filter(id => !visibleIds.includes(id)),
                ...visibleIds.filter(id => !list.includes(id)),
              ])
            }
          >
            Invert
          </Button>
          <Button
            key="sel-old"
            onPress={() =>
              update($, selected, () =>
                visible.filter(s => !s.isRunning && Date.now() - Date.parse(s.lastActivityAt) > 7 * DAY).map(s => s.id),
              )
            }
          >
            Idle for 7 days
          </Button>
        </Box>

        <Box flexDirection="column" gap={1} borderStyle="round" paddingX={1}>
          <Text bold>
            {sel.length} selected
          </Text>
          {sel.length > 0 && (
            <Box flexDirection="row" gap={1}>
              <Select key="move-to" label="Move to" options={moveOptions} onSelect={value => moveSelected($, value)} />
              <Button key="archive" variant="primary" onPress={() => archiveSelected($)}>
                Archive
              </Button>
              <Button key="clear" onPress={() => update($, selected, () => [])}>
                Clear selection
              </Button>
            </Box>
          )}
        </Box>

        {sections.map(({ folder, sessions }) => {
          const fid = folder?.id ?? NO_FOLDER
          const allIn = sessions.length > 0 && sessions.every(s => sel.includes(s.id))
          return (
            <Box key={`folder-${fid}`} flexDirection="column">
              <Box flexDirection="row" gap={1}>
                <Text bold>
                  📁 {folder?.name ?? 'No folder'} <Text dimColor>({sessions.length})</Text>
                </Text>
                {sessions.length > 0 && (
                  <Button
                    key={`all-${fid}`}
                    plain
                    onPress={() =>
                      update($, selected, list =>
                        allIn
                          ? list.filter(id => !sessions.some(s => s.id === id))
                          : [...new Set([...list, ...sessions.map(s => s.id)])],
                      )
                    }
                  >
                    <Text dimColor>{allIn ? 'uncheck all' : 'check all'}</Text>
                  </Button>
                )}
                {folder && (
                  <Button key={`ren-${fid}`} plain onPress={() => update($, renaming, () => folder.id)}>
                    <Text dimColor>rename</Text>
                  </Button>
                )}
                {folder && (
                  <Button key={`del-${fid}`} plain onPress={() => deleteFolder($, folder)}>
                    <Text dimColor>delete folder</Text>
                  </Button>
                )}
              </Box>
              {folder && editing === folder.id && (
                <Input
                  key={`ren-input-${fid}`}
                  label="New name"
                  value={folder.name}
                  submitLabel="Rename"
                  autoFocus
                  onSubmit={value => renameFolder($, folder, value)}
                />
              )}
              <Box flexDirection="column">
              {sessions.map(s => (
                <Button key={`s-${s.id}`} plain onPress={() => update($, selected, list => toggle(list, s.id))}>
                  {sel.includes(s.id) ? '☑' : '☐'} {s.title}{' '}
                  <Text dimColor>
                    {s.isRunning ? '· running ' : ''}
                    {ago(s.lastActivityAt)}
                  </Text>
                </Button>
              ))}
              </Box>
            </Box>
          )
        })}
      </Box>
    )
  })
}
