import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir, release, userInfo } from 'node:os'
import { join } from 'node:path'
import lockfile from 'proper-lockfile'
import { stripVTControlCharacters } from 'node:util'
import packageJson from '#package.json' with { type: 'json' }
import { selfArgv } from '#cli/core/agent.js'
import { checkConfig } from '#cli/core/config.js'
import { CHECKOUT_DIR, HOME_DIR } from '#cli/core/paths.js'
import {
  companyDestination,
  configuredDestinations,
} from '#cli/telemetry/destinations/index.js'
import {
  type OtlpConfig,
  otelDisabled,
  otelEndpointSet,
} from '#cli/telemetry/destinations/otlp.js'
import type { ConfiguredDestination } from '#cli/telemetry/destinations/types.js'
import {
  decodeLine,
  encodeLine,
  type ReadRecord,
  type Resource,
  type SpanEvent,
  type TelemetryRecord,
} from '#cli/telemetry/otlp.js'
import { commandFindings, lastError } from '#cli/utils/last-error.js'
import { errorId } from '#cli/telemetry/anonymize.js'
import type { TelemetryEnvironment } from '#cli/telemetry/otlp.js'

// Why nothing goes to the maintainer although the setting is on:
// OTEL_SDK_DISABLED (nothing is sent at all), a company's OpenTelemetry
// endpoint (it gets everything instead), LOCAL_ENV_DISABLE_TELEMETRY,
// DO_NOT_TRACK or CI
export type TelemetryBlock =
  | 'otel-sdk-disabled'
  | 'company-endpoint'
  | 'local-env-disable-telemetry'
  | 'do-not-track'
  | 'ci'

// Anonymous usage and errors (docs/3-how-it-works/telemetry.md). Every
// signal is written, when it happens (even in an exit handler), to the
// telemetry log: OTLP JSON lines (otlp.ts) in volumes/telemetry/otlp/, one
// file a day. Each destination reads it from its own cursor: the
// maintainer's PostHog what the user shares, a company's OpenTelemetry
// endpoint everything. They send from a process of its own once a command
// ends: a command never waits for a vendor, a vendor that is down holds up
// no other, and what failed goes with the next command. A company may also
// collect the file itself.

export const TELEMETRY_DIR = join(HOME_DIR, 'volumes/telemetry')
export const OTLP_DIR = join(TELEMETRY_DIR, 'otlp')
const ID_FILE = join(TELEMETRY_DIR, 'id')
const CURSORS_FILE = join(TELEMETRY_DIR, 'cursors.json')
const NOTICE_FILE = join(TELEMETRY_DIR, 'notice-shown')
// Held by the flush that sends: two would read the same cursors and send the
// same lines twice, which an OpenTelemetry backend does not drop
const FLUSH_LOCK = join(TELEMETRY_DIR, 'flush.lock')
// A lock not refreshed for this long belongs to a flush that was killed
const LOCK_STALE = 10_000
// The hidden command that sends to the destinations, in the background
export const FLUSH_COMMAND = 'telemetry-flush'
// The log never fills the disk
const KEEP_DAYS = 14
const BATCH_SIZE = 100

// Why nothing is sent although the setting is on, or null
// A variable set to anything but empty, 0 or false
const isSet = (name: string) => {
  const value = process.env[name]?.trim().toLowerCase()
  return Boolean(value) && value !== '0' && value !== 'false'
}

// Where the telemetry goes, in one line, for doctor and config set telemetry.
// It names the endpoint that gets it, never the maintainer that does not.
export const describeTelemetry = () => {
  const company = companyDestination()
  if (company) {
    const { tracesEndpoint, from } = company.config as OtlpConfig
    return `Telemetry goes to ${tracesEndpoint} (${from})`
  }
  const block = telemetryBlock()
  // An endpoint is set, but local-env cannot send to it
  if (block === 'company-endpoint') {
    return 'Telemetry is off: the OpenTelemetry endpoint takes gRPC, and local-env sends OTLP over HTTP'
  }
  if (block) return `Telemetry is off (${BLOCK_VARIABLES[block]} is set)`
  if (!readEnabled()) return 'Telemetry is off'
  return "Anonymous usage and errors go to local-env's maintainer. To turn it off: `local-env config set telemetry false`"
}

