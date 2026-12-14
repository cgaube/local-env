import { useMutation } from '@tanstack/react-query'
import type { VariantProps } from 'class-variance-authority'
import { toast } from 'sonner'
import type {
  McpAction,
  McpActionResult,
  McpServerRow,
} from '#services/dashboard/agent-protocol.ts'
import type { badgeVariants } from '#ui/components/ui/badge'
import { startSettling, stopSettling } from '#ui/features/live-data/settling.ts'

// The MCP page (architecture/mcp.md): the servers that the sources' manifests
// list. You pick them here, like the tools and the skills: `local-env
// install` writes them into your agents. The state comes from the `mcp`
// topic of /api/events.

export const postMcpAction = async ({
  action,
  ...body
}: McpAction): Promise<McpActionResult> => {
  const response = await fetch(`/api/mcp/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  try {
    return (await response.json()) as McpActionResult
  } catch {
    return {
      ok: false,
      error: {
        code: 'ERROR',
        message: `/api/mcp/${action}: ${response.status}`,
      },
    }
  }
}

// The profiles that install a server, under its name, as the Tools page says
// it: "In the Backend profile"
export const profileLine = (wantedBy: string[]) =>
  wantedBy.length === 0
    ? null
    : wantedBy.length === 1
      ? `In the ${wantedBy[0]} profile`
      : `In the ${wantedBy.slice(0, -1).join(', ')} and ${wantedBy.at(-1)} profiles`

type ServerStatus = {
  label: string
  variant: NonNullable<VariantProps<typeof badgeVariants>['variant']>
}

// Picked, or installed by your profile: wanted
export const isWanted = (server: McpServerRow) =>
  server.picked || server.wantedBy.length > 0

// What the badge shows: whether the next install writes it, keeps it or
// removes it
export const serverStatus = (server: McpServerRow): ServerStatus => {
  const wanted = isWanted(server)
  switch (server.state) {
    case 'installed':
      return wanted
        ? { label: 'Installed', variant: 'success' }
        : { label: 'To remove', variant: 'warning' }
    case 'available':
      return wanted
        ? { label: 'To install', variant: 'warning' }
        : { label: 'Available', variant: 'secondary' }
    case 'clash':
      return { label: 'Name taken', variant: 'warning' }
    case 'skipped':
      return { label: 'Not installed', variant: 'warning' }
    case 'duplicate':
      return { label: 'Offered twice', variant: 'secondary' }
  }
}

// The value of the Status filter: For your profile for the servers that
// your profile installs, else the badge
export const statusFacet = (server: McpServerRow) =>
  server.wantedBy.length > 0 ? 'For your profile' : serverStatus(server).label

// Why the pick switch is off: your profile installs it, or it can't be
// installed. For the tooltip.
export const pickLocked = (server: McpServerRow) =>
  server.wantedBy.length > 0
    ? `${server.wantedBy.join(', ')} installs ${server.name}: it can't be unpicked`
    : server.state === 'duplicate'
      ? server.reason
      : null

// The key of a row, and of the action that runs on it
export const serverKey = ({
  name,
  source,
}: Pick<McpServerRow, 'name' | 'source'>) => `${source}\0${name}`

// Picks or unpicks a server: the next install writes or removes it. An error
// shows as a toast; the `mcp` topic brings the new state.
export const usePickServer = ({
  name,
  source,
}: Pick<McpServerRow, 'name' | 'source'>) =>
  useMutation({
    mutationFn: (on: boolean) =>
      postMcpAction({ action: 'pick', name, source, on }),
    onMutate: startSettling,
    onSuccess: (result) => {
      if (!result.ok) {
        stopSettling()
        toast.error(result.error.message)
      }
    },
    onError: (error) => {
      stopSettling()
      toast.error(error.message)
    },
  })
