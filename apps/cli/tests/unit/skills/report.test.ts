import type { SkillsReport } from '#services/dashboard/agent-protocol.js'
import {
  githubLinks,
  githubRepository,
  steadySkillsReport,
} from '#cli/skills/report.js'
import { isSkillsLocked, withSkillsLock } from '#cli/skills/state.js'

const report = (name: string) => ({ name }) as unknown as SkillsReport

describe('steadySkillsReport', () => {
  test('gives the last report again while the skills lock is held', async () => {
    const reports = [report('before'), report('half done'), report('after')]
    let locked = false
    const get = steadySkillsReport(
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
    const get = steadySkillsReport(
      async () => report('first'),
      async () => true,
    )

    expect(await get()).toEqual(report('first'))
  })
})

describe('isSkillsLocked', () => {
  test('is true only while an action holds the lock', async () => {
    expect(await isSkillsLocked()).toBe(false)
    await withSkillsLock(async () => {
      expect(await isSkillsLocked()).toBe(true)
    })
    expect(await isSkillsLocked()).toBe(false)
  })
})

describe('githubRepository', () => {
  test('reads a shorthand, an https URL and an ssh one', () => {
    expect(githubRepository('acme/skills')).toBe('acme/skills')
    expect(githubRepository('https://github.com/acme/skills.git')).toBe(
      'acme/skills',
    )
    expect(githubRepository('git@github.com:acme/skills.git')).toBe(
      'acme/skills',
    )
  })

  test('is null for a local path or another host', () => {
    expect(githubRepository('/Users/me/skills')).toBeNull()
    expect(githubRepository('./skills')).toBeNull()
    expect(githubRepository('https://gitlab.com/acme/skills')).toBeNull()
  })
})

describe('githubLinks', () => {
  test('links the folder at its ref, and the commit', () => {
    expect(
      githubLinks('acme/skills', {
        ref: 'v1',
        path: 'skills/hello',
        commit: 'abc123',
      }),
    ).toEqual({
      url: 'https://github.com/acme/skills/tree/v1/skills/hello',
      commitUrl: 'https://github.com/acme/skills/commit/abc123',
    })
  })

  test('links HEAD without a ref, and the repository without a folder', () => {
    expect(githubLinks('acme/skills', { path: '.', commit: null })).toEqual({
      url: 'https://github.com/acme/skills/tree/HEAD',
      commitUrl: null,
    })
    expect(githubLinks('acme/skills', { commit: null }).url).toBe(
      'https://github.com/acme/skills',
    )
  })

  test('gives no links off GitHub', () => {
    expect(githubLinks('/Users/me/skills', { commit: 'abc' })).toEqual({
      url: null,
      commitUrl: null,
    })
  })
})
