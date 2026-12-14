import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import type { SkillsState } from '#services/dashboard/agent-protocol.ts'
import { FakeWebSocket } from '#ui-tests/support/fake-web-socket.ts'
import { renderApp } from '#ui-tests/support/render-app.tsx'

// xterm needs a canvas: the terminal isn't what these tests look at
vi.mock('#ui/features/terminal/xterm-view/xterm-view.tsx', () => ({
  default: () => null,
}))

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
  picked: false,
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
      offer: null,
      commit: null,
      author: null,
      version: null,
      url: null,
      commitUrl: null,
    },
  ],
  clashes: [{ name: 'review', wantedBy: ['Frontend'] }],
  unknown: [{ name: 'ghost', wantedBy: ['Frontend'] }],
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
    // The status, then the profile under the name, as on the Tools page
    expect(within(row('hello')).getByText('Installed')).toBeVisible()
    expect(
      within(row('hello')).getByText('In the Frontend profile'),
    ).toBeVisible()
    // Your profile installs it: on, and it can't be unpicked
    const hello = within(row('hello')).getByRole('switch', {
      name: 'Install hello',
    })
    expect(hello).toBeChecked()
    expect(hello).toHaveAttribute('aria-disabled', 'true')
    expect(within(row('review')).getByText('Name taken')).toBeVisible()
    expect(
      within(row('review')).getByRole('switch', { name: 'Install review' }),
    ).toHaveAttribute('aria-disabled', 'true')
    // Installed, and neither picked nor in your profile: the next install
    // removes it
    expect(within(row('pdf')).getByText('To remove')).toBeVisible()
    expect(
      within(row('pdf')).getByRole('switch', { name: 'Install pdf' }),
    ).not.toBeChecked()
    expect(
      screen.getByText('anthropics/skills could not be fetched'),
    ).toBeVisible()
    expect(screen.getByText('No longer offered')).toBeVisible()

    await userEvent.click(
      screen.getByRole('button', { name: 'Configure agents' }),
    )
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

  test('picks a skill: the next install installs it', async () => {
    const fetch = stubFetch({
      ok: true,
      message: 'Picked world: the next install installs it',
    })
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    await screen.findByRole('table')

    const toggle = within(row('world')).getByRole('switch', {
      name: 'Install world',
    })
    await userEvent.click(toggle)

    expect(fetch).toHaveBeenCalledWith(
      '/api/skills/pick',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      name: 'world',
      source: 'acme',
      on: true,
    })
    // At once, before the new state comes
    expect(toggle).toBeChecked()

    act(() =>
      events.emit('skills', {
        ...SKILLS,
        skills: SKILLS.skills.map((one) =>
          one.name === 'world' ? { ...one, picked: true } : one,
        ),
      }),
    )
    expect(within(row('world')).getByText('To install')).toBeVisible()
  })

  test('unpicks a skill: the next install removes it', async () => {
    const fetch = stubFetch()
    const { events } = await renderApp('/skills')
    act(() =>
      events.emit('skills', {
        ...SKILLS,
        skills: SKILLS.skills.map((one) =>
          one.name === 'pdf' ? { ...one, picked: true } : one,
        ),
      }),
    )
    await screen.findByRole('table')
    expect(within(row('pdf')).getByText('Installed')).toBeVisible()

    await userEvent.click(
      within(row('pdf')).getByRole('switch', { name: 'Install pdf' }),
    )

    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      name: 'pdf',
      source: 'acme',
      on: false,
    })
  })

  test('turns the switch back when the pick fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('The dashboard agent is not running')
      }),
    )
    const { events } = await renderApp('/skills')
    act(() => events.emit('skills', SKILLS))
    await screen.findByRole('table')

    const toggle = within(row('world')).getByRole('switch', {
      name: 'Install world',
    })
    await userEvent.click(toggle)

    expect(
      await screen.findByText('The dashboard agent is not running'),
    ).toBeVisible()
    expect(toggle).not.toBeChecked()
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
    expect(within(sheet).getByText('Installed')).toBeVisible()
    expect(within(sheet).getByText('In the Frontend profile')).toBeVisible()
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
    // For your profile: picked, and it can't be unpicked
    expect(
      within(sheet).getByRole('switch', { name: 'Install hello' }),
    ).toHaveAttribute('aria-disabled', 'true')

    await userEvent.keyboard('{Escape}')
    await userEvent.click(
      within(row('world')).getByRole('button', { name: 'world' }),
    )
    const other = await screen.findByRole('dialog', { name: 'world' })
    expect(within(other).getByText('Not installed')).toBeVisible()

    await userEvent.click(
      within(other).getByRole('switch', { name: 'Install world' }),
    )

    expect(fetch).toHaveBeenCalledWith(
      '/api/skills/pick',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  test('asks before it picks a copy on your Mac, and leaves the update to you', async () => {
    const user = userEvent.setup()
    const fetch = stubFetch({ ok: true, message: 'Picked world' })
    const { events } = await renderApp('/skills')
    act(() =>
      events.emit('skills', {
        ...SKILLS,
        skills: SKILLS.skills.map((one) =>
          one.name === 'world' ? { ...one, state: 'unmanaged' } : one,
        ),
      } as SkillsState),
    )
    await screen.findByRole('table')

    expect(within(row('world')).getByText('On your Mac')).toBeVisible()
    await user.click(
      within(row('world')).getByRole('switch', { name: 'Adopt world' }),
    )

    const dialog = await screen.findByRole('dialog', { name: 'Adopt world' })
    expect(within(dialog).getByText('Your copy may be replaced')).toBeVisible()
    // The pick is what it asks for: the next update does the rest
    expect(
      within(dialog).getByText(/The next skills update does it/),
    ).toBeVisible()
    expect(fetch).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Adopt' }))

    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      name: 'world',
      source: 'acme',
      on: true,
    })
    expect(screen.queryByRole('dialog', { name: /Terminal/ })).toBeNull()
  })

  test('adopts a skill from a listed repository: picks it, then updates in the terminal', async () => {
    const user = userEvent.setup()
    FakeWebSocket.sockets = []
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const fetch = stubFetch({ ok: true, message: 'Picked kept' })
    const { events } = await renderApp('/skills?tab=other')
    act(() =>
      events.emit('skills', {
        ...SKILLS,
        others: [
          {
            ...SKILLS.others[0]!,
            name: 'kept',
            offer: { source: 'acme', repository: 'acme/ai-skills' },
          },
          SKILLS.others[0]!,
        ],
      } as SkillsState),
    )

    // Only the skill that a source lists has the button
    expect(
      await screen.findByRole('button', { name: 'Adopt kept' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Adopt mine' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Adopt kept' }))

    // It says first what the update does to a copy that differs
    const dialog = await screen.findByRole('dialog', { name: 'Adopt kept' })
    expect(within(dialog).getByText('Your copy may be replaced')).toBeVisible()
    expect(fetch).not.toHaveBeenCalled()
    await user.click(
      within(dialog).getByRole('button', { name: 'Adopt and update' }),
    )

    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      name: 'kept',
      source: 'acme',
      on: true,
    })
    await screen.findByRole('dialog', { name: /Terminal/ })
    const socket = FakeWebSocket.last()
    act(() => {
      socket.accept()
      socket.receive({ type: 'state', run: null, replay: true })
    })
    expect(socket.sent).toContainEqual(
      expect.objectContaining({ type: 'start', command: 'skills' }),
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
    expect(within(sheet).queryByRole('switch', { name: /Install/ })).toBeNull()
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
    await userEvent.click(
      screen.getByRole('button', { name: 'Configure agents' }),
    )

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
      name: 'Configure agents, 2 links missing',
    })
    expect(button).toHaveTextContent('Configure agents')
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
      screen.getByText('The skill review of your profile is not installed'),
    ).toBeVisible()
    expect(
      screen.getByText('The skill ghost of your profile is not offered'),
    ).toBeVisible()
  })
})
