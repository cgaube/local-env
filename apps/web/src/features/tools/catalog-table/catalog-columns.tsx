import { NameCell, NoteLine } from '#ui/features/table-cells'
import { RepositoryName } from '#ui/features/repository-name'
import { createColumnHelper } from '@tanstack/react-table'
import { ArrowUpDownIcon, ContainerIcon } from 'lucide-react'
import { use } from 'react'
import { Button } from '#ui/components/ui/button'
import { Switch } from '#ui/components/ui/switch'
import { ToolStatusBadge } from '#ui/features/tools/tool-status-badge'
import { type CatalogRow, stackName } from '#ui/features/tools/tools.ts'
import type { CatalogFeatures } from '#ui/features/tools/catalog-table/catalog-features.ts'
import { PickContext } from '#ui/features/tools/catalog-table/pick-context.ts'

const column = createColumnHelper<CatalogFeatures, CatalogRow>()

function PickSwitch({ tool }: { tool: CatalogRow }) {
  const onPick = use(PickContext)
  const included = tool.includedBy.length > 0 || tool.inProfile !== null
  return (
    // The switch's click area reaches 12px past it: past the cell's padding,
    // it would overflow the table and keep a horizontal scrollbar on
    <div className="flex justify-end px-1.5">
      <Switch
        aria-label={`Install ${tool.label}`}
        // A picked role or the profile includes it: it is installed with them
        checked={tool.picked || included}
        disabled={included}
        onCheckedChange={(on) => onPick(tool.id, on)}
      />
    </div>
  )
}

export const catalogColumns = column.columns([
  // Searched by its name, description and tags
  column.accessor(
    (tool) => [tool.label, tool.name, tool.description, ...tool.tags].join(' '),
    {
      id: 'tool',
      filterFn: 'includesString',
      sortFn: 'text',
      header: ({ column: header }) => (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2"
          onClick={() => header.toggleSorting()}
        >
          Tool
          <ArrowUpDownIcon data-icon="inline-end" />
        </Button>
      ),
      cell: ({ row: { original: tool } }) => (
        <NameCell
          name={tool.label}
          description={tool.description}
          tags={tool.tags}
          notes={
            <>
              {tool.inProfile ? (
                <NoteLine>In the {tool.inProfile} profile</NoteLine>
              ) : tool.includedBy.length > 0 ? (
                <NoteLine>Included in {tool.includedBy.join(', ')}</NoteLine>
              ) : null}
              {tool.stacks.length > 0 ? (
                <span className="text-muted-foreground flex items-center gap-1 text-xs">
                  <ContainerIcon className="size-3" />
                  Needs the{' '}
                  {tool.stacks
                    .map((stack) => stackName(stack, tool.source))
                    .join(', ')}{' '}
                  {tool.stacks.length === 1 ? 'stack' : 'stacks'}
                </span>
              ) : null}
            </>
          }
        />
      ),
    },
  ),
  column.accessor('source', {
    filterFn: 'oneOf',
    header: 'Source',
    cell: ({ getValue }) => <RepositoryName name={getValue()} />,
  }),
  // Never shown (the tool column shows them): the tag filter
  column.accessor('tags', {
    enableSorting: false,
    filterFn: 'arrIncludesSome',
    // Each tag counts in the filter, not the list
    getUniqueValues: (tool) => tool.tags,
  }),
  // A value for every row, so the status filter can pick the tools that are
  // neither picked nor installed. A tool of your profile also counts as
  // `profile`: For your profile, in the same filter.
  column.accessor(
    (tool) => [
      tool.status ?? 'available',
      ...(tool.inProfile !== null ? ['profile'] : []),
    ],
    {
      id: 'status',
      header: 'Status',
      enableSorting: false,
      filterFn: 'arrIncludesSome',
      getUniqueValues: (tool) => [
        tool.status ?? 'available',
        ...(tool.inProfile !== null ? ['profile'] : []),
      ],
      cell: ({ row: { original: tool } }) =>
        tool.status ? <ToolStatusBadge status={tool.status} /> : null,
    },
  ),
  column.display({
    id: 'pick',
    header: () => <span className="sr-only">Install</span>,
    cell: ({ row }) => <PickSwitch tool={row.original} />,
  }),
])
