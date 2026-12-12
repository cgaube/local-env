import { act, screen, within } from '@testing-library/react'
import { buildRole, buildTools } from '#ui-tests/support/factories.ts'
import { renderApp } from '#ui-tests/support/render-app.tsx'

const backend = buildRole({
  name: 'backend',
  isProfile: true,
  tags: ['profile'],
})

describe('Sidebar profile', () => {
  test('leaves the logo to the overview', async () => {
    await renderApp('/tools')

    expect(screen.getByRole('link', { name: /^local-env/ })).toHaveAttribute(
      'href',
      '/',
    )
  })

  test('has no profile item without profiles in the sources', async () => {
    const { events } = await renderApp('/')

    act(() => events.emit('tools', buildTools({ roles: [buildRole()] })))

    expect(
      screen.queryByRole('link', { name: /^Profile:/ }),
    ).not.toBeInTheDocument()
  })

  test('names a profile of a collection by its label', async () => {
    const { events } = await renderApp('/')
    const profile = buildRole({
      name: 'cgaube.profiles.backend',
      collection: 'cgaube.profiles',
      label: 'Backend',
      isProfile: true,
    })

    act(() =>
      events.emit(
        'tools',
        buildTools({
          roles: [profile],
          profile: 'acme/cgaube.profiles.backend',
        }),
      ),
    )

    const item = screen.getByRole('link', { name: 'Profile: Backend' })
    expect(item).toHaveTextContent('Backend')
    expect(item).not.toHaveTextContent('cgaube.profiles.backend')
  })

  test('is the way to the Profiles page, and shows it is open', async () => {
    const { events } = await renderApp('/profiles')

    act(() =>
      events.emit(
        'tools',
        buildTools({ roles: [buildRole(), backend], profile: 'acme/backend' }),
      ),
    )

    // Not in the list of pages too (the breadcrumb names the page)
    const pages = screen
      .getByText('Dashboard')
      .closest('[data-sidebar="group"]') as HTMLElement
    expect(within(pages).queryByRole('link', { name: 'Profiles' })).toBeNull()
    expect(within(pages).getByRole('link', { name: 'Tools' })).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Profile: backend' }),
    ).toHaveAttribute('data-active')
  })

  test('shows the profile above the pages, linked to the Profiles page', async () => {
    const { events } = await renderApp('/')

    act(() =>
      events.emit(
        'tools',
        buildTools({ roles: [buildRole(), backend], profile: 'acme/backend' }),
      ),
    )

    const item = screen.getByRole('link', { name: 'Profile: backend' })
    expect(item).toHaveAttribute('href', '/profiles')
    expect(item).toHaveTextContent('backend')
    // The logo's link stays the logo's
    expect(screen.getByRole('link', { name: /^local-env/ })).toHaveAttribute(
      'href',
      '/',
    )
  })

  test('says when no profile is picked', async () => {
    const { events } = await renderApp('/')

    act(() => events.emit('tools', buildTools({ roles: [backend] })))

    expect(
      screen.getByRole('link', { name: 'Profile: none' }),
    ).toBeInTheDocument()
  })
})
