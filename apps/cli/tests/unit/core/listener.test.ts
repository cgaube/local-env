import { waitForListener } from '#cli/core/listener.js'

// A real `lsof` and a real socket: the process that listens is this one
describe('waitForListener', () => {
  test('finds the process that listens on the port', async () => {
    const server = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: { data() {} },
    })
    try {
      expect(await waitForListener(server.port)).toBe(process.pid)
    } finally {
      server.stop(true)
    }
  })

  test('waits for a server that is still starting, and says so once', async () => {
    const probe = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: { data() {} },
    })
    const port = probe.port
    probe.stop(true)
    let told = 0
    const later = setTimeout(() => {
      Bun.listen({ hostname: '127.0.0.1', port, socket: { data() {} } })
    }, 2500)

    const pid = await waitForListener(port, () => told++)

    clearTimeout(later)
    expect(pid).toBe(process.pid)
    expect(told).toBe(1)
  })
})
