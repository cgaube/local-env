import { SearchIcon } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { Card, CardContent } from '#ui/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#ui/components/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#ui/components/ui/input-group'
import { RoutesTable } from '#ui/features/routes/routes-table'
import {
  filterRows,
  KIND_LABELS,
  kindOptions,
  NO_ROUTE_FILTERS,
  type RouteFilters,
  type RouteKind,
  type RouteRow,
} from '#ui/features/routes/routes.ts'
import { FacetedFilter } from '#ui/features/tools/faceted-filter'
import { type FilterChip, FilterChips } from '#ui/features/tools/filter-chips'
import { TablePagination } from '#ui/features/tools/table-pagination'
import { plural } from '#ui/lib/plural.ts'

// The routes as a table, filtered and paged like the Docker page's templates:
// a search, and where they run (Docker or your Mac)
export function RoutesPanel({ rows }: { rows: RouteRow[] }) {
  const [filters, setFilters] = useState<RouteFilters>(NO_ROUTE_FILTERS)
  const query = useDeferredValue(filters.query)
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(50)
  // Ascending by address, as the other pages open
  const [descending, setDescending] = useState(false)

  if (rows.length === 0) {
    return (
      <Card className="py-0">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No routes yet</EmptyTitle>
            <EmptyDescription>
              Start a container with a VIRTUAL_HOST, or add a server of your Mac
              with local-env proxy add.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    )
  }

  const applied = { ...filters, query }
  const matching = filterRows(rows, applied).toSorted(
    (a, b) => a.url.localeCompare(b.url) * (descending ? -1 : 1),
  )
  const pageCount = Math.max(Math.ceil(matching.length / pageSize), 1)
  // A filter that leaves fewer pages shows the last one
  const current = Math.min(page, pageCount - 1)
  const visible = matching.slice(current * pageSize, (current + 1) * pageSize)

  // Any filter change starts again at the first page
  const change = (patch: Partial<RouteFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }))
    setPage(0)
  }
  const chips: FilterChip[] = [
    ...(filters.query
      ? [
          {
            label: 'Search',
            value: filters.query,
            remove: () => change({ query: '' }),
          },
        ]
      : []),
    ...filters.kinds.map((kind) => ({
      label: 'Where',
      value: KIND_LABELS[kind],
      remove: () =>
        change({ kinds: filters.kinds.filter((other) => other !== kind) }),
    })),
  ]

  return (
    <div className="flex flex-col gap-3">
      <Card className="py-0">
        <CardContent className="flex flex-col gap-2 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="w-full sm:w-72">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="Filter by address, container, folder, port…"
                aria-label="Filter routes"
                value={filters.query}
                onChange={(event) => change({ query: event.target.value })}
              />
            </InputGroup>
            <FacetedFilter
              title="Where"
              options={kindOptions(rows, applied)}
              picked={filters.kinds}
              onChange={(kinds) => change({ kinds: kinds as RouteKind[] })}
            />
            <span className="text-muted-foreground ml-auto text-sm">
              {matching.length === rows.length
                ? plural(rows.length, 'route')
                : `${matching.length} of ${plural(rows.length, 'route')}`}
            </span>
          </div>
          <FilterChips chips={chips} onClear={() => change(NO_ROUTE_FILTERS)} />
        </CardContent>
      </Card>

      <Card className="py-0">
        {visible.length > 0 ? (
          <RoutesTable
            rows={visible}
            descending={descending}
            onSort={() => {
              setDescending(!descending)
              setPage(0)
            }}
          />
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No routes match the filters</EmptyTitle>
              <EmptyDescription>
                Try another name, or remove a filter.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </Card>

      <TablePagination
        page={current}
        pageCount={pageCount}
        pageSize={pageSize}
        sizeLabel="Per page"
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size)
          setPage(0)
        }}
      />
    </div>
  )
}
