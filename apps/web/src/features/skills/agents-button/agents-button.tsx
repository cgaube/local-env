import { BotIcon } from 'lucide-react'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import type { SkillAgents } from '#services/dashboard/agent-protocol.ts'
import { plural } from '#ui/lib/plural.ts'

// The agents that get the skills, like the tools' Variables button: how
// many, and the links that wait for Link now
export function AgentsButton({
  agents,
  onClick,
}: {
  agents: SkillAgents
  onClick: () => void
}) {
  const on =
    agents.shared.length + agents.linked.filter((agent) => agent.on).length
  const missing = agents.linked.reduce(
    (total, agent) => total + (agent.on ? agent.missing : 0),
    0,
  )
  return (
    <Button
      variant="outline"
      size="sm"
      aria-label={missing > 0 ? `Agents, ${missing} links missing` : 'Agents'}
      onClick={onClick}
    >
      <BotIcon data-icon="inline-start" />
      For {plural(on, 'agent')}
      {missing > 0 ? <Badge variant="warning">{missing} missing</Badge> : null}
    </Button>
  )
}
