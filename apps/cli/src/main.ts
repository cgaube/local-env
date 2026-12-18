// CLI entrypoint. Run `local-env --help` for the current command list.

import { intro, outro } from '@clack/prompts'
import { Command } from 'commander'
import { existsSync } from 'node:fs'
import { styleText } from 'node:util'
import packageJson from '#package.json' with { type: 'json' }
import { commands } from '#cli/commands/index.js'
import { releaseCommandLock, takeCommandLock } from '#cli/core/command-lock.js'
import { CONFIG_PATH } from '#cli/core/config.js'
import { prepareHome } from '#cli/core/home.js'
import { runFolderOpen } from '#cli/core/run-folder.js'
import {
  findNotices,
  NO_NOTICES,
  showNotices,
} from '#cli/core/startup-notices.js'
import {
  flushInBackground,
  recordCommand,
  telemetryActive,
} from '#cli/telemetry/telemetry.js'
import { brandTitle } from '#cli/utils/brand.js'
import { commandPath, infoOf } from '#cli/utils/command.js'
import { isFrameClosed, logger, markIntro } from '#cli/utils/logger.js'
import {
  exit,
  exitOnSignal,
  isExitError,
  type Signal,
  SIGNAL_EXIT_CODES,
} from '#cli/utils/exit.js'
import { CANCELLED_EXIT_CODE } from '#cli/utils/prompt.js'

const program = new Command()
  .name('local-env')
  .description(
    'Local dev environment for macOS: HTTPS for your containers, and the apps, tools, AI skills and MCP servers of your git sources',
  )
  // Bumped by `bun run version-packages` (changesets)
  .version(packageJson.version)

for (const command of commands) {
  program.addCommand(command, { hidden: infoOf(command).hidden })
}

// Set once the frame is open, so it is closed whichever way the command ends
let framed = false
// The command that runs and when it started, for telemetry
let ran: { command: string; startedAt: number; shared: boolean } | null = null

// Its signal is saved once, and a process of its own sends the log, so the
// command never waits for it
const recordRun = (exitCode: number) => {
  if (!ran) return
  recordCommand({
    command: ran.command,
    exitCode,
    durationMs: performance.now() - ran.startedAt,
    // A cancelled question, Ctrl-C, a kill or a closed terminal: stopped by
    // the user, not an error of local-env
    cancelled:
      exitCode === CANCELLED_EXIT_CODE ||
      Object.values(SIGNAL_EXIT_CODES).some((code) => code === exitCode),
    sharedAtStart: ran.shared,
  })
  ran = null
  flushInBackground()
}

// Ctrl-C, a kill or a closed terminal while a command runs. Without a
// listener, the process ends at once, and nothing records it. A run folder
// cleans up and exits with its own handler (run-folder.ts). A spinner stops
// first: clack's listener comes after this one, so the exit waits a tick.
const stopOnSignal = (signal: Signal) => () => {
  if (runFolderOpen()) return
  setImmediate(() => exitOnSignal(signal))
}

// Before each command: the home folder, then the frame with its title, the
// command lock, and what the user must know
program.hook('preAction', async (_, command) => {
  const path = commandPath(command)
  const info = infoOf(command)
  let notices = NO_NOTICES
  if (!info.background) {
    // From here, the user waits: what follows counts in the duration
    ran = {
      command: path,
      startedAt: performance.now(),
      shared: telemetryActive(),
    }
    for (const signal of Object.keys(SIGNAL_EXIT_CODES) as Signal[]) {
      process.on(signal, stopOnSignal(signal))
    }
    await prepareHome()
    notices = await findNotices({
      outdated: !info.recreatesServices,
      // update checks itself, and installs the new version
      newer: path !== 'update',
    })
  }
  const title = info.title ?? `${path.charAt(0).toUpperCase()}${path.slice(1)}`
  if (process.stdout.isTTY && !info.frameless) {
    intro(brandTitle(title))
    markIntro()
    framed = true
  }
  if (info.changesState) {
    const lock = await takeCommandLock(path)
    if (!lock.held) {
      const running = lock.owner
        ? `local-env ${lock.owner.command} is running (pid ${lock.owner.pid})`
        : 'Another local-env command is running'
      logger.error(`${running}: wait for it to end, then try again`)
      exit(1)
    }
  }
  showNotices(notices, {
    // onboard turns telemetry off on a new Mac
    telemetry:
      !info.background && !(path === 'onboard' && !existsSync(CONFIG_PATH)),
  })
})

// Every command ends here, once, whichever way: the lock released, the run
// recorded, and the frame closed with how it went
const endCommand = async (code: number) => {
  await releaseCommandLock()
  recordRun(code)
  // Piped output (scripts, CI) gets no frame. A cancelled prompt, or a
  // command that handed over or ended with a callout, closed it already.
  if (framed && !isFrameClosed() && code !== CANCELLED_EXIT_CODE) {
    outro(code === 0 ? 'Done' : styleText('red', 'Failed'))
  }
  process.exitCode = code
}

// A process.exit() that is not ours: a signal during a run (run-folder.ts)
process.on('exit', (code) => recordRun(code))

let code = 0
try {
  // No command: the help, as --help prints it. Commander's default prints it
  // as an error, with exit code 1.
  if (process.argv.length <= 2) program.outputHelp()
  else await program.parseAsync()
} catch (error) {
  // The command failed or was cancelled. Commands end with exit() and fail()
  // (utils/exit.ts), which print what went wrong first; anything else was
  // not caught, and is printed here.
  if (!isExitError(error)) logger.error('Unexpected error:', error)
  code = isExitError(error) ? error.code : 1
  // The new version recorded it
  if (isExitError(error) && error.handedOver) ran = null
}
await endCommand(code)
