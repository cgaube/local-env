import { LocalEnvCommand } from '#cli/utils/command.js'
import { FLUSH_COMMAND, flushTelemetry } from '#cli/telemetry/telemetry.js'

// Hidden: started in the background by every command once it ends
// (flushInBackground), to send the telemetry log without holding it up.
// It records nothing itself.
export const telemetryFlushCommand = new LocalEnvCommand(FLUSH_COMMAND, {
  changesState: false,
  background: true,
  hidden: true,
})
  .description('Send the telemetry signals that wait (run in the background)')
  .action(async () => {
    await flushTelemetry()
  })
