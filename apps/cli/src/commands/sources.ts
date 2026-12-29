import { Command } from 'commander'
import { styleText } from 'node:util'
import { LocalEnvCommand } from '#cli/utils/command.js'
import { homedir } from 'os'
import { provisionProviders } from '#cli/providers/index.js'
import { refreshDockhand } from '#cli/providers/docker/index.js'
import { getRegistries, sourcesNeedingLogin } from '#cli/logins/registry.js'
import { createStatusCache, sourceLoginLines } from '#cli/logins/listing.js'
import { pruneUnusedLogins } from '#cli/logins/wanted.js'
import {
  printStackLinks,
  syncStacks,
} from '#cli/providers/docker/stack-sync.js'
import { forgetLink } from '#cli/providers/docker/template-sync.js'
import {
  addSource,
  describeSource,
  EMPTY_SOURCE,
  sourceLabel,
  getSourceUrl,
  listSources,
  pullSources,
  readSourceContent,
  removeSource,
  summarizeSourceContent,
} from '#cli/sources/sources.js'
import { logger } from '#cli/utils/index.js'
import { closeFrameWithCallout } from '#cli/utils/logger.js'
import { askSelect } from '#cli/utils/prompt.js'
import { checkManifest } from '#cli/logins/index.js'
import { checkBootstrap, sourceBootstrap } from '#cli/core/bootstrap-plan.js'
import { offerBootstraps, runBootstraps } from '#cli/core/bootstrap.js'
import { listCatalog } from '#cli/core/tools.js'
import { fail } from '#cli/utils/exit.js'
import { checkSourceSkills } from '#cli/skills/catalog.js'
import { runMcpStep } from '#cli/mcp/update.js'
import { runSkillsStep } from '#cli/skills/update.js'

// For `sources add` and `onboard`: refuses a source whose bootstrap can't
// run (a role missing, one that gets a secret, names a login or needs a
// stack), or whose skill repositories can't be fetched
export const checkAddedSource = async (name: string) => {
  checkBootstrap(listCatalog(), name)
  await checkSourceSkills(name)
}

const withErrors =
  <A extends unknown[]>(action: (...args: A) => Promise<void>) =>
  async (...args: A) => {
    try {
      await action(...args)
    } catch (error) {
      fail('Sources failed:', error)
    }
  }

const addCommand = new LocalEnvCommand('add', {
  title: 'Add a source',
  changesState: true,
})
  .description('Add a git repo of apps, tools, skills and MCP servers')
  .argument('<repo>', 'Git URL or path of a local git repo')
  .action(
    withErrors(async (repo: string) => {
      logger.group('Sources')
      const added = await addSource(repo, {
        checkManifest,
        checkSource: checkAddedSource,
      })
      if (!added) return
      // Before the provisioning: it may set up what the registry logins use
      await offerBootstraps({ sources: [added] })
      await provisionProviders()
      // Its skill repositories, and the skills its roles install for your
      // tools
      await runSkillsStep()
      await runMcpStep()
    }),
  )

const listCommand = new LocalEnvCommand('list', {
  title: 'Sources',
  changesState: false,
})
  .description('List sources')
  .action(
    withErrors(async () => {
      const names = listSources()
      if (names.length === 0) {
        logger.info('No sources. Add one with: local-env sources add <repo>')
        return
      }
      // Only asks Dockhand when a source needs a login
      const registries =
        sourcesNeedingLogin().length > 0
          ? await getRegistries().catch(() => undefined)
          : []
      const status = createStatusCache()
      // A group per source, like the other commands' output: its label and
      // its name dimmed, what it offers, then where it comes from, dimmed
      // (like local-env status), then its logins
      for (const name of names) {
        const url = await getSourceUrl(name).catch(() => 'no remote')
        const logins = await sourceLoginLines(name, registries, status)
        const label = sourceLabel(name)
        const content = summarizeSourceContent(readSourceContent(name))
        logger.group(label ? `${label}  ${styleText('dim', name)}` : name)
        logger.log(
          content === EMPTY_SOURCE ? styleText('dim', content) : content,
        )
        logger.log(styleText('dim', url.replace(homedir(), '~')))
        if (logins.length > 0) logger.log(logins.join('\n'))
      }
    }),
  )

const removeCommand = new LocalEnvCommand('remove', {
  title: 'Remove a source',
  changesState: true,
})
  .description('Delete a source and unregister it')
  .argument(
    '[name]',
    'Source name from `local-env sources list` (default: pick from a list)',
  )
  .action(
    withErrors(async (given: string | undefined) => {
      const names = listSources()
      if (names.length === 0) {
        logger.info('No sources to remove')
        return
      }
      if (!given && !process.stdin.isTTY) {
        throw new Error('Name the source to remove: `local-env sources list`')
      }
      const name =
        given ??
        (await askSelect(
          'Which source do you want to remove?',
          names.map((value) => ({
            value,
            label: describeSource(value),
            hint: summarizeSourceContent(readSourceContent(value)),
          })),
        ))
      logger.group('Sources')
      removeSource(name)
      // The AWS profiles local-env wrote for its logins
      pruneUnusedLogins()
      logger.success(`Removed ${name}`)
      await provisionProviders()
      // The catalog without its repositories, and the skills it offered
      await runSkillsStep()
      await runMcpStep()
    }),
  )

