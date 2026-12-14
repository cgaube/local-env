import { chooseOffers, planMcp, type Offer } from '#cli/mcp/plan.js'
import type { McpServer } from '#services/dashboard/source-manifest.js'

const server = (name: string): McpServer => ({
  name,
  description: null,
  login: null,
  transport: 'http',
  url: `https://${name}.test/mcp`,
  headers: {},
  command: null,
  args: [],
  env: {},
})
const offer = (source: string, name: string): Offer => ({
  source,
  server: server(name),
})
const wanter = (source: string, label = 'Profile') => ({
  id: `${source}/p`,
  label,
  source,
})

describe('chooseOffers', () => {
  test('takes a server from the manifest of the source that the profile names', () => {
    const offers = new Map([
      ['docs', [offer('acme', 'docs'), offer('other', 'docs')]],
    ])
    const result = chooseOffers(offers, new Map([['docs', [wanter('other')]]]))
    expect(result.chosen.get('docs')?.source).toBe('other')
    expect(result.duplicates).toEqual([])
  })

  test('reports a server that no manifest of the wanting source offers', () => {
    const offers = new Map([['docs', [offer('other', 'docs')]]])
    const result = chooseOffers(offers, new Map([['docs', [wanter('acme')]]]))
    expect(result.chosen.size).toBe(0)
    expect(result.unknown).toEqual([{ name: 'docs', by: ['Profile'] }])
  })

  test('keeps the first source when two wanted sources offer the name', () => {
    const offers = new Map([
      ['docs', [offer('acme', 'docs'), offer('other', 'docs')]],
    ])
    const result = chooseOffers(
      offers,
      new Map([['docs', [wanter('acme'), wanter('other')]]]),
    )
    expect(result.chosen.get('docs')?.source).toBe('acme')
    expect(result.duplicates).toEqual([
      { name: 'docs', sources: ['acme', 'other'] },
    ])
  })
})

const base = () => ({
  chosen: new Map([['docs', offer('acme', 'docs')]]),
  owned: {} as Record<
    string,
    { source: string; installedAt: string; agents: Record<string, string> }
  >,
  detected: ['claude-code', 'cursor'],
  targets: ['claude-code', 'cursor'],
  disk: new Map([
    ['claude-code', new Map<string, string>()],
    ['cursor', new Map<string, string>()],
  ]),
  desired: new Map([
    [
      'docs',
      new Map([
        ['claude-code', 'h1'],
        ['cursor', 'h1'],
      ]),
    ],
  ]),
  kept: new Set<string>(),
})
const owned = (agents: Record<string, string>) => ({
  docs: { source: 'acme', installedAt: '', agents },
})

describe('planMcp', () => {
  test('installs in every agent that has no entry', () => {
    expect(planMcp(base()).install).toEqual([
      { name: 'docs', agent: 'claude-code' },
      { name: 'docs', agent: 'cursor' },
    ])
  })

  test('does nothing when the entry is what local-env wrote', () => {
    const input = base()
    input.owned = owned({ 'claude-code': 'h1', cursor: 'h1' })
    input.disk.get('claude-code')!.set('docs', 'h1')
    input.disk.get('cursor')!.set('docs', 'h1')
    expect(planMcp(input)).toEqual({
      install: [],
      update: [],
      reset: [],
      adopt: [],
      remove: [],
      forget: [],
      clashes: [],
    })
  })

  test('updates when the definition changed, resets when the entry was edited', () => {
    const input = base()
    input.owned = owned({ 'claude-code': 'old', cursor: 'h1' })
    input.disk.get('claude-code')!.set('docs', 'old')
    input.disk.get('cursor')!.set('docs', 'edited')
    const plan = planMcp(input)
    expect(plan.update).toEqual([{ name: 'docs', agent: 'claude-code' }])
    expect(plan.reset).toEqual([{ name: 'docs', agent: 'cursor' }])
  })

  test('adopts an identical entry and leaves another one', () => {
    const input = base()
    input.disk.get('claude-code')!.set('docs', 'h1')
    input.disk.get('cursor')!.set('docs', 'theirs')
    const plan = planMcp(input)
    expect(plan.adopt).toEqual([{ name: 'docs', agent: 'claude-code' }])
    expect(plan.clashes).toEqual([{ name: 'docs', agent: 'cursor' }])
  })

  test('installs again an entry that the employee removed', () => {
    const input = base()
    input.owned = owned({ 'claude-code': 'h1' })
    expect(planMcp(input).install).toContainEqual({
      name: 'docs',
      agent: 'claude-code',
    })
  })

  test('removes what nothing wants, and forgets what is already gone', () => {
    const input = base()
    input.chosen = new Map()
    input.owned = owned({ 'claude-code': 'h1', cursor: 'h1' })
    input.disk.get('claude-code')!.set('docs', 'h1')
    const plan = planMcp(input)
    expect(plan.remove).toEqual([{ name: 'docs', agent: 'claude-code' }])
    expect(plan.forget).toEqual([{ name: 'docs', agent: 'cursor' }])
  })

  test('removes the entries of an agent turned off, and forgets an agent that is gone', () => {
    const input = base()
    input.targets = ['claude-code']
    input.owned = owned({ 'claude-code': 'h1', cursor: 'h1', zed: 'h1' })
    input.disk.get('claude-code')!.set('docs', 'h1')
    input.disk.get('cursor')!.set('docs', 'h1')
    const plan = planMcp(input)
    expect(plan.remove).toEqual([{ name: 'docs', agent: 'cursor' }])
    expect(plan.forget).toEqual([{ name: 'docs', agent: 'zed' }])
  })

  test('changes nothing for a kept server, and skips an agent whose file could not be read', () => {
    const input = base()
    input.chosen = new Map()
    input.kept = new Set(['docs'])
    input.owned = owned({ 'claude-code': 'h1' })
    input.disk.get('claude-code')!.set('docs', 'h1')
    expect(planMcp(input).remove).toEqual([])

    const unreadable = base()
    unreadable.disk.delete('cursor')
    expect(planMcp(unreadable).install).toEqual([
      { name: 'docs', agent: 'claude-code' },
    ])
  })
})
