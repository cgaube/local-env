import { gitRemote } from '#cli/skills/remote.js'

const remote = (source: string, ref: string | null = null) =>
  gitRemote({ source, ref })

describe('gitRemote', () => {
  test('reads the forms of a manifest', () => {
    const repository = 'https://github.com/acme/skills.git'
    expect(remote('acme/skills')).toEqual({
      url: repository,
      ref: null,
      path: '',
    })
    expect(remote('acme/skills/pdf', 'v1')).toEqual({
      url: repository,
      ref: 'v1',
      path: 'pdf',
    })
    expect(
      remote('https://github.com/acme/skills/tree/next/skills/pdf'),
    ).toEqual({ url: repository, ref: 'next', path: 'skills/pdf' })
    expect(remote('git@git.acme.com:ai/skills.git')).toEqual({
      url: 'git@git.acme.com:ai/skills.git',
      ref: null,
      path: '',
    })
  })

  test('leaves the others to be fetched each time', () => {
    for (const source of [
      '/Users/me/skills',
      './skills',
      'https://gitlab.com/acme/skills/-/tree/main/pdf',
      'https://acme.com',
      'acme/skills#v1',
      '-x/y',
    ]) {
      expect(remote(source)).toBeNull()
    }
  })
})
