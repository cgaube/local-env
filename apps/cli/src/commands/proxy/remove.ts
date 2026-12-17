import { styleText } from 'node:util'
import { LocalEnvCommand } from '#cli/utils/command.js'
import { readConfig } from '#cli/core/config.js'
import { removeHostRoute, toHost } from '#cli/core/host-routes.js'
import { logger } from '#cli/utils/logger.js'
import { fail } from '#cli/utils/exit.js'

// Like `proxy add`: scripts call it (a server's exit hook), so no home sync
// and no command lock. An unknown name is not an error: a cleanup can run twice.
export const removeCommand = new LocalEnvCommand('remove', {
  title: 'Proxy remove',
  changesState: false,
  background: true,
  frameless: true,
})
  .description(
    'Remove the route of a server running on this Mac, whoever added it',
  )
  .argument('<name>', 'myapp for myapp.<domain>, or a full name')
  .option('-q, --quiet', 'print nothing when it works')
  .action(async (name: string, options: { quiet?: boolean }) => {
    try {
      const host = toHost(name, readConfig().domain)
      const removed = await removeHostRoute(host)
      if (options.quiet) return
      if (removed) logger.done(`removed ${host}`)
      else logger.bare(styleText('dim', `No route named ${host}`))
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error))
    }
  })
