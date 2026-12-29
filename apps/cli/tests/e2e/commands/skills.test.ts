import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import type { SkillsReport } from '#services/dashboard/agent-protocol.js'
import { join } from 'path'
import { provisionedDockhand } from '#cli-tests/support/factories/dockhand.js'
import { machineReady } from '#cli-tests/support/machine.js'
import { createCli } from '#cli-tests/support/run-cli.js'
import {
  createSkillsRepo,
  installAgent,
  isLinked,
  readSharedSkill,
  seedSkillsSource,
  wantSkills,
  sharedSkill,
  sharedSkills,
  skillFile,
  skillRecords,
} from '#cli-tests/support/skills.js'

const NO_TTY = { FAKE_PROMPTS_NO_TTY: '1' }

// A Mac with Claude Code, and a source that lists a repository of two
// skills, with a picked role (AI tools) that installs some
const createSkillsCli = async (wanted = ['hello']) => {
  const cli = await createCli()
  cli.home.seedConfig()
  installAgent(cli, '.claude')
  const skills = createSkillsRepo(cli, 'acme-skills', {
    hello: 'Say hello.',
    world: 'Say world.',
  })
  const manifest = (repositories: string) =>
    `name: acme\nskills: ${repositories}\n`
  const source = seedSkillsSource(cli, manifest(`[${skills.dir}]`))
  wantSkills(cli, wanted)
  return {
    cli,
    skills,
    setRepositories: (repositories: string) =>
      source.setManifest(manifest(repositories)),
  }
}

// A repository read over ssh, so that git can tell its commit: this ssh runs
// git here
const sshEnv = (cli: Awaited<ReturnType<typeof createCli>>) => {
  const ssh = join(cli.root, 'ssh')
  writeFileSync(ssh, '#!/bin/sh\nfor last; do :; done\neval "$last"\n', {
    mode: 0o755,
  })
  return { GIT_SSH_COMMAND: ssh, GIT_SSH_VARIANT: 'ssh' }
}

const update = (cli: Awaited<ReturnType<typeof createCli>>) =>
  cli.run(['skills', 'update'], { env: NO_TTY })

