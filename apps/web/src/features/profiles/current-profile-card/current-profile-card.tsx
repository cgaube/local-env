import {
  ContainerIcon,
  type LucideIcon,
  SparklesIcon,
  WrenchIcon,
} from 'lucide-react'
import type { SkillsState } from '#services/dashboard/agent-protocol.ts'
import { Badge } from '#ui/components/ui/badge'
import { Button } from '#ui/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#ui/components/ui/card'
import {
  type ProfileRow,
  skillInstalled,
} from '#ui/features/profiles/profiles.ts'
import { plural } from '#ui/lib/plural.ts'

type State = { label: string; waiting: boolean } | null

// One line of the card: what the profile brings, and where it stands
function StatusRow({
  icon: Icon,
  title,
  count,
  state,
}: {
  icon: LucideIcon
  title: string
  count: string | null
  state: State
}) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <Icon className="text-muted-foreground size-4" aria-hidden="true" />
      <span className="text-muted-foreground w-14">{title}</span>
      <span className={count ? undefined : 'text-muted-foreground'}>
        {count ?? 'None'}
      </span>
      {state ? (
        <Badge variant={state.waiting ? 'warning' : 'success'}>
          {state.label}
        </Badge>
      ) : null}
    </div>
  )
}

// The skills of the profile that are not installed yet, from the skills
// report: null while the dashboard agent doesn't give it
const skillsToInstall = (profile: ProfileRow, skills: SkillsState | null) =>
  skills?.available
    ? profile.skills.filter(
        (skill) => !skillInstalled(skill, profile.source, skills),
      ).length
    : null

// The profile `local-env install` installs: where its tools, stacks and
// skills stand
export function CurrentProfileCard({
  profile,
  skills,
  onDetails,
}: {
  profile: ProfileRow | null
  skills: SkillsState | null
  onDetails: (id: string) => void
}) {
  if (!profile) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No profile</CardTitle>
          <CardDescription>
            Pick one below. local-env install then installs its tools, deploys
            the Docker stacks they need and installs its AI agent skills.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const toDeploy = profile.stackStates.filter(({ deployed }) => !deployed)
  const missingSkills = skillsToInstall(profile, skills)
  const tools: State =
    profile.pending.length > 0
      ? { label: `${profile.pending.length} to install`, waiting: true }
      : profile.changed
        ? { label: 'Changes to install', waiting: true }
        : profile.tools.length > 0
          ? { label: 'All installed', waiting: false }
          : null
  const stacks: State =
    profile.stackStates.length === 0
      ? null
      : toDeploy.length > 0
        ? { label: `${toDeploy.length} to deploy`, waiting: true }
        : { label: 'All deployed', waiting: false }
  const skillState: State =
    profile.skills.length === 0 || missingSkills === null
      ? null
      : missingSkills > 0
        ? { label: `${missingSkills} to install`, waiting: true }
        : { label: 'All installed', waiting: false }
  const waiting = [tools, stacks, skillState].some((state) => state?.waiting)

  return (
    <Card role="region" aria-label="Your profile">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {profile.label}
          <Badge variant="outline">{profile.source}</Badge>
        </CardTitle>
        <CardDescription>
          {profile.description ?? 'Your profile.'}
        </CardDescription>
        <CardAction>
          <Button variant="outline" onClick={() => onDetails(profile.id)}>
            Details
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <StatusRow
          icon={WrenchIcon}
          title="Tools"
          count={
            profile.tools.length > 0
              ? plural(profile.tools.length, 'tool')
              : null
          }
          state={tools}
        />
        <StatusRow
          icon={ContainerIcon}
          title="Stacks"
          count={
            profile.stackStates.length > 0
              ? plural(profile.stackStates.length, 'stack')
              : null
          }
          state={stacks}
        />
        <StatusRow
          icon={SparklesIcon}
          title="Skills"
          count={
            profile.skills.length > 0
              ? plural(profile.skills.length, 'skill')
              : null
          }
          state={skillState}
        />
      </CardContent>
      <CardFooter>
        <p className="text-muted-foreground text-sm">
          {waiting ? (
            <>
              Your profile has changes to install. Click{' '}
              <strong>Install</strong>, in the sidebar.
            </>
          ) : (
            'Your profile is installed on this computer.'
          )}
        </p>
      </CardFooter>
    </Card>
  )
}
