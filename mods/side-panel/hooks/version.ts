// Version helpers for the Side Panel. register.tsx reads the app's installed_plugins.json and compares the
// version installed there with the version this chat is running (BUILD_VERSION); when a newer one is
// installed, it asks /reload-plugins once and otherwise shows a notice. Pure functions: no file access here.
/** Key of this mod in installed_plugins.json. */
export const INSTALLED_KEY = 'side-panel@freeshop'

/** How long to wait after asking /reload-plugins before showing the "quit and reopen" notice. */
export const RELOAD_WAIT_MS = 120_000

/** How often the installed version is checked. */
export const VERSION_EVERY_MS = 60_000

/** [major, minor, patch] of a version text such as "1.2.3" or "v1.2.3-beta", or null. */
export function versionParts(text: unknown): [number, number, number] | null {
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.+-]*)?\s*$/.exec(String(text ?? ''))
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/** True when version a is newer than version b; false when either cannot be read. */
export function isNewerVersion(a: unknown, b: unknown): boolean {
  const x = versionParts(a)
  const y = versionParts(b)
  if (!x || !y) return false
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i]! > y[i]!
  return false
}

/** Newest version of this mod listed in the text of installed_plugins.json, or undefined. */
export function installedVersionOf(text: string): string | undefined {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return undefined
  }
  const rows = (data as { plugins?: Record<string, unknown> } | null)?.plugins?.[INSTALLED_KEY]
  if (!Array.isArray(rows)) return undefined
  let best: string | undefined
  for (const row of rows) {
    const v = (row as { version?: unknown } | null)?.version
    if (typeof v !== 'string' || !versionParts(v)) continue
    if (best === undefined || isNewerVersion(v, best)) best = v
  }
  return best
}

/** Notice shown when a newer version is installed than the one this chat runs. */
export const staleText = (installed: string, running: string) =>
  `Side Panel ${installed} is installed, this chat runs ${running}. Quit and reopen Claude to load it.`

/** Prefix of each log line: the version and the first 8 characters of the chat id. */
export const logPrefix = (version: string, chatId: string) => `${version} ${(chatId || '--------').slice(0, 8).padEnd(8, '-')} `
