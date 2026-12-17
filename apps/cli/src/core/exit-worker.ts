import { ptr } from 'bun:ffi'
import { EVENT_SIZE, openKqueue } from '#cli/core/kqueue.js'

// The thread that waits in kevent() for process-exit.ts: the call blocks until
// a watched process ends, so it can't run on the main thread. It posts the pid
// of each one. It ends when the main thread closes the queue (kevent fails).
declare const self: Worker

// Events taken from the queue at once
const BATCH = 16

const { kevent } = openKqueue()

self.onmessage = (event: MessageEvent<number>) => {
  const queue = event.data
  const events = new ArrayBuffer(EVENT_SIZE * BATCH)
  const view = new DataView(events)
  for (;;) {
    const count = kevent(queue, null, 0, ptr(events), BATCH, null)
    if (count < 0) return
    for (let i = 0; i < count; i++) {
      postMessage(Number(view.getBigUint64(i * EVENT_SIZE, true)))
    }
  }
}
