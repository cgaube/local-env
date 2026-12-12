import { spinner } from '@clack/prompts'
import { resolveInside } from '#cli/core/paths.js'
import { listSources, SOURCES_DIR } from '#cli/sources/sources.js'
import { currentRoots, listCatalog } from '#cli/core/tools.js'
import {
  type SkillWanter,
  wantedSkills,
} from '#services/dashboard/role-graph.js'
import {
  readSourceManifest,
  type SkillRepository,
  tryReadSourceManifest,
} from '#services/dashboard/source-manifest.js'
import {
  fetchRepository,
  type SkillSource,
  toSkillsError,
} from '#cli/skills/library.js'
import {
  type CatalogRepository,
  readCatalog,
  readPicked,
  type SkillsError,
} from '#cli/skills/state.js'
import { canRedraw } from '#cli/utils/task.js'

// A repository that a source lists in its manifest
export type ListedRepository = SkillRepository & { owner: string }

// The skill repositories of the sources, in the order of the sources, then
// of their manifest: the catalog. A source whose manifest is not valid
// offers nothing: `local-env doctor` says why.
export const listedRepositories = (
  sources = listSources(),
): ListedRepository[] =>
  sources.flatMap((source) =>
    (
      tryReadSourceManifest(resolveInside(SOURCES_DIR, source))?.skills ?? []
    ).map((repository) => ({ ...repository, owner: source })),
  )

// By skill name: the profiles that install it. Your profile and the
// profiles it includes, among the roots of `local-env install`: only a
// profile has skills (services/dashboard/tools.ts).
export type WantedSkills = Map<string, SkillWanter[]>

export const wantedSkillsOfTools = (): WantedSkills => {
  const catalog = listCatalog()
  return wantedSkills(
    catalog,
    currentRoots(catalog).map(({ id }) => id),
  )
}

// The wanter of a skill picked on the Skills page
export const PICKED = 'picked'

// The skills to install: those of the profile, and those picked on the
// Skills page (picked.json), each from the source it names
export const wantedSkillsWithPicks = (): WantedSkills => {
  const wanted = new Map(wantedSkillsOfTools())
  for (const id of readPicked()) {
    const [source, name] = id.split('/') as [string, string]
    wanted.set(name, [
      ...(wanted.get(name) ?? []),
      { id: PICKED, label: 'you', source },
    ])
  }
  return wanted
}

export type Fetched = {
  listed: ListedRepository
  // The fetched repository, until disposed; null when the fetch failed
  handle: SkillSource | null
  error: SkillsError | null
  entry: CatalogRepository
}

const sameEntry = (entry: CatalogRepository, listed: ListedRepository) =>
  entry.source === listed.owner && entry.repository === listed.source

// The author and the version of a skill's front matter, when they are text
export const metadataText = (
  metadata: Readonly<Record<string, unknown>> | undefined,
): { author?: string; version?: string } => {
  const text = (key: string) =>
    typeof metadata?.[key] === 'string' && metadata[key] ? metadata[key] : null
  const author = text('author')
  const version = text('version')
  return {
    ...(author && { author }),
    ...(version && { version }),
  }
}

// The skills of a repository as the catalog shows them: only those the
// source names, when it names some
const catalogEntry = (
  listed: ListedRepository,
  handle: SkillSource,
): CatalogRepository => ({
  source: listed.owner,
  repository: listed.source,
  ref: listed.ref,
  fetchedAt: new Date().toISOString(),
  error: null,
  skills: handle.skills
    .filter(({ name }) => !listed.skills || listed.skills.includes(name))
    .map(({ name, description, path, metadata }) => ({
      name,
      description,
      path: path ?? null,
      ...metadataText(metadata),
    }))
    .sort((a, b) => a.name.localeCompare(b.name)),
})

// At most this many clones at once
const PARALLEL_FETCHES = 4

// Fetches every repository at the same time, behind one spinner with a
// count, then prints a line for each one, in the order of the manifests
// (clack draws one spinner at a time). A failed fetch keeps the skills of
// the last one, which the page still shows.
export const fetchRepositories = async (
  repositories: ListedRepository[],
  { quiet = false }: { quiet?: boolean } = {},
): Promise<Fetched[]> => {
  const previous = readCatalog()
  const results: Fetched[] = []
  let done = 0
  const progress = !quiet && canRedraw() ? spinner({ withGuide: false }) : null
  const label = () =>
    `Fetching skill repositories (${done} of ${repositories.length})`
  progress?.start(label())

  const fetchOne = async (index: number) => {
    const listed = repositories[index]!
    try {
      const handle = await fetchRepository(listed)
      results[index] = {
        listed,
        handle,
        error: null,
        entry: catalogEntry(listed, handle),
      }
    } catch (failure) {
      const error = toSkillsError(failure)
      const before = previous.find((entry) => sameEntry(entry, listed))
      results[index] = {
        listed,
        handle: null,
        error,
        entry: {
          source: listed.owner,
          repository: listed.source,
          ref: listed.ref,
          fetchedAt: before?.fetchedAt ?? null,
          error,
          skills: before?.skills ?? [],
        },
      }
    }
    done += 1
    progress?.message(label())
  }

  let next = 0
  const worker = async () => {
    while (next < repositories.length) await fetchOne(next++)
  }
  await Promise.all(
    Array.from(
      { length: Math.min(PARALLEL_FETCHES, repositories.length) },
      worker,
    ),
  )
  progress?.clear()
  return results
}

export const disposeAll = async (fetched: Fetched[]) => {
  await Promise.all(fetched.map(({ handle }) => handle?.dispose()))
}

// A repository of the source that can't be fetched, or that has no skill of
// a name the manifest gives: the source can't be added
export class SkillsManifestError extends Error {}

// For `sources add` and `onboard`: fetches the repositories of the added
// source before anything is installed
export const checkSourceSkills = async (name: string) => {
  const manifest = readSourceManifest(resolveInside(SOURCES_DIR, name))
  if (!manifest || manifest.skills.length === 0) return
  const fetched = await fetchRepositories(
    manifest.skills.map((repository) => ({ ...repository, owner: name })),
  )
  try {
    const failed = fetched.find(({ error }) => error)
    if (failed) {
      throw new SkillsManifestError(
        `skills: ${failed.listed.source} could not be fetched: ${failed.error!.message}`,
      )
    }
    for (const { listed, entry } of fetched) {
      const missing = (listed.skills ?? []).filter(
        (skill) => !entry.skills.some(({ name }) => name === skill),
      )
      if (missing.length > 0) {
        throw new SkillsManifestError(
          `skills: ${listed.source} has no skill named ${missing.join(', ')}`,
        )
      }
    }
  } finally {
    await disposeAll(fetched)
  }
}
