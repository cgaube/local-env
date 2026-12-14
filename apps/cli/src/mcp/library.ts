// The only module that uses the add-mcp library
// (https://github.com/neon-solutions/add-mcp), bundled in the binary: no Node,
// no download. Every call is global (user scope): the config file of the
// agent in the home folder. add-mcp edits only the entry of the server and
// keeps the rest of the file. architecture/mcp.md explains why.
import { createHash } from 'crypto'
import {
  agents,
  detectGlobalAgents,
  listInstalledServers,
  removeServer,
  upsertServer,
  type AgentType,
  type McpServerConfig,
} from 'add-mcp'
import type { McpServer } from '#services/dashboard/source-manifest.js'

export type McpAgent = AgentType

export class McpError extends Error {}

// The server as add-mcp writes it, with no empty field
export const toConfig = (server: McpServer): McpServerConfig => ({
  ...(server.url !== null && { type: server.transport!, url: server.url }),
  ...(Object.keys(server.headers).length > 0 && { headers: server.headers }),
  ...(server.command !== null && { command: server.command }),
  ...(server.args.length > 0 && { args: server.args }),
  ...(Object.keys(server.env).length > 0 && { env: server.env }),
})

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : typeof value === 'object' && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, inner]) => [key, sorted(inner)]),
        )
      : value

// An entry as a hash: the same entry gives the same hash in any key order
export const digest = (entry: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(sorted(entry)))
    .digest('hex')

// The entry that add-mcp writes for this agent: how the agent's file holds
// the server
export const entryFor = (
  agent: McpAgent,
  name: string,
  config: McpServerConfig,
) => agents[agent].transformConfig(name, config)

export const agentName = (agent: string) =>
  agents[agent as McpAgent]?.displayName ?? agent

// The agents found on the Mac
export const detectAgents = (): Promise<McpAgent[]> => detectGlobalAgents()

// The entries of an agent's file, by server name, as hashes: the ones of the
// employee too. Throws when the file can't be read.
export const readEntries = async (
  agent: McpAgent,
): Promise<Map<string, string>> => {
  const [found] = await listInstalledServers({ global: true, agents: [agent] })
  if (found?.error) throw new McpError(found.error)
  return new Map(
    (found?.servers ?? []).map(({ serverName, config }) => [
      serverName,
      digest(config),
    ]),
  )
}

export const writeServer = (
  agent: McpAgent,
  name: string,
  config: McpServerConfig,
) => {
  const result = upsertServer(agent, name, config)
  if (!result.success) throw new McpError(result.error ?? 'could not write')
}

export const deleteServer = (agent: McpAgent, name: string) => {
  const result = removeServer(agent, name)
  if (!result.success) throw new McpError(result.error ?? 'could not remove')
}
