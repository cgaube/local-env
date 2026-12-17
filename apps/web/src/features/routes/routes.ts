import type {
  HostRoutesState,
  Route,
} from '#ui/features/live-data/live-data.ts'

// local-env's own services are listed on the overview
export const CORE_STACK = 'local-env'

export const userRoutes = (routes: Route[]) =>
  routes.filter((route) => route.stack !== CORE_STACK)

// One line of the Routes page: a container, or a server of the Mac
export type RouteRow = {
  url: string
  // The other names of the same container
  aliases: string[]
  kind: 'container' | 'mac'
  // The container's name, or the folder the server was added from
  target: string
  // The container's stack
  stack: string | null
  port: string
  // Containers only: a server of the Mac is listed while it runs
  status: string | null
}

// Containers first, then the Mac, each by name: the order of
// `local-env proxy routes` is by name over both
export const toRouteRows = (
  routes: Route[],
  hostRoutes: HostRoutesState | null,
): RouteRow[] =>
  [
    ...userRoutes(routes).map((route): RouteRow => ({
      url: route.url,
      aliases: route.hosts.slice(1),
      kind: 'container',
      target: route.container,
      stack: route.stack,
      port: route.port,
      status: route.status,
    })),
    ...(hostRoutes?.available
      ? hostRoutes.routes.map((route): RouteRow => ({
          url: `https://${route.host}`,
          aliases: [],
          kind: 'mac',
          target: route.folder,
          stack: null,
          port: String(route.port),
          status: null,
        }))
      : []),
  ].sort((a, b) => a.url.localeCompare(b.url))

export type RouteKind = RouteRow['kind']

export const KIND_LABELS: Record<RouteKind, string> = {
  container: 'Docker',
  mac: 'Mac',
}

// The filters of the Routes page: none picked in a facet keeps every row
export type RouteFilters = { query: string; kinds: RouteKind[] }
export const NO_ROUTE_FILTERS: RouteFilters = { query: '', kinds: [] }

// Matches the search (the address, its aliases, the container or folder, the
// stack, the port) and where it runs
export const filterRows = (rows: RouteRow[], filters: RouteFilters) => {
  const needle = filters.query.trim().toLowerCase()
  return rows.filter(
    (row) =>
      (filters.kinds.length === 0 || filters.kinds.includes(row.kind)) &&
      (!needle ||
        [row.url, ...row.aliases, row.target, row.stack, row.port]
          .join(' ')
          .toLowerCase()
          .includes(needle)),
  )
}

// Where a route runs, each with the number of rows that have it among those
// the search keeps
export const kindOptions = (rows: RouteRow[], filters: RouteFilters) => {
  const searched = filterRows(rows, { ...filters, kinds: [] })
  return (['container', 'mac'] as const).map((kind) => ({
    value: kind,
    label: KIND_LABELS[kind],
    count: searched.filter((row) => row.kind === kind).length,
  }))
}
