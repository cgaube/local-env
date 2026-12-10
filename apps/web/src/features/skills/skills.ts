import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import type {
  CatalogSkillRow,
  SkillsAction,
  SkillsActionResult,
  SkillState,
} from '#services/dashboard/agent-protocol.ts'

// The Skills page (docs/3-how-it-works/skills.md): the skills of the
// repositories that the sources list, installed by the dashboard agent on
// the Mac. The state comes from the `skills` topic of /api/events.

export type SkillFilters = { query: string; repository: string | null }

export const NO_SKILL_FILTERS: SkillFilters = { query: '', repository: null }

// By name and description; a repository, when one is picked
export const filterSkills = (
  skills: CatalogSkillRow[],
  { query, repository }: SkillFilters,
) => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return skills.filter(
    (skill) =>
      (!repository || skill.repository === repository) &&
      words.every(
        (word) =>
          skill.name.toLowerCase().includes(word) ||
          skill.description.toLowerCase().includes(word),
      ),
  )
}

export const STATE_LABELS: Record<SkillState, string> = {
  available: 'Available',
  installed: 'Installed',
  'installed-elsewhere': 'Installed from another repository',
  'name-taken': 'Name taken',
}

// What the row shows and lets you do
export const skillStatus = (skill: CatalogSkillRow) => {
  const required = skill.requiredBy.length > 0
  switch (skill.state) {
    case 'installed':
      return {
        label: required
          ? `Required by ${skill.requiredBy.join(', ')}`
          : 'Installed',
        variant: 'success' as const,
        action: required ? null : ('remove' as const),
      }
    case 'available':
      return {
        label: required ? 'Required, not installed yet' : 'Available',
        variant: 'outline' as const,
        action: 'install' as const,
      }
    case 'installed-elsewhere':
      return {
        label: STATE_LABELS[skill.state],
        variant: 'secondary' as const,
        action: null,
      }
    case 'name-taken':
      return {
        label: STATE_LABELS[skill.state],
        variant: 'warning' as const,
        action: null,
      }
  }
}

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
    onSuccess: (result) => {
      if (result.ok) toast.success(result.message)
      else toast.error(result.error.message)
    },
    onError: (error) => toast.error(error.message),
  })

// The key of a row, and of the action that runs on it
export const skillKey = ({
  name,
  source,
  repository,
}: Pick<CatalogSkillRow, 'name' | 'source' | 'repository'>) =>
  `${source}\0${repository}\0${name}`
