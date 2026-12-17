import { rmSync } from 'node:fs'
import {
  addHostRoute,
  HOST_ROUTES_FILE,
  HostRouteClash,
  processStart,
  readHostRoutes,
  removeHostRoute,
  sweepHostRoutes,
  toHost,
  toPort,
} from '#cli/core/host-routes.js'

// Above any pid macOS gives
const DEAD = 2_000_000_000

beforeEach(() => {
  rmSync(HOST_ROUTES_FILE, { force: true })
})

describe('toHost', () => {
  test('adds the domain to a short name', () => {
    expect(toHost('MyApp', 'dev.test')).toBe('myapp.dev.test')
  })

  test('keeps a name that has a dot', () => {
    expect(toHost('api.shop.test', 'dev.test')).toBe('api.shop.test')
  })

  test.each(['', 'my app', 'a;b', '-x', 'x_y'])('rejects %j', (name) => {
    expect(() => toHost(name, 'dev.test')).toThrow('not a valid name')
  })
})

describe('toPort', () => {
  test('accept numbers', () => {
    expect(toPort('3000')).toBe(3000)
  })

  test.each(['0', '65536', '-1', '3000x', ''])('toPort rejects %j', (value) => {
    expect(() => toPort(value)).toThrow('not a valid port')
  })
})

describe('processStart', () => {
  test('gives the same text in every language', async () => {
    const before = process.env.LC_ALL
    process.env.LC_ALL = 'fr_CA.UTF-8'
    try {
      const start = await processStart(process.pid)

      // "Wed Dec 16 20:16:07 2026", never "mer. 16 déc. 20:16:07 2026"
      expect(start).toMatch(/^[A-Z][a-z]{2} [A-Z][a-z]{2} +\d+ [\d:]{8} \d{4}$/)
    } finally {
      if (before === undefined) delete process.env.LC_ALL
      else process.env.LC_ALL = before
    }
  })
})

describe('addHostRoute', () => {
  const add = (host: string, pid: number, port = 3000, folder = '/work/app') =>
    addHostRoute({ host, port, pid, folder })

  test('keeps the start time of the process', async () => {
    await add('a.dev.test', process.pid)

    expect(readHostRoutes()[0]?.startedAt).toBe(await processStart(process.pid))
  })

  test('replaces its own route', async () => {
    await add('a.dev.test', process.pid, 3000)
    const { updated } = await add('a.dev.test', process.pid, 3001)

    expect(updated).toBe(true)
    expect(readHostRoutes().map((route) => route.port)).toEqual([3001])
  })

  test('refuses a name that another running process holds', async () => {
    await add('a.dev.test', process.pid)

    const error = await add('a.dev.test', process.ppid).catch((e) => e)

    expect(error).toBeInstanceOf(HostRouteClash)
    expect(error.owner.pid).toBe(process.pid)
    expect(error.message).toContain(`process ${process.pid}`)
  })

  test('is not blocked by a process that ended, and drops it', async () => {
    await add('a.dev.test', process.pid)
    await add('b.dev.test', process.pid)
    // The process of b ended
    const routes = readHostRoutes()
    routes[1]!.pid = DEAD
    await Bun.write(HOST_ROUTES_FILE, JSON.stringify(routes))

    await add('b.dev.test', process.pid, 3005)

    expect(readHostRoutes().map((route) => route.host)).toEqual([
      'a.dev.test',
      'b.dev.test',
    ])
    expect(readHostRoutes()[1]).toMatchObject({ port: 3005, pid: process.pid })
  })

  test('refuses a host a container serves', async () => {
    await expect(
      addHostRoute({
        host: 'a.dev.test',
        port: 1,
        pid: process.pid,
        folder: '/x',
        containerHosts: ['a.dev.test'],
      }),
    ).rejects.toThrow('served by a container')
  })

  test('keeps every route when servers start together', async () => {
    const hosts = Array.from({ length: 12 }, (_, i) => `app${i}.dev.test`)

    await Promise.all(hosts.map((host) => add(host, process.pid)))

    expect(
      readHostRoutes()
        .map((route) => route.host)
        .sort(),
    ).toEqual([...hosts].sort())
  })
})

describe('removeHostRoute', () => {
  test('removes a route and says so', async () => {
    await addHostRoute({
      host: 'a.dev.test',
      port: 1,
      pid: process.pid,
      folder: '/x',
    })

    expect(await removeHostRoute('a.dev.test')).toBe(true)
    expect(readHostRoutes()).toEqual([])
  })

  test('says false for a name that has no route', async () => {
    expect(await removeHostRoute('a.dev.test')).toBe(false)
  })
})

describe('sweepHostRoutes', () => {
  test('removes the routes of processes that ended and keeps the others', async () => {
    await addHostRoute({
      host: 'live.dev.test',
      port: 1,
      pid: process.pid,
      folder: '/x',
    })
    await addHostRoute({
      host: 'gone.dev.test',
      port: 3,
      pid: process.pid,
      folder: '/x',
    })
    const routes = readHostRoutes()
    routes.find((route) => route.host === 'gone.dev.test')!.pid = DEAD
    await Bun.write(HOST_ROUTES_FILE, JSON.stringify(routes))

    const { removed } = await sweepHostRoutes()

    expect(removed).toEqual(['gone.dev.test'])
    expect(readHostRoutes().map((route) => route.host)).toEqual([
      'live.dev.test',
    ])
  })

  test('does nothing without a file', async () => {
    expect((await sweepHostRoutes()).removed).toEqual([])
  })
})
