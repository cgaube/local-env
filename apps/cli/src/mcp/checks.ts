import { listedServers, wantedServersWithPicks } from '#cli/mcp/catalog.js'
import { agentName, detectAgents } from '#cli/mcp/library.js'
import { labels } from '#cli/mcp/plan.js'
import { readAgentsOff, readInstalled, readStatus } from '#cli/mcp/state.js'

export type McpCheck = { level: 'pass' | 'warn'; message: string }

const UPDATE = '`local-env mcp update`'

// For `local-env doctor`, from the files of the last MCP update and the agents
// found on the Mac: no network. Empty when no source offers servers and none
// is managed.
export const checkMcp = async (): Promise<McpCheck[]> => {
  const offers = listedServers()
  const installed = readInstalled()
  if (offers.size === 0 && Object.keys(installed).length === 0) return []
  const wanted = wantedServersWithPicks()
  const status = readStatus()
  const results: McpCheck[] = []

  for (const { name, agent } of status.clashes) {
    results.push({
      level: 'warn',
      message: `${name} in ${agentName(agent)}: an entry with this name is already there, with another definition, so local-env leaves it. Rename or remove yours, then run ${UPDATE}.`,
    })
  }
  for (const { name, reason } of status.skipped) {
    results.push({
      level: 'warn',
      message: `${name} is not installed: ${reason}`,
    })
  }
  for (const name of status.unknown) {
    results.push({
      level: 'warn',
      message: `${labels(wanted.get(name) ?? []).join(', ')} installs ${name}, but the manifest of its source lists no MCP server with that name.`,
    })
  }
  for (const { name, sources } of status.duplicates) {
    results.push({
      level: 'warn',
      message: `${name} is offered by ${sources.join(' and ')}: only ${sources[0]}'s is installed.`,
    })
  }

  const detected = await detectAgents()
  const off = new Set(readAgentsOff())
  const notYet = [...wanted.keys()].filter(
    (name) =>
      offers.has(name) &&
      !status.skipped.some((skipped) => skipped.name === name) &&
      !installed[name],
  )
  if (notYet.length > 0) {
    const reachable = detected.filter((agent) => !off.has(agent))
    results.push({
      level: 'warn',
      message:
        reachable.length === 0
          ? `${notYet.length} MCP server${notYet.length === 1 ? ' waits' : 's wait'} for an agent: install one, then run ${UPDATE}.`
          : `${notYet.join(', ')} ${notYet.length === 1 ? 'is' : 'are'} not installed. Run ${UPDATE}.`,
    })
  }
  if (results.length === 0) {
    const count = Object.keys(installed).length
    results.push({
      level: 'pass',
      message: `${count} MCP server${count === 1 ? '' : 's'} managed, for ${detected.length} agent${detected.length === 1 ? '' : 's'}`,
    })
  }
  return results
}
