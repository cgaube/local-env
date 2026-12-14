import { ArrowUpCircleIcon } from 'lucide-react'
import { cn } from 'cn'
import { useState } from 'react'
import { Button } from '#ui/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#ui/components/ui/dialog'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '#ui/components/ui/sidebar'
import { isNewer, UPDATE_COMMAND } from '#cli/core/homebrew.ts'
import { CodeSnippet } from '#ui/features/copy/code-snippet'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { useTerminal } from '#ui/features/terminal/terminal-provider'
import { useLatestVersion } from '#ui/features/version/use-latest-version.ts'

// A new release: what `local-env update` does, run here by the dashboard
// agent, or in a terminal without it
function UpdateDialog({
  version,
  open,
  onOpenChange,
  onUpdate,
}: {
  version: string
  open: boolean
  onOpenChange: (open: boolean) => void
  // Runs it in the terminal sheet: null when the agent isn't running
  onUpdate: (() => void) | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update local-env</DialogTitle>
          <DialogDescription>
            local-env {version} is out.{' '}
            {onUpdate
              ? 'Update from here, or run this in your terminal.'
              : 'Run this in your terminal.'}
          </DialogDescription>
        </DialogHeader>
        <CodeSnippet code={UPDATE_COMMAND} />
        <p className="text-muted-foreground text-sm">
          It installs the new version with Homebrew, then restarts the core
          services on it, this dashboard included, and updates your sources and
          stacks.
        </p>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
          {onUpdate ? <Button onClick={onUpdate}>Update</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// `local-env update`, in the sidebar between Install and the version: it
// brings everything up to date, whatever local-env manages: the sources,
// the core services, the content they install, and local-env itself when a
// release is out. Its text names no kind, so a new section needs no edit
// here. It is useful at any time. Highlighted when a new release is out: a click then
// says what it does first. It runs in the terminal sheet.
export function NavUpdate({ build = __LOCAL_ENV_BUILD__ }) {
  const latest = useLatestVersion()
  const { agent } = useLiveData()
  const terminal = useTerminal()
  const [dialogOpen, setDialogOpen] = useState(false)
  const run = agent?.available
    ? () => {
        setDialogOpen(false)
        terminal.run('update')
      }
    : null
  const updating =
    agent?.run?.command === 'update' && agent.run.status === 'running'
  // A dev build updates with git: never a release for it
  const release =
    build.kind === 'release' &&
    latest.data &&
    isNewer(latest.data, build.version)
      ? latest.data
      : null
  const reason =
    updating || release || run
      ? null
      : 'Run local-env start to update from here, or local-env update in your terminal'
  const line = updating
    ? 'Running…'
    : release
      ? `local-env ${release} is out`
      : (reason ?? 'Everything, to the latest')

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="lg"
          aria-label={release ? `Update to ${release}` : 'Update'}
          aria-disabled={reason !== null}
          // Collapsed, only the icon shows: the tooltip says the rest
          tooltip={`Update: ${line}`}
          className={cn(
            release &&
              !updating &&
              'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground',
            reason && 'cursor-not-allowed opacity-60',
          )}
          onClick={() => {
            if (updating) terminal.show()
            else if (release) setDialogOpen(true)
            else run?.()
          }}
        >
          <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg">
            <ArrowUpCircleIcon />
          </div>
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium">Update</span>
            <span className="truncate text-xs opacity-80" title={line}>
              {line}
            </span>
          </div>
        </SidebarMenuButton>
        {release ? (
          <UpdateDialog
            version={release}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            onUpdate={run}
          />
        ) : null}
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
