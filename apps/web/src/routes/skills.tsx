import { createFileRoute } from '@tanstack/react-router'
import { SKILLS_TABS, type SkillsTab } from '#ui/features/skills/skills.ts'
import { SkillsPage } from '#ui/features/skills/skills-page'

// The open tab, and the agents sheet, are in the URL: a reload, or a link,
// opens them again
export const Route = createFileRoute('/skills')({
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: SkillsTab; agents?: 'open' } => ({
    ...(SKILLS_TABS.includes(search.tab as SkillsTab)
      ? { tab: search.tab as SkillsTab }
      : {}),
    ...(search.agents === 'open' ? { agents: 'open' as const } : {}),
  }),
  component: SkillsPage,
})
