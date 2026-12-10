import { existsSync } from 'fs'
import { listedSkills } from '#cli/skills/catalog.js'
import { sharedSkillPath } from '#cli/skills/library.js'
import { readCatalog, readInstalled } from '#cli/skills/state.js'

export type SkillCheck = { level: 'pass' | 'warn'; message: string }

const UPDATE = '`local-env skills update`'

// For `local-env doctor`, from the files of the last skills update: no
// network. Empty when no source offers skills and none is managed.
export const checkSkills = (): SkillCheck[] => {
  const { repositories, required } = listedSkills()
  const installed = readInstalled()
  if (repositories.length === 0 && Object.keys(installed).length === 0) {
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
  for (const [name, sources] of required) {
    if (installed[name]) continue
    results.push(
      existsSync(sharedSkillPath(name))
        ? {
            level: 'warn',
            message: `${name}, required by ${sources.join(', ')}, is not installed: a skill with this name is already installed outside local-env. Remove or rename yours, then run ${UPDATE}.`,
          }
        : {
            level: 'warn',
            message: `${name}, required by ${sources.join(', ')}, is not installed. Run ${UPDATE}.`,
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
