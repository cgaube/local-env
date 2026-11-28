// The OTLP JSON lines of the telemetry log (docs/3-how-it-works/telemetry.md):
// one object for each line, as the OpenTelemetry Collector's `file` exporter
// writes them and its `otlp_json_file` receiver reads them. Built by hand: no
// OpenTelemetry SDK. A command is a span; log records are for later signals.

// Bumped, with the release notes, when the attributes change
export const SCHEMA_VERSION = 1

// Decided by local-env, never by a config file: a checkout of the repo is
// development, a release is production
export type TelemetryEnvironment = 'development' | 'production'

// What names a company's things (roles, sources, templates): in the local
// file and to the company's OpenTelemetry endpoint, never to the maintainer
export const PRIVATE_PREFIX = 'local_env.private.'

export type Attributes = Record<string, string | number | boolean>

// Where the signals of a line come from
export type Resource = {
  version: string
  environment: TelemetryEnvironment
  // The random id of this install
  installId: string
  // Darwin's version: 25.x is macOS 26
  osVersion: string
  arch: string
  // The telemetry setting, LOCAL_ENV_DISABLE_TELEMETRY and DO_NOT_TRACK allowed the maintainer to get it
  shared: boolean
}

export type SpanStatus = 'unset' | 'ok' | 'error'

export type SpanEvent = { name: string; time: number; attributes: Attributes }

// Times are epoch milliseconds
export type Span = {
  kind: 'span'
  name: string
  traceId: string
  spanId: string
  parentSpanId?: string
  start: number
  end: number
  status: SpanStatus
  attributes: Attributes
  events: SpanEvent[]
}

export type Log = {
  kind: 'log'
  eventName: string
  time: number
  severity: 'info' | 'error'
  attributes: Attributes
}

export type TelemetryRecord = Span | Log

// A record read back from the file, with its resource
export type ReadRecord = TelemetryRecord & { resource: Resource }

type OtlpValue = {
  stringValue?: string
  boolValue?: boolean
  intValue?: string
  doubleValue?: number
}
type OtlpAttribute = { key: string; value: OtlpValue }

const STATUS_CODE: Record<SpanStatus, number> = { unset: 0, ok: 1, error: 2 }
const STATUS_NAME: Record<number, SpanStatus> = {
  0: 'unset',
  1: 'ok',
  2: 'error',
}
const SEVERITY = { info: [9, 'INFO'], error: [17, 'ERROR'] } as const
// SPAN_KIND_INTERNAL: local-env's own work, not a call to a server
const SPAN_KIND_INTERNAL = 1

// Microseconds kept: a quick command lasts less than a millisecond
const nanos = (ms: number) => (BigInt(Math.round(ms * 1000)) * 1000n).toString()
// Nanoseconds, as OTLP JSON writes them: a string of digits, exact with
// BigInt. Another writer (an older or newer local-env, a collector) can give
// a number or "1.7e18": read too, a little less exact. Anything else: 0.
const millis = (value: unknown) => {
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return Number(BigInt(value) / 1000n) / 1000
  }
  const nanos = typeof value === 'number' ? value : Number(value)
  return typeof value !== 'boolean' && Number.isFinite(nanos) ? nanos / 1e6 : 0
}

// What should be an array, or [] when another version wrote something else
const list = <T>(value: T[] | undefined): T[] =>
  Array.isArray(value) ? value : []

const toValue = (value: string | number | boolean): OtlpValue => {
  if (typeof value === 'boolean') return { boolValue: value }
  if (typeof value === 'string') return { stringValue: value }
  return Number.isInteger(value)
    ? { intValue: String(value) }
    : { doubleValue: value }
}

const fromValue = (value: OtlpValue | undefined) => {
  if (!value) return undefined
  if (value.stringValue !== undefined) return value.stringValue
  if (value.boolValue !== undefined) return value.boolValue
  if (value.intValue !== undefined) return Number(value.intValue)
  if (value.doubleValue !== undefined) return value.doubleValue
  return undefined
}

const toAttributes = (attributes: Attributes): OtlpAttribute[] =>
  Object.entries(attributes).map(([key, value]) => ({
    key,
    value: toValue(value),
  }))

const fromAttributes = (list: unknown): Attributes => {
  const attributes: Attributes = {}
  if (!Array.isArray(list)) return attributes
  for (const item of list as OtlpAttribute[]) {
    const value = fromValue(item?.value)
    if (typeof item?.key === 'string' && value !== undefined) {
      attributes[item.key] = value
    }
  }
  return attributes
}

// OpenTelemetry's names: arm64 stays, x64 is amd64
const otelArch = (arch: string) => (arch === 'x64' ? 'amd64' : arch)

const resourceAttributes = (resource: Resource): Attributes => ({
  'service.name': 'local-env',
  'service.version': resource.version,
  'service.instance.id': resource.installId,
  'deployment.environment.name': resource.environment,
  'os.type': 'darwin',
  'os.version': resource.osVersion,
  'host.arch': otelArch(resource.arch),
  'local_env.schema_version': SCHEMA_VERSION,
  'local_env.telemetry.shared': resource.shared,
})

