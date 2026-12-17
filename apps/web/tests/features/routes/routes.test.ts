import type { HostRoutesState } from '#ui/features/live-data/live-data.ts'
import {
  filterRows,
  kindOptions,
  NO_ROUTE_FILTERS,
  toRouteRows,
  userRoutes,
} from '#ui/features/routes/routes.ts'
import { buildRoute } from '#ui-tests/support/factories.ts'

describe('userRoutes', () => {
  test("leaves out local-env's own services", () => {
    const mail = buildRoute()
    const dockhand = buildRoute({ stack: 'local-env', container: 'dockhand' })

    expect(userRoutes([mail, dockhand])).toEqual([mail])
  })
})

describe('toRouteRows', () => {
  const mac: HostRoutesState = {
    available: true,
    routes: [{ host: 'app.dev.test', port: 5173, folder: '/code/app' }],
  }

  test('lists containers and servers of the Mac together, by name', () => {
    const rows = toRouteRows([buildRoute()], mac)

    expect(
      rows.map((row) => [row.url, row.kind, row.target, row.port]),
    ).toEqual([
      ['https://app.dev.test', 'mac', '/code/app', '5173'],
      ['https://mail.dev.test', 'container', 'mailpit', '8025'],
    ])
  })

  test('leaves out the Mac while the agent is stopped', () => {
    expect(
      toRouteRows([buildRoute()], { available: false }).map((row) => row.kind),
    ).toEqual(['container'])
    expect(toRouteRows([buildRoute()], null)).toHaveLength(1)
  })
})

describe('filterRows', () => {
  const rows = toRouteRows(
    [
      buildRoute(),
      buildRoute({
        hosts: ['api.dev.test'],
        url: 'https://api.dev.test',
        container: 'shop-api',
        stack: 'shop',
        port: '3000',
      }),
    ],
    {
      available: true,
      routes: [{ host: 'app.dev.test', port: 5173, folder: '~/code/my-app' }],
    },
  )
  const urls = (found: typeof rows) => found.map((row) => row.url)

  test('searches the address, the target, the stack and the port', () => {
    expect(
      urls(filterRows(rows, { ...NO_ROUTE_FILTERS, query: 'my-app' })),
    ).toEqual(['https://app.dev.test'])
    expect(
      urls(filterRows(rows, { ...NO_ROUTE_FILTERS, query: 'SHOP' })),
    ).toEqual(['https://api.dev.test'])
    expect(
      urls(filterRows(rows, { ...NO_ROUTE_FILTERS, query: '8025' })),
    ).toEqual(['https://mail.dev.test'])
  })

  test('keeps Docker or the Mac, and counts each among the search', () => {
    expect(urls(filterRows(rows, { query: '', kinds: ['mac'] }))).toEqual([
      'https://app.dev.test',
    ])
    expect(
      urls(filterRows(rows, { query: '', kinds: ['container'] })),
    ).toHaveLength(2)
    expect(
      kindOptions(rows, { query: 'dev.test', kinds: ['mac'] }).map((option) => [
        option.label,
        option.count,
      ]),
    ).toEqual([
      ['Docker', 2],
      ['Mac', 1],
    ])
  })
})
