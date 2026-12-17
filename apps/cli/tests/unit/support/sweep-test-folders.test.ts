import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sweepTestFolders } from '#cli-tests/support/sweep-test-folders.js'

const root = mkdtempSync(join(tmpdir(), 'sweep-root-'))
const spawned: ReturnType<typeof Bun.spawn>[] = []

afterAll(() => {
  for (const child of spawned) child.kill('SIGKILL')
  rmSync(root, { recursive: true, force: true })
})

// A process that runs with `name` as its LOCAL_ENV_HOME, as the CLI of a test
// does. Bun, not `cat`: macOS hides the environment of its own binaries.
const runIn = (name: string) => {
  const child = Bun.spawn(
    [process.execPath, '-e', 'setTimeout(() => {}, 100_000)'],
    { env: { ...process.env, LOCAL_ENV_HOME: join(root, name, 'home') } },
  )
  spawned.push(child)
  return child
}

const folder = (name: string) => {
  mkdirSync(join(root, name, 'home'), { recursive: true })
  return join(root, name)
}

describe('sweepTestFolders', () => {
  test('ends the processes of a folder and removes it', async () => {
    const dir = folder('local-env-test-aaaaaa')
    const child = runIn('local-env-test-aaaaaa')

    const result = sweepTestFolders(root, () => true)

    expect(result).toEqual({ killed: 1, removed: 1 })
    expect(existsSync(dir)).toBe(false)
    await child.exited
    expect(child.signalCode).toBe('SIGKILL')
  })

  test('leaves a folder it is not asked for, and its processes', () => {
    const dir = folder('local-env-test-bbbbbb')
    const child = runIn('local-env-test-bbbbbb')

    const result = sweepTestFolders(root, () => false)

    expect(result).toEqual({ killed: 0, removed: 0 })
    expect(existsSync(dir)).toBe(true)
    expect(child.signalCode).toBeNull()
  })

  test('ends the processes of a folder that is gone', async () => {
    const child = runIn('local-env-test-cccccc')

    const result = sweepTestFolders(root, () => false)

    expect(result.killed).toBe(1)
    await child.exited
    expect(child.signalCode).toBe('SIGKILL')
  })

  test('leaves other names alone', () => {
    const other = join(root, 'something-else')
    mkdirSync(other)

    sweepTestFolders(root, () => true)

    expect(existsSync(other)).toBe(true)
  })
})
