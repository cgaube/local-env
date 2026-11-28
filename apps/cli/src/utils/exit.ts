import { cancelFrame, isFrameClosed, logger } from '#cli/utils/logger.js'

// How a command ends early: thrown, never process.exit(). parseAsync()
// rejects with it, and main.ts ends the command in one place: the frame,
// telemetry, the exit code. Commander's own hooks don't run on a failure.
export class ExitError extends Error {
  constructor(
    readonly code: number,
    // Another local-env process ran the command and reported it (update,
    // once it upgraded local-env): this one adds nothing
    readonly handedOver = false,
  ) {
    super(`Exited with code ${code}`)
    this.name = 'ExitError'
  }
}

// By its shape: the tests' fake prompts throw their own, with no imports
export const isExitError = (error: unknown): error is ExitError =>
  error instanceof Error &&
  error.name === 'ExitError' &&
  typeof (error as ExitError).code === 'number'

// Ends the command with this code. What went wrong is printed already.
// Function declarations: TypeScript narrows after a call only then.
export function exit(code = 1): never {
  throw new ExitError(code)
}

// A command's catch: prints the error, then ends the command. An ExitError
// thrown inside (a cancelled prompt, a nested exit) goes on untouched.
export function fail(message: string, error?: unknown): never {
  if (isExitError(error)) throw error
  logger.error(message, error)
  throw new ExitError(1)
}

// The exit code of a process that a signal stopped: 128 + the signal
export const SIGNAL_EXIT_CODES = {
  SIGINT: 130,
  SIGTERM: 143,
  SIGHUP: 129,
} as const
export type Signal = keyof typeof SIGNAL_EXIT_CODES

// How a signal ends a command, in main.ts and run-folder.ts: the output closes with
// "Cancelled", and the exit code says which signal, which telemetry records
// as cancelled. A signal handler is the one place that exits by itself.
export const exitOnSignal = (signal: Signal): never => {
  if (!isFrameClosed()) cancelFrame('Cancelled')
  process.exit(SIGNAL_EXIT_CODES[signal])
}
