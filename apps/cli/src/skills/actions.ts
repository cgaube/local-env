import {
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  symlinkSync,
  unlinkSync,
} from 'fs'
import { dirname, join, relative, resolve } from 'path'
import type {
  SkillsAction,
  SkillsActionResult,
} from '#services/dashboard/agent-protocol.js'
import { SKILLS_ACTIONS } from '#services/dashboard/agent-protocol.js'
import { skillAgents } from '#cli/skills/agents.js'
import {
  fetchRepositories,
  disposeAll,
  listedSkills,
} from '#cli/skills/catalog.js'
import {
  installGlobally,
  listInstalledSkills,
  removeGlobally,
  sharedSkillPath,
  toSkillsError,
} from '#cli/skills/library.js'
import {
  readAgentsOff,
  readCatalog,
  readInstalled,
  SkillsBusyError,
  withSkillsLock,
  writeAgentsOff,
  writeCatalog,
  writeInstalled,
} from '#cli/skills/state.js'
import { recordSkillEvents } from '#cli/skills/telemetry.js'
import { flushInBackground } from '#cli/telemetry/telemetry.js'

// The Skills page's actions, which the dashboard agent runs on the Mac
// (docs/3-how-it-works/skills.md). The input names a skill and a repository
// of the catalog, or a detected agent: nothing else is accepted.

// Input the page can't send: a 400
export class SkillsInputError extends Error {
  override name = 'SkillsInputError'
}

const text = (value: unknown) => typeof value === 'string' && value !== ''

// The action from the request's JSON body, or a SkillsInputError
export const parseSkillsAction = (
  action: string,
  body: unknown,
): SkillsAction => {
  if (!SKILLS_ACTIONS.includes(action as SkillsAction['action'])) {
    throw new SkillsInputError(`No action ${action}`)
  }
  const input = (body ?? {}) as Record<string, unknown>
  switch (action) {
    case 'install':
      if (text(input.name) && text(input.source) && text(input.repository)) {
        return {
          action,
          name: input.name as string,
          source: input.source as string,
          repository: input.repository as string,
        }
      }
      break
    case 'remove':
    case 'keep':
      if (text(input.name)) return { action, name: input.name as string }
      break
    case 'agent':
      if (text(input.agent) && typeof input.on === 'boolean') {
        return { action, agent: input.agent as string, on: input.on }
      }
      break
    case 'refresh':
      return { action }
  }
  throw new SkillsInputError(`Not a valid ${action} request`)
}

const failure = (code: string, message: string): SkillsActionResult => ({
  ok: false,
  error: { code, message },
})

const install = async (
  name: string,
  source: string,
  repository: string,
): Promise<SkillsActionResult> => {
  const listed = listedSkills().repositories.find(
    (entry) => entry.owner === source && entry.source === repository,
  )
  const offered = readCatalog().some(
    (entry) =>
      entry.source === source &&
      entry.repository === repository &&
      entry.skills.some((skill) => skill.name === name),
  )
  if (!listed || !offered) {
    throw new SkillsInputError(
      `${repository} of ${source} has no skill ${name}`,
    )
  }
  const installed = readInstalled()
  if (installed[name]) {
    return failure('INSTALLED', `${name} is already installed`)
  }
  const onDisk = (await listInstalledSkills()).some(
    (skill) => skill.name === name && skill.status !== 'missing',
  )
  if (onDisk || existsSync(sharedSkillPath(name))) {
    return failure(
      'NAME_TAKEN',
      `A skill named ${name} is already installed outside local-env`,
    )
  }

  const [fetched] = await fetchRepositories([listed], { quiet: true })
  try {
    if (!fetched?.handle) {
      return { ok: false, error: fetched!.error! }
    }
    const { targets } = await skillAgents()
    const result = await installGlobally(fetched.handle, [name], targets)
    const error = result.failed.find(({ skill }) => skill === name)
    const shared = result.installed.some(({ skill }) => skill === name)
    recordSkillEvents(
      [
        {
          action: 'install',
          skill: name,
          repository,
          source,
          error: error?.code ?? (shared ? null : 'SKILLS_INSTALL_FAILED'),
        },
      ],
      true,
    )
    if (error || !shared) {
      return failure(
        error?.code ?? 'SKILLS_INSTALL_FAILED',
        error?.message ?? `${name} was not installed`,
      )
    }
    writeInstalled({
      ...readInstalled(),
      [name]: { source, repository, installedAt: new Date().toISOString() },
    })
    return { ok: true, message: `Installed ${name}` }
  } finally {
    await disposeAll(fetched ? [fetched] : [])
  }
}

