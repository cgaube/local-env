import {
  createColumnHelper,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
  useTable,
} from '@tanstack/react-table'
import {
  ArrowUpDownIcon,
  InfoIcon,
  PackageIcon,
  SearchIcon,
} from 'lucide-react'
import { useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '#ui/components/ui/alert'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#ui/components/ui/table'
import type { SkillsReport } from '#services/dashboard/agent-protocol.ts'
import { RepositoryDot, RepositoryName } from '#ui/features/repository-name'
import { AdoptButton } from '#ui/features/skills/adopt-button'
import { filterChips, repositoryLabel } from '#ui/features/skills/skills.ts'
import {
  type CatalogFeatures,
  catalogFeatures,
} from '#ui/features/tools/catalog-table/catalog-features.ts'
import {
  OpenSkillContext,
  SkillCell,
  SkillDetailsButton,
} from '#ui/features/skills/skill-cell'
import { SkillSheet } from '#ui/features/skills/skill-sheet'
import { FacetedFilter } from '#ui/features/tools/faceted-filter'
import { FilterChips } from '#ui/features/tools/filter-chips'
import { TablePagination } from '#ui/features/tools/table-pagination'
import { plural } from '#ui/lib/plural.ts'

type OtherSkill = SkillsReport['others'][number]

// Where the skill came from, as its lock gives it; a skill made by hand has
// none
const UNKNOWN = 'Unknown'
const from = (skill: OtherSkill) =>
  skill.source ? repositoryLabel(skill.source) : UNKNOWN

const column = createColumnHelper<CatalogFeatures, OtherSkill>()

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
        id={skill.name}
        name={skill.name}
        description={skill.description}
      />
    ),
  }),
  column.accessor(from, {
    id: 'from',
    filterFn: 'oneOf',
    header: 'From',
    cell: ({ getValue }) => (
      <RepositoryName name={getValue()} known={getValue() !== UNKNOWN} />
    ),
  }),
  column.display({
    id: 'actions',
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row: { original: skill } }) => (
      <div className="flex items-center justify-end gap-2">
        {skill.offer ? (
          <AdoptButton name={skill.name} offer={skill.offer} />
        ) : null}
        <SkillDetailsButton id={skill.name} name={skill.name} />
      </div>
    ),
  }),
])

// The skills that local-env did not install: shown only, never changed.
// Searched, filtered by where they came from, in pages.
export function OtherSkills({ skills }: { skills: SkillsReport['others'] }) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'skill', desc: false },
  ])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })
  // The skill whose details are open, by name
  const [opened, setOpened] = useState<string | null>(null)
  const openedSkill = skills.find(({ name }) => name === opened) ?? null
  const table = useTable({
    features: catalogFeatures,
    data: skills,
    columns,
    getRowId: (skill) => skill.name,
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
      <Card className="py-0">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageIcon />
            </EmptyMedia>
            <EmptyTitle>No other skills</EmptyTitle>
            <EmptyDescription>
              The skills that you install outside local-env, with npx skills for
              example, show here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    )
  }

  const pageCount = table.getPageCount()
  if (pagination.pageIndex > 0 && pagination.pageIndex >= pageCount) {
    setPagination({ ...pagination, pageIndex: Math.max(pageCount - 1, 0) })
  }
  const matching = table.getFilteredRowModel().rows.length
  const search = table.getColumn('skill')
  const query = (search?.getFilterValue() as string | undefined) ?? ''
  const origin = table.getColumn('from')
  const picked = (origin?.getFilterValue() as string[] | undefined) ?? []
  const counts = origin?.getFacetedUniqueValues() ?? new Map()
  const visible = table.getRowModel().rows
  const chips = filterChips(columnFilters, { from: 'From' }, (id, value) =>
    table.getColumn(id)?.setFilterValue(value),
  )

  return (
    <div className="flex flex-col gap-3">
      <Alert>
        <InfoIcon />
        <AlertTitle>Installed outside local-env</AlertTitle>
        <AlertDescription>
          You installed these skills yourself, with npx skills for example.
          local-env shows them and never changes them. When a source lists the
          repository of one, you can adopt it: local-env then manages it.
        </AlertDescription>
      </Alert>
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
                aria-label="Filter other skills"
                value={query}
                onChange={(event) => search?.setFilterValue(event.target.value)}
              />
            </InputGroup>
            <FacetedFilter
              title="From"
              options={[...new Set([...picked, ...counts.keys()])]
                .sort()
                .map((value) => ({
                  value,
                  icon: (
                    <RepositoryDot name={value} known={value !== UNKNOWN} />
                  ),
                  count: counts.get(value) ?? 0,
                }))}
              picked={picked}
              onChange={(values) => origin?.setFilterValue(values)}
            />
            <span className="text-muted-foreground ml-auto text-sm">
              {matching === skills.length
                ? plural(skills.length, 'skill')
                : `${matching} of ${plural(skills.length, 'skill')}`}
            </span>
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
                    <TableHead key={header.id}>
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
            from: openedSkill.source && from(openedSkill),
          }
        }
        onClose={() => setOpened(null)}
      />
    </div>
  )
}
