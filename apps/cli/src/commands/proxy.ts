import { Command } from 'commander'
import { addCommand } from '#cli/commands/proxy/add.js'
import { removeCommand } from '#cli/commands/proxy/remove.js'
import { routesCommand } from '#cli/commands/proxy/routes.js'

export const proxyCommand = new Command('proxy').description(
  'Inspect and manage the nginx proxy',
)

proxyCommand.addCommand(routesCommand)
proxyCommand.addCommand(addCommand)
proxyCommand.addCommand(removeCommand)
