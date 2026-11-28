import { anonymizeRecords } from '#cli/telemetry/anonymize.js'
import type { Destination } from '#cli/telemetry/destinations/types.js'
import {
  type Attributes,
  encodeLine,
  type ReadRecord,
} from '#cli/telemetry/otlp.js'

// Any OpenTelemetry backend, OTLP over HTTP with JSON bodies: the
// maintainer's PostHog (built in, anonymized), or a company's collector,
// Datadog, Honeycomb, Grafana…, set up with OpenTelemetry's own environment
// variables, as every instrumented tool reads them: no local-env specific
// config. docs/3-how-it-works/telemetry.md.

type Headers = Record<string, string>

export type OtlpConfig = {
  tracesEndpoint: string
  // Null when only OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is set: log records
  // are not sent then (local-env writes only spans today)
  logsEndpoint: string | null
  // Each signal its own, as OpenTelemetry's variables give them: a company
  // can send spans and logs to two backends, each with its own key
  headers: { traces: Headers; logs: Headers }
  // OTEL_RESOURCE_ATTRIBUTES: what the company adds (a team, a user name)
  resource: Attributes
  // Without what names a company's things (anonymize.ts): the maintainer's
  anonymize?: boolean
  // The variable that gives the endpoint, to name it (doctor, config set
  // telemetry)
  from?: string
}

const TIMEOUT = 5000

// Throttled, or the backend is down for a while (OTLP/HTTP spec)
const RETRYABLE = new Set([429, 502, 503, 504])

// "key=value,key2=value2", values percent-encoded: the format of
// OTEL_EXPORTER_OTLP_HEADERS and OTEL_RESOURCE_ATTRIBUTES
const parsePairs = (text: string | undefined) => {
  const pairs: Record<string, string> = {}
  for (const item of (text ?? '').split(',')) {
    const at = item.indexOf('=')
    if (at <= 0) continue
    const key = item.slice(0, at).trim()
    try {
      pairs[key] = decodeURIComponent(item.slice(at + 1).trim())
    } catch {
      pairs[key] = item.slice(at + 1).trim()
    }
  }
  return pairs
}

// LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT: local-env's own, when the company
// sends it somewhere else than its other tools, or a developer's shell has
// OTEL_EXPORTER_OTLP_ENDPOINT for their own app. It wins over OpenTelemetry's
// variables, always OTLP over HTTP.
const ownBase = (env: NodeJS.ProcessEnv) =>
  env.LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT?.trim() || null

const withPath = (base: string, signal: 'TRACES' | 'LOGS') =>
  `${base.replace(/\/$/, '')}/v1/${signal.toLowerCase()}`

// OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT as it is, else
// OTEL_EXPORTER_OTLP_ENDPOINT with the signal's path
const standardEndpoint = (
  env: NodeJS.ProcessEnv,
  signal: 'TRACES' | 'LOGS',
) => {
  const own = env[`OTEL_EXPORTER_OTLP_${signal}_ENDPOINT`]?.trim()
  if (own) return own
  const base = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim()
  return base ? withPath(base, signal) : null
}

// OTEL_EXPORTER_OTLP_HEADERS, with OTEL_EXPORTER_OTLP_<SIGNAL>_HEADERS over it
const standardHeaders = (
  env: NodeJS.ProcessEnv,
  signal: 'TRACES' | 'LOGS',
) => ({
  ...parsePairs(env.OTEL_EXPORTER_OTLP_HEADERS),
  ...parsePairs(env[`OTEL_EXPORTER_OTLP_${signal}_HEADERS`]),
})

// The same headers for both signals: one server
export const both = (headers: Headers) => ({ traces: headers, logs: headers })

// OTEL_SDK_DISABLED=true: no OpenTelemetry on this Mac, so local-env sends
// nothing at all (telemetry.ts blocks the maintainer's too), unless
// local-env's own endpoint says otherwise
export const otelDisabled = (env: NodeJS.ProcessEnv = process.env) =>
  !ownBase(env) && env.OTEL_SDK_DISABLED?.trim().toLowerCase() === 'true'

