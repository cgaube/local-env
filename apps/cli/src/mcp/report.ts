import type {
  McpAgentRow,
  McpReport,
  McpServerRow,
  McpServerState,
} from '#services/dashboard/agent-protocol.js'
import {
  listedServers,
  PICKED,
  wantedServersWithPicks,
} from '#cli/mcp/catalog.js'
import { agentName, detectAgents } from '#cli/mcp/library.js'
import { chooseOffers, labels } from '#cli/mcp/plan.js'
import {
  readAgentsOff,
  readInstalled,
  readPicked,
  readStatus,
} from '#cli/mcp/state.js'

// The agents that read their file again only on a command: the page says so
const RELOAD = new Set(['pi', 'hermes', 'fx', 'openclaw'])

// The report for the dashboard (architecture/mcp.md), from the files of the
// last MCP update and the agents found on the Mac: no network, no secret.
export const buildMcpReport = async (): Promise<McpReport> => {
  const offers = listedServers()
  const wanted = wantedServersWithPicks()
  const { chosen, unknown, duplicates } = chooseOffers(offers, wanted)
  const owned = readInstalled()
  const status = readStatus()
  const picked = new Set(readPicked())
  const off = new Set(readAgentsOff())
  const detected = await detectAgents()

  const skipped = new Map(status.skipped.map((s) => [s.name, s.reason]))
  const clashes = new Map<string, string[]>()
  for (const { name, agent } of status.clashes) {
    clashes.set(name, [...(clashes.get(name) ?? []), agent])
  }
  const loser = new Set(
    duplicates.flatMap(({ name, sources }) =>
      sources.slice(1).map((source) => `${source}/${name}`),
    ),
  )

  const agents: McpAgentRow[] = detected.map((id) => {
    const on = !off.has(id)
    let written = 0
    let missing = 0
    for (const server of Object.values(owned)) {
      if (server.agents[id] !== undefined) written += 1
    }
    if (on) {
      for (const name of chosen.keys()) {
        if (skipped.has(name)) continue
        if (clashes.get(name)?.includes(id)) continue
        if (owned[name]?.agents[id] === undefined) missing += 1
      }
    }
    return {
      id,
      name: agentName(id),
      on,
      written,
      missing,
      reload: RELOAD.has(id),
    }
  })

  const servers: McpServerRow[] = []
  for (const [name, list] of offers) {
    for (const { source, server } of list) {
      const ours = owned[name]?.source === source ? owned[name] : undefined
      const writtenFor = ours
        ? Object.keys(ours.agents).filter((id) =>
            detected.includes(id as never),
          )
        : []
      const isChosen = chosen.get(name)?.source === source
      let state: McpServerState = 'available'
      let reason: string | null = null
      if (loser.has(`${source}/${name}`)) {
        state = 'duplicate'
        reason = `${chosen.get(name)?.source} offers a server with this name: its server is installed`
      } else if (writtenFor.length > 0) {
        state = 'installed'
      } else if (isChosen && clashes.has(name)) {
        state = 'clash'
        reason = `An entry with this name is already in ${clashes
          .get(name)!
          .map(agentName)
          .join(', ')}, with another definition`
      } else if (isChosen && skipped.has(name)) {
        state = 'skipped'
        reason = skipped.get(name)!
      }
      const wanters = (isChosen ? wanted.get(name) : undefined) ?? []
      servers.push({
        name,
        description: server.description,
        source,
        kind: server.url !== null ? 'remote' : 'local',
        target:
          server.url ??
          [server.command, ...server.args].filter(Boolean).join(' '),
        login: server.login,
        state,
        reason,
        picked: picked.has(`${source}/${name}`),
        wantedBy: labels(wanters.filter(({ id }) => id !== PICKED)),
        agents: writtenFor.map(agentName),
        installedAt: ours?.installedAt ?? null,
      })
    }
  }
  servers.sort(
    (a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source),
  )

  return {
    agents,
    servers,
    waiting:
      detected.length === 0
        ? [...chosen.keys()].filter((name) => !skipped.has(name)).length
        : 0,
    unknown: unknown.map(({ name }) => ({
      name,
      wantedBy: labels(wanted.get(name) ?? []),
    })),
  }
}

// While an action or `mcp update` runs, the last report again: the files
// are half done then. The removal of the lock is a change of volumes/mcp,
// which brings a fresh report.
export const steadyMcpReport = (
  build: () => Promise<McpReport>,
  locked: () => Promise<boolean>,
): (() => Promise<McpReport>) => {
  let last: McpReport | undefined
  return async () => {
    if (last && (await locked())) return last
    last = await build()
    return last
  }
}
