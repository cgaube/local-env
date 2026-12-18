import { act, screen, within } from '@testing-library/react'
import { buildRole, buildTools } from '#ui-tests/support/factories.ts'
import { renderApp } from '#ui-tests/support/render-app.tsx'

const backend = buildRole({
  name: 'backend',
  isProfile: true,
  tags: ['profile'],
})

const profilesItem = () => screen.getByRole('link', { name: /^Profiles/ })

describe('Sidebar profiles item', () => {
  test('leaves the logo to the overview', async () => {
    await renderApp('/tools')

    expect(screen.getByRole('link', { name: /^local-env/ })).toHaveAttribute(
      'href',
      '/',
    )
  })

  test('is in the list of pages, which shows it is open', async () => {
    const { events } = await renderApp('/profiles')

    act(() => events.emit('tools', buildTools({ roles: [backend] })))

    const pages = screen
      .getByText('Your setup')
      .closest('[data-sidebar="group"]') as HTMLElement
    expect(
      within(pages).getByRole('link', { name: /^Profiles/ }),
    ).toHaveAttribute('data-active')
    expect(within(pages).getByRole('link', { name: 'Routes' })).toBeVisible()
  })

  test('shows the profile you picked beside it', async () => {
    const { events } = await renderApp('/')

    act(() =>
      events.emit(
        'tools',
        buildTools({ roles: [buildRole(), backend], profile: 'acme/backend' }),
      ),
    )

    const item = profilesItem()
    expect(item).toHaveAttribute('href', '/profiles')
    expect(item.parentElement).toHaveTextContent('backend')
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

    expect(profilesItem().parentElement).toHaveTextContent('Backend')
    expect(profilesItem().parentElement).not.toHaveTextContent(
      'cgaube.profiles.backend',
    )
  })

  test('says nothing when no profile is picked', async () => {
    const { events } = await renderApp('/')

    act(() => events.emit('tools', buildTools({ roles: [backend] })))

    expect(profilesItem().parentElement).toHaveTextContent(/^Profiles$/)
  })
})
