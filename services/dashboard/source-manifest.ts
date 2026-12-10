import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

// The manifest of a source: local-env.yml at the root of its repo. It says
// what the source is, for every Mac that adds it: its name (unique, the
// folder in volumes/sources), its label (what people read), its logins,
// its secrets and the skill repositories it offers
// (docs/3-how-it-works/source-manifest.md). Shared by the dashboard and the
// CLI: no imports of the CLI.

export const SOURCE_MANIFEST_FILE = 'local-env.yml'

export const isValidSourceName = (name: string) =>
  /^[a-z0-9][a-z0-9-]*$/.test(name)

// A login as a role or a secret names it: <login>, or <source>/<login>
export const isLoginRef = (ref: string) =>
  /^(?:[a-z0-9][a-z0-9-]*\/)?[a-z0-9][a-z0-9-]*$/.test(ref)

// A role as `bootstrap` names it: <namespace>.<collection>.<role>, or a plain
// role's name
export const isRoleName = (name: string) => /^[A-Za-z0-9_][\w.-]*$/.test(name)

// A skill as `skills.required` and `skills.repositories[].skills` name it:
// the folder name the skills library gives it (lowercase letters, digits,
// dots, underscores and dashes)
export const isSkillName = (name: string) => /^[a-z0-9][a-z0-9._-]*$/.test(name)

// A repository of skills that the source offers
// (docs/3-how-it-works/skills.md)
export type SkillRepository = {
  // What `skills add` accepts: owner/repo, a git URL, the URL of a folder
  source: string
  // Only these skills of the repository, or all of them (null)
  skills: string[] | null
  // A tag, a branch or a commit to fetch, or the default branch (null)
  ref: string | null
}

export type SourceSkills = {
  // Installed on every Mac with no question: names of skills of the
  // repositories
  required: string[]
  repositories: SkillRepository[]
}

export type SourceManifest = {
  name: string
  label: string | null
  // By login name, as written: the CLI checks each entry by its type
  logins: Record<string, unknown>
  // By variable name, as written: where its value is, in a vault the logins
  // reach. The CLI checks each entry (apps/cli/src/logins/secrets.ts).
  secrets: Record<string, unknown>
  // The roles that make this Mac ready for the logins, run before them
  // (docs/3-how-it-works/source-bootstrap.md): by name, as dependencies
  // name roles
  bootstrap: string[]
  // The AI agent skills it offers, from skill repositories
  skills: SourceSkills
}

// A manifest that is there but wrong. The message names the field.
export class SourceManifestError extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && !/\s/.test(value.trim())

const isSkillList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.every((name) => typeof name === 'string' && isSkillName(name))

const unique = (names: string[]) => [...new Set(names)]

const readSkills = (skills: unknown): SourceSkills => {
  if (skills === undefined || skills === null) {
    return { required: [], repositories: [] }
  }
  const fail = (message: string) =>
    new SourceManifestError(`${SOURCE_MANIFEST_FILE}: skills${message}`)
  if (!isRecord(skills)) throw fail(' must be a mapping')
  const { required, repositories, ...others } = skills
  const unknown = Object.keys(others)
  if (unknown.length > 0) {
    throw fail(` has no field ${unknown.map((key) => `"${key}"`).join(', ')}`)
  }
  if (required !== undefined && required !== null && !isSkillList(required)) {
    throw fail('.required must be a list of skill names')
  }
  if (
    repositories !== undefined &&
    repositories !== null &&
    !Array.isArray(repositories)
  ) {
    throw fail('.repositories must be a list')
  }
  const entries = ((repositories as unknown[] | null) ?? []).map(
    (entry, index): SkillRepository => {
      const at = `.repositories[${index}]`
      if (isText(entry))
        return { source: entry.trim(), skills: null, ref: null }
      if (!isRecord(entry) || !isText(entry.source)) {
        throw fail(`${at} must be a repository, or a mapping with a source`)
      }
      const { source, skills: names, ref, ...rest } = entry
      const extra = Object.keys(rest)
      if (extra.length > 0) {
        throw fail(
          `${at} has no field ${extra.map((key) => `"${key}"`).join(', ')}`,
        )
      }
      if (names !== undefined && names !== null && !isSkillList(names)) {
        throw fail(`${at}.skills must be a list of skill names`)
      }
      if (ref !== undefined && ref !== null && !isText(ref)) {
        throw fail(`${at}.ref must be a tag, a branch or a commit`)
      }
      return {
        source: source.trim(),
        skills: names ? unique(names as string[]) : null,
        ref: typeof ref === 'string' ? ref.trim() : null,
      }
    },
  )
  const seen = new Set<string>()
  for (const { source } of entries) {
    if (seen.has(source)) throw fail(`.repositories lists ${source} twice`)
    seen.add(source)
  }
  return {
    required: unique((required as string[] | null) ?? []),
    repositories: entries,
  }
}

// null when the source has no manifest. Throws a SourceManifestError when it
// has one that is not valid.
export const readSourceManifest = (dir: string): SourceManifest | null => {
  const path = join(dir, SOURCE_MANIFEST_FILE)
  if (!existsSync(path)) return null

  let content: unknown
  try {
    content = Bun.YAML.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE} is not valid YAML: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!isRecord(content)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE} must be a mapping with a name`,
    )
  }

  const { name, label, logins, secrets, bootstrap, skills } = content
  if (typeof name !== 'string' || !isValidSourceName(name)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: name must be lowercase letters, digits and dashes (${name === undefined ? 'missing' : JSON.stringify(name)})`,
    )
  }
  if (label !== undefined && label !== null && typeof label !== 'string') {
    throw new SourceManifestError(`${SOURCE_MANIFEST_FILE}: label must be text`)
  }
  if (logins !== undefined && logins !== null && !isRecord(logins)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: logins must be a mapping of login names`,
    )
  }

  if (secrets !== undefined && secrets !== null && !isRecord(secrets)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: secrets must be a mapping of variable names`,
    )
  }

  if (
    bootstrap !== undefined &&
    bootstrap !== null &&
    (!Array.isArray(bootstrap) ||
      !bootstrap.every((role) => typeof role === 'string' && isRoleName(role)))
  ) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: bootstrap must be a list of role names`,
    )
  }

  return {
    name,
    label: label?.trim() || null,
    logins: logins ?? {},
    secrets: secrets ?? {},
    bootstrap: [...new Set((bootstrap as string[] | null) ?? [])],
    skills: readSkills(skills),
  }
}

// The manifest, or null when there is none or it is not valid: for what only
// shows it (the dashboard, lists)
export const tryReadSourceManifest = (dir: string) => {
  try {
    return readSourceManifest(dir)
  } catch {
    return null
  }
}
