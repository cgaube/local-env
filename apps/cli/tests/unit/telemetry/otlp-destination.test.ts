import { otlp, otlpConfigFromEnv } from '#cli/telemetry/destinations/otlp.js'
import { decodeLine, encodeLine, type Resource } from '#cli/telemetry/otlp.js'
import { attribute, fakeOtlp } from '#cli-tests/support/fake-otlp.js'

const resource: Resource = {
  version: '1.2.3',
  environment: 'production',
  installId: 'install-1',
  osVersion: '25.1.0',
  arch: 'arm64',
  // Kept from the maintainer: a company's endpoint gets it anyway
  shared: false,
}

const records = decodeLine(
  encodeLine(resource, [
    {
      kind: 'span',
      name: 'command',
      traceId: '0af7651916cd43dd8448eb211c80319c',
      spanId: 'b7ad6b7169203331',
      start: Date.parse('2026-11-15T10:00:00.000Z'),
      end: Date.parse('2026-11-15T10:00:01.500Z'),
      status: 'error',
      attributes: {
        'local_env.command': 'install',
        'local_env.private.role': 'acme.dev.node',
      },
      events: [],
    },
  ]),
)

describe('otlpConfigFromEnv', () => {
  test('reads OpenTelemetry’s standard variables', () => {
    expect(
      otlpConfigFromEnv({
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.acme.test/',
        OTEL_EXPORTER_OTLP_HEADERS: 'api-key=a%3Db, x-team = core',
        OTEL_RESOURCE_ATTRIBUTES: 'team=platform,user.name=sam',
      }),
    ).toEqual({
      tracesEndpoint: 'https://otel.acme.test/v1/traces',
      logsEndpoint: 'https://otel.acme.test/v1/logs',
      headers: {
        traces: { 'api-key': 'a=b', 'x-team': 'core' },
        logs: { 'api-key': 'a=b', 'x-team': 'core' },
      },
      resource: { team: 'platform', 'user.name': 'sam' },
      from: 'OTEL_EXPORTER_OTLP_ENDPOINT',
    })
  })

  test('takes a signal’s own endpoint and headers as they are', () => {
    expect(
      otlpConfigFromEnv({
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.acme.test',
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://traces.acme.test/in',
        OTEL_EXPORTER_OTLP_HEADERS: 'a=1,b=2',
        OTEL_EXPORTER_OTLP_TRACES_HEADERS: 'b=3',
      }),
    ).toMatchObject({
      tracesEndpoint: 'https://traces.acme.test/in',
      headers: { traces: { a: '1', b: '3' }, logs: { a: '1', b: '2' } },
    })
  })

  test('gives each signal its own headers, never the other’s', () => {
    expect(
      otlpConfigFromEnv({
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://tempo.acme.test/v1/traces',
        OTEL_EXPORTER_OTLP_TRACES_HEADERS: 'Authorization=tempo-key',
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://loki.acme.test/v1/logs',
        OTEL_EXPORTER_OTLP_LOGS_HEADERS: 'Authorization=loki-key',
      }),
    ).toMatchObject({
      logsEndpoint: 'https://loki.acme.test/v1/logs',
      headers: {
        traces: { Authorization: 'tempo-key' },
        logs: { Authorization: 'loki-key' },
      },
    })
  })

  test('sends spans with only a traces endpoint, as vendors give one', () => {
    expect(
      otlpConfigFromEnv({
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT:
          'https://api.vendor.test/api/default/v1/traces',
      }),
    ).toMatchObject({
      tracesEndpoint: 'https://api.vendor.test/api/default/v1/traces',
      logsEndpoint: null,
    })
  })

  test('takes local-env’s own endpoint over the standard one, with its own headers only', () => {
    expect(
      otlpConfigFromEnv({
        LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT: 'https://local-env.acme.test/',
        LOCAL_ENV_OTEL_EXPORTER_OTLP_HEADERS: 'api-key=local',
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318',
        OTEL_EXPORTER_OTLP_HEADERS: 'api-key=shared',
        OTEL_RESOURCE_ATTRIBUTES: 'team=platform',
      }),
    ).toEqual({
      tracesEndpoint: 'https://local-env.acme.test/v1/traces',
      logsEndpoint: 'https://local-env.acme.test/v1/logs',
      headers: {
        traces: { 'api-key': 'local' },
        logs: { 'api-key': 'local' },
      },
      resource: { team: 'platform' },
      from: 'LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT',
    })
  })

  test('takes local-env’s own endpoint even when OpenTelemetry is off or over gRPC', () => {
    expect(
      otlpConfigFromEnv({
        LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT: 'https://local-env.acme.test',
        OTEL_SDK_DISABLED: 'true',
        OTEL_EXPORTER_OTLP_PROTOCOL: 'grpc',
      }),
    ).toMatchObject({ tracesEndpoint: 'https://local-env.acme.test/v1/traces' })
  })

  test.each([
    ['no endpoint', {}],
    [
      'OTEL_SDK_DISABLED',
      {
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.acme.test',
        OTEL_SDK_DISABLED: 'true',
      },
    ],
    [
      'gRPC',
      {
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.acme.test',
        OTEL_EXPORTER_OTLP_PROTOCOL: 'grpc',
      },
    ],
  ])('sends nowhere with %s', (_, env) => {
    expect(otlpConfigFromEnv(env)).toBeNull()
  })
})

