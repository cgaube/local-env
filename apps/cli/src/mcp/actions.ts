import {
  MCP_ACTIONS,
  type McpAction,
  type McpActionResult,
} from '#services/dashboard/agent-protocol.js'
import { listedServers } from '#cli/mcp/catalog.js'
import {
  agentName,
  deleteServer,
  detectAgents,
  type McpAgent,
  readEntries,
} from '#cli/mcp/library.js'
import {
  McpBusyError,
  readAgentsOff,
  readInstalled,
  readPicked,
  withMcpLock,
  writeAgentsOff,
  writeInstalled,
  writePicked,
} from '#cli/mcp/state.js'
import { type McpEvent, recordMcpEvents } from '#cli/mcp/telemetry.js'
import { flushInBackground } from '#cli/telemetry/telemetry.js'

// The MCP page's actions, which the dashboard agent runs on the Mac
// (architecture/mcp.md). The input names a server of a manifest, or a
// detected agent: nothing else is accepted. A pick changes nothing in the
// agents' files: `local-env install` (or `mcp update`) applies it.

// Input the page can't send: a 400
export class McpInputError extends Error {
  override name = 'McpInputError'
}

const text = (value: unknown) => typeof value === 'string' && value !== ''

// The action from the request's JSON body, or a McpInputError
export const parseMcpAction = (action: string, body: unknown): McpAction => {
  if (!MCP_ACTIONS.includes(action as McpAction['action'])) {
    throw new McpInputError(`No action ${action}`)
  }
  const input = (body ?? {}) as Record<string, unknown>
  switch (action) {
    case 'pick':
      if (
        text(input.name) &&
        text(input.source) &&
        typeof input.on === 'boolean'
      ) {
        return {
          action,
          name: input.name as string,
          source: input.source as string,
          on: input.on,
        }
      }
      break
    case 'agent':
      if (text(input.agent) && typeof input.on === 'boolean') {
        return { action, agent: input.agent as string, on: input.on }
      }
      break
  }
  throw new McpInputError(`Not a valid ${action} request`)
}

const failure = (code: string, message: string): McpActionResult => ({
  ok: false,
  error: { code, message },
})

// Picks or unpicks a server that a manifest offers: the next install writes
// or removes it. Nothing changes in the agents' files now.
const pick = (name: string, source: string, on: boolean): McpActionResult => {
  const offered = (listedServers().get(name) ?? []).some(
    (offer) => offer.source === source,
  )
  if (!offered) throw new McpInputError(`${source} offers no server ${name}`)
  const id = `${source}/${name}`
  const others = readPicked().filter((picked) => picked !== id)
  writePicked(on ? [...others, id] : others)
  return {
    ok: true,
    message: on
      ? `Picked ${name}: the next install writes it into your agents`
      : `Unpicked ${name}: the next install removes it`,
  }
}

// Off: the servers that local-env wrote in the agent's file go, at once
// (that needs no secret). On: the next install writes them, since reading a
// secret may need a login, which the agent can't ask for.
const setAgent = async (id: string, on: boolean): Promise<McpActionResult> => {
  const detected = await detectAgents()
  if (!detected.includes(id as McpAgent)) {
    throw new McpInputError(`No agent ${id} on this Mac`)
  }
  const off = readAgentsOff().filter((agent) => agent !== id)
  writeAgentsOff(on ? off : [...off, id])
  const name = agentName(id)
  if (on) {
    return {
      ok: true,
      message: `${name} turned on: the next install writes its servers`,
    }
  }

  const owned = readInstalled()
  const events: McpEvent[] = []
  let removed = 0
  const present = await readEntries(id as McpAgent).catch(() => null)
  for (const [server, entry] of Object.entries(owned)) {
    if (entry.agents[id] === undefined) continue
    if (present?.has(server)) {
      deleteServer(id as McpAgent, server)
      removed += 1
      events.push({
        action: 'remove',
        server,
        agent: id,
        source: entry.source,
        error: null,
      })
    }
    delete entry.agents[id]
    if (Object.keys(entry.agents).length === 0) delete owned[server]
  }
  writeInstalled(owned)
  recordMcpEvents(events)
  return {
    ok: true,
    message: `${name} turned off${removed > 0 ? `: ${removed} server${removed === 1 ? '' : 's'} removed` : ''}`,
  }
}

// Runs one action under the MCP lock. A McpInputError goes up: the agent
// answers 400.
export const runMcpAction = async (
  action: McpAction,
): Promise<McpActionResult> => {
  try {
    const result = await withMcpLock(() => {
      switch (action.action) {
        case 'pick':
          return Promise.resolve(pick(action.name, action.source, action.on))
        case 'agent':
          return setAgent(action.agent, action.on)
      }
    })
    flushInBackground()
    return result
  } catch (error) {
    if (error instanceof McpInputError) throw error
    if (error instanceof McpBusyError) return failure('BUSY', error.message)
    return failure(
      'ERROR',
      error instanceof Error ? error.message : String(error),
    )
  }
}
