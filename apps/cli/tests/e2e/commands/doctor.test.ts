import { TEST_DOMAIN } from '#cli-tests/support/factories/config.js'
import { provisionedDockhand } from '#cli-tests/support/factories/dockhand.js'
import { buildTemplate } from '#cli-tests/support/factories/template.js'
import { ansibleInstalled, machineReady } from '#cli-tests/support/machine.js'
import { ANSIBLE_CORE_VERSION } from '#cli/core/ansible.js'
import { createCli, type Cli } from '#cli-tests/support/run-cli.js'
import { fakeOtlp, spanAttribute } from '#cli-tests/support/fake-otlp.js'

// dnsmasq answers, the proxy runs and macOS resolves the probe host
const dnsWorking = (cli: Cli) => {
  machineReady(cli)
  cli.bin.on('dig', [], { stdout: '127.0.0.1\n' })
  cli.bin.on('dscacheutil', [], { stdout: 'ip_address: 127.0.0.1\n' })
  cli.bin.on('docker', ['compose', 'ps', '--services', 'nginx-proxy'], {
    stdout: 'nginx-proxy\n',
  })
}

describe.concurrent('local-env doctor', () => {
  test('passes the certificate, DNS and proxy checks', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.home.seedCertificate()
    dnsWorking(cli)

    const result = await cli.run(['doctor'])

    expect(result.output).toContain(`Domain ${TEST_DOMAIN}, probe host doctor.`)
    expect(result.output).toContain(`*.${TEST_DOMAIN} valid until 2126`)
    expect(result.output).toContain('dnsmasq config is valid.')
    expect(result.output).toContain(`dnsmasq resolves doctor.${TEST_DOMAIN}`)
    expect(result.output).toContain('nginx-proxy container is running.')
    expect(result.output).toContain(
      `ansible-core ${ANSIBLE_CORE_VERSION} installed`,
    )
    expect(result.output).toMatch(/\d+ passed, \d+ warning\(s\), \d+ failed/)
  })

  test('warns when its ansible-core is another version', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.home.seedCertificate()
    dnsWorking(cli)
    ansibleInstalled(cli, { version: '2.17.0 python 3.12' })

    const result = await cli.run(['doctor'])

    expect(result.output).toContain(
      `ansible-core is not installed as ${ANSIBLE_CORE_VERSION} with its pinned packages: \`local-env install\` updates it`,
    )
    // Doctor installs nothing
    expect(cli.bin.calls('uv')).toEqual([])
  })

  test('fails on a missing certificate', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    dnsWorking(cli)

    const result = await cli.run(['doctor'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain(
      `✗ No certificate for *.${TEST_DOMAIN}. Run \`local-env start\``,
    )
  })

  test('records what it found as checks, not as an error of local-env', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    dnsWorking(cli)
    using collector = fakeOtlp()

    const result = await cli.run(['doctor'], { env: collector.env })

    expect(result.exitCode).toBe(1)
    const [span] = await collector.waitForSpans(1)
    expect(span).toMatchObject({ status: { code: 1 }, events: [] })
    expect(spanAttribute(span, 'local_env.outcome')).toBe('success')
    expect(spanAttribute(span, 'process.exit.code')).toBe('1')
    expect(spanAttribute(span, 'local_env.doctor.failed')).toContain(
      'Certificates',
    )
    expect(spanAttribute(span, 'local_env.error.id')).toBeUndefined()
  })

  test('fails when dnsmasq does not answer', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()
    cli.home.seedCertificate()
    dnsWorking(cli)
    cli.bin.on('dig', [], { stdout: '' })

    const result = await cli.run(['doctor'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain(
      `✗ dnsmasq did not return 127.0.0.1 for doctor.${TEST_DOMAIN}`,
    )
  })

  test('warns about a source with new commits', async () => {
    await using cli = await createCli({ dockhand: provisionedDockhand() })
    cli.home.seedConfig()
    cli.home.seedCertificate()
    dnsWorking(cli)
    const acme = cli.createSource('acme')
    await cli.run(['sources', 'add', acme.dir])
    acme.commit({ 'docker/hello/README.md': 'hello\n' })

    const result = await cli.run(['doctor'])

    expect(result.output).toContain(
      '▲ acme: new commits available. Run `local-env update`.',
    )
  })

  test('warns about a Mac folder a template mounts but does not exist', async () => {
    await using cli = await createCli({ dockhand: provisionedDockhand() })
    cli.home.seedConfig()
    cli.home.seedCertificate()
    dnsWorking(cli)
    const acme = cli.createSource('acme', {
      templates: [
        buildTemplate({
          folder: 'php',
          compose: [
            'name: php',
            'services:',
            '  php:',
            '    image: php:8',
            '    volumes:',
            '      - ${HOST_HOME}/dev/php:/var/www',
            '',
          ].join('\n'),
        }),
      ],
    })
    await cli.run(['sources', 'add', acme.dir])

    const result = await cli.run(['doctor'])

    expect(result.output).toContain(
      "▲ acme/php mounts ~/dev/php, which doesn't exist",
    )
  })

  test('checks the default of a variable in a mounted Mac path, and skips a variable without one', async () => {
    await using cli = await createCli({ dockhand: provisionedDockhand() })
    cli.home.seedConfig()
    cli.home.seedCertificate()
    dnsWorking(cli)
    const acme = cli.createSource('acme', {
      templates: [
        buildTemplate({
          folder: 'tester',
          compose: [
            'name: tester',
            'services:',
            '  tester:',
            '    image: tester:1',
            '    volumes:',
            '      - ${HOST_HOME}/${CONFIG_DIR:-.config/tester}:/config',
            '      - ${HOST_HOME}/${DATA_DIR}/data:/data',
            '',
          ].join('\n'),
        }),
      ],
    })
    await cli.run(['sources', 'add', acme.dir])

    const result = await cli.run(['doctor'])

    expect(result.output).toContain(
      "▲ acme/tester mounts ~/.config/tester, which doesn't exist",
    )
    expect(result.output).not.toContain('mounts ~/${')
  })

  test('rejects an invalid --domain', async () => {
    await using cli = await createCli()

    const result = await cli.run(['doctor', '--domain', 'not a domain'])

    expect(result.exitCode).toBe(1)
    expect(result.output).toContain('Invalid domain "not a domain"')
  })
})
