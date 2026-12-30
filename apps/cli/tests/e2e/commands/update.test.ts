import packageJson from '#package.json' with { type: 'json' }
import { fakeFormula } from '#cli-tests/support/fake-formula.js'
import { dockerStopped } from '#cli-tests/support/machine.js'
import { createCli } from '#cli-tests/support/run-cli.js'
import {
  createLinkedStack,
  MAIL_V1,
  MAIL_V2,
} from '#cli-tests/support/stacks.js'

const compose = (args: string[]) => (call: { args: string[] }) =>
  call.args[0] === 'compose' && args.every((arg) => call.args.includes(arg))

// A linked stack whose template changed
const createOutdated = async () => {
  const linked = await createLinkedStack()
  linked.publish(MAIL_V2)
  return linked
}

// A profile whose collection needs geerlingguy.mac from Galaxy
const GALAXY_FILES = {
  'ansible/profiles/galaxy.yml': [
    'namespace: acme',
    'name: profiles',
    'dependencies:',
    '  geerlingguy.mac: ">=5.0.0,<6.0.0"',
    '',
  ].join('\n'),
  'ansible/profiles/roles/backend/meta/main.yml': [
    'galaxy_info:',
    '  galaxy_tags: [profile]',
    'dependencies: [geerlingguy.mac.dock]',
    '',
  ].join('\n'),
}

