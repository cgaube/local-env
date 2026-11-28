import {
  both,
  otlp,
  otlpConfigFromEnv,
} from '#cli/telemetry/destinations/otlp.js'
import {
  configure,
  type ConfiguredDestination,
} from '#cli/telemetry/destinations/types.js'

// Where this install sends its signals, always over OTLP (otlp.ts): the
// PostHog project of local-env's maintainer, built in, or, when
// OpenTelemetry's standard variables give one (OTEL_EXPORTER_OTLP_ENDPOINT),
// the company's endpoint instead. A company may also collect the telemetry
// log itself (docs/3-how-it-works/telemetry.md).

// A project token can only send: it is public by design
const MAINTAINER_TOKEN = 'phc_y9XdQxDEGnn5Bfwzbrz4meyGrtSDnogCQiRYeYw5KUke'
const MAINTAINER_HOST = 'https://us.i.posthog.com'

// The company's, from OTEL_EXPORTER_OTLP_*
export const companyDestination = (): ConfiguredDestination | null => {
  const config = otlpConfigFromEnv()
  return config
    ? configure(
        'otlp',
        `OpenTelemetry (${config.tracesEndpoint})`,
        otlp,
        config,
        'all',
      )
    : null
}

// PostHog's OTLP endpoints (Tracing, Logs)
const maintainerDestination = (): ConfiguredDestination => {
  // Tests point it at a fake
  const host = (process.env.LOCAL_ENV_POSTHOG_URL ?? MAINTAINER_HOST).replace(
    /\/$/,
    '',
  )
  return configure('local-env', 'local-env maintainer (PostHog)', otlp, {
    tracesEndpoint: `${host}/i/v1/traces`,
    logsEndpoint: `${host}/i/v1/logs`,
    headers: both({ Authorization: `Bearer ${MAINTAINER_TOKEN}` }),
    resource: {},
    anonymize: true,
  })
}

// Both: the maintainer's sends nothing while a company endpoint is set (the
// `company-endpoint` block of telemetry.ts)
export const configuredDestinations = (): ConfiguredDestination[] => {
  const company = companyDestination()
  return [maintainerDestination(), ...(company ? [company] : [])]
}
