import { Glob } from 'bun'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'fs'
import { join, resolve } from 'path'
import packageJson from '#package.json' with { type: 'json' }
import { fakeFormula } from '#cli-tests/support/fake-formula.js'
import {
  attribute,
  fakeOtlp,
  spanAttribute,
} from '#cli-tests/support/fake-otlp.js'
import { machineReady } from '#cli-tests/support/machine.js'
import { COMPILED, type Cli, createCli } from '#cli-tests/support/run-cli.js'

// The core stack the CLI ships, at the repo root
const REPO = resolve(import.meta.dir, '../../../../..')

describe.concurrent('local-env', () => {
  test('--version prints the package version', async () => {
    await using cli = await createCli()

    const result = await cli.run(['--version'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout.trim()).toBe(packageJson.version)
  })

  test('--help lists every command', async () => {
    await using cli = await createCli()

    const result = await cli.run(['--help'])

    expect(result.exitCode).toBe(0)
    for (const command of [
      'setup',
      'start',
      'stop',
      'status',
      'config',
      'update',
      'sources',
      'proxy',
      'doctor',
      'reset',
    ]) {
      expect(result.stdout).toContain(`  ${command}`)
    }
  })

  test('without a command, prints the help as --help does', async () => {
    await using cli = await createCli()

    const result = await cli.run([])
    const help = await cli.run(['--help'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toBe(help.stdout)
  })

  test('--version, --help and no command leave the home folder alone', async () => {
    await using cli = await createCli()

    await cli.run(['--version'])
    await cli.run(['--help'])
    await cli.run([])

    expect(cli.home.exists('compose.yaml')).toBe(false)
  })

  test('a command writes the shipped files to the home folder', async () => {
    await using cli = await createCli()

    await cli.run(['config', 'get'])

    expect(cli.home.exists('compose.yaml')).toBe(true)
    expect(cli.home.exists('services/proxy-connector/connector.ts')).toBe(true)
  })

  test('writes every shipped file byte for byte', async () => {
    await using cli = await createCli()

    await cli.run(['config', 'get'])

    // Includes the dashboard's build when it exists, with its binary fonts
    const shipped = [
      ...new Glob('services/**/*').scanSync({ cwd: REPO }),
    ].filter((path) => !path.startsWith('services/proxy/certs/'))
    const different = shipped.filter(
      (path) =>
        !readFileSync(cli.home.path(path)).equals(
          readFileSync(join(REPO, path)),
        ),
    )
    expect(shipped.length).toBeGreaterThan(0)
    expect(different).toEqual([])
  })

  test('rejects an unknown command', async () => {
    await using cli = await createCli()

    const result = await cli.run(['launch'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain("unknown command 'launch'")
  })
})

describe.concurrent('local-env, when a new version is out', () => {
  test('says so, with how to upgrade', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')

    const result = await cli.run(['config', 'get'], { env: formula.env })

    expect(result.output).toContain('A new version is available')
    expect(result.output).toContain(
      'local-env 99.0.0 is out. Run `local-env update` to get it.',
    )
  })

  test('reads the formula once a day', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')

    await cli.run(['config', 'get'], { env: formula.env })
    const second = await cli.run(['config', 'get'], { env: formula.env })

    expect(formula.requests()).toBe(1)
    // From the answer it kept
    expect(second.output).toContain('local-env 99.0.0 is out')
  })

  test('asks again once the last answer is a day old', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    cli.home.writeJson('update-check.json', {
      checkedAt: twoDaysAgo.toISOString(),
      latest: packageJson.version,
    })

    const result = await cli.run(['config', 'get'], { env: formula.env })

    expect(formula.requests()).toBe(1)
    expect(result.output).toContain('local-env 99.0.0 is out')
  })

  test('keeps what it knew when the formula is out of reach', async () => {
    await using cli = await createCli()
    cli.home.writeJson('update-check.json', {
      checkedAt: new Date(0).toISOString(),
      latest: '99.0.0',
    })

    // The default formula URL of the tests: nothing listens there
    const result = await cli.run(['config', 'get'])

    expect(result.output).toContain('local-env 99.0.0 is out')
  })

  test('says nothing when this is the latest version', async () => {
    await using cli = await createCli()
    using formula = fakeFormula(packageJson.version)

    const result = await cli.run(['config', 'get'], { env: formula.env })

    expect(formula.requests()).toBe(1)
    expect(result.output).not.toContain('A new version is available')
  })

  test('leaves --version alone', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')

    await cli.run(['--version'], { env: formula.env })

    expect(formula.requests()).toBe(0)
  })
})

describe.concurrent('local-env, telemetry', () => {
  // The lines of the telemetry log, as OTLP JSON
  const logLines = (cli: Cli) =>
    cli.home
      .list('volumes/telemetry/otlp')
      .flatMap((file) =>
        cli.home.read(`volumes/telemetry/otlp/${file}`).trim().split('\n'),
      )
      .map((line) => JSON.parse(line))

  test('sends each command in the background once it ends', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using posthog = fakeOtlp()

    const first = await cli.run(['config', 'get'], {
      env: posthog.maintainerEnv,
    })
    expect(first.output).toContain('local-env sends anonymous usage and errors')

    const [span] = await posthog.waitForSpans(1)
    expect(spanAttribute(span, 'local_env.command')).toBe('config get')
    expect(spanAttribute(span, 'local_env.outcome')).toBe('success')
    const [request] = posthog.requests()
    expect(request?.path).toBe('/i/v1/traces')
    expect(request?.headers.authorization).toStartWith('Bearer phc_')
    const resource = request?.body.resourceSpans?.[0]?.resource.attributes
    expect(attribute(resource, 'service.instance.id')).toBe(
      cli.home.read('volumes/telemetry/id').trim(),
    )
    // A checkout of the repo
    expect(attribute(resource, 'deployment.environment.name')).toBe(
      'development',
    )

    const second = await cli.run(['config', 'get', 'domain'], {
      env: posthog.maintainerEnv,
    })
    // Said once
    expect(second.output).not.toContain('sends anonymous usage')
    await posthog.waitForSpans(2)
  })

  test('sends the error of a failed command, without the home folder', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using posthog = fakeOtlp()

    const result = await cli.run(['config', 'set', 'buildPort', '80'], {
      env: posthog.maintainerEnv,
    })
    expect(result.exitCode).toBe(1)

    const [span] = await posthog.waitForSpans(1)
    expect(span).toMatchObject({ status: { code: 2 } })
    expect(spanAttribute(span, 'local_env.command')).toBe('config set')
    expect(spanAttribute(span, 'process.exit.code')).toBe('1')
    const [exception] = (span?.events ?? []) as {
      name: string
      attributes: []
    }[]
    expect(exception?.name).toBe('exception')
    expect(attribute(exception?.attributes, 'exception.message')).toContain(
      'Invalid port "80"',
    )
    expect(JSON.stringify(posthog.requests())).not.toContain(cli.home.dir)
  })

  test.each(['SIGINT', 'SIGTERM'] as const)(
    'records a command stopped with %s as cancelled, and closes its output',
    async (send) => {
      await using cli = await createCli()
      cli.home.seedConfig()
      machineReady(cli)
      cli.bin.on('docker', [], { runMs: 30_000 })
      using posthog = fakeOtlp()

      const result = await cli.run(['status'], {
        env: posthog.maintainerEnv,
        signal: { send, after: 'docker' },
      })

      expect(result.exitCode).toBe(send === 'SIGINT' ? 130 : 143)
      expect(result.output).not.toContain('Failed')
      const [span] = await posthog.waitForSpans(1)
      expect(spanAttribute(span, 'local_env.command')).toBe('status')
      expect(spanAttribute(span, 'local_env.outcome')).toBe('cancelled')
      expect(spanAttribute(span, 'local_env.error.id')).toBeUndefined()
    },
    20_000,
  )

  test.skipIf(COMPILED)(
    'records a cancelled command as cancelled',
    async () => {
      await using cli = await createCli()
      cli.home.seedConfig()
      machineReady(cli)
      cli.bin.on('docker', [], { stdout: '' })
      using posthog = fakeOtlp()

      const result = await cli.run(['reset'], {
        env: posthog.maintainerEnv,
        answers: [{ ask: 'Remove all of this?', cancel: true }],
      })
      expect(result.exitCode).toBe(130)

      const [span] = await posthog.waitForSpans(1)
      expect(spanAttribute(span, 'local_env.command')).toBe('reset')
      expect(spanAttribute(span, 'local_env.outcome')).toBe('cancelled')
      expect(spanAttribute(span, 'process.exit.code')).toBe('130')
    },
  )

  test("sends every command to the company's OpenTelemetry endpoint, whatever the setting", async () => {
    await using cli = await createCli()
    cli.home.seedConfig({ telemetry: false })
    using collector = fakeOtlp()

    // The tests' DO_NOT_TRACK=1 stays: it is about the maintainer
    const result = await cli.run(['config', 'set', 'buildPort', '80'], {
      env: collector.env,
    })
    expect(result.exitCode).toBe(1)

    const [span] = await collector.waitForSpans(1)
    expect(span).toMatchObject({ name: 'command', status: { code: 2 } })
    const attributes = span?.attributes as Parameters<typeof attribute>[0]
    expect(attribute(attributes, 'local_env.command')).toBe('config set')
    expect(attribute(attributes, 'process.exit.code')).toBe('1')
    const [request] = collector.requests()
    expect(request?.headers['x-api-key']).toBe('secret key')
    const resource = request?.body.resourceSpans?.[0]?.resource.attributes
    expect(attribute(resource, 'user.name')).toBe('sam')
    expect(attribute(resource, 'local_env.telemetry.shared')).toBe(false)
  })

  test("sends to the company's OpenTelemetry endpoint in place of the maintainer", async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using posthog = fakeOtlp()
    using collector = fakeOtlp()
    const env = { ...posthog.maintainerEnv, ...collector.env }

    await cli.run(['config', 'get'], { env })
    await collector.waitForSpans(1)
    await cli.run(['telemetry-flush'], { env })

    expect(posthog.requests()).toEqual([])
    const [line] = logLines(cli)
    expect(line.resourceSpans[0].resource.attributes).toContainEqual({
      key: 'local_env.telemetry.shared',
      value: { boolValue: false },
    })
  })

  test('sends to local-env’s own endpoint over the one other tools share', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using shared = fakeOtlp()
    using own = fakeOtlp()

    await cli.run(['config', 'get'], {
      env: {
        ...shared.env,
        LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT: own.url,
        LOCAL_ENV_OTEL_EXPORTER_OTLP_HEADERS: 'x-api-key=local-env',
      },
    })

    const [span] = await own.waitForSpans(1)
    expect(spanAttribute(span, 'local_env.command')).toBe('config get')
    expect(own.requests()[0]?.headers['x-api-key']).toBe('local-env')
    expect(shared.requests()).toEqual([])
  })

  test('sends nothing at all with OTEL_SDK_DISABLED, and still writes the log', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using posthog = fakeOtlp()
    using collector = fakeOtlp()
    const env = {
      ...posthog.maintainerEnv,
      ...collector.env,
      OTEL_SDK_DISABLED: 'true',
    }

    await cli.run(['config', 'get'], { env })
    await cli.run(['telemetry-flush'], { env })

    expect(posthog.requests()).toEqual([])
    expect(collector.requests()).toEqual([])
    expect(logLines(cli)).toHaveLength(1)
  })

  test('sends nothing to the maintainer while an endpoint over gRPC is set', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using posthog = fakeOtlp()
    const env = {
      ...posthog.maintainerEnv,
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4317',
      OTEL_EXPORTER_OTLP_PROTOCOL: 'grpc',
    }

    await cli.run(['config', 'get'], { env })
    await cli.run(['telemetry-flush'], { env })

    expect(posthog.requests()).toEqual([])
  })

  test('sends nothing with DO_NOT_TRACK, and still writes the log', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using posthog = fakeOtlp()

    const result = await cli.run(['config', 'get'], {
      env: { ...posthog.maintainerEnv, DO_NOT_TRACK: '1' },
    })
    await cli.run(['telemetry-flush'], { env: posthog.maintainerEnv })

    expect(result.output).not.toContain('sends anonymous usage')
    expect(posthog.requests()).toEqual([])
    const [line] = logLines(cli)
    expect(line.resourceSpans[0].resource.attributes).toContainEqual({
      key: 'local_env.telemetry.shared',
      value: { boolValue: false },
    })
  })

  test('sends nothing once turned off, and drops what waits', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    using posthog = fakeOtlp()
    // A command that ran while on, not sent yet
    await cli.run(['config', 'get'], { env: { DO_NOT_TRACK: '' } })

    await cli.run(['config', 'set', 'telemetry', 'false'], {
      env: posthog.maintainerEnv,
    })
    await cli.run(['telemetry-flush'], { env: posthog.maintainerEnv })

    expect(posthog.requests()).toEqual([])
    expect(logLines(cli)).toHaveLength(2)
  })
})

