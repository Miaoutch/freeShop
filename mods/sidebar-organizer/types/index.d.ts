export type Folder = { id: string; name: string }
export type Session = {
  id: string
  title: string
  folderId: string | null
  lastActivityAt: string
  isRunning: boolean
  pinned?: boolean
  // The project (folder name) the session runs in, as the sidebar groups them.
  project?: string
}
export type Data = { folders: Folder[]; sessions: Session[]; loadedAt: string }

declare module 'claude-code' {
  interface PluginState {
    'sidebar-organizer': {
      data: Shaped<Data>
      selected: Shaped<string[]>
      status: Shaped<string>
      filter: Shaped<string>
      collapsed: Shaped<string[]>
      menuFolder: Shaped<string>
      dialogMode: Shaped<string>
      barMode: Shaped<string>
      groupOrder: Shaped<string[]>
      oldDays: Shaped<string>
      movingGroup: Shaped<string>
    }
  }
}
