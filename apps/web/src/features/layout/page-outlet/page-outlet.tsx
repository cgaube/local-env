import { Outlet } from '@tanstack/react-router'
import { AgentNotRunning } from '#ui/features/error-page/agent-not-running'
import { useLiveData } from '#ui/features/live-data/live-data-provider'

// The page of the route, or the "agent not running" page in its place. Only
// once the server said the agent is down: until the first list arrives
// `agent` is null, and the page shows its own loading state.
export function PageOutlet() {
  const { agent } = useLiveData()
  return agent && !agent.available ? <AgentNotRunning /> : <Outlet />
}
