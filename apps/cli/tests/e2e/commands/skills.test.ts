import { mkdirSync, rmSync, writeFileSync } from 'fs'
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

    expect(result.output).toContain('Removed hello: no longer in your profile')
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
