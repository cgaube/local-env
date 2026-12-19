import type { DockhandStack } from '#services/dashboard/catalog.ts'
import type {
  CatalogTemplate,
  Route,
} from '#ui/features/live-data/live-data.ts'

export type TemplateStatus = 'running' | 'stopped' | 'not-deployed'

export const STATUS_LABELS: Record<TemplateStatus, string> = {
  running: 'Running',
  stopped: 'Stopped',
  'not-deployed': 'Not deployed',
}

// What a template's card shows: its status, and the addresses of its apps
// while it runs
export type TemplateState = { status: TemplateStatus; urls: string[] }

// The state of each template, by its stack name: deployed when Dockhand has a
// stack of that name. A template with a VIRTUAL_HOST runs while the proxy
// routes to its stack: the routes stream live, Dockhand's list doesn't.
// Without one, Dockhand's state. null while Dockhand or the routes are
// loading, or when Dockhand doesn't answer: no status then.
export const templateStates = (
  templates: CatalogTemplate[],
  stacks: DockhandStack[] | null,
  routes: Route[] | null,
): Map<string, TemplateState> | null => {
  if (!stacks || !routes) return null
  const byName = new Map(stacks.map((stack) => [stack.name, stack]))
  const states = new Map<string, TemplateState>()
  for (const { name, hosts } of templates) {
    const stack = byName.get(name)
    // Every host of every container of the stack: a stack may route several
    // services, and a VIRTUAL_HOST may list several hosts
    const urls = [
      ...new Set(
        routes
          .filter((route) => route.stack === name)
          .flatMap((route) => route.hosts.map((host) => `https://${host}`)),
      ),
    ]
    states.set(
      name,
      !stack
        ? { status: 'not-deployed', urls: [] }
        : urls.length > 0
          ? { status: 'running', urls }
          : hosts.length === 0 && stack.status === 'running'
            ? { status: 'running', urls: [] }
            : { status: 'stopped', urls: [] },
    )
  }
  return states
}

// A stack in Dockhand: its Stacks page, searched for the stack's name and
// opened (`expand`), in the local environment, as Dockhand's own links do (its
// Containers page links the stack column the same way). Both parameters, so a
// change in one still leaves the other. null until the domain and the
// environment are known.
export const manageUrl = (
  domain: string | null | undefined,
  environmentId: number | null | undefined,
  stack: string,
) =>
  domain && typeof environmentId === 'number'
    ? `https://docker.${domain}/stacks?search=${encodeURIComponent(stack)}&expand=${encodeURIComponent(stack)}&env=${environmentId}`
    : null

// The filters of the catalog: none picked in a facet keeps every template
export type TemplateFilters = {
  query: string
  sources: string[]
  categories: string[]
  statuses: TemplateStatus[]
}

export const NO_FILTERS: TemplateFilters = {
  query: '',
  sources: [],
  categories: [],
  statuses: [],
}

type States = Map<string, TemplateState> | null

const statusOf = (template: CatalogTemplate, states: States) =>
  states?.get(template.name)?.status ?? null

type Facet = 'sources' | 'categories' | 'statuses'

const matches = (
  template: CatalogTemplate,
  filters: TemplateFilters,
  states: States,
  skip?: Facet,
) => {
  const needle = filters.query.trim().toLowerCase()
  const status = statusOf(template, states)
  return (
    (!needle ||
      [
        template.title,
        template.description,
        template.id,
        ...template.categories,
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle)) &&
    (skip === 'sources' ||
      filters.sources.length === 0 ||
      filters.sources.includes(template.source)) &&
    (skip === 'categories' ||
      filters.categories.length === 0 ||
      template.categories.some((category) =>
        filters.categories.includes(category),
      )) &&
    (skip === 'statuses' ||
      filters.statuses.length === 0 ||
      (status !== null && filters.statuses.includes(status)))
  )
}

// Matches the search (title, description, id, a category) and each facet
export const filterTemplates = (
  templates: CatalogTemplate[],
  filters: TemplateFilters,
  states: States,
) => templates.filter((template) => matches(template, filters, states))

// The values of a facet, each with the number of templates that have it
// among those the other filters keep
export const facetOptions = (
  templates: CatalogTemplate[],
  filters: TemplateFilters,
  states: States,
  facet: Facet,
) => {
  const valuesOf = (template: CatalogTemplate): string[] => {
    if (facet === 'sources') return [template.source]
    if (facet === 'categories') return template.categories
    const status = statusOf(template, states)
    return status ? [status] : []
  }
  const all = [...new Set(templates.flatMap(valuesOf))]
  const kept = templates.filter((template) =>
    matches(template, filters, states, facet),
  )
  const counts = new Map<string, number>()
  for (const value of kept.flatMap(valuesOf)) {
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  const ordered =
    facet === 'statuses'
      ? Object.keys(STATUS_LABELS).filter((status) => all.includes(status))
      : all.toSorted()
  return ordered.map((value) => ({
    value,
    ...(facet === 'statuses'
      ? { label: STATUS_LABELS[value as TemplateStatus] }
      : {}),
    count: counts.get(value) ?? 0,
  }))
}
