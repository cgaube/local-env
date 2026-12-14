import { Command } from 'commander'
import { LocalEnvCommand } from '#cli/utils/command.js'
import { runMcpUpdate } from '#cli/mcp/update.js'
import { closeFrameWithCallout } from '#cli/utils/logger.js'
import { exit, fail } from '#cli/utils/exit.js'

// The MCP servers that the sources offer (architecture/mcp.md). The
// dashboard's MCP page picks and switches them; the CLI keeps them current.
const updateCommand = new LocalEnvCommand('update', {
  title: 'Update MCP servers',
  changesState: true,
})
  .description(
    'Write the MCP servers of your profile into the config files of your agents, and update the installed ones',
  )
  .action(async () => {
    try {
      const { summary, failed } = await runMcpUpdate()
      closeFrameWithCallout(
        failed.length > 0 ? 'warn' : 'success',
        [
          failed.length > 0
            ? 'MCP servers updated, with failures'
            : 'MCP servers updated',
          ...summary,
        ].join('\n'),
        { tinted: true },
      )
      // For scripts: a server could not be written
      if (failed.length > 0) exit()
    } catch (error) {
      fail('MCP update failed:', error)
    }
  })

export const mcpCommand = new Command('mcp').description(
  'Keep the MCP servers of the sources in your agents current',
)

mcpCommand.addCommand(updateCommand)
