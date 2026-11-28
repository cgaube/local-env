import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { HOME_DIR } from '#cli/core/paths.js'

export const CONFIG_PATH = join(HOME_DIR, 'config.json')

export type Config = {
  // Root domain of the proxied hosts, without a leading dot: `mail` is served
  // at https://mail.<domain>
  domain: string
  // Port on 127.0.0.1 where catalog-server serves template build folders to
  // Docker's builder. Written into stacks that build, so it stays put.
  buildPort: number
  // Sends anonymous usage and errors to local-env's maintainer
  // (telemetry/telemetry.ts). On unless turned off.
  telemetry: boolean
}

export const DEFAULT_CONFIG: Config = {
  domain: 'dev.test',
  buildPort: 17080,
  telemetry: true,
}

// Left by `reset` when telemetry was off: config.json goes, the opt-out
// stays (volumes/telemetry/ is kept)
export const TELEMETRY_OPT_OUT = join(HOME_DIR, 'volumes/telemetry/opted-out')

// What a value missing from config.json is
const defaults = (): Config => ({
  ...DEFAULT_CONFIG,
  telemetry: !existsSync(TELEMETRY_OPT_OUT),
})

// Accepts "dev.test", ".dev.test" or " Dev.Test "
export const normalizeDomain = (value: string) =>
  value.trim().toLowerCase().replace(/^\.+/, '')

export const isValidDomain = (value: string) =>
  /^[a-z0-9]+([.-][a-z0-9]+)*$/.test(value)

export const parseDomain = (raw: string) => {
  const domain = normalizeDomain(raw)
  if (!isValidDomain(domain)) {
    throw new Error(`Invalid domain "${raw}". Expected one like "dev.test".`)
  }
  return domain
}

export const parseBuildPort = (raw: string) => {
  const port = Number(raw)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Invalid port "${raw}". Use a number from 1024 to 65535.`)
  }
  return port
}

const ON = ['true', 'on', 'yes', '1']
const OFF = ['false', 'off', 'no', '0']

export const parseTelemetry = (raw: string) => {
  const value = raw.trim().toLowerCase()
  if (ON.includes(value)) return true
  if (OFF.includes(value)) return false
  throw new Error(`Invalid value "${raw}". Use true or false.`)
}

// Every value read from config.json goes through its parser: the domain
// names files (certificates, /etc/resolver/<domain>), so a hand-edited one
// must not reach them
const PARSERS: { [K in keyof Config]: (raw: string) => Config[K] } = {
  domain: parseDomain,
  buildPort: parseBuildPort,
  telemetry: parseTelemetry,
}

const readStoredConfig = (): Record<string, unknown> => {
  if (!existsSync(CONFIG_PATH)) return {}
  try {
    const stored = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
    // `null` or `42` parse too, but hold no settings
    if (typeof stored === 'object' && stored !== null) return stored
  } catch {
    // Reported below
  }
  throw new Error(`${CONFIG_PATH} is not valid JSON`)
}

export type ConfigError = { key: keyof Config; message: string }

// The config, each invalid value replaced by its default, and every error:
// for setup and `config set`, which repair the file
export const checkConfig = () => {
  const stored = readStoredConfig()
  const config = defaults()
  const errors: ConfigError[] = []
  for (const key of Object.keys(PARSERS) as (keyof Config)[]) {
    if (!(key in stored)) continue
    // String() would turn `null` or `123` into a valid-looking domain
    if (typeof stored[key] !== typeof DEFAULT_CONFIG[key]) {
      errors.push({
        key,
        message: `Invalid ${key} ${JSON.stringify(stored[key])}.`,
      })
      continue
    }
    try {
      Object.assign(config, { [key]: PARSERS[key](String(stored[key])) })
    } catch (error) {
      errors.push({ key, message: (error as Error).message })
    }
  }
  return { config, errors }
}

// Throws on an invalid value, listing every one
export const readConfig = (): Config => {
  const { config, errors } = checkConfig()
  if (errors.length > 0) {
    throw new Error(
      errors
        .map(
          ({ key, message }) =>
            `${CONFIG_PATH}: ${message} Fix it with \`local-env config set ${key} <value>\`.`,
        )
        .join('\n'),
    )
  }
  return config
}

// Merges into the file as stored, so it works while a value is invalid
export const writeConfig = (patch: Partial<Config>) => {
  const config = { ...defaults(), ...readStoredConfig(), ...patch }
  writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`)
}
