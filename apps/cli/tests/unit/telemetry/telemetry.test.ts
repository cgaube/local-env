import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { writeConfig } from '#cli/core/config.js'
import {
  configure,
  type Destination,
} from '#cli/telemetry/destinations/types.js'
import { decodeLine, type ReadRecord } from '#cli/telemetry/otlp.js'
import {
  describeTelemetry,
  flushTelemetry,
  OTLP_DIR,
  recordCommand,
  scrub,
  skipPendingSignals,
  TELEMETRY_DIR,
} from '#cli/telemetry/telemetry.js'

describe('scrub', () => {
  test('replaces the home folder', () => {
    expect(scrub(`Cannot read ${homedir()}/.aws/config`)).toBe(
      'Cannot read ~/.aws/config',
    )
  })

  test('hides email addresses and the password of a URL', () => {
    expect(
      scrub('Cannot clone https://bob:hunter2@git.acme.test/repo for a@b.io'),
    ).toBe('Cannot clone https://<credentials>@git.acme.test/repo for <email>')
  })

  test('hides the signature and the tokens of a URL, keeps the rest', () => {
    expect(
      scrub(
        'GET https://b.s3.amazonaws.com/x?X-Amz-Credential=AKIA123&X-Amz-Signature=abc&part=2 and ?token=t0k3n',
      ),
    ).toBe(
      'GET https://b.s3.amazonaws.com/x?X-Amz-Credential=<redacted>&X-Amz-Signature=<redacted>&part=2 and ?token=<redacted>',
    )
  })

  test('drops colors and keeps it short', () => {
    expect(scrub('\u001b[31mfailed\u001b[39m')).toBe('failed')
    expect(scrub('x'.repeat(600))).toHaveLength(501)
  })
})

describe('telemetry log', () => {
  // A vendor that keeps what it gets, or is down
  const fake = (down = false) => {
    const sent: ReadRecord[] = []
    const destination: Destination<{ down: boolean }> = {
      type: 'fake',
      send: async (config, batch) => {
        if (config.down) throw new Error('down')
        sent.push(...batch)
      },
    }
    return { sent, destination, config: { down } }
  }

  const run = (command = 'status', exitCode = 0, sharedAtStart = true) =>
    recordCommand({
      command,
      exitCode,
      durationMs: 1200,
      cancelled: false,
      sharedAtStart,
    })

  const logLines = () =>
    readdirSync(OTLP_DIR).flatMap((file) =>
      readFileSync(join(OTLP_DIR, file), 'utf8').trim().split('\n'),
    )

  beforeEach(() => {
    delete process.env.DO_NOT_TRACK
    delete process.env.LOCAL_ENV_DISABLE_TELEMETRY
    // GitHub Actions sets it: these tests turn sending on, to fakes
    delete process.env.CI
    rmSync(TELEMETRY_DIR, { recursive: true, force: true })
    writeConfig({ telemetry: true })
  })

  test('writes a command as a span, with its error', () => {
    run('sources add', 1)

    const [line] = logLines()
    expect(decodeLine(line!)).toEqual([
      expect.objectContaining({
        kind: 'span',
        name: 'command',
        status: 'error',
        attributes: expect.objectContaining({
          'local_env.command': 'sources add',
          'local_env.outcome': 'failure',
          'process.exit.code': 1,
          'local_env.error.id': expect.stringMatching(/^[0-9a-f]{16}$/),
        }),
        events: [
          expect.objectContaining({
            name: 'exception',
            attributes: expect.objectContaining({
              'exception.message': 'Exited with code 1',
            }),
          }),
        ],
        resource: expect.objectContaining({ shared: true }),
      }),
    ])
  })

  test('sends each destination what it has not taken, once', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]

    run('status')
    await flushTelemetry(destinations)
    run('doctor')
    await flushTelemetry(destinations)

    expect(
      all.sent.map((record) => record.attributes['local_env.command']),
    ).toEqual(['status', 'doctor'])
  })

  test('sends once when two flushes run together', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]
    run('status')

    await Promise.all([
      flushTelemetry(destinations),
      flushTelemetry(destinations),
    ])

    expect(all.sent).toHaveLength(1)
  })

  test('sends what a command wrote while another flush was sending', async () => {
    const sent: string[] = []
    let first = true
    const destination: Destination<object> = {
      type: 'slow',
      send: async (_config, records) => {
        sent.push(
          ...records.map((r) => String(r.attributes['local_env.command'])),
        )
        // A command ends meanwhile; its own flush finds the lock taken
        if (first) {
          first = false
          run('doctor')
          await flushTelemetry([configure('slow', 'Slow', destination, {})])
        }
      },
    }
    run('status')

    await flushTelemetry([configure('slow', 'Slow', destination, {})])

    expect(sent).toEqual(['status', 'doctor'])
  })

  test('sends the lines after one it cannot read', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]
    run('status')
    const [file] = readdirSync(OTLP_DIR)
    appendFileSync(
      join(OTLP_DIR, file!),
      '{"resourceSpans":[{"scopeSpans":[{"spans":[{"startTimeUnixNano":"soon"}]}]}]}\n',
    )
    run('doctor')

    await flushTelemetry(destinations)

    expect(
      all.sent.map((record) => record.attributes['local_env.command']),
    ).toContain('doctor')
  })

  test('takes over the lock of a flush that was killed', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]
    // Its lock stopped being refreshed a minute ago
    const lock = join(TELEMETRY_DIR, 'flush.lock')
    mkdirSync(lock, { recursive: true })
    const minuteAgo = new Date(Date.now() - 60_000)
    utimesSync(lock, minuteAgo, minuteAgo)
    run('status')

    await flushTelemetry(destinations)

    expect(all.sent).toHaveLength(1)
  })

  test('leaves the lock of a flush that runs', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]
    // Refreshed just now, by another process
    mkdirSync(join(TELEMETRY_DIR, 'flush.lock'), { recursive: true })
    run('status')

    await flushTelemetry(destinations)

    expect(all.sent).toEqual([])
  })

  test('keeps the cursor of a destination that is down, and sends the others', async () => {
    const up = fake()
    const down = fake(true)
    const destinations = [
      configure('up', 'Up', up.destination, up.config),
      configure('down', 'Down', down.destination, down.config),
    ]
    run()

    await flushTelemetry(destinations)
    expect(up.sent).toHaveLength(1)
    expect(down.sent).toHaveLength(0)

    // Back up: it gets what waited, and the other nothing twice
    down.config.down = false
    await flushTelemetry(destinations)
    expect(down.sent).toHaveLength(1)
    expect(up.sent).toHaveLength(1)
  })

  test('writes the log while turned off, and never sends those lines', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]

    writeConfig({ telemetry: false })
    run('status')
    process.env.DO_NOT_TRACK = '1'
    writeConfig({ telemetry: true })
    run('doctor')
    delete process.env.DO_NOT_TRACK
    await flushTelemetry(destinations)

    expect(logLines()).toHaveLength(2)
    expect(all.sent).toEqual([])
  })

  test.each(['LOCAL_ENV_DISABLE_TELEMETRY', 'CI'])(
    'never sends with %s',
    async (name) => {
      const all = fake()
      const destinations = [
        configure('all', 'All', all.destination, all.config),
      ]

      process.env[name] = 'true'
      run('status')
      delete process.env[name]
      await flushTelemetry(destinations)

      expect(logLines()).toHaveLength(1)
      expect(all.sent).toEqual([])
    },
  )

  test('shares a command only if sending was allowed when it started and when it ended', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]

    // Off when it started, on when it ended: a reset, whose config.json
    // goes, and with it the setting
    run('reset', 0, false)
    // On when it started, off when it ended: config set telemetry false
    writeConfig({ telemetry: false })
    run('config set', 0, true)
    writeConfig({ telemetry: true })
    run('status', 0, true)
    await flushTelemetry(destinations)

    expect(
      all.sent.map((record) => record.attributes['local_env.command']),
    ).toEqual(['status'])
  })

  test('drops what waits once turned off', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]

    run('status')
    skipPendingSignals(destinations)
    run('doctor')
    await flushTelemetry(destinations)

    expect(
      all.sent.map((record) => record.attributes['local_env.command']),
    ).toEqual(['doctor'])
  })

  test('waits for a line that is still being written', async () => {
    const all = fake()
    const destinations = [configure('all', 'All', all.destination, all.config)]
    run('status')
    const [file] = readdirSync(OTLP_DIR)
    appendFileSync(join(OTLP_DIR, file!), '{"resourceSpans":[')

    await flushTelemetry(destinations)

    expect(all.sent).toHaveLength(1)
  })

  test('keeps 14 days of files', () => {
    mkdirSync(OTLP_DIR, { recursive: true })
    writeFileSync(join(OTLP_DIR, '2000-01-01.jsonl'), '{}\n')

    run()

    expect(readdirSync(OTLP_DIR)).toEqual([
      `${new Date().toISOString().slice(0, 10)}.jsonl`,
    ])
  })
})

