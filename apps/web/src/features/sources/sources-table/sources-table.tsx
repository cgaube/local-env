import { type ContentCount, ContentCounts } from '#ui/features/content-counts'
import type { LoginRow } from '#services/dashboard/agent-protocol.ts'
import type { Source } from '#ui/features/live-data/live-data.ts'
import { LoginState } from '#ui/features/logins/login-state'
import { BootstrapState } from '#ui/features/bootstrap/bootstrap-state'
import type { BootstrapRow } from '#ui/features/bootstrap/bootstrap.ts'
import { RepositoryDot } from '#ui/features/repository-name'

// What a source offers: templates, roles, skills and MCP servers, each with
// the icon and the page of the sidebar. Its skills come from the dashboard
// agent: until it answers, its skill repositories.
const contentOf = (
  { docker, ansible, skills, mcp }: Source,
  count?: number,
): ContentCount[] => [
  { kind: 'template', count: docker },
  { kind: 'role', count: ansible },
  count !== undefined
    ? { kind: 'skill', count }
    : {
        kind: 'skill',
        count: skills,
        label: `${skills} skill ${skills === 1 ? 'repository' : 'repositories'}`,
      },
  { kind: 'mcp', count: mcp },
]

function SourceContent({ source, count }: { source: Source; count?: number }) {
  return (
    <div className="shrink-0">
      <ContentCounts
        items={contentOf(source, count)}
        links
        wrap
        empty="Nothing to install yet"
      />
    </div>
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
                {source.label ? (
                  <span className="font-medium">{source.label}</span>
                ) : (
                  <span className="inline-flex items-center gap-2 font-medium">
                    <RepositoryDot name={source.name} />
                    {source.name}
                  </span>
                )}
                {/* The dot is the source's color on the other pages */}
                <span className="text-muted-foreground flex items-center gap-2 text-xs">
                  {source.label ? <RepositoryDot name={source.name} /> : null}
                  <span className="truncate">
                    {[
                      source.label ? source.name : null,
                      originOf(source.origin),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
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
