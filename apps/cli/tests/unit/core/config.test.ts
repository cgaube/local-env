import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { dirname } from 'path'
import {
  checkConfig,
  CONFIG_PATH,
  DEFAULT_CONFIG,
  isValidDomain,
  normalizeDomain,
  parseTelemetry,
  readConfig,
  TELEMETRY_OPT_OUT,
  writeConfig,
} from '#cli/core/config.js'

describe('normalizeDomain', () => {
  test.each([
    ['dev.test', 'dev.test'],
    ['.dev.test', 'dev.test'],
    ['..dev.test', 'dev.test'],
    [' Dev.Test ', 'dev.test'],
  ])('%p -> %p', (raw, expected) => {
    expect(normalizeDomain(raw)).toBe(expected)
  })
})

describe('isValidDomain', () => {
  test.each(['dev.test', 'acme-dev.test', 'a.b.c', 'localhost'])(
    'accepts %p',
    (domain) => {
      expect(isValidDomain(domain)).toBe(true)
    },
  )

  test.each([
    '',
    'dev..test',
    '-dev.test',
    'dev.test.',
    'dev test',
    'Dev.test',
  ])('rejects %p', (domain) => {
    expect(isValidDomain(domain)).toBe(false)
  })
})

describe('readConfig and writeConfig', () => {
  beforeEach(() => rmSync(CONFIG_PATH, { force: true }))

  test('reads the defaults without a config file', () => {
    expect(readConfig()).toEqual(DEFAULT_CONFIG)
  })

  test('keeps telemetry off by default after a reset that kept the opt-out', () => {
    mkdirSync(dirname(TELEMETRY_OPT_OUT), { recursive: true })
    writeFileSync(TELEMETRY_OPT_OUT, 'yes')
    try {
      expect(readConfig().telemetry).toBe(false)
      // An explicit value wins
      writeConfig({ telemetry: true })
      expect(readConfig().telemetry).toBe(true)
    } finally {
      rmSync(TELEMETRY_OPT_OUT, { force: true })
    }
  })

  test('fills in the settings the file leaves out', () => {
    writeFileSync(CONFIG_PATH, JSON.stringify({ domain: 'acme.test' }))
    expect(readConfig()).toEqual({ ...DEFAULT_CONFIG, domain: 'acme.test' })
  })

  test('merges a patch into the stored settings', () => {
    writeConfig({ domain: 'acme.test' })
    writeConfig({ buildPort: 18000 })
    expect(readConfig()).toEqual({
      ...DEFAULT_CONFIG,
      domain: 'acme.test',
      buildPort: 18000,
    })
  })

  test('names the file when it is not valid JSON', () => {
    writeFileSync(CONFIG_PATH, '{ nope')
    expect(() => readConfig()).toThrow(`${CONFIG_PATH} is not valid JSON`)
  })

  test.each(['null', '42', '"dev.test"'])(
    'names the file when it holds %s, not an object',
    (content) => {
      writeFileSync(CONFIG_PATH, content)
      expect(() => checkConfig()).toThrow(`${CONFIG_PATH} is not valid JSON`)
    },
  )

  test('rejects a domain that would name a path, and says how to fix it', () => {
    writeFileSync(CONFIG_PATH, JSON.stringify({ domain: '../sudoers' }))
    expect(() => readConfig()).toThrow(
      'Fix it with `local-env config set domain <value>`',
    )
  })

  test.each([null, false, 123])(
    'rejects the domain %p, not a string',
    (domain) => {
      writeFileSync(CONFIG_PATH, JSON.stringify({ domain }))
      expect(() => readConfig()).toThrow(
        `Invalid domain ${JSON.stringify(domain)}.`,
      )
    },
  )

  test.each([
    ['off', false],
    [' Yes ', true],
    ['0', false],
  ])('reads the telemetry %p as %p', (raw, expected) => {
    expect(parseTelemetry(raw)).toBe(expected)
  })

  test('rejects a telemetry that is not a boolean', () => {
    writeFileSync(CONFIG_PATH, JSON.stringify({ telemetry: 'maybe' }))
    expect(() => readConfig()).toThrow('Invalid telemetry "maybe".')
  })

  test('normalizes a hand-edited domain', () => {
    writeFileSync(CONFIG_PATH, JSON.stringify({ domain: ' .Acme.Test ' }))
    expect(readConfig().domain).toBe('acme.test')
  })

  test('lists every invalid value in one error', () => {
    writeFileSync(
      CONFIG_PATH,
      JSON.stringify({ domain: '../sudoers', buildPort: 80 }),
    )
    expect(() => readConfig()).toThrow(
      /Invalid domain "..\/sudoers"[\s\S]*Invalid port "80"/,
    )
  })

  test('checkConfig returns the errors and the defaults', () => {
    writeFileSync(
      CONFIG_PATH,
      JSON.stringify({ domain: '../sudoers', buildPort: 18000 }),
    )
    const { config, errors } = checkConfig()
    expect(config).toEqual({ ...DEFAULT_CONFIG, buildPort: 18000 })
    expect(errors.map((error) => error.key)).toEqual(['domain'])
  })

  test('writes a patch while another value is invalid', () => {
    writeFileSync(CONFIG_PATH, JSON.stringify({ domain: '../sudoers' }))
    writeConfig({ buildPort: 18000 })
    // Kept as stored, for `config set domain` to repair
    expect(JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))).toEqual({
      domain: '../sudoers',
      buildPort: 18000,
      telemetry: true,
    })
  })
})