describe('describeTelemetry', () => {
  const VARIABLES = [
    'DO_NOT_TRACK',
    'LOCAL_ENV_DISABLE_TELEMETRY',
    'CI',
    'OTEL_SDK_DISABLED',
    'OTEL_EXPORTER_OTLP_ENDPOINT',
    'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
    'OTEL_EXPORTER_OTLP_PROTOCOL',
    'LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT',
  ]
  const saved = { ...process.env }

  beforeEach(() => {
    for (const name of VARIABLES) delete process.env[name]
    writeConfig({ telemetry: true })
  })
  afterEach(() => {
    for (const name of VARIABLES) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
  })

  test.each([
    [
      'the maintainer, by default',
      {},
      "Anonymous usage and errors go to local-env's maintainer. To turn it off: `local-env config set telemetry false`",
    ],
    [
      'the endpoint and its variable, never the maintainer',
      { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318' },
      'Telemetry goes to http://127.0.0.1:4318/v1/traces (OTEL_EXPORTER_OTLP_ENDPOINT)',
    ],
    [
      'the traces endpoint variable when it gives the URL',
      { OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://otel.acme.test/in' },
      'Telemetry goes to https://otel.acme.test/in (OTEL_EXPORTER_OTLP_TRACES_ENDPOINT)',
    ],
    [
      'local-env’s own endpoint',
      { LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.acme.test' },
      'Telemetry goes to https://otel.acme.test/v1/traces (LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT)',
    ],
    [
      'that nothing is sent to an endpoint over gRPC',
      {
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4317',
        OTEL_EXPORTER_OTLP_PROTOCOL: 'grpc',
      },
      'Telemetry is off: the OpenTelemetry endpoint takes gRPC, and local-env sends OTLP over HTTP',
    ],
    [
      'the variable that turns it off',
      { DO_NOT_TRACK: '1' },
      'Telemetry is off (DO_NOT_TRACK is set)',
    ],
    [
      'OTEL_SDK_DISABLED over an endpoint',
      {
        OTEL_SDK_DISABLED: 'true',
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318',
      },
      'Telemetry is off (OTEL_SDK_DISABLED is set)',
    ],
  ])('says %s', (_, env, line) => {
    Object.assign(process.env, env)
    expect(describeTelemetry()).toBe(line)
  })

  test('says it is off when turned off', () => {
    writeConfig({ telemetry: false })
    expect(describeTelemetry()).toBe('Telemetry is off')
  })
})
