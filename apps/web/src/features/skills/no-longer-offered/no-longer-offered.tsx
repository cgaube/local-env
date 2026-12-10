import { Button } from '#ui/components/ui/button'
import { Spinner } from '#ui/components/ui/spinner'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#ui/components/ui/card'
import type { SkillsReport } from '#services/dashboard/agent-protocol.ts'
import { repositoryLabel, useSkillsAction } from '#ui/features/skills/skills.ts'

type Skill = SkillsReport['noLongerOffered'][number]

// Keep makes it the employee's own. Remove has no undo: no source offers
// the skill, so it can't be installed again.
function SkillRow({ skill }: { skill: Skill }) {
  const keep = useSkillsAction()
  const remove = useSkillsAction()
  const busy = keep.isPending || remove.isPending
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{skill.name}</span>
        <span className="text-muted-foreground text-sm">
          Was from {repositoryLabel(skill.repository)} ({skill.source})
        </span>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          aria-label={`Keep ${skill.name}`}
          disabled={busy}
          onClick={() => keep.mutate({ action: 'keep', name: skill.name })}
        >
          Keep
        </Button>
        <Button
          size="sm"
          variant="destructive"
          aria-label={`Remove ${skill.name}`}
          disabled={busy}
          onClick={() => remove.mutate({ action: 'remove', name: skill.name })}
        >
          {remove.isPending ? <Spinner data-icon="inline-start" /> : null}
          Remove
        </Button>
      </div>
    </li>
  )
}

// Skills that local-env installed and that no source offers now. They are
// kept and get no updates, until the employee removes them, or keeps them
// as their own.
export function NoLongerOffered({ skills }: { skills: Skill[] }) {
  if (skills.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>No longer offered</CardTitle>
        <CardDescription>
          Your sources do not offer these skills now. They get no updates.
          Remove them, or keep them as your own.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {skills.map((skill) => (
            <SkillRow key={skill.name} skill={skill} />
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
