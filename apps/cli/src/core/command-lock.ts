import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import lockfile from 'proper-lockfile'
import { HOME_DIR } from '#cli/core/paths.js'

// One command that changes local-env at a time (install, update, sources
// sync…): two at once would each read the state files (template links,
// installed tools, logins), then write them minutes later, and the last one
// would undo the other; they would also run two playbooks and deploy the same
// stack twice. A command that only reads (status, doctor) takes no lock.
// The second one stops at once and says which command runs: waiting would
// leave a dashboard run, or a terminal, hanging with no word.
// docs/3-how-it-works/command-lock.md explains why.

// In the home folder: one lock per home, as tests and checkouts have their own
export const COMMAND_LOCK = join(HOME_DIR, 'command.lock')
// Who holds it, for the message of the next one: proper-lockfile's own
// directory must stay empty, or its release fails
export const COMMAND_LOCK_OWNER = `${COMMAND_LOCK}.json`

// Set by `update` for the new version it hands over to: that process runs
// under the lock of the one that waits for it
export const LOCK_HELD = 'LOCAL_ENV_COMMAND_LOCK_HELD'

// proper-lockfile refreshes the lock every half of this while the command
// runs, and the next command takes over one older: a command that was killed
// (SIGKILL, a crash) holds it 10 seconds at most
const STALE_MS = 10_000

export type LockOwner = { command: string; pid: number; startedAt: string }

const readOwner = (): LockOwner | null => {
  try {
    const owner = JSON.parse(readFileSync(COMMAND_LOCK_OWNER, 'utf8'))
    return typeof owner?.command === 'string' && typeof owner?.pid === 'number'
      ? owner
      : null
  } catch {
    // Taken a moment ago, and not written yet
    return null
  }
}

export type CommandLock =
  | { held: true }
  // Another command holds it: which one, when it has said so already
  | { held: false; owner: LockOwner | null }

let release: (() => Promise<void>) | null = null

export const takeCommandLock = async (
  command: string,
): Promise<CommandLock> => {
  // Read once: the processes this one starts (the dashboard agent) take
  // their own
  const inherited = process.env[LOCK_HELD]
  delete process.env[LOCK_HELD]
  if (inherited) return { held: true }

  mkdirSync(HOME_DIR, { recursive: true })
  let unlock: () => Promise<void>
  try {
    unlock = await lockfile.lock(HOME_DIR, {
      lockfilePath: COMMAND_LOCK,
      realpath: false,
      retries: 0,
      stale: STALE_MS,
      // Its folder went (removed by hand) or was taken over (the Mac slept
      // past the stale time): the command finishes all the same
      onCompromised: () => {},
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ELOCKED') throw error
    return { held: false, owner: readOwner() }
  }
  const owner: LockOwner = {
    command,
    pid: process.pid,
    startedAt: new Date().toISOString(),
  }
  writeFileSync(COMMAND_LOCK_OWNER, `${JSON.stringify(owner)}\n`)
  // A process.exit() (a signal) skips the release
  const forgetOwner = () => rmSync(COMMAND_LOCK_OWNER, { force: true })
  process.on('exit', forgetOwner)
  release = async () => {
    release = null
    process.off('exit', forgetOwner)
    forgetOwner()
    await unlock().catch(() => {})
  }
  return { held: true }
}

// Once the command ends, whichever way. A process that exits without it
// loses the lock too: proper-lockfile removes it on exit.
export const releaseCommandLock = async () => {
  await release?.()
}
