import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  isValidSourceName,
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
      skills: { required: [], repositories: [] },
    })
  })

  test('needs only a name', () => {
    expect(readSourceManifest(sourceWith('name: acme'))).toEqual({
      name: 'acme',
      label: null,
      logins: {},
      secrets: {},
      bootstrap: [],
      skills: { required: [], repositories: [] },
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

  test('reads the skill repositories and the required skills', () => {
    const dir = sourceWith(
      [
        'name: acme',
        'skills:',
        '  required: [code-review, code-review]',
        '  repositories:',
        '    - vercel-labs/agent-skills',
        '    - source: anthropics/skills',
        '      skills: [pdf, docx]',
        '      ref: v1.4.0',
      ].join('\n'),
    )

    expect(readSourceManifest(dir)?.skills).toEqual({
      required: ['code-review'],
      repositories: [
        { source: 'vercel-labs/agent-skills', skills: null, ref: null },
        { source: 'anthropics/skills', skills: ['pdf', 'docx'], ref: 'v1.4.0' },
      ],
    })
  })

  test.each([
    ['name: acme\nskills: [pdf]', 'skills must be a mapping'],
    [
      'name: acme\nskills: { telemetry: true }',
      'skills has no field "telemetry"',
    ],
    [
      'name: acme\nskills: { required: [PDF] }',
      'skills.required must be a list of skill names',
    ],
    [
      'name: acme\nskills: { repositories: a/b }',
      'skills.repositories must be a list',
    ],
    [
      'name: acme\nskills: { repositories: [{ skills: [pdf] }] }',
      'skills.repositories[0] must be a repository, or a mapping with a source',
    ],
    [
      'name: acme\nskills: { repositories: [{ source: a/b, skills: pdf }] }',
      'skills.repositories[0].skills must be a list of skill names',
    ],
    [
      'name: acme\nskills: { repositories: [{ source: a/b, branch: main }] }',
      'skills.repositories[0] has no field "branch"',
    ],
    [
      'name: acme\nskills: { repositories: [a/b, { source: a/b }] }',
      'skills.repositories lists a/b twice',
    ],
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
