import {
  ExternalLinkIcon,
  GlobeIcon,
  KeyRoundIcon,
  LockIcon,
  TextCursorInputIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '#ui/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#ui/components/ui/sheet'
import { DeployButton } from '#ui/features/docker/deploy-button'
import {
  STATUS_LABELS,
  type TemplateState,
} from '#ui/features/docker/docker.ts'
import { ButtonLink } from '#ui/features/links/button-link'
import type { CatalogTemplate } from '#ui/features/live-data/live-data.ts'
import { cn } from '#ui/lib/utils'

// What a deploy needs from the user: each with its icon
type Need = { icon: LucideIcon; text: string; warning?: boolean }

const needsOf = ({
  variables,
  secrets,
  unmasked,
  registries,
}: CatalogTemplate) =>
  [
    variables.length > 0
      ? {
          icon: TextCursorInputIcon,
          text: `Asks for ${variables.map(({ key }) => key).join(', ')}`,
        }
      : null,
    secrets.length > 0
      ? {
          icon: KeyRoundIcon,
          text: `From your vault: ${secrets.join(', ')}`,
        }
      : null,
    // The template's fix: a container variable named like the secret
    unmasked.length > 0
      ? {
          icon: TriangleAlertIcon,
          text: `Shown in clear in Dockhand: ${unmasked.join(', ')}`,
          warning: true,
        }
      : null,
    registries.length > 0
      ? {
          icon: LockIcon,
          text: `Private images: your ${registries.join(', ')} login`,
        }
      : null,
  ].filter((need): need is Need => need !== null)

// One line of the details: a label, then its value
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-xs font-medium">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

// The details pane of a template: what it is and what a deploy needs, then
// Deploy, or once deployed, its addresses and a link to its stack in Dockhand
// (state: null while Dockhand or the routes are loading, or when Dockhand
// doesn't answer)
export function TemplateDetails({
  template,
  state,
  domain,
  onClose,
}: {
  template: CatalogTemplate | null
  state: TemplateState | null
  domain: string | null
  onClose: () => void
}) {
  const deployed = state !== null && state.status !== 'not-deployed'
  const urls = state?.urls ?? []
  const dockhandUrl = domain ? `https://docker.${domain}` : null
  const needs = template ? needsOf(template) : []
  return (
    <Sheet
      open={template !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent className="data-[side=right]:sm:max-w-xl">
        {template ? (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                {template.title}
                {deployed ? (
                  <Badge
                    variant={
                      state.status === 'running' ? 'success' : 'secondary'
                    }
                  >
                    {STATUS_LABELS[state.status]}
                  </Badge>
                ) : null}
              </SheetTitle>
              <SheetDescription className="whitespace-pre-line">
                {template.description || 'No description'}
              </SheetDescription>
            </SheetHeader>
            <dl className="flex flex-col gap-4 overflow-y-auto px-4">
              <Detail label="Template">
                <code className="font-mono text-xs">{template.id}</code>
              </Detail>
              {template.categories.length > 0 ? (
                <Detail label="Categories">
                  <span className="flex flex-wrap gap-1">
                    {template.categories.map((category) => (
                      <Badge key={category} variant="outline">
                        {category}
                      </Badge>
                    ))}
                  </span>
                </Detail>
              ) : null}
              {needs.length > 0 ? (
                <Detail label="A deploy needs">
                  <ul className="text-muted-foreground flex flex-col gap-1.5 text-xs">
                    {needs.map(({ icon: Icon, text, warning }) => (
                      <li
                        key={text}
                        className={cn(
                          'flex items-start gap-2',
                          warning && 'text-warning',
                        )}
                      >
                        <Icon className="mt-0.5 size-3.5 shrink-0" />
                        <span className="break-all">{text}</span>
                      </li>
                    ))}
                  </ul>
                </Detail>
              ) : null}
              {urls.length > 0 ? (
                <Detail label="Addresses">
                  <span className="flex flex-wrap gap-2">
                    {urls.map((url) => (
                      <ButtonLink
                        key={url}
                        href={url}
                        variant="outline"
                        size="sm"
                        className="min-w-0"
                      >
                        <GlobeIcon data-icon="inline-start" />
                        <span className="truncate">{new URL(url).host}</span>
                      </ButtonLink>
                    ))}
                  </span>
                </Detail>
              ) : null}
            </dl>
            <SheetFooter className="mt-auto flex-row justify-end border-t">
              {deployed ? (
                dockhandUrl ? (
                  <ButtonLink
                    href={`${dockhandUrl}/stacks`}
                    variant="outline"
                    size="sm"
                  >
                    <ExternalLinkIcon data-icon="inline-start" />
                    Open in Dockhand
                  </ButtonLink>
                ) : null
              ) : (
                <DeployButton template={template.id} />
              )}
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
