import { execa } from 'execa'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { SkillRepository } from '#services/dashboard/source-manifest.js'

// What git can tell about a repository with no clone, so a skills update
// clones only what changed: its commit (`git ls-remote`), and whether the
// skills differ between two commits (their file lists, with no file contents).

const COMMIT = /^[0-9a-f]{40}$/i
const TIMEOUT_MS = 30_000
// Outside the skill folders, files that say which skills a repository has
const INDEX_PATHS = ['skills.sh.json', '.claude-plugin']

// Git never asks a question: nobody sees it
const git = (args: string[]) =>
  execa('git', args, {
    reject: false,
    timeout: TIMEOUT_MS,
    env: {
      GIT_TERMINAL_PROMPT: '0',
      GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes',
    },
  })

// The git URL, ref and folder of a manifest's repository, as the skills
// library reads it. null when it is not one of these forms (a local folder, a
// web page of another host): that one is fetched each time.
export const gitRemote = ({
  source,
  ref,
}: Pick<SkillRepository, 'source' | 'ref'>) => {
  if (source.includes('#')) return null
  const host = process.env.GH_HOST || 'github.com'
  const folder = (path = '') => path.replace(/^\/+|\/+$/g, '')
  // owner/repo, or owner/repo/folder
  const short = /^(?![./~-])([\w.-]+)\/([\w.-]+)(\/[^:]*)?$/.exec(source)
  if (short) {
    return {
      url: `https://${host}/${short[1]}/${short[2]}.git`,
      ref,
      path: folder(short[3]),
    }
  }
  // A repository on github.com, or one of its folders
  const web =
    /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([^/]+)(\/.*)?)?\/?$/.exec(
      source,
    )
  if (web) {
    return {
      url: `https://github.com/${web[1]}/${web[2]}.git`,
      ref: ref ?? web[3] ?? null,
      path: folder(web[4]),
    }
  }
  return /^(git@|ssh:\/\/|file:\/\/|https?:\/\/.+\.git$)/.test(source)
    ? { url: source, ref, path: '' }
    : null
}

// The commit of a repository now: of its ref, or of its default branch. null
// when git can't tell: the caller fetches it, which says why it fails.
export const remoteCommit = async (
  repository: Pick<SkillRepository, 'source' | 'ref'>,
): Promise<string | null> => {
  const remote = gitRemote(repository)
  if (!remote) return null
  const { url, ref } = remote
  if (ref && COMMIT.test(ref)) return ref.toLowerCase()
  // A branch wins over a tag, as for `git clone --branch`; `^{}` is the
  // commit of an annotated tag
  const wanted = ref
    ? [`refs/heads/${ref}`, `refs/tags/${ref}^{}`, `refs/tags/${ref}`]
    : ['HEAD']
  const { stdout, failed } = await git(['ls-remote', url, ...wanted])
  if (failed) return null
  const commits = new Map(
    stdout.split('\n').map((line) => {
      const [commit, name] = line.split('\t')
      return [name, commit] as const
    }),
  )
  return wanted.map((name) => commits.get(name)).find(Boolean) ?? null
}

// What the skills of a commit are made of, one line each: the hash of every
// folder with a SKILL.md (under `path`), and of the files that list skills
const skillHashes = async (dir: string, commit: string, path: string) => {
  const root = await git(['-C', dir, 'rev-parse', `${commit}^{tree}`])
  const list = await git([
    '-C',
    dir,
    'ls-tree',
    '-r',
    '-t',
    '-z',
    '--full-tree',
    commit,
  ])
  if (root.failed || list.failed) return null
  const hashes = new Map([['', root.stdout]])
  const folders: string[] = []
  const lines: string[] = []
  for (const entry of list.stdout.split('\0').filter(Boolean)) {
    const [meta, name] = entry.split('\t') as [string, string]
    const [, type, hash] = meta.split(' ') as [string, string, string]
    hashes.set(name, hash)
    // A submodule may hold skills that this list does not show
    if (type === 'commit' || INDEX_PATHS.includes(name)) {
      lines.push(`${name} ${hash}`)
    }
    const at = name.lastIndexOf('/')
    if (name.slice(at + 1).toLowerCase() !== 'skill.md') continue
    const folder = at < 0 ? '' : name.slice(0, at)
    if (!path || folder === path || folder.startsWith(`${path}/`)) {
      folders.push(folder)
    }
  }
  if (folders.length === 0) return null
  return [...lines, ...folders.map((name) => `${name} ${hashes.get(name)}`)]
    .sort()
    .join('\n')
}

// Whether two commits of a repository have the same skills. Downloads their
// file lists only (`--filter=blob:none`); a server that can't filter sends the
// files too. false when git can't tell: the caller clones.
export const sameSkills = async (
  repository: Pick<SkillRepository, 'source' | 'ref'>,
  before: string,
  after: string,
): Promise<boolean> => {
  const remote = gitRemote(repository)
  if (!remote || !COMMIT.test(before) || !COMMIT.test(after)) return false
  const dir = mkdtempSync(join(tmpdir(), 'local-env-tree-'))
  try {
    for (const args of [
      ['init', '--quiet', '--bare', dir],
      ['-C', dir, 'remote', 'add', 'origin', remote.url],
      [
        '-C',
        dir,
        'fetch',
        '--quiet',
        '--depth=1',
        '--filter=blob:none',
        '--no-tags',
        'origin',
        before,
        after,
      ],
    ]) {
      if ((await git(args)).failed) return false
    }
    const then = await skillHashes(dir, before, remote.path)
    return (
      then !== null && then === (await skillHashes(dir, after, remote.path))
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
