import { Command } from 'commander'
import { LocalEnvCommand } from '#cli/utils/command.js'
import { refreshDockhand } from '#cli/providers/docker/index.js'
import { syncStacks } from '#cli/providers/docker/stack-sync.js'
import { closeFrameWithCallout, logger } from '#cli/utils/logger.js'
import { fail } from '#cli/utils/exit.js'

// The apps deployed from the sources. `sources sync` does the same after it
// pulls them, then updates the skills and MCP servers too.
const updateCommand = new LocalEnvCommand('update', {
  title: 'Update apps',
  changesState: true,
})
  .description(
    'Compare deployed apps with their source, apply changes and rebuild on approval',
  )
  .option('-y, --yes', 'Apply every change without asking', false)
  .option('--dry-run', 'Only show the differences', false)
  .action(async (options: { yes: boolean; dryRun: boolean }) => {
    try {
      // Starts Dockhand if needed; a dry run leaves it as it is
      if (!options.dryRun) await refreshDockhand()
      logger.group('Stacks')
      const { applied, rebuilt, failed } = await syncStacks(options)
      closeFrameWithCallout(
        options.dryRun ? 'info' : failed.length > 0 ? 'warn' : 'success',
        [
          options.dryRun
            ? 'Dry run: nothing was changed'
            : failed.length > 0
              ? 'Apps updated, with failures'
              : 'Apps updated',
          ...applied.map((stack) => `${stack}: updated and redeployed`),
          ...rebuilt.map((stack) => `${stack}: rebuilt and redeployed`),
          ...failed.map((stack) => `${stack}: rebuild failed`),
        ].join('\n'),
        { tinted: true },
      )
    } catch (error) {
      fail('Apps update failed:', error)
    }
  })

export const appsCommand = new Command('apps').description(
  'Keep the apps deployed from your sources current',
)

appsCommand.addCommand(updateCommand)
