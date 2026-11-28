// CLI entrypoint. Run `local-env --help` for the current command list.

import { intro, outro } from '@clack/prompts'
import { Command } from 'commander'
import { existsSync } from 'node:fs'
import { styleText } from 'node:util'
import packageJson from '#package.json' with { type: 'json' }
import { commands, hiddenCommands } from '#cli/commands/index.js'
import { releaseCommandLock, takeCommandLock } from '#cli/core/command-lock.js'
import { CONFIG_PATH } from '#cli/core/config.js'
import { prepareHome } from '#cli/core/home.js'
import { UPDATE_COMMAND } from '#cli/core/homebrew.js'
import { findOutdatedServices } from '#cli/core/outdated.js'
import { CHECKOUT_DIR } from '#cli/core/paths.js'
import {
  exitOnSignal,
  runFolderOpen,
  type Signal,
  SIGNAL_EXIT_CODES,
} from '#cli/core/run-folder.js'
import {
  FLUSH_COMMAND,
  flushInBackground,
  recordCommand,
  takeTelemetryNotice,
  telemetryActive,
} from '#cli/telemetry/telemetry.js'
import { findNewerVersion } from '#cli/core/update-check.js'
import { brandTitle } from '#cli/utils/brand.js'
import { isFrameClosed, logger, markIntro } from '#cli/utils/logger.js'
import { exit, isExitError } from '#cli/utils/exit.js'
import { CANCELLED_EXIT_CODE } from '#cli/utils/prompt.js'

const program = new Command()
  .name('local-env')
  .description(
    'Local dev environment for macOS: HTTPS for your containers, and the Docker templates, tools and logins of your git sources',
  )
  // Bumped by `bun run version-packages` (changesets)
  .version(packageJson.version)

for (const command of commands) {
  program.addCommand(command, { hidden: hiddenCommands.has(command) })
}

// Titles shown at the top of each command, by command path
const TITLES: Record<string, string> = {
  setup: 'Set up DNS and HTTPS',
  ui: 'Every piece of the output',
  start: 'Start local-env',
  stop: 'Stop local-env',
  status: 'Status',
  update: 'Update everything',
  'config get': 'Settings',
  'config set': 'Change a setting',
  'sources add': 'Add a source',
  'sources list': 'Sources',
  'sources remove': 'Remove a source',
  'sources sync': 'Sync stacks with their templates',
  login: 'Log in',
  logout: 'Log out',
  install: 'Install tools',
  deploy: 'Deploy a template',
  'proxy routes': 'Proxy routes',
  doctor: 'Doctor',
  reset: 'Reset local-env',
  onboard: 'Welcome to local-env',
}

// The commands that change local-env: one at a time (core/command-lock.ts).
// The others only read, and run beside them.
const LOCKED = new Set([
  'setup',
  'start',
  'stop',
  'update',
  'config set',
  'sources add',
  'sources remove',
  'sources sync',
  'sources links',
  'sources bootstrap',
  'login',
  'logout',
  'install',
  'deploy',
  'vars set',
  'vars unset',
  'reset',
  'onboard',
])

// Set once the frame is open, so it is closed whichever way the command ends
let framed = false
// The command that runs and when it started, for telemetry
let ran: { command: string; startedAt: number; shared: boolean } | null = null

// Run by local-env itself, in the background: no frame of their own for the
// user, no callouts, no telemetry
const BACKGROUND = new Set(['agent', FLUSH_COMMAND])

// Every command ends here, once, whichever way: its signal is saved, and a
// process of its own sends the log, so the command never waits for it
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

// Before each command: the home folder, then the frame with its title and
// what the user must know
program.hook('preAction', async (_, command) => {
  const names: string[] = []
  for (let c = command; c.parent; c = c.parent) names.unshift(c.name())
  const path = names.join(' ')
  const top = names[0] ?? ''
  const background = BACKGROUND.has(top)
  let outdated: string[] = []
  let newer: string | null = null
  if (!background) {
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
    // start, update and onboard recreate them anyway
    if (!['start', 'update', 'onboard'].includes(top)) {
      outdated = await findOutdatedServices()
    }
    // A checkout is behind or ahead on purpose, and brew doesn't update it.
    // Tests run one, with a fake formula. update checks itself, and installs
    // the new version.
    if (
      top !== 'update' &&
      (!CHECKOUT_DIR || process.env.LOCAL_ENV_FORMULA_URL)
    ) {
      newer = await findNewerVersion(packageJson.version)
    }
  }
  const title =
    TITLES[path] ?? `${path.charAt(0).toUpperCase()}${path.slice(1)}`
  if (process.stdout.isTTY) {
    intro(brandTitle(title))
    markIntro()
    framed = true
  }
  if (LOCKED.has(path)) {
    const lock = await takeCommandLock(path)
    if (!lock.held) {
      const running = lock.owner
        ? `local-env ${lock.owner.command} is running (pid ${lock.owner.pid})`
        : 'Another local-env command is running'
      logger.error(`${running}: wait for it to end, then try again`)
      exit(1)
    }
  }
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
  // onboard turns telemetry off on a new Mac
  const turnsTelemetryOff = top === 'onboard' && !existsSync(CONFIG_PATH)
  if (!background && !turnsTelemetryOff && takeTelemetryNotice()) {
    logger.callout(
      'info',
      [
        'local-env sends anonymous usage and errors',
        'The commands you run and what fails, with a random id: never a name, a path or a secret.',
        'Turn it off with `local-env config set telemetry false`.',
      ].join('\n'),
    )
  }
})

// The command succeeded
program.hook('postAction', async () => {
  await releaseCommandLock()
  recordRun(0)
  // Piped output (scripts, CI) gets no frame
  if (framed && !isFrameClosed()) outro('Done')
})

// A process.exit() that is not ours: a signal during a run (run-folder.ts)
process.on('exit', (code) => recordRun(code))

try {
  // No command: the help, as --help prints it. Commander's default prints it
  // as an error, with exit code 1.
  if (process.argv.length <= 2) program.outputHelp()
  else await program.parseAsync()
} catch (error) {
  // The command failed or was cancelled: commander runs no hook then.
  // Commands end with exit() and fail() (utils/exit.ts), which print what
  // went wrong first; anything else was not caught, and is printed here.
  if (!isExitError(error)) logger.error('Unexpected error:', error)
  await releaseCommandLock()
  const code = isExitError(error) ? error.code : 1
  if (isExitError(error) && error.handedOver) ran = null
  recordRun(code)
  // A cancelled prompt has closed the frame already
  if (
    framed &&
    !isFrameClosed() &&
    code !== 0 &&
    code !== CANCELLED_EXIT_CODE
  ) {
    outro(styleText('red', 'Failed'))
  }
  process.exitCode = code
}
