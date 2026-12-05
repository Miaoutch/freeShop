import type { EngineInterface, Register } from 'claude-code'

const STORE_KEY = 'language' // the language set with /lang, or 'off'
const OFF = 'off'

/** The instruction added to the system prompt. */
const instruction = (language: string) =>
  `Always answer the user in ${language}, whatever language they write in. ` +
  'Keep code, identifiers, file names, shell commands, error messages and commit messages in their original language: ' +
  'do not translate them.'

/** A language name from the user: one short line, no control characters. */
const clean = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The language in force: what /lang stored, else the option; undefined when switched off. */
async function current($: EngineInterface, fallback: string): Promise<string | undefined> {
  const stored = await $.store.get(STORE_KEY)
  if (typeof stored === 'string' && stored !== '') return stored === OFF ? undefined : stored
  return fallback === '' ? undefined : fallback
}

export const register: Register = (on, options) => {
  const fallback = typeof options.language === 'string' ? clean(options.language) : 'French'

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'lang',
      description: 'Set the language Claude always answers in, or turn it off',
      argumentHint: '<language> | off | default',
    })
    return next(e)
  })

  on('command.run', { command: 'lang' }, async ($, e) => {
    const arg = clean(e.args)
    if (arg === '') return { text: await describe($, fallback) }
    if (arg.length > 40) return { text: 'That does not look like a language name (40 characters at most).' }
    if (arg.toLowerCase() === OFF) {
      await $.store.set(STORE_KEY, OFF)
      return { text: 'Always-language is off. Claude answers in whatever language you write in.' }
    }
    if (arg.toLowerCase() === 'default') {
      await $.store.delete(STORE_KEY)
      return { text: `Back to the configured language (${fallback}).` }
    }
    await $.store.set(STORE_KEY, arg)
    return { text: `Claude will always answer in ${arg} from your next message.` }
  })

  // Attach the instruction as hidden context to every prompt the person sends.
  // (User mods may not edit the system prompt: the engine skips prompt.compose for them.)
  on('prompt.submit', async ($, e, next) => {
    const language = await current($, fallback)
    if (language === undefined) return next(e)
    return next({ ...e, context: [...(e.context ?? []), instruction(language)] })
  }).catch(($, e, next) => (next.called ? next(e) : next(e)))
}

/** What /lang says when called without a language. */
async function describe($: EngineInterface, fallback: string): Promise<string> {
  const language = await current($, fallback)
  return language === undefined
    ? 'Always-language is off. Use /lang <language> to turn it on.'
    : `Claude always answers in ${language}. Use /lang <language> to change it or /lang off to stop.`
}
