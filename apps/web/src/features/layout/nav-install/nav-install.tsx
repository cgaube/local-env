import { DownloadIcon } from 'lucide-react'
import {
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '#ui/components/ui/sidebar'
import { cn } from 'cn'
import { Spinner } from '#ui/components/ui/spinner'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { useSettling } from '#ui/features/live-data/settling.ts'
import { useTerminal } from '#ui/features/terminal/terminal-provider'
import { useToolChanges } from '#ui/features/tools/use-tool-changes.ts'

// `local-env install`, at the bottom of the sidebar, above the version, shown
// only when something waits (or runs): it applies your whole setup (the tools
// and the profile you picked, their stacks, the skills and the MCP servers),
// so it is on every page. It stands out with the count, its second line splits
// it by kind, and it runs in the terminal sheet at once. When only skills, or
// only MCP servers, wait, it runs `local-env skills update` or `mcp update`:
// no playbook, no password. With nothing waiting, the Tools page's Install
// tools button runs it.
export function NavInstall() {
  const { agent } = useLiveData()
  const terminal = useTerminal()
  const changes = useToolChanges()
  // A pick was saved, and the stream hasn't sent its effect yet
  const settling = useSettling()
  const command = changes.only ?? 'install'
  const running =
    agent?.run?.status === 'running' &&
    (agent.run.command === 'install' ||
      agent.run.command === 'skills' ||
      agent.run.command === 'mcp')
      ? agent.run.command
      : null
  if (!running && changes.count === 0) return null
  // Why it can't run now: a skills update needs no values
  const reason = running
    ? null
    : !agent?.available
      ? 'Run local-env start to install from here, or local-env install in your terminal'
      : command === 'install' &&
          changes.missing.length + changes.secrets.length > 0
        ? 'Set the missing variables first, on the Tools page'
        : null
  const waits = !running
  const line = running ? 'Running…' : (reason ?? changes.summary)
  const label = waits
    ? `Install, ${changes.count} ${changes.count === 1 ? 'change' : 'changes'}`
    : 'Install'

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="lg"
          aria-label={label}
          aria-disabled={reason !== null}
          aria-busy={settling}
          // Collapsed, only the icon shows: the tooltip says the rest
          tooltip={`${label}: ${line}`}
          className={cn(
            waits &&
              !reason &&
              'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground',
            reason && 'cursor-not-allowed opacity-60',
          )}
          onClick={() => {
            if (running) terminal.show()
            else if (!reason) terminal.run(command)
          }}
        >
          <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg">
            {/* The count below is out of date until the stream answers */}
            {settling && !running ? (
              <Spinner aria-label="Updating the count" />
            ) : (
              <DownloadIcon />
            )}
          </div>
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium">Install</span>
            <span className="truncate text-xs opacity-80" title={line}>
              {line}
            </span>
          </div>
        </SidebarMenuButton>
        {waits ? (
          <SidebarMenuBadge
            aria-hidden
            className={cn(
              'top-1/2 -translate-y-1/2',
              !reason && 'text-primary-foreground',
            )}
          >
            {changes.count}
          </SidebarMenuBadge>
        ) : null}
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
