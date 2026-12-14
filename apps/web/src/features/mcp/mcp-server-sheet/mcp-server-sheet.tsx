import { InfoIcon, PlugIcon } from 'lucide-react'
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
import type { McpServerRow } from '#services/dashboard/agent-protocol.ts'
import { RepositoryName } from '#ui/features/repository-name'

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

// One line of the details: a label, then its value
export function Detail({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-xs font-medium">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

// The details of a server: its description, where it points, the agents that
// have it. `details` adds lines at the top (the status), `footer` the actions.
export function McpServerSheet({
  server,
  onClose,
  details,
  footer,
}: {
  server: McpServerRow | null
  onClose: () => void
  details?: ReactNode
  footer?: ReactNode
}) {
  return (
    <Sheet
      open={server !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent className="data-[side=right]:sm:max-w-xl">
        {server ? (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                <PlugIcon className="size-4" />
                {server.name}
              </SheetTitle>
              <SheetDescription className="whitespace-pre-line">
                {server.description || 'No description'}
              </SheetDescription>
            </SheetHeader>
            <dl className="flex flex-col gap-4 overflow-y-auto px-4">
              {server.login === 'oauth' ? (
                <Alert>
                  <InfoIcon />
                  <AlertTitle>Sign in from your agent</AlertTitle>
                  <AlertDescription>
                    This server asks you to sign in. local-env adds it to your
                    agents; open one and sign in to {server.name} once.
                  </AlertDescription>
                </Alert>
              ) : null}
              {details}
              <Detail label="Source">
                <RepositoryName name={server.source} />
              </Detail>
              <Detail label={server.kind === 'remote' ? 'URL' : 'Command'}>
                <code className="font-mono text-xs break-all">
                  {server.target}
                </code>
              </Detail>
              {server.installedAt ? (
                <Detail label="Written by local-env">
                  {DATE.format(new Date(server.installedAt))}
                </Detail>
              ) : null}
              <Detail label="In the agents">
                {server.agents.length > 0 ? (
                  <span className="flex flex-wrap gap-1">
                    {server.agents.map((agent) => (
                      <Badge key={agent} variant="outline">
                        {agent}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Not installed</span>
                )}
              </Detail>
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
