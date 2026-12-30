import { LocalEnvCommand } from '#cli/utils/command.js'
import { providers, provisionProviders } from '#cli/providers/index.js'
import { ensureCertificate } from '#cli/core/certificate.js'
import { readConfig } from '#cli/core/config.js'
import { ensureRuntimeDirs } from '#cli/core/home.js'
import { updateSelf } from '#cli/core/self-update.js'
import { runAgentStep } from '#cli/core/agent.js'
import { pullSources } from '#cli/sources/sources.js'
import { closeFrameWithCallout } from '#cli/utils/logger.js'
import { findPending } from '#cli/core/pending.js'
import { runStep } from '#cli/utils/task.js'
import {
  runCompose,
  execCompose,
  execDocker,
  isDockerRunning,
  logger,
} from '#cli/utils/index.js'
import { exit, fail } from '#cli/utils/exit.js'

const lines = (stdout: unknown) =>
  String(stdout ?? '')
    .split('\n')
    .filter(Boolean)

// The images of the core services, by ID
const coreImages = async () => {
  const { stdout } = await execCompose(['images', '-q'], { capture: true })
  return lines(stdout).map((id) => id.replace(/^sha256:/, ''))
}

// Removes the images that the core services left behind: those of before that
// no tag names now. Only ours, never another project's. One still in use
// stays.
const removeOldImages = async (before: string[]) => {
  if (before.length === 0) return
  const { stdout } = await execDocker(
    ['images', '--filter', 'dangling=true', '--quiet', '--no-trunc'],
    { capture: true },
  )
  const dangling = lines(stdout).map((id) => id.replace(/^sha256:/, ''))
  const old = dangling.filter((id) => before.some((image) => id === image))
  if (old.length === 0) return
  try {
    await execDocker(['image', 'rm', ...old], { capture: true })
  } catch {
    // A container still uses one
  }
}

// Pulls and rebuilds the core stack, including the base images of the local
// builds, then recreates whatever changed
const updateCoreStack = async () => {
  logger.group('Core stack')
  ensureRuntimeDirs()
  const before = await coreImages()
  await runCompose('Pulling core images', ['pull', '--ignore-buildable'], {
    done: 'Core images pulled',
  })
  await runCompose('Rebuilding local images', ['build', '--pull'], {
    done: 'Local images rebuilt',
  })
  await runCompose(
    'Restarting changed services',
    ['up', '-d', '--wait', '--remove-orphans'],
    { done: 'Core services running' },
  )
  await runStep('Removing old core images', () => removeOldImages(before))
}

export const updateCommand = new LocalEnvCommand('update', {
  title: 'Update local-env',
  changesState: true,
  recreatesServices: true,
})
  .description(
    'Update local-env, its core services and your sources, then list what changed in them',
  )
  .option(
    '--dry-run',
    'Pull sources and show what changed, without touching containers',
    false,
  )
  .action(async (options: { dryRun: boolean }) => {
    try {
      // Hands over to the new version, if Homebrew installs one
      await updateSelf(options)

      if (!(await isDockerRunning())) {
        logger.error('Docker is not running. Start Docker and retry.')
        exit()
      }

      logger.group('Certificate')
      if (options.dryRun) {
        logger.info('Skipped (dry run)')
      } else {
        await ensureCertificate(readConfig().domain)
      }

      if (options.dryRun) {
        logger.group('Core stack')
        logger.info('Skipped (dry run)')
      } else {
        await updateCoreStack()
      }

      await pullSources()
      // Provisioning starts the providers' apps, so a dry run skips it
      if (!options.dryRun) await provisionProviders()
      // A new version, or a checkout edited since `start`: the agent of
      // the old one would run the dashboard's next install
      if (!options.dryRun) await runAgentStep()

      // Said, never applied: each has its own command
      const pending = await findPending(providers, options)

      // Last, in place of "Done": green, its lines dimmed; blue for a dry run
      closeFrameWithCallout(
        options.dryRun ? 'info' : 'success',
        [
          options.dryRun ? 'Dry run: nothing was changed' : 'Update complete',
          ...(pending.length
            ? [
                'New in your sources, run what you want:',
                // The command on its own line: a long `what` wraps, and
                // never cuts it
                ...pending.flatMap(({ what, command }) => [
                  what,
                  `  ${command}`,
                ]),
              ]
            : ['Nothing new in your sources']),
        ].join('\n'),
        { tinted: true },
      )
    } catch (error) {
      fail('Update failed:', error)
    }
  })
