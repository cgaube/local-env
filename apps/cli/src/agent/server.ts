// The agent's server: runs `local-env install`, `update` or `deploy` in a pty
// for the dashboard, which can't run anything on the Mac itself. Only the
// dashboard holds the token (volumes/agent/token, mounted into it alone).
//   GET /status   -> the version and the current or last run
//   GET /events   -> Server-Sent Events, one `data: { topic }` per change
//                    (tools, sources: the folders it watches on the Mac;
//                    run: a run started or ended). Kept open: the dashboard
//                    server reads it.
//   GET /skills   -> the skills of the sources and of the Mac (skills/report.ts)
//   GET /skills/content?name=<skill> -> { content }: the SKILL.md on the Mac,
//                    404 when the skill is not there
//   POST /skills/<action> -> install, remove, keep, agent: JSON in,
//                    { ok, message | error } out; 400 for input the page
//                    can't send (skills/actions.ts)
//   GET /mcp      -> the MCP servers of the sources and the agents of the Mac
//                    (mcp/report.ts)
//   POST /mcp/<action> -> pick, agent: the same, (mcp/actions.ts)
//   GET /terminal -> a WebSocket on that run. The client sends JSON:
//                    { type: 'start', command, template?, cols, rows }
//                    { type: 'input', data }
//                    { type: 'resize', cols, rows }
//                    and gets the pty's output as binary frames, and JSON
//                    { type: 'state', run, replay } on attach and on change.
// One run at a time: a client that connects during a run attaches to it and
// first gets its output so far (the dashboard restarts during `update`).
import type { ServerWebSocket, Subprocess } from 'bun'
import { timingSafeEqual } from 'node:crypto'
import { type FSWatcher, mkdirSync, watch } from 'node:fs'
import {
  AGENT_COMMANDS,
  type AgentCommand,
  type AgentEventTopic,
  type AgentStatus,
  type LoginsReport,
  type RunState,
  type McpActionResult,
  type HostRoutesReport,
  type McpReport,
  type SkillsActionResult,
  type SkillsReport,
  runArguments,
  type ServerMessage,
} from '#services/dashboard/agent-protocol.js'

// Output kept for clients that attach later: the end of the run
const REPLAY_BYTES = 1024 * 1024

const isCommand = (value: unknown): value is AgentCommand =>
  AGENT_COMMANDS.includes(value as AgentCommand)

const size = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0
    ? Math.min(value, 1000)
    : fallback

const sameToken = (given: string, expected: string) => {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

// GET /<topic> gives its report; POST /<topic>/<action> runs an action. An
// error named `inputError` is input that the page can't send: a 400. null
// when the path is not this topic's.
const topicResponse = (
  request: Request,
  pathname: string,
  prefix: string,
  topic:
    | {
        report: () => Promise<unknown>
        act: (action: string, body: unknown) => Promise<unknown>
      }
    | undefined,
  inputError: string,
): Response | Promise<Response> | null => {
  if (!topic) return null
  const message = (error: unknown) =>
    error instanceof Error ? error.message : String(error)
  if (pathname === `/${prefix}`) {
    return topic.report().then(
      (report) => Response.json(report),
      (error: unknown) =>
        Response.json({ error: message(error) }, { status: 500 }),
    )
  }
  if (pathname.startsWith(`/${prefix}/`)) {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 })
    }
    return request
      .json()
      .catch(() => null)
      .then((body) => topic.act(pathname.slice(prefix.length + 2), body))
      .then(
        (result) => Response.json(result),
        (error: unknown) =>
          error instanceof Error && error.name === inputError
            ? Response.json(
                {
                  ok: false,
                  error: { code: 'BAD_REQUEST', message: error.message },
                },
                { status: 400 },
              )
            : Response.json(
                {
                  ok: false,
                  error: { code: 'ERROR', message: message(error) },
                },
                { status: 500 },
              ),
      )
  }
  return null
}

