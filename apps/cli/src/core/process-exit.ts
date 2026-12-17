import { ptr } from 'bun:ffi'
import { exitRequest, openKqueue } from '#cli/core/kqueue.js'
import { IS_COMPILED } from '#cli/core/paths.js'

export type ExitWatcher = {
  // Calls `onExit` once when the process ends, at once if it already did
  watch: (pid: number) => void
  close: () => void
}

// Tells us the moment a process ends, with kqueue, so the agent drops the
// route of a stopped server at once instead of at its next 5-second sweep
// (architecture/host-routes.md). Null where it can't work (not macOS): the
// sweep alone still cleans up, a few seconds later.
// In the binary the worker is a second entry of `bun build` (package.json,
// `compile`), and Bun puts it at its path under src/, not beside this file
const WORKER = IS_COMPILED
  ? '/$bunfs/root/core/exit-worker.js'
  : new URL('./exit-worker.ts', import.meta.url)

export const watchExits = (
  onExit: (pid: number) => void,
  // Said when the watcher can't run: the sweep alone still cleans up
  onProblem: (message: string) => void = () => {},
): ExitWatcher | null => {
  if (process.platform !== 'darwin') return null
  try {
    const { kqueue, kevent, close } = openKqueue()
    const queue = kqueue()
    if (queue < 0) return null
    const worker = new Worker(WORKER)
    worker.onerror = (event) =>
      onProblem(`exit watcher stopped: ${event.message}`)
    const watched = new Set<number>()
    worker.onmessage = (event: MessageEvent<number>) => {
      watched.delete(event.data)
      onExit(event.data)
    }
    // The agent keeps itself alive: this thread must not
    // (Bun has it; the DOM types of Worker don't)
    ;(worker as Worker & { unref: () => void }).unref()
    worker.postMessage(queue)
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
