import { LocalEnvCommand } from '#cli/utils/command.js'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { execa } from 'execa'
import packageJson from '#package.json' with { type: 'json' }
import { startAgentServer } from '#cli/agent/server.js'
import { buildLoginsReport } from '#cli/logins/report.js'
import { parseMcpAction, runMcpAction } from '#cli/mcp/actions.js'
import { buildMcpReport, steadyMcpReport } from '#cli/mcp/report.js'
import { isMcpLocked, MCP_DIR } from '#cli/mcp/state.js'
import {
  buildSkillsReport,
  readSkillContent,
  steadySkillsReport,
} from '#cli/skills/report.js'
import { parseSkillsAction, runSkillsAction } from '#cli/skills/actions.js'
import { isSkillsLocked, SKILLS_DIR } from '#cli/skills/state.js'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  HOST_ROUTES_FILE,
  readHostRoutes,
  sweepHostRoutes,
} from '#cli/core/host-routes.js'
import { watchExits } from '#cli/core/process-exit.js'
import { IS_COMPILED, shortenHome } from '#cli/core/paths.js'
import { TOOLS_DIR } from '#cli/core/tools.js'
import { SOURCES_DIR } from '#cli/sources/sources.js'
import {
  AGENT_DIR,
  AGENT_INFO,
  AGENT_TOKEN,
  agentBuild,
  agentPort,
  readAgentInfo,
  selfArgv,
  spawnAgent,
} from '#cli/core/agent.js'

const log = (message: string) =>
  console.log(`${new Date().toISOString()} ${message}`)

// The version of local-env on disk: `brew upgrade`, run by an `update` from
// the dashboard, installs a new one under this agent
const installedVersion = async () => {
  const result = await execa(selfArgv()[0]!, [...selfArgv().slice(1), '-V'], {
    reject: false,
  })
  return result.exitCode === 0 ? result.stdout.trim() : null
}

// Started by `local-env start` (src/core/agent.ts), detached, with its output
// in volumes/agent/agent.log. Hidden from --help.
export const agentCommand = new LocalEnvCommand('agent', {
  changesState: false,
  background: true,
  hidden: true,
})
  .description('Run install and update for the dashboard (started by start)')
  .action(async () => {
    const port = agentPort()
    // Which program this agent runs, to know when it changed
    const build = agentBuild()
    const token = randomBytes(32).toString('hex')
    mkdirSync(AGENT_DIR, { recursive: true })

    const ownFiles = () => {
      if (readAgentInfo()?.pid !== process.pid) return
      rmSync(AGENT_INFO, { force: true })
      rmSync(AGENT_TOKEN, { force: true })
    }

    // Defined below, once the agent listens
    let sweep: () => Promise<void> = async () => {}

    let server: ReturnType<typeof startAgentServer>
    try {
      server = startAgentServer({
        port,
        token,
        version: packageJson.version,
        argv: (command, args) => [...selfArgv(), command, ...args],
        logins: buildLoginsReport,
        skills: {
          report: steadySkillsReport(buildSkillsReport, isSkillsLocked),
          act: (action, body) =>
            runSkillsAction(parseSkillsAction(action, body)),
          content: readSkillContent,
        },
        mcp: {
          report: steadyMcpReport(buildMcpReport, isMcpLocked),
          act: (action, body) => runMcpAction(parseMcpAction(action, body)),
        },
        hostRoutes: () => ({
          routes: readHostRoutes().map(({ host, port, folder }) => ({
            host,
            port,
            folder: shortenHome(folder),
          })),
        }),
        // The dashboard shows the end of an install or a sync from a
        // terminal. ~/.agents/skills too, for a manual `npx skills` run: only
        // when it is there, as the agent creates no folder in the home. The
        // skills of your profile follow profile.json (volumes/tools) and the
        // profiles' local-env.yml (volumes/sources).
        watched: {
          tools: TOOLS_DIR,
          sources: SOURCES_DIR,
          // `proxy add` and remove, and the sweep, write host-routes.json
          hostRoutes: dirname(HOST_ROUTES_FILE),
          // Its picks, its agents, and what the profiles and manifests offer
          mcp: [MCP_DIR, TOOLS_DIR, SOURCES_DIR],
          skills: [
            SKILLS_DIR,
            TOOLS_DIR,
            SOURCES_DIR,
            ...[join(homedir(), '.agents/skills')].filter((dir) =>
              existsSync(dir),
            ),
          ],
        },
        // A new route (`proxy add`) is a change of host-routes.json: watch its
        // pid at once. A sweep that removes a route writes the file too, and
        // the sweep that follows finds nothing to change.
        onChange: (topic) => {
          if (topic === 'hostRoutes') void sweep()
        },
        // Not when it is idle: a run that just ended is what upgraded it
        onRunExit: async (run) => {
          log(`local-env ${run.command} exited with ${run.exitCode}`)
          const installed = await installedVersion()
          if (!installed) return
          // A checkout keeps its version: its files changed. A binary's own
          // file may be gone (brew cleanup), and Homebrew changes the version.
          const edited = !IS_COMPILED && agentBuild() !== build
          if (installed === packageJson.version && !edited) return
          if (server.isBusy()) return
          log(
            edited
              ? 'local-env changed: handing over to it'
              : `local-env ${installed} is installed: handing over to it`,
          )
          await server.stop()
          ownFiles()
          spawnAgent()
          process.exit(0)
        },
      })
    } catch (error) {
      log(`Couldn't listen on 127.0.0.1:${port}: ${String(error)}`)
      process.exit(1)
    }

    writeFileSync(AGENT_TOKEN, token, { mode: 0o600 })
    writeFileSync(
      AGENT_INFO,
      JSON.stringify({
        pid: process.pid,
        port: server.port,
        version: packageJson.version,
        build,
      }),
    )
    log(`local-env ${packageJson.version} agent on 127.0.0.1:${server.port}`)

    // The servers of the Mac (`proxy add`) end with their process: only a
    // process on the Mac can see the pids, not proxy-connector. The kernel
    // tells us the moment a watched process ends (macOS), and the sweep then
    // runs at once. The sweep also runs when host-routes.json changes, to watch
    // the pid of a new route. No timer: without the kernel's help (not macOS,
    // or the watcher failed), a dead route stays until the next change of the
    // file.
    let exits: ReturnType<typeof watchExits> = null
    sweep = (): Promise<void> =>
      sweepHostRoutes().then(
        ({ removed, alive }) => {
          if (removed.length > 0) log(`routes ended: ${removed.join(', ')}`)
          for (const route of alive) exits?.watch(route.pid)
        },
        (error: unknown) => log(`Couldn't sweep the routes: ${String(error)}`),
      )
    exits = watchExits(
      () => void sweep(),
      (message) => log(message),
    )
    if (!exits) {
      log(
        'exit watcher not available: routes end at the next change of the file',
      )
    }
    void sweep()

    const shutdown = async (signal: string) => {
      log(`${signal}: stopping`)
      exits?.close()
      await server.stop()
      ownFiles()
      process.exit(0)
    }
    for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
      process.on(signal, () => void shutdown(signal))
    }
  })
