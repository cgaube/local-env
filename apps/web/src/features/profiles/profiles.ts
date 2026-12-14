import type {
  McpState,
  SkillsState,
} from '#services/dashboard/agent-protocol.ts'
import {
  type ExternalRole,
  externalRoles,
  wantedMcpServers,
  wantedRoles,
  wantedSkills,
  wantedStacks,
} from '#services/dashboard/role-graph.ts'
import type { Role, Tools } from '#ui/features/live-data/live-data.ts'

// A profile and what it brings: the tools of its whole tree (the profiles it
// includes too), the stacks they need and the skills they install
export type ProfileRow = Role & {
  current: boolean
  // Its tools, at every depth, without the profiles among them
  tools: Role[]
  // The roles of its tree that no source has: from Galaxy, installed with
  // it, or missing
  external: ExternalRole[]
  // The profiles it includes, by name
  includes: string[]
  // Not installed on this Mac yet, or changed since
  pending: Role[]
  // The profile, or a profile it includes, is not installed with its
  // current files: its own tasks or settings changed
  changed: boolean
  // The stacks of its whole tree, <source>/<folder>, and whether
  // `local-env install` deployed each
  stackStates: { stack: string; deployed: boolean }[]
  // The AI agent skills of its profiles, by name: <source>/<skill> for a
  // skill of another source
  skills: string[]
  // The MCP servers of its profiles, named the same way
  mcpServers: string[]
}

export const profileRows = (tools: Tools): ProfileRow[] =>
  tools.roles
    .filter((role) => role.isProfile)
    .map((profile) => {
      const tree = wantedRoles(tools.roles, [profile.id])
      const inTree = tools.roles.filter(
        ({ id }) => tree.has(id) && id !== profile.id,
      )
      const own = inTree.filter((role) => !role.isProfile)
      return {
        ...profile,
        current: tools.profile === profile.id,
        tools: own,
        external: externalRoles(tools.roles, [profile.id]),
        includes: inTree
          .filter((role) => role.isProfile)
          .map(({ label }) => label),
        pending: own.filter(
          ({ id, revision }) => tools.installed[id]?.revision !== revision,
        ),
        changed: [profile, ...inTree.filter((role) => role.isProfile)].some(
          ({ id, revision }) => tools.installed[id]?.revision !== revision,
        ),
        stackStates: wantedStacks(tools.roles, [profile.id]).map(
          ({ stack }) => ({
            stack,
            deployed: stack in tools.stacks,
          }),
        ),
        // Of another source than the profile's: <source>/<skill>
        skills: [
          ...new Set(
            [...wantedSkills(tools.roles, [profile.id])].flatMap(
              ([name, wanters]) =>
                wanters.map(({ source }) =>
                  source === profile.source ? name : `${source}/${name}`,
                ),
            ),
          ),
        ].sort(),
        mcpServers: [
          ...new Set(
            [...wantedMcpServers(tools.roles, [profile.id])].flatMap(
              ([name, wanters]) =>
                wanters.map(({ source }) =>
                  source === profile.source ? name : `${source}/${name}`,
                ),
            ),
          ),
        ].sort(),
      }
    })

// Writes profile.json, which `local-env install` reads: an id, or null for
// none
export const saveProfile = async (profile: string | null) => {
  const response = await fetch('/api/tools/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile }),
  })
  if (!response.ok) {
    throw new Error(`Saving the profile failed (${response.status})`)
  }
}

// Whether an MCP server of a profile is written in the agents, from the MCP
// report: null while the dashboard agent doesn't give it. Named like a skill.
export const mcpServerInstalled = (
  server: string,
  profileSource: string,
  mcp: McpState | null,
) => {
  if (!mcp?.available) return null
  const [source, name] = server.includes('/')
    ? server.split('/')
    : [profileSource, server]
  return mcp.servers.some(
    (row) =>
      row.name === name && row.source === source && row.state === 'installed',
  )
}

// Whether a skill of a profile is installed, from the skills report: null
// while the dashboard agent doesn't give it. A skill is `<skill>` of the
// profile's own source, or `<source>/<skill>` of another.
export const skillInstalled = (
  skill: string,
  profileSource: string,
  skills: SkillsState | null,
) => {
  if (!skills?.available) return null
  const [source, name] = skill.includes('/')
    ? skill.split('/')
    : [profileSource, skill]
  return skills.skills.some(
    (row) =>
      row.name === name && row.source === source && row.state === 'installed',
  )
}