const readResource = (attributes: Attributes): Resource => ({
  version: String(attributes['service.version'] ?? ''),
  environment:
    attributes['deployment.environment.name'] === 'development'
      ? 'development'
      : 'production',
  installId: String(attributes['service.instance.id'] ?? ''),
  osVersion: String(attributes['os.version'] ?? ''),
  arch: String(attributes['host.arch'] ?? ''),
  shared: attributes['local_env.telemetry.shared'] === true,
})

// One line of the file: the records of one moment, with their resource.
// extra: attributes a sender adds to the resource (OTEL_RESOURCE_ATTRIBUTES);
// local-env's own win.
export const encodeLine = (
  resource: Resource,
  records: TelemetryRecord[],
  extra: Attributes = {},
) => {
  const otlpResource = {
    attributes: toAttributes({ ...extra, ...resourceAttributes(resource) }),
  }
  const scope = { name: 'local-env', version: resource.version }
  const spans = records.filter((record) => record.kind === 'span')
  const logs = records.filter((record) => record.kind === 'log')
  const line: Record<string, unknown> = {}
  if (spans.length > 0) {
    line.resourceSpans = [
      {
        resource: otlpResource,
        scopeSpans: [
          {
            scope,
            spans: spans.map((span) => ({
              traceId: span.traceId,
              spanId: span.spanId,
              ...(span.parentSpanId ? { parentSpanId: span.parentSpanId } : {}),
              name: span.name,
              kind: SPAN_KIND_INTERNAL,
              startTimeUnixNano: nanos(span.start),
              endTimeUnixNano: nanos(span.end),
              attributes: toAttributes(span.attributes),
              events: span.events.map((event) => ({
                timeUnixNano: nanos(event.time),
                name: event.name,
                attributes: toAttributes(event.attributes),
              })),
              status: { code: STATUS_CODE[span.status] },
            })),
          },
        ],
      },
    ]
  }
  if (logs.length > 0) {
    line.resourceLogs = [
      {
        resource: otlpResource,
        scopeLogs: [
          {
            scope,
            logRecords: logs.map((log) => {
              const [severityNumber, severityText] = SEVERITY[log.severity]
              return {
                timeUnixNano: nanos(log.time),
                observedTimeUnixNano: nanos(log.time),
                severityNumber,
                severityText,
                eventName: log.eventName,
                body: { stringValue: log.eventName },
                // event.name too: collectors older than LogRecord.event_name
                attributes: toAttributes({
                  'event.name': log.eventName,
                  ...log.attributes,
                }),
              }
            }),
          },
        ],
      },
    ]
  }
  return JSON.stringify(line)
}

type OtlpLine = {
  resourceSpans?: {
    resource?: { attributes?: unknown }
    scopeSpans?: { spans?: Record<string, unknown>[] }[]
  }[]
  resourceLogs?: {
    resource?: { attributes?: unknown }
    scopeLogs?: { logRecords?: Record<string, unknown>[] }[]
  }[]
}

// The records of one line, or [] for a line that is not OTLP JSON. Forward
// and backward compatible: unknown fields are ignored, missing ones get a
// default, and a record that cannot be read is skipped alone, so one bad
// line never blocks the log.
export const decodeLine = (line: string): ReadRecord[] => {
  let parsed: OtlpLine
  try {
    parsed = JSON.parse(line) as OtlpLine
  } catch {
    return []
  }
  if (typeof parsed !== 'object' || parsed === null) return []
  const records: ReadRecord[] = []
  const add = (record: () => TelemetryRecord, resource: Resource) => {
    try {
      records.push({ ...record(), resource })
    } catch {
      // Not readable by this version: skipped, the others go on
    }
  }

  for (const group of list(parsed.resourceSpans)) {
    const resource = readResource(fromAttributes(group?.resource?.attributes))
    for (const scope of list(group?.scopeSpans)) {
      for (const span of list(scope?.spans)) {
        add(() => {
          const status = (span.status as { code?: number } | undefined)?.code
          return {
            kind: 'span',
            name: String(span.name ?? ''),
            traceId: String(span.traceId ?? ''),
            spanId: String(span.spanId ?? ''),
            ...(span.parentSpanId
              ? { parentSpanId: String(span.parentSpanId) }
              : {}),
            start: millis(span.startTimeUnixNano),
            end: millis(span.endTimeUnixNano),
            status: STATUS_NAME[status ?? 0] ?? 'unset',
            attributes: fromAttributes(span.attributes),
            events: list(span.events as Record<string, unknown>[]).map(
              (event) => ({
                name: String(event.name ?? ''),
                time: millis(event.timeUnixNano),
                attributes: fromAttributes(event.attributes),
              }),
            ),
          }
        }, resource)
      }
    }
  }
  for (const group of list(parsed.resourceLogs)) {
    const resource = readResource(fromAttributes(group?.resource?.attributes))
    for (const scope of list(group?.scopeLogs)) {
      for (const log of list(scope?.logRecords)) {
        add(() => {
          const { 'event.name': eventName, ...attributes } = fromAttributes(
            log.attributes,
          )
          return {
            kind: 'log',
            eventName: String(log.eventName ?? eventName ?? ''),
            time: millis(log.timeUnixNano),
            severity: Number(log.severityNumber) >= 17 ? 'error' : 'info',
            attributes,
          }
        }, resource)
      }
    }
  }
  return records
}