const syncCommand = new LocalEnvCommand('sync', {
  title: 'Sync stacks with their templates',
  changesState: true,
})
  .description(
    'Pull the sources, compare deployed apps with their source, apply changes and rebuild on approval',
  )
  .option('-y, --yes', 'Apply every change without asking', false)
  .option('--dry-run', 'Only show the differences', false)
  .option('--no-pull', 'Compare with the sources as they are, without pulling')
  .argument('[source]', 'Only this source and its stacks (default: all)')
  .action(
    withErrors(
      async (
        source: string | undefined,
        options: { yes: boolean; dryRun: boolean; pull: boolean },
      ) => {
        if (source && !listSources().includes(source)) {
          throw new Error(
            `No source named "${source}". See \`local-env sources list\`.`,
          )
        }
        // Pulls, then applies what changed: apps, skills and MCP servers
        if (options.pull) {
          await pullSources(source ? [source] : undefined)
          // Points Dockhand at the new template lists; a dry run skips it, as
          // it may start Dockhand
          if (!options.dryRun) await refreshDockhand()
        }
        // A bootstrap that changed: asked first, as the stacks' secrets may
        // need what it sets up
        if (options.pull && !options.dryRun) {
          await offerBootstraps({
            yes: options.yes,
            sources: source ? [source] : undefined,
            changedOnly: true,
          })
        }
        logger.group('Stacks')
        const { applied, rebuilt, failed } = await syncStacks({
          ...options,
          source,
        })
        // The pulled sources may list new skill repositories, or change
        // their skills
        const skills = options.dryRun
          ? []
          : [...(await runSkillsStep()), ...(await runMcpStep())]
        // Last, in place of "Done", like update: green, its lines dimmed;
        // yellow when a rebuild failed, blue for a dry run
        closeFrameWithCallout(
          options.dryRun ? 'info' : failed.length > 0 ? 'warn' : 'success',
          [
            options.dryRun
              ? 'Dry run: nothing was changed'
              : failed.length > 0
                ? 'Sources synced, with failures'
                : 'Sources synced',
            ...applied.map((stack) => `${stack}: updated and redeployed`),
            ...rebuilt.map((stack) => `${stack}: rebuilt and redeployed`),
            ...failed.map((stack) => `${stack}: rebuild failed`),
            ...skills,
          ].join('\n'),
          { tinted: true },
        )
      },
    ),
  )

const linksCommand = new LocalEnvCommand('links', { changesState: true })
  .description('List the apps deployed from your sources, and their source')
  .option(
    '--forget <stack>',
    'Forget what was decided for a stack (its link, a skipped version, unlinked): the next sync asks again',
  )
  .action(
    withErrors(async (options: { forget?: string }) => {
      if (options.forget) {
        if (forgetLink(options.forget)) {
          logger.success(
            `Forgot ${options.forget}: the next \`local-env sources sync\` links it again or asks`,
          )
        } else {
          logger.info(`${options.forget}: nothing recorded for this stack`)
        }
        return
      }
      await printStackLinks()
    }),
  )

const bootstrapCommand = new LocalEnvCommand('bootstrap', {
  changesState: true,
})
  .description(
    'Run the bootstrap of the sources: the roles of their manifest that make this Mac ready for their logins',
  )
  .argument('[source]', 'Only this source (default: all)')
  .option('-v, --verbose', "Show Ansible's own output", false)
  .action(
    withErrors(
      async (source: string | undefined, options: { verbose: boolean }) => {
        const sources = source ? [source] : listSources()
        if (source && !listSources().includes(source)) {
          throw new Error(
            `No source named "${source}". See \`local-env sources list\`.`,
          )
        }
        const catalog = listCatalog()
        // Run again even when done: the command is asked for
        const plans = sources.flatMap(
          (name) => sourceBootstrap(catalog, name) ?? [],
        )
        if (plans.length === 0) {
          logger.info(
            source ? `${source} has no bootstrap` : 'No source has a bootstrap',
          )
          return
        }
        await runBootstraps(catalog, plans, options)
      },
    ),
  )

export const sourcesCommand = new Command('sources')
  .description(
    'Manage the git repos that offer apps, tools, skills and MCP servers',
  )
  .addCommand(addCommand)
  .addCommand(listCommand)
  .addCommand(removeCommand)
  .addCommand(syncCommand)
  .addCommand(linksCommand)
  .addCommand(bootstrapCommand)
