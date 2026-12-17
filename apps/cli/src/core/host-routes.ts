import { execa } from 'execa'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import lockfile from 'proper-lockfile'
import { HOME_DIR } from '#cli/core/paths.js'

// Names that point to a server running on the Mac, not in a container. A
// script says "port 3000 is myapp" (`local-env proxy add`); proxy-connector
// reads this file and routes the name there. architecture/host-routes.md
// explains the rules.
export const HOST_ROUTES_FILE = join(HOME_DIR, 'volumes/proxy/host-routes.json')

// Written by proxy-connector, from the running containers
export const ROUTES_FILE = join(HOME_DIR, 'volumes/proxy/routes.json')

// The running containers' routes (empty when the proxy never ran)
export const readContainerRoutes = <T extends { hosts: string[] }>(): T[] => {
  try {
    return JSON.parse(readFileSync(ROUTES_FILE, 'utf8'))
  } catch {
    return []
  }
}

export type HostRoute = {
  // The full name: myapp.dev.test
  host: string
  port: number
  // The process that serves it (the one that listens on the port): the route
  // ends with it
  pid: number
  // When that process started (`ps`): a pid can be reused by another process
  startedAt: string | null
  // Where the route was added from
  folder: string
}

// Same checks as services/proxy-connector: the name ends up in nginx's config
const SAFE_HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/

// `myapp` is myapp.<domain>; a name with a dot is kept as it is
export const toHost = (name: string, domain: string) => {
  const host = name.trim().toLowerCase()
  const full = host.includes('.') ? host : `${host}.${domain}`
  if (!host || !SAFE_HOST.test(full)) {
    throw new Error(`"${name}" is not a valid name for a route.`)
  }
  return full
}

export const toPort = (value: string) => {
  const port = Number(value)
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`"${value}" is not a valid port (1 to 65535).`)
  }
  return port
}

const isHostRoute = (value: unknown): value is HostRoute => {
  const route = value as Partial<HostRoute> | null
  return (
    typeof route?.host === 'string' &&
    typeof route.port === 'number' &&
    typeof route.pid === 'number' &&
    typeof route.folder === 'string'
  )
}

export const readHostRoutes = (): HostRoute[] => {
  try {
    const routes = JSON.parse(readFileSync(HOST_ROUTES_FILE, 'utf8'))
    return Array.isArray(routes) ? routes.filter(isHostRoute) : []
  } catch {
    // Not written yet, or cut off: no routes
    return []
  }
}

// Whole at once: proxy-connector reads it while we write
const writeHostRoutes = (routes: HostRoute[]) => {
  const temp = `${HOST_ROUTES_FILE}.tmp`
  writeFileSync(temp, `${JSON.stringify(routes, null, 2)}\n`)
  renameSync(temp, HOST_ROUTES_FILE)
}

// What `ps` says of a process, e.g. "Tue Dec 16 23:24:59 2026". Null when it
// does not run (or `ps` can't say).
export const processStart = async (pid: number) => {
  const { stdout, exitCode } = await execa(
    'ps',
    ['-o', 'lstart=', '-p', String(pid)],
    // The same words whatever the language of the shell that asks: the agent
    // and a terminal compare these strings ("Wed 16 Dec" in en_CA)
    { reject: false, env: { LC_ALL: 'C' } },
  )
  const start = stdout.trim()
  return exitCode === 0 && start ? start : null
}

export const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // Not ours, but it runs
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

// The process must still run, and be the same one: a reused pid has another
// start time.
export const isAlive = async (route: HostRoute) => {
  if (!isRunning(route.pid)) return false
  if (!route.startedAt) return true
  const start = await processStart(route.pid)
  return start === null || start === route.startedAt
}

// One writer at a time: servers can start together. Not the command lock,
// which a long `install` would hold while a dev server waits to start.
const withLock = async <T>(action: () => Promise<T>): Promise<T> => {
  mkdirSync(dirname(HOST_ROUTES_FILE), { recursive: true })
  const release = await lockfile.lock(HOST_ROUTES_FILE, {
    realpath: false,
    stale: 5000,
    retries: { retries: 40, minTimeout: 25, maxTimeout: 150 },
  })
  try {
    return await action()
  } finally {
    await release()
  }
}

// The routes of processes that still run
const aliveRoutes = async (routes: HostRoute[]) => {
  const alive = await Promise.all(routes.map(isAlive))
  return routes.filter((_, index) => alive[index])
}

export class HostRouteClash extends Error {
  constructor(readonly owner: HostRoute) {
    super(describeOwner(owner))
    this.name = 'HostRouteClash'
  }
}

const describeOwner = (owner: HostRoute) =>
  `${owner.host} is used by process ${owner.pid} (port ${owner.port}, from ${
    owner.folder
  }${owner.startedAt ? `, started ${owner.startedAt}` : ''})`

export type AddResult = { route: HostRoute; updated: boolean }

export const addHostRoute = (request: {
  host: string
  port: number
  pid: number
  folder: string
  // Hosts of the running containers (routes.json): they can't be taken
  containerHosts?: string[]
}): Promise<AddResult> =>
  withLock(async () => {
    if (request.containerHosts?.includes(request.host)) {
      throw new Error(`${request.host} is served by a container.`)
    }
    // Dead owners go while we hold the lock
    const [routes, startedAt] = await Promise.all([
      aliveRoutes(readHostRoutes()),
      processStart(request.pid),
    ])
    const existing = routes.find((route) => route.host === request.host)
    // The same process may update its own route. Anyone else must stop the
    // other server or run `proxy remove`.
    if (existing && existing.pid !== request.pid) {
      throw new HostRouteClash(existing)
    }
    const route: HostRoute = {
      host: request.host,
      port: request.port,
      pid: request.pid,
      startedAt,
      folder: request.folder,
    }
    writeHostRoutes([
      ...routes.filter((item) => item.host !== request.host),
      route,
    ])
    return { route, updated: Boolean(existing) }
  })

// Whoever owns it: this is how a developer takes a name over. False when
// there is no such route.
export const removeHostRoute = (host: string): Promise<boolean> =>
  withLock(async () => {
    const all = readHostRoutes()
    const left = (await aliveRoutes(all)).filter((route) => route.host !== host)
    if (left.length !== all.length) writeHostRoutes(left)
    return all.some((route) => route.host === host)
  })

// The dashboard agent's sweep: drops the routes of processes that ended.
// Returns the hosts it removed and the routes that remain. It takes the lock
// only when something ended: most sweeps find nothing to do.
export const sweepHostRoutes = async (): Promise<{
  removed: string[]
  alive: HostRoute[]
}> => {
  const routes = readHostRoutes()
  const alive = await aliveRoutes(routes)
  if (alive.length === routes.length) return { removed: [], alive }
  return withLock(async () => {
    const current = readHostRoutes()
    const still = await aliveRoutes(current)
    if (still.length !== current.length) writeHostRoutes(still)
    return {
      removed: current
        .filter((route) => !still.includes(route))
        .map((route) => route.host),
      alive: still,
    }
  })
}