// The variable behind each block, to name it
export const BLOCK_VARIABLES: Record<TelemetryBlock, string> = {
  'otel-sdk-disabled': 'OTEL_SDK_DISABLED',
  'company-endpoint': 'An OpenTelemetry endpoint',
  'local-env-disable-telemetry': 'LOCAL_ENV_DISABLE_TELEMETRY',
  'do-not-track': 'DO_NOT_TRACK',
  ci: 'CI',
}

export const telemetryBlock = (): TelemetryBlock | null => {
  // No OpenTelemetry on this Mac: nothing is sent at all
  if (otelDisabled()) return 'otel-sdk-disabled'
  // A company's OpenTelemetry endpoint replaces the maintainer's, and a
  // developer's own collector (a local Jaeger) too, even over gRPC, which
  // local-env does not speak
  if (otelEndpointSet()) return 'company-endpoint'
  if (isSet('LOCAL_ENV_DISABLE_TELEMETRY')) return 'local-env-disable-telemetry'
  if (isSet('DO_NOT_TRACK')) return 'do-not-track'
  // A CI run is not someone's use of local-env (GitHub Actions sets CI=true)
  if (isSet('CI')) return 'ci'
  return null
}

// A checkout of the repo is local-env's own development
export const telemetryEnvironment = (): TelemetryEnvironment =>
  CHECKOUT_DIR ? 'development' : 'production'

export const readEnabled = () => {
  try {
    return checkConfig().config.telemetry
  } catch {
    // config.json is not valid JSON: send nothing until it is repaired
    return false
  }
}

// The random id of this install, made on first use
const installId = () => {
  try {
    const id = readFileSync(ID_FILE, 'utf8').trim()
    if (id) return id
  } catch {
    // Not made yet
  }
  const id = randomUUID()
  try {
    mkdirSync(TELEMETRY_DIR, { recursive: true })
    writeFileSync(ID_FILE, `${id}\n`)
  } catch {
    // A read-only home folder: a new id each time
  }
  return id
}

const isActive = () => readEnabled() && telemetryBlock() === null

// Sending to the maintainer is allowed now
export const telemetryActive = isActive

const ESCAPE = /[.*+?^${}()|[\]\\]/g
const SECRET_QUERY =
  /([?&](?:X-Amz-[\w-]+|X-Goog-[\w-]+|Signature|Credential|sig|token|access_token|api_key|apikey|key|password)=)[^&\s'"`)]+/gi

// What an error message must not carry: the home folder, the user name,
// an email address, a password in a URL. Errors never hold a secret
// (the CLI never prints one), but they often name a path.
export const scrub = (text: string) => {
  let clean = stripVTControlCharacters(text)
  clean = clean.replace(/(\w+:\/\/)[^\s/@]+@/g, '$1<credentials>@')
  // A signed URL or a token in a query: a credential, even short-lived
  clean = clean.replace(SECRET_QUERY, '$1<redacted>')
  clean = clean.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>')
  const home = homedir()
  if (home && home !== '/') clean = clean.replaceAll(home, '~')
  try {
    const user = userInfo().username
    if (user.length > 2) {
      const pattern = new RegExp(`\\b${user.replace(ESCAPE, '\\$&')}\\b`, 'g')
      clean = clean.replace(pattern, '<user>')
    }
  } catch {
    // No user name to hide
  }
  return clean.length > 500 ? `${clean.slice(0, 500)}…` : clean
}

const LOG_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/

// The files of the log, oldest first
const logFiles = () =>
  existsSync(OTLP_DIR)
    ? readdirSync(OTLP_DIR)
        .filter((name) => LOG_FILE.test(name))
        .sort()
    : []

const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10)

// Older than KEEP_DAYS: gone
const pruneLog = (now: number) => {
  const oldest = dayOf(now - KEEP_DAYS * 24 * 60 * 60 * 1000)
  for (const name of logFiles()) {
    if (name.slice(0, 10) >= oldest) break
    rmSync(join(OTLP_DIR, name), { force: true })
  }
}

// Appends records to today's file: one line, in one write (O_APPEND), so
// two commands can write at the same time. Synchronous:
// it runs in process.on('exit'). Written whatever the setting: the file
// stays on the Mac, and each line says whether the maintainer may get it.
export const writeRecords = (
  records: TelemetryRecord[],
  environment = telemetryEnvironment(),
  // Allowed when the work started too: a command gives it
  sharedAtStart = true,
) => {
  if (records.length === 0) return
  const now = Date.now()
  const resource: Resource = {
    version: packageJson.version,
    environment,
    installId: installId(),
    osVersion: release(),
    arch: process.arch,
    shared: sharedAtStart && isActive(),
  }
  try {
    mkdirSync(OTLP_DIR, { recursive: true })
    appendFileSync(
      join(OTLP_DIR, `${dayOf(now)}.jsonl`),
      `${encodeLine(resource, records)}\n`,
    )
    pruneLog(now)
  } catch {
    // A read-only home folder: the record is lost
  }
}

