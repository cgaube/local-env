import { createCli, type Cli } from '#cli-tests/support/run-cli.js'

const entry = (host: string, overrides: Record<string, unknown> = {}) => ({
  host,
  port: 3000,
  // Runs, and has no start time to compare: it stays
  pid: process.pid,
  startedAt: null,
  folder: '/Users/someone/else',
  ...overrides,
})

const stored = (cli: Cli) =>
  cli.home.readJson<{ host: string }[]>('volumes/proxy/host-routes.json')

describe.concurrent('local-env proxy remove', () => {
  test('removes the route, whoever added it', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.home.writeJson('volumes/proxy/host-routes.json', [
      // Held by a running process: removing it is how to take a name over
      entry('myapp.local-env-e2e.test', { pid: process.pid }),
      entry('other.local-env-e2e.test'),
    ])
    cli.bin.on('ps', ['-o', 'lstart=', '-p', String(process.pid)], {
      stdout: 'Tue Dec 16 23:24:59 2026\n',
    })

    const result = await cli.run(['proxy', 'remove', 'myapp'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('removed myapp.local-env-e2e.test')
    expect(stored(cli).map((route) => route.host)).toEqual([
      'other.local-env-e2e.test',
    ])
  })

  test('exits 0 with a note when no route has that name', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()

    const result = await cli.run(['proxy', 'remove', 'myapp'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('No route named myapp.local-env-e2e.test')
  })

  test('prints nothing with --quiet', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()

    const result = await cli.run(['proxy', 'remove', 'myapp', '--quiet'])

    expect(result.exitCode).toBe(0)
    expect(result.output.trim()).toBe('')
  })

  test('rejects a bad name', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()

    const result = await cli.run(['proxy', 'remove', 'my app'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('is not a valid name')
  })
})
