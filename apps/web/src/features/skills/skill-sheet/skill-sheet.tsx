import { ExternalLinkIcon, SparklesIcon, TriangleAlertIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert, AlertDescription, AlertTitle } from '#ui/components/ui/alert'
import { Badge } from '#ui/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#ui/components/ui/sheet'
import { SkillContentButton } from '#ui/features/skills/skill-content-dialog'
import { RepositoryName } from '#ui/features/repository-name'
import type { SkillOrigin } from '#services/dashboard/agent-protocol.ts'

export type SkillDetails = {
  name: string
  description: string
  // The repository it came from, or null when nobody knows
  from: string | null
  // On the disk: its folder and the agents that see it
  folder: string | null
  agents: string[]
  // Managed and changed on the disk: the next update resets it
  edited?: boolean
  // When local-env installed it
  installedAt?: string | null
} & SkillOrigin

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

// A link out of the dashboard, in a new tab
function ExternalLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
    >
      {children}
      <ExternalLinkIcon className="size-3" />
    </a>
  )
}

// One line of the details: a label, then its value
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-xs font-medium">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

// The details of a skill: its full description, where it came from, where it
// is and who sees it. `details` adds lines at the top (the status), `footer`
// the actions.
export function SkillSheet({
  skill,
  onClose,
  details,
  footer,
}: {
  skill: SkillDetails | null
  onClose: () => void
  details?: ReactNode
  footer?: ReactNode
}) {
  return (
    <Sheet
      open={skill !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent className="data-[side=right]:sm:max-w-xl">
        {skill ? (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                <SparklesIcon className="size-4" />
                {skill.name}
              </SheetTitle>
              <SheetDescription className="whitespace-pre-line">
                {skill.description || 'No description'}
              </SheetDescription>
            </SheetHeader>
            <dl className="flex flex-col gap-4 overflow-y-auto px-4">
              {skill.edited ? (
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertTitle>Edited on this computer</AlertTitle>
                  <AlertDescription>
                    The next update replaces your changes with the copy of the
                    repository. To keep them, copy the skill under a new name.
                  </AlertDescription>
                </Alert>
              ) : null}
              {details}
              <Detail label="From">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {skill.from ? (
                    <RepositoryName name={skill.from} />
                  ) : (
                    <RepositoryName name="Unknown" known={false} />
                  )}
                  {skill.url ? (
                    <ExternalLink href={skill.url}>View on GitHub</ExternalLink>
                  ) : null}
                </span>
              </Detail>
              {skill.version || skill.commit ? (
                <Detail label="Version">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {skill.version ? <span>{skill.version}</span> : null}
                    {skill.commit ? (
                      <code className="font-mono text-xs">
                        {skill.commitUrl ? (
                          <ExternalLink href={skill.commitUrl}>
                            {skill.commit.slice(0, 7)}
                          </ExternalLink>
                        ) : (
                          skill.commit.slice(0, 7)
                        )}
                      </code>
                    ) : null}
                  </span>
                </Detail>
              ) : null}
              {skill.author ? (
                <Detail label="Author">{skill.author}</Detail>
              ) : null}
              {skill.installedAt ? (
                <Detail label="Installed by local-env">
                  {DATE.format(new Date(skill.installedAt))}
                </Detail>
              ) : null}
              <Detail label="Folder">
                {skill.folder ? (
                  <span className="flex flex-col items-start gap-2">
                    <code className="font-mono text-xs">{skill.folder}</code>
                    <SkillContentButton name={skill.name} />
                  </span>
                ) : (
                  <span className="text-muted-foreground">Not installed</span>
                )}
              </Detail>
              {skill.agents.length > 0 ? (
                <Detail label="Seen by">
                  <span className="flex flex-wrap gap-1">
                    {skill.agents.map((agent) => (
                      <Badge key={agent} variant="outline">
                        {agent}
                      </Badge>
                    ))}
                  </span>
                </Detail>
              ) : null}
            </dl>
            {footer ? (
              <SheetFooter className="mt-auto flex-row justify-end border-t">
                {footer}
              </SheetFooter>
            ) : null}
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

export { Detail as SkillDetail }
