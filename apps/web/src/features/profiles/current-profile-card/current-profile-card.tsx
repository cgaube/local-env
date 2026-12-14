import type {
  McpState,
  SkillsState,
} from '#services/dashboard/agent-protocol.ts'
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
  mcpServerInstalled,
  type ProfileRow,
  skillInstalled,
} from '#ui/features/profiles/profiles.ts'
import { CONTENT_KINDS, type ContentKind } from '#ui/features/content-counts'
import { plural } from '#ui/lib/plural.ts'

type State = { label: string; waiting: boolean } | null

// One line of the card: what the profile brings, and where it stands
function StatusRow({
  kind,
  title,
  count,
  state,
}: {
  kind: ContentKind
  title: string
  count: string | null
  state: State
}) {
  const { icon: Icon } = CONTENT_KINDS[kind]
  return (
    <div className="flex items-center gap-3 text-sm">
      <Icon className="text-muted-foreground size-4" aria-hidden="true" />
      <span className="text-muted-foreground w-24 shrink-0">{title}</span>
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

// The MCP servers of the profile that are not written yet: null while the
// dashboard agent doesn't give the report
const mcpToInstall = (profile: ProfileRow, mcp: McpState | null) =>
  mcp?.available
    ? profile.mcpServers.filter(
        (server) => !mcpServerInstalled(server, profile.source, mcp),
      ).length
    : null

// The profile `local-env install` installs: where its tools, stacks and
// skills and MCP servers stand
export function CurrentProfileCard({
  profile,
  skills,
  mcp,
  onDetails,
}: {
  profile: ProfileRow | null
  skills: SkillsState | null
  mcp: McpState | null
  onDetails: (id: string) => void
}) {
  if (!profile) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No profile</CardTitle>
          <CardDescription>
            Pick one below. local-env install then installs its tools, deploys
            the Docker stacks they need and installs its AI agent skills and MCP
            servers.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const toDeploy = profile.stackStates.filter(({ deployed }) => !deployed)
  const missingSkills = skillsToInstall(profile, skills)
  const missingMcp = mcpToInstall(profile, mcp)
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
  const mcpState: State =
    profile.mcpServers.length === 0 || missingMcp === null
      ? null
      : missingMcp > 0
        ? { label: `${missingMcp} to install`, waiting: true }
        : { label: 'All installed', waiting: false }
  const waiting = [tools, stacks, skillState, mcpState].some(
    (state) => state?.waiting,
  )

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
          kind="tool"
          title="Tools"
          count={
            profile.tools.length > 0
              ? plural(profile.tools.length, 'tool')
              : null
          }
          state={tools}
        />
        <StatusRow
          kind="stack"
          title="Stacks"
          count={
            profile.stackStates.length > 0
              ? plural(profile.stackStates.length, 'stack')
              : null
          }
          state={stacks}
        />
        <StatusRow
          kind="skill"
          title="Skills"
          count={
            profile.skills.length > 0
              ? plural(profile.skills.length, 'skill')
              : null
          }
          state={skillState}
        />
        <StatusRow
          kind="mcp"
          title="MCP servers"
          count={
            profile.mcpServers.length > 0
              ? plural(profile.mcpServers.length, 'MCP server')
              : null
          }
          state={mcpState}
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
