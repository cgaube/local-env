import type { McpReport } from '#services/dashboard/agent-protocol.js'
import { steadyMcpReport } from '#cli/mcp/report.js'
import { isMcpLocked, withMcpLock } from '#cli/mcp/state.js'
import { McpInputError, parseMcpAction } from '#cli/mcp/actions.js'

const report = (name: string) => ({ name }) as unknown as McpReport

describe('steadyMcpReport', () => {
  test('gives the last report again while the MCP lock is held', async () => {
    const reports = [report('before'), report('half done'), report('after')]
    let locked = false
    const get = steadyMcpReport(
      async () => reports.shift()!,
      async () => locked,
    )

    expect(await get()).toEqual(report('before'))
    locked = true
    expect(await get()).toEqual(report('before'))
    locked = false
    expect(await get()).toEqual(report('half done'))
  })

  test('builds the first report even while the lock is held', async () => {
    const get = steadyMcpReport(
      async () => report('first'),
      async () => true,
    )

    expect(await get()).toEqual(report('first'))
  })
})

describe('isMcpLocked', () => {
  test('is true only while an action holds the lock', async () => {
    expect(await isMcpLocked()).toBe(false)
    await withMcpLock(async () => {
      expect(await isMcpLocked()).toBe(true)
    })
    expect(await isMcpLocked()).toBe(false)
  })
})

describe('parseMcpAction', () => {
  test('reads a pick and an agent switch', () => {
    expect(
      parseMcpAction('pick', { name: 'docs', source: 'acme', on: true }),
    ).toEqual({ action: 'pick', name: 'docs', source: 'acme', on: true })
    expect(parseMcpAction('agent', { agent: 'cursor', on: false })).toEqual({
      action: 'agent',
      agent: 'cursor',
      on: false,
    })
  })

  test.each([
    ['install', {}],
    ['pick', { name: 'docs', on: true }],
    ['pick', { name: 'docs', source: 'acme', on: 'yes' }],
    ['agent', { agent: '', on: true }],
    ['agent', null],
  ])('refuses %s with %p', (action, body) => {
    expect(() => parseMcpAction(action, body)).toThrow(McpInputError)
  })
})