describe('otlp', () => {
  test('posts the spans as OTLP JSON, with every attribute and the company’s', async () => {
    using collector = fakeOtlp()
    const config = otlpConfigFromEnv(collector.env)!

    await otlp.send(config, records)

    const [request] = collector.requests()
    expect(request?.path).toBe('/v1/traces')
    expect(request?.headers['content-type']).toBe('application/json')
    expect(request?.headers['x-api-key']).toBe('secret key')
    const group = request?.body.resourceSpans?.[0]
    expect(attribute(group?.resource.attributes, 'service.name')).toBe(
      'local-env',
    )
    expect(attribute(group?.resource.attributes, 'team')).toBe('platform')
    const [span] = collector.spans()
    expect(span).toMatchObject({
      name: 'command',
      traceId: '0af7651916cd43dd8448eb211c80319c',
      startTimeUnixNano: '1794736800000000000',
      endTimeUnixNano: '1794736801500000000',
      status: { code: 2 },
    })
    expect(
      attribute(
        span?.attributes as Parameters<typeof attribute>[0],
        'local_env.private.role',
      ),
    ).toBe('acme.dev.node')
  })

  test('posts each signal with its own headers', async () => {
    using collector = fakeOtlp()
    const config = otlpConfigFromEnv({
      OTEL_EXPORTER_OTLP_ENDPOINT: collector.url,
      OTEL_EXPORTER_OTLP_TRACES_HEADERS: 'x-api-key=tempo-key',
      OTEL_EXPORTER_OTLP_LOGS_HEADERS: 'x-api-key=loki-key',
    })!
    const log = decodeLine(
      encodeLine(resource, [
        {
          kind: 'log',
          eventName: 'page_view',
          time: Date.parse('2026-11-15T10:00:02.000Z'),
          severity: 'info',
          attributes: {},
        },
      ]),
    )

    await otlp.send(config, [...records, ...log])

    expect(
      collector
        .requests()
        .map(({ path, headers }) => [path, headers['x-api-key']]),
    ).toEqual([
      ['/v1/traces', 'tempo-key'],
      ['/v1/logs', 'loki-key'],
    ])
  })

  test.each([429, 502, 503, 504])(
    'keeps the batch for the next try on %i, as the OTLP spec says',
    async (status) => {
      using collector = fakeOtlp(status)
      await expect(
        otlp.send(otlpConfigFromEnv(collector.env)!, records),
      ).rejects.toThrow(String(status))
    },
  )

  test.each([400, 401, 404, 500])(
    'drops the batch on %i, which the OTLP spec does not retry',
    async (status) => {
      using collector = fakeOtlp(status)
      await otlp.send(otlpConfigFromEnv(collector.env)!, records)
    },
  )

  test('keeps the batch when the collector cannot be reached', async () => {
    const config = otlpConfigFromEnv({
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:9',
    })!
    await expect(otlp.send(config, records)).rejects.toThrow()
  })
})
