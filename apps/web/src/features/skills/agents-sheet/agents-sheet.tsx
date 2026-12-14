import { BotIcon } from 'lucide-react'
import { Badge } from '#ui/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#ui/components/ui/sheet'
import type { SkillAgents } from '#services/dashboard/agent-protocol.ts'
import { AgentsForm } from '#ui/features/agents/agents-form'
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

// The form of the sheet: the shared folder, which can't be turned off, then
// a switch for each agent with its own folder
function SkillAgentsForm({
  agents,
  onClose,
}: {
  agents: SkillAgents
  onClose: () => void
}) {
  return (
    <AgentsForm
      agents={agents.linked}
      before={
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
      }
      state={agentState}
      detail={(agent) => `Found ${agent.folder.replace(/\/skills$/, '')}`}
      label={(agent) => `Install skills for ${agent.name}`}
      post={(change) => postSkillsAction({ action: 'agent', ...change })}
      onClose={onClose}
    />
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
        <SkillAgentsForm agents={agents} onClose={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  )
}