const randomId = (bytes: number) => randomBytes(bytes).toString('hex')

export type CommandRun = {
  // `sources add`: never its arguments, which name sources and paths
  command: string
  exitCode: number
  durationMs: number
  cancelled: boolean
  // Sending was allowed when it started (telemetryActive()). Shared only if
  // it still is when it ends: `reset` removes config.json, whose default is
  // on, and `config set telemetry false` turns it off.
  sharedAtStart: boolean
}

// A command ended: a `command` span, with its error when it failed
export const recordCommand = ({
  command,
  exitCode,
  durationMs,
  cancelled,
  sharedAtStart,
}: CommandRun) => {
  // A check that found problems on the Mac (doctor) ran as it should: its
  // exit code says so to scripts, and the span names the checks, with no
  // error, so the maintainer's issues hold only local-env's own
  const findings = exitCode === 0 ? null : commandFindings()
  const outcome = cancelled
    ? 'cancelled'
    : exitCode === 0 || findings
      ? 'success'
      : 'failure'
  const end = Date.now()
  const events: SpanEvent[] = []
  let failure = {}
  if (findings) {
    failure = { 'local_env.doctor.failed': findings.join(',') }
  }
  if (outcome === 'failure') {
    const error = lastError()
    const type = error?.type ?? 'Error'
    const message = scrub(error?.message ?? `Exited with code ${exitCode}`)
    events.push({
      name: 'exception',
      time: end,
      attributes: { 'exception.type': type, 'exception.message': message },
    })
    failure = { 'local_env.error.id': errorId(command, type, message) }
  }
  writeRecords(
    [
      {
        kind: 'span',
        name: 'command',
        traceId: randomId(16),
        spanId: randomId(8),
        start: end - durationMs,
        end,
        status:
          outcome === 'failure'
            ? 'error'
            : outcome === 'success'
              ? 'ok'
              : 'unset',
        attributes: {
          'local_env.source': 'cli',
          'local_env.command': command,
          // Run by the dashboard agent, for a page
          'local_env.from_dashboard': Boolean(
            process.env.LOCAL_ENV_FROM_DASHBOARD,
          ),
          'local_env.outcome': outcome,
          'process.exit.code': exitCode,
          ...failure,
        },
        events,
      },
    ],
    undefined,
    sharedAtStart,
  )
}

// Where a destination stopped in the log: the file, and the byte after the
// last line it took
type Cursor = { file: string; offset: number }

const readCursors = (): Record<string, Cursor> => {
  try {
    return JSON.parse(readFileSync(CURSORS_FILE, 'utf8')) as Record<
      string,
      Cursor
    >
  } catch {
    return {}
  }
}

const writeCursor = (id: string, cursor: Cursor) => {
  try {
    mkdirSync(TELEMETRY_DIR, { recursive: true })
    // Two senders at once may move it back: the vendor drops what it got
    // twice (stable ids)
    writeFileSync(
      CURSORS_FILE,
      `${JSON.stringify({ ...readCursors(), [id]: cursor }, null, 2)}\n`,
    )
  } catch {
    // Sent again next time: the backend gets it twice
  }
}

// The complete lines after the cursor, with where each one ends. A line
// still being written (no \n yet) waits.
const linesAfter = (cursor: Cursor | undefined) => {
  const lines: (Cursor & { line: string })[] = []
  for (const file of logFiles()) {
    // A file that rotated away before it was sent is lost for this sender
    if (cursor && file < cursor.file) continue
    let position = cursor?.file === file ? cursor.offset : 0
    let buffer: Buffer
    try {
      buffer = readFileSync(join(OTLP_DIR, file))
    } catch {
      continue
    }
    for (;;) {
      const end = buffer.indexOf(10, position)
      if (end === -1) break
      lines.push({
        file,
        offset: end + 1,
        line: buffer.subarray(position, end).toString('utf8'),
      })
      position = end + 1
    }
  }
  return lines
}

