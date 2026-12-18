import { ptr } from 'bun:ffi'
import { exitRequest, openKqueue } from '#cli/core/kqueue.js'
import { exitWorker } from '#cli/core/exit-worker.js'

export type ExitWatcher = {
  // Calls `onExit` once when the process ends, at once if it already did
  watch: (pid: number) => void
  close: () => void
}

// Tells us the moment a process ends, with kqueue, so the agent drops the
// route of a stopped server at once (architecture/host-routes.md). Null where
// it can't work (not macOS): a dead route then stays until the next change of
// host-routes.json.
// The worker is the text of a function, started from a Blob: no file to pack
// in the binary (core/exit-worker.ts)
const startWorker = () =>
  new Worker(
    URL.createObjectURL(
      new Blob([`(${exitWorker.toString()})()`], { type: 'text/javascript' }),
    ),
  )

export const watchExits = (
  onExit: (pid: number) => void,
  // Said when the watcher can't run
  onProblem: (message: string) => void = () => {},
): ExitWatcher | null => {
  if (process.platform !== 'darwin') return null
  try {
    const { kqueue, kevent, close } = openKqueue()
    const queue = kqueue()
    if (queue < 0) return null
    const worker = startWorker()
    worker.onerror = (event) =>
      onProblem(`exit watcher stopped: ${event.message}`)
    const watched = new Set<number>()
    worker.onmessage = (event: MessageEvent<number | 'ready'>) => {
      // Ready: it takes the queue. What `watch` asked for waits in the queue
      // meanwhile, so no end is missed.
      if (event.data === 'ready') return worker.postMessage(queue)
      watched.delete(event.data)
      onExit(event.data)
    }
    // The agent keeps itself alive: this thread must not
    // (Bun has it; the DOM types of Worker don't)
    ;(worker as Worker & { unref: () => void }).unref()
    return {
      watch: (pid) => {
        if (watched.has(pid)) return
        // Fails when the process is gone already
        if (kevent(queue, ptr(exitRequest(pid)), 1, null, 0, null) < 0) {
          return onExit(pid)
        }
        watched.add(pid)
      },
      close: () => {
        // The worker's kevent fails on a closed queue, and it ends
        close(queue)
        worker.terminate()
      },
    }
  } catch {
    return null
  }
}
