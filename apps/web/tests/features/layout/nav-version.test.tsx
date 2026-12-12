import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SidebarProvider } from '#ui/components/ui/sidebar'
import { Toaster } from '#ui/components/ui/sonner'
import { ThemeProvider } from '#ui/features/theme/theme-provider'
import { NavUpdate } from '#ui/features/layout/nav-update'
import { NavVersion } from '#ui/features/layout/nav-version'
import { createLiveDataStore } from '#ui/features/live-data/live-data.ts'
import { LiveDataProvider } from '#ui/features/live-data/live-data-provider'
import { TerminalProvider } from '#ui/features/terminal/terminal-provider'
import { FakeEventSource } from '#ui-tests/support/fake-event-source.ts'

type Build = Parameters<typeof NavVersion>[0]['build']

// The sidebar's Update and version, the latest one already read (or not)
const renderVersion = (build: Build, latest: string | null | undefined) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  if (latest !== undefined) {
    queryClient.setQueryData(['latest-version'], latest)
  }
  // Whether the dashboard agent runs: the Update of the dialog
  const events = new FakeEventSource()
  const store = createLiveDataStore(() => events as unknown as EventSource)
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <LiveDataProvider store={store}>
          <TerminalProvider>
            <SidebarProvider>
              <NavUpdate build={build} />
              <NavVersion build={build} />
              <Toaster />
            </SidebarProvider>
          </TerminalProvider>
        </LiveDataProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  )
}

const release = { version: '0.2.0', kind: 'release', commit: null } as const

afterEach(() => vi.unstubAllGlobals())

describe('NavVersion', () => {
  test('shows the running and the latest version, and how to update', async () => {
    const user = userEvent.setup()
    renderVersion(release, '0.3.0')

    await user.click(screen.getByRole('button', { name: /v0\.2\.0/ }))
    expect(await screen.findByText('v0.3.0')).toBeInTheDocument()
    // Update is not in the menu: it is the button above
    expect(
      screen.queryByRole('menuitem', { name: /^Update/ }),
    ).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    const update = screen.getByRole('button', { name: 'Update to 0.3.0' })
    expect(within(update).getByText('local-env 0.3.0 is out')).toBeVisible()
    await user.click(update)

    const dialog = await screen.findByRole('dialog', {
      name: 'Update local-env',
    })
    expect(
      within(dialog).getByText('local-env 0.3.0 is out.', { exact: false }),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('local-env update')).toBeInTheDocument()
    // The dashboard agent isn't running: the command only
    expect(
      within(dialog).queryByRole('button', { name: 'Update' }),
    ).not.toBeInTheDocument()
  })

  test('says nothing about updates when this is the latest', async () => {
    const user = userEvent.setup()
    renderVersion(release, '0.2.0')

    await user.click(screen.getByRole('button', { name: /v0\.2\.0/ }))

    const menu = await screen.findByRole('menu')
    // Update is plain: it still updates the sources, services and skills
    expect(
      within(screen.getByRole('button', { name: 'Update' })).getByText(
        /Sources, services and skills|Run local-env start/,
      ),
    ).toBeInTheDocument()
    // Running and Latest
    expect(within(menu).getAllByText('v0.2.0')).toHaveLength(2)
  })

  test('checks again on request', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('class LocalEnv\n  version "0.4.0"\nend')),
    )
    renderVersion(release, null)

    await user.click(screen.getByRole('button', { name: /v0\.2\.0/ }))
    expect(await screen.findByText('Unknown')).toBeInTheDocument()
    await user.click(
      screen.getByRole('menuitem', { name: 'Check for updates' }),
    )

    // In a toast, and on the Update button above
    expect(
      await screen.findByText(/Click Update, just above/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Update to 0.4.0' }),
    ).toBeInTheDocument()
  })

  test('says in a toast when this is the latest', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('class LocalEnv\n  version "0.2.0"\nend')),
    )
    renderVersion(release, '0.2.0')

    await user.click(screen.getByRole('button', { name: /v0\.2\.0/ }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Check for updates' }),
    )

    expect(await screen.findByText("You're up to date")).toBeInTheDocument()
  })

  test('says when GitHub can not be reached', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 503 })),
    )
    renderVersion(release, '0.2.0')

    await user.click(screen.getByRole('button', { name: /v0\.2\.0/ }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Check for updates' }),
    )

    expect(await screen.findByText("Couldn't reach GitHub")).toBeInTheDocument()
  })

  test('marks a build of a checkout, with its commit in the menu, and no update', async () => {
    const user = userEvent.setup()
    renderVersion(
      { version: '0.1.1', kind: 'checkout', commit: 'abc1234-dirty' },
      '0.3.0',
    )

    expect(screen.getByText('Dev build')).toBeInTheDocument()
    // The commit is too long for the sidebar
    expect(screen.getByText('v0.1.1')).toBeInTheDocument()
    expect(screen.queryByText(/abc1234/)).not.toBeInTheDocument()
    // No release for a checkout: it updates with git
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /v0\.1\.1/ }))
    expect(await screen.findByText('abc1234-dirty')).toBeInTheDocument()
  })

  test('marks the dev server', () => {
    renderVersion({ version: '0.2.0', kind: 'dev-server', commit: null }, null)

    expect(screen.getByText('Dev server')).toBeInTheDocument()
  })
})
