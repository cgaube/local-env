import { DownloadIcon, RefreshCwIcon } from 'lucide-react'
import type { AgentCommand } from '#services/dashboard/agent-protocol.ts'
import { Button } from '#ui/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#ui/components/ui/tooltip'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { useTerminal } from '#ui/features/terminal/terminal-provider'

// verb: what the tip says it does; line: the command to type instead
const BUTTONS = {
  install: {
    icon: DownloadIcon,
    label: 'Install tools',
    running: 'Installing…',
    verb: 'install',
    line: 'local-env install',
  },
  update: {
    icon: RefreshCwIcon,
    label: 'Update',
    running: 'Updating…',
    verb: 'update',
    line: 'local-env update',
  },
  apps: {
    icon: RefreshCwIcon,
    label: 'Update apps',
    running: 'Updating…',
    verb: 'update the apps',
    line: 'local-env apps update',
  },
  skills: {
    icon: RefreshCwIcon,
    // Not the sidebar's Update, which updates everything
    label: 'Update skills',
    running: 'Updating…',
    verb: 'update the skills',
    line: 'local-env skills update',
  },
  mcp: {
    icon: RefreshCwIcon,
    label: 'Update MCP servers',
    running: 'Updating…',
    verb: 'update the MCP servers',
    line: 'local-env mcp update',
  },
} as const

// Runs `local-env install`, `update` or one kind's `update` in the terminal
// sheet, through the dashboard agent, whenever the user wants: with nothing
// waiting too. During its run, it opens the terminal.
export function RunButton({
  command,
  blocked = null,
}: {
  command: Exclude<AgentCommand, 'deploy'>
  // Why it can't run yet (a value missing): disabled, with this as its tip
  blocked?: string | null
}) {
  const { agent } = useLiveData()
  const terminal = useTerminal()
  const { icon: Icon, label, running, verb, line } = BUTTONS[command]
  const runs = agent?.run?.command === command && agent.run.status === 'running'
  const reason = !agent?.available
    ? `Run local-env start to ${verb} from here, or ${line} in your terminal`
    : runs
      ? null
      : blocked

  if (reason) {
    return (
      <Tooltip>
        {/* A disabled button gets no pointer events: the span shows the tip */}
        <TooltipTrigger render={<span tabIndex={0} />}>
          <Button variant="outline" disabled>
            <Icon data-icon="inline-start" />
            {label}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    )
  }
  return (
    <Button
      variant="outline"
      onClick={() => (runs ? terminal.show() : terminal.run(command))}
    >
      <Icon data-icon="inline-start" />
      {runs ? running : label}
    </Button>
  )
}
