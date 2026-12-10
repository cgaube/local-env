import {
  createColumnHelper,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
  useTable,
} from '@tanstack/react-table'
import {
  ArrowUpDownIcon,
  DownloadIcon,
  SearchIcon,
  SparklesIcon,
  TrashIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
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
import { Spinner } from '#ui/components/ui/spinner'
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
import type {
  CatalogSkillRow,
  SkillAgents,
  SkillsActionResult,
  SkillRepositoryRow,
} from '#services/dashboard/agent-protocol.ts'
import { AgentsButton } from '#ui/features/skills/agents-button'
import {
  RepositoryDot,
  RepositoryName,
} from '#ui/features/skills/repository-name'
import {
  blockedReason,
  filterChips,
  repositoryLabel,
  skillKey,
  skillStatus,
  statusFacet,
  useInstallSkill,
  useRemoveSkill,
} from '#ui/features/skills/skills.ts'
import {
  type CatalogFeatures,
  catalogFeatures,
} from '#ui/features/tools/catalog-table/catalog-features.ts'
import {
  OpenSkillContext,
  SkillCell,
  SkillDetailsButton,
} from '#ui/features/skills/skill-cell'
import { SkillDetail, SkillSheet } from '#ui/features/skills/skill-sheet'
import { FacetedFilter } from '#ui/features/tools/faceted-filter'
import { FilterChips } from '#ui/features/tools/filter-chips'
import { TablePagination } from '#ui/features/tools/table-pagination'
import { plural } from '#ui/lib/plural.ts'

const column = createColumnHelper<CatalogFeatures, CatalogSkillRow>()

// Fixed, so that a new status never resizes the columns
const HEADER_WIDTHS: Record<string, string> = { status: 'w-60' }

// The longest a row waits for its new state once the agent answered
const SETTLE_MS = 5000
// The shortest time the spinner shows: a remove takes less, and a spinner
// that only flashes reads as nothing done
const MIN_SPIN_MS = 500

// Install or Remove. Each row has its own action: an install leaves the
// other rows free. Each offers Undo in its toast. Once the agent answers,
// the spinner stays until the row shows its new state: the live state can
// come just after the answer. For MIN_SPIN_MS, the button keeps the action
// that you clicked.
function SkillAction({ skill }: { skill: CatalogSkillRow }) {
  const install = useInstallSkill(skill)
  const remove = useRemoveSkill(skill)
  const { action: kind, locked } = skillStatus(skill)
  // The action of the row when its last action succeeded
  const [settling, setSettling] = useState<typeof kind | null>(null)
  if (settling !== null && settling !== kind) setSettling(null)
  useEffect(() => {
    if (settling === null) return
    const timer = setTimeout(() => setSettling(null), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [settling])
  const settle = {
    onSuccess: (result: SkillsActionResult) => {
      if (result.ok) setSettling(kind)
    },
  }
  // The action that you clicked, while the spinner shows its shortest time
  const [held, setHeld] = useState<typeof kind | null>(null)
  useEffect(() => {
    if (held === null) return
    const timer = setTimeout(() => setHeld(null), MIN_SPIN_MS)
    return () => clearTimeout(timer)
  }, [held])
  const shown = held ?? kind
  const busy =
    install.isPending || remove.isPending || settling !== null || held !== null
  if (shown === 'install') {
    return (
      <Button
        size="sm"
        aria-label={`Install ${skill.name}`}
        disabled={busy}
        onClick={() => {
          setHeld(kind)
          install.mutate(undefined, settle)
        }}
      >
        {busy ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <DownloadIcon data-icon="inline-start" />
        )}
        Install
      </Button>
    )
  }
  if (shown === 'remove') {
    const button = (
      <Button
        size="sm"
        variant="outline"
        aria-label={`Remove ${skill.name}`}
        disabled={busy || locked !== null}
        onClick={() => {
          setHeld(kind)
          remove.mutate(undefined, settle)
        }}
      >
        {busy ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <TrashIcon data-icon="inline-start" />
        )}
        Remove
      </Button>
    )
    if (!locked) return button
    // A disabled button gets no pointer events: its wrapper shows why
    return (
      <Tooltip>
        <TooltipTrigger render={<span tabIndex={0} />}>{button}</TooltipTrigger>
        <TooltipContent>{locked}</TooltipContent>
      </Tooltip>
    )
  }
  return null
}

// The badge, with why a blocked skill can't be installed
function SkillStatus({ skill }: { skill: CatalogSkillRow }) {
  const status = skillStatus(skill)
  const reason = blockedReason(skill)
  const badge = <Badge variant={status.variant}>{status.label}</Badge>
  if (!reason) return badge
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} />}>{badge}</TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  )
}

const columns = column.columns([
  // Searched by its name and description
  column.accessor((skill) => `${skill.name} ${skill.description}`, {
    id: 'skill',
    filterFn: 'includesString',
    sortFn: 'text',
    header: ({ column: header }) => (
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2"
        onClick={() => header.toggleSorting()}
      >
        Skill
        <ArrowUpDownIcon data-icon="inline-end" />
      </Button>
    ),
    cell: ({ row: { original: skill } }) => (
      <SkillCell
        id={skillKey(skill)}
        name={skill.name}
        description={skill.description}
      />
    ),
  }),
  // The local-env source that lists the repository, like the profiles
  column.accessor('source', {
    filterFn: 'oneOf',
    sortFn: 'text',
    header: 'Source',
    cell: ({ getValue }) => (
      <span className="text-muted-foreground">{getValue()}</span>
    ),
  }),
  column.accessor((skill) => repositoryLabel(skill.repository), {
    id: 'from',
    filterFn: 'oneOf',
    sortFn: 'text',
    header: 'From',
    cell: ({ getValue }) => <RepositoryName name={getValue()} />,
  }),
  column.accessor(statusFacet, {
    id: 'status',
    filterFn: 'oneOf',
    header: 'Status',
    cell: ({ row: { original: skill } }) => <SkillStatus skill={skill} />,
  }),
  column.display({
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row: { original: skill } }) => (
      <div className="flex items-center justify-end gap-2">
        <SkillDetailsButton id={skillKey(skill)} name={skill.name} />
        <SkillAction skill={skill} />
      </div>
    ),
  }),
])

