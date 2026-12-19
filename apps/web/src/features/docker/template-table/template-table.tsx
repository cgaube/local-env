import { ArrowUpDownIcon, ExternalLinkIcon, GlobeIcon } from 'lucide-react'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#ui/components/ui/table'
import { DeployButton } from '#ui/features/docker/deploy-button'
import {
  STATUS_LABELS,
  type TemplateState,
} from '#ui/features/docker/docker.ts'
import { ButtonLink } from '#ui/features/links/button-link'
import type { CatalogTemplate } from '#ui/features/live-data/live-data.ts'
import { RepositoryName } from '#ui/features/repository-name'
import { DetailsButton, FIT, NameCell } from '#ui/features/table-cells'

// The templates as rows, like the other catalog tables: the name (which opens
// the details pane) with its description and categories, where it comes from,
// whether it runs and its addresses, then Deploy (or Manage in Dockhand, once deployed) and Details. `states` is null
// while Dockhand or the routes are loading, or when Dockhand doesn't answer:
// no status then.
export function TemplateTable({
  templates,
  states,
  manageLink,
  selected,
  onSelect,
  descending,
  onSort,
}: {
  templates: CatalogTemplate[]
  states: Map<string, TemplateState> | null
  // A template's stack in Dockhand, null until its address is known
  manageLink: (name: string) => string | null
  selected: string | null
  onSelect: (id: string) => void
  // The rows come sorted by title: the header's button flips the order
  descending: boolean
  onSort: () => void
}) {
  return (
    <Table aria-label="Apps">
      <TableHeader>
        <TableRow>
          <TableHead aria-sort={descending ? 'descending' : 'ascending'}>
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2"
              onClick={onSort}
            >
              Template
              <ArrowUpDownIcon data-icon="inline-end" />
            </Button>
          </TableHead>
          <TableHead className={FIT}>Source</TableHead>
          <TableHead className={FIT}>Status</TableHead>
          <TableHead className={FIT}>Open</TableHead>
          <TableHead className={FIT}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {templates.map((template) => {
          const state = states?.get(template.name)
          const status = state?.status ?? null
          const deployed = status !== null && status !== 'not-deployed'
          return (
            <TableRow
              key={template.id}
              data-state={selected === template.id ? 'selected' : undefined}
            >
              <TableCell>
                <NameCell
                  name={template.title}
                  onOpen={() => onSelect(template.id)}
                  description={template.description}
                  tags={template.categories}
                />
              </TableCell>
              <TableCell className={FIT}>
                <RepositoryName name={template.source} />
              </TableCell>
              <TableCell className={FIT}>
                {status ? (
                  <Badge
                    variant={
                      status === 'running'
                        ? 'success'
                        : status === 'stopped'
                          ? 'secondary'
                          : 'outline'
                    }
                  >
                    {STATUS_LABELS[status]}
                  </Badge>
                ) : (
                  <span className="text-muted-foreground text-sm">—</span>
                )}
              </TableCell>
              <TableCell className={FIT}>
                <span className="flex items-center gap-1">
                  {(state?.urls ?? []).map((url) => (
                    <ButtonLink
                      key={url}
                      href={url}
                      variant="outline"
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                    >
                      <GlobeIcon data-icon="inline-start" />
                      {new URL(url).host}
                    </ButtonLink>
                  ))}
                </span>
              </TableCell>
              <TableCell className={FIT}>
                <div className="flex items-center justify-end gap-2">
                  {deployed ? (
                    manageLink(template.name) ? (
                      <ButtonLink
                        href={manageLink(template.name)!}
                        variant="outline"
                        size="sm"
                      >
                        <ExternalLinkIcon data-icon="inline-start" />
                        Manage
                      </ButtonLink>
                    ) : null
                  ) : (
                    <DeployButton template={template.id} />
                  )}
                  <DetailsButton
                    name={template.title}
                    onOpen={() => onSelect(template.id)}
                  />
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
