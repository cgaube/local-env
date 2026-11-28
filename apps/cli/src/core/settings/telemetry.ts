import { parseTelemetry as parse } from '#cli/core/config.js'
import type { Setting } from '#cli/core/settings/types.js'
import { companyDestination } from '#cli/telemetry/destinations/index.js'
import {
  describeTelemetry,
  skipPendingSignals,
} from '#cli/telemetry/telemetry.js'
import { logger } from '#cli/utils/logger.js'
import { askConfirm } from '#cli/utils/prompt.js'

// Anonymous usage and errors for local-env's maintainer (telemetry/).
// On by default: setup asks, `config set telemetry` changes it. Never the
// dashboard: a switch there would bring it back to mind on each visit.

export const telemetrySetting: Setting<'telemetry'> = {
  key: 'telemetry',
  title: 'Telemetry',
  parse,
  ask: (current) => {
    logger.info(
      'The commands you run and what fails, with a random id: never a name, a path or a secret',
    )
    return askConfirm(
      'Send anonymous usage and errors to the maintainer of local-env?',
      current,
    )
  },
  apply: async (on) => {
    logger.group('Telemetry')
    if (!on) skipPendingSignals()
    // An endpoint set on the Mac gets every command, in place of the
    // maintainer: the setting changes nothing then
    logger.success(
      companyDestination()
        ? `${describeTelemetry()}, whatever this setting`
        : describeTelemetry(),
    )
  },
}
