import { Card } from '#ui/components/ui/card'
import { Skeleton } from '#ui/components/ui/skeleton'
import { useDomain } from '#ui/features/config/use-domain.ts'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { PageHeader } from '#ui/features/page-header/page-header'
import { AddRouteHelp } from '#ui/features/routes/add-route-help'
import { RoutesPanel } from '#ui/features/routes/routes-panel'
import { toRouteRows } from '#ui/features/routes/routes.ts'

// Every address behind the proxy: the containers, and the servers that run on
// the Mac
export function RoutesPage() {
  const { routes, hostRoutes } = useLiveData()
  const domain = useDomain()
  const rows = routes ? toRouteRows(routes, hostRoutes) : null

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Routes"
        description="Containers and servers on your computer, each at its own https address."
      >
        <AddRouteHelp domain={domain} />
      </PageHeader>
      {rows ? (
        <RoutesPanel rows={rows} />
      ) : (
        <Card className="py-0">
          <div className="p-4">
            <Skeleton className="h-6" />
          </div>
        </Card>
      )}
      {hostRoutes && !hostRoutes.available ? (
        <p className="text-muted-foreground text-sm">
          The servers of your Mac are listed while the dashboard agent runs:
          local-env start.
        </p>
      ) : null}
    </div>
  )
}
