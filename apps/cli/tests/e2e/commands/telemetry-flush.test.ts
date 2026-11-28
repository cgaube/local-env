import { encodeLine } from '#cli/telemetry/otlp.js'
import {
  attribute,
  fakeOtlp,
  spanAttribute,
} from '#cli-tests/support/fake-otlp.js'
import { createCli } from '#cli-tests/support/run-cli.js'

const LOG = 'volumes/telemetry/otlp/2026-11-15.jsonl'

// A line of the telemetry log: one `status` that succeeded
const statusLine = (shared = true) =>
  `${encodeLine(
    {
      version: '1.0.0',
      environment: 'production',
      installId: 'install-1',
      osVersion: '25.1.0',
      arch: 'arm64',
      shared,
    },
    [
      {
        kind: 'span',
        name: 'command',
        traceId: '0af7651916cd43dd8448eb211c80319c',
        spanId: 'b7ad6b7169203331',
        start: Date.parse('2026-11-15T10:00:00.000Z'),
        end: Date.parse('2026-11-15T10:00:01.000Z'),
        status: 'ok',
        attributes: {
          'local_env.command': 'status',
          'local_env.outcome': 'success',
        },
        events: [],
      },
    ],
  )}\n`

describe.concurrent('local-env telemetry-flush', () => {
  test('sends what waits in the log, and records nothing of its own', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.home.write(LOG, statusLine())
    using posthog = fakeOtlp()

    const result = await cli.run(['telemetry-flush'], {
      env: posthog.maintainerEnv,
    })

    expect(result.exitCode).toBe(0)
    const [span] = posthog.spans()
    expect(spanAttribute(span, 'local_env.command')).toBe('status')
    const resource =
      posthog.requests()[0]?.body.resourceSpans?.[0]?.resource.attributes
    expect(attribute(resource, 'service.instance.id')).toBe('install-1')
    expect(cli.home.readJson('volumes/telemetry/cursors.json')).toEqual({
      'local-env': { file: '2026-11-15.jsonl', offset: statusLine().length },
    })
    // Nothing of its own in the log
    expect(cli.home.list('volumes/telemetry/otlp')).toEqual([
      '2026-11-15.jsonl',
    ])
    // No callout, no frame: it runs in the background
    expect(result.output).toBe('')

    // Sent once
    await cli.run(['telemetry-flush'], { env: posthog.maintainerEnv })
    expect(posthog.spans()).toHaveLength(1)
  })

  test('skips the lines the maintainer may not get', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.home.write(LOG, statusLine(false))
    using posthog = fakeOtlp()

    await cli.run(['telemetry-flush'], { env: posthog.maintainerEnv })

    expect(posthog.requests()).toEqual([])
  })

  test('keeps its place while the destination is down', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.home.write(LOG, statusLine())

    // Nothing listens on the default LOCAL_ENV_POSTHOG_URL of the tests
    const result = await cli.run(['telemetry-flush'], {
      env: { DO_NOT_TRACK: '' },
    })

    expect(result.exitCode).toBe(0)
    expect(cli.home.exists('volumes/telemetry/cursors.json')).toBe(false)
  })
})
