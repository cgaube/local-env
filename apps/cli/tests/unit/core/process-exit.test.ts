import { watchExits } from '#cli/core/process-exit.js'

// A process that runs until we end it: Bun, as macOS hides nothing of it
const start = () =>
  Bun.spawn([process.execPath, '-e', 'setTimeout(() => {}, 100_000)'])

const next = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}

describe.skipIf(process.platform !== 'darwin')('watchExits', () => {
  test('tells at once when a process ends', async () => {
    const child = start()
    const seen = next<number>()
    const watcher = watchExits(seen.resolve)!
    watcher.watch(child.pid)

    const killedAt = Date.now()
    child.kill('SIGKILL')

    expect(await seen.promise).toBe(child.pid)
    expect(Date.now() - killedAt).toBeLessThan(1000)
    watcher.close()
  })

  test('tells at once about a process that already ended', async () => {
    const child = start()
    child.kill('SIGKILL')
    await child.exited
    const seen = next<number>()
    const watcher = watchExits(seen.resolve)!

    watcher.watch(child.pid)

    expect(await seen.promise).toBe(child.pid)
    watcher.close()
  })

  test('stays quiet while the process runs', async () => {
    const child = start()
    let told = 0
    const watcher = watchExits(() => told++)!
    watcher.watch(child.pid)
    watcher.watch(child.pid)

    await Bun.sleep(300)

    expect(told).toBe(0)
    child.kill('SIGKILL')
    await child.exited
    await Bun.sleep(300)
    // Once, even though it was watched twice
    expect(told).toBe(1)
    watcher.close()
  })
})
