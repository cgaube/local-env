import { execa } from 'execa'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'fs'
import { homedir } from 'os'
import { basename, isAbsolute, join, resolve } from 'path'
import { HOME_DIR, resolveInside } from '#cli/core/paths.js'
import { BUILD_CONTEXTS_BRANCH } from '#services/catalog-server/template-compose.js'
import { listRoleFolders } from '#services/dashboard/tools.js'
import {
  isValidSourceName,
  readSourceManifest,
  SOURCE_MANIFEST_FILE,
  type SourceManifest,
  tryReadSourceManifest,
} from '#services/dashboard/source-manifest.js'
import { logger } from '#cli/utils/logger.js'
import { runTask } from '#cli/utils/task.js'

// A source is a git repo of installable content, cloned into
// volumes/sources/<name>. Each provider reads its own folder from it:
// docker/ (templates.json and a folder per stack) for Dockhand, ansible/ (a
// folder per collection) for roles. The clones are the source of truth, so
// there is no separate list to keep in sync.
export const SOURCES_DIR = resolve(HOME_DIR, 'volumes/sources')
// One single-commit repo per source, served to Docker's builder by
// catalog-server (services/catalog-server/template-compose.ts)
export const BUILD_CONTEXTS_DIR = resolve(HOME_DIR, 'volumes/build-contexts')

export const COMPOSE_FILES = [
  // Docker's order of preference, for a folder with several
  'compose.yaml',
  'compose.yml',
  'docker-compose.yaml',
  'docker-compose.yml',
]

