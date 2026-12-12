import {
  type Changes,
  type DiskSkill,
  type Offer,
  type PlanInput,
  planSkills,
  sameRepository,
  skillsToCompare,
} from '#cli/skills/plan.js'

const NOW = '2026-12-09T00:00:00.000Z'
const ACME: Offer = { source: 'acme', repository: 'acme/skills', fresh: true }
const owned = (repository = 'acme/skills') => ({
  source: 'acme',
  repository,
  installedAt: '2026-01-01T00:00:00.000Z',
})
const onDisk = (lockSource: string | null, linkedAgents = ['claude-code']) =>
  ({ lockSource, linkedAgents }) satisfies DiskSkill
const FRONTEND = [
  { id: 'acme/acme.tools.frontend', label: 'Frontend', source: 'acme' },
]
const PICKED = [{ id: 'picked', label: 'you', source: 'acme' }]
const NO_CHANGES: Changes = { changed: new Set(), edited: new Set() }

const plan = (input: Partial<PlanInput>, changes = NO_CHANGES) =>
  planSkills(
    {
      offers: new Map(),
      wanted: new Map(),
      owned: {},
      disk: new Map(),
      linkedAgents: ['claude-code'],
      now: NOW,
      ...input,
    },
    changes,
  )

describe('sameRepository', () => {
  test.each([
    ['acme/skills', 'https://github.com/acme/skills.git'],
    ['acme/skills', 'git@github.com:Acme/Skills'],
    ['acme/skills', 'acme/skills/'],
  ])('%p is %p', (a, b) => {
    expect(sameRepository(a, b)).toBe(true)
  })

  test('tells two repositories apart', () => {
    expect(sameRepository('acme/skills', 'acme/other')).toBe(false)
  })
})

