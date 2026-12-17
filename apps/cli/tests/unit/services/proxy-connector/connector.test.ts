import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// proxy-connector as a process, with a fake Docker: what it writes for nginx
// when a container with a VIRTUAL_HOST runs, and that a route never changes
// routes.conf (so nginx never reloads for one)
const CONNECTOR = join(
  import.meta.dir,
  '../../../../../../services/proxy-connector/connector.ts',
)

let dir: string
let fakeDocker: ReturnType<typeof Bun.serve>
let connector: Bun.Subprocess
// What `docker ps` lists, and the stream that wakes the connector
let running: Record<string, string>[] = []
let wake: () => void = () => {}

const until = async <T>(read: () => T | undefined, ms = 8000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = read()
    if (value !== undefined) return value
    await Bun.sleep(100)
  }
  throw new Error('Timed out')
}

const readText = (name: string) => {
  try {
    return readFileSync(join(dir, name), 'utf8')
  } catch {
    return undefined
  }
}
const readJson = (name: string) => {
  const text = readText(name)
  return text === undefined ? undefined : JSON.parse(text)
}

const details = (name: string, env: string[]) => ({
  Id: name,
  Name: `/${name}`,
  Config: { Env: env, Labels: {}, ExposedPorts: {} },
  HostConfig: { NetworkMode: 'bridge' },
  NetworkSettings: { Networks: { 'local-env': {}, 'local-env-hosts': {} } },
  State: { Status: 'running' },
})

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'connector-'))
  fakeDocker = Bun.serve({
    unix: join(dir, 'docker.sock'),
    fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname === '/events') {
        return new Response(
          new ReadableStream({
            start: (controller) => {
              controller.enqueue(new Uint8Array([10]))
              wake = () => controller.enqueue(new Uint8Array([10]))
            },
          }),
        )
      }
      if (pathname === '/containers/json') {
        return Response.json(running.map(({ Id }) => ({ Id })))
      }
      const one = running.find((c) => pathname === `/containers/${c.Id}/json`)
      return Response.json(one ?? {})
    },
  })
  connector = Bun.spawn(['bun', CONNECTOR], {
    env: {
      ...process.env,
      DOCKER_SOCKET: join(dir, 'docker.sock'),
      ROUTES_DIR: dir,
      DOMAIN: 'dev.test',
    },
    stdout: 'ignore',
    stderr: 'ignore',
  })
})

afterAll(() => {
  connector.kill()
  void fakeDocker.stop(true)
  rmSync(dir, { recursive: true, force: true })
})

test('writes the routes for nginx, and keeps routes.conf as it is', async () => {
  running = [
    details('mail-1', ['VIRTUAL_HOST=mail', 'VIRTUAL_PORT=8025']),
  ] as never
  wake()

  const upstreams = await until(() => {
    const value = readJson('upstreams.json')
    return value && Object.keys(value).length ? value : undefined
  })
  expect(upstreams).toEqual({ 'mail.dev.test': 'http://mail-1:8025' })
  expect(readJson('routes.json')).toMatchObject([
    { hosts: ['mail.dev.test'], container: 'mail-1', port: '8025' },
  ])
  const conf = await until(() => readText('routes.conf'))
  expect(conf).toContain('ssl_certificate /etc/nginx/certs/dev.test.crt;')
  expect(readText('no-route.html')).toContain('Nothing is plugged in here.')

  // A second container: a new route, and the same routes.conf
  running.push(
    details('app', ['VIRTUAL_HOST=app', 'VIRTUAL_PORT=3000']) as never,
  )
  wake()
  const both = await until(() => {
    const value = readJson('upstreams.json')
    return Object.keys(value ?? {}).length === 2 ? value : undefined
  })
  expect(both['app.dev.test']).toBe('http://app:3000')
  expect(readText('routes.conf')).toBe(conf)

  // It stops: the route leaves
  running = []
  wake()
  await until(() =>
    Object.keys(readJson('upstreams.json') ?? { x: 1 }).length === 0
      ? true
      : undefined,
  )
})

test('does not read host-routes.json: nginx does', async () => {
  await Bun.write(
    join(dir, 'host-routes.json'),
    JSON.stringify([{ host: 'x.dev.test', port: 1, pid: 1, folder: '/x' }]),
  )
  running = [
    details('mail-1', ['VIRTUAL_HOST=mail', 'VIRTUAL_PORT=8025']),
  ] as never
  wake()

  await until(() =>
    Object.keys(readJson('upstreams.json') ?? {}).length === 1
      ? true
      : undefined,
  )
  expect(readText('upstreams.json')).not.toContain('x.dev.test')
  expect(readText('routes.json')).not.toContain('x.dev.test')
})
