import { useMutation } from '@tanstack/react-query'
import type { ColumnFiltersState } from '@tanstack/react-table'
import { toast } from 'sonner'
import type {
  CatalogSkillRow,
  SkillsAction,
  SkillsActionResult,
  SkillState,
} from '#services/dashboard/agent-protocol.ts'
import type { FilterChip } from '#ui/features/tools/filter-chips'

// The Skills page (docs/3-how-it-works/skills.md): the skills of the
// repositories that the sources list, installed by the dashboard agent on
// the Mac. The state comes from the `skills` topic of /api/events.

export const STATE_LABELS: Record<SkillState, string> = {
  available: 'Available',
  installed: 'Installed',
  'installed-elsewhere': 'Installed from another repository',
  'name-taken': 'Name taken',
}

// What the row shows and lets you do
export const skillStatus = (skill: CatalogSkillRow) => {
  const by = skill.wantedBy.join(', ')
  const wanted = skill.wantedBy.length > 0
  switch (skill.state) {
    case 'installed':
      return {
        label: wanted ? `Installed for ${by}` : 'Installed',
        variant: 'success' as const,
        action: 'remove' as const,
        // Shown, but off: a role of your tools installs it
        locked: wanted
          ? `${by} installs ${skill.name}: it can't be removed`
          : null,
      }
    case 'available':
      return {
        label: wanted ? `For ${by}, not installed yet` : 'Available',
        // Like the tools: what waits for you, then what you can pick
        variant: wanted ? ('warning' as const) : ('secondary' as const),
        action: 'install' as const,
        locked: null,
      }
    case 'installed-elsewhere':
      return {
        label: STATE_LABELS[skill.state],
        variant: 'secondary' as const,
        action: null,
        locked: null,
      }
    case 'name-taken':
      return {
        label: STATE_LABELS[skill.state],
        variant: 'warning' as const,
        action: null,
        locked: null,
      }
  }
}

// The value of the Status filter: one per state, and For your tools for
// the skills that the roles of your profile and picks install
export const statusFacet = (skill: CatalogSkillRow) =>
  skill.wantedBy.length > 0 ? 'For your tools' : STATE_LABELS[skill.state]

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

// The tabs of the page: the catalog first. The agents are in a sheet.
export const SKILLS_TABS = ['catalog', 'other'] as const
export type SkillsTab = (typeof SKILLS_TABS)[number]

// The answer of an action, as a toast; an undo, when it has one
const showResult = (
  result: SkillsActionResult,
  undo?: { label: string; run: () => void },
) => {
  if (!result.ok) {
    toast.error(result.error.message)
    return
  }
  toast.success(
    result.message,
    undo
      ? { duration: 5000, action: { label: undo.label, onClick: undo.run } }
      : undefined,
  )
}

// Remove a catalog skill at once; its toast offers Undo, which installs it
// again from the same repository (the repository's version: not local
// edits)
export const useRemoveSkill = ({
  name,
  source,
  repository,
}: Pick<CatalogSkillRow, 'name' | 'source' | 'repository'>) =>
  useMutation({
    mutationFn: () => postSkillsAction({ action: 'remove', name }),
    onSuccess: (result) =>
      showResult(result, {
        label: 'Undo',
        run: () =>
          void postSkillsAction({ action: 'install', name, source, repository })
            .then((answer) => showResult(answer))
            .catch((error: Error) => toast.error(error.message)),
      }),
    onError: (error) => toast.error(error.message),
  })

// Install a catalog skill; its toast offers Undo, which removes it again
export const useInstallSkill = ({
  name,
  source,
  repository,
}: Pick<CatalogSkillRow, 'name' | 'source' | 'repository'>) =>
  useMutation({
    mutationFn: () =>
      postSkillsAction({ action: 'install', name, source, repository }),
    onSuccess: (result) =>
      showResult(result, {
        label: 'Undo',
        run: () =>
          void postSkillsAction({ action: 'remove', name })
            .then((answer) => showResult(answer))
            .catch((error: Error) => toast.error(error.message)),
      }),
    onError: (error) => toast.error(error.message),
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
