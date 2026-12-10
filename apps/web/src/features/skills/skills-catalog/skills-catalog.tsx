import { DownloadIcon, SearchIcon, SparklesIcon, TrashIcon } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '#ui/components/ui/alert'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#ui/components/ui/card'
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
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#ui/components/ui/select'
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
import {
  blockedReason,
  filterSkills,
  NO_SKILL_FILTERS,
  repositoryLabel,
  skillKey,
  skillStatus,
  useSkillsAction,
} from '#ui/features/skills/skills.ts'

const ALL = 'all'

// The skills of every listed repository, with a search and a repository
// filter, each with Install or Remove. A repository that failed at its last
// fetch is named above: its skills are those of the fetch before.
export function SkillsCatalog({
  skills,
  repositories,
}: {
  skills: CatalogSkillRow[]
  repositories: SkillRepositoryRow[]
}) {
  const [filters, setFilters] = useState(NO_SKILL_FILTERS)
  const query = useDeferredValue(filters.query)
  const action = useSkillsAction()
  const pending =
    action.isPending && action.variables.action === 'install'
      ? skillKey(action.variables)
      : action.isPending && action.variables.action === 'remove'
        ? action.variables.name
        : null
  const failed = repositories.filter(({ error }) => error)
  const shown = filterSkills(skills, { ...filters, query })
  const choices = [...new Set(repositories.map(({ repository }) => repository))]

  return (
    <Card>
      <CardHeader>
        <CardTitle>Catalog</CardTitle>
        <CardDescription>
          The skills of the repositories that your sources list
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {failed.map(({ source, repository, error }) => (
          <Alert key={`${source}\0${repository}`} variant="destructive">
            <AlertTitle>
              {repositoryLabel(repository)} could not be fetched
            </AlertTitle>
            <AlertDescription className="whitespace-pre-line">
              {error!.message}
            </AlertDescription>
          </Alert>
        ))}
        {skills.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SparklesIcon />
              </EmptyMedia>
              <EmptyTitle>No skills yet</EmptyTitle>
              <EmptyDescription>
                Your sources list no skill repositories, or none was fetched.
                Run local-env skills update, or click Refresh.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <InputGroup className="max-w-sm">
                <InputGroupAddon>
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupInput
                  aria-label="Search skills"
                  placeholder="Search skills"
                  value={filters.query}
                  onChange={(event) =>
                    setFilters({ ...filters, query: event.target.value })
                  }
                />
              </InputGroup>
              {choices.length > 1 ? (
                <Select
                  value={filters.repository ?? ALL}
                  onValueChange={(value) =>
                    setFilters({
                      ...filters,
                      repository: value === ALL ? null : (value as string),
                    })
                  }
                >
                  <SelectTrigger size="sm" aria-label="Repository">
                    <SelectValue>
                      {(value: string) =>
                        value === ALL
                          ? 'All repositories'
                          : repositoryLabel(value)
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={ALL}>All repositories</SelectItem>
                      {choices.map((repository) => (
                        <SelectItem key={repository} value={repository}>
                          {repositoryLabel(repository)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              ) : null}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Skill</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((skill) => {
                  const status = skillStatus(skill)
                  const reason = blockedReason(skill)
                  const key = skillKey(skill)
                  return (
                    <TableRow key={key}>
                      <TableCell className="max-w-xl whitespace-normal">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{skill.name}</span>
                          <span className="text-muted-foreground text-sm">
                            {skill.description}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {repositoryLabel(skill.repository)}
                      </TableCell>
                      <TableCell>
                        {reason ? (
                          <Tooltip>
                            <TooltipTrigger render={<span tabIndex={0} />}>
                              <Badge variant={status.variant}>
                                {status.label}
                              </Badge>
                            </TooltipTrigger>
                            <TooltipContent>{reason}</TooltipContent>
                          </Tooltip>
                        ) : (
                          <Badge variant={status.variant}>{status.label}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {status.action === 'install' ? (
                          <Button
                            size="sm"
                            disabled={pending === key}
                            onClick={() =>
                              action.mutate({
                                action: 'install',
                                name: skill.name,
                                source: skill.source,
                                repository: skill.repository,
                              })
                            }
                          >
                            <DownloadIcon data-icon="inline-start" />
                            {pending === key ? 'Installing…' : 'Install'}
                          </Button>
                        ) : status.action === 'remove' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pending === skill.name}
                            onClick={() =>
                              action.mutate({
                                action: 'remove',
                                name: skill.name,
                              })
                            }
                          >
                            <TrashIcon data-icon="inline-start" />
                            Remove
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            {shown.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No skill matches the search.
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}
