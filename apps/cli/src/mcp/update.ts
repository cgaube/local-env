import type { McpServerConfig } from 'add-mcp'
import { logger } from '#cli/utils/logger.js'
import { fillMcpSecrets } from '#services/dashboard/source-manifest.js'
import { listedServers, wantedServersWithPicks } from '#cli/mcp/catalog.js'
import {
  agentName,
  deleteServer,
  detectAgents,
  digest,
  entryFor,
  type McpAgent,
  readEntries,
  toConfig,
  writeServer,
} from '#cli/mcp/library.js'
import { chooseOffers, labels, planMcp, type Step } from '#cli/mcp/plan.js'
import { readServerSecrets } from '#cli/mcp/secrets.js'
import {
  EMPTY_STATUS,
  type McpStatus,
  type OwnedServer,
  readAgentsOff,
  readInstalled,
  readStatus,
  withMcpLock,
  writeInstalled,
  writeStatus,
} from '#cli/mcp/state.js'
import { type McpEvent, recordMcpEvents } from '#cli/mcp/telemetry.js'

export type McpUpdateResult = {
  // The lines for the summary of the command that ran the update
  summary: string[]
  // The steps that could not be done, as `name (agent)`
  failed: string[]
}

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

const agentList = (agents: string[]) => agents.map(agentName).join(', ')

// "github in Claude Code, Cursor" for each server of the steps
const describe = (steps: Step[]) => {
  const byName = new Map<string, string[]>()
  for (const { name, agent } of steps) {
    byName.set(name, [...(byName.get(name) ?? []), agent])
  }
  return [...byName].map(([name, agents]) => `${name} in ${agentList(agents)}`)
}

