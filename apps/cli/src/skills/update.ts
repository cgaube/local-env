import { createHash } from 'crypto'
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
} from 'fs'
import { tmpdir } from 'os'
import { join, relative } from 'path'
import { skillAgents } from '#cli/skills/agents.js'
import {
  disposeAll,
  type Fetched,
  fetchRepositories,
  listedRepositories,
  wantedSkillsOfTools,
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
  planSkills,
  type SkillsPlan,
  skillsToCompare,
  type Step,
} from '#cli/skills/plan.js'
import {
  readCatalog,
  readInstalled,
  withSkillsLock,
  writeCatalog,
  writeInstalled,
} from '#cli/skills/state.js'
import { recordSkillEvents, type SkillEvent } from '#cli/skills/telemetry.js'
import { logger } from '#cli/utils/logger.js'

// The files of a skill folder, by path, as one hash. Symlinks count by their
// target, never followed.
export const folderDigest = (dir: string) => {
  const hash = createHash('sha256')
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name),
    )) {
      if (entry.name === '.DS_Store') continue
      const path = join(folder, entry.name)
      const name = relative(dir, path)
      if (entry.isDirectory()) {
        hash.update(`d ${name}\0`)
        walk(path)
      } else if (lstatSync(path).isSymbolicLink()) {
        hash.update(`l ${name}\0${readlinkSync(path)}\0`)
      } else {
        hash.update(`f ${name}\0`)
        hash.update(readFileSync(path))
        hash.update('\0')
      }
    }
  }
  if (existsSync(dir)) walk(dir)
  return hash.digest('hex')
}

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
    logger.success(`Removed ${name}: no longer in your profile`)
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

// The skills update (docs/3-how-it-works/skills.md): fetches every listed
// repository, writes the catalog, installs the skills of your profile
// (taking over those already on disk from a listed repository), removes the
// managed skills that it no longer installs, installs again the managed
// skills that differ from their repository (local edits too) and links them
// to each agent. A repository that fails is reported, never thrown: the
// commands that end with this step (update, sources sync) go on.
// Without skills (no repository listed, none managed), it prints nothing
// when `silentWithout`: the commands that end with it.
export const runSkillsUpdate = async ({
  silentWithout = false,
}: { silentWithout?: boolean } = {}): Promise<SkillsUpdateResult> => {
  const repositories = listedRepositories()
  const wanted = wantedSkillsOfTools()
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
    const fetched = await fetchRepositories(repositories)
    try {
      writeCatalog(fetched.map(({ entry }) => entry))
      for (const { listed, entry, error } of fetched) {
        if (error) {
          logger.warn(`${listed.source} could not be fetched: ${error.message}`)
          continue
        }
        const missing = (listed.skills ?? []).filter(
          (name) => !entry.skills.some((skill) => skill.name === name),
        )
        logger.success(
          `${listed.source}: ${entry.skills.length} skill${entry.skills.length === 1 ? '' : 's'}${missing.length > 0 ? ` (not found: ${missing.join(', ')})` : ''}`,
        )
      }

      const offers = new Map<string, Offer[]>()
      for (const { entry, handle } of fetched) {
        for (const { name } of entry.skills) {
          offers.set(name, [
            ...(offers.get(name) ?? []),
            {
              source: entry.source,
              repository: entry.repository,
              fresh: handle !== null,
            },
          ])
        }
      }
      const agents = await skillAgents()
      const linkedAgents = agents.targets.filter((id) => id !== SHARED_AGENT)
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
        owned: readInstalled(),
        disk,
        linkedAgents,
        now: new Date().toISOString(),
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
