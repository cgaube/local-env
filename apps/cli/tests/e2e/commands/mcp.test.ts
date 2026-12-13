import {
  agentFile,
  agentServers,
  installAgent,
  mcpRecords,
  seedSkillsSource,
  wantMcp,
  writeAgentFile,
} from '#cli-tests/support/mcp.js'
import { createCli } from '#cli-tests/support/run-cli.js'
import { readFileSync, writeFileSync } from 'fs'

const NO_TTY = { FAKE_PROMPTS_NO_TTY: '1' }

const MANIFEST = (extra = '') => `name: acme
mcpServers:
  - name: docs
    url: https://docs.example.com/mcp
    description: The docs
  - name: files
    command: npx
    args: [-y, "@acme/files-mcp@1.0.0"]
    env: { ROOT: /tmp }
${extra}`

// A Mac with Claude Code and Cursor, and a source with two servers, one of
// which your profile (AI tools) installs
const createMcpCli = async (wanted = ['docs'], manifest = MANIFEST()) => {
  const cli = await createCli()
  cli.home.seedConfig()
  installAgent(cli, '.claude')
  installAgent(cli, '.cursor')
  const source = seedSkillsSource(cli, manifest)
  wantMcp(cli, wanted)
  return { cli, setManifest: source.setManifest }
}

type TestCli = Awaited<ReturnType<typeof createCli>>
const update = (cli: TestCli) => cli.run(['mcp', 'update'], { env: NO_TTY })

const DOCS = { type: 'http', url: 'https://docs.example.com/mcp' }

