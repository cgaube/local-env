import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import lockfile from 'proper-lockfile'
import { HOME_DIR } from '#cli/core/paths.js'

// What local-env keeps about MCP servers, in volumes/mcp/ of the home folder
// (architecture/mcp.md). The servers themselves are in the config files of the
// agents: local-env reads them again on each run.
export const MCP_DIR = join(HOME_DIR, 'volumes/mcp')
// The servers that local-env wrote, and what it wrote for each agent
export const INSTALLED_FILE = join(MCP_DIR, 'installed.json')
// The agents that the employee turned off
export const AGENTS_FILE = join(MCP_DIR, 'agents.json')
// The servers that the employee picked on the MCP page, as <source>/<name>
export const PICKED_FILE = join(MCP_DIR, 'picked.json')
// What the last update could not do, for `local-env doctor`
export const STATUS_FILE = join(MCP_DIR, 'status.json')
export const MCP_LOCK = join(MCP_DIR, 'mcp.lock')

export type OwnedServer = {
  // The local-env source that offers it
  source: string
  installedAt: string
  // By agent: the hash of the entry local-env wrote in its config file (the
  // entry holds the secrets, so only a hash is kept). Another hash in the
  // file means an edit by hand; another hash of the new definition means the
  // source changed it.
  agents: Record<string, string>
  // The hash of the source's definition, secrets not filled in: `update`
  // says it changed without reading the vault
  definition?: string
}

// What the last update left undone, by server name
export type McpStatus = {
  // No agent was found on the Mac: how many servers wait for one
  waiting: number
  // The servers that the employee has under the same name, different
  clashes: { name: string; agent: string }[]
  // A profile installs it, and no manifest of its source offers it
  unknown: string[]
  // Two sources offer the name: the second one is not installed
  duplicates: { name: string; sources: string[] }[]
  // The vault did not give a secret
  skipped: { name: string; reason: string }[]
}

export const EMPTY_STATUS: McpStatus = {
  waiting: 0,
  clashes: [],
  unknown: [],
  duplicates: [],
  skipped: [],
}

const readJson = <T>(path: string, fallback: T): T => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

// Written to a new file, then moved: a reader never sees half of it
const writeJson = (path: string, value: unknown) => {
  mkdirSync(MCP_DIR, { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(temporary, path)
}

export const readInstalled = (): Record<string, OwnedServer> =>
  readJson<{ servers?: Record<string, OwnedServer> }>(INSTALLED_FILE, {})
    .servers ?? {}

export const writeInstalled = (servers: Record<string, OwnedServer>) =>
  writeJson(INSTALLED_FILE, {
    servers: Object.fromEntries(
      Object.entries(servers).sort(([a], [b]) => a.localeCompare(b)),
    ),
  })

export const readPicked = (): string[] => {
  const { servers } = readJson<{ servers?: unknown }>(PICKED_FILE, {})
  return Array.isArray(servers)
    ? servers.filter(
        (id): id is string => typeof id === 'string' && id.includes('/'),
      )
    : []
}

export const writePicked = (servers: string[]) =>
  writeJson(PICKED_FILE, { servers: [...new Set(servers)].sort() })

export const readAgentsOff = (): string[] => {
  const { off } = readJson<{ off?: unknown }>(AGENTS_FILE, {})
  return Array.isArray(off)
    ? off.filter((id): id is string => typeof id === 'string')
    : []
}

export const writeAgentsOff = (off: string[]) =>
  writeJson(AGENTS_FILE, { off: [...new Set(off)].sort() })

export const readStatus = (): McpStatus => ({
  ...EMPTY_STATUS,
  ...readJson<Partial<McpStatus>>(STATUS_FILE, {}),
})

export const writeStatus = (status: McpStatus) => writeJson(STATUS_FILE, status)

// Another run changes the MCP servers: the page's action, or an update
export class McpBusyError extends Error {
  constructor() {
    super('Another run is changing the MCP servers. Try again in a moment.')
  }
}

// One run changes the agents' config files at a time. Not the command lock: a
// long `install` must not block a click on the MCP page. Waits about 5
// seconds, then stops.
export const isMcpLocked = (): Promise<boolean> =>
  lockfile
    .check(MCP_DIR, { lockfilePath: MCP_LOCK, realpath: false, stale: 10_000 })
    .catch(() => false)

export const withMcpLock = async <T>(run: () => Promise<T>): Promise<T> => {
  mkdirSync(MCP_DIR, { recursive: true })
  let unlock: () => Promise<void>
  try {
    unlock = await lockfile.lock(MCP_DIR, {
      lockfilePath: MCP_LOCK,
      realpath: false,
      retries: { retries: 10, minTimeout: 250, maxTimeout: 750 },
      stale: 10_000,
      onCompromised: () => {},
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ELOCKED') {
      throw new McpBusyError()
    }
    throw error
  }
  try {
    return await run()
  } finally {
    await unlock().catch(() => {})
  }
}