describe.concurrent('local-env skills update', () => {
  test('says so when no source offers skills', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('No source offers skills')
  })

  test('installs the skills of your profile, with a link for each agent', async () => {
    const { cli, skills } = await createSkillsCli()
    await using _ = cli

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Installed hello, for AI tools')
    expect(sharedSkills(cli)).toEqual(['hello'])
    expect(isLinked(cli, '.claude/skills', 'hello')).toBe(true)
    expect(cli.home.readJson('volumes/skills/installed.json')).toEqual({
      skills: {
        hello: {
          source: 'acme',
          repository: skills.dir,
          installedAt: expect.any(String),
          digest: expect.stringMatching(/^[0-9a-f]{64}$/),
        },
      },
    })
    expect(cli.home.readJson('volumes/skills/catalog.json')).toEqual({
      repositories: [
        {
          source: 'acme',
          repository: skills.dir,
          ref: null,
          fetchedAt: expect.any(String),
          commit: null,
          only: null,
          error: null,
          skills: [
            { name: 'hello', description: 'Does hello', path: 'skills/hello' },
            { name: 'world', description: 'Does world', path: 'skills/world' },
          ],
        },
      ],
    })
  })

  test('changes nothing when the skills are current', async () => {
    const { cli } = await createSkillsCli()
    await using _ = cli
    await update(cli)

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Skills up to date')
  })

  test('clones a repository again only when it has to', async () => {
    const { cli, skills, setRepositories } = await createSkillsCli()
    await using _ = cli
    const env = { ...NO_TTY, ...sshEnv(cli) }
    setRepositories(`[ssh://git.test${skills.dir}]`)
    const run = () => cli.run(['skills', 'update'], { env })
    const first = await run()
    expect(first.output).toContain('Installed hello')
    expect(first.output).not.toContain('(unchanged)')

    const same = await run()
    expect(same.output).toContain('2 skills (unchanged)')
    expect(same.output).toContain('Skills up to date')

    writeFileSync(join(sharedSkill(cli, 'hello'), 'SKILL.md'), 'edited\n')
    const edited = await run()
    expect(edited.output).toContain('Updated hello')
    expect(edited.output).not.toContain('(unchanged)')

    // A commit that touches no skill folder
    skills.commit({ 'src/app.ts': 'code\n' })
    const moved = await run()
    expect(moved.output).toContain('2 skills (unchanged)')
    expect(moved.output).toContain('Skills up to date')

    wantSkills(cli, ['hello', 'world'])
    const wanted = await run()
    expect(wanted.output).toContain('Installed world')

    skills.commit({ 'skills/hello/SKILL.md': skillFile('hello', 'Hi.') })
    const changed = await run()
    expect(changed.output).toContain('Updated hello')
    expect(changed.output).not.toContain('(unchanged)')
    expect(readSharedSkill(cli, 'hello')).toBe(skillFile('hello', 'Hi.'))
    // Six runs of the CLI
  }, 30_000)

  test('installs a changed skill again, over local edits', async () => {
    const { cli, skills } = await createSkillsCli()
    await using _ = cli
    await update(cli)
    writeFileSync(join(sharedSkill(cli, 'hello'), 'SKILL.md'), 'edited\n')

    const edited = await update(cli)

    expect(edited.output).toContain('Updated hello')
    expect(readSharedSkill(cli, 'hello')).toBe(skillFile('hello', 'Say hello.'))

    skills.commit({ 'skills/hello/SKILL.md': skillFile('hello', 'Hi.') })
    const changed = await update(cli)

    expect(changed.output).toContain('Updated hello')
    expect(readSharedSkill(cli, 'hello')).toBe(skillFile('hello', 'Hi.'))
  })

  test('installs a skill of your profile again when it was removed', async () => {
    const { cli } = await createSkillsCli()
    await using _ = cli
    await update(cli)
    rmSync(sharedSkill(cli, 'hello'), { recursive: true })
    rmSync(join(cli.root, 'user/.claude/skills/hello'))

    const result = await update(cli)

    expect(result.output).toContain('Installed hello, for AI tools')
    expect(sharedSkills(cli)).toEqual(['hello'])
  })

  test('removes a skill that your profile no longer installs', async () => {
    const { cli } = await createSkillsCli()
    await using _ = cli
    await update(cli)
    wantSkills(cli, [])

    const result = await update(cli)

    expect(result.output).toContain(
      'Removed hello: neither picked nor in your profile',
    )
    expect(result.output).toContain('1 skill removed')
    expect(sharedSkills(cli)).toEqual([])
    expect(isLinked(cli, '.claude/skills', 'hello')).toBe(false)
  })

  test('manages again a skill of a listed repository', async () => {
    const { cli } = await createSkillsCli()
    await using _ = cli
    await update(cli)
    cli.home.writeJson('volumes/skills/installed.json', { skills: {} })

    const result = await update(cli)

    expect(result.output).toContain(
      'Managing hello, from <TMP>/repos/acme-skills',
    )
    expect(
      Object.keys(
        cli.home.readJson<{ skills: object }>('volumes/skills/installed.json')
          .skills,
      ),
    ).toEqual(['hello'])
  })

  test('keeps a skill that no source offers any more', async () => {
    const { cli, setRepositories } = await createSkillsCli()
    await using _ = cli
    await update(cli)
    setRepositories('[]')

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('hello is no longer offered by a source')
    expect(sharedSkills(cli)).toEqual(['hello'])
    expect(
      Object.keys(
        cli.home.readJson<{ skills: object }>('volumes/skills/installed.json')
          .skills,
      ),
    ).toEqual(['hello'])
  })

  test('never replaces a skill installed outside local-env', async () => {
    const { cli } = await createSkillsCli()
    await using _ = cli
    mkdirSync(sharedSkill(cli, 'hello'), { recursive: true })
    writeFileSync(join(sharedSkill(cli, 'hello'), 'SKILL.md'), 'mine\n')

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain(
      'hello, for AI tools, is not installed: a skill with this name is already installed outside local-env',
    )
    expect(readSharedSkill(cli, 'hello')).toBe('mine\n')
  })

  test('drops the picks of a source that is gone', async () => {
    const { cli } = await createSkillsCli([])
    await using _ = cli
    cli.home.writeJson('volumes/skills/picked.json', {
      skills: ['skills-trial/hello', 'acme/world'],
    })

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain(
      'Dropped 1 pick of a source that is gone: skills-trial/hello',
    )
    expect(
      cli.home.readJson<{ skills: string[] }>('volumes/skills/picked.json')
        .skills,
    ).toEqual(['acme/world'])
    expect(sharedSkills(cli)).toEqual(['world'])
  })

  test('installs no skill that the manifest of the profile does not list', async () => {
    const { cli } = await createSkillsCli([])
    await using _ = cli
    seedSkillsSource(cli, 'name: beta\n', 'beta')
    wantSkills(cli, ['hello'], 'beta')

    const result = await update(cli)

    expect(result.output).toContain(
      'AI tools installs hello, but the manifest of its source lists no repository that offers it',
    )
    expect(sharedSkills(cli)).toEqual([])
  })

  test('installs a skill of another source that the profile names', async () => {
    const { cli } = await createSkillsCli([])
    await using _ = cli
    seedSkillsSource(cli, 'name: beta\n', 'beta')
    wantSkills(cli, ['acme/hello'], 'beta')

    const result = await update(cli)

    expect(result.output).toContain('Installed hello, for AI tools')
    expect(sharedSkills(cli)).toEqual(['hello'])
  })

  test('reports a repository that fails, and exits with 1', async () => {
    const { cli, setRepositories } = await createSkillsCli([])
    await using _ = cli
    setRepositories(`[${join(cli.root, 'missing')}]`)

    const result = await update(cli)

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('could not be fetched')
    const catalog = cli.home.readJson<{
      repositories: { error: { code: string } }[]
    }>('volumes/skills/catalog.json')
    expect(catalog.repositories[0]?.error.code).toBe(
      'SKILLS_LOCAL_PATH_NOT_FOUND',
    )
  })

  test('records each install for the company only', async () => {
    const { cli, skills } = await createSkillsCli()
    await using _ = cli

    await update(cli)

    expect(skillRecords(cli)).toEqual([
      expect.objectContaining({
        shared: false,
        'local_env.skill.action': 'install',
        'local_env.outcome': 'success',
        'local_env.private.skill': 'hello',
        'local_env.private.repository': skills.dir,
        'local_env.private.source': 'acme',
      }),
    ])
  })
})

