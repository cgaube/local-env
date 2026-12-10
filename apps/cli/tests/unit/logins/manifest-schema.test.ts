import { readFileSync } from 'fs'
import { join } from 'path'
import { LOGIN_TYPES } from '#cli/logins/index.js'
import { isValidLoginName } from '#cli/logins/declared.js'
import { isValidSecretName } from '#cli/logins/secrets.js'
import {
  isRoleName,
  isSkillName,
  isValidSourceName,
} from '#services/dashboard/source-manifest.js'

// schemas/source-manifest.json helps authors write local-env.yml in their
// editor. It must follow what the CLI accepts. Tests run from the root.
const schema = JSON.parse(
  readFileSync(join(process.cwd(), 'schemas/source-manifest.json'), 'utf8'),
)

describe('schemas/source-manifest.json', () => {
  test('has the same name rules as the CLI', () => {
    const names = new RegExp(schema.properties.name.pattern)
    const logins = new RegExp(schema.properties.logins.propertyNames.pattern)
    for (const name of ['acme', 'acme-2', '0day', '', '-a', 'Acme', 'a_b']) {
      expect(names.test(name)).toBe(isValidSourceName(name))
      expect(logins.test(name)).toBe(isValidLoginName(name))
    }
  })

  test('has the same rule as the CLI for the names of the secrets', () => {
    const secrets = new RegExp(schema.properties.secrets.propertyNames.pattern)
    for (const name of [
      'github_token',
      'DB_PASSWORD',
      '_x',
      '2fa',
      'a-b',
      'local_env',
      'LOCAL_ENV_X',
      'ansible_user',
      'ansible',
    ]) {
      expect(secrets.test(name)).toBe(isValidSecretName(name))
    }
  })

  test('has the same rule as the CLI for the roles of the bootstrap', () => {
    const roles = new RegExp(schema.properties.bootstrap.items.pattern)
    for (const name of [
      'acme.platform.aws_access',
      'vpn',
      'my-role',
      '../vpn',
      'a/b',
      '',
      '.hidden',
    ]) {
      expect(roles.test(name)).toBe(isRoleName(name))
    }
  })

  test('has the same rule as the CLI for the names of the skills', () => {
    const skills = new RegExp(schema.definitions.skillName.pattern)
    for (const name of [
      'pdf',
      'code-review',
      'a.b_c',
      'PDF',
      '-x',
      '',
      'a/b',
    ]) {
      expect(skills.test(name)).toBe(isSkillName(name))
    }
  })

  test('lists every type of login, each with its fields', () => {
    const types = LOGIN_TYPES.map(({ type }) => type)
    const { login } = schema.definitions

    expect(login.properties.type.enum).toEqual(types)
    expect(
      login.allOf.map(
        (branch: { if: { properties: { type: { const: string } } } }) =>
          branch.if.properties.type.const,
      ),
    ).toEqual(types)
    for (const type of types) {
      expect(schema.definitions[type]?.properties.type.const).toBe(type)
    }
  })
})
