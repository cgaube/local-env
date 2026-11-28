// The last error the command printed (logger.error): telemetry reports it
// when the command fails (telemetry/telemetry.ts). Kept here, without imports, so
// the logger doesn't load telemetry. And what a check found wrong (doctor).

export type PrintedError = { type: string; message: string }

let last: PrintedError | null = null

export const noteError = (message: string, error?: unknown) => {
  last = {
    type: error instanceof Error ? error.name : 'Error',
    message:
      error === undefined
        ? message
        : `${message} ${error instanceof Error ? error.message : String(error)}`,
  }
}

export const lastError = () => last

// The groups of the checks that failed (doctor): problems found on the Mac,
// not errors of local-env. Telemetry records them as such, with no error.
let findings: string[] | null = null

export const noteFindings = (groups: string[]) => {
  findings = groups
}

export const commandFindings = () => findings
