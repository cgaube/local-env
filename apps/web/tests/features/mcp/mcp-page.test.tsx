import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import type { McpState } from '#services/dashboard/agent-protocol.ts'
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

const stubFetch = (result = { ok: true, message: 'Picked files' }) => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json(result),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

type Report = Extract<McpState, { available: true }>

const server = (
  name: string,
  overrides: Partial<Report['servers'][0]> = {},
): Report['servers'][0] => ({
  name,
  description: `Does ${name}`,
  source: 'acme',
  kind: 'remote',
  target: `https://${name}.example.com/mcp`,
  login: null,
  state: 'available',
  reason: null,
  picked: false,
  wantedBy: [],
  agents: [],
  installedAt: null,
  ...overrides,
})

const MCP: McpState = {
  available: true,
  agents: [
    {
      id: 'claude-code',
      name: 'Claude Code',
      on: true,
      written: 1,
      missing: 0,
      reload: false,
    },
    {
      id: 'fx',
      name: 'fx',
      on: true,
      written: 1,
      missing: 0,
      reload: true,
    },
  ],
  servers: [
    server('docs', {
      state: 'installed',
      wantedBy: ['Frontend'],
      agents: ['Claude Code', 'fx'],
      installedAt: '2026-12-09T10:00:00.000Z',
      login: 'oauth',
    }),
    server('files', { kind: 'local', target: 'npx -y @acme/files-mcp@1.0.0' }),
    server('private', {
      state: 'skipped',
      reason: 'GITHUB_TOKEN: not logged in',
    }),
    server('old', { state: 'installed', agents: ['Claude Code'] }),
  ],
  waiting: 0,
  unknown: [{ name: 'ghost', wantedBy: ['Frontend'] }],
}

// The catalog's row of a server, by the name in its first cell
const row = (name: string) =>
  within(screen.getByRole('table'))
    .getByText(name, { exact: true })
    .closest('tr') as HTMLElement

