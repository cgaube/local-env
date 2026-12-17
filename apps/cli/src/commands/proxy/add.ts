import { styleText } from 'node:util'
import { LocalEnvCommand } from '#cli/utils/command.js'
import { readConfig } from '#cli/core/config.js'
import {
  addHostRoute,
  HostRouteClash,
  readContainerRoutes,
  toHost,
  toPort,
} from '#cli/core/host-routes.js'
import { waitForListener } from '#cli/core/listener.js'
import { logger } from '#cli/utils/logger.js'
import { fail } from '#cli/utils/exit.js'

// The hosts of the running containers, from proxy-connector's routes.json
const containerHosts = () =>
  readContainerRoutes().flatMap((route) => route.hosts)

// Called by a project's own start script (a Vite plugin, Puma's on_booted, a
// shell script) each time its server starts, so it needs no home sync, no
// notices and no question: `background`. It takes no command lock either: a
// long `install` would make the server wait (architecture/host-routes.md).
export const addCommand = new LocalEnvCommand('add', {
  title: 'Proxy add',
  changesState: false,
  background: true,
  frameless: true,
})
  .description('Route a name to a server running on this Mac')
  .argument('<name>', 'myapp for myapp.<domain>, or a full name')
  .argument(
    '<port>',
    'the port of the server, on 127.0.0.1: the route ends with the process that listens on it',
  )
  .option('-q, --quiet', 'print nothing when it works (errors are printed)')
  .action(async (name: string, port: string, options: { quiet?: boolean }) => {
    try {
      const host = toHost(name, readConfig().domain)
      const portNumber = toPort(port)
      // The target first, so it reads as a header above the server's own
      // output (`proxy add … &`, then `exec server`). The route goes live
      // about 30 ms after the port opens, so nothing more is needed then.
      if (!options.quiet) {
        logger.banner(
          `proxied at https://${host} ${styleText('dim', `→ 127.0.0.1:${portNumber}`)}`,
        )
      }
      let waited = false
      const { updated } = await addHostRoute({
        host,
        port: portNumber,
        pid: await waitForListener(portNumber, () => {
          waited = true
          if (!options.quiet) {
            logger.bare(
              styleText('dim', `Waiting for a server on port ${portNumber}…`),
            )
          }
        }),
        folder: process.cwd(),
        containerHosts: containerHosts(),
      })
      // After a wait, or a change: else the server's own lines say it is up
      if (!options.quiet && (waited || updated)) {
        logger.done(`live${updated ? ' (updated)' : ''}`)
      }
    } catch (error) {
      if (error instanceof HostRouteClash) {
        fail(
          `${error.message}. Stop that server, or run \`local-env proxy remove ${error.owner.host}\`.`,
        )
      }
      fail(error instanceof Error ? error.message : String(error))
    }
  })
