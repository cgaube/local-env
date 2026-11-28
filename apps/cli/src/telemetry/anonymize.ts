import { createHash } from 'node:crypto'
import { checkConfig } from '#cli/core/config.js'
import { resolveInside } from '#cli/core/paths.js'
import { listSources, SOURCES_DIR } from '#cli/sources/sources.js'
import {
  type Attributes,
  PRIVATE_PREFIX,
  type ReadRecord,
} from '#cli/telemetry/otlp.js'
import { tryReadSourceManifest } from '#services/dashboard/source-manifest.js'

// What the maintainer gets: the records without what names a company's
// things. The log and a company's endpoint keep them (destinations/otlp.ts,
// `anonymize`). scrub() in telemetry.ts already took out what names the
// person (paths, user name, email) when the record was written.

const ESCAPE = /[.*+?^${}()|[\]\\]/g
const word = (name: string) =>
  new RegExp(`(?<![\\w.-])${name.replace(ESCAPE, '\\$&')}(?![\\w-])`, 'g')

// A host of three labels or more (an ECR registry, vault.acme.internal): a
// company's own. Two labels (ghcr.io, github.com) are public services.
const HOST = /\b(?:[a-z0-9-]+\.){2,}[a-z]{2,}\b/gi
// An AWS account id
const AWS_ACCOUNT = /\b\d{12}\b/g
// An AWS resource: arn:aws:iam::123456789012:role/acme-dev
const ARN = /\barn:aws[\w-]*:[^\s'"`)]+/g
// The query of a URL: it can hold names, ids and signatures
const QUERY = /(\w+:\/\/[^\s?'"`)]*)\?[^\s'"`)]+/g
// A path of the Mac, after scrub() turned the home folder into ~
const PATH = /(?<=^|[\s'"`(=])~?\/[^\s'"`)]+/g
// An IPv4 address; its port stays
const IP = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g
// Shorter names are words (dev, ecr, aws): they name nothing
const MIN_NAME = 4

export type Names = {
  sources: string[]
  logins: string[]
  // The configured domain (acme.test)
  domain?: string
}

// The names of this Mac's sources, their labels and their logins
export const companyNames = (): Names => {
  const sources = new Set<string>()
  const logins = new Set<string>()
  for (const source of listSources()) {
    sources.add(source)
    const manifest = tryReadSourceManifest(resolveInside(SOURCES_DIR, source))
    if (manifest?.label) sources.add(manifest.label)
    for (const login of Object.keys(manifest?.logins ?? {})) logins.add(login)
  }
  let domain: string | undefined
  try {
    domain = checkConfig().config.domain
  } catch {
    // No config: no domain to hide
  }
  return { sources: [...sources], logins: [...logins], domain }
}

// Longest first: a name inside another one goes after it
const byLength = (names: string[]) =>
  names
    .filter((name) => name.length >= MIN_NAME)
    .sort((a, b) => b.length - a.length)

export const anonymizeText = (text: string, names: Names) => {
  let clean = text.replace(QUERY, '$1?<query>').replace(PATH, '<path>')
  for (const source of byLength(names.sources)) {
    clean = clean.replace(
      new RegExp(`${source.replace(ESCAPE, '\\$&')}/[\\w-]+`, 'g'),
      '<source>/<login>',
    )
  }
  clean = clean.replace(HOST, '<host>')
  if (names.domain) clean = clean.replace(word(names.domain), '<domain>')
  clean = clean.replace(ARN, '<arn>')
  clean = clean.replace(AWS_ACCOUNT, '<aws-account>')
  clean = clean.replace(IP, '<ip>')
  for (const source of byLength(names.sources)) {
    clean = clean.replace(word(source), '<source>')
  }
  for (const login of byLength(names.logins)) {
    clean = clean.replace(word(login), '<login>')
  }
  return clean
}

// Free text: what an error says
const TEXT_ATTRIBUTES = new Set(['exception.message'])

const anonymizeAttributes = (attributes: Attributes, names: Names) => {
  const clean: Attributes = {}
  for (const [key, value] of Object.entries(attributes)) {
    if (key.startsWith(PRIVATE_PREFIX)) continue
    clean[key] =
      TEXT_ATTRIBUTES.has(key) && typeof value === 'string'
        ? anonymizeText(value, names)
        : value
  }
  return clean
}

export const anonymizeRecords = (
  records: ReadRecord[],
  names: Names = companyNames(),
): ReadRecord[] =>
  records.map((record) =>
    record.kind === 'span'
      ? {
          ...record,
          attributes: anonymizeAttributes(record.attributes, names),
          events: record.events.map((event) => ({
            ...event,
            attributes: anonymizeAttributes(event.attributes, names),
          })),
        }
      : {
          ...record,
          attributes: anonymizeAttributes(record.attributes, names),
        },
  )

// The same error, whatever names, paths and numbers it holds: what a backend
// groups failures by, as an issue (`local_env.error.id`). Made from the
// message's shape, so the maintainer's and a company's copies agree.
export const errorId = (
  command: string,
  type: string,
  message: string,
  names: Names = companyNames(),
) => {
  const shape = anonymizeText(message, names).replace(/\d+/g, '<n>')
  return createHash('sha256')
    .update(`${command}\n${type}\n${shape}`)
    .digest('hex')
    .slice(0, 16)
}
