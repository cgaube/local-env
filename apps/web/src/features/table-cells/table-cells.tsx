import type { ReactNode } from 'react'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'

// The width of every column but the name's, on every catalog table: as wide as
// its content (the cells don't wrap), so the name gets the rest
export const FIT = 'w-px'

// One muted line under a name ("In the Backend profile")
export function NoteLine({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground text-xs">{children}</span>
}

// The first cell of a catalog table. The name opens the details when `onOpen`
// is given; then the first two lines of the description, small muted lines
// (`notes`), and the tags as outline badges. `leading` goes before all of it
// (a logo, a mark).
export function NameCell({
  name,
  onOpen,
  description,
  notes,
  tags = [],
  leading,
}: {
  name: string
  onOpen?: () => void
  description?: string | null
  notes?: ReactNode
  tags?: string[]
  leading?: ReactNode
}) {
  return (
    <div className="flex max-w-2xl items-center gap-3 whitespace-normal">
      {leading}
      <div className="flex min-w-0 flex-col items-start gap-1">
        {onOpen ? (
          <button
            type="button"
            className="focus-visible:ring-ring/50 rounded-sm text-left font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
            onClick={onOpen}
          >
            {name}
          </button>
        ) : (
          <span className="font-medium">{name}</span>
        )}
        {description ? (
          <span className="text-muted-foreground line-clamp-2 text-xs">
            {description}
          </span>
        ) : null}
        {notes}
        {tags.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

// The last button of a row: its way to the details, on every catalog table
export function DetailsButton({
  name,
  onOpen,
}: {
  name: string
  onOpen: () => void
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={`Details of ${name}`}
      onClick={onOpen}
    >
      Details
    </Button>
  )
}