const remove = async (name: string): Promise<SkillsActionResult> => {
  const owned = readInstalled()[name]
  if (!owned) throw new SkillsInputError(`local-env does not manage ${name}`)
  const requiredBy = listedSkills().required.get(name)
  if (requiredBy) {
    return failure(
      'REQUIRED',
      `${requiredBy.join(', ')} requires ${name}: it can't be removed`,
    )
  }
  const result = await removeGlobally([name])
  const error = result.failed.find(({ skill }) => skill === name)
  recordSkillEvents(
    [
      {
        action: 'remove',
        skill: name,
        repository: owned.repository,
        source: owned.source,
        error: error?.code ?? null,
      },
    ],
    true,
  )
  if (error) return failure(error.code, error.message)
  const installed = readInstalled()
  delete installed[name]
  writeInstalled(installed)
  return { ok: true, message: `Removed ${name}` }
}

// A skill no source offers now becomes the employee's own
const keep = async (name: string): Promise<SkillsActionResult> => {
  const installed = readInstalled()
  if (!installed[name]) {
    throw new SkillsInputError(`local-env does not manage ${name}`)
  }
  const offered = readCatalog().some(({ skills }) =>
    skills.some((skill) => skill.name === name),
  )
  if (offered) throw new SkillsInputError(`${name} is still offered`)
  delete installed[name]
  writeInstalled(installed)
  return { ok: true, message: `${name} is yours now` }
}

// A link that points to this folder: never a folder of the employee's own
const isLinkTo = (link: string, target: string) => {
  try {
    return (
      lstatSync(link).isSymbolicLink() &&
      resolve(dirname(link), readlinkSync(link)) === resolve(target)
    )
  } catch {
    return false
  }
}

// On: a link to each managed skill, made like the skills library makes it
// (relative), with no fetch. Off: its links go; the shared copy stays.
const setAgent = async (
  id: string,
  on: boolean,
): Promise<SkillsActionResult> => {
  const { linked } = await skillAgents()
  const found = linked.find(({ agent }) => agent.id === id)
  if (!found) throw new SkillsInputError(`No agent ${id} with its own folder`)
  const off = readAgentsOff().filter((agent) => agent !== id)
  writeAgentsOff(on ? off : [...off, id])
  const managed = Object.keys(readInstalled())
  if (!on) {
    // Not with the skills library: it removes the shared copy too when no
    // other agent links to it
    let unlinked = 0
    for (const name of managed) {
      const link = join(found.agent.globalSkillsDir!, name)
      if (!isLinkTo(link, sharedSkillPath(name))) continue
      unlinkSync(link)
      unlinked += 1
    }
    return {
      ok: true,
      message: `${found.agent.name} turned off${unlinked > 0 ? `: ${unlinked} unlinked` : ''}`,
    }
  }
  const onDisk = new Set(
    (await listInstalledSkills())
      .filter(({ status }) => status !== 'missing')
      .map(({ name }) => name),
  )
  let linkedCount = 0
  for (const name of managed.filter((skill) => onDisk.has(skill))) {
    const link = join(found.agent.globalSkillsDir!, name)
    try {
      mkdirSync(dirname(link), { recursive: true })
      symlinkSync(relative(dirname(link), sharedSkillPath(name)), link)
      linkedCount += 1
    } catch (error) {
      // Linked already, or a folder of the employee's own: left as it is
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
  return {
    ok: true,
    message: `${found.agent.name} turned on${linkedCount > 0 ? `: ${linkedCount} linked` : ''}`,
  }
}

// Fetches every listed repository again, for the catalog only
const refresh = async (): Promise<SkillsActionResult> => {
  const fetched = await fetchRepositories(listedSkills().repositories, {
    quiet: true,
  })
  try {
    writeCatalog(fetched.map(({ entry }) => entry))
    const failed = fetched.filter(({ error }) => error)
    if (failed.length > 0) {
      return failure(
        failed[0]!.error!.code,
        `${failed.map(({ listed }) => listed.source).join(', ')} could not be fetched`,
      )
    }
    return { ok: true, message: 'Catalog refreshed' }
  } finally {
    await disposeAll(fetched)
  }
}

// Runs one action under the skills lock. A SkillsInputError goes up: the
// agent answers 400.
export const runSkillsAction = async (
  action: SkillsAction,
): Promise<SkillsActionResult> => {
  try {
    const result = await withSkillsLock(() => {
      switch (action.action) {
        case 'install':
          return install(action.name, action.source, action.repository)
        case 'remove':
          return remove(action.name)
        case 'keep':
          return keep(action.name)
        case 'agent':
          return setAgent(action.agent, action.on)
        case 'refresh':
          return refresh()
      }
    })
    flushInBackground()
    return result
  } catch (error) {
    if (error instanceof SkillsInputError) throw error
    if (error instanceof SkillsBusyError) {
      return failure('BUSY', error.message)
    }
    return { ok: false, error: toSkillsError(error) }
  }
}
