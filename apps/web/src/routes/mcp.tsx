import { createFileRoute } from '@tanstack/react-router'
import { McpPage } from '#ui/features/mcp/mcp-page'

// The agents sheet is in the URL: a reload, or a link, opens it again
export const Route = createFileRoute('/mcp')({
  validateSearch: (search: Record<string, unknown>): { agents?: 'open' } =>
    search.agents === 'open' ? { agents: 'open' } : {},
  component: McpPage,
})
