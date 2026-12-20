import { existsSync, lstatSync, readFileSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import type {
  CatalogSkillRow,
  SkillOrigin,
  SkillsReport,
} from '#services/dashboard/agent-protocol.js'
import { skillAgents } from '#cli/skills/agents.js'
import { metadataText, wantedSkillsOfTools } from '#cli/skills/catalog.js'
import { labels, sameRepository, wantersFrom } from '#cli/skills/plan.js'
import {
  listInstalledSkills,
  sharedSkillPath,
  supportedAgents,
} from '#cli/skills/library.js'
import {
  folderDigest,
  readCatalog,
  readInstalled,
  readPicked,
} from '#cli/skills/state.js'

const isOnDisk = (path: string) => {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

// owner/name of a GitHub repository, as a manifest or the skills library's
// lock writes it: a shorthand, an https URL or an ssh one. Else null (a
// local path, another host).
export const githubRepository = (repository: string): string | null => {
  const match =
    /^(?:https:\/\/github\.com\/|git@github\.com:)?([A-Za-z0-9][\w.-]*)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      repository,
    )
  return match ? `${match[1]}/${match[2]}` : null
}

// The links of a skill on GitHub: its folder at a ref (HEAD when none), and
// the commit it was installed from
export const githubLinks = (
  repository: string | null,
  {
    ref,
    path,
    commit,
  }: { ref?: string | null; path?: string | null; commit: string | null },
): Pick<SkillOrigin, 'url' | 'commitUrl'> => {
  const github = repository && githubRepository(repository)
  if (!github) return { url: null, commitUrl: null }
  const base = `https://github.com/${github}`
  const folder = path && path !== '.' ? `/${path}` : ''
  return {
    url: path ? `${base}/tree/${ref ?? 'HEAD'}${folder}` : base,
    commitUrl: commit ? `${base}/commit/${commit}` : null,
  }
}

// GET /skills of the dashboard agent: the catalog from the last fetch, and
// the state of each skill on the Mac, read again on each request. No
// network: the page never waits for a clone.
export const buildSkillsReport = async (): Promise<SkillsReport> => {
  const catalog = readCatalog()
  const installed = readInstalled()
  const wanted = wantedSkillsOfTools()
  const picked = new Set(readPicked())
  const agents = await skillAgents()
  const onDisk = (await listInstalledSkills()).filter(
    ({ status }) => status !== 'missing',
  )
  const disk = new Map(onDisk.map((skill) => [skill.name, skill]))
  // Where a skill on the disk is, and who sees it, as the page shows them
  const names = new Map(supportedAgents().map(({ id, name }) => [id, name]))
  const placement = (skill: (typeof onDisk)[number] | undefined) => ({
    folder: skill ? skill.path.replace(homedir(), '~') : null,
    agents: (skill?.agents ?? []).map((id) => names.get(id) ?? id).sort(),
  })
  const taken = (name: string) =>
    disk.has(name) || existsSync(sharedSkillPath(name))

  // A copy that nothing manages (kept, or from before local-env) whose lock
  // names this repository: the next update takes it over once it is wanted,
  // so it is no clash
  const fromRepository = (name: string, repository: string) => {
    const lock = disk.get(name)?.source
    return lock ? sameRepository(repository, lock) : false
  }

  const offerOf = (skill: { name: string; source?: string | null }) => {
    const lock = skill.source
    const found = lock
      ? catalog.find(
          ({ repository, skills }) =>
            sameRepository(repository, lock) &&
            skills.some(({ name }) => name === skill.name),
        )
      : undefined
    return found ? { source: found.source, repository: found.repository } : null
  }

  const skills: CatalogSkillRow[] = catalog.flatMap(
    ({ source, repository, ref, skills }) =>
      skills.map(({ name, description, path, ...front }): CatalogSkillRow => {
        // Managed, and still on disk: one removed outside local-env can be
        // installed again (the next update forgets it, or installs it again
        // when your profile wants it)
        const owned = taken(name) ? installed[name] : undefined
        const state = owned
          ? owned.source === source && owned.repository === repository
            ? 'installed'
            : 'installed-elsewhere'
          : taken(name)
            ? fromRepository(name, repository)
              ? 'unmanaged'
              : 'name-taken'
            : 'available'
        // The copy on the disk, when it is this repository's
        const copy = state === 'installed' ? disk.get(name) : undefined
        const commit = copy?.lock?.commit ?? null
        const shown = { ...front, ...metadataText(copy?.metadata) }
        return {
          name,
          description,
          source,
          repository,
          state,
          picked: picked.has(`${source}/${name}`),
          wantedBy: labels(wantersFrom(wanted.get(name), source)),
          ...placement(taken(name) ? disk.get(name) : undefined),
          edited:
            copy !== undefined &&
            owned?.digest !== undefined &&
            folderDigest(sharedSkillPath(name)) !== owned.digest,
          installedAt: copy ? (owned?.installedAt ?? null) : null,
          commit,
          author: shown.author ?? null,
          version: shown.version ?? null,
          ...githubLinks(repository, { ref, path, commit }),
        }
      }),
  )

  const offered = new Set(skills.map(({ name }) => name))
  const managed = Object.keys(installed)
  return {
    agents: {
      shared: agents.shared.map(({ id, name }) => ({ id, name })),
      linked: agents.linked.map(({ agent, on }) => {
        const links = managed.filter((name) =>
          isOnDisk(join(agent.globalSkillsDir!, name)),
        ).length
        return {
          id: agent.id,
          name: agent.name,
          folder: agent.globalSkillsDir!.replace(homedir(), '~'),
          on,
          links,
          missing: on
            ? managed.filter((name) => disk.has(name)).length - links
            : 0,
        }
      }),
    },
    repositories: catalog.map(
      ({ source, repository, ref, fetchedAt, error, skills }) => ({
        source,
        repository,
        ref,
        fetchedAt,
        error,
        skills: skills.length,
      }),
    ),
    skills,
    noLongerOffered: managed
      .filter((name) => !offered.has(name) && taken(name))
      .map((name) => ({
        name,
        description: disk.get(name)?.description ?? '',
        source: installed[name]!.source,
        repository: installed[name]!.repository,
      })),
    others: onDisk
      .filter(({ name }) => !installed[name])
      .map((skill) => {
        const commit = skill.lock?.commit ?? null
        const front = metadataText(skill.metadata)
        return {
          name: skill.name,
          description: skill.description,
          source: skill.source ?? null,
          ...placement(skill),
          // The first source that lists the repository of its lock and the
          // skill: the update takes it over once it is picked
          offer: offerOf(skill),
          folder: skill.path.replace(homedir(), '~'),
          commit,
          author: front.author ?? null,
          version: front.version ?? null,
          ...githubLinks(skill.source ?? null, { commit }),
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    clashes: skills
      .filter(
        ({ name, wantedBy }) =>
          wantedBy.length > 0 && !installed[name] && taken(name),
      )
      .map(({ name, wantedBy }) => ({ name, wantedBy })),
    // As the update and doctor say it: only the repositories of the source
    // that a profile names count
    unknown: [...wanted]
      .filter(
        ([name, wanters]) =>
          !installed[name] &&
          !catalog.some(
            ({ source, skills: listed }) =>
              wantersFrom(wanters, source).length > 0 &&
              listed.some((skill) => skill.name === name),
          ),
      )
      .map(([name, wanters]) => ({ name, wantedBy: labels(wanters) })),
  }
}

// The report for the dashboard. While an action or `skills update` runs, it
// gives the last report again: the disk is half done then (a skill folder
// that installed.json does not list yet reads as "name taken"). The removal of
// the lock is a change of volumes/skills, which brings a fresh report.
export const steadySkillsReport = (
  build: () => Promise<SkillsReport>,
  locked: () => Promise<boolean>,
): (() => Promise<SkillsReport>) => {
  let last: SkillsReport | undefined
  return async () => {
    if (last && (await locked())) return last
    last = await build()
    return last
  }
}

// The SKILL.md of a skill on the Mac, for the page's content modal. Only a
// plain skill name: no path leaves the skills folder.
export const readSkillContent = (name: string): string | null => {
  if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) return null
  try {
    return readFileSync(join(sharedSkillPath(name), 'SKILL.md'), 'utf8')
  } catch {
    return null
  }
}
