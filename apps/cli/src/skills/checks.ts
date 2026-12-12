import { existsSync } from 'fs'
import { listedRepositories, wantedSkillsOfTools } from '#cli/skills/catalog.js'
import { labels, wantersFrom } from '#cli/skills/plan.js'
import { sharedSkillPath } from '#cli/skills/library.js'
import { readCatalog, readInstalled } from '#cli/skills/state.js'

export type SkillCheck = { level: 'pass' | 'warn'; message: string }

const UPDATE = '`local-env skills update`'

// For `local-env doctor`, from the files of the last skills update: no
// network. Empty when no source offers skills and none is managed.
export const checkSkills = (): SkillCheck[] => {
  const repositories = listedRepositories()
  const wanted = wantedSkillsOfTools()
  const installed = readInstalled()
  if (
    repositories.length === 0 &&
    wanted.size === 0 &&
    Object.keys(installed).length === 0
  ) {
    return []
  }
  const catalog = readCatalog()
  const offered = new Set(
    catalog.flatMap(({ skills }) => skills.map(({ name }) => name)),
  )
  const results: SkillCheck[] = []

  for (const { source, repository, error } of catalog) {
    if (!error) continue
    results.push({
      level: 'warn',
      message: `${repository} (${source}) could not be fetched at the last skills update: ${error.message.split('\n')[0]}`,
    })
  }
  for (const [name, wanters] of wanted) {
    if (installed[name]) continue
    const by = labels(wanters).join(', ')
    // Only from the repositories of the source of a profile that wants it
    const fromItsSource = catalog.some(
      ({ source, skills }) =>
        wantersFrom(wanters, source).length > 0 &&
        skills.some((skill) => skill.name === name),
    )
    results.push(
      !fromItsSource
        ? {
            level: 'warn',
            message: `${by} installs ${name}, but the manifest of its source lists no repository that offers it.`,
          }
        : existsSync(sharedSkillPath(name))
          ? {
              level: 'warn',
              message: `${name}, for ${by}, is not installed: a skill with this name is already installed outside local-env. Remove or rename yours, then run ${UPDATE}.`,
            }
          : {
              level: 'warn',
              message: `${name}, for ${by}, is not installed. Run ${UPDATE}.`,
            },
    )
  }
  for (const name of Object.keys(installed)) {
    if (offered.has(name)) continue
    results.push({
      level: 'warn',
      message: `${name} is no longer offered by a source. Remove it or keep it on the Skills page of the dashboard.`,
    })
  }
  if (results.length === 0) {
    const count = Object.keys(installed).length
    results.push({
      level: 'pass',
      message: `${count} skill${count === 1 ? '' : 's'} managed, from ${repositories.length} repositor${repositories.length === 1 ? 'y' : 'ies'}`,
    })
  }
  return results
}
