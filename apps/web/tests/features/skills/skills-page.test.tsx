import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import type { SkillsState } from '#services/dashboard/agent-protocol.ts'
import { renderApp } from '#ui-tests/support/render-app.tsx'

// The toasts are sonner's, global: each test starts without any
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  toast.dismiss()
})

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
  wantedBy: [],
  folder: null,
  agents: [],
  edited: false,
  installedAt: null,
  commit: null,
  author: null,
  version: null,
  url: null,
  commitUrl: null,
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
        folder: '~/.claude/skills',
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
    skill('hello', {
      state: 'installed',
      wantedBy: ['Frontend'],
      folder: '~/.agents/skills/hello',
      agents: ['Claude Code', 'Warp'],
      edited: true,
      installedAt: '2026-12-09T10:00:00.000Z',
      commit: 'e548dcc7cdb30a5b8077929c939914215573391e',
      author: 'Acme',
      version: '1.2.0',
      url: 'https://github.com/acme/ai-skills/tree/HEAD/hello',
      commitUrl:
        'https://github.com/acme/ai-skills/commit/e548dcc7cdb30a5b8077929c939914215573391e',
    }),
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
  others: [
    {
      name: 'mine',
      description: 'My own skill',
      source: null,
      folder: '~/.agents/skills/mine',
      agents: ['Warp'],
      commit: null,
      author: null,
      version: null,
      url: null,
      commitUrl: null,
    },
  ],
  clashes: [{ name: 'review', wantedBy: ['Frontend'] }],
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

    await screen.findByRole('table')
    expect(
      within(row('hello')).getByText('Installed for Frontend'),
    ).toBeVisible()
    expect(
      within(row('hello')).getByRole('button', { name: 'Remove hello' }),
    ).toBeDisabled()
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

    await userEvent.click(screen.getByRole('button', { name: 'Agents' }))
    expect(await screen.findByText('Read by Warp')).toBeVisible()
    expect(screen.getByText('Found ~/.claude')).toBeVisible()
    expect(
      screen.getByRole('switch', { name: 'Install skills for Claude Code' }),
    ).toBeChecked()
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByRole('tab', { name: /Other/ }))
    expect(await screen.findByText('My own skill')).toBeVisible()
    expect(screen.getByText('1 skill')).toBeVisible()
  })

  test('opens the tab of the URL', async () => {
    const { events, router } = await renderApp('/skills?tab=other')
    act(() => events.emit('skills', SKILLS))

    expect(await screen.findByText('My own skill')).toBeVisible()
    expect(screen.getByRole('tab', { name: /Other/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    await userEvent.click(screen.getByRole('tab', { name: /Catalog/ }))
    expect(router.state.location.search).toEqual({})
  })

  test('installs a skill through the agent, and Undo removes it', async () => {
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

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenLastCalledWith(
        '/api/skills/remove',
        expect.objectContaining({ body: JSON.stringify({ name: 'world' }) }),
      ),
    )
  })

  test('keeps the spinner until the row shows the new state', async () => {
    // The clock moves on its own too, for the findBy queries
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    stubFetch()
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    await screen.findByRole('table')

    await user.click(
      within(row('world')).getByRole('button', { name: 'Install world' }),
    )
    await screen.findByText('Installed world')

    expect(
      within(row('world')).getByRole('button', { name: 'Install world' }),
    ).toBeDisabled()

    act(() =>
      events.emit('skills', {
        ...SKILLS,
        skills: SKILLS.skills.map((one) =>
          one.name === 'world' ? { ...one, state: 'installed' } : one,
        ),
      }),
    )

    // The spinner's shortest time
    act(() => vi.advanceTimersByTime(500))

    expect(
      within(row('world')).getByRole('button', { name: 'Remove world' }),
    ).toBeEnabled()
  })

  test('removes a skill at once, and Undo installs it again', async () => {
    const fetch = vi.fn(async (url: string, _init: RequestInit) =>
      Response.json(
        url.endsWith('/remove')
          ? { ok: true, message: 'Removed pdf' }
          : { ok: true, message: 'Installed pdf' },
      ),
    )
    vi.stubGlobal('fetch', fetch)
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    await screen.findByRole('table')

    await userEvent.click(
      within(row('pdf')).getByRole('button', { name: 'Remove pdf' }),
    )

    expect(await screen.findByText('Removed pdf')).toBeVisible()
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      name: 'pdf',
    })

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(await screen.findByText('Installed pdf')).toBeVisible()
    expect(fetch.mock.calls[1]![0]).toBe('/api/skills/install')
    expect(JSON.parse(fetch.mock.calls[1]![1].body as string)).toEqual({
      name: 'pdf',
      source: 'acme',
      repository: 'anthropics/skills',
    })
  })

  test('offers no undo when the remove fails', async () => {
    stubFetch({
      ok: false,
      error: { code: 'BUSY', message: 'Another skills change runs' },
    } as never)
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    await screen.findByRole('table')

    await userEvent.click(
      within(row('pdf')).getByRole('button', { name: 'Remove pdf' }),
    )

    expect(await screen.findByText('Another skills change runs')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  test('searches by name and description', async () => {
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))

    await userEvent.type(
      await screen.findByRole('searchbox', { name: 'Search skills' }),
      'wor',
    )

    expect(row('world')).toBeVisible()
    expect(
      within(screen.getByRole('table')).queryByText('hello', { exact: true }),
    ).toBeNull()
  })

  test('shows the details of a skill, with its action', async () => {
    const fetch = stubFetch({ ok: true, message: 'Installed world' })
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    await screen.findByRole('table')

    await userEvent.click(
      within(row('hello')).getByRole('button', { name: 'hello' }),
    )

    const sheet = await screen.findByRole('dialog', { name: 'hello' })
    expect(within(sheet).getByText('Does hello')).toBeVisible()
    expect(within(sheet).getByText('Installed for Frontend')).toBeVisible()
    expect(within(sheet).getByText('~/.agents/skills/hello')).toBeVisible()
    expect(within(sheet).getByText('Claude Code')).toBeVisible()
    expect(within(sheet).getByText('Edited on this computer')).toBeVisible()
    expect(within(sheet).getByText('1.2.0')).toBeVisible()
    expect(within(sheet).getByText('Acme')).toBeVisible()
    expect(
      within(sheet).getByRole('link', { name: 'e548dcc' }),
    ).toHaveAttribute(
      'href',
      'https://github.com/acme/ai-skills/commit/e548dcc7cdb30a5b8077929c939914215573391e',
    )
    expect(
      within(sheet).getByRole('link', { name: 'View on GitHub' }),
    ).toHaveAttribute(
      'href',
      'https://github.com/acme/ai-skills/tree/HEAD/hello',
    )
    // For your tools: Remove is there, but off
    expect(
      within(sheet).getByRole('button', { name: 'Remove hello' }),
    ).toBeDisabled()

    await userEvent.keyboard('{Escape}')
    await userEvent.click(
      within(row('world')).getByRole('button', { name: 'world' }),
    )
    const other = await screen.findByRole('dialog', { name: 'world' })
    expect(within(other).getByText('Not installed')).toBeVisible()

    await userEvent.click(
      within(other).getByRole('button', { name: 'Install world' }),
    )

    expect(fetch).toHaveBeenCalledWith(
      '/api/skills/install',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  test('shows the details of a skill made outside local-env', async () => {
    const { events } = await renderApp('/skills?tab=other')
    act(() => events.emit('skills', SKILLS))

    await userEvent.click(
      await screen.findByRole('button', { name: 'Details of mine' }),
    )

    const sheet = await screen.findByRole('dialog', { name: 'mine' })
    expect(within(sheet).getByText('Unknown')).toBeVisible()
    expect(within(sheet).getByText('~/.agents/skills/mine')).toBeVisible()
    expect(
      within(sheet).queryByRole('button', { name: /Install|Remove/ }),
    ).toBeNull()
  })

  test('clears the filters at once', async () => {
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    const search = await screen.findByRole('searchbox', {
      name: 'Search skills',
    })
    await userEvent.type(search, 'wor')

    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }))

    expect(search).toHaveValue('')
    expect(row('hello')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
  })

  test('turns an agent off on Save', async () => {
    const fetch = stubFetch({ ok: true, message: 'Claude Code turned off' })
    const { events, router } = await renderApp('/skills?agents=open')
    act(() => events.emit('skills', SKILLS))

    await userEvent.click(
      await screen.findByRole('switch', {
        name: 'Install skills for Claude Code',
      }),
    )

    expect(screen.getByText('Off when you save')).toBeVisible()
    expect(fetch).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(fetch).toHaveBeenCalledWith('/api/skills/agent', expect.anything())
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      agent: 'claude-code',
      on: false,
    })
    expect(await screen.findByText('Claude Code turned off')).toBeVisible()
    await waitFor(() => expect(router.state.location.search).toEqual({}))
  })

  test('drops the changes on Cancel', async () => {
    const fetch = stubFetch()
    const { events } = await renderApp('/skills?agents=open')
    act(() => events.emit('skills', SKILLS))

    const toggle = await screen.findByRole('switch', {
      name: 'Install skills for Claude Code',
    })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await userEvent.click(toggle)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Agents' }))

    expect(
      await screen.findByRole('switch', {
        name: 'Install skills for Claude Code',
      }),
    ).toBeChecked()
    expect(fetch).not.toHaveBeenCalled()
  })

  test('shows the missing links on the agents button', async () => {
    const { events } = await renderApp('/skills')
    act(() =>
      events.emit('skills', {
        ...SKILLS,
        agents: {
          shared: [],
          linked: [{ ...SKILLS.agents.linked[0]!, links: 0, missing: 2 }],
        },
      } as SkillsState),
    )

    const button = await screen.findByRole('button', {
      name: 'Agents, 2 links missing',
    })
    expect(button).toHaveTextContent('For 1 agent')
    expect(button).toHaveTextContent('2 missing')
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
      screen.getByText('The skill review of your tools is not installed'),
    ).toBeVisible()
  })
})
