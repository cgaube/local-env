import { startSettling, stopSettling } from '#ui/features/live-data/settling.ts'
import { useMutation } from '@tanstack/react-query'
import type { ColumnFiltersState } from '@tanstack/react-table'
import type { VariantProps } from 'class-variance-authority'
import { toast } from 'sonner'
import type {
  CatalogSkillRow,
  SkillsAction,
  SkillsActionResult,
  SkillState,
} from '#services/dashboard/agent-protocol.ts'
import type { badgeVariants } from '#ui/components/ui/badge'
import type { FilterChip } from '#ui/features/tools/filter-chips'

// The Skills page (architecture/skills.md): the skills of the
// repositories that the sources list. You pick them here, like the tools:
// `local-env install` installs them. The state comes from the `skills` topic of /api/events.

export const STATE_LABELS: Record<SkillState, string> = {
  available: 'Available',
  installed: 'Installed',
  unmanaged: 'On your Mac',
  'installed-elsewhere': 'Installed from another repository',
  'name-taken': 'Name taken',
}

// The profiles that install a skill, under its name, as the Tools page
// says it: "In the Backend profile"
export const profileLine = (wantedBy: string[]) =>
  wantedBy.length === 0
    ? null
    : wantedBy.length === 1
      ? `In the ${wantedBy[0]} profile`
      : `In the ${wantedBy.slice(0, -1).join(', ')} and ${wantedBy.at(-1)} profiles`

// The badge of a skill: its text and one of the badge's variants
type SkillStatus = {
  label: string
  variant: NonNullable<VariantProps<typeof badgeVariants>['variant']>
}

// What the badge shows: whether the next install installs it, keeps it or
// removes it. Picked, or installed by your profile: wanted. The profile is
// under the name (profileLine), as on the Tools page.
export const skillStatus = (skill: CatalogSkillRow): SkillStatus => {
  const wanted = skill.wantedBy.length > 0 || skill.picked
  switch (skill.state) {
    case 'installed':
      return wanted
        ? { label: 'Installed', variant: 'success' }
        : { label: 'To remove', variant: 'warning' }
    case 'available':
      return wanted
        ? { label: 'To install', variant: 'warning' }
        : { label: 'Available', variant: 'secondary' }
    case 'unmanaged':
      return wanted
        ? { label: 'To adopt', variant: 'warning' }
        : { label: 'On your Mac', variant: 'info' }
    case 'installed-elsewhere':
    case 'name-taken':
      return {
        label: STATE_LABELS[skill.state],
        variant: skill.state === 'name-taken' ? 'warning' : 'secondary',
      }
  }
}

// The value of the Status filter: For your profile for the skills that
// your profile installs, else the badge
export const statusFacet = (skill: CatalogSkillRow) =>
  skill.wantedBy.length > 0 ? 'For your profile' : skillStatus(skill).label

// Why the pick switch is off: your profile installs it, or another skill
// has its name. For the tooltip.
export const pickLocked = (skill: CatalogSkillRow) =>
  skill.wantedBy.length > 0
    ? `${skill.wantedBy.join(', ')} installs ${skill.name}: it can't be unpicked`
    : blockedReason(skill)

// Why a skill can't be installed: for the tooltip
export const blockedReason = (skill: CatalogSkillRow) =>
  skill.state === 'name-taken'
    ? `A skill named ${skill.name} is already installed outside local-env`
    : skill.state === 'installed-elsewhere'
      ? `${skill.name} is installed from another repository`
      : null

// A short name for a repository: owner/repo of a URL, the folder of a path
export const repositoryLabel = (repository: string) =>
  repository
    .replace(/^(?:https?:\/\/|git@)[^/:]+[/:]/, '')
    .replace(/\.git$/, '')
    .replace(/^.*\/([^/]+\/[^/]+)$/, '$1')

export const postSkillsAction = async ({
  action,
  ...body
}: SkillsAction): Promise<SkillsActionResult> => {
  const response = await fetch(`/api/skills/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  try {
    return (await response.json()) as SkillsActionResult
  } catch {
    return {
      ok: false,
      error: {
        code: 'ERROR',
        message: `/api/skills/${action}: ${response.status}`,
      },
    }
  }
}

// An action of the page, its answer as a toast. The `skills` topic brings
// the new state.
export const useSkillsAction = () =>
  useMutation({
    mutationFn: postSkillsAction,
    onSuccess: (result) => showResult(result),
    onError: (error) => toast.error(error.message),
  })

// The key of a row, and of the action that runs on it
export const skillKey = ({
  name,
  source,
  repository,
}: Pick<CatalogSkillRow, 'name' | 'source' | 'repository'>) =>
  `${source}\0${repository}\0${name}`

// The SKILL.md of an installed skill, read on the Mac by the agent
export const fetchSkillContent = async (name: string): Promise<string> => {
  const response = await fetch(
    `/api/skills/content?name=${encodeURIComponent(name)}`,
  )
  if (!response.ok) throw new Error(`Couldn't read ${name}: ${response.status}`)
  return ((await response.json()) as { content: string }).content
}

// The tabs of the page: the catalog first. The agents are in a sheet.
export const SKILLS_TABS = ['catalog', 'other'] as const
export type SkillsTab = (typeof SKILLS_TABS)[number]

// The answer of an action, as a toast
const showResult = (result: SkillsActionResult) => {
  if (!result.ok) {
    toast.error(result.error.message)
    return
  }
  toast.success(result.message)
}

// Picks or unpicks a skill: the next install installs or removes it. An
// error shows as a toast; the `skills` topic brings the new state.
export const usePickSkill = ({
  name,
  source,
}: Pick<CatalogSkillRow, 'name' | 'source'>) =>
  useMutation({
    mutationFn: (on: boolean) =>
      postSkillsAction({ action: 'pick', name, source, on }),
    onMutate: startSettling,
    onSuccess: (result) => {
      if (!result.ok) {
        stopSettling()
        toast.error(result.error.message)
      }
    },
    onError: (error) => {
      stopSettling()
      toast.error(error.message)
    },
  })

// A chip for each active filter of a skills grid: the search, then each
// picked value. `set` gives a column its new filter value.
export const filterChips = (
  filters: ColumnFiltersState,
  titles: Record<string, string>,
  set: (id: string, value: unknown) => void,
): FilterChip[] =>
  filters.flatMap(({ id, value }) => {
    if (typeof value === 'string') {
      return value
        ? [{ label: 'Search', value, remove: () => set(id, '') }]
        : []
    }
    const picked = value as string[]
    return picked.map((one) => ({
      label: titles[id] ?? id,
      value: one,
      remove: () =>
        set(
          id,
          picked.filter((other) => other !== one),
        ),
    }))
  })
