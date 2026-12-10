import { Button } from '#ui/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#ui/components/ui/card'
import type { SkillsReport } from '#services/dashboard/agent-protocol.ts'
import { repositoryLabel, useSkillsAction } from '#ui/features/skills/skills.ts'

// Skills that local-env installed and that no source offers now. They are
// kept and get no updates, until the employee removes them, or keeps them
// as their own.
export function NoLongerOffered({
  skills,
}: {
  skills: SkillsReport['noLongerOffered']
}) {
  const action = useSkillsAction()
  if (skills.length === 0) return null
  const pending =
    action.isPending && action.variables.action !== 'install'
      ? 'name' in action.variables
        ? action.variables.name
        : null
      : null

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
            <li
              key={skill.name}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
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
                  disabled={pending === skill.name}
                  onClick={() =>
                    action.mutate({ action: 'keep', name: skill.name })
                  }
                >
                  Keep
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={pending === skill.name}
                  onClick={() =>
                    action.mutate({ action: 'remove', name: skill.name })
                  }
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
