import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

// The manifest of a source: local-env.yml at the root of its repo. It says
// what the source is, for every Mac that adds it: its name (unique, the
// folder in volumes/sources), its label (what people read), its logins,
// its secrets and the skill repositories it offers
// (architecture/source-manifest.md). Shared by the dashboard and the
// CLI: no imports of the CLI.

export const SOURCE_MANIFEST_FILE = 'local-env.yml'

export const isValidSourceName = (name: string) =>
  /^[a-z0-9][a-z0-9-]*$/.test(name)

// A login as a role or a secret names it: <login>, or <source>/<login>
export const isLoginRef = (ref: string) =>
  /^(?:[a-z0-9][a-z0-9-]*\/)?[a-z0-9][a-z0-9-]*$/.test(ref)

// A role as `bootstrap` names it: <namespace>.<collection>.<role>, or a plain
// role's name
export const isRoleName = (name: string) => /^[A-Za-z0-9_][\w.-]*$/.test(name)

// A skill as `skills[].skills` of the manifest and `skills` of a role's
// local-env.yml name it: the folder name the skills library gives it (lowercase letters, digits,
// dots, underscores and dashes)
export const isSkillName = (name: string) => /^[a-z0-9][a-z0-9._-]*$/.test(name)

// A repository of skills that the source offers
// (architecture/skills.md)
export type SkillRepository = {
  // What `skills add` accepts: owner/repo, a git URL, the URL of a folder
  source: string
  // Only these skills of the repository, or all of them (null)
  skills: string[] | null
  // A tag, a branch or a commit to fetch, or the default branch (null)
  ref: string | null
}

// An MCP server as a manifest names it, in the shape the agents' config files
// take (architecture/mcp.md): remote (`url`) or local (`command`). A value may
// hold `${secret:NAME}`, a secret of the source (`secrets:`).
export type McpServer = {
  name: string
  description: string | null
  // The agent asks the employee to sign in: the page says so
  login: 'oauth' | null
  // Remote
  transport: 'http' | 'sse' | null
  url: string | null
  headers: Record<string, string>
  // Local
  command: string | null
  args: string[]
  env: Record<string, string>
}

// A server as `mcpServers` of the manifest and of a profile's local-env.yml
// name it
export const isMcpName = (name: string) => /^[a-z0-9][a-z0-9_-]*$/.test(name)

export type SourceManifest = {
  name: string
  label: string | null
  // By login name, as written: the CLI checks each entry by its type
  logins: Record<string, unknown>
  // By variable name, as written: where its value is, in a vault the logins
  // reach. The CLI checks each entry (apps/cli/src/logins/secrets.ts).
  secrets: Record<string, unknown>
  // The roles that make this Mac ready for the logins, run before them
  // (architecture/source-bootstrap.md): by name, as dependencies
  // name roles
  bootstrap: string[]
  // The skill repositories it offers in the catalog of the Skills page. The
  // roles say which skills a Mac gets (`skills` of their local-env.yml).
  skills: SkillRepository[]
  // The MCP servers it offers in the catalog of the MCP page. The profiles say
  // which servers a Mac gets (`mcpServers` of their local-env.yml).
  mcpServers: McpServer[]
}

// A manifest that is there but wrong. The message names the field.
export class SourceManifestError extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && !/\s/.test(value.trim())

const isSkillList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.every((name) => typeof name === 'string' && isSkillName(name))

const unique = (names: string[]) => [...new Set(names)]

