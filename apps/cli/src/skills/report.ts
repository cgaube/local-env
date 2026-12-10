import { existsSync, lstatSync } from 'fs'
import { join } from 'path'
import type {
  CatalogSkillRow,
  SkillsReport,
} from '#services/dashboard/agent-protocol.js'
import { skillAgents } from '#cli/skills/agents.js'
import { listedSkills } from '#cli/skills/catalog.js'
import { listInstalledSkills, sharedSkillPath } from '#cli/skills/library.js'
import { readCatalog, readInstalled } from '#cli/skills/state.js'

const isOnDisk = (path: string) => {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

// GET /skills of the dashboard agent: the catalog from the last fetch, and
// the state of each skill on the Mac, read again on each request. No
// network: the page never waits for a clone.
export const buildSkillsReport = async (): Promise<SkillsReport> => {
  const catalog = readCatalog()
  const installed = readInstalled()
  const { required } = listedSkills()
  const agents = await skillAgents()
  const onDisk = (await listInstalledSkills()).filter(
    ({ status }) => status !== 'missing',
  )
  const disk = new Map(onDisk.map((skill) => [skill.name, skill]))
  const taken = (name: string) =>
    disk.has(name) || existsSync(sharedSkillPath(name))

  const skills: CatalogSkillRow[] = catalog.flatMap(
    ({ source, repository, skills }) =>
      skills.map(({ name, description }): CatalogSkillRow => {
        const owned = installed[name]
        const state = owned
          ? owned.source === source && owned.repository === repository
            ? 'installed'
            : 'installed-elsewhere'
          : taken(name)
            ? 'name-taken'
            : 'available'
        return {
          name,
          description,
          source,
          repository,
          state,
          requiredBy: required.get(name) ?? [],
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
      .filter((name) => !offered.has(name))
      .map((name) => ({
        name,
        description: disk.get(name)?.description ?? '',
        source: installed[name]!.source,
        repository: installed[name]!.repository,
      })),
    others: onDisk
      .filter(({ name }) => !installed[name])
      .map(({ name, description, source }) => ({
        name,
        description,
        source: source ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    clashes: [...required]
      .filter(([name]) => !installed[name] && taken(name))
      .map(([name, requiredBy]) => ({ name, requiredBy })),
  }
}
