import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SkillsState } from '#services/dashboard/agent-protocol.ts'
import { renderApp } from '#ui-tests/support/render-app.tsx'

afterEach(() => vi.unstubAllGlobals())

const stubFetch = (result = { ok: true, message: 'Installed world' }) => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json(result),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const skill = (
  name: string,
  overrides: Partial<
    Extract<SkillsState, { available: true }>['skills'][0]
  > = {},
) => ({
  name,
  description: `Does ${name}`,
  source: 'acme',
  repository: 'acme/ai-skills',
  state: 'available' as const,
  requiredBy: [],
  ...overrides,
})

const SKILLS: SkillsState = {
  available: true,
  agents: {
    shared: [{ id: 'warp', name: 'Warp' }],
    linked: [
      {
        id: 'claude-code',
        name: 'Claude Code',
        on: true,
        links: 1,
        missing: 0,
      },
    ],
  },
  repositories: [
    {
      source: 'acme',
      repository: 'acme/ai-skills',
      ref: null,
      fetchedAt: '2026-12-09T00:00:00.000Z',
      error: null,
      skills: 3,
    },
    {
      source: 'acme',
      repository: 'anthropics/skills',
      ref: null,
      fetchedAt: null,
      error: {
        code: 'SKILLS_GIT_AUTH_FAILED',
        message: 'Authentication failed',
      },
      skills: 0,
    },
  ],
  skills: [
    skill('hello', { state: 'installed', requiredBy: ['acme'] }),
    skill('world'),
    skill('review', { state: 'name-taken' }),
    skill('pdf', { state: 'installed', repository: 'anthropics/skills' }),
  ],
  noLongerOffered: [
    {
      name: 'old',
      description: '',
      source: 'acme',
      repository: 'acme/ai-skills',
    },
  ],
  others: [{ name: 'mine', description: 'My own skill', source: null }],
  clashes: [{ name: 'review', requiredBy: ['acme'] }],
}

// The catalog's row of a skill, by the name in its first cell
const row = (name: string) =>
  within(screen.getByRole('table'))
    .getByText(name, { exact: true })
    .closest('tr') as HTMLElement

describe('Skills page', () => {
  test('shows the agents, the catalog and the other skills', async () => {
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))

    expect(await screen.findByText('Read by Warp')).toBeVisible()
    await screen.findByRole('table')
    expect(
      screen.getByRole('switch', { name: 'Install skills for Claude Code' }),
    ).toBeChecked()
    expect(within(row('hello')).getByText('Required by acme')).toBeVisible()
    expect(
      within(row('hello')).queryByRole('button', { name: /Remove/ }),
    ).toBeNull()
    expect(within(row('review')).getByText('Name taken')).toBeVisible()
    expect(
      within(row('review')).queryByRole('button', { name: /Install/ }),
    ).toBeNull()
    expect(
      within(row('pdf')).getByRole('button', { name: /Remove/ }),
    ).toBeVisible()
    expect(
      screen.getByText('anthropics/skills could not be fetched'),
    ).toBeVisible()
    expect(screen.getByText('No longer offered')).toBeVisible()
    expect(screen.getByText('My own skill')).toBeVisible()
  })

  test('installs a skill through the agent', async () => {
    const fetch = stubFetch()
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    await screen.findByRole('table')

    await userEvent.click(
      within(row('world')).getByRole('button', { name: /Install/ }),
    )

    expect(fetch).toHaveBeenCalledWith(
      '/api/skills/install',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      name: 'world',
      source: 'acme',
      repository: 'acme/ai-skills',
    })
    expect(await screen.findByText('Installed world')).toBeVisible()
  })

  test('searches by name and description', async () => {
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))

    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Search skills' }),
      'wor',
    )

    expect(row('world')).toBeVisible()
    expect(
      within(screen.getByRole('table')).queryByText('hello', { exact: true }),
    ).toBeNull()
  })

  test('turns an agent off', async () => {
    const fetch = stubFetch({ ok: true, message: 'Claude Code turned off' })
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))

    await userEvent.click(
      await screen.findByRole('switch', {
        name: 'Install skills for Claude Code',
      }),
    )

    expect(fetch).toHaveBeenCalledWith('/api/skills/agent', expect.anything())
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      agent: 'claude-code',
      on: false,
    })
  })

  test('says to start the agent when it is not running', async () => {
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', { available: false }))

    expect(
      await screen.findByText('The dashboard agent is not running'),
    ).toBeVisible()
  })
})

describe('Overview, skills', () => {
  test('lists the skills that need you', async () => {
    const { events } = await renderApp('/')
    act(() => events.emit('skills', SKILLS))

    expect(await screen.findByText('1 skill no longer offered')).toBeVisible()
    expect(
      screen.getByText('The required skill review is not installed'),
    ).toBeVisible()
  })
})