// The repositories that failed at their last fetch: their skills are those
// of the fetch before
function FetchErrors({ repositories }: { repositories: SkillRepositoryRow[] }) {
  return repositories
    .filter(({ error }) => error)
    .map(({ source, repository, error }) => (
      <Alert key={`${source}\0${repository}`} variant="destructive">
        <AlertTitle>
          {repositoryLabel(repository)} could not be fetched
        </AlertTitle>
        <AlertDescription className="whitespace-pre-line">
          {error!.message}
        </AlertDescription>
      </Alert>
    ))
}

// The skills of every listed repository: searched, filtered by source,
// repository and status, in pages, each with Install or Remove
export function SkillsCatalog({
  skills,
  repositories,
  agents,
  onOpenAgents,
}: {
  skills: CatalogSkillRow[]
  repositories: SkillRepositoryRow[]
  // The agents that get the skills: a button that opens their sheet
  agents: SkillAgents
  onOpenAgents: () => void
}) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'skill', desc: false },
  ])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 25,
  })
  // The skill whose details are open, by its key
  const [opened, setOpened] = useState<string | null>(null)
  const openedSkill = skills.find((skill) => skillKey(skill) === opened) ?? null
  const table = useTable({
    features: catalogFeatures,
    data: skills,
    columns,
    getRowId: skillKey,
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

  if (skills.length === 0) {
    return (
      <>
        <FetchErrors repositories={repositories} />
        <Card className="py-0">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SparklesIcon />
              </EmptyMedia>
              <EmptyTitle>No skills yet</EmptyTitle>
              <EmptyDescription>
                Your sources list no skill repositories yet. When a source adds
                some, click Update, or run: local-env skills update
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
  const search = table.getColumn('skill')
  const query = (search?.getFilterValue() as string | undefined) ?? ''
  const visible = table.getRowModel().rows
  const chips = filterChips(
    columnFilters,
    { source: 'Source', from: 'From', status: 'Status' },
    (id, value) => table.getColumn(id)?.setFilterValue(value),
  )
  // A faceted filter for a column, like the profiles' source filter
  const facet = (id: 'source' | 'from' | 'status', title: string) => {
    const facetColumn = table.getColumn(id)
    const picked = (facetColumn?.getFilterValue() as string[] | undefined) ?? []
    const counts = facetColumn?.getFacetedUniqueValues() ?? new Map()
    return (
      <FacetedFilter
        title={title}
        options={[...new Set([...picked, ...counts.keys()])]
          .sort()
          .map((value) => ({
            value,
            icon: id === 'from' ? <RepositoryDot name={value} /> : undefined,
            count: counts.get(value) ?? 0,
          }))}
        picked={picked}
        onChange={(values) => facetColumn?.setFilterValue(values)}
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <FetchErrors repositories={repositories} />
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
                aria-label="Search skills"
                value={query}
                onChange={(event) => search?.setFilterValue(event.target.value)}
              />
            </InputGroup>
            {facet('source', 'Source')}
            {facet('from', 'From')}
            {facet('status', 'Status')}
            <div className="ml-auto flex items-center gap-3">
              <span className="text-muted-foreground text-sm">
                {matching === skills.length
                  ? plural(skills.length, 'skill')
                  : `${matching} of ${plural(skills.length, 'skill')}`}
              </span>
              <AgentsButton agents={agents} onClick={onOpenAgents} />
            </div>
          </div>
          <FilterChips
            chips={chips}
            onClear={() => table.setColumnFilters([])}
          />
        </CardContent>
      </Card>
      <Card className="py-0">
        <OpenSkillContext value={setOpened}>
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id}>
                  {group.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      className={HEADER_WIDTHS[header.id]}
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
                      <TableCell key={cell.id}>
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
                    No skills match the filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </OpenSkillContext>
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
      <SkillSheet
        skill={
          openedSkill && {
            ...openedSkill,
            from: repositoryLabel(openedSkill.repository),
          }
        }
        onClose={() => setOpened(null)}
        details={
          openedSkill ? (
            <>
              <SkillDetail label="Status">
                <span className="flex flex-col items-start gap-1">
                  <Badge variant={skillStatus(openedSkill).variant}>
                    {skillStatus(openedSkill).label}
                  </Badge>
                  {blockedReason(openedSkill) ? (
                    <span className="text-muted-foreground">
                      {blockedReason(openedSkill)}
                    </span>
                  ) : null}
                </span>
              </SkillDetail>
              <SkillDetail label="Source">{openedSkill.source}</SkillDetail>
            </>
          ) : null
        }
        footer={
          openedSkill && skillStatus(openedSkill).action ? (
            <SkillAction skill={openedSkill} />
          ) : null
        }
      />
    </div>
  )
}
