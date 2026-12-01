export type Folder = { id: string; name: string }
export type Session = {
  id: string
  title: string
  folderId: string | null
  lastActivityAt: string
  isRunning: boolean
}
export type Data = { folders: Folder[]; sessions: Session[]; loadedAt: string }

declare module 'claude-code' {
  interface PluginState {
    'sidebar-organizer': {
      data: Shaped<Data>
      selected: Shaped<string[]>
      status: Shaped<string>
      newFolder: Shaped<string>
      filter: Shaped<string>
      renaming: Shaped<string>
      collapsed: Shaped<string[]>
      menuFolder: Shaped<string>
      dialogMode: Shaped<string>
      barMode: Shaped<string>
    }
  }
}
