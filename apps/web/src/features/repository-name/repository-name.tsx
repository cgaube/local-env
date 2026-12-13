import { cn } from 'cn'

// Full class names: Tailwind finds only the ones written out
const DOTS = [
  'bg-sky-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-rose-500',
  'bg-violet-500',
  'bg-teal-500',
  'bg-orange-500',
  'bg-fuchsia-500',
]

// The same name always gets the same color, on every page load. Two names
// can share one when there are many.
const dotOf = (name: string) => {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return DOTS[Math.abs(hash) % DOTS.length]
}

// A repository's color dot. Without a repository (a skill made by hand), a
// hollow dot.
export function RepositoryDot({
  name,
  known = true,
}: {
  name: string
  known?: boolean
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'size-2 shrink-0 rounded-full',
        known ? dotOf(name) : 'border-muted-foreground border',
      )}
    />
  )
}

// A repository's name with its color dot, so that the skills of one
// repository are easy to see together
export function RepositoryName({
  name,
  known = true,
}: {
  name: string
  known?: boolean
}) {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-2">
      <RepositoryDot name={name} known={known} />
      {name}
    </span>
  )
}
