// The thread that waits in kevent() for process-exit.ts: the call blocks until
// a watched process ends, so it can't run on the main thread. It posts the pid
// of each one. It ends when the main thread closes the queue (kevent fails).
//
// A function, not a file of its own: process-exit.ts turns it into text and
// starts the thread from that text, so `bun build` packs nothing else and
// there is no path to the worker in the binary. The thread gets only the text,
// so the function can't use anything outside it (no imports, no constants of
// this module): it brings its own.
export const exitWorker = () => {
  const scope = self as unknown as Worker

  // Events taken from the queue at once, and the size of a struct kevent (see
  // kqueue.ts)
  const BATCH = 16
  const EVENT_SIZE = 32

  // The thread starts empty: the import is async, so the queue is asked for
  // only once it says it is ready
  void import('bun:ffi').then(({ dlopen, FFIType, ptr }) => {
    const { kevent } = dlopen('libSystem.B.dylib', {
      kevent: {
        args: [
          FFIType.i32,
          FFIType.ptr,
          FFIType.i32,
          FFIType.ptr,
          FFIType.i32,
          FFIType.ptr,
        ],
        returns: FFIType.i32,
      },
    }).symbols

    scope.onmessage = (event: MessageEvent<number>) => {
      const queue = event.data
      const events = new ArrayBuffer(EVENT_SIZE * BATCH)
      const view = new DataView(events)
      for (;;) {
        const count = kevent(queue, null, 0, ptr(events), BATCH, null)
        if (count < 0) return
        for (let i = 0; i < count; i++) {
          scope.postMessage(Number(view.getBigUint64(i * EVENT_SIZE, true)))
        }
      }
    }
    scope.postMessage('ready')
  })
}
