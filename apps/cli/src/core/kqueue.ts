import { dlopen, FFIType } from 'bun:ffi'

// The part of macOS's kqueue that tells us a process ended, for
// process-exit.ts and its worker: no other way to be told, short of polling.

// struct kevent: ident u64, filter i16, flags u16, fflags u32, data i64,
// udata ptr
export const EVENT_SIZE = 32

const EVFILT_PROC = -5
const EV_ADD = 0x1
const EV_ONESHOT = 0x10
const NOTE_EXIT = 0x80000000

export const openKqueue = () =>
  dlopen('libSystem.B.dylib', {
    kqueue: { args: [], returns: FFIType.i32 },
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
    close: { args: [FFIType.i32], returns: FFIType.i32 },
  }).symbols

// "Tell me once when this process exits"
export const exitRequest = (pid: number) => {
  const buffer = new ArrayBuffer(EVENT_SIZE)
  const view = new DataView(buffer)
  view.setBigUint64(0, BigInt(pid), true)
  view.setInt16(8, EVFILT_PROC, true)
  view.setUint16(10, EV_ADD | EV_ONESHOT, true)
  view.setUint32(12, NOTE_EXIT, true)
  return buffer
}
