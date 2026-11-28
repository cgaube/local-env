// An OTLP/HTTP receiver: what local-env posts and what it answers. `env`
// sets OpenTelemetry's standard variables, as a company would (its
// /v1/traces); `maintainerEnv` points the maintainer's PostHog at it (its
// /i/v1/traces) and clears the DO_NOT_TRACK every test gets. A command sends
// from a process of its own once it ended, so a test waits for the spans.
export type OtlpRequest = {
  path: string
  headers: Record<string, string>
  body: {
    resourceSpans?: {
      resource: {
        attributes: { key: string; value: Record<string, unknown> }[]
      }
      scopeSpans: { spans: Record<string, unknown>[] }[]
    }[]
    resourceLogs?: unknown[]
  }
}

export const fakeOtlp = (status = 200) => {
  const requests: OtlpRequest[] = []
  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      requests.push({
        path: new URL(request.url).pathname,
        headers: Object.fromEntries(request.headers),
        body: await request.json(),
      })
      return new Response('{}', { status })
    },
  })
  const url = server.url.href.replace(/\/$/, '')
  const spans = () =>
    requests.flatMap(({ body }) =>
      (body.resourceSpans ?? []).flatMap((group) =>
        group.scopeSpans.flatMap((scope) => scope.spans),
      ),
    )
  return {
    url,
    env: {
      OTEL_EXPORTER_OTLP_ENDPOINT: url,
      OTEL_EXPORTER_OTLP_HEADERS: 'x-api-key=secret%20key',
      OTEL_RESOURCE_ATTRIBUTES: 'team=platform,user.name=sam',
    },
    maintainerEnv: { LOCAL_ENV_POSTHOG_URL: url, DO_NOT_TRACK: '' },
    requests: () => requests,
    spans,
    // The spans, once there are at least `count`
    waitForSpans: async (count: number, timeoutMs = 10_000) => {
      const deadline = Date.now() + timeoutMs
      while (spans().length < count) {
        if (Date.now() > deadline) {
          throw new Error(
            `fake OTLP: ${spans().length} of ${count} spans after ${timeoutMs} ms`,
          )
        }
        await Bun.sleep(25)
      }
      return spans()
    },
    [Symbol.dispose]: () => server.stop(true),
  }
}

// An attribute of an OTLP list, as a plain value
export const attribute = (
  list: { key: string; value: Record<string, unknown> }[] | undefined,
  key: string,
) => {
  const value = list?.find((item) => item.key === key)?.value
  return value ? Object.values(value)[0] : undefined
}

type OtlpList = { key: string; value: Record<string, unknown> }[]

// An attribute of a span, as a plain value
export const spanAttribute = (
  span: Record<string, unknown> | undefined,
  key: string,
) => attribute(span?.attributes as OtlpList | undefined, key)
