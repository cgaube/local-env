// What services/dashboard/server.ts streams on /api/events: proxy-connector's
// routes and core services, the sources' content counts, their Docker
// templates (services/dashboard/templates.ts), the tools
// (services/dashboard/tools.ts), the dashboard agent, Dockhand's stacks and
// the skills (architecture/skills.md) and the MCP servers
// (architecture/mcp.md)
import type {
  AgentState,
  HostRoutesState,
  McpState,
  SkillsState,
} from '#services/dashboard/agent-protocol.ts'
import type { GalaxyRole, RoleInput } from '#services/dashboard/role-graph.ts'
import type {
  CatalogTemplate,
  StacksResponse,
} from '#services/dashboard/catalog.ts'

export type {
  AgentState,
  CatalogTemplate,
  GalaxyRole,
  HostRoutesState,
  McpState,
  RoleInput,
  SkillsState,
}

export type Route = {
  hosts: string[]
  url: string
  container: string
  stack: string | null
  port: string
  status: string
}

export type Service = {
  service: string
  description: string | null
  // A link in the sidebar
  app: { name: string } | null
  container: string
  url: string | null
  ports: number[]
  state: string
}

export type Source = {
  name: string
  // The label of its manifest (local-env.yml), else null
  label: string | null
  origin: string | null
  docker: number
  ansible: number
  // Its skill repositories (local-env.yml)
  skills: number
  // The MCP servers its manifest lists
  mcp: number
}

// An Ansible role of a source
export type Role = {
  // <source>/<name>
  id: string
  source: string
  // Its folder in the source's ansible/: <collection>/roles/<role>, or
  // <role>
  folder: string
  // <namespace>.<collection>.<role>, or <role> for a plain role
  name: string
  // <namespace>.<collection>, or null for a plain role
  collection: string | null
  // The name to show: `label` of its local-env.yml, else its folder,
  // title-cased
  label: string
  description: string | null
  tags: string[]
  dependencies: string[]
  // The variables it passes to each dependency (`vars:`), in the same order
  dependencyVars?: Record<string, unknown>[]
  // Tagged `profile`: a set of roles, picked as a whole
  isProfile: boolean
  // Stack templates it needs, as <source>/<folder>
  stacks: string[]
  // The AI agent skills it installs, as <source>/<skill> (`skills` of its
  // local-env.yml): a profile only
  skills?: string[]
  // The MCP servers it installs, as <source>/<name>: a profile only
  mcpServers?: string[]
  // Hash of its files, recorded by each install
  revision: string
  needsSudo: boolean
  // The Galaxy collections its collection needs (galaxy.yml), by name: their
  // version ranges. `local-env install` installs them.
  galaxy: Record<string, string>
  // The values it takes: its meta/argument_specs.yml
  inputs: RoleInput[]
  // The variables its source's vault gives it (`secrets` of the source
  // manifest): the form shows them disabled, never their value
  secrets?: string[]
}

// The bootstrap of a source: roles its manifest lists, which local-env runs
// before the logins (services/dashboard/bootstrap.ts BootstrapStatus)
export type Bootstrap = {
  source: string
  // The ids of the roles the manifest lists, and of every role they include
  roles: string[]
  run: string[]
  // done: ran as it is now; never: never ran; changed: its roles or the
  // values of their inputs changed since it ran; blocked: can't run
  state: 'done' | 'never' | 'changed' | 'blocked'
  problems: string[]
}

export type Tools = {
  roles: Role[]
  // Ids of the roles picked in the catalog
  picked: string[]
  // What `local-env install` ran, by id, with the values its inputs got
  installed: Record<
    string,
    {
      revision: string
      installedAt: string
      values?: Record<string, unknown>
    }
  >
  // Id of the profile, picked in the sidebar or by `local-env install
  // <profile>`. One no longer in a source is the CLI's to drop.
  profile: string | null
  // The stacks `local-env install` deployed for the roles, by template
  // (<source>/<folder>): once each, even if removed since
  stacks: Record<string, { stack: string; by: string; deployedAt: string }>
  // The values of the roles' inputs, by variable name (variables.json)
  variables: Record<string, unknown>
  // The roles of the installed Galaxy collections: their inputs count once
  // a wanted role includes them
  galaxyRoles: GalaxyRole[]
  // The sources' bootstraps: not in the Tools catalog, shown on the Overview
  bootstraps: Bootstrap[]
}

export type LiveData = {
  // null until the server sent the list
  routes: Route[] | null
  services: Service[] | null
  sources: Source[] | null
  templates: CatalogTemplate[] | null
  tools: Tools | null
  // Whether install and update can run from here, and the current run
  agent: AgentState | null
  // The stacks in Dockhand, asked while the page is open
  stacks: StacksResponse | null
  // The skills of the sources and of the Mac, from the dashboard agent
  skills: SkillsState | null
  // The MCP servers of the sources and the agents of the Mac
  mcp: McpState | null
  // The servers of the Mac behind the proxy (`local-env proxy add`), from the
  // dashboard agent
  hostRoutes: HostRoutesState | null
  connected: boolean
  updatedAt: Date | null
}

const TOPICS = [
  'routes',
  'services',
  'sources',
  'templates',
  'tools',
  'agent',
  'stacks',
  'skills',
  'mcp',
  'hostRoutes',
] as const

type Listener = () => void

// One connection for every component that reads the data, open while one of
// them is mounted. The server sends each list on connect and again when it
// changes; EventSource reconnects by itself after a drop.
export const createLiveDataStore = (
  connect: () => EventSource = () => new EventSource('/api/events'),
) => {
  let data: LiveData = {
    routes: null,
    services: null,
    sources: null,
    templates: null,
    tools: null,
    agent: null,
    stacks: null,
    skills: null,
    mcp: null,
    hostRoutes: null,
    connected: false,
    updatedAt: null,
  }
  const listeners = new Set<Listener>()
  let source: EventSource | null = null

  const update = (patch: Partial<LiveData>) => {
    data = { ...data, ...patch }
    for (const listener of listeners) listener()
  }

  const open = () => {
    source = connect()
    source.addEventListener('open', () => update({ connected: true }))
    source.addEventListener('error', () => update({ connected: false }))
    for (const topic of TOPICS) {
      source.addEventListener(topic, (event) =>
        update({
          [topic]: JSON.parse((event as MessageEvent<string>).data),
          connected: true,
          updatedAt: new Date(),
        }),
      )
    }
  }

  return {
    subscribe: (listener: Listener) => {
      listeners.add(listener)
      if (!source) open()
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
          source?.close()
          source = null
        }
      }
    },
    getSnapshot: () => data,
  }
}

export type LiveDataStore = ReturnType<typeof createLiveDataStore>
