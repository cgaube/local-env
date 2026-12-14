import { writeRecords } from '#cli/telemetry/telemetry.js'
import { PRIVATE_PREFIX, type TelemetryRecord } from '#cli/telemetry/otlp.js'

// What local-env did to an MCP server, for the company: it learns which
// servers are installed, updated and removed. Never for the maintainer, who
// gets only the count of `local-env mcp update` runs: each line says it is
// not shared (architecture/telemetry.md).
export type McpEvent = {
  action: 'install' | 'update' | 'reset' | 'remove'
  server: string
  agent: string
  source: string
  // What failed, when it did
  error: string | null
}

export const mcpRecord = (
  event: McpEvent,
  // The page's action, through the dashboard agent
  fromDashboard = Boolean(process.env.LOCAL_ENV_FROM_DASHBOARD),
): TelemetryRecord => ({
  kind: 'log',
  eventName: 'mcp',
  time: Date.now(),
  severity: event.error ? 'error' : 'info',
  attributes: {
    'local_env.source': 'cli',
    'local_env.mcp.action': event.action,
    'local_env.mcp.agent': event.agent,
    'local_env.outcome': event.error ? 'failure' : 'success',
    'local_env.from_dashboard': fromDashboard,
    [`${PRIVATE_PREFIX}mcp`]: event.server,
    [`${PRIVATE_PREFIX}source`]: event.source,
  },
})

export const recordMcpEvents = (events: McpEvent[], fromDashboard?: boolean) =>
  writeRecords(
    events.map((event) => mcpRecord(event, fromDashboard)),
    undefined,
    false,
  )
