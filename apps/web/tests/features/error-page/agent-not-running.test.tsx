import { act, screen, within } from '@testing-library/react'
import { renderApp } from '#ui-tests/support/render-app.tsx'

const down = { available: false, version: null, run: null }
const up = { available: true, version: '0.5.0', run: null }

describe('Agent not running', () => {
  test('shows the page in the shell when the agent is down', async () => {
    const { events } = await renderApp('/skills')
    act(() => events.emit('agent', down))

    const main = screen.getByRole('main')
    expect(
      within(main).getByRole('heading', {
        name: 'The dashboard agent is not running.',
        level: 1,
      }),
    ).toBeInTheDocument()
    expect(within(main).getByText('local-env start')).toBeInTheDocument()
    expect(
      within(main).getByRole('button', { name: 'Copy the command' }),
    ).toBeInTheDocument()
    // The sidebar stays, and so does the way to the other pages
    expect(screen.getByRole('link', { name: 'Docker' })).toBeInTheDocument()
  })

  test('does not show it before the server said anything', async () => {
    await renderApp('/skills')

    expect(
      screen.queryByText('The dashboard agent is not running.'),
    ).not.toBeInTheDocument()
  })

  test('gives the page back when the agent starts', async () => {
    const { events } = await renderApp('/skills')
    act(() => events.emit('agent', down))
    expect(
      screen.getByText('The dashboard agent is not running.'),
    ).toBeInTheDocument()

    act(() => events.emit('agent', up))

    expect(
      screen.queryByText('The dashboard agent is not running.'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Skills', level: 1 }),
    ).toBeInTheDocument()
  })
})
