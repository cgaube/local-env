import { RefreshCwIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '#ui/components/ui/alert'
import { Button } from '#ui/components/ui/button'
import { Skeleton } from '#ui/components/ui/skeleton'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { PageHeader } from '#ui/features/page-header/page-header'
import { AgentsCard } from '#ui/features/skills/agents-card'
import { NoLongerOffered } from '#ui/features/skills/no-longer-offered'
import { OtherSkills } from '#ui/features/skills/other-skills'
import { SkillsCatalog } from '#ui/features/skills/skills-catalog'
import { useSkillsAction } from '#ui/features/skills/skills.ts'

// The Skills page: the agents, what no source offers any more, the catalog
// of the sources' skill repositories, then the skills of the employee's own
export function SkillsPage() {
  const { skills } = useLiveData()
  const refresh = useSkillsAction()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Skills"
        description="AI agent skills from the repositories that your sources list, installed for every agent on this Mac"
      >
        {skills?.available ? (
          <Button
            variant="outline"
            size="sm"
            disabled={refresh.isPending}
            onClick={() => refresh.mutate({ action: 'refresh' })}
          >
            <RefreshCwIcon data-icon="inline-start" />
            {refresh.isPending ? 'Refreshing…' : 'Refresh'}
          </Button>
        ) : null}
      </PageHeader>
      {!skills ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-64" />
        </div>
      ) : !skills.available ? (
        <Alert>
          <AlertTitle>The dashboard agent is not running</AlertTitle>
          <AlertDescription>
            Skills are installed on your Mac by the dashboard agent. Run
            local-env start to start it.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <AgentsCard agents={skills.agents} />
          <NoLongerOffered skills={skills.noLongerOffered} />
          <SkillsCatalog
            skills={skills.skills}
            repositories={skills.repositories}
          />
          <OtherSkills skills={skills.others} />
        </>
      )}
    </div>
  )
}