describe('MCP page', () => {
  test('lists the servers of the manifests with their status', async () => {
    const { events } = await renderApp('/mcp')
    act(() => events.emit('mcp', MCP))

    expect(await screen.findByRole('table')).toBeVisible()
    expect(within(row('docs')).getByText('Installed')).toBeVisible()
    expect(within(row('docs')).getByText('Remote')).toBeVisible()
    expect(
      within(row('docs')).getByText('In the Frontend profile'),
    ).toBeVisible()
    expect(within(row('files')).getByText('Local')).toBeVisible()
    expect(within(row('files')).getByText('Available')).toBeVisible()
    expect(within(row('private')).getByText('Not installed')).toBeVisible()
    expect(within(row('old')).getByText('To remove')).toBeVisible()
    expect(screen.getByText('ghost is not offered')).toBeVisible()
    expect(screen.getByText('private is not installed')).toBeVisible()
  })

  test('picks a server, and keeps your profile servers on', async () => {
    const fetch = stubFetch()
    const { events } = await renderApp('/mcp')
    act(() => events.emit('mcp', MCP))
    await screen.findByRole('table')

    expect(
      within(row('docs')).getByRole('switch', { name: 'Install docs' }),
    ).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(
      within(row('files')).getByRole('switch', { name: 'Install files' }),
    )

    expect(fetch).toHaveBeenCalledWith('/api/mcp/pick', expect.anything())
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      name: 'files',
      source: 'acme',
      on: true,
    })
    expect(
      within(row('files')).getByRole('switch', { name: 'Install files' }),
    ).toBeChecked()
  })

  test('shows the error of a failed pick', async () => {
    stubFetch({
      ok: false,
      error: { code: 'ERROR', message: 'Another run is changing the servers' },
    } as never)
    const { events } = await renderApp('/mcp')
    act(() => events.emit('mcp', MCP))
    await screen.findByRole('table')

    await userEvent.click(
      within(row('files')).getByRole('switch', { name: 'Install files' }),
    )

    expect(
      await screen.findByText('Another run is changing the servers'),
    ).toBeVisible()
  })

  test('searches and filters by status', async () => {
    const { events } = await renderApp('/mcp')
    act(() => events.emit('mcp', MCP))
    await screen.findByRole('table')

    await userEvent.type(screen.getByLabelText('Search MCP servers'), 'files')

    expect(row('files')).toBeVisible()
    expect(within(screen.getByRole('table')).queryByText('docs')).toBeNull()
  })

  test('opens the details of a server, with the sign-in note', async () => {
    const { events } = await renderApp('/mcp')
    act(() => events.emit('mcp', MCP))
    await screen.findByRole('table')

    await userEvent.click(
      within(row('docs')).getByRole('button', { name: 'Details of docs' }),
    )

    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText('Sign in from your agent')).toBeVisible()
    expect(
      within(sheet).getByText('https://docs.example.com/mcp'),
    ).toBeVisible()
    expect(within(sheet).getByText('Claude Code')).toBeVisible()
  })

  test('turns an agent off on Save', async () => {
    const fetch = stubFetch({ ok: true, message: 'Claude Code turned off' })
    const { events, router } = await renderApp('/mcp?agents=open')
    act(() => events.emit('mcp', MCP))

    await userEvent.click(
      await screen.findByRole('switch', {
        name: 'Write MCP servers for Claude Code',
      }),
    )

    expect(
      screen.getByText('Off when you save: its servers are removed'),
    ).toBeVisible()
    expect(fetch).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(fetch).toHaveBeenCalledWith('/api/mcp/agent', expect.anything())
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      agent: 'claude-code',
      on: false,
    })
    expect(await screen.findByText('Claude Code turned off')).toBeVisible()
    await waitFor(() => expect(router.state.location.search).toEqual({}))
  })

  test('says which agents need a reload, and drops the changes on Cancel', async () => {
    const fetch = stubFetch()
    const { events } = await renderApp('/mcp?agents=open')
    act(() => events.emit('mcp', MCP))

    expect(
      await screen.findByText('Reload it, or restart it, to see a change'),
    ).toBeVisible()
    const toggle = screen.getByRole('switch', {
      name: 'Write MCP servers for Claude Code',
    })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await userEvent.click(toggle)
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Configure agents' }),
    )

    expect(
      await screen.findByRole('switch', {
        name: 'Write MCP servers for Claude Code',
      }),
    ).toBeChecked()
    expect(fetch).not.toHaveBeenCalled()
  })

  test('shows the servers that wait on the agents button', async () => {
    const { events } = await renderApp('/mcp')
    act(() =>
      events.emit('mcp', {
        ...MCP,
        agents: [{ ...(MCP as Report).agents[0]!, missing: 2 }],
      } as McpState),
    )

    const button = await screen.findByRole('button', {
      name: 'Configure agents, 2 servers to write',
    })
    expect(button).toHaveTextContent('2 waiting')
  })

  test('says that servers wait when no agent is on the Mac yet', async () => {
    const { events } = await renderApp('/mcp')
    act(() =>
      events.emit('mcp', { ...MCP, agents: [], waiting: 2 } as McpState),
    )

    expect(await screen.findByText('No agent found yet')).toBeVisible()
    expect(screen.getByText(/2 servers wait for an agent/)).toBeVisible()
  })

  test('says to start the agent when it is not running', async () => {
    const { events } = await renderApp('/mcp')
    act(() => events.emit('mcp', { available: false }))

    expect(
      await screen.findByText('The dashboard agent is not running'),
    ).toBeVisible()
  })
})

describe('Overview, MCP', () => {
  test('lists the servers that need you', async () => {
    const { events } = await renderApp('/')
    act(() => events.emit('mcp', MCP))

    expect(
      await screen.findByText('The MCP server private is not installed'),
    ).toBeVisible()
    expect(
      screen.getByText('The MCP server ghost of your profile is not offered'),
    ).toBeVisible()
  })
})