// Sends what one destination has not taken, a batch at a time, and moves
// its cursor past what it took. Stops at the first failure: the rest waits
// for the next try. The maintainer's skips the records it may not get.
const flushDestination = async (destination: ConfiguredDestination) => {
  let batch: ReadRecord[] = []
  let reached: Cursor | undefined
  const send = async () => {
    if (batch.length > 0) {
      await destination.destination.send(destination.config, batch)
    }
    if (reached) writeCursor(destination.id, reached)
    batch = []
  }
  try {
    for (const { line, ...end } of linesAfter(readCursors()[destination.id])) {
      batch.push(
        ...decodeLine(line).filter(
          (record) => destination.receives === 'all' || record.resource.shared,
        ),
      )
      reached = end
      if (batch.length >= BATCH_SIZE) await send()
    }
    await send()
  } catch {
    // Offline, or the vendor is down: next time
  }
}

// The maintainer's only while the user shares and no company endpoint is
// set; the company's always
const sending = (destinations: ConfiguredDestination[]) =>
  destinations.filter(
    (destination) => destination.receives === 'all' || isActive(),
  )

// The lock, or null when another flush holds it. proper-lockfile makes a
// directory (atomic), refreshes it while the flush runs, and takes over one
// that stopped being refreshed: a flush that was killed.
const takeFlushLock = async (): Promise<(() => Promise<void>) | null> => {
  try {
    mkdirSync(TELEMETRY_DIR, { recursive: true })
    return await lockfile.lock(TELEMETRY_DIR, {
      lockfilePath: FLUSH_LOCK,
      realpath: false,
      retries: 0,
      stale: LOCK_STALE,
      // Taken over by another flush: this one finishes its batch, the
      // cursors keep the rest
      onCompromised: () => {},
    })
  } catch {
    return null
  }
}

const sameCursor = (a?: Cursor, b?: Cursor) =>
  a?.file === b?.file && a?.offset === b?.offset

// Sends to every destination, side by side, one flush at a time: another
// one that runs already sends this command's lines too. Lines written while
// it sends (a command that ended meanwhile) go in another round. Never
// throws.
export const flushTelemetry = async (
  destinations = configuredDestinations(),
) => {
  const release = await takeFlushLock()
  if (!release) return
  try {
    for (let round = 0; round < 5; round++) {
      const end = logEnd()
      await Promise.all(sending(destinations).map(flushDestination))
      if (sameCursor(end, logEnd())) break
    }
  } finally {
    await release().catch(() => {})
  }
}

// The end of the log: where a destination that took everything stands
const logEnd = (): Cursor | undefined => {
  const file = logFiles().at(-1)
  if (!file) return undefined
  try {
    return { file, offset: statSync(join(OTLP_DIR, file)).size }
  } catch {
    return undefined
  }
}

// Something waits for a destination
const hasPending = (destinations: ConfiguredDestination[]) => {
  const end = logEnd()
  if (!end) return false
  const cursors = readCursors()
  return destinations.some(({ id }) => {
    const cursor = cursors[id]
    return !cursor || cursor.file < end.file || cursor.offset < end.offset
  })
}

// Sends from a process of its own, detached: the command that just ended
// exits at once, and never waits for a vendor. Synchronous, so it also
// works in process.on('exit').
export const flushInBackground = (destinations = configuredDestinations()) => {
  if (!hasPending(sending(destinations))) return
  try {
    const [command, ...args] = selfArgv()
    spawn(command!, [...args, FLUSH_COMMAND], {
      detached: true,
      stdio: 'ignore',
    }).unref()
  } catch {
    // The next command sends them
  }
}

// Turned off: what waits for the maintainer is never sent. Its cursor moves
// to the end of the log; what comes next is marked as not shared. A
// company's endpoint goes on.
export const skipPendingSignals = (destinations = configuredDestinations()) => {
  const end = logEnd()
  if (!end) return
  for (const { id, receives } of destinations) {
    if (receives === 'shared') writeCursor(id, end)
  }
}

// Once per install, before the first command that sends anything
export const takeTelemetryNotice = () => {
  if (!isActive() || existsSync(NOTICE_FILE)) return false
  try {
    mkdirSync(TELEMETRY_DIR, { recursive: true })
    writeFileSync(NOTICE_FILE, `${new Date().toISOString()}\n`)
  } catch {
    // Said again next time
  }
  return true
}