describe('planSkills', () => {
  test('installs a skill of a wanted role that is not on disk', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      wanted: new Map([['pdf', FRONTEND]]),
    })

    expect(result.install).toEqual([
      { name: 'pdf', offer: ACME, wantedBy: ['Frontend'] },
    ])
  })

  test('installs nothing from a repository that failed to fetch', () => {
    const result = plan({
      offers: new Map([['pdf', [{ ...ACME, fresh: false }]]]),
      wanted: new Map([['pdf', FRONTEND]]),
      owned: { pdf: owned() },
    })

    expect(result.install).toEqual([])
    expect(result.owned).toEqual({ pdf: owned() })
  })

  test('installs again a changed managed skill, and says when it was edited', () => {
    const result = plan(
      {
        offers: new Map([['pdf', [ACME]]]),
        wanted: new Map([['pdf', PICKED]]),
        owned: { pdf: owned() },
        disk: new Map([['pdf', onDisk('acme/skills')]]),
      },
      { changed: new Set(['pdf']), edited: new Set(['pdf']) },
    )

    expect(result.update).toEqual([{ name: 'pdf', offer: ACME, edited: true }])
  })

  test('links a managed skill to an agent that lacks it', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      wanted: new Map([['pdf', PICKED]]),
      owned: { pdf: owned() },
      disk: new Map([['pdf', onDisk('acme/skills', [])]]),
    })

    expect(result.link).toEqual([
      { name: 'pdf', offer: ACME, agents: ['claude-code'] },
    ])
  })

  test('removes a managed skill that is neither picked nor in your profile', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      owned: { pdf: owned() },
      disk: new Map([['pdf', onDisk('acme/skills')]]),
    })

    expect(result.remove).toEqual([{ name: 'pdf', offer: ACME }])
    expect(result.link).toEqual([])
  })

  test('leaves a skill of a listed repository that nothing wants', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      disk: new Map([['pdf', onDisk('acme/skills')]]),
    })

    expect(result.adopt).toEqual([])
    expect(result.remove).toEqual([])
    expect(result.clashes).toEqual([])
    expect(result.owned).toEqual({})
  })

  test('adopts a picked skill on disk from a listed repository', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      wanted: new Map([['pdf', PICKED]]),
      disk: new Map([['pdf', onDisk('https://github.com/acme/skills.git')]]),
    })

    expect(result.adopt).toEqual([{ name: 'pdf', offer: ACME }])
    expect(result.owned.pdf).toEqual({
      source: 'acme',
      repository: 'acme/skills',
      installedAt: NOW,
    })
  })

  test('forgets an optional skill removed outside local-env', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      owned: { pdf: owned() },
    })

    expect(result.forget).toEqual(['pdf'])
    expect(result.owned).toEqual({})
  })

  test('installs again a wanted skill removed outside local-env', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      wanted: new Map([['pdf', FRONTEND]]),
      owned: { pdf: owned() },
    })

    expect(result.install.map(({ name }) => name)).toEqual(['pdf'])
  })

  test('keeps a managed skill that no source offers any more', () => {
    const result = plan({
      owned: { pdf: owned() },
      disk: new Map([['pdf', onDisk('acme/skills')]]),
    })

    expect(result.noLongerOffered).toEqual(['pdf'])
    expect(result.owned).toEqual({ pdf: owned() })
  })

  test('follows a managed skill to the repository that offers it now', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      owned: { pdf: owned('acme/old-skills') },
      disk: new Map([['pdf', onDisk('acme/old-skills')]]),
    })

    expect(result.owned.pdf?.repository).toBe('acme/skills')
    expect(result.noLongerOffered).toEqual([])
  })

  test('reports a wanted skill whose name another skill holds', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      wanted: new Map([['pdf', FRONTEND]]),
      disk: new Map([['pdf', onDisk('someone/else')]]),
    })

    expect(result.clashes).toEqual([{ name: 'pdf', wantedBy: ['Frontend'] }])
    expect(result.install).toEqual([])
    expect(result.adopt).toEqual([])
  })

  test('never touches an other skill that no role wants', () => {
    const result = plan({
      offers: new Map([['pdf', [ACME]]]),
      disk: new Map([['pdf', onDisk(null)]]),
    })

    expect(result).toMatchObject({
      adopt: [],
      install: [],
      update: [],
      clashes: [],
      owned: {},
    })
  })

  test('takes a skill from a repository of the source of the profile', () => {
    const other: Offer = {
      source: 'beta',
      repository: 'beta/skills',
      fresh: true,
    }
    const result = plan({
      offers: new Map([['pdf', [other, ACME]]]),
      wanted: new Map([['pdf', FRONTEND]]),
    })

    expect(result.install.map(({ offer }) => offer)).toEqual([ACME])
  })

  test('installs nothing that only another source offers', () => {
    const other: Offer = {
      source: 'beta',
      repository: 'beta/skills',
      fresh: true,
    }
    const result = plan({
      offers: new Map([['pdf', [other]]]),
      wanted: new Map([['pdf', FRONTEND]]),
    })

    expect(result.install).toEqual([])
    expect(result.unknown).toEqual([{ name: 'pdf', wantedBy: ['Frontend'] }])
  })

  test('reports a wanted skill that no repository offers', () => {
    const result = plan({ wanted: new Map([['pdf', FRONTEND]]) })

    expect(result.unknown).toEqual([{ name: 'pdf', wantedBy: ['Frontend'] }])
    expect(result.install).toEqual([])
  })
})

describe('skillsToCompare', () => {
  test('compares managed and adoptable skills of fetched repositories', () => {
    const steps = skillsToCompare({
      offers: new Map([
        ['pdf', [ACME]],
        ['docx', [ACME]],
        ['xlsx', [{ ...ACME, fresh: false }]],
        ['mine', [ACME]],
      ]),
      wanted: new Map(),
      owned: { pdf: owned(), xlsx: owned() },
      disk: new Map([
        ['pdf', onDisk('acme/skills')],
        ['docx', onDisk('acme/skills')],
        ['xlsx', onDisk('acme/skills')],
        ['mine', onDisk(null)],
      ]),
      linkedAgents: [],
    })

    expect(steps.map(({ name }) => name).sort()).toEqual(['docx', 'pdf'])
  })
})
