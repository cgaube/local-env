import { useNavigate, useSearch } from '@tanstack/react-router'
import { UnplugIcon } from 'lucide-react'
import { Card } from '#ui/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#ui/components/ui/empty'
import { Skeleton } from '#ui/components/ui/skeleton'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '#ui/components/ui/tabs'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { PageHeader } from '#ui/features/page-header/page-header'
import { AgentsButton } from '#ui/features/skills/agents-button'
import { AgentsSheet } from '#ui/features/skills/agents-sheet'
import { NoLongerOffered } from '#ui/features/skills/no-longer-offered'
import { OtherSkills } from '#ui/features/skills/other-skills'
import { SkillsCatalog } from '#ui/features/skills/skills-catalog'
import type { SkillsTab } from '#ui/features/skills/skills.ts'
import { RunButton } from '#ui/features/terminal/run-button'

// The Skills page, in two tabs: the catalog of the sources' skill
// repositories (with what no source offers any more), and its header has the
// button for the agents that get the skills, and the skills installed outside local-env
export function SkillsPage() {
  const { skills } = useLiveData()
  const { tab = 'catalog', agents } = useSearch({ from: '/skills' })
  const navigate = useNavigate({ from: '/skills' })
  const openAgents = (open: boolean) =>
    navigate({
      search: (search) => ({ ...search, agents: open ? 'open' : undefined }),
      replace: true,
    })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Skills"
        description="AI agent skills from the repositories that your sources list, installed for every agent on this computer"
      >
        {skills?.available ? (
          <div className="flex items-center gap-2">
            <RunButton command="skills" />
            <AgentsButton
              agents={skills.agents}
              onClick={() => openAgents(true)}
            />
          </div>
        ) : null}
      </PageHeader>
      {!skills ? (
        <Card className="py-0">
          <div className="p-4">
            <Skeleton className="h-6" />
          </div>
        </Card>
      ) : !skills.available ? (
        <Card className="py-0">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UnplugIcon />
              </EmptyMedia>
              <EmptyTitle>The dashboard agent is not running</EmptyTitle>
              <EmptyDescription>
                The agent installs the skills on your computer. Start it:
                local-env start
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) =>
            navigate({
              search: (search) => ({
                ...search,
                tab: value === 'catalog' ? undefined : (value as SkillsTab),
              }),
              replace: true,
            })
          }
          className="gap-4"
        >
          <TabsList variant="line">
            <TabsTrigger value="catalog">Catalog</TabsTrigger>
            <TabsTrigger value="other">Other</TabsTrigger>
          </TabsList>
          <TabsContent value="catalog" className="flex flex-col gap-6">
            <NoLongerOffered skills={skills.noLongerOffered} />
            <SkillsCatalog
              skills={skills.skills}
              repositories={skills.repositories}
            />
          </TabsContent>
          <TabsContent value="other">
            <OtherSkills skills={skills.others} />
          </TabsContent>
        </Tabs>
      )}
      {skills?.available ? (
        <AgentsSheet
          agents={skills.agents}
          open={agents === 'open'}
          onOpenChange={openAgents}
        />
      ) : null}
    </div>
  )
}