// The company wants its own endpoint, even one local-env cannot use (gRPC):
// the maintainer gets nothing then
export const otelEndpointSet = (env: NodeJS.ProcessEnv = process.env) =>
  Boolean(
    ownBase(env) ||
    env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() ||
    env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT?.trim(),
  )

// Where to send, or null: no traces endpoint, OTEL_SDK_DISABLED, or gRPC,
// which local-env does not speak
export const otlpConfigFromEnv = (
  env: NodeJS.ProcessEnv = process.env,
): OtlpConfig | null => {
  const resource = parsePairs(env.OTEL_RESOURCE_ATTRIBUTES)
  const own = ownBase(env)
  if (own) {
    return {
      tracesEndpoint: withPath(own, 'TRACES'),
      logsEndpoint: withPath(own, 'LOGS'),
      // Never the standard headers: they are the credentials of another
      // endpoint
      headers: both(parsePairs(env.LOCAL_ENV_OTEL_EXPORTER_OTLP_HEADERS)),
      resource,
      from: 'LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT',
    }
  }
  if (otelDisabled(env)) return null
  const protocol =
    env.OTEL_EXPORTER_OTLP_TRACES_PROTOCOL ?? env.OTEL_EXPORTER_OTLP_PROTOCOL
  if (protocol?.trim() === 'grpc') return null
  const tracesEndpoint = standardEndpoint(env, 'TRACES')
  if (!tracesEndpoint) return null
  return {
    tracesEndpoint,
    logsEndpoint: standardEndpoint(env, 'LOGS'),
    headers: {
      traces: standardHeaders(env, 'TRACES'),
      logs: standardHeaders(env, 'LOGS'),
    },
    resource,
    from: env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT?.trim()
      ? 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT'
      : 'OTEL_EXPORTER_OTLP_ENDPOINT',
  }
}

type Groups = { resourceSpans: unknown[]; resourceLogs: unknown[] }

// The records again as OTLP: one resource for the records of each line
const toRequests = (records: ReadRecord[], extra: Attributes): Groups => {
  const byLine = new Map<string, ReadRecord[]>()
  for (const record of records) {
    const key = JSON.stringify(record.resource)
    byLine.set(key, [...(byLine.get(key) ?? []), record])
  }
  const groups: Groups = { resourceSpans: [], resourceLogs: [] }
  for (const group of byLine.values()) {
    const line = JSON.parse(encodeLine(group[0]!.resource, group, extra)) as {
      resourceSpans?: unknown[]
      resourceLogs?: unknown[]
    }
    groups.resourceSpans.push(...(line.resourceSpans ?? []))
    groups.resourceLogs.push(...(line.resourceLogs ?? []))
  }
  return groups
}

const post = async (url: string, headers: Headers, body: object) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  })
  // The retryable answers of the OTLP spec: kept for the next try. Any other
  // error is not retryable: dropped, as the OpenTelemetry SDKs do. A network
  // error throws in fetch, so it is kept too.
  if (RETRYABLE.has(response.status)) {
    throw new Error(`${url} answered ${response.status}`)
  }
}

export const otlp: Destination<OtlpConfig> = {
  type: 'otlp',
  send: async (
    { tracesEndpoint, logsEndpoint, headers, resource, anonymize },
    records,
  ) => {
    const { resourceSpans, resourceLogs } = toRequests(
      anonymize ? anonymizeRecords(records) : records,
      resource,
    )
    if (resourceSpans.length > 0) {
      await post(tracesEndpoint, headers.traces, { resourceSpans })
    }
    if (resourceLogs.length > 0 && logsEndpoint) {
      await post(logsEndpoint, headers.logs, { resourceLogs })
    }
  },
}
