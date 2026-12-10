import {
  type AgentInfo,
  detectInstalledAgents,
  SHARED_AGENT,
} from '#cli/skills/library.js'
import { readAgentsOff } from '#cli/skills/state.js'

// The agents that get the skills (docs/3-how-it-works/skills.md): the shared
// copy in ~/.agents/skills, always, which most agents read themselves; and
// each agent found on the Mac that has its own folder, unless the employee
// turned it off. An agent that reads the shared copy can't be turned off:
// it has no link to remove.
export type SkillAgents = {
  // Found on the Mac and reading ~/.agents/skills
  shared: AgentInfo[]
  // Found on the Mac with their own folder, each with a link to the copy
  linked: { agent: AgentInfo; on: boolean }[]
  // The ids to install for
  targets: string[]
}

export const skillAgents = async (): Promise<SkillAgents> => {
  const off = new Set(readAgentsOff())
  const detected = (await detectInstalledAgents()).filter(
    ({ id, globalSkillsDir }) => id !== SHARED_AGENT && globalSkillsDir,
  )
  const shared = detected.filter(({ universal }) => universal)
  const linked = detected
    .filter(({ universal }) => !universal)
    .map((agent) => ({ agent, on: !off.has(agent.id) }))
  return {
    shared,
    linked,
    targets: [
      SHARED_AGENT,
      ...linked.filter(({ on }) => on).map(({ agent }) => agent.id),
    ],
  }
}
