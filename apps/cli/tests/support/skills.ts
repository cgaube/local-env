import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'fs'
import { dirname, join } from 'path'
import { GIT_ENV } from '#cli-tests/support/factories/source.js'
import type { Cli } from '#cli-tests/support/run-cli.js'
import { decodeLine } from '#cli/telemetry/otlp.js'

// A skill's SKILL.md, as the skills library reads it
export const skillFile = (name: string, body = `The ${name} skill.`) =>
  `---\nname: ${name}\ndescription: Does ${name}\n---\n${body}\n`

// A git repo of skills (skills/<name>/SKILL.md), which a source lists by
// its path: the skills library reads it with no network
export const createSkillsRepo = (
  cli: Cli,
  name: string,
  skills: Record<string, string>,
) => {
  const repo = cli.createSource(name, { templates: [] })
  repo.commit(
    Object.fromEntries(
      Object.entries(skills).map(([skill, body]) => [
        `skills/${skill}/SKILL.md`,
        skillFile(skill, body),
      ]),
    ),
  )
  return repo
}

// A source already added (cloned into the home folder), with this manifest
export const seedSkillsSource = (cli: Cli, manifest: string, name = 'acme') => {
  const repo = cli.createSource(name, { templates: [] })
  repo.commit({ 'local-env.yml': manifest })
  const dir = cli.home.path(`volumes/sources/${name}`)
  mkdirSync(dirname(dir), { recursive: true })
  const result = Bun.spawnSync(['git', 'clone', '--quiet', repo.dir, dir], {
    env: { ...process.env, ...GIT_ENV },
  })
  if (result.exitCode !== 0) throw new Error(String(result.stderr))
  return {
    repo,
    // Changes the manifest of the clone, as a pull would
    setManifest: (content: string) =>
      writeFileSync(join(dir, 'local-env.yml'), content),
  }
}

// The user's home folder of the CLI runs (HOME)
export const userHome = (cli: Cli) => join(cli.root, 'user')

// A folder in the user's home: an agent "installed" on the Mac
export const installAgent = (cli: Cli, folder: string) =>
  mkdirSync(join(userHome(cli), folder), { recursive: true })

export const sharedSkill = (cli: Cli, name: string) =>
  join(userHome(cli), '.agents/skills', name)

export const readSharedSkill = (cli: Cli, name: string) =>
  readFileSync(join(sharedSkill(cli, name), 'SKILL.md'), 'utf8')

export const isLinked = (cli: Cli, folder: string, name: string) => {
  const path = join(userHome(cli), folder, name)
  return existsSync(path) && lstatSync(path).isSymbolicLink()
}

export const sharedSkills = (cli: Cli) => {
  const dir = join(userHome(cli), '.agents/skills')
  return existsSync(dir) ? readdirSync(dir).sort() : []
}

// The skill records of the telemetry log, with whether the maintainer may
// get them
export const skillRecords = (cli: Cli): Record<string, unknown>[] => {
  const dir = cli.home.path('volumes/telemetry/otlp')
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((file) =>
    readFileSync(join(dir, file), 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap(decodeLine)
      .flatMap((record) =>
        record.kind === 'log' && record.eventName === 'skill'
          ? [{ shared: record.resource.shared, ...record.attributes }]
          : [],
      ),
  )
}
