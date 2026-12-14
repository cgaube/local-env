import {
  createColumnHelper,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
  useTable,
} from '@tanstack/react-table'
import { ArrowUpDownIcon, PlugIcon, SearchIcon } from 'lucide-react'
import { useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '#ui/components/ui/alert'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import { Card, CardContent } from '#ui/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#ui/components/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#ui/components/ui/input-group'
import { Switch } from '#ui/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#ui/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#ui/components/ui/tooltip'
import type { McpServerRow } from '#services/dashboard/agent-protocol.ts'
import { filterChips } from '#ui/features/skills/skills.ts'
import { McpServerSheet, Detail } from '#ui/features/mcp/mcp-server-sheet'
import {
  OpenServerContext,
  ServerCell,
  ServerDetailsButton,
} from '#ui/features/mcp/mcp-cell'
import {
  isWanted,
  pickLocked,
  profileLine,
  serverKey,
  serverStatus,
  statusFacet,
  usePickServer,
} from '#ui/features/mcp/mcp.ts'
import { RepositoryName } from '#ui/features/repository-name'
import {
  type CatalogFeatures,
  catalogFeatures,
} from '#ui/features/tools/catalog-table/catalog-features.ts'
import { FacetedFilter } from '#ui/features/tools/faceted-filter'
import { FilterChips } from '#ui/features/tools/filter-chips'
import { TablePagination } from '#ui/features/tools/table-pagination'
import { FIT } from '#ui/features/table-cells'
import { plural } from '#ui/lib/plural.ts'

const column = createColumnHelper<CatalogFeatures, McpServerRow>()

// The pick switch, like the tools' and the skills': the next install writes a
// picked server and removes an unpicked one. It shows the click at once,
// until the `mcp` topic gives the new state.
export function ServerPick({ server }: { server: McpServerRow }) {
  const pick = usePickServer(server)
  const [pending, setPending] = useState<boolean | null>(null)
  const choose = (on: boolean) => {
    setPending(on)
    pick.mutate(on, { onError: () => setPending(null) })
  }
  if (pending !== null && server.picked === pending) setPending(null)
  const locked = pickLocked(server)
  const profile = server.wantedBy.length > 0
  const toggle = (
    <Switch
      aria-label={`Install ${server.name}`}
      // Your profile installs it: on, and it can't be unpicked
      checked={profile || (pending ?? server.picked)}
      disabled={locked !== null}
      onCheckedChange={choose}
    />
  )
  return (
    // The switch's click area reaches 12px past it, as in the tools' table
    <div className="flex justify-end px-1.5">
      {locked ? (
        <Tooltip>
          {/* A disabled switch gets no pointer events: its wrapper shows why */}
          <TooltipTrigger render={<span tabIndex={0} />}>
            {toggle}
          </TooltipTrigger>
          <TooltipContent>{locked}</TooltipContent>
        </Tooltip>
      ) : (
        toggle
      )}
    </div>
  )
}

// The badge, with why a server is not installed
function ServerStatus({ server }: { server: McpServerRow }) {
  const status = serverStatus(server)
  const badge = <Badge variant={status.variant}>{status.label}</Badge>
  if (!server.reason) return badge
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} />}>{badge}</TooltipTrigger>
      <TooltipContent>{server.reason}</TooltipContent>
    </Tooltip>
  )
}

const columns = column.columns([
  // Searched by its name, description and target
  column.accessor(
    (server) => `${server.name} ${server.description ?? ''} ${server.target}`,
    {
      id: 'server',
      filterFn: 'includesString',
      sortFn: 'text',
      header: ({ column: header }) => (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2"
          onClick={() => header.toggleSorting()}
        >
          Server
          <ArrowUpDownIcon data-icon="inline-end" />
        </Button>
      ),
      cell: ({ row: { original: server } }) => (
        <ServerCell
          id={serverKey(server)}
          name={server.name}
          description={server.description ?? server.target}
          profile={profileLine(server.wantedBy)}
        />
      ),
    },
  ),
  // The local-env source that lists it, like the profiles
  column.accessor('source', {
    filterFn: 'oneOf',
    header: 'Source',
    cell: ({ getValue }) => <RepositoryName name={getValue()} />,
  }),
  column.accessor((server) => (server.kind === 'remote' ? 'Remote' : 'Local'), {
    id: 'kind',
    filterFn: 'oneOf',
    header: 'Type',
    cell: ({ getValue }) => <Badge variant="outline">{getValue()}</Badge>,
  }),
  column.accessor(statusFacet, {
    id: 'status',
    filterFn: 'oneOf',
    header: 'Status',
    cell: ({ row: { original: server } }) => <ServerStatus server={server} />,
  }),
  column.display({
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row: { original: server } }) => (
      <div className="flex items-center justify-end gap-2">
        <ServerPick server={server} />
        <ServerDetailsButton id={serverKey(server)} name={server.name} />
      </div>
    ),
  }),
])

// What the last install could not do: a name taken, a secret it could not
// read, a name that no manifest offers
function Problems({
  servers,
  unknown,
}: {
  servers: McpServerRow[]
  unknown: { name: string; wantedBy: string[] }[]
}) {
  const blocked = servers.filter(
    ({ state }) => state === 'clash' || state === 'skipped',
  )
  return (
    <>
      {blocked.map((server) => (
        <Alert key={serverKey(server)} variant="warning">
          <AlertTitle>{server.name} is not installed</AlertTitle>
          <AlertDescription className="whitespace-pre-line">
            {server.reason}
          </AlertDescription>
        </Alert>
      ))}
      {unknown.map(({ name, wantedBy }) => (
        <Alert key={`unknown:${name}`} variant="warning">
          <AlertTitle>{name} is not offered</AlertTitle>
          <AlertDescription>
            {wantedBy.join(', ')} installs it, and the manifest of its source
            lists no MCP server with that name.
          </AlertDescription>
        </Alert>
      ))}
    </>
  )
}