describe.concurrent('local-env mcp update', () => {
  test('says so when no source offers MCP servers', async () => {
    await using cli = await createCli()
    cli.home.seedConfig()

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('No source offers MCP servers')
  })

  test('writes the servers of your profile into each agent, and keeps the rest of the file', async () => {
    const { cli } = await createMcpCli()
    await using _ = cli
    writeAgentFile(cli, 'claude-code', {
      numStartups: 7,
      mcpServers: { mine: { command: 'mine' } },
    })

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('installed docs in Claude Code, Cursor')
    expect(agentServers(cli, 'claude-code')).toEqual({
      mine: { command: 'mine' },
      docs: DOCS,
    })
    expect(
      JSON.parse(readFileSync(agentFile(cli, 'claude-code'), 'utf8'))
        .numStartups,
    ).toBe(7)
    expect(agentServers(cli, 'cursor')).toEqual({
      docs: { url: 'https://docs.example.com/mcp' },
    })
    expect(cli.home.readJson('volumes/mcp/installed.json')).toEqual({
      servers: {
        docs: {
          source: 'acme',
          installedAt: expect.any(String),
          agents: {
            'claude-code': expect.stringMatching(/^[0-9a-f]{64}$/),
            cursor: expect.stringMatching(/^[0-9a-f]{64}$/),
          },
        },
      },
    })
  })

  test('says how many servers wait when no agent is found yet', async () => {
    const cli = await createCli()
    await using _ = cli
    cli.home.seedConfig()
    seedSkillsSource(cli, MANIFEST())
    wantMcp(cli, ['docs', 'files'])

    const result = await update(cli)

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('no agent found yet, 2 servers waiting')
    expect(cli.home.exists('volumes/mcp/installed.json')).toBe(false)

    const doctor = await cli.run(['doctor'], { env: NO_TTY })
    expect(doctor.output).toContain('2 MCP servers wait for an agent')
  })

  test('picks up an agent that appears later', async () => {
    const cli = await createCli()
    await using _ = cli
    cli.home.seedConfig()
    seedSkillsSource(cli, MANIFEST())
    wantMcp(cli, ['docs'])
    await update(cli)

    installAgent(cli, '.cursor')
    const result = await update(cli)

    expect(result.output).toContain('installed docs in Cursor')
    expect(agentServers(cli, 'cursor')).toHaveProperty('docs')
  })

  test('writes it again when the source changes the definition', async () => {
    const { cli, setManifest } = await createMcpCli()
    await using _ = cli
    await update(cli)

    setManifest(MANIFEST().replace('docs.example.com', 'docs.example.org'))
    const result = await update(cli)

    expect(result.output).toContain('updated docs in Claude Code, Cursor')
    expect(agentServers(cli, 'claude-code').docs).toEqual({
      type: 'http',
      url: 'https://docs.example.org/mcp',
    })
  })

  test('writes it again when the employee edited the entry', async () => {
    const { cli } = await createMcpCli()
    await using _ = cli
    await update(cli)
    const path = agentFile(cli, 'claude-code')
    const file = JSON.parse(readFileSync(path, 'utf8'))
    file.mcpServers.docs.url = 'https://elsewhere.example.com'
    writeFileSync(path, JSON.stringify(file))

    const result = await update(cli)

    expect(result.output).toContain('edited by hand: docs in Claude Code')
    expect(agentServers(cli, 'claude-code').docs).toEqual(DOCS)
  })

  test('leaves an entry of the employee that has the same name and another definition', async () => {
    const { cli } = await createMcpCli()
    await using _ = cli
    writeAgentFile(cli, 'claude-code', {
      mcpServers: { docs: { command: 'my-docs' } },
    })

    const result = await update(cli)

    expect(result.output).toContain('an entry with this name is already there')
    expect(agentServers(cli, 'claude-code').docs).toEqual({
      command: 'my-docs',
    })
    expect(agentServers(cli, 'cursor').docs).toBeDefined()
    const doctor = await cli.run(['doctor'], { env: NO_TTY })
    expect(doctor.output).toContain(
      'docs in Claude Code: an entry with this name',
    )
  })

  test('takes over an entry that is the same as the source offers, and writes nothing', async () => {
    const { cli } = await createMcpCli()
    await using _ = cli
    writeAgentFile(cli, 'claude-code', { mcpServers: { docs: DOCS } })

    const result = await update(cli)

    expect(result.output).not.toContain('already there')
    expect(cli.home.readJson('volumes/mcp/installed.json')).toMatchObject({
      servers: { docs: { agents: { 'claude-code': expect.any(String) } } },
    })
  })

  test('removes what no profile wants now, and keeps the entries of the employee', async () => {
    const { cli } = await createMcpCli()
    await using _ = cli
    writeAgentFile(cli, 'claude-code', {
      mcpServers: { mine: { command: 'mine' } },
    })
    await update(cli)

    wantMcp(cli, ['files'])
    const result = await update(cli)

    expect(result.output).toContain('removed docs in Claude Code, Cursor')
    expect(Object.keys(agentServers(cli, 'claude-code')).sort()).toEqual([
      'files',
      'mine',
    ])
  })

  test('removes the entries of an agent that the employee turned off', async () => {
    const { cli } = await createMcpCli()
    await using _ = cli
    await update(cli)
    cli.home.write(
      'volumes/mcp/agents.json',
      JSON.stringify({ off: ['cursor'] }),
    )

    const result = await update(cli)

    expect(result.output).toContain('removed docs in Cursor')
    expect(agentServers(cli, 'cursor')).toEqual({})
    expect(agentServers(cli, 'claude-code')).toHaveProperty('docs')
  })

  test('installs the server of the first source when two offer the same name', async () => {
    const { cli } = await createMcpCli(['docs', 'other/docs'])
    await using _ = cli
    seedSkillsSource(
      cli,
      'name: other\nmcpServers:\n  - name: docs\n    url: https://other.example.com/mcp\n',
      'other',
    )

    const result = await update(cli)

    expect(result.output).toContain('docs is offered by acme and other')
    expect(agentServers(cli, 'claude-code').docs).toEqual(DOCS)
  })

  test('skips a server whose secret its source does not declare, and installs the others', async () => {
    const { cli } = await createMcpCli(
      ['docs', 'private'],
      MANIFEST(
        '  - name: private\n    url: https://p.example.com/mcp\n    headers: { Authorization: "Bearer ${secret:TOKEN}" }\n',
      ),
    )
    await using _ = cli

    const result = await update(cli)

    expect(result.output).toContain('private is not installed')
    expect(result.output).toContain('does not declare')
    expect(Object.keys(agentServers(cli, 'claude-code'))).toEqual(['docs'])
  })

  test('records what it did for the company only', async () => {
    const { cli } = await createMcpCli()
    await using _ = cli

    await update(cli)

    expect(mcpRecords(cli)).toEqual([
      expect.objectContaining({
        shared: false,
        'local_env.mcp.action': 'install',
        'local_env.mcp.agent': 'claude-code',
        'local_env.outcome': 'success',
      }),
      expect.objectContaining({ 'local_env.mcp.agent': 'cursor' }),
    ])
  })
})
