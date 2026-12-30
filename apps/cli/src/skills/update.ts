import { existsSync, lstatSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { skillAgents } from '#cli/skills/agents.js'
import {
  type Checked,
  checkRepositories,
  disposeAll,
  type Fetched,
  fetchRepositories,
  type ListedRepository,
  listedRepositories,
  wantedSkillsWithPicks,
} from '#cli/skills/catalog.js'
import {
  installGlobally,
  listInstalledSkills,
  removeGlobally,
  SHARED_AGENT,
  sharedSkillPath,
  stageSkills,
} from '#cli/skills/library.js'
import {
  type Changes,
  type DiskSkill,
  type Offer,
  type PlanInput,
  planSkills,
  type SkillsPlan,
  skillsToCompare,
  type Step,
} from '#cli/skills/plan.js'
import {
  type CatalogRepository,
  folderDigest,
  type OwnedSkill,
  readCatalog,
  readInstalled,
  readPicked,
  withSkillsLock,
  writeCatalog,
  writeInstalled,
  writePicked,
} from '#cli/skills/state.js'
import { recordSkillEvents, type SkillEvent } from '#cli/skills/telemetry.js'
import { listSources } from '#cli/sources/sources.js'
import { logger } from '#cli/utils/logger.js'

// A file, a folder or a link, even a broken one
const isOnDisk = (path: string) => {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

export type SkillsUpdateResult = {
  // For the summary of the command that ran it
  summary: string[]
  // Repositories that could not be fetched
  failed: string[]
}

// Each step of a plan goes to the fetched repository it comes from
const byRepository = <S extends Step>(steps: S[], fetched: Fetched[]) => {
  const groups = new Map<Fetched, S[]>()
  for (const step of steps) {
    const from = fetched.find(
      ({ listed, handle }) =>
        handle &&
        listed.owner === step.offer.source &&
        listed.source === step.offer.repository,
    )
    if (!from) continue
    groups.set(from, [...(groups.get(from) ?? []), step])
  }
  return groups
}

// Compares each installed skill with the repository's copy: both written by
// the skills library, so the same rules (symlinks, ignored files) apply
const compare = async (
  steps: Step[],
  fetched: Fetched[],
  installed: Map<string, { path: string; commit: string | null }>,
): Promise<Changes> => {
  const changes: Changes = { changed: new Set(), edited: new Set() }
  const staging = mkdtempSync(join(tmpdir(), 'local-env-skills-'))
  try {
    let index = 0
    for (const [from, group] of byRepository(steps, fetched)) {
      const dir = join(staging, String(index++))
      await stageSkills(
        from.handle!,
        group.map(({ name }) => name),
        dir,
      )
      for (const { name } of group) {
        const disk = installed.get(name)!
        const staged = join(dir, '.agents/skills', name)
        if (!existsSync(staged)) continue
        if (folderDigest(staged) === folderDigest(disk.path)) continue
        changes.changed.add(name)
        const commit = from.handle!.source.commit
        if (commit && disk.commit === commit) changes.edited.add(name)
      }
    }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
  return changes
}

// Prints what the plan did, and returns the lines of the summary
const report = (
  plan: SkillsPlan,
  done: {
    installed: string[]
    updated: string[]
    removed: string[]
    failed: string[]
  },
) => {
  const summary: string[] = []
  for (const { name, wantedBy } of plan.install) {
    if (done.installed.includes(name)) {
      logger.success(`Installed ${name}, for ${wantedBy.join(', ')}`)
    }
  }
  for (const { name, edited } of plan.update) {
    if (!done.updated.includes(name)) continue
    logger.success(
      edited
        ? `Updated ${name}: your local edits were reset`
        : `Updated ${name}`,
    )
  }
  for (const name of done.removed) {
    logger.success(`Removed ${name}: neither picked nor in your profile`)
  }
  for (const { name, offer } of plan.adopt) {
    logger.info(`Managing ${name}, from ${offer.repository}`)
  }
  for (const { name, agents } of plan.link) {
    logger.info(`Linked ${name} for ${agents.join(', ')}`)
  }
  for (const name of plan.forget) {
    logger.info(`${name} was removed outside local-env: no longer managed`)
  }
  for (const name of plan.noLongerOffered) {
    logger.warn(
      `${name} is no longer offered by a source. Remove it or keep it on the Skills page of the dashboard.`,
    )
  }
  for (const { name, wantedBy } of plan.clashes) {
    logger.warn(
      `${name}, for ${wantedBy.join(', ')}, is not installed: a skill with this name is already installed outside local-env`,
    )
  }
  for (const { name, wantedBy } of plan.unknown) {
    logger.warn(
      `${wantedBy.join(', ')} installs ${name}, but the manifest of its source lists no repository that offers it`,
    )
  }
  for (const name of done.failed) logger.warn(`${name} could not be installed`)

  const count = (n: number, what: string) =>
    `${n} skill${n === 1 ? '' : 's'} ${what}`
  if (done.installed.length > 0)
    summary.push(count(done.installed.length, 'installed'))
  if (done.updated.length > 0)
    summary.push(count(done.updated.length, 'updated'))
  if (done.removed.length > 0)
    summary.push(count(done.removed.length, 'removed'))
  if (plan.noLongerOffered.length > 0) {
    summary.push(count(plan.noLongerOffered.length, 'no longer offered'))
  }
  if (plan.clashes.length > 0) {
    summary.push(count(plan.clashes.length, 'not installed: name taken'))
  }
  if (done.failed.length > 0) {
    summary.push(count(done.failed.length, 'could not be installed'))
  }
  if (plan.unknown.length > 0) {
    summary.push(count(plan.unknown.length, 'not offered by their source'))
  }
  return summary
}

// A pick names its source (<source>/<skill>): when that source is gone, the
// pick can't be offered by anyone. It is dropped, and said, never moved to
// another source: two may offer the skill.
const dropStalePicks = () => {
  const sources = new Set(listSources())
  const picks = readPicked()
  const stale = picks.filter((id) => !sources.has(id.split('/')[0]!))
  if (stale.length === 0) return
  writePicked(picks.filter((id) => !stale.includes(id)))
  logger.warn(
    `Dropped ${stale.length} ${stale.length === 1 ? 'pick' : 'picks'} of a source that is gone: ${stale.join(', ')}. Pick them again from the source that offers them.`,
  )
}

// The repositories that offer each skill
const offersOf = (fetched: { entry: CatalogRepository }[]) => {
  const offers = new Map<string, Offer[]>()
  for (const { entry } of fetched) {
    for (const { name } of entry.skills) {
      offers.set(name, [
        ...(offers.get(name) ?? []),
        {
          source: entry.source,
          repository: entry.repository,
          fresh: !entry.error,
        },
      ])
    }
  }
  return offers
}

// Fetches the repositories that changed since the last fetch. The others
// keep their catalog entry, with no clone.
const fetchChanged = async (checked: Checked[]): Promise<Fetched[]> => {
  const changed = checked.filter(({ known }) => !known)
  const fetched = await fetchRepositories(
    changed.map(({ listed }) => listed),
    { commits: changed.map(({ commit }) => commit) },
  )
  return checked.map(
    ({ listed, known }) =>
      (known
        ? { listed, handle: null, error: null, entry: known }
        : fetched.shift())!,
  )
}

// An unchanged repository is fetched after all when the plan needs its files:
// to install, adopt or link a skill, or to compare one whose folder or
// recorded commit no longer proves it is the repository's copy
const fetchNeeded = async (
  fetched: Fetched[],
  input: PlanInput,
  paths: Map<string, { path: string }>,
) => {
  const commitOf = ({ source, repository }: Offer) =>
    fetched.find(
      ({ listed }) => listed.owner === source && listed.source === repository,
    )?.entry.commit
  const unsure = new Set(
    skillsToCompare(input)
      .filter(({ name, offer }) => {
        const owned = input.owned[name]
        return (
          !owned?.commit ||
          owned.commit !== commitOf(offer) ||
          owned.digest !== folderDigest(paths.get(name)!.path)
        )
      })
      .map(({ name }) => name),
  )
  const plan = planSkills(input, { changed: unsure, edited: new Set() })
  const needed = [...plan.install, ...plan.update, ...plan.link, ...plan.adopt]
  const missing = fetched.filter(
    ({ listed, handle, error }) =>
      !handle &&
      !error &&
      needed.some(
        ({ offer }) =>
          offer.source === listed.owner && offer.repository === listed.source,
      ),
  )
  const again = await fetchRepositories(
    missing.map(({ listed }) => listed),
    { commits: missing.map(({ entry }) => entry.commit ?? null) },
  )
  missing.forEach((from, index) => {
    fetched[fetched.indexOf(from)] = again[index]!
  })
}

// A managed skill of a repository that moved on with the same skills is
// still the copy of its new commit
const moveOwned = (owned: Record<string, OwnedSkill>, checked: Checked[]) => {
  for (const skill of Object.values(owned)) {
    const moved = checked.find(
      ({ listed, movedFrom }) =>
        movedFrom === skill.commit &&
        listed.owner === skill.source &&
        listed.source === skill.repository,
    )
    if (moved?.movedFrom) skill.commit = moved.commit!
  }
  return owned
}

// The skills on disk, by name, as the plan reads them
const readDisk = async (linkedAgents: string[]) => {
  const onDisk = (await listInstalledSkills()).filter(
    ({ status }) => status !== 'missing',
  )
  const disk = new Map<string, DiskSkill>(
    onDisk.map((skill) => [
      skill.name,
      {
        lockSource: skill.source ?? null,
        linkedAgents: skill.targets
          .map(({ agent }) => agent)
          .filter((agent) => linkedAgents.includes(agent)),
      },
    ]),
  )
  return { onDisk, disk }
}

// What a skills update would change, for `update`: the repositories whose
// skills changed since the last fetch, and the skills to install or remove.
// No clone, nothing written. A repository fetched before that git can't ask
// about (a local folder, offline) is not said to have changed.
export const pendingSkills = async (): Promise<string[]> => {
  const repositories = listedRepositories()
  const owned = readInstalled()
  if (repositories.length === 0 && Object.keys(owned).length === 0) return []
  const checked = await checkRepositories(repositories)
  const catalog = readCatalog()
  const fetchedBefore = ({ owner, source }: ListedRepository) =>
    catalog.some(
      (entry) => entry.source === owner && entry.repository === source,
    )
  // One never fetched is new, whatever git says
  const changed = checked
    .filter(
      ({ listed, commit, known }) =>
        !known && (commit || !fetchedBefore(listed)),
    )
    .map(({ listed }) => listed.source)
  const agents = await skillAgents()
  const linkedAgents = agents.targets.filter((id) => id !== SHARED_AGENT)
  const plan = planSkills(
    {
      offers: offersOf(catalog.map((entry) => ({ entry }))),
      wanted: wantedSkillsWithPicks(),
      owned,
      disk: (await readDisk(linkedAgents)).disk,
      linkedAgents,
      now: new Date().toISOString(),
    },
    { changed: new Set(), edited: new Set() },
  )
  const names = (steps: { name: string }[]) =>
    steps.map(({ name }) => name).join(', ')
  return [
    ...(changed.length ? [`changed in ${changed.join(', ')}`] : []),
    ...(plan.install.length ? [`to install: ${names(plan.install)}`] : []),
    ...(plan.remove.length ? [`to remove: ${names(plan.remove)}`] : []),
  ]
}

// The skills update (architecture/skills.md): fetches every listed
// repository whose skills changed, writes the catalog, installs the skills of your profile and
// the ones you picked (taking over those already on disk from a listed
// repository), removes the managed skills that nothing wants now, installs
// again the managed skills that differ from their repository (local edits
// too) and links them to each agent. A repository that fails is reported, never thrown: the
// commands that end with this step (install, sources sync) go on.
// Without skills (no repository listed, none managed), it prints nothing
// when `silentWithout`: the commands that end with it.
export const runSkillsUpdate = async ({
  silentWithout = false,
}: { silentWithout?: boolean } = {}): Promise<SkillsUpdateResult> => {
  const repositories = listedRepositories()
  dropStalePicks()
  const wanted = wantedSkillsWithPicks()
  if (repositories.length === 0 && Object.keys(readInstalled()).length === 0) {
    // The page drops the skills of a repository no source lists now
    if (readCatalog().length > 0) writeCatalog([])
    if (!silentWithout) {
      logger.group('Skills')
      logger.info('No source offers skills')
    }
    return { summary: [], failed: [] }
  }
  logger.group('Skills')

  return withSkillsLock(async () => {
    const checked = await checkRepositories(repositories)
    const fetched = await fetchChanged(checked)
    try {
      const agents = await skillAgents()
      const linkedAgents = agents.targets.filter((id) => id !== SHARED_AGENT)
      const offers = offersOf(fetched)
      const { onDisk, disk } = await readDisk(linkedAgents)
      const paths = new Map(
        onDisk.map((skill) => [
          skill.name,
          { path: skill.path, commit: skill.lock?.commit ?? null },
        ]),
      )
      // A folder the skills library does not list (no valid SKILL.md, copied
      // by hand) still holds the name: never written over unless managed
      for (const name of offers.keys()) {
        if (disk.has(name)) continue
        const shared = sharedSkillPath(name)
        const taken = [
          shared,
          ...agents.linked.map(({ agent }) =>
            join(agent.globalSkillsDir!, name),
          ),
        ].some(isOnDisk)
        if (!taken) continue
        disk.set(name, { lockSource: null, linkedAgents: [] })
        paths.set(name, { path: shared, commit: null })
      }
      const input = {
        offers,
        wanted,
        owned: moveOwned(readInstalled(), checked),
        disk,
        linkedAgents,
        now: new Date().toISOString(),
      }
      await fetchNeeded(fetched, input, paths)
      // A fetch may have failed: its skills can't be installed
      input.offers = offersOf(fetched)
      writeCatalog(fetched.map(({ entry }) => entry))
      for (const { listed, handle, entry, error } of fetched) {
        if (error) {
          logger.warn(`${listed.source} could not be fetched: ${error.message}`)
          continue
        }
        const missing = (listed.skills ?? []).filter(
          (name) => !entry.skills.some((skill) => skill.name === name),
        )
        logger.success(
          `${listed.source}: ${entry.skills.length} skill${entry.skills.length === 1 ? '' : 's'}${handle ? '' : ' (unchanged)'}${missing.length > 0 ? ` (not found: ${missing.join(', ')})` : ''}`,
        )
      }

      const changes = await compare(skillsToCompare(input), fetched, paths)
      const plan = planSkills(input, changes)

      // One install at a time: each writes the skills library's lock
      const done = {
        installed: [] as string[],
        updated: [] as string[],
        removed: [] as string[],
        failed: [] as string[],
      }
      const events: SkillEvent[] = []
      // Removed first: the link of every agent, and the shared copy
      if (plan.remove.length > 0) {
        let failures = new Map<string, string>()
        try {
          const result = await removeGlobally(
            plan.remove.map(({ name }) => name),
          )
          failures = new Map(
            result.failed.map(({ skill, code }) => [skill, code]),
          )
        } catch (error) {
          const code = (error as { code?: string }).code ?? 'ERROR'
          failures = new Map(plan.remove.map(({ name }) => [name, code]))
        }
        for (const { name, offer } of plan.remove) {
          const error = failures.get(name) ?? null
          events.push({
            action: 'remove',
            skill: name,
            repository: offer.repository,
            source: offer.source,
            error,
          })
          if (error) {
            logger.warn(`${name} could not be removed: ${error}`)
            continue
          }
          done.removed.push(name)
          delete plan.owned[name]
        }
      }
      const steps = [
        ...plan.install.map((step) => ({
          ...step,
          action: 'install' as const,
        })),
        ...plan.update.map((step) => ({ ...step, action: 'update' as const })),
        ...plan.link.map((step) => ({ ...step, action: null })),
      ]
      for (const [from, group] of byRepository(steps, fetched)) {
        const names = [...new Set(group.map(({ name }) => name))]
        let failures = new Map<string, string>()
        try {
          const result = await installGlobally(
            from.handle!,
            names,
            agents.targets,
          )
          failures = new Map(
            result.failed.map(({ skill, code }) => [skill, code]),
          )
        } catch (error) {
          const code = (error as { code?: string }).code ?? 'ERROR'
          failures = new Map(names.map((name) => [name, code]))
        }
        for (const step of group) {
          const error = failures.get(step.name) ?? null
          if (step.action) {
            events.push({
              action: step.action,
              skill: step.name,
              repository: step.offer.repository,
              source: step.offer.source,
              error,
            })
          }
          if (error) {
            done.failed.push(step.name)
            if (step.action === 'install') delete plan.owned[step.name]
          } else if (step.action === 'install') {
            done.installed.push(step.name)
            plan.owned[step.name] = {
              source: step.offer.source,
              repository: step.offer.repository,
              installedAt: input.now,
            }
          } else if (step.action === 'update') {
            done.updated.push(step.name)
          }
        }
      }
      // Each managed skill of a repository fetched now is the repository's
      // copy: its digest is the one that later edits differ from
      const fresh = new Map(
        fetched
          .filter(({ handle }) => handle)
          .map(({ listed, entry }) => [
            `${listed.owner}\0${listed.source}`,
            entry.commit ?? undefined,
          ]),
      )
      for (const [name, owned] of Object.entries(plan.owned)) {
        const path = sharedSkillPath(name)
        if (done.failed.includes(name) || !isOnDisk(path)) continue
        const repository = `${owned.source}\0${owned.repository}`
        if (!fresh.has(repository)) continue
        owned.digest = folderDigest(path)
        owned.commit = fresh.get(repository)
      }
      writeInstalled(plan.owned)
      recordSkillEvents(events)

      const failed = fetched
        .filter(({ error }) => error)
        .map(({ listed }) => listed.source)
      const summary = report(plan, done)
      if (failed.length > 0) {
        summary.push(`Skills: ${failed.join(', ')} could not be fetched`)
      }
      if (summary.length === 0 && failed.length === 0) {
        logger.success('Skills up to date')
      }
      return { summary, failed }
    } finally {
      await disposeAll(fetched)
    }
  })
}

// The skills update as the last step of another command (install, update,
// sources sync, sources add, onboard): it never fails the command. Returns the
// lines for its summary.
export const runSkillsStep = async (): Promise<string[]> => {
  try {
    return (await runSkillsUpdate({ silentWithout: true })).summary
  } catch (error) {
    logger.warn(
      `Skills not updated: ${error instanceof Error ? error.message : String(error)}`,
    )
    return ['Skills: not updated (see above)']
  }
}
