import {
  decodeLine,
  encodeLine,
  type Resource,
  type TelemetryRecord,
} from '#cli/telemetry/otlp.js'

const resource: Resource = {
  version: '1.2.3',
  environment: 'production',
  installId: 'install-1',
  osVersion: '25.1.0',
  arch: 'x64',
  shared: true,
}

const span: TelemetryRecord = {
  kind: 'span',
  name: 'command',
  traceId: '0af7651916cd43dd8448eb211c80319c',
  spanId: 'b7ad6b7169203331',
  start: 1_763_200_000_000,
  end: 1_763_200_001_500,
  status: 'error',
  attributes: {
    'local_env.command': 'sources add',
    'process.exit.code': 1,
    'local_env.from_dashboard': false,
    ratio: 0.5,
  },
  events: [
    {
      name: 'exception',
      time: 1_763_200_001_500,
      attributes: { 'exception.type': 'Error', 'exception.message': 'nope' },
    },
  ],
}

const log: TelemetryRecord = {
  kind: 'log',
  eventName: 'page_view',
  time: 1_763_200_002_000,
  severity: 'info',
  attributes: { 'url.path': '/tools' },
}

describe('otlp', () => {
  test("writes OTLP JSON as the Collector's file exporter does", () => {
    const line = JSON.parse(encodeLine(resource, [span, log]))

    const [spans] = line.resourceSpans
    expect(spans.resource.attributes).toEqual(
      expect.arrayContaining([
        { key: 'service.name', value: { stringValue: 'local-env' } },
        { key: 'service.version', value: { stringValue: '1.2.3' } },
        { key: 'host.arch', value: { stringValue: 'amd64' } },
        { key: 'local_env.schema_version', value: { intValue: '1' } },
        { key: 'local_env.telemetry.shared', value: { boolValue: true } },
      ]),
    )
    expect(spans.scopeSpans[0].spans[0]).toMatchObject({
      traceId: span.traceId,
      spanId: span.spanId,
      name: 'command',
      startTimeUnixNano: '1763200000000000000',
      endTimeUnixNano: '1763200001500000000',
      status: { code: 2 },
      attributes: expect.arrayContaining([
        { key: 'process.exit.code', value: { intValue: '1' } },
        { key: 'ratio', value: { doubleValue: 0.5 } },
      ]),
      events: [expect.objectContaining({ name: 'exception' })],
    })
    expect(line.resourceLogs[0].scopeLogs[0].logRecords[0]).toMatchObject({
      eventName: 'page_view',
      severityText: 'INFO',
      attributes: expect.arrayContaining([
        { key: 'event.name', value: { stringValue: 'page_view' } },
      ]),
    })
  })

  test('reads back what it wrote, with the same ids each time', () => {
    const line = encodeLine(resource, [span, log])

    const records = decodeLine(line)

    expect(records).toEqual([
      {
        ...span,
        resource: { ...resource, arch: 'amd64' },
      },
      {
        ...log,
        resource: { ...resource, arch: 'amd64' },
      },
    ])
  })

  test('reads nothing from a line that is not OTLP JSON', () => {
    expect(decodeLine('{"resourceSp')).toEqual([])
    expect(decodeLine('{}')).toEqual([])
  })

  test('reads timestamps that another writer gave as a number or an exponent', () => {
    const [asNumber] = decodeLine(
      '{"resourceSpans":[{"resource":{"attributes":[]},"scopeSpans":[{"spans":[{"name":"command","startTimeUnixNano":1700000000000000000,"endTimeUnixNano":1700000000000000000,"newField":{"x":1}}]}]}]}',
    )
    const [asExponent] = decodeLine(
      '{"resourceSpans":[{"resource":{"attributes":[]},"scopeSpans":[{"spans":[{"name":"command","startTimeUnixNano":"1.7e18","endTimeUnixNano":"1.7e18"}]}]}]}',
    )

    expect(asNumber).toMatchObject({ start: 1_700_000_000_000 })
    expect(asExponent).toMatchObject({ start: 1_700_000_000_000 })
  })

  test('skips what another version wrote in another shape, and keeps the rest', () => {
    expect(decodeLine('{"resourceSpans":{}}')).toEqual([])
    expect(decodeLine('null')).toEqual([])
    expect(decodeLine('[1]')).toEqual([])

    const records = decodeLine(
      '{"resourceSpans":[{"resource":{"attributes":[]},"scopeSpans":[{"spans":[null,{"name":"command","startTimeUnixNano":"1","endTimeUnixNano":"2"}]}]}]}',
    )

    expect(
      records.map((record) => record.kind === 'span' && record.name),
    ).toEqual(['command'])
  })
})
