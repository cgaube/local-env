import type { SkillWanter } from '#services/dashboard/role-graph.js'
import type { McpServer } from '#services/dashboard/source-manifest.js'
import type { OwnedServer } from '#cli/mcp/state.js'

// What an update does: the decisions, with no I/O (architecture/mcp.md).
// `update.ts` reads the files and the vault, runs this, and does the steps.

// A server that a source's manifest offers
export type Offer = { source: string; server: McpServer }

// The profiles that want a server from this source: a profile takes each
// server only from the manifest of the source it names (its own, or the one
// of <source>/<name>)
export const wantersFrom = (
  wanters: SkillWanter[] | undefined,
  source: string,
) => (wanters ?? []).filter((wanter) => wanter.source === source)

// The roles that want a server, as the output names them, each once
export const labels = (wanters: SkillWanter[]) => [
  ...new Set(wanters.map(({ label }) => label)),
]

export type Chosen = {
  // By name: the offer to install
  chosen: Map<string, Offer>
  // Wanted, and no manifest of the wanting source offers it
  unknown: { name: string; by: string[] }[]
  // Two sources that offer the name and are wanted: the first one wins
  duplicates: { name: string; sources: string[] }[]
}

export const chooseOffers = (
  offers: Map<string, Offer[]>,
  wanted: Map<string, SkillWanter[]>,
): Chosen => {
  const result: Chosen = { chosen: new Map(), unknown: [], duplicates: [] }
  for (const [name, wanters] of wanted) {
    const fits = (offers.get(name) ?? []).filter(
      ({ source }) => wantersFrom(wanters, source).length > 0,
    )
    if (fits.length === 0) {
      result.unknown.push({ name, by: labels(wanters) })
      continue
    }
    result.chosen.set(name, fits[0]!)
    if (fits.length > 1) {
      result.duplicates.push({
        name,
        sources: fits.map(({ source }) => source),
      })
    }
  }
  return result
}

export type Step = { name: string; agent: string }

export type PlanInput = {
  chosen: Map<string, Offer>
  owned: Record<string, OwnedServer>
  // The agents found on the Mac, and those that get servers (not turned off)
  detected: string[]
  targets: string[]
  // By agent, then name: the hash of the entry in its file, the employee's
  // included. An agent whose file can't be read is not here.
  disk: Map<string, Map<string, string>>
  // By name, then agent: the hash of the entry local-env would write. A server
  // whose secret the vault did not give is not here.
  desired: Map<string, Map<string, string>>
  // Wanted, but not installable now (unknown, or the vault gave no secret):
  // what is installed stays as it is
  kept: Set<string>
}

export type McpPlan = {
  install: Step[]
  // The source changed the definition
  update: Step[]
  // The employee edited the entry that local-env wrote
  reset: Step[]
  // The employee had the same entry: local-env takes it over, writes nothing
  adopt: Step[]
  // Not wanted any more, or its agent is turned off
  remove: Step[]
  // Not ours any more, with nothing to remove (the entry is gone)
  forget: Step[]
  // The employee has this name with another definition: never touched
  clashes: Step[]
}

export const planMcp = (input: PlanInput): McpPlan => {
  const plan: McpPlan = {
    install: [],
    update: [],
    reset: [],
    adopt: [],
    remove: [],
    forget: [],
    clashes: [],
  }
  const { chosen, owned, targets, disk, desired } = input

  for (const [name, { source }] of chosen) {
    if (input.kept.has(name)) continue
    for (const agent of targets) {
      const onDisk = disk.get(agent)
      const want = desired.get(name)?.get(agent)
      if (!onDisk || !want) continue
      const step = { name, agent }
      const ours = owned[name]?.source === source ? owned[name] : undefined
      const mine = ours?.agents[agent]
      const there = onDisk.get(name)
      if (there === undefined) {
        plan.install.push(step)
      } else if (mine === undefined) {
        // Not ours: the same entry is taken over, another one is left alone
        if (there === want) plan.adopt.push(step)
        else plan.clashes.push(step)
      } else if (there !== mine) {
        plan.reset.push(step)
      } else if (want !== mine) {
        plan.update.push(step)
      }
    }
  }

  // What local-env wrote and nobody wants now, or an agent turned off
  const target = new Set(input.targets)
  for (const [name, server] of Object.entries(owned)) {
    for (const agent of Object.keys(server.agents)) {
      const stillWanted = chosen.has(name) && target.has(agent)
      // An unknown or skipped server stays as it is: nothing says to remove it
      if (stillWanted || input.kept.has(name)) continue
      if (!input.detected.includes(agent)) {
        plan.forget.push({ name, agent })
        continue
      }
      const onDisk = disk.get(agent)
      if (!onDisk) continue
      plan[onDisk.has(name) ? 'remove' : 'forget'].push({ name, agent })
    }
  }
  return plan
}