const readSkills = (skills: unknown): SkillRepository[] => {
  if (skills === undefined || skills === null) return []
  const fail = (message: string) =>
    new SourceManifestError(`${SOURCE_MANIFEST_FILE}: skills${message}`)
  if (!Array.isArray(skills)) throw fail(' must be a list of repositories')
  const entries = skills.map((entry: unknown, index): SkillRepository => {
    const at = `[${index}]`
    if (isText(entry)) return { source: entry.trim(), skills: null, ref: null }
    if (!isRecord(entry) || !isText(entry.source)) {
      throw fail(`${at} must be a repository, or a mapping with a source`)
    }
    const { source, skills: names, ref, ...rest } = entry
    const extra = Object.keys(rest)
    if (extra.length > 0) {
      throw fail(
        `${at} has no field ${extra.map((key) => `"${key}"`).join(', ')}`,
      )
    }
    if (names !== undefined && names !== null && !isSkillList(names)) {
      throw fail(`${at}.skills must be a list of skill names`)
    }
    if (ref !== undefined && ref !== null && !isText(ref)) {
      throw fail(`${at}.ref must be a tag, a branch or a commit`)
    }
    return {
      source: source.trim(),
      skills: names ? unique(names as string[]) : null,
      ref: typeof ref === 'string' ? ref.trim() : null,
    }
  })
  const seen = new Set<string>()
  for (const { source } of entries) {
    if (seen.has(source)) throw fail(` lists ${source} twice`)
    seen.add(source)
  }
  return entries
}

const readTextMap = (value: unknown): Record<string, string> | null =>
  isRecord(value) &&
  Object.values(value).every((text) => typeof text === 'string')
    ? (value as Record<string, string>)
    : null

const MCP_FIELDS = new Set([
  'name',
  'description',
  'login',
  'type',
  'url',
  'headers',
  'command',
  'args',
  'env',
])

const readMcpServers = (servers: unknown): McpServer[] => {
  if (servers === undefined || servers === null) return []
  const fail = (message: string) =>
    new SourceManifestError(`${SOURCE_MANIFEST_FILE}: mcpServers${message}`)
  if (!Array.isArray(servers)) throw fail(' must be a list of servers')
  const seen = new Set<string>()
  return servers.map((entry: unknown, index): McpServer => {
    const at = `[${index}]`
    if (!isRecord(entry) || typeof entry.name !== 'string') {
      throw fail(`${at} must be a mapping with a name`)
    }
    const extra = Object.keys(entry).filter((key) => !MCP_FIELDS.has(key))
    if (extra.length > 0) {
      throw fail(
        `${at} has no field ${extra.map((key) => `"${key}"`).join(', ')}`,
      )
    }
    const { name, description, login, type, url, headers, command, args, env } =
      entry
    if (!isMcpName(name)) {
      throw fail(
        `${at}.name must be lowercase letters, digits, dashes and underscores (${JSON.stringify(name)})`,
      )
    }
    if (seen.has(name)) throw fail(` lists ${name} twice`)
    seen.add(name)
    const remote = url !== undefined && url !== null
    const local = command !== undefined && command !== null
    if (remote === local) {
      throw fail(`.${name} needs a url (remote) or a command (local), not both`)
    }
    if (description !== undefined && typeof description !== 'string') {
      throw fail(`.${name}.description must be text`)
    }
    if (login !== undefined && login !== null && login !== 'oauth') {
      throw fail(`.${name}.login must be oauth`)
    }
    if (remote) {
      if (!isText(url)) throw fail(`.${name}.url must be a URL`)
      if (type !== undefined && type !== 'http' && type !== 'sse') {
        throw fail(`.${name}.type must be http or sse`)
      }
      if (command !== undefined || args !== undefined || env !== undefined) {
        throw fail(`.${name} is remote: it has no command, args or env`)
      }
    } else {
      if (!isText(command)) throw fail(`.${name}.command must be a command`)
      if (type !== undefined || headers !== undefined) {
        throw fail(`.${name} is local: it has no type or headers`)
      }
    }
    if (
      args !== undefined &&
      !(Array.isArray(args) && args.every((arg) => typeof arg === 'string'))
    ) {
      throw fail(`.${name}.args must be a list of text`)
    }
    const headerMap = headers === undefined ? {} : readTextMap(headers)
    if (!headerMap) throw fail(`.${name}.headers must be a mapping of text`)
    const envMap = env === undefined ? {} : readTextMap(env)
    if (!envMap) throw fail(`.${name}.env must be a mapping of text`)
    return {
      name,
      description: typeof description === 'string' ? description.trim() : null,
      login: login === 'oauth' ? 'oauth' : null,
      transport: remote
        ? ((type as 'http' | 'sse' | undefined) ?? 'http')
        : null,
      url: remote ? (url as string).trim() : null,
      headers: headerMap,
      command: local ? (command as string).trim() : null,
      args: (args as string[] | undefined) ?? [],
      env: envMap,
    }
  })
}

