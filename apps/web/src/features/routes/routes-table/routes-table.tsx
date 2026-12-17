import { ArrowUpDownIcon, ContainerIcon, LaptopIcon } from 'lucide-react'
import { Button } from '#ui/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#ui/components/ui/table'
import { CopyButton } from '#ui/features/copy/copy-button'
import { ExternalLink } from '#ui/features/links/external-link'
import type { RouteRow } from '#ui/features/routes/routes.ts'
import { StatusBadge } from '#ui/features/status/status-badge'
import { FIT, NoteLine } from '#ui/features/table-cells'

// The routes as rows, like the other tables (the columns keep their width:
// only the actions fit their button): the address (with its other
// names), what serves it (a container, or a server of the Mac and its folder),
// the port and whether it runs, then Copy
export function RoutesTable({
  rows,
  descending,
  onSort,
}: {
  rows: RouteRow[]
  // The rows come sorted by address: the header's button flips the order
  descending: boolean
  onSort: () => void
}) {
  return (
    <Table aria-label="Routes">
      <TableHeader>
        <TableRow>
          <TableHead aria-sort={descending ? 'descending' : 'ascending'}>
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2"
              onClick={onSort}
            >
              Address
              <ArrowUpDownIcon data-icon="inline-end" />
            </Button>
          </TableHead>
          <TableHead>Target</TableHead>
          <TableHead>Port</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className={FIT}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.url}>
            <TableCell>
              <div className="flex flex-col gap-0.5">
                <ExternalLink href={row.url} className="font-medium">
                  {row.url}
                </ExternalLink>
                {row.aliases.map((host) => (
                  <NoteLine key={host}>{host}</NoteLine>
                ))}
              </div>
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                {row.kind === 'container' ? (
                  <ContainerIcon
                    aria-label="Container"
                    className="text-muted-foreground size-4 shrink-0"
                  />
                ) : (
                  <LaptopIcon
                    aria-label="Your Mac"
                    className="text-muted-foreground size-4 shrink-0"
                  />
                )}
                <div className="flex flex-col">
                  <span className="font-mono text-xs">{row.target}</span>
                  {row.stack ? <NoteLine>{row.stack}</NoteLine> : null}
                </div>
              </div>
            </TableCell>
            <TableCell className="font-mono text-xs">{row.port}</TableCell>
            <TableCell>
              {/* A server of the Mac is listed while it runs */}
              <StatusBadge state={row.status ?? 'running'} />
            </TableCell>
            <TableCell className={`${FIT} text-right`}>
              <CopyButton text={row.url} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
