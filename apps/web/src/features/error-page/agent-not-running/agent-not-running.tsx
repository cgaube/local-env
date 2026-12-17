import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#ui/components/ui/empty'
import { CopyButton } from '#ui/features/copy/copy-button'
import { BrokenLogo } from '#ui/features/error-page/broken-logo'

const START = 'local-env start'

// What the pages show when the dashboard agent is not running: the install,
// the skills, the MCP servers and the routes all come from it, so no page
// would show anything true. The agent is back when the stream says so, and
// the page it replaced shows by itself.
export function AgentNotRunning() {
  return (
    <Empty className="min-h-full">
      <EmptyHeader className="max-w-md">
        <EmptyMedia>
          <div className="animate-broken-float motion-reduce:animate-none">
            <BrokenLogo variant="unplugged" className="size-40" />
          </div>
        </EmptyMedia>
        <EmptyTitle className="text-2xl font-semibold">
          <h1>The dashboard agent is not running.</h1>
        </EmptyTitle>
        <EmptyDescription>
          Start it again and this page comes back by itself.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-md">
        <div className="bg-card flex w-full items-center gap-2 rounded-lg border p-2 pl-3">
          <code className="flex-1 text-left font-mono text-sm">{START}</code>
          <CopyButton text={START} label="Copy the command" />
        </div>
      </EmptyContent>
    </Empty>
  )
}
