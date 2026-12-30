import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  buildCatalogTemplate,
  buildRoute,
} from '#ui-tests/support/factories.ts'
import { FakeWebSocket } from '#ui-tests/support/fake-web-socket.ts'
import { renderApp } from '#ui-tests/support/render-app.tsx'

// xterm needs a canvas: the terminal isn't what these tests look at
vi.mock('#ui/features/terminal/xterm-view/xterm-view.tsx', () => ({
  default: function FakeXterm() {
    return null
  },
}))

beforeEach(() => {
  FakeWebSocket.sockets = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
})
afterEach(() => vi.unstubAllGlobals())

const available = { available: true, version: '0.5.0', run: null }

const mail = buildCatalogTemplate({
  variables: [{ key: 'ADMIN_PASSWORD', help: 'a password for the web UI' }],
  secrets: ['SMTP_PASSWORD'],
  unmasked: ['SMTP_PASSWORD'],
  registries: ['ghcr.io'],
})
const wiki = buildCatalogTemplate({
  id: 'team/wiki',
  source: 'team',
  folder: 'wiki',
  title: 'Wiki',
  description: 'Notes of the team.',
  categories: ['docs'],
  name: 'wiki',
  hosts: ['wiki'],
})

const wikiRoute = buildRoute({
  hosts: ['wiki.dev.test'],
  url: 'https://wiki.dev.test',
  container: 'wiki',
  stack: 'wiki',
})
const running = (name: string) => ({ name, status: 'running' })

const row = (title: string) =>
  screen.getByRole('button', { name: title }).closest('tr')!

// Opens the details pane of a template, and returns it
const open = async (
  user: ReturnType<typeof userEvent.setup>,
  title: string,
) => {
  await user.click(await screen.findByRole('button', { name: title }))
  return screen.findByRole('dialog', { name: new RegExp(title) })
}