export const startAgentServer = ({
  port,
  hostname = '127.0.0.1',
  token,
  version,
  argv,
  env = {},
  onRunExit,
  logins,
  skills,
  mcp,
  hostRoutes,
  watched = {},
  onChange,
}: {
  port: number
  hostname?: string
  token: string
  version: string
  // The process for a command and its arguments: local-env itself, a script
  // in tests
  argv: (command: AgentCommand, args: string[]) => string[]
  env?: Record<string, string>
  onRunExit?: (run: RunState) => void
  // GET /logins: the logins of the sources and their state
  // (logins/report.ts), checked on each request
  logins?: () => Promise<LoginsReport>
  // GET /skills and POST /skills/<action>. act throws an error named
  // SkillsInputError for input the page can't send.
  skills?: {
    report: () => Promise<SkillsReport>
    act: (action: string, body: unknown) => Promise<SkillsActionResult>
    // The SKILL.md of an installed skill, null when there is none
    content: (name: string) => string | null
  }
  // GET /mcp and POST /mcp/<action>. act throws an error named McpInputError
  // for input the page can't send.
  mcp?: {
    report: () => Promise<McpReport>
    act: (action: string, body: unknown) => Promise<McpActionResult>
  }
  // GET /host-routes: the servers of the Mac behind the proxy
  hostRoutes?: () => HostRoutesReport
  // The folders whose changes GET /events reports, by topic:
  // volumes/tools, volumes/sources, volumes/skills, volumes/mcp, volumes/proxy
  // and ~/.agents/skills
  watched?: Partial<Record<Exclude<AgentEventTopic, 'run'>, string | string[]>>
  // Called with each event, for what the agent does itself (the sweep of the
  // host routes), not only for the dashboard
  onChange?: (topic: AgentEventTopic) => void
}) => {
  let run: RunState | null = null
  let output: Uint8Array[] = []
  let outputBytes = 0
  let terminal: Bun.Terminal | null = null
  let child: Subprocess | null = null
  const clients = new Set<ServerWebSocket<unknown>>()
  const listeners = new Set<ReadableStreamDefaultController<Uint8Array>>()
  const encoder = new TextEncoder()

  const emit = (topic: AgentEventTopic) => {
    onChange?.(topic)
    const line = encoder.encode(`data: ${JSON.stringify({ topic })}\n\n`)
    for (const listener of listeners) {
      try {
        listener.enqueue(line)
      } catch {
        listeners.delete(listener)
      }
    }
  }

  // A git pull touches many files, an install rewrites several: one event
  // per burst
  const bursts = new Map<AgentEventTopic, ReturnType<typeof setTimeout>>()
  const emitSoon = (topic: AgentEventTopic) => {
    clearTimeout(bursts.get(topic))
    bursts.set(
      topic,
      setTimeout(() => emit(topic), 100),
    )
  }

  // On the Mac, where file events work: the dashboard's container gets
  // none from a bind mount on some engines (Lima's virtiofs)
  const watchers: FSWatcher[] = Object.entries(watched).flatMap(
    ([topic, dirs]) =>
      [dirs ?? []].flat().map((dir) => {
        mkdirSync(dir, { recursive: true })
        return watch(dir, { recursive: true }, () =>
          emitSoon(topic as AgentEventTopic),
        )
      }),
  )

  const events = () => {
    let self: ReadableStreamDefaultController<Uint8Array>
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          self = controller
          listeners.add(controller)
          // A comment: Bun sends the headers with the first bytes
          controller.enqueue(encoder.encode(': open\n\n'))
        },
        cancel() {
          listeners.delete(self)
        },
      }),
      {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      },
    )
  }

  const send = (ws: ServerWebSocket<unknown>, message: ServerMessage) =>
    ws.send(JSON.stringify(message))

  const broadcast = (message: ServerMessage) => {
    for (const ws of clients) send(ws, message)
  }

  const keep = (chunk: Uint8Array) => {
    output.push(chunk)
    outputBytes += chunk.byteLength
    while (outputBytes > REPLAY_BYTES && output.length > 1) {
      outputBytes -= output.shift()!.byteLength
    }
  }

  const start = (message: Record<string, unknown>) => {
    if (run?.status === 'running') {
      return { error: `local-env ${run.command} is already running` }
    }
    if (!isCommand(message.command)) return { error: 'Unknown command' }
    const command = message.command
    const args = runArguments(command, message.template)
    if (!args) return { error: `Not a run of local-env ${command}` }
    run = {
      command,
      template: command === 'deploy' ? args[0]! : null,
      status: 'running',
      exitCode: null,
      startedAt: new Date().toISOString(),
    }
    output = []
    outputBytes = 0
    // Clients clear their screen: a new run
    broadcast({ type: 'state', run, replay: false })
    emit('run')

    const pty = new Bun.Terminal({
      cols: size(message.cols, 100),
      rows: size(message.rows, 30),
      data(_terminal, chunk) {
        const copy = new Uint8Array(chunk)
        keep(copy)
        for (const ws of clients) ws.sendBinary(copy)
      },
    })
    terminal = pty
    const proc = Bun.spawn(argv(command, args), {
      terminal: pty,
      // What xterm.js draws: 256 colors, and 24-bit ones, which the title's
      // gradient needs (utils/brand.ts)
      env: {
        ...process.env,
        ...env,
        // The run is in the dashboard, not in your terminal: it logs in to
        // nothing (logins/session.ts)
        LOCAL_ENV_FROM_DASHBOARD: '1',
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
      },
    })
    child = proc
    const current = run
    void proc.exited.then((exitCode) => {
      // The pty may still hold the last output: let it arrive first
      setTimeout(() => {
        pty.close()
        if (terminal === pty) terminal = null
        if (child === proc) child = null
        current.status = 'exited'
        current.exitCode = exitCode
        broadcast({ type: 'state', run: current, replay: false })
        emit('run')
        onRunExit?.(current)
      }, 50)
    })
    return { error: null }
  }

  const handle = (ws: ServerWebSocket<unknown>, raw: string | Buffer) => {
    let message: Record<string, unknown>
    try {
      message = JSON.parse(String(raw))
    } catch {
      return
    }
    if (message.type === 'start') {
      const { error } = start(message)
      if (error) send(ws, { type: 'error', message: error })
    } else if (message.type === 'input') {
      if (terminal && typeof message.data === 'string') {
        terminal.write(message.data)
      }
    } else if (message.type === 'resize') {
      terminal?.resize(size(message.cols, 100), size(message.rows, 30))
    }
  }

  const server = Bun.serve({
    port,
    hostname,
    fetch(request, server) {
      const auth = request.headers.get('Authorization') ?? ''
      if (!sameToken(auth, `Bearer ${token}`)) {
        return new Response('Unauthorized', { status: 401 })
      }
      const { pathname } = new URL(request.url)
      if (pathname === '/status') {
        return Response.json({ version, run } satisfies AgentStatus)
      }
      if (pathname === '/events') {
        // Open until either side goes: no idle timeout
        server.timeout(request, 0)
        return events()
      }
      if (pathname === '/logins' && logins) {
        return logins().then(
          (report) => Response.json(report),
          (error: unknown) =>
            Response.json(
              { error: error instanceof Error ? error.message : String(error) },
              { status: 500 },
            ),
        )
      }
      if (pathname === '/host-routes' && hostRoutes) {
        return Response.json(hostRoutes())
      }
      if (pathname === '/skills/content' && skills) {
        const name = new URL(request.url).searchParams.get('name') ?? ''
        const content = skills.content(name)
        return content === null
          ? new Response('Not found', { status: 404 })
          : Response.json({ content })
      }
      for (const [prefix, topic, inputError] of [
        ['skills', skills, 'SkillsInputError'],
        ['mcp', mcp, 'McpInputError'],
      ] as const) {
        const response = topicResponse(
          request,
          pathname,
          prefix,
          topic,
          inputError,
        )
        if (response) return response
      }
      if (pathname === '/terminal') {
        if (server.upgrade(request, { data: null })) return undefined
        return new Response('Expected a WebSocket', { status: 426 })
      }
      return new Response('Not found', { status: 404 })
    },
    websocket: {
      open(ws) {
        clients.add(ws)
        send(ws, { type: 'state', run, replay: true })
        for (const chunk of output) ws.sendBinary(chunk)
      },
      message: handle,
      close(ws) {
        clients.delete(ws)
      },
    },
  })

  return {
    port: server.port!,
    isBusy: () => run?.status === 'running',
    // The run goes with the agent: its pty is gone
    stop: async () => {
      for (const watcher of watchers) watcher.close()
      for (const timer of bursts.values()) clearTimeout(timer)
      for (const listener of listeners) {
        try {
          listener.close()
        } catch {
          // Already cancelled
        }
      }
      listeners.clear()
      child?.kill('SIGHUP')
      terminal?.close()
      await server.stop(true)
    },
  }
}
