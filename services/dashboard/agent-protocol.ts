// What the dashboard agent (apps/cli/src/agent/server.ts) and the page say to
// each other over /api/terminal, which the dashboard server pipes through.
// No imports: the web app loads it too.

export const AGENT_COMMANDS = [
  'install',
  'update',
  'deploy',
  'apps',
  'skills',
  'mcp',
] as const
export type AgentCommand = (typeof AGENT_COMMANDS)[number]

// A template of the sources: <source>/<folder>
const TEMPLATE_ID = /^[a-z0-9][a-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/

// The arguments of a run, after the command: deploy takes a template, and
// asks nothing first (the page's Deploy button was the question); apps,
// skills and mcp run only their `update`. null when the command can't take
// what was given: the page never runs anything else.
export const runArguments = (
  command: AgentCommand,
  template: unknown,
): string[] | null => {
  if (command === 'apps' || command === 'skills' || command === 'mcp') {
    return template === undefined ? ['update'] : null
  }
  if (command !== 'deploy') return template === undefined ? [] : null
  return typeof template === 'string' && TEMPLATE_ID.test(template)
    ? [template, '--yes']
    : null
}

export type RunState = {
  command: AgentCommand
  // deploy's template, else null
  template: string | null
  status: 'running' | 'exited'
  exitCode: number | null
  startedAt: string
}

// GET /status of the agent
export type AgentStatus = {
  version: string
  run: RunState | null
}

// The `agent` topic of /api/events: not available when the agent isn't
// running (`local-env start` starts it)
export type AgentState =
  | { available: true; version: string; run: RunState | null }
  | { available: false; version: null; run: null }

// GET /events of the agent: Server-Sent Events, one `data:` frame of JSON per
// change (readAgentFrames parses them), for the dashboard
// server, which sends its pages the topic again. tools and sources: a file
// changed on the Mac (installed.json, a git pull), which the container can't
// see on every Docker engine; skills: volumes/skills or ~/.agents/skills
// changed; mcp: volumes/mcp changed; hostRoutes: `proxy add` or remove, or
// the agent's sweep, wrote volumes/proxy/host-routes.json (the container can't
// see that file's events on every Docker engine); run: a run started or ended.
// A comment frame comes first.
export type AgentEventTopic =
  | 'tools'
  | 'sources'
  | 'skills'
  | 'mcp'
  | 'hostRoutes'
  | 'run'
export type AgentEvent = { topic: AgentEventTopic }

// From the page, as JSON text
export type ClientMessage =
  | {
      type: 'start'
      command: AgentCommand
      // deploy only: the template to deploy
      template?: string
      cols?: number
      rows?: number
    }
  | { type: 'input'; data: string }
  | { type: 'resize'; cols: number; rows: number }

// To the page, as JSON text; the pty's output comes as binary frames. A
// state with replay: true is sent on connect, before the run's output so
// far.
export type ServerMessage =
  | { type: 'state'; run: RunState | null; replay: boolean }
  | { type: 'error'; message: string }

// GET /logins of the agent: every login of the sources, its state checked
// on the Mac, where the sessions of AWS and Vault are. Never a secret.
export type LoginRow = {
  type: string
  // Its name in the manifest of the first source that declares it
  name: string
  // What the user reads: ghcr.io, AWS 123456789012 (Dev)
  title: string
  sources: string[]
  // not-asked: a registry the user chose not to be asked about again;
  // unknown: Dockhand cannot be reached
  state: 'logged-in' | 'logged-out' | 'no-cli' | 'not-asked' | 'unknown'
  // As whom, or why not
  detail: string | null
  // What to run in a terminal, when the state is not logged-in
  command: string | null
  // The source's help: who to ask for access
  help: string | null
}

export type LoginsReport = { logins: LoginRow[] }

// GET /api/logins of the dashboard: not available when the agent isn't
// running
export type LoginsResponse =
  | { available: true; logins: LoginRow[] }
  | { available: false }

// GET /skills of the agent: the skills of the sources' repositories and the
// skills on the Mac (architecture/skills.md). The dashboard streams it
// as the `skills` topic of /api/events.

// The skills library's error: a permanent SKILLS_* code and its message
export type SkillsError = { code: string; message: string }

export type SkillAgents = {
  // Found on the Mac and reading the shared copy in ~/.agents/skills: they
  // get every skill, and can't be turned off
  shared: { id: string; name: string }[]
  // Found on the Mac with their own folder: a link to each skill
  linked: {
    id: string
    name: string
    // Its skills folder, ~ for the home folder: the agent was found by its
    // folder
    folder: string
    on: boolean
    // Managed skills that have their link, and those without it
    links: number
    missing: number
  }[]
}

// available: can be installed. installed: from this repository, by
// local-env. installed-elsewhere: from another repository of the
// catalog. unmanaged: a copy of this repository is on the Mac and nothing
// manages it (kept, or installed with npx skills): the next update takes it
// over once it is wanted. name-taken: a skill of that name is installed
// outside local-env.
export type SkillState =
  | 'available'
  | 'installed'
  | 'unmanaged'
  | 'installed-elsewhere'
  | 'name-taken'

export type CatalogSkillRow = {
  name: string
  description: string
  // The local-env source that lists the repository
  source: string
  repository: string
  state: SkillState
  // Picked on the Skills page (picked.json): the next install installs it
  picked: boolean
  // Your profile, and the profiles it includes, that install it, by label:
  // installed with no question, it can't be unpicked
  wantedBy: string[]
  // On the disk: its folder (~ for the home folder) and the names of the
  // agents that see it. Not on the disk: null and none.
  folder: string | null
  agents: string[]
  // Managed, and changed on the disk since local-env installed it: the next
  // update resets it
  edited: boolean
  // When local-env installed it
  installedAt: string | null
} & SkillOrigin

// Where a skill comes from, as far as the Mac knows
export type SkillOrigin = {
  // The commit it was installed from (the skills library's lock)
  commit: string | null
  // From the front matter of its SKILL.md
  author: string | null
  version: string | null
  // On GitHub only: its folder, and the commit it was installed from
  url: string | null
  commitUrl: string | null
}

export type SkillRepositoryRow = {
  source: string
  repository: string
  ref: string | null
  fetchedAt: string | null
  // Why the last fetch failed: the page shows the skills of the one before
  error: SkillsError | null
  skills: number
}

export type SkillsReport = {
  agents: SkillAgents
  repositories: SkillRepositoryRow[]
  skills: CatalogSkillRow[]
  // Managed by local-env, and offered by no source now: Remove or Keep,
  // at once
  noLongerOffered: {
    name: string
    description: string
    source: string
    repository: string
  }[]
  // Installed outside local-env. A source lists the repository of its lock:
  // `offer` says which, and the page can adopt it. Else read only.
  others: ({
    name: string
    description: string
    source: string | null
    folder: string
    agents: string[]
    offer: { source: string; repository: string } | null
  } & SkillOrigin)[]
  // Wanted by your tools, and not installed: a skill outside local-env has
  // the name
  clashes: { name: string; wantedBy: string[] }[]
  // Wanted by your tools, and no repository of the source that names it
  // lists it: it can never be installed (a source name that doesn't exist, or
  // a typo)
  unknown: { name: string; wantedBy: string[] }[]
}

// The `skills` topic: not available when the agent isn't running
export type SkillsState =
  | ({ available: true } & SkillsReport)
  | { available: false }

// POST /skills/<action> of the agent, through /api/skills/<action>
export type SkillsAction =
  // Picks or unpicks a skill of a source: the next install installs or
  // removes it
  | { action: 'pick'; name: string; source: string; on: boolean }
  // A skill that no source offers now
  | { action: 'remove'; name: string }
  | { action: 'keep'; name: string }
  | { action: 'agent'; agent: string; on: boolean }

export const SKILLS_ACTIONS = [
  'pick',
  'remove',
  'keep',
  'agent',
] as const satisfies SkillsAction['action'][]

export type SkillsActionResult =
  | { ok: true; message: string }
  | { ok: false; error: SkillsError }

// GET /mcp of the agent: the MCP servers of the sources' manifests and the
// agents on the Mac (architecture/mcp.md). The dashboard streams it as the
// `mcp` topic of /api/events.

// An agent found on the Mac. Each has its own config file, so each has a
// switch. Off: local-env removes its servers from the file.
export type McpAgentRow = {
  id: string
  name: string
  on: boolean
  // Servers that local-env wrote in its file, and wanted servers that it
  // did not write yet (the next install does)
  written: number
  missing: number
  // The agent reads its file again only on a command (/reload, /mcp reload)
  reload: boolean
}

// available: can be installed. installed: written in at least one agent.
// clash: an entry of the employee has the name, with another definition.
// skipped: the vault did not give a secret. duplicate: another source offers
// the name and its server is the one that gets installed.
export type McpServerState =
  | 'available'
  | 'installed'
  | 'clash'
  | 'skipped'
  | 'duplicate'

export type McpServerRow = {
  name: string
  description: string | null
  // The local-env source whose manifest lists it
  source: string
  kind: 'remote' | 'local'
  // The url or the command, as the manifest writes it: a ${secret:NAME} stays
  // as written, no value is ever sent
  target: string
  // The agent asks the employee to sign in to the server
  login: 'oauth' | null
  state: McpServerState
  // Why it is skipped or in a clash, else null
  reason: string | null
  // Picked on the MCP page (picked.json): the next install installs it
  picked: boolean
  // Your profile, and the profiles it includes, that install it, by label:
  // installed with no question, it can't be unpicked
  wantedBy: string[]
  // The names of the agents whose file holds it, written by local-env
  agents: string[]
  installedAt: string | null
}

export type McpReport = {
  agents: McpAgentRow[]
  servers: McpServerRow[]
  // Wanted servers that wait for an agent: none is on the Mac yet
  waiting: number
  // A profile installs it, and no manifest of its source offers it
  unknown: { name: string; wantedBy: string[] }[]
}

// The `mcp` topic: not available when the agent isn't running
export type McpState = ({ available: true } & McpReport) | { available: false }

// GET /host-routes of the agent: the servers of the Mac that `local-env proxy
// add` routed (architecture/host-routes.md). Their process lives on the Mac,
// so the agent says which still run.
export type HostRouteRow = {
  // The full name: myapp.dev.test
  host: string
  port: number
  // Where it was added from
  folder: string
}
export type HostRoutesReport = { routes: HostRouteRow[] }

// The `hostRoutes` topic: not available when the agent isn't running
export type HostRoutesState =
  | ({ available: true } & HostRoutesReport)
  | { available: false }

// POST /mcp/<action> of the agent, through /api/mcp/<action>
export type McpAction =
  // Picks or unpicks a server of a source: the next install writes or removes
  // it
  | { action: 'pick'; name: string; source: string; on: boolean }
  // Off removes the servers of local-env from the agent's file at once; on
  // lets the next install write them
  | { action: 'agent'; agent: string; on: boolean }

export const MCP_ACTIONS = [
  'pick',
  'agent',
] as const satisfies McpAction['action'][]

export type McpActionResult =
  | { ok: true; message: string }
  | { ok: false; error: { code: string; message: string } }

// The events in the text read so far, and the text of a frame that is not
// complete yet. Comment frames (`: open`) are not events.
export const readAgentFrames = (
  buffer: string,
): { events: AgentEvent[]; rest: string } => {
  const frames = buffer.split('\n\n')
  const rest = frames.pop() ?? ''
  const events: AgentEvent[] = []
  for (const frame of frames) {
    const data = frame
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
    if (!data) continue
    try {
      events.push(JSON.parse(data) as AgentEvent)
    } catch {
      // Not an event
    }
  }
  return { events, rest }
}
