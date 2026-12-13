import type { SkillsState } from '#services/dashboard/agent-protocol.ts'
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

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

// The count by kind, in one short line: "2 tools to install · 1 skill to
// remove".
// A profile whose own tasks changed, and no tool, is "Your profile changed".
const summarize = (
  pending: { status: string | null }[],
  waiting: unknown[],
  unpicked: unknown[],
  skills: SkillChanges,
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
  ]
    .filter((part) => part !== null)
    .join(' · ')
}

// What the next `local-env install` changes: the tools it installs or
// updates, the unpicked ones it forgets (it never uninstalls them), and the
// skills it installs or removes. The Install button counts them. Also what
// it lacks: the required values it asks for, and the secrets it can't give.
export const useToolChanges = () => {
  const { tools, skills } = useLiveData()
  if (!tools) {
    return {
      pending: [],
      count: 0,
      skillsOnly: false,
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
  // A profile counts only when its own tasks changed and no tool waits, as
  // one: the same as the summary
  const toolCount =
    (pending.length > 0 ? pending.length : Math.min(waiting.length, 1)) +
    unpicked.length
  const skillCount =
    skillsWaiting.install + skillsWaiting.adopt + skillsWaiting.remove
  return {
    pending,
    count: toolCount + skillCount,
    // Only skills wait: `local-env skills update` is enough, no playbook
    skillsOnly: toolCount === 0 && skillCount > 0,
    summary: summarize(pending, waiting, unpicked, skillsWaiting),
    missing,
    secrets,
    profile: currentProfile(tools),
  }
}
