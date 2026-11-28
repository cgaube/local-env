import packageJson from '#package.json' with { type: 'json' }
import { UPDATE_COMMAND } from '#cli/core/homebrew.js'
import { findOutdatedServices } from '#cli/core/outdated.js'
import { CHECKOUT_DIR } from '#cli/core/paths.js'
import { findNewerVersion } from '#cli/core/update-check.js'
import { takeTelemetryNotice } from '#cli/telemetry/telemetry.js'
import { logger } from '#cli/utils/logger.js'

// What the user must know before a command runs, shown at the top of its
// output: core services of an older version, a newer local-env, and, once,
// that telemetry is on

export type Notices = { outdated: string[]; newer: string | null }

export const NO_NOTICES: Notices = { outdated: [], newer: null }

// Before the frame opens: these ask Docker and the Homebrew formula
export const findNotices = async (check: {
  outdated: boolean
  newer: boolean
}): Promise<Notices> => ({
  outdated: check.outdated ? await findOutdatedServices() : [],
  // A checkout is behind or ahead on purpose, and brew doesn't update it.
  // Tests run one, with a fake formula.
  newer:
    check.newer && (!CHECKOUT_DIR || process.env.LOCAL_ENV_FORMULA_URL)
      ? await findNewerVersion(packageJson.version)
      : null,
})

// Once the frame is open. The telemetry notice is shown once, ever: only
// when `telemetry` is set.
export const showNotices = (
  { outdated, newer }: Notices,
  { telemetry }: { telemetry: boolean },
) => {
  if (outdated.length > 0) {
    logger.callout(
      'warn',
      [
        'Outdated core services',
        `They run an older version of local-env: ${outdated.join(', ')}.`,
        'Run `local-env start` to update them.',
      ].join('\n'),
      { tinted: true, padded: false },
    )
  }
  if (newer) {
    logger.callout(
      'info',
      [
        'A new version is available',
        `local-env ${newer} is out. Run \`${UPDATE_COMMAND}\` to get it.`,
      ].join('\n'),
    )
  }
  if (telemetry && takeTelemetryNotice()) {
    logger.callout(
      'info',
      [
        'local-env sends anonymous usage and errors',
        'The commands you run and what fails, with a random id: never a name, a path or a secret.',
        'Turn it off with `local-env config set telemetry false`.',
      ].join('\n'),
    )
  }
}
