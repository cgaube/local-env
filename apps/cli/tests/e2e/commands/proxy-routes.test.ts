import { buildRoute } from '#cli-tests/support/factories/docker.js'
import { dockerRunning, dockerStopped } from '#cli-tests/support/machine.js'
import { createCli, type Cli } from '#cli-tests/support/run-cli.js'

const proxyRunning = (cli: Cli) => {
  dockerRunning(cli.bin)
  cli.bin.on(
    'docker',
    ['compose', 'ps', '--status', 'running', 'nginx-proxy'],
    {
      stdout: 'nginx-proxy\n',
    },
  )
}

describe('local-env proxy routes', () => {
  test('lists the routes of the running containers', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    proxyRunning(cli)
    cli.home.seedRoutes([
      buildRoute({ host: 'mail', port: '8025' }),
      {
        ...buildRoute({ host: 'shop' }),
        hosts: ['shop.local-env-e2e.test', 'www.shop.local-env-e2e.test'],
      },
    ])

    const result = await cli.run(['proxy', 'routes'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toMatchSnapshot()
  })

  test('lists the servers of the Mac with the folder they run from', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    proxyRunning(cli)
    cli.home.seedRoutes([buildRoute({ host: 'mail', port: '8025' })])
    // Written on the Mac by `proxy add`: nginx reads it, so routes.json has none
    cli.home.writeJson('volumes/proxy/host-routes.json', [
      {
        host: 'myapp.local-env-e2e.test',
        port: 3000,
        pid: process.pid,
        startedAt: null,
        folder: '/Users/dev/myapp',
      },
    ])

    const result = await cli.run(['proxy', 'routes'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('mac /Users/dev/myapp')
    expect(result.output).toContain('https://myapp.local-env-e2e.test')
    expect(result.output).toContain('https://mail.local-env-e2e.test')
  })

  test('says how to add a route when there is none', async () => {
    await using cli = await createCli()
    proxyRunning(cli)
    cli.home.seedRoutes([])

    const result = await cli.run(['proxy', 'routes'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('No active routes')
  })

  test('warns when the proxy is stopped', async () => {
    await using cli = await createCli()
    dockerRunning(cli.bin)
    cli.home.seedRoutes([buildRoute()])

    const result = await cli.run(['proxy', 'routes'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('The proxy is not running')
  })

  test('fails when Docker is not running', async () => {
    await using cli = await createCli()
    dockerStopped(cli.bin)

    const result = await cli.run(['proxy', 'routes'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('Docker is not running')
  })
})
