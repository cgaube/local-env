import { buildRoute } from '#cli-tests/support/factories/docker.js'
import { createCli, type Cli } from '#cli-tests/support/run-cli.js'

type Stored = {
  host: string
  port: number
  pid: number
  startedAt: string | null
  folder: string
}

// A process that runs: the test's own, and its parent
const ALIVE = process.pid
const OTHER_ALIVE = process.ppid
// Above any pid macOS gives
const DEAD = 2_000_000_000

const START = 'Tue Dec 16 23:24:59 2026'

const psReplies = (cli: Cli, pids: number[]) => {
  for (const pid of pids) {
    cli.bin.on('ps', ['-o', 'lstart=', '-p', String(pid)], {
      stdout: `${START}\n`,
    })
  }
}

// A server that listens on a port, as `lsof` says, and the process behind it
const listening = (
  cli: Cli,
  port: number,
  pid = ALIVE,
  address = '127.0.0.1',
) => {
  cli.bin.on('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpn'], {
    stdout: `p${pid}\nf3\nn${address}:${port}\n`,
  })
  psReplies(cli, [pid])
}

// Nothing waits for a server that will not come
const NO_WAIT = { LOCAL_ENV_LISTEN_WAIT_MS: '0' }

const stored = (cli: Cli) =>
  cli.home.readJson<Stored[]>('volumes/proxy/host-routes.json')

describe.concurrent('local-env proxy add', () => {
  test('routes a short name under the domain and prints the URL', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000)

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain(
      'proxied at https://myapp.local-env-e2e.test',
    )
    expect(stored(cli)).toMatchObject([
      { host: 'myapp.local-env-e2e.test', port: 3000, pid: ALIVE },
    ])
  })

  test('keeps a full name as it is', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 4000)

    const result = await cli.run(['proxy', 'add', 'api.shop.test', '4000'])

    expect(result.exitCode).toBe(0)
    expect(stored(cli)[0]?.host).toBe('api.shop.test')
  })

  test('prints nothing with --quiet', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000)

    const result = await cli.run(['proxy', 'add', 'myapp', '3000', '--quiet'])

    expect(result.exitCode).toBe(0)
    expect(result.output.trim()).toBe('')
    expect(stored(cli)).toHaveLength(1)
  })

  test('remembers the process and when it started', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000)

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'])

    expect(result.exitCode).toBe(0)
    expect(stored(cli)[0]).toMatchObject({ pid: ALIVE, startedAt: START })
  })

  test('lets the same process change its port', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000)
    listening(cli, 3001)
    const add = (port: string) => cli.run(['proxy', 'add', 'myapp', port])

    await add('3000')
    const result = await add('3001')

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('(updated)')
    expect(stored(cli)).toMatchObject([{ port: 3001 }])
  })

  test('ties the route to the process that listens on the port', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000, OTHER_ALIVE)

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'])

    expect(result.exitCode).toBe(0)
    expect(stored(cli)).toMatchObject([
      { port: 3000, pid: OTHER_ALIVE, startedAt: START },
    ])
  })

  test('ties it to the first process of a server with workers', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    // The workers share the socket of their master (OTHER_ALIVE: its parent
    // is not in the list)
    cli.bin.on('lsof', ['-nP', '-iTCP:3000', '-sTCP:LISTEN', '-Fpn'], {
      stdout: `p${ALIVE}\nf3\nn*:3000\np${OTHER_ALIVE}\nf3\nn*:3000\n`,
    })
    cli.bin.on('ps', ['-o', 'pid=,ppid=', '-p', `${ALIVE},${OTHER_ALIVE}`], {
      stdout: `${ALIVE} ${OTHER_ALIVE}\n${OTHER_ALIVE} 1\n`,
    })
    psReplies(cli, [OTHER_ALIVE])

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'])

    expect(result.exitCode).toBe(0)
    expect(stored(cli)).toMatchObject([{ pid: OTHER_ALIVE }])
  })

  test('fails when nothing listens on the port', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.bin.on('lsof', ['-nP', '-iTCP:3000', '-sTCP:LISTEN', '-Fpn'], {
      exitCode: 1,
    })

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'], {
      env: NO_WAIT,
    })

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('Nothing listens on port 3000')
    expect(cli.home.exists('volumes/proxy/host-routes.json')).toBe(false)
  })

  test('fails when the server listens only where the proxy cannot reach', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000, ALIVE, '[::1]')

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'], {
      env: NO_WAIT,
    })

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('listens on [::1]:3000')
    expect(result.output).toContain('127.0.0.1')
  })

  test('fails when another running process uses the name', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000, ALIVE)
    listening(cli, 3001, OTHER_ALIVE)
    await cli.run(['proxy', 'add', 'myapp', '3000'])

    const result = await cli.run(['proxy', 'add', 'myapp', '3001', '--quiet'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain(
      `myapp.local-env-e2e.test is used by process ${ALIVE} (port 3000`,
    )
    expect(result.output).toContain(
      'local-env proxy remove myapp.local-env-e2e.test',
    )
    expect(stored(cli)).toMatchObject([{ pid: ALIVE, port: 3000 }])
  })

  test('is not blocked by a process that ended', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3001)
    cli.home.writeJson('volumes/proxy/host-routes.json', [
      {
        host: 'myapp.local-env-e2e.test',
        port: 3000,
        pid: DEAD,
        startedAt: START,
        folder: '/Users/someone/else',
      },
    ])

    const result = await cli.run(['proxy', 'add', 'myapp', '3001'])

    expect(result.exitCode).toBe(0)
    expect(stored(cli)).toMatchObject([{ port: 3001, pid: ALIVE }])
  })

  test('is not blocked by a reused pid', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3001)
    // The pid runs, but it started after the route was added
    cli.bin.on('ps', ['-o', 'lstart=', '-p', String(OTHER_ALIVE)], {
      stdout: 'Wed Dec 17 08:00:00 2026\n',
    })
    cli.home.writeJson('volumes/proxy/host-routes.json', [
      {
        host: 'myapp.local-env-e2e.test',
        port: 3000,
        pid: OTHER_ALIVE,
        startedAt: START,
        folder: '/Users/someone/else',
      },
    ])

    const result = await cli.run(['proxy', 'add', 'myapp', '3001'])

    expect(result.exitCode).toBe(0)
    expect(stored(cli)).toMatchObject([{ port: 3001 }])
  })

  test('fails when a container serves the name', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000)
    cli.home.seedRoutes([buildRoute({ host: 'myapp' })])

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('is served by a container')
  })

  test.each([
    ['a bad port', ['myapp', '70000'], 'is not a valid port'],
    ['a port that is a word', ['myapp', 'web'], 'is not a valid port'],
    ['a bad name', ['my app', '3000'], 'is not a valid name'],
  ])('rejects %s', async (_title, args, message) => {
    await using cli = await createCli()
    cli.home.seedConfig()

    const result = await cli.run(['proxy', 'add', ...args!])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain(message)
    expect(cli.home.exists('volumes/proxy/host-routes.json')).toBe(false)
  })

  test('needs neither Docker nor the proxy', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    listening(cli, 3000)

    const result = await cli.run(['proxy', 'add', 'myapp', '3000'])

    expect(result.exitCode).toBe(0)
    expect(cli.bin.calls('docker')).toHaveLength(0)
  })
})