export const sourceNameFromUrl = (url: string) =>
  basename(url.replace(/\/+$/, ''))
    .replace(/\.git$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')

const isLocalPath = (location: string) =>
  isAbsolute(location) || location.startsWith('.') || location.startsWith('~')

const expandHome = (path: string) =>
  path.startsWith('~') ? join(process.env.HOME ?? '', path.slice(1)) : path

export const ensureSourcesDir = () => {
  mkdirSync(SOURCES_DIR, { recursive: true })
}

export const listSources = () => {
  if (!existsSync(SOURCES_DIR)) return []

  return readdirSync(SOURCES_DIR, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        isValidSourceName(entry.name) &&
        existsSync(resolveInside(SOURCES_DIR, entry.name, '.git')),
    )
    .map((entry) => entry.name)
    .sort()
}

export const getSourceUrl = async (name: string) => {
  const { stdout } = await execa(
    'git',
    ['-C', resolveInside(SOURCES_DIR, name), 'remote', 'get-url', 'origin'],
    { stdio: 'pipe' },
  )
  // Local sources are cloned through file:// to honour --depth
  return stdout.trim().replace(/^file:\/\//, '')
}

// Accepts a git URL or the path of a local git repo. Both are cloned, so a
// local repo's commits arrive with the next `local-env update`. The name is
// the one of the source's manifest (local-env.yml), else the repo's. Returns
// it, or null when a source of that name is already added: the repo is
// skipped, whatever it is. `checkManifest` throws when the manifest has
// something the caller refuses (its logins); `checkSource` when the added
// source has (a bootstrap that needs a login), which removes it.
export const addSource = async (
  location: string,
  {
    checkManifest,
    checkSource,
  }: {
    checkManifest?: (manifest: SourceManifest) => void
    checkSource?: (name: string) => void | Promise<void>
  } = {},
) => {
  let origin = location
  if (isLocalPath(location)) {
    const path = resolve(expandHome(location))
    if (!existsSync(join(path, '.git'))) {
      throw new Error(`${path} is not a git repo. Run \`git init\` there.`)
    }
    // git ignores --depth for plain local paths, not for file:// URLs
    origin = `file://${path}`
  }

  ensureSourcesDir()
  // The name is in the repo: clone first, into a hidden folder that
  // listSources and the dashboard skip
  const repoName = sourceNameFromUrl(location)
  const cloned = resolveInside(SOURCES_DIR, `.adding-${process.pid}`)
  rmSync(cloned, { recursive: true, force: true })
  try {
    // Only the latest commit: sources can hold hundreds of templates and
    // years of history we never read. Uses the developer's own git
    // credentials, so private repos work.
    await runTask(
      `Cloning ${repoName}`,
      'git',
      ['clone', '--depth', '1', origin, cloned],
      { done: `Cloned ${repoName}` },
    )

    let manifest
    try {
      manifest = readSourceManifest(cloned)
      if (manifest) checkManifest?.(manifest)
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`${location}: ${error.message}`)
      }
      throw error
    }
    const name = manifest?.name ?? repoName
    if (!isValidSourceName(name)) {
      throw new Error(
        `"${name}" is not a valid source name. Give the repo a ${SOURCE_MANIFEST_FILE} at its root with a name (lowercase letters, digits and dashes).`,
      )
    }

    const dir = resolveInside(SOURCES_DIR, name)
    if (existsSync(dir)) {
      const existing = await getSourceUrl(name).catch(() => null)
      logger.warn(
        `A source named "${name}" is already added${existing ? ` (${existing.replace(homedir(), '~')})` : ''}: skipped`,
      )
      return null
    }
    renameSync(cloned, dir)
    // Its roles are read from the sources folder, with the other sources'
    try {
      await checkSource?.(name)
    } catch (error) {
      rmSync(dir, { recursive: true, force: true })
      throw new Error(
        `${location}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
    if (name !== repoName) logger.info(`Added as ${name}`)
    await syncBuildContext(name)
    return name
  } finally {
    rmSync(cloned, { recursive: true, force: true })
  }
}

// The label of the source's manifest: what people read. null without one.
export const sourceLabel = (name: string) =>
  tryReadSourceManifest(resolveInside(SOURCES_DIR, name))?.label ?? null

// "Acme Platform (acme-platform)", or the name alone
export const describeSource = (name: string) => {
  const label = sourceLabel(name)
  return label ? `${label} (${name})` : name
}

// The name in the manifest of an added source, when it is not the name of
// its folder: the author renamed it after the user added it
export const renamedInManifest = (name: string) => {
  try {
    const manifest = readSourceManifest(resolveInside(SOURCES_DIR, name))
    return manifest && manifest.name !== name ? manifest.name : null
  } catch {
    return null
  }
}

export const removeSource = (name: string) => {
  if (!listSources().includes(name)) {
    throw new Error(`Source "${name}" not found in ${SOURCES_DIR}`)
  }
  rmSync(resolveInside(SOURCES_DIR, name), { recursive: true, force: true })
  rmSync(resolveInside(BUILD_CONTEXTS_DIR, `${name}.git`), {
    recursive: true,
    force: true,
  })
}

const git = async (dir: string, ...args: string[]) =>
  (await execa('git', ['-C', dir, ...args])).stdout.trim()

// Copies the clone's current files into the source's build-context repo as a
// commit without parents: the clone is shallow, and git's plain HTTP protocol,
// which the builder uses, needs every parent of the commit it fetches
export const syncBuildContext = async (name: string) => {
  const clone = resolveInside(SOURCES_DIR, name)
  const repo = resolveInside(BUILD_CONTEXTS_DIR, `${name}.git`)
  const branch = `refs/heads/${BUILD_CONTEXTS_BRANCH}`
  if (!existsSync(repo)) {
    mkdirSync(BUILD_CONTEXTS_DIR, { recursive: true })
    await execa('git', ['init', '--quiet', '--bare', repo])
    await git(repo, 'symbolic-ref', 'HEAD', branch)
  }

  const tree = await git(clone, 'rev-parse', 'HEAD^{tree}')
  const { stdout: current } = await execa(
    'git',
    ['-C', repo, 'rev-parse', '--verify', '--quiet', `${branch}^{tree}`],
    { reject: false },
  )
  if (current.trim() === tree) return

  const commit = await git(
    clone,
    '-c',
    'user.name=local-env',
    '-c',
    'user.email=local-env@localhost',
    'commit-tree',
    tree,
    '-m',
    'local-env build context',
  )
  await git(clone, 'push', '--quiet', '--force', repo, `${commit}:${branch}`)
  // Drop the previous versions' files, then write the index the plain HTTP
  // protocol reads
  await git(repo, 'gc', '--quiet', '--prune=now')
  await git(repo, 'update-server-info')
}

// Run on every start: also covers clones made before build contexts existed
export const syncBuildContexts = async () => {
  for (const name of listSources()) {
    try {
      await syncBuildContext(name)
    } catch (error) {
      logger.warn(`${name}: could not prepare build contexts: ${error}`)
    }
  }
}

// Clones are read-only snapshots: fetch the latest commit and move to it. A
// depth-1 clone has no history to fast-forward through, and this also follows
// force-pushed branches. A failed fetch (offline, revoked access) keeps the
// current clone.
// Pulls every source, or only `names`
export const pullSources = async (names = listSources()) => {
  logger.group('Sources')
  for (const name of names) {
    const dir = resolveInside(SOURCES_DIR, name)
    try {
      await runTask(
        `Pulling ${name}`,
        'git',
        ['-C', dir, 'fetch', '--depth', '1', 'origin', 'HEAD'],
        { done: `${name} up to date` },
      )
      await execa('git', [
        '-C',
        dir,
        'reset',
        '--hard',
        '--quiet',
        'FETCH_HEAD',
      ])
      await syncBuildContext(name)
    } catch {
      logger.warn(`Could not pull ${name}, keeping current copy`)
      continue
    }
    const renamed = renamedInManifest(name)
    if (renamed) {
      logger.warn(
        `${name} is now named "${renamed}" in its ${SOURCE_MANIFEST_FILE}. It keeps working as ${name}; to use the new name: local-env sources remove ${name}, then add it again.`,
      )
    }
  }
}

// The source's Portainer template list. Each stack template points to
// docker/<folder>/<compose file> in the same repo.
export const TEMPLATES_FILE = 'docker/templates.json'

type PortainerTemplate = {
  type?: unknown
  repository?: { stackfile?: unknown }
}

// docker/<folder> of every stack template in docker/templates.json whose
// compose file is in the source. Entries pointing elsewhere are left out.
const listTemplateFolders = (dir: string) => {
  let templates: PortainerTemplate[]
  try {
    const list = JSON.parse(readFileSync(join(dir, TEMPLATES_FILE), 'utf8'))
    templates = Array.isArray(list?.templates) ? list.templates : []
  } catch {
    return []
  }
  const folders = templates.flatMap(({ type, repository }) => {
    const stackfile = repository?.stackfile
    if (type !== 3 || typeof stackfile !== 'string') return []
    const [root, folder, file, ...rest] = stackfile.split('/')
    const local =
      root === 'docker' &&
      folder &&
      !folder.startsWith('.') &&
      file &&
      rest.length === 0 &&
      existsSync(join(dir, stackfile))
    return local ? [folder] : []
  })
  return [...new Set(folders)].sort()
}

// A container template (type 1): Dockhand deploys it as a stack too, with a
// compose file it generates from these fields
export type ContainerTemplate = {
  // The name of its service in that compose file, as Dockhand derives it
  slug: string
  entry: Record<string, unknown>
}

// The container templates of docker/templates.json. Swarm (type 2) and stack
// (type 3) templates are left out.
export const listContainerTemplates = (name: string): ContainerTemplate[] => {
  let templates: Record<string, unknown>[]
  try {
    const list = JSON.parse(
      readFileSync(resolveInside(SOURCES_DIR, name, TEMPLATES_FILE), 'utf8'),
    )
    templates = Array.isArray(list?.templates) ? list.templates : []
  } catch {
    return []
  }
  return templates.flatMap((entry) => {
    const title = entry.title ?? entry.name
    if (entry.type === 2 || entry.type === 3 || typeof title !== 'string') {
      return []
    }
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
    return slug ? [{ slug, entry }] : []
  })
}

// The skill repositories that a source's manifest lists. A manifest that
// can't be read lists none: sources add and doctor report it.
const listSkillRepositories = (dir: string) => {
  try {
    return (
      readSourceManifest(dir)?.skills.repositories.map(
        ({ source }) => source,
      ) ?? []
    )
  } catch {
    return []
  }
}

// What a source offers: the stack templates listed in docker/templates.json
// (their folders), its container templates (their slugs), its Ansible
// roles (their names: <namespace>.<collection>.<role> in a collection) and
// its skill repositories
export const readSourceContent = (name: string) => {
  const dir = resolveInside(SOURCES_DIR, name)
  return {
    docker: listTemplateFolders(dir),
    containers: listContainerTemplates(name).map(({ slug }) => slug),
    ansible: listRoleFolders(join(dir, 'ansible')).map(({ name }) => name),
    skills: listSkillRepositories(dir),
  }
}

const plural = (count: number, word: string, many = `${word}s`) =>
  `${count} ${count === 1 ? word : many}`

export const EMPTY_SOURCE = 'empty'

// "2 docker templates, 1 ansible role, 1 skill repository"
export const summarizeSourceContent = ({
  docker,
  containers,
  ansible,
  skills,
}: ReturnType<typeof readSourceContent>) => {
  const templates = docker.length + containers.length
  const parts = [
    templates ? plural(templates, 'docker template') : '',
    ansible.length ? plural(ansible.length, 'ansible role') : '',
    skills.length
      ? plural(skills.length, 'skill repository', 'skill repositories')
      : '',
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : EMPTY_SOURCE
}
