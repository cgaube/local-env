import { useNavigate, useSearch } from '@tanstack/react-router'
import { UnplugIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '#ui/components/ui/alert'
import { Card } from '#ui/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#ui/components/ui/empty'
import { Skeleton } from '#ui/components/ui/skeleton'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { AgentsButton } from '#ui/features/mcp/agents-button'
import { AgentsSheet } from '#ui/features/mcp/agents-sheet'
import { McpCatalog } from '#ui/features/mcp/mcp-catalog'
import { PageHeader } from '#ui/features/page-header/page-header'
import { RunButton } from '#ui/features/terminal/run-button'
import { plural } from '#ui/lib/plural.ts'

// The MCP page: the catalog of the servers that the sources' manifests list.
// Its header has the button for the agents that get the servers.
export function McpPage() {
  const { mcp } = useLiveData()
  const { agents } = useSearch({ from: '/mcp' })
  const navigate = useNavigate({ from: '/mcp' })
  const openAgents = (open: boolean) =>
    navigate({
      search: (search) => ({ ...search, agents: open ? 'open' : undefined }),
      replace: true,
    })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="MCP servers"
        description="MCP servers from the manifests of your sources, written into the config file of every AI agent on this computer"
      >
        {mcp?.available ? (
          <div className="flex items-center gap-2">
            <RunButton command="mcp" />
            <AgentsButton
              agents={mcp.agents}
              onClick={() => openAgents(true)}
            />
          </div>
        ) : null}
      </PageHeader>
      {!mcp ? (
        <Card className="py-0">
          <div className="p-4">
            <Skeleton className="h-6" />
          </div>
        </Card>
      ) : !mcp.available ? (
        <Card className="py-0">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UnplugIcon />
              </EmptyMedia>
              <EmptyTitle>The dashboard agent is not running</EmptyTitle>
              <EmptyDescription>
                The agent writes the servers on your computer. Start it:
                local-env start
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <>
          {mcp.agents.length === 0 && mcp.waiting > 0 ? (
            <Alert>
              <AlertTitle>No agent found yet</AlertTitle>
              <AlertDescription>
                {plural(mcp.waiting, 'server')} wait for an agent. Install one,
                open it once if it does not show up, then click Install.
              </AlertDescription>
            </Alert>
          ) : null}
          <McpCatalog servers={mcp.servers} unknown={mcp.unknown} />
        </>
      )}
      {mcp?.available ? (
        <AgentsSheet
          agents={mcp.agents}
          open={agents === 'open'}
          onOpenChange={openAgents}
        />
      ) : null}
    </div>
  )
}