// Another command holds the lock, as proper-lockfile leaves it: its folder,
// refreshed `ageMs` ago, and who holds it
const holdLock = (cli: Cli, { ageMs = 0 } = {}) => {
  const lock = cli.home.path('command.lock')
  mkdirSync(lock, { recursive: true })
  const at = new Date(Date.now() - ageMs)
  utimesSync(lock, at, at)
  writeFileSync(
    `${lock}.json`,
    JSON.stringify({
      command: 'install',
      pid: 4242,
      startedAt: at.toISOString(),
    }),
  )
  return lock
}

describe.concurrent('local-env, one command that changes it at a time', () => {
  test('stops when another command holds the lock', async () => {
    await using cli = await createCli()
    holdLock(cli)

    const result = await cli.run(['stop'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain(
      'local-env install is running (pid 4242): wait for it to end, then try again',
    )
    expect(
      cli.bin.calls('docker').some((call) => call.args.includes('down')),
    ).toBe(false)
    // Still the other command's
    expect(existsSync(cli.home.path('command.lock'))).toBe(true)
  })

  test('runs a command that only reads beside it', async () => {
    await using cli = await createCli()
    cli.home.seedConfig({ domain: 'acme.test' })
    holdLock(cli)

    const result = await cli.run(['config', 'get', 'domain'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('acme.test')
  })

  test('takes over the lock of a command that was killed', async () => {
    await using cli = await createCli()
    holdLock(cli, { ageMs: 60_000 })
    cli.bin.on('docker', ['compose', 'down'])

    const result = await cli.run(['stop'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Services stopped')
  })

  test('releases the lock once the command ends', async () => {
    await using cli = await createCli()
    cli.bin.on('docker', ['compose', 'down'])

    expect((await cli.run(['stop'])).exitCode).toBe(0)

    expect(existsSync(cli.home.path('command.lock'))).toBe(false)
    expect(existsSync(cli.home.path('command.lock.json'))).toBe(false)
  })

  test('releases the lock when the command fails', async () => {
    await using cli = await createCli()
    cli.bin.on('docker', ['compose', 'down'], { exitCode: 1 })

    expect((await cli.run(['stop'])).exitCode).toBe(1)

    expect(existsSync(cli.home.path('command.lock'))).toBe(false)
  })

  test('the new version that update hands over to runs under its lock', async () => {
    await using cli = await createCli()
    holdLock(cli)
    cli.bin.on('docker', ['compose', 'down'])

    const result = await cli.run(['stop'], {
      env: { LOCAL_ENV_COMMAND_LOCK_HELD: '1' },
    })

    expect(result.exitCode).toBe(0)
    // Not its own to release
    expect(existsSync(cli.home.path('command.lock'))).toBe(true)
  })
})
