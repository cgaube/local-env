import { useState } from 'react'
import { Button } from '#ui/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#ui/components/ui/tooltip'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { AdoptDialog } from '#ui/features/skills/adopt-dialog'
import { usePickSkill } from '#ui/features/skills/skills.ts'
import { useTerminal } from '#ui/features/terminal/terminal-provider'

// A skill that you installed outside local-env, from a repository that a
// source lists now (the Other tab): Adopt asks first, picks it from that
// source, then runs the update in the terminal, which takes the copy over.
// The catalog's switch picks the same way, and leaves the update to you.
export function AdoptButton({
  name,
  offer,
}: {
  name: string
  offer: { source: string; repository: string }
}) {
  const { agent } = useLiveData()
  const terminal = useTerminal()
  const pick = usePickSkill({ name, source: offer.source })
  const [open, setOpen] = useState(false)
  const run = agent?.run?.status === 'running' ? agent.run : null
  const reason = run ? `Wait for local-env ${run.command} to finish` : null

  const adopt = () =>
    pick.mutate(true, {
      onSuccess: (result) => {
        if (!result.ok) return
        setOpen(false)
        terminal.run('skills')
      },
    })

  return (
    <>
      {reason ? (
        <Tooltip>
          {/* A disabled button gets no pointer events: the span shows the tip */}
          <TooltipTrigger render={<span tabIndex={0} />}>
            <Button
              size="sm"
              variant="outline"
              disabled
              aria-label={`Adopt ${name}`}
            >
              Adopt
            </Button>
          </TooltipTrigger>
          <TooltipContent>{reason}</TooltipContent>
        </Tooltip>
      ) : (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Adopt ${name}`}
          onClick={() => setOpen(true)}
        >
          Adopt
        </Button>
      )}
      <AdoptDialog
        name={name}
        source={offer.source}
        repository={offer.repository}
        runsNow
        open={open}
        onOpenChange={setOpen}
        onConfirm={adopt}
        pending={pick.isPending}
      />
    </>
  )
}
