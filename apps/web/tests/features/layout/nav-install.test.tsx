import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type {
  CatalogSkillRow,
  McpState,
  SkillsState,
} from '#services/dashboard/agent-protocol.ts'
import { buildRole, buildTools } from '#ui-tests/support/factories.ts'
import { FakeWebSocket } from '#ui-tests/support/fake-web-socket.ts'
import { renderApp } from '#ui-tests/support/render-app.tsx'

vi.mock('#ui/features/terminal/xterm-view/xterm-view.tsx', () => ({
  default: () => null,
}))

beforeEach(() => {
  FakeWebSocket.sockets = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
})
afterEach(() => vi.unstubAllGlobals())

const git = buildRole()
const node = buildRole({ name: 'node' })
const installedAt = '2026-11-01T10:00:00Z'
const available = { available: true, version: '0.5.0', run: null }

const skill = (
  name: string,
  overrides: Partial<CatalogSkillRow> = {},
): CatalogSkillRow => ({
  name,
  description: '',
  source: 'acme',
  repository: 'acme/ai-skills',
  state: 'available',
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

const skillsReport = (skills: CatalogSkillRow[]): SkillsState => ({
  available: true,
  agents: { shared: [], linked: [] },
  repositories: [],
  skills,
  noLongerOffered: [],
  others: [],
  clashes: [],
  unknown: [],
})

const mcpServer = (
  name: string,
  overrides: Partial<Extract<McpState, { available: true }>['servers'][0]> = {},
) => ({
  name,
  description: null,
  source: 'acme',
  kind: 'remote' as const,
  target: `https://${name}.example.com/mcp`,
  login: null,
  state: 'available' as const,
  reason: null,
  picked: false,
  wantedBy: [],
  agents: [],
  installedAt: null,
  ...overrides,
})

const mcpReport = (
  servers: ReturnType<typeof mcpServer>[],
): Extract<McpState, { available: true }> => ({
  available: true,
  agents: [],
  servers,
  waiting: 0,
  unknown: [],
})

// The command the page asked the agent to run
const started = () => {
  const socket = FakeWebSocket.last()
  act(() => {
    socket.accept()
    socket.receive({ type: 'state', run: null, replay: true })
  })
  return socket.sent
}

describe('Install, in the sidebar', () => {
  test('is on every page, and says when nothing waits', async () => {
    const { events } = await renderApp('/')
    act(() => {
      events.emit('tools', buildTools({ roles: [git] }))
      events.emit('agent', available)
    })

    const install = await screen.findByRole('button', { name: 'Install' })
    expect(within(install).getByText('Nothing to install')).toBeVisible()
  })

  test('counts the changes, and splits them by kind', async () => {
    const { events } = await renderApp('/tools')
    act(() => {
      events.emit(
        'tools',
        buildTools({
          roles: [git, node],
          picked: ['acme/node'],
          installed: { 'acme/git': { revision: git.revision, installedAt } },
        }),
      )
      events.emit('skills', skillsReport([skill('pdf', { picked: true })]))
      events.emit('agent', available)
    })

    const install = await screen.findByRole('button', {
      name: 'Install, 3 changes',
    })
    expect(
      within(install).getByText(
        '1 tool to install · 1 tool to forget · 1 skill to install',
      ),
    ).toBeVisible()
  })

  test('counts the profile alone as one, and not beside its tools', async () => {
    const { events } = await renderApp('/profiles')
    act(() => {
      events.emit(
        'tools',
        buildTools({
          roles: [
            git,
            node,
            buildRole({
              name: 'backend',
              label: 'Backend',
              isProfile: true,
              dependencies: ['git'],
            }),
          ],
          picked: ['acme/node'],
          profile: 'acme/backend',
        }),
      )
      events.emit('agent', available)
    })

    // git and node
    const install = await screen.findByRole('button', {
      name: 'Install, 2 changes',
    })
    expect(within(install).getByText('2 tools to install')).toBeVisible()
  })

  test('runs the install in the terminal at once', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/tools')
    act(() => {
      events.emit('tools', buildTools({ roles: [git], picked: ['acme/git'] }))
      events.emit('agent', available)
    })

    await user.click(
      await screen.findByRole('button', { name: 'Install, 1 change' }),
    )

    expect(
      await screen.findByRole('dialog', { name: /Terminal/ }),
    ).toBeInTheDocument()
    expect(started()).toContainEqual(
      expect.objectContaining({ type: 'start', command: 'install' }),
    )
  })

  test('updates only the skills when only skills wait: no playbook', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/skills')
    act(() => {
      events.emit('tools', buildTools({ roles: [git] }))
      events.emit(
        'skills',
        skillsReport([
          skill('pdf', { picked: true }),
          skill('old', { state: 'installed' }),
        ]),
      )
      events.emit('agent', available)
    })

    const install = await screen.findByRole('button', {
      name: 'Install, 2 changes',
    })
    expect(
      within(install).getByText('1 skill to install · 1 skill to remove'),
    ).toBeVisible()
    await user.click(install)

    expect(started()).toContainEqual(
      expect.objectContaining({ type: 'start', command: 'skills' }),
    )
  })

  test('updates only the MCP servers when only they wait: no playbook', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/mcp')
    act(() => {
      events.emit('tools', buildTools({ roles: [git] }))
      events.emit('mcp', mcpReport([mcpServer('docs', { picked: true })]))
      events.emit('agent', available)
    })

    const install = await screen.findByRole('button', {
      name: 'Install, 1 change',
    })
    expect(within(install).getByText('1 MCP server to install')).toBeVisible()
    await user.click(install)

    expect(started()).toContainEqual(
      expect.objectContaining({ type: 'start', command: 'mcp' }),
    )
  })

  test('runs the whole install when skills and MCP servers wait', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/mcp')
    act(() => {
      events.emit('tools', buildTools({ roles: [git] }))
      events.emit('skills', skillsReport([skill('pdf', { picked: true })]))
      events.emit('mcp', mcpReport([mcpServer('old', { state: 'installed' })]))
      events.emit('agent', available)
    })

    const install = await screen.findByRole('button', {
      name: 'Install, 2 changes',
    })
    expect(
      within(install).getByText('1 skill to install · 1 MCP server to remove'),
    ).toBeVisible()
    await user.click(install)

    expect(started()).toContainEqual(
      expect.objectContaining({ type: 'start', command: 'install' }),
    )
  })

  test('counts an agent that waits for servers', async () => {
    const { events } = await renderApp('/mcp')
    act(() => {
      events.emit('tools', buildTools({ roles: [git] }))
      events.emit('mcp', {
        ...mcpReport([
          mcpServer('docs', { state: 'installed', wantedBy: ['Dev'] }),
        ]),
        agents: [
          {
            id: 'cursor',
            name: 'Cursor',
            on: true,
            written: 0,
            missing: 1,
            reload: false,
          },
        ],
      } as McpState)
      events.emit('agent', available)
    })

    const install = await screen.findByRole('button', {
      name: 'Install, 1 change',
    })
    expect(within(install).getByText('1 agent to fill')).toBeVisible()
  })

  test('shows it is waiting for the count from a pick until the stream answers', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    )
    const { events } = await renderApp('/tools')
    act(() => {
      events.emit('tools', buildTools({ roles: [git, node] }))
      events.emit('agent', available)
    })
    const install = () => screen.getByRole('button', { name: /^Install/ })
    // Not a switch of the Tools page: the sidebar's button
    expect(install()).toHaveAttribute('aria-busy', 'false')

    await user.click(screen.getByRole('switch', { name: 'Install node' }))
    expect(install()).toHaveAttribute('aria-busy', 'true')

    act(() =>
      events.emit(
        'tools',
        buildTools({ roles: [git, node], picked: ['acme/node'] }),
      ),
    )
    expect(
      await screen.findByRole('button', { name: 'Install, 1 change' }),
    ).toHaveAttribute('aria-busy', 'false')
  })
})