describe.concurrent('local-env sources add, skills', () => {
  const createAddCli = async () => {
    const cli = await createCli({ dockhand: provisionedDockhand() })
    cli.home.seedConfig()
    machineReady(cli)
    return cli
  }

  test('installs the skills of your profile', async () => {
    await using cli = await createAddCli()
    const skills = createSkillsRepo(cli, 'acme-skills', { hello: 'Hi.' })
    const acme = cli.createSource('acme')
    acme.commit({
      'local-env.yml': `name: acme\nskills: [${skills.dir}]\n`,
      'ansible/ai_tools/meta/main.yml':
        'galaxy_info:\n  galaxy_tags: [profile]\ndependencies: []\n',
      'ansible/ai_tools/local-env.yml': 'label: AI tools\nskills: [hello]\n',
    })
    cli.home.writeJson('volumes/tools/profile.json', {
      profile: 'acme/ai_tools',
    })

    const result = await cli.run(['sources', 'add', acme.dir], { env: NO_TTY })

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Installed hello, for AI tools')
    expect(sharedSkills(cli)).toEqual(['hello'])
  })

  test('clones a repository once when nothing of it is installed', async () => {
    await using cli = await createAddCli()
    const skills = createSkillsRepo(cli, 'acme-skills', { hello: 'Hi.' })
    const acme = cli.createSource('acme')
    acme.commit({
      'local-env.yml': `name: acme\nskills: ['ssh://git.test${skills.dir}']\n`,
    })

    const result = await cli.run(['sources', 'add', acme.dir], {
      env: { ...NO_TTY, ...sshEnv(cli) },
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('1 skill (unchanged)')
  }, 30_000)

  test('refuses a source that lists a skill its repository does not have', async () => {
    await using cli = await createAddCli()
    const skills = createSkillsRepo(cli, 'acme-skills', { hello: 'Hi.' })
    const acme = cli.createSource('acme')
    acme.commit({
      'local-env.yml': `name: acme\nskills:\n  - source: ${skills.dir}\n    skills: [pdf]\n`,
    })

    const result = await cli.run(['sources', 'add', acme.dir], { env: NO_TTY })

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('has no skill named pdf')
    expect(cli.home.exists('volumes/sources/acme')).toBe(false)
    expect(sharedSkills(cli)).toEqual([])
  })
})

describe.concurrent('local-env sources remove, skills', () => {
  test('refreshes the catalog: its repositories go, its skills are kept', async () => {
    await using cli = await createCli({ dockhand: provisionedDockhand() })
    cli.home.seedConfig()
    machineReady(cli)
    const skills = createSkillsRepo(cli, 'acme-skills', { hello: 'Hi.' })
    const acme = cli.createSource('acme')
    acme.commit({
      'local-env.yml': `name: acme\nskills: [${skills.dir}]\n`,
      'ansible/ai_tools/meta/main.yml':
        'galaxy_info:\n  galaxy_tags: [profile]\ndependencies: []\n',
      'ansible/ai_tools/local-env.yml': 'label: AI tools\nskills: [hello]\n',
    })
    cli.home.writeJson('volumes/tools/profile.json', {
      profile: 'acme/ai_tools',
    })
    await cli.run(['sources', 'add', acme.dir], { env: NO_TTY })

    const result = await cli.run(['sources', 'remove', 'acme'], {
      env: NO_TTY,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('hello is no longer offered by a source')
    expect(
      cli.home.readJson<{ repositories: unknown[] }>(
        'volumes/skills/catalog.json',
      ).repositories,
    ).toEqual([])
    expect(sharedSkills(cli)).toEqual(['hello'])
  })
})

describe.concurrent('local-env update, skills', () => {
  test('says which skills wait, and installs none', async () => {
    const { cli, skills } = await createSkillsCli()
    await using _ = cli
    machineReady(cli)

    const result = await cli.run(['update', '--dry-run'], { env: NO_TTY })

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('local-env skills update')
    expect(sharedSkills(cli)).toEqual([])
    expect(skills.dir).toBeDefined()
  })
})

describe.concurrent('local-env install, skills', () => {
  test('installs the skills of the profile and the profiles it includes', async () => {
    await using cli = await createCli({ dockhand: provisionedDockhand() })
    cli.home.seedConfig()
    machineReady(cli)
    cli.bin.on('ansible-playbook', [])
    installAgent(cli, '.claude')
    const skills = createSkillsRepo(cli, 'acme-skills', {
      hello: 'Hi.',
      world: 'World.',
      other: 'Other.',
    })
    const acme = cli.createSource('acme', {
      roles: ['git', 'base', 'backend'],
    })
    acme.commit({
      'local-env.yml': `name: acme\nskills: [${skills.dir}]\n`,
      'ansible/backend/meta/main.yml':
        'galaxy_info:\n  galaxy_tags: [profile]\ndependencies: [base, git]\n',
      'ansible/backend/local-env.yml': 'skills: [hello]\n',
      'ansible/base/meta/main.yml':
        'galaxy_info:\n  galaxy_tags: [profile]\ndependencies: []\n',
      'ansible/base/local-env.yml': 'skills: [world]\n',
      // Not a profile: its skills are not installed
      'ansible/git/local-env.yml': 'skills: [other]\n',
    })
    await cli.run(['sources', 'add', acme.dir], { env: NO_TTY })
    // Offered, but no role installs it yet
    expect(sharedSkills(cli)).toEqual([])

    const result = await cli.run(['install', 'backend'], { env: NO_TTY })

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Installed hello, for Backend')
    expect(result.output).toContain('Installed world, for Base')
    expect(result.output).toContain('2 skills installed')
    expect(sharedSkills(cli)).toEqual(['hello', 'world'])
    expect(isLinked(cli, '.claude/skills', 'hello')).toBe(true)
  })
})

describe.concurrent('local-env doctor, skills', () => {
  test('reports a skill of your profile whose name is taken', async () => {
    const { cli } = await createSkillsCli()
    await using _ = cli
    machineReady(cli)
    mkdirSync(sharedSkill(cli, 'hello'), { recursive: true })
    writeFileSync(join(sharedSkill(cli, 'hello'), 'SKILL.md'), 'mine\n')
    await update(cli)

    const result = await cli.run(['doctor'])

    expect(result.output).toContain(
      'hello, for AI tools, is not installed: a skill with this name is already installed outside local-env',
    )
  })

  test('passes when the skills are managed', async () => {
    const { cli } = await createSkillsCli()
    await using _ = cli
    machineReady(cli)
    await update(cli)

    const result = await cli.run(['doctor'])

    expect(result.output).toContain('1 skill managed, from 1 repository')
  })
})

// The Skills page's calls, to a real `local-env agent` started by `start`,
// with the test's own HOME
describe.concurrent('local-env agent, skills', () => {
  const startedSkillsCli = async () => {
    const cli = await createCli({ dockhand: provisionedDockhand() })
    cli.home.seedConfig()
    cli.home.seedCertificate()
    machineReady(cli)
    installAgent(cli, '.claude')
    const skills = createSkillsRepo(cli, 'acme-skills', {
      hello: 'Say hello.',
      world: 'Say world.',
    })
    seedSkillsSource(cli, `name: acme\nskills: [${skills.dir}]\n`)
    wantSkills(cli, ['hello'])
    await update(cli)
    const started = await cli.run(['start'])
    expect(started.output).toContain('Dashboard agent started')
    const { port } = cli.home.readJson<{ port: number }>(
      'volumes/agent/agent.json',
    )
    const headers = {
      Authorization: `Bearer ${readFileSync(cli.home.path('volumes/agent/token'), 'utf8')}`,
    }
    const report = async () =>
      (await (
        await fetch(`http://127.0.0.1:${port}/skills`, { headers })
      ).json()) as SkillsReport
    const act = async (action: string, body: unknown) => {
      const response = await fetch(
        `http://127.0.0.1:${port}/skills/${action}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        },
      )
      return { status: response.status, ...(await response.json()) }
    }
    return { cli, skills, report, act }
  }

  test('reports the catalog, the agents and the skills on the Mac', async () => {
    const { cli, skills, report } = await startedSkillsCli()
    await using _ = cli

    expect(await report()).toEqual({
      agents: {
        shared: [],
        linked: [
          {
            id: 'claude-code',
            name: 'Claude Code',
            folder: '~/.claude/skills',
            on: true,
            links: 1,
            missing: 0,
          },
        ],
      },
      repositories: [
        {
          source: 'acme',
          repository: skills.dir,
          ref: null,
          fetchedAt: expect.any(String),
          error: null,
          skills: 2,
        },
      ],
      skills: [
        {
          name: 'hello',
          description: 'Does hello',
          source: 'acme',
          repository: skills.dir,
          state: 'installed',
          picked: false,
          wantedBy: ['AI tools'],
          folder: '~/.agents/skills/hello',
          agents: expect.arrayContaining(['Claude Code']),
          edited: false,
          installedAt: expect.any(String),
          commit: null,
          author: null,
          version: null,
          url: null,
          commitUrl: null,
        },
        {
          name: 'world',
          description: 'Does world',
          source: 'acme',
          repository: skills.dir,
          state: 'available',
          picked: false,
          wantedBy: [],
          folder: null,
          agents: [],
          edited: false,
          installedAt: null,
          commit: null,
          author: null,
          version: null,
          url: null,
          commitUrl: null,
        },
      ],
      noLongerOffered: [],
      others: [],
      clashes: [],
      unknown: [],
    })
  })

  test('reports a skill of a profile that no repository of its source offers', async () => {
    const { cli, report } = await startedSkillsCli()
    await using _ = cli
    wantSkills(cli, ['nowhere/world'])

    const { unknown } = await report()

    expect(unknown).toEqual([{ name: 'world', wantedBy: ['AI tools'] }])
  })

  test('offers a skill you kept again: its copy comes from the listed repository', async () => {
    const { cli, skills, report } = await startedSkillsCli()
    await using _ = cli
    // What Keep does: nothing manages the copy now
    cli.home.writeJson('volumes/skills/installed.json', { skills: {} })

    const { skills: catalog, others } = await report()

    expect(catalog.find(({ name }) => name === 'hello')?.state).toBe(
      'unmanaged',
    )
    // And the Other tab can adopt it: the source that lists its repository
    expect(others).toEqual([
      expect.objectContaining({
        name: 'hello',
        offer: { source: 'acme', repository: skills.dir },
      }),
    ])
  })

  test('reports a managed skill edited on the disk', async () => {
    const { cli, report } = await startedSkillsCli()
    await using _ = cli
    const file = join(sharedSkill(cli, 'hello'), 'SKILL.md')

    expect((await report()).skills[0]).toMatchObject({
      name: 'hello',
      edited: false,
    })
    writeFileSync(file, `${readFileSync(file, 'utf8')}\nMy own line.\n`)

    expect((await report()).skills[0]).toMatchObject({
      name: 'hello',
      edited: true,
    })
  })

  test('picks a skill, which the next update installs, and unpicks it, which it removes', async () => {
    const { cli, act, report } = await startedSkillsCli()
    await using _ = cli

    const picked = await act('pick', {
      name: 'world',
      source: 'acme',
      on: true,
    })

    expect(picked).toEqual({
      status: 200,
      ok: true,
      message: 'Picked world: the next install installs it',
    })
    expect(cli.home.readJson('volumes/skills/picked.json')).toEqual({
      skills: ['acme/world'],
    })
    // Nothing on the disk yet
    expect(sharedSkills(cli)).toEqual(['hello'])
    expect((await report()).skills[1]).toMatchObject({
      name: 'world',
      state: 'available',
      picked: true,
    })

    expect((await update(cli)).output).toContain('Installed world, for you')
    expect(sharedSkills(cli)).toEqual(['hello', 'world'])
    expect(isLinked(cli, '.claude/skills', 'world')).toBe(true)

    await act('pick', { name: 'world', source: 'acme', on: false })
    expect(sharedSkills(cli)).toEqual(['hello', 'world'])

    const removed = await update(cli)
    expect(removed.output).toContain(
      'Removed world: neither picked nor in your profile',
    )
    expect(sharedSkills(cli)).toEqual(['hello'])
    expect(isLinked(cli, '.claude/skills', 'world')).toBe(false)
    expect(
      skillRecords(cli)
        .filter(({ 'local_env.private.skill': skill }) => skill === 'world')
        .map((record) => record['local_env.skill.action']),
    ).toEqual(['install', 'remove'])
  })

  test('refuses what the page cannot send, and the remove of a skill of your profile', async () => {
    const { cli, act } = await startedSkillsCli()
    await using _ = cli

    const unknown = await act('pick', {
      name: 'world',
      source: 'other',
      on: true,
    })
    const wanted = await act('remove', { name: 'hello' })

    expect(unknown.status).toBe(400)
    expect(wanted).toMatchObject({ ok: false, error: { code: 'WANTED' } })
    expect(sharedSkills(cli)).toEqual(['hello'])
  })

  test('turns an agent with its own folder off and on', async () => {
    const { cli, act, report } = await startedSkillsCli()
    await using _ = cli

    const off = await act('agent', { agent: 'claude-code', on: false })

    expect(off).toMatchObject({ ok: true })
    expect(isLinked(cli, '.claude/skills', 'hello')).toBe(false)
    expect(sharedSkills(cli)).toEqual(['hello'])
    expect(cli.home.readJson('volumes/skills/agents.json')).toEqual({
      off: ['claude-code'],
    })

    const on = await act('agent', { agent: 'claude-code', on: true })

    expect(on).toMatchObject({
      ok: true,
      message: 'Claude Code turned on: 1 linked',
    })
    expect(isLinked(cli, '.claude/skills', 'hello')).toBe(true)
    expect((await report()).agents.linked[0]).toMatchObject({
      on: true,
      links: 1,
    })
  })

  test('keeps a skill that no source offers any more', async () => {
    const { cli, act, report } = await startedSkillsCli()
    await using _ = cli
    cli.home.writeJson('volumes/skills/catalog.json', { repositories: [] })

    expect((await report()).noLongerOffered.map(({ name }) => name)).toEqual([
      'hello',
    ])
    const kept = await act('keep', { name: 'hello' })

    expect(kept).toMatchObject({ ok: true })
    expect((await report()).others.map(({ name }) => name)).toEqual(['hello'])
  })
})
