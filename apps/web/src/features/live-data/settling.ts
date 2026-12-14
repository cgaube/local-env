import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useLiveData } from '#ui/features/live-data/live-data-provider'

// What the Install button counts comes from the event stream, which answers a
// pick a moment after it was saved. From the click until that answer, the
// count is out of date: it is settling.
//
// The server's answer is a new `tools`, `skills` or `mcp` topic. A lost answer must
// not leave the count loading for good: it stops by itself after this long.
const GIVE_UP = 10_000

let settling = false
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

const set = (value: boolean) => {
  settling = value
  for (const listener of listeners) listener()
}

export const stopSettling = () => {
  clearTimeout(timer)
  if (settling) set(false)
}

// Call before the pick is sent, so that the answer can't come first
export const startSettling = () => {
  clearTimeout(timer)
  timer = setTimeout(stopSettling, GIVE_UP)
  if (!settling) set(true)
}

// Whether the counts wait for the stream. Mount it once: it stops the
// settling when the tools, the skills or the MCP servers change.
export const useSettling = () => {
  const { tools, skills, mcp } = useLiveData()
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => settling,
  )
  // The topics as they were before the pick, until it settles
  const before = useRef({ tools, skills, mcp })
  useEffect(() => {
    if (!value) before.current = { tools, skills, mcp }
    else if (
      before.current.tools !== tools ||
      before.current.skills !== skills ||
      before.current.mcp !== mcp
    )
      stopSettling()
  }, [value, tools, skills, mcp])
  return value
}
