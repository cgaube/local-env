import type {
  McpState,
  SkillsState,
} from '#services/dashboard/agent-protocol.ts'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import {
  catalogRows,
  currentProfile,
  toolInputs,
  waitingTools,
} from '#ui/features/tools/tools.ts'

type SkillChanges = { install: number; adopt: number; remove: number }

// What the skills step of the install installs (picked, or of your profile)
// and removes (installed by local-env, and neither): unknown, and not
// counted, while the dashboard agent is down
const skillChanges = (skills: SkillsState | null): SkillChanges => {
  const rows = skills?.available ? skills.skills : []
  const wanted = (row: (typeof rows)[number]) =>
    row.picked || row.wantedBy.length > 0
  return {
    install: rows.filter((row) => row.state === 'available' && wanted(row))
      .length,
    // On the Mac already: the update takes the copy over
    adopt: rows.filter((row) => row.state === 'unmanaged' && wanted(row))
      .length,
    remove: rows.filter((row) => row.state === 'installed' && !wanted(row))
      .length,
  }
}

type McpChanges = { install: number; remove: number; agents: number }

// What the MCP step of the install writes (picked, or of your profile) and
// removes (written by local-env, and neither), and the agents that wait for
// servers (one turned on, one found later): unknown, and not counted, while
// the dashboard agent is down
const mcpChanges = (mcp: McpState | null): McpChanges => {
  const rows = mcp?.available ? mcp.servers : []
  const wanted = (row: (typeof rows)[number]) =>
    row.picked || row.wantedBy.length > 0
  const install = rows.filter(
    (row) => row.state === 'available' && wanted(row),
  ).length
  return {
    install,
    remove: rows.filter((row) => row.state === 'installed' && !wanted(row))
      .length,
    // Only when no server is to install: those fill the agents too
    agents:
      install > 0 || !mcp?.available
        ? 0
        : mcp.agents.filter((agent) => agent.on && agent.missing > 0).length,
  }
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

// The count by kind, in one short line: "2 tools to install · 1 skill to
// remove".
// A profile whose own tasks changed, and no tool, is "Your profile changed".
const summarize = (
  pending: { status: string | null }[],
  waiting: unknown[],
  unpicked: unknown[],
  skills: SkillChanges,
  mcp: McpChanges,
) => {
  const install = pending.filter(({ status }) => status === 'to-install')
  const update = pending.length - install.length
  return [
    install.length > 0 ? `${count(install.length, 'tool')} to install` : null,
    update > 0 ? `${count(update, 'tool')} to update` : null,
    pending.length === 0 && waiting.length > 0 ? 'Your profile changed' : null,
    unpicked.length > 0 ? `${count(unpicked.length, 'tool')} to forget` : null,
    skills.install > 0 ? `${count(skills.install, 'skill')} to install` : null,
    skills.adopt > 0 ? `${count(skills.adopt, 'skill')} to adopt` : null,
    skills.remove > 0 ? `${count(skills.remove, 'skill')} to remove` : null,
    mcp.install > 0 ? `${count(mcp.install, 'MCP server')} to install` : null,
    mcp.remove > 0 ? `${count(mcp.remove, 'MCP server')} to remove` : null,
    mcp.agents > 0 ? `${count(mcp.agents, 'agent')} to fill` : null,
  ]
    .filter((part) => part !== null)
    .join(' · ')
}

// What the next `local-env install` changes: the tools it installs or
// updates, the unpicked ones it forgets (it never uninstalls them), and the
// skills and MCP servers it installs or removes. The Install button counts them. Also what
// it lacks: the required values it asks for, and the secrets it can't give.
export const useToolChanges = () => {
  const { tools, skills, mcp } = useLiveData()
  if (!tools) {
    return {
      pending: [],
      count: 0,
      only: null,
      summary: '',
      missing: [],
      secrets: [],
      profile: null,
    }
  }
  const { missing, secrets } = toolInputs(tools)
  const waiting = waitingTools(tools)
  // The tools, without the profiles: what the user counts
  const pending = waiting.filter((tool) => !tool.isProfile)
  const unpicked = catalogRows(tools).filter(
    (tool) => tool.status === 'unpicked' && !tool.isProfile,
  )
  const skillsWaiting = skillChanges(skills)
  const mcpWaiting = mcpChanges(mcp)
  // A profile counts only when its own tasks changed and no tool waits, as
  // one: the same as the summary
  const toolCount =
    (pending.length > 0 ? pending.length : Math.min(waiting.length, 1)) +
    unpicked.length
  const skillCount =
    skillsWaiting.install + skillsWaiting.adopt + skillsWaiting.remove
  const mcpCount = mcpWaiting.install + mcpWaiting.remove + mcpWaiting.agents
  return {
    pending,
    count: toolCount + skillCount + mcpCount,
    // Only skills, or only MCP servers, wait: `local-env skills update` or
    // `mcp update` is enough, no playbook. Both wait: `install` runs both steps.
    only:
      toolCount > 0
        ? null
        : skillCount > 0 && mcpCount === 0
          ? ('skills' as const)
          : mcpCount > 0 && skillCount === 0
            ? ('mcp' as const)
            : null,
    summary: summarize(pending, waiting, unpicked, skillsWaiting, mcpWaiting),
    missing,
    secrets,
    profile: currentProfile(tools),
  }
}
