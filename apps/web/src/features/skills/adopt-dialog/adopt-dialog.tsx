import { TriangleAlertIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert, AlertDescription, AlertTitle } from '#ui/components/ui/alert'
import { Button } from '#ui/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#ui/components/ui/dialog'
import { repositoryLabel } from '#ui/features/skills/skills.ts'

// A name in the dialog's sentence: easy to tell from the words around it
const Name = ({ children }: { children: ReactNode }) => (
  <code className="text-foreground font-mono text-[0.8rem] font-medium">
    {children}
  </code>
)

// What adopting a skill does, said before it happens: a copy that you
// installed outside local-env comes under its repository, and the update
// replaces it when it differs. `runsNow`: the skills update runs on confirm
// (the Other tab); else the next update does it, with the others you picked.
export function AdoptDialog({
  name,
  source,
  repository,
  runsNow,
  open,
  onOpenChange,
  onConfirm,
  pending,
}: {
  name: string
  source: string
  repository: string
  runsNow: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  pending: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Adopt {name}</DialogTitle>
          <DialogDescription>
            local-env will manage <Name>{name}</Name> from{' '}
            <Name>{repositoryLabel(repository)}</Name>, which {source} lists.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          {runsNow ? (
            <li>The skills update runs now, in the terminal.</li>
          ) : (
            <li>
              The next skills update does it, with the other skills you picked.
            </li>
          )}
          <li>Later updates keep this skill current.</li>
        </ul>
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>Your copy may be replaced</AlertTitle>
          <AlertDescription>
            If your copy differs from the repository&apos;s, the update replaces
            it. Edits you made are lost.
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <Button disabled={pending} onClick={onConfirm}>
            {runsNow ? 'Adopt and update' : 'Adopt'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
