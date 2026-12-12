import { Link } from '@tanstack/react-router'
import {
  ContainerIcon,
  type LucideIcon,
  SparklesIcon,
  WrenchIcon,
} from 'lucide-react'
import type { LoginRow } from '#services/dashboard/agent-protocol.ts'
import type { Source } from '#ui/features/live-data/live-data.ts'
import { LoginState } from '#ui/features/logins/login-state'
import { BootstrapState } from '#ui/features/bootstrap/bootstrap-state'
import type { BootstrapRow } from '#ui/features/bootstrap/bootstrap.ts'
import { plural } from '#ui/lib/plural.ts'

// What a source offers, each with the icon and the page of the sidebar:
// templates, roles and skills. Its skills come from the dashboard agent:
// until it answers, its skill repositories.
type ContentItem = {
  icon: LucideIcon
  label: string
  to: '/docker' | '/tools' | '/skills'
}

const contentOf = (
  { docker, ansible, skills }: Source,
  count?: number,
): ContentItem[] => [
  ...(docker
    ? [
        {
          icon: ContainerIcon,
          label: plural(docker, 'template'),
          to: '/docker',
        } as const,
      ]
    : []),
  ...(ansible
    ? [
        {
          icon: WrenchIcon,
          label: plural(ansible, 'role'),
          to: '/tools',
        } as const,
      ]
    : []),
  ...(count !== undefined
    ? [
        {
          icon: SparklesIcon,
          label: plural(count, 'skill'),
          to: '/skills',
        } as const,
      ]
    : skills
      ? [
          {
            icon: SparklesIcon,
            label: `${skills} skill ${skills === 1 ? 'repository' : 'repositories'}`,
            to: '/skills',
          } as const,
        ]
      : []),
]

function SourceContent({ source, count }: { source: Source; count?: number }) {
  const items = contentOf(source, count)
  if (items.length === 0) {
    return (
      <span className="text-muted-foreground shrink-0 text-sm">
        Nothing to install yet
      </span>
    )
  }
  return (
    <ul className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {items.map(({ icon: Icon, label, to }) => (
        <li key={to}>
          <Link
            to={to}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
          >
            <Icon aria-hidden="true" className="size-4" />
            {label}
          </Link>
        </li>
      ))}
    </ul>
  )
}

// Where it comes from, shorter: github.com/acme/templates
const originOf = (origin: string | null) =>
  origin?.replace(/^https?:\/\//, '').replace(/\.git$/, '') ?? null

// The sources, a panel each: what it is and offers, then its bootstrap and
// the accounts it needs, as the dashboard agent checked them (logins: null
// when it could not, not running or still checking)
export function SourcesTable({
  sources,
  logins,
  bootstraps,
  skillCounts,
}: {
  sources: Source[]
  logins: LoginRow[] | null
  // By source
  bootstraps: Map<string, BootstrapRow>
  // The skills of each source's repositories, by source: null until the
  // dashboard agent answers
  skillCounts: Map<string, number> | null
}) {
  return (
    <ul className="flex flex-col gap-3">
      {sources.map((source) => {
        const own = logins?.filter(({ sources: of }) =>
          of.includes(source.name),
        )
        const bootstrap = bootstraps.get(source.name)
        return (
          <li
            key={source.name}
            aria-label={source.label ?? source.name}
            className="border-border flex flex-col gap-3 rounded-lg border p-4"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium">
                  {source.label ?? source.name}
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {[source.label ? source.name : null, originOf(source.origin)]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <SourceContent
                source={source}
                count={
                  source.skills ? skillCounts?.get(source.name) : undefined
                }
              />
            </div>
            {bootstrap || own?.length ? (
              <div className="border-border flex flex-col gap-2 border-t pt-3">
                {bootstrap ? <BootstrapState bootstrap={bootstrap} /> : null}
                {own?.map((login) => (
                  <LoginState
                    key={`${login.type}:${login.title}:${login.name}`}
                    login={login}
                  />
                ))}
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