describe('Apps page', () => {
  test('updates the apps in the terminal', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('templates', [mail])
      events.emit('agent', available)
    })

    await user.click(await screen.findByRole('button', { name: 'Update apps' }))

    const sheet = await screen.findByRole('dialog', { name: /Terminal/ })
    const socket = FakeWebSocket.last()
    act(() => {
      socket.accept()
      socket.receive({ type: 'state', run: null, replay: true })
    })
    expect(socket.sent).toContainEqual(
      expect.objectContaining({ type: 'start', command: 'apps' }),
    )
    act(() => {
      socket.receive({
        type: 'state',
        run: {
          command: 'apps',
          template: null,
          status: 'running',
          exitCode: null,
          startedAt: '2026-01-01T00:00:00.000Z',
        },
        replay: false,
      })
    })
    expect(
      await within(sheet).findByText('local-env apps update'),
    ).toBeVisible()
  })

  test('hides Manage when the dashboard server sends no environment id', async () => {
    const { events } = await renderApp('/apps')
    act(() => {
      // An older dashboard server: the stacks without `environmentId`
      events.emit('stacks', { available: true, stacks: [running('wiki')] })
      events.emit('templates', [mail, wiki])
      events.emit('routes', [wikiRoute])
    })

    await screen.findByRole('button', { name: 'Wiki' })
    expect(
      within(row('Wiki')).queryByRole('link', { name: 'Manage' }),
    ).not.toBeInTheDocument()
  })

  test('lists the templates with their status, and opens their details', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('stacks', {
        available: true,
        environmentId: 1,
        stacks: [running('wiki')],
      })
      events.emit('templates', [mail, wiki])
      events.emit('routes', [wikiRoute])
      events.emit('agent', available)
    })

    expect(await screen.findByText('2 apps')).toBeVisible()
    expect(within(row('Wiki')).getByText('team')).toBeInTheDocument()
    expect(within(row('Wiki')).getByText('docs')).toBeInTheDocument()
    expect(within(row('Wiki')).getByText('Running')).toBeInTheDocument()
    expect(within(row('Mailpit')).getByText('Not deployed')).toBeVisible()

    // The row links to its stack in Dockhand: Mailpit, not deployed, has Deploy
    expect(
      within(row('Wiki')).getByRole('link', { name: 'Manage' }),
    ).toHaveAttribute(
      'href',
      'https://docker.dev.test/stacks?search=wiki&expand=wiki&env=1',
    )
    expect(
      within(row('Mailpit')).queryByRole('link', { name: 'Manage' }),
    ).not.toBeInTheDocument()

    const mailPane = await open(user, 'Mailpit')
    expect(
      within(mailPane).getByText('Asks for ADMIN_PASSWORD'),
    ).toBeInTheDocument()
    expect(
      within(mailPane).getByText('From your vault: SMTP_PASSWORD'),
    ).toBeInTheDocument()
    expect(
      within(mailPane).getByText('Private images: your ghcr.io login'),
    ).toBeInTheDocument()
    // The template's fix: the list form, or the secret's own name
    expect(
      within(mailPane).getByText('Shown in clear in Dockhand: SMTP_PASSWORD'),
    ).toBeInTheDocument()
    expect(
      within(mailPane).getByRole('button', { name: 'Deploy' }),
    ).toBeEnabled()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const wikiPane = await open(user, 'Wiki')
    // The template's id, in the details
    expect(within(wikiPane).getByText('team/wiki')).toBeInTheDocument()
    // Where the app is, from its route
    expect(
      within(wikiPane).getByRole('link', { name: 'wiki.dev.test' }),
    ).toHaveAttribute('href', 'https://wiki.dev.test')
    expect(
      within(wikiPane).getByRole('link', { name: 'Manage in Dockhand' }),
    ).toHaveAttribute(
      'href',
      'https://docker.dev.test/stacks?search=wiki&expand=wiki&env=1',
    )
    expect(
      within(wikiPane).queryByRole('button', { name: 'Deploy' }),
    ).not.toBeInTheDocument()
  })

  test('filters the templates by text, source and status, with chips', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('stacks', {
        available: true,
        environmentId: 1,
        stacks: [running('wiki')],
      })
      events.emit('templates', [mail, wiki])
      events.emit('routes', [wikiRoute])
    })

    await user.type(
      await screen.findByRole('searchbox', { name: 'Filter apps' }),
      'docs',
    )
    expect(await screen.findByRole('button', { name: 'Wiki' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Mailpit' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('1 of 2 apps')).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Remove Search: docs' }),
    )

    // Each value counts the templates the other filters keep
    await user.click(screen.getByRole('button', { name: 'Source' }))
    expect(
      within(screen.getByRole('option', { name: /^acme/ })).getByText('1'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: /^acme/ }))
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: 'Mailpit' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Wiki' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    await user.click(screen.getByRole('button', { name: 'Status' }))
    await user.click(screen.getByRole('option', { name: /^Running/ }))
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: 'Wiki' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Mailpit' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove Status: Running' }),
    ).toBeInTheDocument()
  })

  test('sorts the templates by name, ascending first, and flips on the header', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => events.emit('templates', [wiki, mail]))

    const titles = () =>
      screen
        .getAllByRole('button', { name: /^(Mailpit|Wiki)$/ })
        .map((button) => button.textContent)
    await screen.findByRole('button', { name: 'Wiki' })
    expect(titles()).toEqual(['Mailpit', 'Wiki'])
    await user.click(screen.getByRole('button', { name: 'Template' }))
    expect(titles()).toEqual(['Wiki', 'Mailpit'])
  })

  test('pages the cards', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() =>
      events.emit(
        'templates',
        Array.from({ length: 51 }, (_, index) =>
          buildCatalogTemplate({
            id: `acme/app-${index + 1}`,
            folder: `app-${index + 1}`,
            name: `app-${index + 1}`,
            title: `App ${String(index + 1).padStart(2, '0')}`,
          }),
        ),
      ),
    )

    const cards = () =>
      within(screen.getByRole('table', { name: 'Apps' })).getAllByRole(
        'button',
        { name: /^App \d+$/ },
      )
    expect(await screen.findByText('Page 1 of 2')).toBeVisible()
    expect(cards()).toHaveLength(50)
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(cards()).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'App 51' })).toBeVisible()
  })

  test('deploys a template in the terminal, through the agent', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('templates', [mail])
      events.emit('agent', available)
    })

    await user.click(
      within(await open(user, 'Mailpit')).getByRole('button', {
        name: 'Deploy',
      }),
    )

    const sheet = await screen.findByRole('dialog', { name: /Terminal/ })
    const socket = FakeWebSocket.last()
    act(() => {
      socket.accept()
      socket.receive({ type: 'state', run: null, replay: true })
    })
    expect(socket.sent).toContainEqual(
      expect.objectContaining({
        type: 'start',
        command: 'deploy',
        template: 'acme/mail',
      }),
    )
    act(() =>
      socket.receive({
        type: 'state',
        run: {
          command: 'deploy',
          template: 'acme/mail',
          status: 'running',
          exitCode: null,
          startedAt: '2026-11-10T10:00:00Z',
        },
        replay: false,
      }),
    )
    // What runs, to run it in a terminal instead
    expect(
      within(sheet).getByText('local-env deploy acme/mail'),
    ).toBeInTheDocument()
  })

  test('says to start the agent in place of the page when it is not running', async () => {
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('templates', [mail])
      events.emit('agent', { available: false, version: null, run: null })
    })

    expect(
      screen.getByRole('heading', {
        name: 'The dashboard agent is not running.',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Mailpit')).not.toBeInTheDocument()
  })

  test('says when the sources have no templates', async () => {
    const { events } = await renderApp('/apps')
    act(() => events.emit('templates', []))

    expect(await screen.findByText('No apps yet')).toBeVisible()
  })

  test('says a deployed template is stopped while the proxy has no route to it', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('stacks', {
        available: true,
        environmentId: 1,
        stacks: [running('wiki')],
      })
      events.emit('templates', [wiki])
      events.emit('routes', [])
    })

    await screen.findByRole('button', { name: 'Wiki' })
    expect(within(row('Wiki')).getByText('Stopped')).toBeInTheDocument()
    const wikiCard = await open(user, 'Wiki')
    expect(
      within(wikiCard).queryByRole('link', { name: 'wiki.dev.test' }),
    ).not.toBeInTheDocument()
    expect(
      within(wikiCard).getByRole('link', { name: 'Manage in Dockhand' }),
    ).toBeInTheDocument()
  })

  test("takes Dockhand's state for a template without an address", async () => {
    const worker = buildCatalogTemplate({
      id: 'acme/worker',
      folder: 'worker',
      title: 'Worker',
      name: 'worker',
      hosts: [],
    })
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('stacks', {
        available: true,
        environmentId: 1,
        stacks: [running('worker'), { name: 'wiki', status: 'stopped' }],
      })
      events.emit('templates', [worker, { ...wiki, hosts: [] }])
      events.emit('routes', [])
    })

    expect(
      within(
        (await screen.findByRole('button', { name: 'Worker' })).closest('tr')!,
      ).getByText('Running'),
    ).toBeInTheDocument()
    expect(within(row('Wiki')).getByText('Stopped')).toBeInTheDocument()
  })

  test('links every host of a running stack: each service, each host of a VIRTUAL_HOST', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('stacks', {
        available: true,
        environmentId: 1,
        stacks: [running('wiki')],
      })
      events.emit('templates', [wiki])
      events.emit('routes', [
        buildRoute({
          hosts: ['wiki.dev.test', 'docs.dev.test'],
          url: 'https://wiki.dev.test',
          container: 'wiki',
          stack: 'wiki',
        }),
        buildRoute({
          hosts: ['wiki-admin.dev.test'],
          url: 'https://wiki-admin.dev.test',
          container: 'wiki-admin',
          stack: 'wiki',
        }),
      ])
      events.emit('agent', available)
    })

    const wikiCard = await open(user, 'Wiki')
    for (const host of [
      'wiki.dev.test',
      'docs.dev.test',
      'wiki-admin.dev.test',
    ]) {
      expect(
        within(wikiCard).getByRole('link', { name: host }),
      ).toHaveAttribute('href', `https://${host}`)
    }
  })

  test('follows Dockhand: a stack removed there makes its template deployable again', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/apps')
    act(() => {
      events.emit('stacks', {
        available: true,
        environmentId: 1,
        stacks: [running('wiki')],
      })
      events.emit('templates', [wiki])
      events.emit('routes', [wikiRoute])
      events.emit('agent', available)
    })
    await screen.findByRole('button', { name: 'Wiki' })
    expect(within(row('Wiki')).getByText('Running')).toBeInTheDocument()

    act(() => {
      events.emit('stacks', { available: true, environmentId: 1, stacks: [] })
      events.emit('routes', [])
    })

    expect(within(row('Wiki')).queryByText('Running')).not.toBeInTheDocument()
    expect(
      within(await open(user, 'Wiki')).getByRole('button', { name: 'Deploy' }),
    ).toBeEnabled()
  })
})
