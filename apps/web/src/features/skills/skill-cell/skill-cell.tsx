import { createContext, use } from 'react'
import { Button } from '#ui/components/ui/button'

// Opens the details sheet of the skill with this id. The columns are built
// once, outside the table's component: they get it from here.
export const OpenSkillContext = createContext<(id: string) => void>(() => {})

// A skill's name, which opens its details, over the first two lines of its
// description, and the profiles that install it
export function SkillCell({
  id,
  name,
  description,
  profile = null,
}: {
  id: string
  name: string
  description: string
  // "In the Backend profile" (profileLine), as on the Tools page
  profile?: string | null
}) {
  const open = use(OpenSkillContext)
  return (
    <div className="flex max-w-2xl flex-col items-start gap-1 whitespace-normal">
      <button
        type="button"
        className="focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
        onClick={() => open(id)}
      >
        {name}
      </button>
      {description ? (
        <span className="text-muted-foreground line-clamp-2 text-xs">
          {description}
        </span>
      ) : null}
      {profile ? (
        <span className="text-muted-foreground text-xs">{profile}</span>
      ) : null}
    </div>
  )
}

// The row's way to its details, as on the Profiles page
export function SkillDetailsButton({ id, name }: { id: string; name: string }) {
  const open = use(OpenSkillContext)
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={`Details of ${name}`}
      onClick={() => open(id)}
    >
      Details
    </Button>
  )
}