// The MCP update (architecture/mcp.md): writes the servers of your profile and
// the ones you picked into the config file of each agent found on the Mac,
// updates those whose definition the source changed, writes again those the
// employee edited, and removes those that nothing wants now, or whose agent is
// turned off. An entry of the employee with the same name is never changed.
// A failure is reported, never thrown: the commands that end with this step
// go on. Without servers (none offered, none managed), it prints nothing when
// `silentWithout`.
export const runMcpUpdate = async ({
  silentWithout = false,
}: { silentWithout?: boolean } = {}): Promise<McpUpdateResult> => {
  const offers = listedServers()
  const wanted = wantedServersWithPicks()
  if (offers.size === 0 && Object.keys(readInstalled()).length === 0) {
    if (!silentWithout) {
      logger.group('MCP servers')
      logger.info('No source offers MCP servers')
    }
    return { summary: [], failed: [] }
  }
  logger.group('MCP servers')

  return withMcpLock(async () => {
    const { chosen, unknown, duplicates } = chooseOffers(offers, wanted)
    const status: McpStatus = {
      ...EMPTY_STATUS,
      unknown: unknown.map(({ name }) => name),
      duplicates,
    }
    for (const { name, by } of unknown) {
      logger.warn(
        `${labels(wanted.get(name) ?? []).join(', ') || by.join(', ')} installs ${name}, but the manifest of its source lists no MCP server with that name.`,
      )
    }
    for (const { name, sources } of duplicates) {
      logger.warn(
        `${name} is offered by ${sources.join(' and ')}: only ${sources[0]}'s is installed. Ask the author of the other source to rename it.`,
      )
    }

    const detected = await detectAgents()
    if (detected.length === 0) {
      status.waiting = chosen.size
      writeStatus(status)
      if (chosen.size === 0) {
        logger.success('MCP servers up to date')
        return { summary: [], failed: [] }
      }
      const line = `no agent found yet, ${chosen.size} server${chosen.size === 1 ? '' : 's'} waiting. Install an agent, then run local-env mcp update.`
      logger.info(`MCP servers: ${line}`)
      return { summary: [`MCP: ${line}`], failed: [] }
    }
    const off = new Set(readAgentsOff())
    const targets = detected.filter((agent) => !off.has(agent))

    // What each agent's file holds now. A file that can't be read is left alone.
    const disk = new Map<string, Map<string, string>>()
    for (const agent of detected) {
      try {
        disk.set(agent, await readEntries(agent))
      } catch (error) {
        logger.warn(
          `${agentName(agent)}: could not read its MCP servers, so local-env leaves them: ${reason(error)}`,
        )
      }
    }

    const secrets =
      targets.length > 0
        ? await readServerSecrets(chosen)
        : { values: new Map(), skipped: new Map<string, string>() }
    for (const [name, why] of secrets.skipped) {
      status.skipped.push({ name, reason: why.split('\n')[0]! })
      logger.warn(`${name} is not installed: ${why}`)
    }

    // What would be written for each server and agent
    const configs = new Map<string, McpServerConfig>()
    const desired = new Map<string, Map<string, string>>()
    for (const [name, { server }] of chosen) {
      if (secrets.skipped.has(name)) continue
      const config = toConfig(
        fillMcpSecrets(server, secrets.values.get(name) ?? {}),
      )
      configs.set(name, config)
      desired.set(
        name,
        new Map(
          targets.map((agent) => [
            agent,
            digest(entryFor(agent as McpAgent, name, config)),
          ]),
        ),
      )
    }

    const owned = readInstalled()
    const plan = planMcp({
      chosen,
      owned,
      detected,
      targets,
      disk,
      desired,
      kept: new Set([...secrets.skipped.keys(), ...unknown.map((u) => u.name)]),
    })
    status.clashes = plan.clashes
    for (const { name, agent } of plan.clashes) {
      logger.warn(
        `${name} in ${agentName(agent)}: an entry with this name is already there, with another definition. local-env leaves it. Rename or remove yours, then run local-env mcp update.`,
      )
    }

    const events: McpEvent[] = []
    const failed: string[] = []
    const sourceOf = (name: string) =>
      chosen.get(name)?.source ?? owned[name]?.source ?? ''
    const own = (name: string) => {
      const source = chosen.get(name)!.source
      if (owned[name]?.source !== source) {
        owned[name] = {
          source,
          installedAt: new Date().toISOString(),
          agents: {},
        }
      }
      return owned[name]!
    }
    const done: Record<'install' | 'update' | 'reset' | 'remove', Step[]> = {
      install: [],
      update: [],
      reset: [],
      remove: [],
    }
    const write = (action: 'install' | 'update' | 'reset', steps: Step[]) => {
      for (const step of steps) {
        const { name, agent } = step
        const event = { action, server: name, agent, source: sourceOf(name) }
        try {
          writeServer(agent as McpAgent, name, configs.get(name)!)
          own(name).agents[agent] = desired.get(name)!.get(agent)!
          done[action].push(step)
          events.push({ ...event, error: null })
        } catch (error) {
          failed.push(`${name} (${agentName(agent)})`)
          logger.warn(`${name} in ${agentName(agent)}: ${reason(error)}`)
          events.push({ ...event, error: 'ERROR' })
        }
      }
    }
    write('install', plan.install)
    write('update', plan.update)
    write('reset', plan.reset)
    for (const { name, agent } of plan.adopt) {
      own(name).agents[agent] = desired.get(name)!.get(agent)!
    }
    for (const step of plan.remove) {
      const { name, agent } = step
      const event = {
        action: 'remove' as const,
        server: name,
        agent,
        source: sourceOf(name),
      }
      try {
        deleteServer(agent as McpAgent, name)
        delete owned[name]?.agents[agent]
        done.remove.push(step)
        events.push({ ...event, error: null })
      } catch (error) {
        failed.push(`${name} (${agentName(agent)})`)
        logger.warn(`${name} in ${agentName(agent)}: ${reason(error)}`)
        events.push({ ...event, error: 'ERROR' })
      }
    }
    for (const { name, agent } of plan.forget) delete owned[name]?.agents[agent]
    for (const [name, server] of Object.entries(owned)) {
      if (Object.keys(server.agents).length === 0) delete owned[name]
    }
    // What was just written, or found the same, is of this definition
    for (const [name, { server, source }] of chosen) {
      const ours = owned[name]
      const written = !failed.some((step) => step.startsWith(`${name} (`))
      if (ours?.source === source && desired.has(name) && written) {
        ours.definition = digest(server)
      }
    }
    writeInstalled(owned as Record<string, OwnedServer>)
    writeStatus(status)
    recordMcpEvents(events)

    const summary = [
      ...(done.install.length > 0
        ? [`MCP: installed ${describe(done.install).join('; ')}`]
        : []),
      ...(done.update.length > 0
        ? [`MCP: updated ${describe(done.update).join('; ')}`]
        : []),
      ...(done.reset.length > 0
        ? [
            `MCP: wrote again, edited by hand: ${describe(done.reset).join('; ')}`,
          ]
        : []),
      ...(done.remove.length > 0
        ? [`MCP: removed ${describe(done.remove).join('; ')}`]
        : []),
    ]
    for (const line of summary) logger.success(line.replace(/^MCP: /, ''))
    if (summary.length === 0 && failed.length === 0) {
      logger.success('MCP servers up to date')
    }
    return { summary, failed }
  })
}

// The MCP update as the last step of another command (install, sources sync,
// sources add, onboard): it never fails the command. Returns the
// lines for its summary.
export const runMcpStep = async (): Promise<string[]> => {
  try {
    return (await runMcpUpdate({ silentWithout: true })).summary
  } catch (error) {
    logger.warn(`MCP servers not updated: ${reason(error)}`)
    return ['MCP: not updated (see above)']
  }
}

// What an MCP update would change, for `update`: compares the sources'
// definitions with those last written, without the vault and without writing.
// A rotated secret or a hand edit is not seen.
export const pendingMcp = async (): Promise<string[]> => {
  const { chosen } = chooseOffers(listedServers(), wantedServersWithPicks())
  const owned = readInstalled()
  const off = new Set(readAgentsOff())
  if ((await detectAgents()).every((agent) => off.has(agent))) return []
  // A name you already have another entry for is never written
  const clashes = new Set(readStatus().clashes.map(({ name }) => name))
  const install = [...chosen.keys()].filter(
    (name) => !owned[name] && !clashes.has(name),
  )
  const changed = [...chosen].flatMap(([name, { server }]) => {
    const before = owned[name]?.definition
    return before && before !== digest(server) ? [name] : []
  })
  const remove = Object.keys(owned).filter((name) => !chosen.has(name))
  return [
    ...(install.length ? [`to install: ${install.join(', ')}`] : []),
    ...(changed.length ? [`changed: ${changed.join(', ')}`] : []),
    ...(remove.length ? [`to remove: ${remove.join(', ')}`] : []),
  ]
}
