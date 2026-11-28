import {
  anonymizeRecords,
  errorId,
  anonymizeText,
  type Names,
} from '#cli/telemetry/anonymize.js'
import type { ReadRecord } from '#cli/telemetry/otlp.js'

const names: Names = {
  sources: ['local-env-logins', 'Acme platform'],
  logins: ['ministack', 'ecr', 'acme-prod-aws'],
  domain: 'acme.test',
}

describe('anonymizeText', () => {
  test('takes out the names of sources, logins, hosts and AWS accounts', () => {
    expect(
      anonymizeText(
        '000000000000.dkr.ecr.us-east-1.amazonaws.com: the registry rejects the token from ministack: Authentication token rejected (HTTP 400). Check that ministack is logged in to the account of 000000000000.dkr.ecr.us-east-1.amazonaws.com, then run `local-env login local-env-logins/ecr`.',
        names,
      ),
    ).toBe(
      '<host>: the registry rejects the token from <login>: Authentication token rejected (HTTP 400). Check that <login> is logged in to the account of <host>, then run `local-env login <source>/<login>`.',
    )
  })

  test('keeps words, public services and what names nothing', () => {
    expect(
      anonymizeText(
        'aws ecr get-login-password failed for ghcr.io (exit 1) in local-env 0.11.1',
        names,
      ),
    ).toBe(
      'aws ecr get-login-password failed for ghcr.io (exit 1) in local-env 0.11.1',
    )
  })

  test('takes out the domain, account ids and source labels', () => {
    expect(
      anonymizeText(
        'mail.acme.test and acme.test unreachable; Acme platform needs acme-prod-aws (123456789012)',
        names,
      ),
    ).toBe(
      '<host> and <domain> unreachable; <source> needs <login> (<aws-account>)',
    )
  })
})

describe('anonymizeText, beyond names', () => {
  test.each([
    ['ENOENT: ~/work/acme-billing-api/docker/compose.yaml', 'ENOENT: <path>'],
    ['cannot read /Volumes/AcmeShare/infra/stack.yml', 'cannot read <path>'],
    [
      'GET https://ghcr.io/v2/acme/api/manifests/latest?scope=acme%2Fapi&service=ghcr.io failed',
      'GET https://ghcr.io/v2/acme/api/manifests/latest?<query> failed',
    ],
    ['connect ECONNREFUSED 10.20.3.14:5432', 'connect ECONNREFUSED <ip>:5432'],
    [
      'not allowed to assume arn:aws:iam::123456789012:role/acme-platform-dev',
      'not allowed to assume <arn>',
    ],
  ])('%s', (message, expected) => {
    expect(anonymizeText(message, names)).toBe(expected)
  })

  test('keeps a URL without a query, and versions', () => {
    expect(
      anonymizeText('see https://ghcr.io/v2/ in local-env 0.11.1', names),
    ).toBe('see https://ghcr.io/v2/ in local-env 0.11.1')
  })
})

describe('anonymizeRecords', () => {
  test('drops the private attributes and cleans the error messages', () => {
    const record: ReadRecord = {
      kind: 'span',
      name: 'command',
      traceId: '0af7651916cd43dd8448eb211c80319c',
      spanId: 'b7ad6b7169203331',
      start: 0,
      end: 1,
      status: 'error',
      attributes: {
        'local_env.command': 'login',
        'local_env.private.source': 'local-env-logins',
      },
      events: [
        {
          name: 'exception',
          time: 1,
          attributes: {
            'exception.message': 'ministack is logged out',
            'local_env.private.login': 'ministack',
          },
        },
      ],
      resource: {
        version: '1.0.0',
        environment: 'production',
        installId: 'install-1',
        osVersion: '25.1.0',
        arch: 'arm64',
        shared: true,
      },
    }

    const [clean] = anonymizeRecords([record], names)

    expect(clean).toMatchObject({
      attributes: { 'local_env.command': 'login' },
      events: [
        { attributes: { 'exception.message': '<login> is logged out' } },
      ],
    })
    expect(JSON.stringify(clean)).not.toContain('local_env.private')
  })
})

describe('errorId', () => {
  test('is the same for the same error with other names, numbers and paths', () => {
    const one = errorId(
      'login',
      'Error',
      '111111111111.dkr.ecr.us-east-1.amazonaws.com: the registry rejects the token from ministack (HTTP 400), see ~/.aws/config',
      names,
    )
    const other = errorId(
      'login',
      'Error',
      '222222222222.dkr.ecr.eu-west-1.amazonaws.com: the registry rejects the token from acme-prod-aws (HTTP 403), see /etc/aws/config',
      names,
    )

    expect(one).toMatch(/^[0-9a-f]{16}$/)
    expect(other).toBe(one)
  })

  test('tells apart other commands, types and messages', () => {
    const id = errorId('start', 'Error', 'Exited with code 1', names)

    expect(errorId('stop', 'Error', 'Exited with code 1', names)).not.toBe(id)
    expect(errorId('start', 'TypeError', 'Exited with code 1', names)).not.toBe(
      id,
    )
    expect(errorId('start', 'Error', 'Docker is not running', names)).not.toBe(
      id,
    )
  })
})