// The servers of every manifest: searched, filtered by source, type and
// status, in pages, each with Install or Remove
export function McpCatalog({
  servers,
  unknown,
}: {
  servers: McpServerRow[]
  unknown: { name: string; wantedBy: string[] }[]
}) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'server', desc: false },
  ])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 25,
  })
  // The server whose details are open, by its key
  const [opened, setOpened] = useState<string | null>(null)
  const openedServer =
    servers.find((server) => serverKey(server) === opened) ?? null
  const table = useTable({
    features: catalogFeatures,
    data: servers,
    columns,
    getRowId: serverKey,
    onSortingChange: setSorting,
    // New filters show their first page
    onColumnFiltersChange: (updater) => {
      setColumnFilters(updater)
      setPagination((current) => ({ ...current, pageIndex: 0 }))
    },
    onPaginationChange: setPagination,
    // The rows are new on every live update: the page stays
    autoResetPageIndex: false,
    state: { sorting, columnFilters, pagination },
  })

  if (servers.length === 0) {
    return (
      <>
        <Problems servers={servers} unknown={unknown} />
        <Card className="py-0">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PlugIcon />
              </EmptyMedia>
              <EmptyTitle>No MCP servers yet</EmptyTitle>
              <EmptyDescription>
                Your sources list no MCP servers yet. When a source adds some,
                they show here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      </>
    )
  }

  const pageCount = table.getPageCount()
  if (pagination.pageIndex > 0 && pagination.pageIndex >= pageCount) {
    setPagination({ ...pagination, pageIndex: Math.max(pageCount - 1, 0) })
  }
  const matching = table.getFilteredRowModel().rows.length
  const search = table.getColumn('server')
  const query = (search?.getFilterValue() as string | undefined) ?? ''
  const visible = table.getRowModel().rows
  const chips = filterChips(
    columnFilters,
    { source: 'Source', kind: 'Type', status: 'Status' },
    (id, value) => table.getColumn(id)?.setFilterValue(value),
  )
  // A faceted filter for a column, like the profiles' source filter
  const facet = (id: 'source' | 'kind' | 'status', title: string) => {
    const facetColumn = table.getColumn(id)
    const picked = (facetColumn?.getFilterValue() as string[] | undefined) ?? []
    const counts = facetColumn?.getFacetedUniqueValues() ?? new Map()
    return (
      <FacetedFilter
        title={title}
        options={[...new Set([...picked, ...counts.keys()])]
          .sort()
          .map((value) => ({ value, count: counts.get(value) ?? 0 }))}
        picked={picked}
        onChange={(values) => facetColumn?.setFilterValue(values)}
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Problems servers={servers} unknown={unknown} />
      <Card className="py-0">
        <CardContent className="flex flex-col gap-2 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="w-full sm:w-72">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Filter by name, description…"
                aria-label="Search MCP servers"
                value={query}
                onChange={(event) => search?.setFilterValue(event.target.value)}
              />
            </InputGroup>
            {facet('source', 'Source')}
            {facet('kind', 'Type')}
            {facet('status', 'Status')}
            <div className="ml-auto flex items-center gap-3">
              <span className="text-muted-foreground text-sm">
                {matching === servers.length
                  ? plural(servers.length, 'server')
                  : `${matching} of ${plural(servers.length, 'server')}`}
              </span>
            </div>
          </div>
          <FilterChips
            chips={chips}
            onClear={() => table.setColumnFilters([])}
          />
        </CardContent>
      </Card>
      <Card className="py-0">
        <OpenServerContext value={setOpened}>
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id}>
                  {group.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      className={header.id === 'server' ? undefined : FIT}
                    >
                      {header.isPlaceholder ? null : (
                        <table.FlexRender header={header} />
                      )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {visible.length > 0 ? (
                visible.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={
                          cell.column.id === 'server' ? undefined : FIT
                        }
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={table.getVisibleLeafColumns().length}
                    className="text-muted-foreground h-24 text-center"
                  >
                    No servers match the filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </OpenServerContext>
      </Card>
      <TablePagination
        page={pagination.pageIndex}
        pageCount={pageCount}
        pageSize={pagination.pageSize}
        onPageChange={(page) => table.setPageIndex(page)}
        onPageSizeChange={(size) =>
          setPagination({ pageIndex: 0, pageSize: size })
        }
      />
      <McpServerSheet
        server={openedServer}
        onClose={() => setOpened(null)}
        details={
          openedServer ? (
            <Detail label="Status">
              <span className="flex flex-col items-start gap-1">
                <Badge variant={serverStatus(openedServer).variant}>
                  {serverStatus(openedServer).label}
                </Badge>
                {profileLine(openedServer.wantedBy) ? (
                  <span className="text-muted-foreground">
                    {profileLine(openedServer.wantedBy)}
                  </span>
                ) : null}
                {openedServer.reason ? (
                  <span className="text-muted-foreground whitespace-pre-line">
                    {openedServer.reason}
                  </span>
                ) : null}
              </span>
            </Detail>
          ) : null
        }
        footer={
          openedServer ? (
            <div className="flex w-full items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {isWanted(openedServer)
                  ? 'Picked: the next install writes it'
                  : 'Pick it: the next install writes it'}
              </span>
              <ServerPick server={openedServer} />
            </div>
          ) : null
        }
      />
    </div>
  )
}
