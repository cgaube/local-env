import type { OwnedSkill } from '#cli/skills/state.js'
import type { SkillWanter } from '#services/dashboard/role-graph.js'

// What a skills update does, decided from what it read: the catalog, the
// skills on disk and installed.json. No I/O: skills/update.ts reads, then
// acts on the plan. docs/3-how-it-works/skills.md has the diagram.

// A skill as one listed repository offers it
export type Offer = {
  source: string
  repository: string
  // Fetched by this run. A failed fetch offers the skills of the last one,
  // which can't be installed.
  fresh: boolean
}

// A skill in ~/.agents/skills, from the skills library's list
export type DiskSkill = {
  // The source in the skills library's lock, when it tracks the skill
  lockSource: string | null
  // The agents with their own folder that have a link to it
  linkedAgents: string[]
}

export type PlanInput = {
  // By skill name: each repository that offers it, in the order of the
  // sources, then of their manifest
  offers: Map<string, Offer[]>
  // By skill name: the roles of your tools that install it
  wanted: Map<string, SkillWanter[]>
  owned: Record<string, OwnedSkill>
  disk: Map<string, DiskSkill>
  // The agents with their own folder that get the skills
  linkedAgents: string[]
  now: string
}

// The result of comparing the installed copy with the repository's
export type Changes = {
  // Different from the repository
  changed: Set<string>
  // Different, at the commit it was installed from: edited on the Mac
  edited: Set<string>
}

export type Step = { name: string; offer: Offer }

export type SkillsPlan = {
  // On disk from a listed repository, not managed yet: managed from now on
  adopt: Step[]
  // Wanted by a role of your tools, and not on disk
  install: (Step & { wantedBy: string[] })[]
  // Different from the repository: installed again
  update: (Step & { edited: boolean })[]
  // A link missing for an agent that gets the skills
  link: (Step & { agents: string[] })[]
  // Managed, and removed from disk outside local-env: no longer managed
  forget: string[]
  // Managed, and no source offers it any more: kept, until the employee
  // removes or keeps it
  noLongerOffered: string[]
  // Wanted, and a skill of that name is installed outside local-env
  clashes: { name: string; wantedBy: string[] }[]
  // Wanted, and no repository of the catalog offers it
  unknown: { name: string; wantedBy: string[] }[]
  // installed.json once the steps succeed
  owned: Record<string, OwnedSkill>
}

// owner/repo, https://github.com/owner/repo.git and git@github.com:owner/repo
// are one repository
export const sameRepository = (a: string, b: string) => {
  const normal = (repository: string) =>
    repository
      .trim()
      .toLowerCase()
      .replace(/^(?:https?:\/\/|git@)github\.com[/:]/, '')
      .replace(/\/+$/, '')
      .replace(/\.git$/, '')
  return normal(a) === normal(b)
}

// The repository a managed skill comes from: the one recorded, while it
// still offers it, else the first one that does
const ownedOffer = (offers: Offer[], owned: OwnedSkill) =>
  offers.find(
    ({ source, repository }) =>
      source === owned.source && repository === owned.repository,
  ) ?? offers[0]!

// The repository a skill on disk was installed from, when a source lists it
const lockOffer = (offers: Offer[], disk: DiskSkill) =>
  disk.lockSource
    ? offers.find(({ repository }) =>
        sameRepository(repository, disk.lockSource!),
      )
    : undefined

// The skills on disk to compare with their repository: managed or adoptable,
// from a repository fetched by this run
export const skillsToCompare = (input: Omit<PlanInput, 'now'>): Step[] => {
  const steps: Step[] = []
  for (const [name, disk] of input.disk) {
    const offers = input.offers.get(name)
    if (!offers) continue
    const owned = input.owned[name]
    const offer = owned ? ownedOffer(offers, owned) : lockOffer(offers, disk)
    if (offer?.fresh) steps.push({ name, offer })
  }
  return steps
}

// The roles that want a skill, as the output names them, each once
export const labels = (wanters: SkillWanter[]) => [
  ...new Set(wanters.map(({ label }) => label)),
]

export const planSkills = (input: PlanInput, changes: Changes): SkillsPlan => {
  const plan: SkillsPlan = {
    adopt: [],
    install: [],
    update: [],
    link: [],
    forget: [],
    noLongerOffered: [],
    clashes: [],
    unknown: [],
    owned: {},
  }

  // Up to date or installed again, and linked to every agent
  const keep = (name: string, offer: Offer, disk: DiskSkill) => {
    if (!offer.fresh) return
    if (changes.changed.has(name)) {
      plan.update.push({ name, offer, edited: changes.edited.has(name) })
      return
    }
    const missing = input.linkedAgents.filter(
      (agent) => !disk.linkedAgents.includes(agent),
    )
    if (missing.length > 0) plan.link.push({ name, offer, agents: missing })
  }

  for (const [name, owned] of Object.entries(input.owned)) {
    const offers = input.offers.get(name)
    if (!offers) {
      plan.noLongerOffered.push(name)
      plan.owned[name] = owned
      continue
    }
    const offer = ownedOffer(offers, owned)
    plan.owned[name] = {
      ...owned,
      source: offer.source,
      repository: offer.repository,
    }
    const disk = input.disk.get(name)
    if (disk) {
      keep(name, offer, disk)
      continue
    }
    const wanters = input.wanted.get(name)
    if (!wanters) {
      plan.forget.push(name)
      delete plan.owned[name]
    } else if (offer.fresh) {
      plan.install.push({ name, offer, wantedBy: labels(wanters) })
    }
  }

  for (const [name, disk] of input.disk) {
    if (input.owned[name]) continue
    const offers = input.offers.get(name)
    if (!offers) continue
    const offer = lockOffer(offers, disk)
    if (offer) {
      plan.adopt.push({ name, offer })
      plan.owned[name] = {
        source: offer.source,
        repository: offer.repository,
        installedAt: input.now,
      }
      keep(name, offer, disk)
      continue
    }
    const wanters = input.wanted.get(name)
    if (wanters) plan.clashes.push({ name, wantedBy: labels(wanters) })
  }

  for (const [name, wanters] of input.wanted) {
    if (plan.owned[name] || input.disk.has(name)) continue
    const offers = input.offers.get(name)
    if (!offers) {
      plan.unknown.push({ name, wantedBy: labels(wanters) })
      continue
    }
    // From a repository of the source of a role that wants it
    const offer =
      offers.find(({ source }) =>
        wanters.some(({ id }) => id.startsWith(`${source}/`)),
      ) ?? offers[0]!
    if (offer.fresh) {
      plan.install.push({ name, offer, wantedBy: labels(wanters) })
    }
  }

  return plan
}
