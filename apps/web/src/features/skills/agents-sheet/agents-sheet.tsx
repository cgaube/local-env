import { useMutation } from '@tanstack/react-query'
import { BotIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import { Spinner } from '#ui/components/ui/spinner'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#ui/components/ui/sheet'
import { Switch } from '#ui/components/ui/switch'
import type { SkillAgents } from '#services/dashboard/agent-protocol.ts'
import { postSkillsAction } from '#ui/features/skills/skills.ts'
import { plural } from '#ui/lib/plural.ts'

type LinkedAgent = SkillAgents['linked'][number]

// What a row says: its links now, or what Save does to it
const agentState = (agent: LinkedAgent, on: boolean) => {
  if (on !== agent.on) return on ? 'On when you save' : 'Off when you save'
  if (!on) return 'Turned off'
  if (agent.missing > 0) {
    return `${plural(agent.links, 'skill')} linked, ${agent.missing} missing: Save links them`
  }
  return agent.links > 0
    ? `${plural(agent.links, 'skill')} linked`
    : 'Gets a link to each skill you install'
}

// The agents to send on Save: the switches that changed, and the agents on
// with links missing (turning one on links them)
export const agentChanges = (
  linked: LinkedAgent[],
  draft: Record<string, boolean>,
) =>
  linked.flatMap((agent) => {
    const on = draft[agent.id] ?? agent.on
    return on !== agent.on || (on && agent.missing > 0)
      ? [{ agent: agent.id, on }]
      : []
  })

// The form of the sheet: mounted when it opens, so each opening starts from
// the live state
function AgentsForm({
  agents,
  onClose,
}: {
  agents: SkillAgents
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Record<string, boolean>>({})
  const changes = agentChanges(agents.linked, draft)
  const save = useMutation({
    // One at a time: the agent takes the skills lock for each
    mutationFn: async () => {
      let failed = false
      for (const change of changes) {
        const result = await postSkillsAction({ action: 'agent', ...change })
        if (result.ok) toast.success(result.message)
        else {
          failed = true
          toast.error(result.error.message)
        }
      }
      return failed
    },
    onSuccess: (failed) => {
      if (!failed) onClose()
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <>
      <ul className="divide-y overflow-y-auto px-4 pb-4">
        <li className="flex items-center justify-between gap-3 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium">Shared folder</span>
            <span className="text-muted-foreground text-sm">
              {agents.shared.length > 0
                ? `Read by ${agents.shared.map(({ name }) => name).join(', ')}`
                : 'Read by Codex, Cursor, GitHub Copilot and more'}
            </span>
            <span className="text-muted-foreground font-mono text-xs">
              ~/.agents/skills
            </span>
          </div>
          <Badge variant="secondary">Always on</Badge>
        </li>
        {agents.linked.map((agent) => {
          const on = draft[agent.id] ?? agent.on
          return (
            <li
              key={agent.id}
              className="flex items-center justify-between gap-3 py-3 last:pb-0"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium">{agent.name}</span>
                <span className="text-muted-foreground text-sm">
                  {agentState(agent, on)}
                </span>
                <span className="text-muted-foreground truncate font-mono text-xs">
                  Found {agent.folder.replace(/\/skills$/, '')}
                </span>
              </div>
              <Switch
                aria-label={`Install skills for ${agent.name}`}
                checked={on}
                disabled={save.isPending}
                onCheckedChange={(checked) =>
                  setDraft({ ...draft, [agent.id]: checked })
                }
              />
            </li>
          )
        })}
      </ul>
      <SheetFooter className="mt-auto flex-row justify-end border-t">
        <Button variant="outline" disabled={save.isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={changes.length === 0 || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </SheetFooter>
    </>
  )
}

// The agents that get the skills: the shared copy, which most agents read
// and which can't be turned off, then each agent with its own folder, with a
// switch for its links. Save applies the switches; Cancel drops them.
export function AgentsSheet({
  agents,
  open,
  onOpenChange,
}: {
  agents: SkillAgents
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
            Found on this computer. Each skill has one copy in ~/.agents/skills.
            The other agents get a link to it.
          </SheetDescription>
        </SheetHeader>
        <AgentsForm agents={agents} onClose={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  )
}
