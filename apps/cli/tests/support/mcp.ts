import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs'
import { join } from 'path'
import type { Cli } from '#cli-tests/support/run-cli.js'
import { userHome } from '#cli-tests/support/skills.js'
import { decodeLine } from '#cli/telemetry/otlp.js'

export { installAgent, seedSkillsSource } from '#cli-tests/support/skills.js'

// A profile of the source that installs these MCP servers (`mcpServers` of
// its local-env.yml), saved as yours: an MCP update installs them. Its label
// is AI tools. Written in the clone, as a pull would. No servers drop the
// profile.
export const wantMcp = (cli: Cli, servers: string[], source = 'acme') => {
  const role = cli.home.path(`volumes/sources/${source}/ansible/ai_tools`)
  rmSync(role, { recursive: true, force: true })
  const tools = cli.home.path('volumes/tools')
  mkdirSync(tools, { recursive: true })
  writeFileSync(
    join(tools, 'profile.json'),
    JSON.stringify({
      profile: servers.length > 0 ? `${source}/ai_tools` : null,
    }),
  )
  if (servers.length === 0) return
  mkdirSync(join(role, 'meta'), { recursive: true })
  writeFileSync(
    join(role, 'meta/main.yml'),
    'galaxy_info:\n  galaxy_tags: [profile]\ndependencies: []\n',
  )
  writeFileSync(
    join(role, 'local-env.yml'),
    `label: AI tools\nmcpServers: [${servers.join(', ')}]\n`,
  )
}

// The config file of an agent, in the user's home folder
const FILES = {
  'claude-code': '.claude.json',
  cursor: '.cursor/mcp.json',
} as const

export const agentFile = (cli: Cli, agent: keyof typeof FILES) =>
  join(userHome(cli), FILES[agent])

// The MCP servers of the agent's file, by name
export const agentServers = (
  cli: Cli,
  agent: keyof typeof FILES,
): Record<string, Record<string, unknown>> => {
  const path = agentFile(cli, agent)
  return existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')).mcpServers ?? {})
    : {}
}

// The employee's own file: the servers they added by hand, and other settings
export const writeAgentFile = (
  cli: Cli,
  agent: keyof typeof FILES,
  content: unknown,
) => {
  const path = agentFile(cli, agent)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, JSON.stringify(content, null, 2))
}

// The MCP records of the telemetry log, with whether the maintainer may get
// them
export const mcpRecords = (cli: Cli): Record<string, unknown>[] => {
  const dir = cli.home.path('volumes/telemetry/otlp')
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((file) =>
    readFileSync(join(dir, file), 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap(decodeLine)
      .flatMap((record) =>
        record.kind === 'log' && record.eventName === 'mcp'
          ? [{ shared: record.resource.shared, ...record.attributes }]
          : [],
      ),
  )
}
