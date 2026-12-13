import { BotIcon } from 'lucide-react'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import type { SkillAgents } from '#services/dashboard/agent-protocol.ts'

// Opens the agents that get the skills, like the tools' Variables button,
// with the links that wait for Link now
export function AgentsButton({
  agents,
  onClick,
}: {
  agents: SkillAgents
  onClick: () => void
}) {
  const missing = agents.linked.reduce(
    (total, agent) => total + (agent.on ? agent.missing : 0),
    0,
  )
  return (
    <Button
      variant="outline"
      aria-label={
        missing > 0 ? `Configure agents, ${missing} links missing` : undefined
      }
      onClick={onClick}
    >
      <BotIcon data-icon="inline-start" />
      Configure agents
      {missing > 0 ? <Badge variant="warning">{missing} missing</Badge> : null}
    </Button>
  )
}
