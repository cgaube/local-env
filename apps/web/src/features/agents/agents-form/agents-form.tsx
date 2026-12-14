import { useMutation } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '#ui/components/ui/button'
import { SheetFooter } from '#ui/components/ui/sheet'
import { Spinner } from '#ui/components/ui/spinner'
import { Switch } from '#ui/components/ui/switch'

// An agent with a switch: the Skills page and the MCP page both list them
export type AgentSwitch = {
  id: string
  name: string
  on: boolean
  // What waits for it: skill links, or MCP servers, not written yet
  missing: number
}

type Result =
  | { ok: true; message: string }
  | { ok: false; error: { message: string } }

// The agents to send on Save: the switches that changed, and the agents on
// with something missing (turning one on writes it)
export const agentChanges = (
  agents: AgentSwitch[],
  draft: Record<string, boolean>,
) =>
  agents.flatMap((agent) => {
    const on = draft[agent.id] ?? agent.on
    return on !== agent.on || (on && agent.missing > 0)
      ? [{ agent: agent.id, on }]
      : []
  })

// The form of an agents sheet: a switch for each agent, then Cancel and Save.
// Mounted when the sheet opens, so each opening starts from the live state.
// Save sends the changes one at a time: the agent takes a lock for each.
export function AgentsForm<T extends AgentSwitch>({
  agents,
  before,
  state,
  detail,
  label,
  post,
  onClose,
}: {
  agents: T[]
  // Rows above the agents, with no switch
  before?: ReactNode
  // What a row says: its state now, or what Save does to it
  state: (agent: T, on: boolean) => string
  // The line under it: where the agent was found
  detail: (agent: T) => string
  // The accessible name of its switch
  label: (agent: T) => string
  post: (change: { agent: string; on: boolean }) => Promise<Result>
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Record<string, boolean>>({})
  const changes = agentChanges(agents, draft)
  const save = useMutation({
    mutationFn: async () => {
      let failed = false
      for (const change of changes) {
        const result = await post(change)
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
        {before}
        {agents.map((agent) => {
          const on = draft[agent.id] ?? agent.on
          return (
            <li
              key={agent.id}
              className="flex items-center justify-between gap-3 py-3 last:pb-0"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium">{agent.name}</span>
                <span className="text-muted-foreground text-sm">
                  {state(agent, on)}
                </span>
                <span className="text-muted-foreground truncate font-mono text-xs">
                  {detail(agent)}
                </span>
              </div>
              <Switch
                aria-label={label(agent)}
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
