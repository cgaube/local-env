import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#ui/components/ui/card'
import type { SkillsReport } from '#services/dashboard/agent-protocol.ts'

// The skills that local-env did not install: shown only, never changed
export function OtherSkills({ skills }: { skills: SkillsReport['others'] }) {
  if (skills.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Other skills</CardTitle>
        <CardDescription>
          Installed outside local-env. local-env never changes them.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {skills.map((skill) => (
            <li
              key={skill.name}
              className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0"
            >
              <span className="font-medium">{skill.name}</span>
              <span className="text-muted-foreground text-sm">
                {skill.description || skill.source || 'No description'}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
