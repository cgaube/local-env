import { execa } from 'execa'
import packageJson from '#package.json' with { type: 'json' }
import { isBrewPackageInstalled } from '#cli/utils/brew.js'
import { closeFrame, logger } from '#cli/utils/logger.js'
import { runTask } from '#cli/utils/task.js'
import {
  HOMEBREW_FORMULA,
  isNewer,
  RELEASES_PAGE,
  UPGRADE_COMMAND,
} from '#cli/core/homebrew.js'
import { LOCK_HELD } from '#cli/core/command-lock.js'
import { CHECKOUT_DIR } from '#cli/core/paths.js'
import { checkLatestNow } from '#cli/core/update-check.js'
import { ExitError } from '#cli/utils/exit.js'

// Set for the new version that `update` hands over to: the version it came
// from, so it doesn't check again
const UPDATED_FROM = 'LOCAL_ENV_UPDATED_FROM'

// The first step of `update`: local-env itself. When Homebrew installs a newer
// version, the rest of the update must run on it (it restarts the core
// services, and the old binary would bring back their old version): this
// process then hands over to the new `local-env update`, with the same
// options, and exits with its code. Otherwise the update goes on here.
export const updateSelf = async ({ dryRun }: { dryRun: boolean }) => {
  const current = packageJson.version
  logger.group('local-env')

  const from = process.env[UPDATED_FROM]
  if (from) {
    if (from === current) {
      logger.warn(
        `Homebrew did not install a new version: run brew update, then ${UPGRADE_COMMAND}`,
      )
    } else logger.success(`Updated from ${from} to ${current}`)
    return
  }
  // A checkout is behind or ahead on purpose. Tests run one, with a fake
  // formula.
  if (CHECKOUT_DIR && !process.env.LOCAL_ENV_FORMULA_URL) {
    logger.info('Skipped: a checkout updates with git')
    return
  }

  const latest = await checkLatestNow()
  if (!latest) {
    logger.warn("Couldn't check for a new version: you may be offline")
    return
  }
  if (!isNewer(latest, current)) {
    logger.success(`local-env ${current} is the latest`)
    return
  }
  logger.info(`local-env ${latest} is out (you have ${current})`)
  if (dryRun) {
    logger.info('Not installed (dry run)')
    return
  }
  if (!(await isBrewPackageInstalled(HOMEBREW_FORMULA))) {
    logger.warn(
      `Not installed with Homebrew: download local-env ${latest} from ${RELEASES_PAGE}`,
    )
    return
  }

  // brew upgrade reads the formula from its local copy of the tap. It updates
  // that copy only when its last update is old enough, so it can still see
  // the old version. Update the taps first.
  await runTask('Running brew update', 'brew', ['update'], {
    done: 'Updated Homebrew',
  })
  await runTask(
    `Running ${UPGRADE_COMMAND}`,
    'brew',
    ['upgrade', HOMEBREW_FORMULA],
    {
      done: `Upgraded to local-env ${latest}`,
      // The taps are up to date: do not update them again
      env: { HOMEBREW_NO_AUTO_UPDATE: '1' },
    },
  )
  closeFrame(`Continuing with local-env ${latest}`)
  // brew's link on PATH now points at the new version. It runs under this
  // process's command lock, which stays held while it waits.
  const next = await execa('local-env', process.argv.slice(2), {
    stdio: 'inherit',
    reject: false,
    env: { [UPDATED_FROM]: current, [LOCK_HELD]: '1' },
  })
  throw new ExitError(next.exitCode ?? 1, true)
}
