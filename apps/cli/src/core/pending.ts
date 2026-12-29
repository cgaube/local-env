import { BOOTSTRAP_COMMAND, pendingBootstraps } from '#cli/core/bootstrap.js'
import { listCatalog, toolsToInstall } from '#cli/core/tools.js'
import { pendingMcp } from '#cli/mcp/update.js'
import type { Pending, Provider } from '#cli/providers/types.js'
import { sourceLabel } from '#cli/sources/sources.js'
import { pendingSkills } from '#cli/skills/update.js'
import { logger } from '#cli/utils/logger.js'

// What `update` says is waiting, one check per kind of content. A check that
// fails only warns: the update is done.
export const findPending = async (
  providers: Provider[],
  options: { dryRun: boolean },
): Promise<Pending[]> => {
  const of = (label: string, command: string, items: string[]) =>
    items.map((item) => ({ what: `${label} ${item}`, command }))
  const checks: [string, () => Promise<Pending[]>][] = [
    [
      'Bootstraps',
      async () =>
        pendingBootstraps(listCatalog())
          // Only one that ran: `install` and `login` run the others anyway
          .filter(({ changed }) => changed)
          .map(({ source }) => ({
            what: `Bootstrap changed: ${sourceLabel(source) ?? source}`,
            command: `${BOOTSTRAP_COMMAND} ${source}`,
          })),
    ],
    ...providers.map((provider): [string, () => Promise<Pending[]>] => [
      'Apps',
      () => provider.pending(options),
    ]),
    [
      'Tools',
      async () => {
        const tools = toolsToInstall()
        const items = tools.length ? [`to install: ${tools.join(', ')}`] : []
        return of('Tools', 'local-env install', items)
      },
    ],
    [
      'Skills',
      async () =>
        of('Skills', 'local-env skills update', await pendingSkills()),
    ],
    [
      'MCP servers',
      async () => of('MCP', 'local-env mcp update', await pendingMcp()),
    ],
  ]

  logger.group('Changes')
  const pending: Pending[] = []
  let failed = false
  for (const [name, check] of checks) {
    try {
      pending.push(...(await check()))
    } catch (error) {
      failed = true
      logger.warn(
        `${name} not checked: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
  if (!failed) {
    logger.success('Checked your apps, tools, skills and MCP servers')
  }
  return pending
}
