import {
  sourceNameFromUrl,
  summarizeSourceContent,
} from '#cli/sources/sources.js'

describe('sourceNameFromUrl', () => {
  test.each([
    ['git@github.com:acme/local-env-templates.git', 'local-env-templates'],
    ['https://github.com/acme/Templates/', 'templates'],
    ['~/dev/my_templates', 'my-templates'],
    ['./templates.git', 'templates'],
  ])('%p -> %p', (url, expected) => {
    expect(sourceNameFromUrl(url)).toBe(expected)
  })
})

describe('summarizeSourceContent', () => {
  test('counts stack and container apps together', () => {
    expect(
      summarizeSourceContent({
        docker: ['mail', 'db'],
        containers: ['whoami'],
        ansible: ['php'],
        skills: [],
      }),
    ).toBe('3 apps, 1 tool')
  })

  test('counts the skill repositories', () => {
    expect(
      summarizeSourceContent({
        docker: [],
        containers: [],
        ansible: ['php'],
        skills: ['acme/skills', 'anthropics/skills'],
      }),
    ).toBe('1 tool, 2 skill repositories')
    expect(
      summarizeSourceContent({
        docker: [],
        containers: [],
        ansible: [],
        skills: ['acme/skills'],
      }),
    ).toBe('1 skill repository')
  })

  test('uses the singular for one item', () => {
    expect(
      summarizeSourceContent({
        docker: ['mail'],
        containers: [],
        ansible: [],
        skills: [],
      }),
    ).toBe('1 app')
  })

  test('says when a source is empty', () => {
    expect(
      summarizeSourceContent({
        docker: [],
        containers: [],
        ansible: [],
        skills: [],
      }),
    ).toBe('empty')
  })
})
