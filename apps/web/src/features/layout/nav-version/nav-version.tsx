import { RefreshCwIcon, TagIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '#ui/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#ui/components/ui/dropdown-menu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '#ui/components/ui/sidebar'
import { isNewer } from '#cli/core/homebrew.ts'
import { useLatestVersion } from '#ui/features/version/use-latest-version.ts'

// The version of local-env, at the very bottom of the sidebar, and a menu
// with the latest one and Check for updates. Update is just above it
// (nav-update). A build that isn't the Homebrew release says so, with its
// commit: its version is only the one it will be released as, and brew
// doesn't update it.

// Where the update check answers
const AT = 'bottom-center'

const DEV_LABELS = {
  checkout: {
    label: 'Dev build',
    title: 'Built from a checkout (bun run compile), not a Homebrew release',
  },
  'dev-server': {
    label: 'Dev server',
    title: 'Served by bun run dev, with hot reload',
  },
} as const

export function NavVersion({ build = __LOCAL_ENV_BUILD__ }) {
  const latest = useLatestVersion()
  const release = build.kind === 'release'
  const dev = build.kind === 'release' ? null : DEV_LABELS[build.kind]
  const checking = latest.isFetching

  // The answer comes as a toast: the menu closes on the click
  const checkForUpdates = async () => {
    // Bottom center, near the version line it answers. The answers replace
    // the loading toast (same id) in the same place.
    const id = toast.loading('Checking for updates…', { position: AT })
    const result = await latest.refetch()
    const found = result.data
    if (result.isError) {
      toast.error("Couldn't reach GitHub", {
        id,
        position: AT,
        description: 'Try again later.',
      })
    } else if (!release) {
      toast.info('A dev build updates with git', {
        id,
        position: AT,
        description: found ? `The latest release is v${found}.` : undefined,
      })
    } else if (found && isNewer(found, build.version)) {
      toast.info(`local-env ${found} is out`, {
        id,
        position: AT,
        description: `You run v${build.version}. Click Update, just above.`,
      })
    } else {
      toast.success("You're up to date", {
        id,
        position: AT,
        description: `v${build.version} is the latest.`,
      })
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="sm"
                className="text-muted-foreground text-xs"
                title={dev?.title}
              />
            }
          >
            {/* All that shows while the sidebar shows only icons */}
            <TagIcon />
            {dev ? <Badge variant="warning">{dev.label}</Badge> : 'local-env'}
            <span className="truncate">
              {/* The commit of a dev build is in the menu: too long here */}v
              {build.version}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            className="w-auto min-w-(--anchor-width)"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex justify-between gap-6">
                <span>Running</span>
                <span className="text-foreground font-mono">
                  v{build.version}
                </span>
              </DropdownMenuLabel>
              {dev && build.commit ? (
                <DropdownMenuLabel className="flex justify-between gap-6">
                  <span>Commit</span>
                  <span className="text-foreground font-mono">
                    {build.commit}
                  </span>
                </DropdownMenuLabel>
              ) : null}
              <DropdownMenuLabel className="flex justify-between gap-6">
                <span>Latest</span>
                <span className="text-foreground font-mono">
                  {checking
                    ? 'Checking…'
                    : latest.data
                      ? `v${latest.data}`
                      : 'Unknown'}
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem disabled={checking} onClick={checkForUpdates}>
                <RefreshCwIcon />
                Check for updates
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
