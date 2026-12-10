// The only module that uses the Vercel skills library
// (https://github.com/vercel-labs/skills), bundled in the binary: no Node, no
// download. Every call is global (user scope) and sends no telemetry to
// skills.sh: local-env records its own (skills/telemetry.ts).
// docs/3-how-it-works/skills.md explains why.
import { homedir } from 'os'
import { join } from 'path'
import {
  detectAgents,
  diagnostics,
  getSupportedAgents,
  installSkills,
  listSkills,
  removeSkills,
  resolveSource,
  type AgentInfo,
  type InstalledSkillInfo,
  type SkillSource,
} from 'skills'
import type { SkillRepository } from '#services/dashboard/source-manifest.js'
import type { SkillsError } from '#cli/skills/state.js'

export type { AgentInfo, InstalledSkillInfo, SkillSource }

// The shared copy in ~/.agents/skills, which most agents read themselves
export const SHARED_AGENT = 'universal'

// The shared copy of a skill
export const sharedSkillPath = (name: string) =>
  join(homedir(), '.agents/skills', name)

// A failure as the page and the output show it: the skills library's
// permanent SKILLS_* code and its message
export const toSkillsError = (error: unknown): SkillsError => {
  if (diagnostics.is(error)) {
    const { code, message } = error as { code: string; message: string }
    return { code, message }
  }
  return {
    code: 'ERROR',
    message: error instanceof Error ? error.message : String(error),
  }
}

// Git must never wait for a password: nobody sees its question (the
// dashboard agent, a fetch behind a spinner). A failed login is a
// SKILLS_GIT_AUTH_FAILED error, which says how to log in. Set while a call
// runs, for the git that the library starts.
let quiet = 0
const saved: Record<string, string | undefined> = {}
const QUIET_GIT: Record<string, string> = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_SSH_COMMAND: 'ssh -o BatchMode=yes',
}
const withQuietGit = async <T>(call: () => Promise<T>): Promise<T> => {
  if (quiet++ === 0) {
    for (const [name, value] of Object.entries(QUIET_GIT)) {
      saved[name] = process.env[name]
      // The user's own SSH command (a key, a proxy) stays
      if (name !== 'GIT_SSH_COMMAND' || !process.env[name]) {
        process.env[name] = value
      }
    }
  }
  try {
    return await call()
  } finally {
    if (--quiet === 0) {
      for (const name of Object.keys(QUIET_GIT)) {
        if (saved[name] === undefined) delete process.env[name]
        else process.env[name] = saved[name]
      }
    }
  }
}

// Fetches a repository into a temporary folder; dispose() removes it
export const fetchRepository = (repository: SkillRepository) =>
  withQuietGit(() =>
    resolveSource(repository.source, {
      cwd: homedir(),
      ...(repository.ref ? { ref: repository.ref } : {}),
    }),
  )

// A copy of skills in <dir>/.agents/skills, as the library writes them, to
// compare with the installed ones: the same code writes both
export const stageSkills = async (
  source: SkillSource,
  names: string[],
  dir: string,
) => {
  const result = await installSkills(source, {
    cwd: dir,
    scope: 'project',
    skills: names,
    agents: [SHARED_AGENT],
    mode: 'copy',
    lockfile: false,
    telemetry: false,
  })
  return result.failed
}

export const installGlobally = (
  source: SkillSource,
  names: string[],
  agents: string[],
) =>
  withQuietGit(() =>
    installSkills(source, {
      cwd: homedir(),
      scope: 'global',
      skills: names,
      agents,
      telemetry: false,
    }),
  )

// From every agent, or only from these: the shared copy stays when only
// agents with their own folder are named
export const removeGlobally = (names: string[], agents?: string[]) =>
  removeSkills(names, {
    cwd: homedir(),
    scope: 'global',
    ...(agents ? { agents } : {}),
    telemetry: false,
  })

export const listInstalledSkills = async () =>
  (await listSkills({ cwd: homedir(), scope: 'global' })).skills

export const detectInstalledAgents = async () =>
  (await detectAgents({ cwd: homedir() })).agents

export const supportedAgents = () => getSupportedAgents()
