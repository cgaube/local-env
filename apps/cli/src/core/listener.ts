import { execa } from 'execa'
import { isRunning } from '#cli/core/host-routes.js'

// `proxy add <name> <port>` ties the route to the process that listens on the
// port: the script gives a port, not a pid. The server may still be starting
// (`proxy add … &` before `exec server`), and booting can take minutes, so it
// waits for as long as the process that started it runs: when that one ends,
// the server will not come. The limit only stops a server that neither
// listens nor ends. Tests shorten it.
const LIMIT_MS = Number(process.env.LOCAL_ENV_LISTEN_WAIT_MS ?? 10 * 60_000)
// One `lsof` costs about 50 ms of CPU: a fast start is seen quickly, and a long
// boot is checked rarely, so waiting minutes stays under 3% of a core
const pollEvery = (waitedMs: number) =>
  waitedMs < 2000 ? 200 : waitedMs < 10_000 ? 1000 : 2000
// A wait this long gets a line, so a wrong port does not look like a hang
const NOTICE_MS = 2000

type Listener = { pid: number; address: string }

// The listeners of a TCP port of this Mac, from `lsof` (`p<pid>` then
// `n<address>` lines). Empty when there is none (lsof exits 1).
const listenersOn = async (port: number) => {
  const { stdout } = await execa(
    'lsof',
    ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpn'],
    { reject: false },
  )
  const listeners: Listener[] = []
  let pid = 0
  for (const line of stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('n') && pid > 0) {
      listeners.push({ pid, address: line.slice(1) })
    }
  }
  return listeners
}

// What proxy-connector's nginx can reach: 127.0.0.1, or every interface
// (`*`). A server on `::1` only is out (architecture/host-routes.md).
const reachable = ({ address }: Listener) =>
  address.startsWith('127.0.0.1:') || address.startsWith('*:')

// A server with workers (Puma, a cluster) has several processes on the same
// socket: the route ends with the one whose parent is not one of them
const topmost = async (pids: number[]) => {
  if (pids.length === 1) return pids[0]!
  const { stdout } = await execa(
    'ps',
    ['-o', 'pid=,ppid=', '-p', pids.join(',')],
    { reject: false },
  )
  const parentOf = new Map(
    stdout
      .split('\n')
      .map((line) => line.trim().split(/\s+/).map(Number))
      .filter(([pid, parent]) => pid && parent !== undefined)
      .map(([pid, parent]) => [pid!, parent!] as const),
  )
  return pids.find((pid) => !pids.includes(parentOf.get(pid) ?? 0)) ?? pids[0]!
}

// The process to tie a route to. Throws when nothing listens in time, or only
// where the proxy can't reach. `onWaiting` is called once, when it waits long.
export const waitForListener = async (port: number, onWaiting?: () => void) => {
  // Whoever ran us: the shell of a script, which becomes the server with `exec`
  const starter = process.ppid
  const started = Date.now()
  let told = false
  for (;;) {
    const listeners = await listenersOn(port)
    const usable = listeners.filter(reachable)
    if (usable.length > 0) {
      return topmost([...new Set(usable.map((l) => l.pid))])
    }
    const waited = Date.now() - started
    const gone = !isRunning(starter)
    if (gone || waited >= LIMIT_MS) {
      if (listeners.length > 0) {
        const where = listeners.map((l) => l.address).join(', ')
        throw new Error(
          `Port ${port} listens on ${where}, which the proxy can't reach. Make the server listen on 127.0.0.1.`,
        )
      }
      throw new Error(
        gone
          ? `Nothing listens on port ${port}, and the process that started this command ended.`
          : `Nothing listens on port ${port}: gave up after ${Math.round(waited / 1000)} seconds.`,
      )
    }
    if (!told && waited >= NOTICE_MS) {
      told = true
      onWaiting?.()
    }
    await Bun.sleep(pollEvery(waited))
  }
}
