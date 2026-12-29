import { syncBuildContexts } from '#cli/sources/sources.js'
import { execCompose, runCompose } from '#cli/utils/exec.js'
import { logger } from '#cli/utils/logger.js'
import type { Provider } from '#cli/providers/types.js'
import { registryTokensStep } from '#cli/logins/registry-tokens.js'
import { registryLoginsStep } from '#cli/logins/registry.js'
import { findPendingSync } from '#cli/providers/docker/stack-sync.js'
import { autoUpdateStep } from '#cli/providers/docker/steps/auto-update.js'
import { exposureWarningStep } from '#cli/providers/docker/steps/exposure-warning.js'
import { localEnvironmentStep } from '#cli/providers/docker/steps/local-environment.js'
import { sidebarStep } from '#cli/providers/docker/steps/sidebar.js'
import {
  ownTemplateSourcesStep,
  removeBuiltinTemplatesStep,
} from '#cli/providers/docker/steps/template-sources.js'
import type { DockhandStep } from '#cli/providers/docker/types.js'

// Steps run in order; add new provisioning steps here
const steps: DockhandStep[] = [
  localEnvironmentStep,
  exposureWarningStep,
  autoUpdateStep,
  sidebarStep,
  removeBuiltinTemplatesStep,
  ownTemplateSourcesStep,
  // Last: they may ask questions, after the steps that need none
  registryLoginsStep,
  registryTokensStep,
]

// The services provisioning starts: Dockhand and the server of its templates
const DOCKHAND_SERVICES = ['dockhand', 'catalog-server']

const provision = async () => {
  logger.group('Dockhand')
  // catalog-server serves them to Docker's builder
  await syncBuildContexts()
  await runCompose(
    'Starting Dockhand',
    ['up', '-d', '--wait', ...DOCKHAND_SERVICES],
    { done: 'Dockhand running' },
  )

  // One line, only when a step changed something: which settings did is
  // detail for the people who change local-env
  let changed = false
  for (const step of steps) {
    if ((await step.run()) !== 'unchanged') changed = true
  }
  if (changed) logger.success('Dockhand set up for local-env')
}

// For `sources sync`, after the pull: the part of provisioning a template
// change needs, printed only when it does something. Starts Dockhand and
// catalog-server if needed (the sync uses them).
export const refreshDockhand = async () => {
  const { stdout } = await execCompose(
    ['ps', '--status', 'running', '--services', ...DOCKHAND_SERVICES],
    { capture: true },
  )
  const running = (stdout ?? '').split('\n').filter(Boolean)
  if (running.length < DOCKHAND_SERVICES.length) {
    await runCompose(
      'Starting Dockhand',
      ['up', '-d', '--wait', ...DOCKHAND_SERVICES],
      { done: 'Dockhand running' },
    )
  }
  // A pulled source can need a new registry login. The ECR tokens say
  // themselves when they change.
  if ((await registryLoginsStep.run()) !== 'unchanged') {
    logger.success('Registry logins saved in Dockhand')
  }
  await registryTokensStep.run()
}

const pending = async (options: { dryRun: boolean }) => {
  const { changed, builds } = await findPendingSync(options)
  const stacks = [...new Set([...changed, ...builds])]
  return stacks.length
    ? [
        {
          what: `Apps changed: ${stacks.join(', ')}`,
          command: 'local-env apps update',
        },
      ]
    : []
}

export const dockerProvider: Provider = { name: 'docker', provision, pending }