const SECRET_REFERENCE = /\$\{secret:([A-Za-z_][A-Za-z0-9_]*)\}/g

// The secrets of the source that a server asks for, by name: `${secret:NAME}`
// in its url, command, args, headers and env
export const mcpSecretNames = (server: McpServer): string[] => {
  const values = [
    server.url ?? '',
    server.command ?? '',
    ...server.args,
    ...Object.values(server.headers),
    ...Object.values(server.env),
  ]
  return [
    ...new Set(
      values.flatMap((value) =>
        [...value.matchAll(SECRET_REFERENCE)].map(([, name]) => name!),
      ),
    ),
  ]
}

// The server with each `${secret:NAME}` replaced by its value
export const fillMcpSecrets = (
  server: McpServer,
  values: Record<string, string>,
): McpServer => {
  const fill = (text: string) =>
    text.replace(SECRET_REFERENCE, (_, name: string) => values[name] ?? '')
  const fillMap = (map: Record<string, string>) =>
    Object.fromEntries(Object.entries(map).map(([k, v]) => [k, fill(v)]))
  return {
    ...server,
    url: server.url === null ? null : fill(server.url),
    command: server.command === null ? null : fill(server.command),
    args: server.args.map(fill),
    headers: fillMap(server.headers),
    env: fillMap(server.env),
  }
}

// null when the source has no manifest. Throws a SourceManifestError when it
// has one that is not valid.
export const readSourceManifest = (dir: string): SourceManifest | null => {
  const path = join(dir, SOURCE_MANIFEST_FILE)
  if (!existsSync(path)) return null

  let content: unknown
  try {
    content = Bun.YAML.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE} is not valid YAML: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!isRecord(content)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE} must be a mapping with a name`,
    )
  }

  const { name, label, logins, secrets, bootstrap, skills, mcpServers } =
    content
  if (typeof name !== 'string' || !isValidSourceName(name)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: name must be lowercase letters, digits and dashes (${name === undefined ? 'missing' : JSON.stringify(name)})`,
    )
  }
  if (label !== undefined && label !== null && typeof label !== 'string') {
    throw new SourceManifestError(`${SOURCE_MANIFEST_FILE}: label must be text`)
  }
  if (logins !== undefined && logins !== null && !isRecord(logins)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: logins must be a mapping of login names`,
    )
  }

  if (secrets !== undefined && secrets !== null && !isRecord(secrets)) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: secrets must be a mapping of variable names`,
    )
  }

  if (
    bootstrap !== undefined &&
    bootstrap !== null &&
    (!Array.isArray(bootstrap) ||
      !bootstrap.every((role) => typeof role === 'string' && isRoleName(role)))
  ) {
    throw new SourceManifestError(
      `${SOURCE_MANIFEST_FILE}: bootstrap must be a list of role names`,
    )
  }

  return {
    name,
    label: label?.trim() || null,
    logins: logins ?? {},
    secrets: secrets ?? {},
    bootstrap: [...new Set((bootstrap as string[] | null) ?? [])],
    skills: readSkills(skills),
    mcpServers: readMcpServers(mcpServers),
  }
}

// The manifest, or null when there is none or it is not valid: for what only
// shows it (the dashboard, lists)
export const tryReadSourceManifest = (dir: string) => {
  try {
    return readSourceManifest(dir)
  } catch {
    return null
  }
}
