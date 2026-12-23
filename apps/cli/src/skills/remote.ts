import { execa } from 'execa'
import type { SkillRepository } from '#services/dashboard/source-manifest.js'

// Asks a repository for the commit it is at, with no clone
// (`git ls-remote`), so a skills update clones only what changed.

const COMMIT = /^[0-9a-f]{40}$/i
const TIMEOUT_MS = 30_000

// The git URL and ref of a manifest's repository, as the skills library reads
// it. null when it is not one of these forms (a local folder, a web page of
// another host): that one is fetched each time.
export const gitRemote = ({
  source,
  ref,
}: Pick<SkillRepository, 'source' | 'ref'>) => {
  if (source.includes('#')) return null
  const host = process.env.GH_HOST || 'github.com'
  // owner/repo, or owner/repo/folder
  const short = /^(?![./~-])([\w.-]+)\/([\w.-]+)(\/[^:]*)?$/.exec(source)
  if (short) {
    return { url: `https://${host}/${short[1]}/${short[2]}.git`, ref }
  }
  // A repository on github.com, or one of its folders
  const web =
    /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([^/]+)(?:\/.*)?)?\/?$/.exec(
      source,
    )
  if (web) {
    return {
      url: `https://github.com/${web[1]}/${web[2]}.git`,
      ref: ref ?? web[3] ?? null,
    }
  }
  return /^(git@|ssh:\/\/|file:\/\/|https?:\/\/.+\.git$)/.test(source)
    ? { url: source, ref }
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
  const { stdout, failed } = await execa('git', ['ls-remote', url, ...wanted], {
    reject: false,
    timeout: TIMEOUT_MS,
    env: {
      // Never a question: nobody sees it
      GIT_TERMINAL_PROMPT: '0',
      GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes',
    },
  })
  if (failed) return null
  const commits = new Map(
    stdout.split('\n').map((line) => {
      const [commit, name] = line.split('\t')
      return [name, commit] as const
    }),
  )
  return wanted.map((name) => commits.get(name)).find(Boolean) ?? null
}
