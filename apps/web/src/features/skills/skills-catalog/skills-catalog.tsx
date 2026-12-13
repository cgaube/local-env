import {
  createColumnHelper,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
  useTable,
} from '@tanstack/react-table'
import { ArrowUpDownIcon, SearchIcon, SparklesIcon } from 'lucide-react'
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
import type {
  CatalogSkillRow,
  SkillRepositoryRow,
} from '#services/dashboard/agent-protocol.ts'
import { AdoptDialog } from '#ui/features/skills/adopt-dialog'
import { RepositoryDot, RepositoryName } from '#ui/features/repository-name'
import {
  blockedReason,
  filterChips,
  pickLocked,
  profileLine,
  repositoryLabel,
  skillKey,
  skillStatus,
  statusFacet,
  usePickSkill,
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
import { FIT } from '#ui/features/table-cells'
import { plural } from '#ui/lib/plural.ts'

const column = createColumnHelper<CatalogFeatures, CatalogSkillRow>()

// The pick switch, like the tools': the next install installs a picked
// skill and removes an unpicked one. It shows the click at once, until the
// `skills` topic gives the new state. A copy on your Mac that nothing manages
// asks first: the update that follows replaces it when it differs.
export function SkillPick({ skill }: { skill: CatalogSkillRow }) {
  const pick = usePickSkill(skill)
  const [pending, setPending] = useState<boolean | null>(null)
  const [adopting, setAdopting] = useState(false)
  const choose = (on: boolean) => {
    setPending(on)
    pick.mutate(on, { onError: () => setPending(null) })
  }
  if (pending !== null && skill.picked === pending) setPending(null)
  const locked = pickLocked(skill)
  const profile = skill.wantedBy.length > 0
  const toggle = (
    <Switch
      aria-label={`${skill.state === 'unmanaged' ? 'Adopt' : 'Install'} ${skill.name}`}
      // Your profile installs it: on, and it can't be unpicked
      checked={profile || (pending ?? skill.picked)}
      disabled={locked !== null}
      onCheckedChange={(on) =>
        on && skill.state === 'unmanaged' ? setAdopting(true) : choose(on)
      }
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
      <AdoptDialog
        name={skill.name}
        source={skill.source}
        repository={skill.repository}
        runsNow={false}
        open={adopting}
        onOpenChange={setAdopting}
        onConfirm={() => {
          setAdopting(false)
          choose(true)
        }}
        pending={pick.isPending}
      />
    </div>
  )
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
        profile={profileLine(skill.wantedBy)}
      />
    ),
  }),
  // The local-env source that lists the repository, like the profiles
  column.accessor('source', {
    filterFn: 'oneOf',
    header: 'Source',
    cell: ({ getValue }) => <RepositoryName name={getValue()} />,
  }),
  column.accessor((skill) => repositoryLabel(skill.repository), {
    id: 'from',
    filterFn: 'oneOf',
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
        <SkillPick skill={skill} />
        <SkillDetailsButton id={skillKey(skill)} name={skill.name} />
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
}: {
  skills: CatalogSkillRow[]
  repositories: SkillRepositoryRow[]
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
                      className={header.id === 'skill' ? undefined : FIT}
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
                        className={cell.column.id === 'skill' ? undefined : FIT}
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
                  {profileLine(openedSkill.wantedBy) ? (
                    <span className="text-muted-foreground">
                      {profileLine(openedSkill.wantedBy)}
                    </span>
                  ) : null}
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
          openedSkill ? (
            <div className="flex w-full items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                Picked: the next install installs it
              </span>
              <SkillPick skill={openedSkill} />
            </div>
          ) : null
        }
      />
    </div>
  )
}