describe.concurrent('local-env update', () => {
  test('--dry-run lists the changes and touches nothing', async () => {
    const { cli, stack } = await createOutdated()
    await using _ = cli

    const result = await cli.run(['update', '--dry-run'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Apps changed: mail')
    expect(result.output).toContain('Dry run: nothing was changed')
    expect(stack().content).toBe(MAIL_V1)
    const calls = cli.bin.calls('docker')
    expect(calls.some(compose(['pull']))).toBe(false)
  })

  test('updates the core stack, and only says which apps changed', async () => {
    const { cli, stack } = await createOutdated()
    await using _ = cli

    const result = await cli.run(['update'])

    expect(result.exitCode).toBe(0)
    const calls = cli.bin.calls('docker')
    expect(calls.some(compose(['pull', '--ignore-buildable']))).toBe(true)
    expect(calls.some(compose(['build', '--pull']))).toBe(true)
    expect(calls.some(compose(['up', '--remove-orphans']))).toBe(true)
    // Never the images of other projects
    expect(calls.some((call) => call.args.includes('prune'))).toBe(false)
    expect(result.output).toContain('Apps changed: mail')
    expect(result.output).toContain('local-env apps update')
    expect(stack().content).toBe(MAIL_V1)
  })

  test('removes the images the core services left behind, only those', async () => {
    const { cli } = await createLinkedStack()
    await using _ = cli
    cli.bin.on('docker', ['compose', 'images'], { stdout: 'aaa\nbbb\n' })
    cli.bin.on('docker', ['images', '--filter', 'dangling=true'], {
      stdout: 'sha256:aaa\nsha256:other\n',
    })
    cli.bin.on('docker', ['image', 'rm'])

    const result = await cli.run(['update'])

    expect(result.exitCode).toBe(0)
    const removed = cli.bin
      .calls('docker')
      .filter((call) => call.args[0] === 'image')
    expect(removed.map((call) => call.args)).toEqual([['image', 'rm', 'aaa']])
  })

  test('says which tools wait for install, and runs no playbook', async () => {
    const { cli } = await createLinkedStack({ files: GALAXY_FILES })
    await using _ = cli
    cli.home.writeJson('volumes/tools/profile.json', {
      profile: 'acme/acme.profiles.backend',
    })

    const result = await cli.run(['update'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Tools to install: Backend')
    expect(result.output).toContain('local-env install')
    expect(cli.bin.calls('ansible-playbook')).toEqual([])
    expect(cli.bin.calls('ansible-galaxy')).toEqual([])
  })

  test('says when nothing is new', async () => {
    const { cli } = await createLinkedStack()
    await using _ = cli

    const result = await cli.run(['update'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('Nothing new in your sources')
  })

  test('fails when Docker is not running', async () => {
    const { cli } = await createLinkedStack()
    await using _ = cli
    dockerStopped(cli.bin)

    const result = await cli.run(['update'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('Docker is not running')
  })
})

// Docker is stopped: the update stops right after its first step, local-env
describe.concurrent('local-env update, of local-env itself', () => {
  test('upgrades it with Homebrew, then hands over to the new version', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')
    cli.bin.on('brew', ['list', 'local-env'])
    cli.bin.on('brew', ['update'])
    cli.bin.on('brew', ['upgrade', 'local-env'])
    cli.bin.on('local-env', ['update'])

    const result = await cli.run(['update'], { env: formula.env })

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain(
      `local-env 99.0.0 is out (you have ${packageJson.version})`,
    )
    expect(result.output).toContain('Upgraded to local-env 99.0.0')
    // brew update first, or brew upgrade can miss the new version
    const brew = cli.bin.calls('brew').map((call) => call.args)
    expect(brew.slice(-2)).toEqual([['update'], ['upgrade', 'local-env']])
    expect(result.output).toContain('Continuing with local-env 99.0.0')
    // The rest of the update runs on the new version, with the same options
    const [next] = cli.bin.calls('local-env')
    expect(next?.args).toEqual(['update'])
    expect(next?.env.LOCAL_ENV_UPDATED_FROM).toBe(packageJson.version)
    // under this process's command lock
    expect(next?.env.LOCAL_ENV_COMMAND_LOCK_HELD).toBe('1')
    expect(cli.bin.calls('docker')).toEqual([])
  })

  test('fails with the new version', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')
    cli.bin.on('brew', ['list', 'local-env'])
    cli.bin.on('brew', ['update'])
    cli.bin.on('brew', ['upgrade', 'local-env'])
    cli.bin.on('local-env', ['update'], { exitCode: 1 })

    const result = await cli.run(['update'], { env: formula.env })

    expect(result.exitCode).toBe(1)
  })

  test('goes on when this is the latest version', async () => {
    await using cli = await createCli()
    using formula = fakeFormula(packageJson.version)
    dockerStopped(cli.bin)

    const result = await cli.run(['update'], { env: formula.env })

    expect(result.output).toContain(
      `local-env ${packageJson.version} is the latest`,
    )
    expect(cli.bin.calls('brew')).toEqual([])
    expect(result.output).toContain('Docker is not running')
  })

  test('says where to download it when brew did not install it', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')
    cli.bin.on('brew', ['list', 'local-env'], { exitCode: 1 })
    dockerStopped(cli.bin)

    const result = await cli.run(['update'], { env: formula.env })

    expect(result.output).toContain(
      'Not installed with Homebrew: download local-env 99.0.0 from https://github.com/cgaube/local-env/releases/latest',
    )
    expect(cli.bin.calls('local-env')).toEqual([])
  })

  test('only says a new version is out with --dry-run', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')
    dockerStopped(cli.bin)

    const result = await cli.run(['update', '--dry-run'], { env: formula.env })

    expect(result.output).toContain('Not installed (dry run)')
    expect(cli.bin.calls('brew')).toEqual([])
  })

  test('the new version says where it came from, and checks no more', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')
    dockerStopped(cli.bin)

    const result = await cli.run(['update'], {
      env: { ...formula.env, LOCAL_ENV_UPDATED_FROM: '0.1.0' },
    })

    expect(result.output).toContain(
      `Updated from 0.1.0 to ${packageJson.version}`,
    )
    expect(formula.requests()).toBe(0)
  })

  test('warns when Homebrew installed the same version', async () => {
    await using cli = await createCli()
    using formula = fakeFormula('99.0.0')
    dockerStopped(cli.bin)

    const result = await cli.run(['update'], {
      env: { ...formula.env, LOCAL_ENV_UPDATED_FROM: packageJson.version },
    })

    expect(result.output).toContain('Homebrew did not install a new version')
    expect(result.output).not.toContain('Updated from')
  })

  test('says it could not check when the formula is out of reach', async () => {
    await using cli = await createCli()
    dockerStopped(cli.bin)

    // The default formula URL of the tests: nothing listens there
    const result = await cli.run(['update'])

    expect(result.output).toContain("Couldn't check for a new version")
  })
})
