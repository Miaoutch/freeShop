// A complete, working mod. Copy this folder, rename it, then change what you like.
//
// It adds a /hello command and greets you with a toast when a session starts.
// Every hook is ($, e, next): `$` is Claude Code's interface, `e` the event,
// and `next(e)` lets Claude Code carry on as usual.
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'hello', description: 'Say hello from my-mod' })
    $.ui.toast('my-mod is loaded 👋')

    return next(e)
  })

  on('command.run', { command: 'hello' }, async () => {
    return { text: 'Hello from freeShop! Edit hooks/register.ts to make this mod your own.' }
  })
}
