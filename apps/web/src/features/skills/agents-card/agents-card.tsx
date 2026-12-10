import { LinkIcon } from 'lucide-react'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#ui/components/ui/card'
import { Switch } from '#ui/components/ui/switch'
import type { SkillAgents } from '#services/dashboard/agent-protocol.ts'
import { useSkillsAction } from '#ui/features/skills/skills.ts'
import { plural } from '#ui/lib/plural.ts'

// The agents that get the skills: the shared copy, which most agents read
// and which can't be turned off, then each agent with its own folder, with a
// switch for its links
export function AgentsCard({ agents }: { agents: SkillAgents }) {
  const action = useSkillsAction()
  const pendingAgent =
    action.isPending && action.variables.action === 'agent'
      ? action.variables.agent
      : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Agents</CardTitle>
        <CardDescription>
          Found on this Mac. Each skill has one copy in ~/.agents/skills. The
          other agents get a link to it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
            <div className="flex flex-col gap-0.5">
              <span className="font-medium">Shared folder</span>
              <span className="text-muted-foreground text-sm">
                {agents.shared.length > 0
                  ? `Read by ${agents.shared.map(({ name }) => name).join(', ')}`
                  : 'Read by Codex, Cursor, GitHub Copilot and more'}
              </span>
            </div>
            <Badge variant="secondary">Always on</Badge>
          </li>
          {agents.linked.map((agent) => (
            <li
              key={agent.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0"
            >
              <div className="flex flex-col gap-0.5">
                <span className="font-medium">{agent.name}</span>
                <span className="text-muted-foreground text-sm">
                  {agent.on
                    ? `${plural(agent.links, 'skill')} linked${agent.missing > 0 ? `, ${agent.missing} missing` : ''}`
                    : 'Turned off'}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {agent.on && agent.missing > 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pendingAgent === agent.id}
                    onClick={() =>
                      action.mutate({
                        action: 'agent',
                        agent: agent.id,
                        on: true,
                      })
                    }
                  >
                    <LinkIcon data-icon="inline-start" />
                    Link now
                  </Button>
                ) : null}
                <Switch
                  aria-label={`Install skills for ${agent.name}`}
                  checked={agent.on}
                  disabled={pendingAgent === agent.id}
                  onCheckedChange={(on) =>
                    action.mutate({ action: 'agent', agent: agent.id, on })
                  }
                />
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
