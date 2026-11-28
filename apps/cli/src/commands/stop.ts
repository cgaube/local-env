import { LocalEnvCommand } from '#cli/utils/command.js'
import { stopAgent } from '#cli/core/agent.js'
import { logger, runCompose } from '#cli/utils/index.js'
import { fail } from '#cli/utils/exit.js'

// Stacks installed through Dockhand are separate compose projects and keep running
export const stopCommand = new LocalEnvCommand('stop', {
  title: 'Stop local-env',
  changesState: true,
})
  .description('Stop the proxy, Dockhand and the helper services')
  .alias('down')
  .action(async () => {
    try {
      // As start: a group, then the tasks
      logger.group('Core stack')
      await runCompose('Stopping services', ['down'], {
        done: 'Services stopped',
      })
      // With the services: `start` brings both back
      if (await stopAgent()) {
        logger.group('Dashboard agent')
        logger.success('Dashboard agent stopped')
      }
    } catch (error) {
      fail('Error stopping services:', error)
    }
  })
