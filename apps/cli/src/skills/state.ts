import { createHash } from 'crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  writeFileSync,
} from 'fs'
import { join, relative } from 'path'
import lockfile from 'proper-lockfile'
import { HOME_DIR } from '#cli/core/paths.js'

// What local-env keeps about skills, in volumes/skills/ of the home folder
// (architecture/skills.md). The files of the skills themselves are in
// ~/.agents/skills and the skills library's own lock: local-env reads them
// again on each run and never copies their state here.
export const SKILLS_DIR = join(HOME_DIR, 'volumes/skills')
// The skills that local-env manages, and the source that offers each one
export const INSTALLED_FILE = join(SKILLS_DIR, 'installed.json')
// The agents with their own folder that the employee turned off
export const AGENTS_FILE = join(SKILLS_DIR, 'agents.json')
// The skills of each listed repository, from the last fetch: the page never
// waits for a clone
export const CATALOG_FILE = join(SKILLS_DIR, 'catalog.json')
export const SKILLS_LOCK = join(SKILLS_DIR, 'skills.lock')
// The skills that the employee picked on the Skills page, as
// <source>/<skill>: the next install installs them, with those of the profile
export const PICKED_FILE = join(SKILLS_DIR, 'picked.json')

export type OwnedSkill = {
  // The local-env source that offers it
  source: string
  // The repository, as the source's manifest writes it
  repository: string
  installedAt: string
  // The folderDigest of its folder once local-env installed or updated it:
  // another digest now means local edits, which the next update resets
  digest?: string
  // The commit of the repository when the digest was taken: while both still
  // hold, an update needs no clone
  commit?: string
}

export type { SkillsError } from '#services/dashboard/agent-protocol.js'
import type { SkillsError } from '#services/dashboard/agent-protocol.js'

export type CatalogSkill = {
  name: string
  description: string
  // Its folder in the repository
  path: string | null
  // From the front matter of its SKILL.md, when the author gives them
  author?: string
  version?: string
}

export type CatalogRepository = {
  source: string
  repository: string
  ref: string | null
  // When the skills below were fetched; null when never
  fetchedAt: string | null
  // The commit they are from, when git gave it, and the skills the manifest
  // named then: an update with the same ones keeps them
  commit?: string | null
  only?: string[] | null
  // Why the last fetch failed. The skills of the fetch before stay.
  error: SkillsError | null
  skills: CatalogSkill[]
}

const readJson = <T>(path: string, fallback: T): T => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

// Written to a new file, then moved: a reader never sees half of it
const writeJson = (path: string, value: unknown) => {
  mkdirSync(SKILLS_DIR, { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(temporary, path)
}

export const readInstalled = (): Record<string, OwnedSkill> =>
  readJson<{ skills?: Record<string, OwnedSkill> }>(INSTALLED_FILE, {})
    .skills ?? {}

export const writeInstalled = (skills: Record<string, OwnedSkill>) =>
  writeJson(INSTALLED_FILE, {
    skills: Object.fromEntries(
      Object.entries(skills).sort(([a], [b]) => a.localeCompare(b)),
    ),
  })

export const readPicked = (): string[] => {
  const { skills } = readJson<{ skills?: unknown }>(PICKED_FILE, {})
  return Array.isArray(skills)
    ? skills.filter(
        (id): id is string => typeof id === 'string' && id.includes('/'),
      )
    : []
}

export const writePicked = (skills: string[]) =>
  writeJson(PICKED_FILE, { skills: [...new Set(skills)].sort() })

export const readAgentsOff = (): string[] => {
  const { off } = readJson<{ off?: unknown }>(AGENTS_FILE, {})
  return Array.isArray(off)
    ? off.filter((id): id is string => typeof id === 'string')
    : []
}

export const writeAgentsOff = (off: string[]) =>
  writeJson(AGENTS_FILE, { off: [...new Set(off)].sort() })

export const readCatalog = (): CatalogRepository[] =>
  readJson<{ repositories?: CatalogRepository[] }>(CATALOG_FILE, {})
    .repositories ?? []

export const writeCatalog = (repositories: CatalogRepository[]) =>
  writeJson(CATALOG_FILE, { repositories })

// Another run changes skills: the page's action, or a skills update
export class SkillsBusyError extends Error {
  constructor() {
    super('Another run is changing the skills. Try again in a moment.')
  }
}

// One run changes the skills at a time: two would write the skills
// library's lock at once. Not the command lock: a long `install` must not
// block a click on the Skills page. Waits about 5 seconds, then stops.
// Whether an action or `skills update` holds the skills lock now
export const isSkillsLocked = (): Promise<boolean> =>
  lockfile
    .check(SKILLS_DIR, {
      lockfilePath: SKILLS_LOCK,
      realpath: false,
      stale: 10_000,
    })
    .catch(() => false)

export const withSkillsLock = async <T>(run: () => Promise<T>): Promise<T> => {
  mkdirSync(SKILLS_DIR, { recursive: true })
  let unlock: () => Promise<void>
  try {
    unlock = await lockfile.lock(SKILLS_DIR, {
      lockfilePath: SKILLS_LOCK,
      realpath: false,
      retries: { retries: 10, minTimeout: 250, maxTimeout: 750 },
      stale: 10_000,
      onCompromised: () => {},
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ELOCKED') {
      throw new SkillsBusyError()
    }
    throw error
  }
  try {
    return await run()
  } finally {
    await unlock().catch(() => {})
  }
}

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
