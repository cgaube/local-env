import { Link } from '@tanstack/react-router'
import {
  CONTENT_KINDS,
  type ContentKind,
} from '#ui/features/content-counts/content-kinds.ts'
import { cn } from '#ui/lib/utils.ts'
import { plural } from '#ui/lib/plural.ts'

export type ContentCount = {
  kind: ContentKind
  count: number
  // Instead of "<count> <word>": "2 skill repositories"
  label?: string
}

// What something brings, counted: an icon and a count for each kind, on one
// line. A count of none is left out. With `links`, each opens its page.
export function ContentCounts({
  items,
  links = false,
  wrap = false,
  compact = false,
  empty = null,
}: {
  items: ContentCount[]
  links?: boolean
  // Onto more lines when the room is short, else one line
  wrap?: boolean
  // Closer together, for a table cell
  compact?: boolean
  // Shown when every count is none
  empty?: string | null
}) {
  const shown = items.filter(({ count }) => count > 0)
  if (shown.length === 0) {
    return empty ? (
      <span className="text-muted-foreground text-sm">{empty}</span>
    ) : null
  }
  return (
    <ul
      className={cn(
        'text-muted-foreground flex items-center text-sm whitespace-nowrap',
        compact ? 'gap-x-2.5' : 'gap-x-4',
        wrap && 'flex-wrap gap-y-1',
      )}
    >
      {shown.map(({ kind, count, label }) => {
        const { icon: Icon, word, to } = CONTENT_KINDS[kind]
        const content = (
          <>
            <Icon aria-hidden="true" className="size-4" />
            {label ?? plural(count, word)}
          </>
        )
        return (
          <li key={kind}>
            {links ? (
              <Link
                to={to}
                className={cn(
                  'hover:text-foreground inline-flex items-center transition-colors',
                  compact ? 'gap-1' : 'gap-1.5',
                )}
              >
                {content}
              </Link>
            ) : (
              <span
                className={cn(
                  'inline-flex items-center',
                  compact ? 'gap-1' : 'gap-1.5',
                )}
              >
                {content}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
