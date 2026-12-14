import { BotIcon } from 'lucide-react'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import type { McpAgentRow } from '#services/dashboard/agent-protocol.ts'

// Opens the agents that get the MCP servers, with the servers that wait for
// the next install
export function AgentsButton({
  agents,
  onClick,
}: {
  agents: McpAgentRow[]
  onClick: () => void
}) {
  const missing = agents.reduce(
    (total, agent) => total + (agent.on ? agent.missing : 0),
    0,
  )
  return (
    <Button
      variant="outline"
      aria-label={
        missing > 0
          ? `Configure agents, ${missing} servers to write`
          : undefined
      }
      onClick={onClick}
    >
      <BotIcon data-icon="inline-start" />
      Configure agents
      {missing > 0 ? <Badge variant="warning">{missing} waiting</Badge> : null}
    </Button>
  )
}
