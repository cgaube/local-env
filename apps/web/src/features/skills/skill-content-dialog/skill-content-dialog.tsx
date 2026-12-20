import { useQuery } from '@tanstack/react-query'
import { FileTextIcon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '#ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#ui/components/ui/dialog'
import { Skeleton } from '#ui/components/ui/skeleton'
import { SkillMarkdown } from '#ui/features/skills/skill-markdown'
import { fetchSkillContent } from '#ui/features/skills/skills.ts'

// A button that opens the SKILL.md of an installed skill in a modal. The
// agent reads it from the Mac when the modal opens.
export function SkillContentButton({ name }: { name: string }) {
  const [open, setOpen] = useState(false)
  const content = useQuery({
    queryKey: ['skill-content', name],
    queryFn: () => fetchSkillContent(name),
    enabled: open,
    staleTime: 0,
  })
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <FileTextIcon data-icon="inline-start" />
        View content
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
            <DialogDescription>SKILL.md, as on this computer</DialogDescription>
          </DialogHeader>
          {content.isPending ? (
            <Skeleton className="h-64 w-full" />
          ) : content.isError ? (
            <p className="text-destructive text-sm">{content.error.message}</p>
          ) : (
            <div className="max-h-[65vh] overflow-y-auto pr-2">
              <SkillMarkdown source={content.data} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
