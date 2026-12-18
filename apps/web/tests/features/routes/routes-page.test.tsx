import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '#ui-tests/support/render-app.tsx'
import { buildRoute } from '#ui-tests/support/factories.ts'

describe('Routes page', () => {
  test('lists containers and servers of the Mac, with where each one runs', async () => {
    const { events } = await renderApp('/routes')
    act(() => {
      events.emit('routes', [
        buildRoute(),
        buildRoute({
          hosts: ['docker.dev.test'],
          url: 'https://docker.dev.test',
          container: 'local-env-dockhand',
          stack: 'local-env',
        }),
      ])
      events.emit('hostRoutes', {
        available: true,
        routes: [{ host: 'app.dev.test', port: 5173, folder: '~/code/my-app' }],
      })
    })

    const table = await screen.findByRole('table')
    expect(
      within(table).getByRole('link', { name: 'https://mail.dev.test' }),
    ).toBeInTheDocument()
    expect(within(table).getByLabelText('Container')).toBeInTheDocument()
    expect(
      within(table).getByRole('link', { name: 'https://app.dev.test' }),
    ).toBeInTheDocument()
    expect(within(table).getByLabelText('Your Mac')).toBeInTheDocument()
    expect(within(table).getByText('~/code/my-app')).toBeInTheDocument()
    expect(within(table).getByText('5173')).toBeInTheDocument()
    // local-env's own services are on the Overview
    expect(
      within(table).queryByRole('link', { name: 'https://docker.dev.test' }),
    ).not.toBeInTheDocument()
  })

  test('says so when the agent is stopped, and still lists the containers', async () => {
    const { events } = await renderApp('/routes')
    act(() => {
      events.emit('routes', [buildRoute()])
      events.emit('hostRoutes', { available: false })
    })

    expect(
      await screen.findByRole('link', { name: 'https://mail.dev.test' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/while the dashboard agent runs/)).toBeVisible()
  })

  test('shows an empty state without routes', async () => {
    const { events } = await renderApp('/routes')
    act(() => {
      events.emit('routes', [])
      events.emit('hostRoutes', { available: true, routes: [] })
    })

    expect(await screen.findByText('No routes yet')).toBeVisible()
  })

  test('searches, and filters by Docker or your Mac', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/routes')
    act(() => {
      events.emit('routes', [buildRoute()])
      events.emit('hostRoutes', {
        available: true,
        routes: [{ host: 'app.dev.test', port: 5173, folder: '~/code/my-app' }],
      })
    })
    await screen.findByRole('table', { name: 'Routes' })

    await user.click(screen.getByRole('button', { name: 'Where' }))
    await user.click(await screen.findByRole('option', { name: /Mac/ }))
    expect(
      screen.getByRole('link', { name: 'https://app.dev.test' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('link', { name: 'https://mail.dev.test' }),
    ).not.toBeInTheDocument()

    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: /clear/i }))
    await user.type(screen.getByLabelText('Filter routes'), 'mailpit')
    expect(
      await screen.findByRole('link', { name: 'https://mail.dev.test' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('link', { name: 'https://app.dev.test' }),
    ).not.toBeInTheDocument()
  })

  test('opens how to add a route, for a container and for the Mac', async () => {
    const user = userEvent.setup()
    const { events } = await renderApp('/routes')
    act(() => events.emit('routes', []))

    await user.click(
      await screen.findByRole('button', { name: /add a route/i }),
    )
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByRole('heading', { name: 'Docker Compose' }),
    ).toBeVisible()

    await user.click(within(dialog).getByRole('tab', { name: 'Your Mac' }))
    expect(
      within(dialog).getByText(/\(local-env proxy add myapp 3000 &\)/),
    ).toBeVisible()
    expect(
      within(dialog).getByRole('link', { name: 'Servers on your Mac' }),
    ).toHaveAttribute(
      'href',
      'https://cgaube.github.io/local-env/user-guide/servers-on-your-computer',
    )
  })
})
