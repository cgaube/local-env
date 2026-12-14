import { BotIcon } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#ui/components/ui/sheet'
import type { McpAgentRow } from '#services/dashboard/agent-protocol.ts'
import { AgentsForm } from '#ui/features/agents/agents-form'
import { postMcpAction } from '#ui/features/mcp/mcp.ts'
import { plural } from '#ui/lib/plural.ts'

// What a row says: its servers now, or what Save does to it
const agentState = (agent: McpAgentRow, on: boolean) => {
  if (on !== agent.on) {
    return on
      ? 'On when you save: the next install writes its servers'
      : 'Off when you save: its servers are removed'
  }
  if (!on) return 'Turned off'
  if (agent.missing > 0) {
    return `${plural(agent.written, 'server')} written, ${agent.missing} waiting: the next install writes them`
  }
  return agent.written > 0
    ? `${plural(agent.written, 'server')} written`
    : 'Gets each server you install'
}

// The agents that get the MCP servers: each has its own config file, so
// each has a switch. Save applies the switches; Cancel drops them.
export function AgentsSheet({
  agents,
  open,
  onOpenChange,
}: {
  agents: McpAgentRow[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:sm:max-w-2xl">
        <SheetHeader className="border-b">
          <SheetTitle className="flex items-center gap-2">
            <BotIcon aria-hidden="true" className="size-5" />
            Agents
          </SheetTitle>
          <SheetDescription>
            Found on this computer. This only affects MCP servers: each agent
            has its own config file, and an agent that is off loses the servers
            that local-env wrote in it.
          </SheetDescription>
        </SheetHeader>
        {agents.length > 0 ? (
          <AgentsForm
            agents={agents}
            state={agentState}
            detail={(agent) =>
              agent.reload
                ? 'Reload it, or restart it, to see a change'
                : agent.id
            }
            label={(agent) => `Write MCP servers for ${agent.name}`}
            post={(change) => postMcpAction({ action: 'agent', ...change })}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <p className="text-muted-foreground px-4 text-sm">
            No agent found yet. Install one, open it once if it does not show
            up, then reload this page.
          </p>
        )}
      </SheetContent>
    </Sheet>
  )
}
