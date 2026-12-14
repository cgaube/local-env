import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  fillMcpSecrets,
  isValidSourceName,
  mcpSecretNames,
  readSourceManifest,
  SourceManifestError,
  tryReadSourceManifest,
} from '#services/dashboard/source-manifest.js'

// A source folder with this local-env.yml, or none
const sourceWith = (manifest?: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'local-env-manifest-'))
  if (manifest !== undefined)
    writeFileSync(join(dir, 'local-env.yml'), manifest)
  return dir
}

describe('isValidSourceName', () => {
  test.each(['acme', 'acme-2', '0day'])('accepts %p', (name) => {
    expect(isValidSourceName(name)).toBe(true)
  })

  test.each(['', '-acme', 'Acme', 'acme_templates', 'acme.git'])(
    'rejects %p',
    (name) => {
      expect(isValidSourceName(name)).toBe(false)
    },
  )
})

describe('readSourceManifest', () => {
  test('is null without a manifest', () => {
    expect(readSourceManifest(sourceWith())).toBeNull()
  })

  test('reads the name, the label and the logins', () => {
    const dir = sourceWith(
      [
        'name: acme-platform',
        'label: "  Acme Platform "',
        'logins:',
        '  ghcr: { type: registry, host: ghcr.io }',
      ].join('\n'),
    )

    expect(readSourceManifest(dir)).toEqual({
      name: 'acme-platform',
      label: 'Acme Platform',
      logins: { ghcr: { type: 'registry', host: 'ghcr.io' } },
      secrets: {},
      bootstrap: [],
      skills: [],
      mcpServers: [],
    })
  })

  test('needs only a name', () => {
    expect(readSourceManifest(sourceWith('name: acme'))).toEqual({
      name: 'acme',
      label: null,
      logins: {},
      secrets: {},
      bootstrap: [],
      skills: [],
      mcpServers: [],
    })
  })

  test('reads the bootstrap roles, each once', () => {
    const dir = sourceWith(
      'name: acme\nbootstrap: [acme.platform.aws_access, vpn, vpn]',
    )

    expect(readSourceManifest(dir)?.bootstrap).toEqual([
      'acme.platform.aws_access',
      'vpn',
    ])
  })

  test('reads the skill repositories', () => {
    const dir = sourceWith(
      [
        'name: acme',
        'skills:',
        '  - vercel-labs/agent-skills',
        '  - source: anthropics/skills',
        '    skills: [pdf, docx, pdf]',
        '    ref: v1.4.0',
      ].join('\n'),
    )

    expect(readSourceManifest(dir)?.skills).toEqual([
      { source: 'vercel-labs/agent-skills', skills: null, ref: null },
      { source: 'anthropics/skills', skills: ['pdf', 'docx'], ref: 'v1.4.0' },
    ])
  })

  test.each([
    [
      'name: acme\nskills: { repositories: [a/b] }',
      'skills must be a list of repositories',
    ],
    [
      'name: acme\nskills: [{ skills: [pdf] }]',
      'skills[0] must be a repository, or a mapping with a source',
    ],
    [
      'name: acme\nskills: [{ source: a/b, skills: pdf }]',
      'skills[0].skills must be a list of skill names',
    ],
    [
      'name: acme\nskills: [{ source: a/b, skills: [PDF] }]',
      'skills[0].skills must be a list of skill names',
    ],
    [
      'name: acme\nskills: [{ source: a/b, branch: main }]',
      'skills[0] has no field "branch"',
    ],
    ['name: acme\nskills: [a/b, { source: a/b }]', 'skills lists a/b twice'],
  ])('rejects the skills of %p', (manifest, message) => {
    expect(() => readSourceManifest(sourceWith(manifest))).toThrow(message)
  })

  test.each([
    [
      'label: Acme',
      'name must be lowercase letters, digits and dashes (missing)',
    ],
    [
      'name: Acme',
      'name must be lowercase letters, digits and dashes ("Acme")',
    ],
    ['name: acme\nlabel: [a]', 'label must be text'],
    ['name: acme\nlogins: [ghcr]', 'logins must be a mapping of login names'],
    ['name: acme\nbootstrap: vpn', 'bootstrap must be a list of role names'],
    [
      'name: acme\nbootstrap: ["../vpn"]',
      'bootstrap must be a list of role names',
    ],
    ['- acme', 'must be a mapping with a name'],
    ['name: [', 'is not valid YAML'],
  ])('rejects %p', (manifest, message) => {
    const dir = sourceWith(manifest)

    expect(() => readSourceManifest(dir)).toThrow(SourceManifestError)
    expect(() => readSourceManifest(dir)).toThrow(message)
  })
})

describe('tryReadSourceManifest', () => {
  test('is null for a manifest that is not valid', () => {
    expect(tryReadSourceManifest(sourceWith('name: Acme'))).toBeNull()
  })
})

describe('mcpServers', () => {
  const read = (yaml: string) =>
    readSourceManifest(sourceWith(yaml))!.mcpServers

  test('reads a remote and a local server', () => {
    expect(
      read(
        'name: acme\nmcpServers:\n  - { name: docs, url: "https://d.test/mcp", login: oauth }\n  - { name: files, command: npx, args: [-y, x], env: { A: b } }\n',
      ),
    ).toEqual([
      expect.objectContaining({
        name: 'docs',
        transport: 'http',
        url: 'https://d.test/mcp',
        login: 'oauth',
      }),
      expect.objectContaining({
        name: 'files',
        command: 'npx',
        args: ['-y', 'x'],
        env: { A: 'b' },
      }),
    ])
  })

  test.each([
    ['both a url and a command', '{ name: a, url: "https://x", command: y }'],
    ['neither', '{ name: a }'],
    ['a bad name', '{ name: A_b, url: "https://x" }'],
    ['an unknown field', '{ name: a, url: "https://x", token: t }'],
    ['headers on a local server', '{ name: a, command: y, headers: {} }'],
  ])('refuses %s', (_, entry) => {
    expect(() => read(`name: acme\nmcpServers:\n  - ${entry}\n`)).toThrow(
      SourceManifestError,
    )
  })

  test('finds and fills the secrets of a server', () => {
    const [server] = read(
      'name: acme\nmcpServers:\n  - name: a\n    url: "https://x"\n    headers: { Authorization: "Bearer ${secret:TOKEN}" }\n',
    )
    expect(mcpSecretNames(server!)).toEqual(['TOKEN'])
    expect(fillMcpSecrets(server!, { TOKEN: 's3' }).headers).toEqual({
      Authorization: 'Bearer s3',
    })
  })
})
