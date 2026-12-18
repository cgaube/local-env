# Host routes

## What it does

A server that runs on the Mac, not in Docker, gets a name like
`https://myapp.dev.test`, with the same proxy and certificate as a container.
The project's own start script (a Vite plugin, a Puma hook, a shell script)
tells local-env its port with `local-env proxy add <name> <port>`. local-env
finds the process that listens on the port (`lsof`), and the route ends when
that process ends. `local-env proxy remove <name>` removes one, and
`local-env proxy routes` lists them with the containers' routes.

The user guide has the commands and the examples:
[Servers on your Mac](../docs/1-user-guide/10-servers-on-your-computer.md).

## How it works

```mermaid
sequenceDiagram
  participant script as Start script
  participant cli as local-env proxy add
  participant file as host-routes.json
  participant nginx as nginx-proxy (njs)
  participant agent as dashboard agent (Mac)
  script->>cli: myapp 3000
  cli->>file: write (own lock, atomic)
  nginx->>file: read when a request comes in (kept 250 ms)
  nginx->>nginx: myapp.dev.test -> host.docker.internal:3000
  agent->>file: the file changed (a new pid to watch), or a watched pid ends: remove routes of dead pids
```

No route is in nginx's config, so a route never reloads nginx.
`services/proxy/config/routes.js` (njs, nginx's own JavaScript) maps the `Host`
of each request to an upstream, from two files in `volumes/proxy`:
`host-routes.json` (the Mac, written by `proxy add`) and `upstreams.json`
(containers, written by proxy-connector). proxy-connector also writes
`routes.conf`, which holds only the domain's certificate and the one server that
answers every host, so nginx reloads when the domain changes and for nothing
else. `apps/cli/src/core/host-routes.ts` holds the file, the lock, the liveness
check and the clash rules; the agent's sweep is in
`apps/cli/src/commands/agent.ts`.

The dashboard's Routes page shows both kinds. Container routes come from
`routes.json` as before. The servers of the Mac come from the dashboard agent
(its `hostRoutes` topic, `GET /host-routes`): the agent runs on the Mac, where
it watches `volumes/proxy` and says when `host-routes.json` changed, which the
dashboard's container can't see on every Docker engine.

## Rules

- A name has one owner. `proxy add` fails when another live process holds it,
  and names the owner. It never moves a name silently. Only `proxy remove` takes
  one over. There is no `--force` and no `--wait`.
- A route is alive when its pid runs **and** has the start time that was saved
  (`ps`, always run with `LC_ALL=C`: the agent and a terminal can have another
  language, and `Wed 16 Dec` is not `Wed Dec 16`): a pid can be reused. A dead
  owner never blocks a name.
- The same pid may add its name again (a new port). A route always has a
  process: the one that listens on its port.
- `proxy add` and `proxy remove` are `background` commands that take no command
  lock: scripts call them at each start, and a long `install` must not make a
  server wait. The file has its own short lock, and is written whole (temp file,
  rename) because the connector reads it.
- `--quiet` hides the output, never an error.
- proxy-connector never reads `host-routes.json`: `routes.json` lists containers
  only, so `status`, the dashboard and its Docker page need no filter.
  `proxy routes` reads both files itself.
- A container wins a name that both have (`routes.js`).
- njs is not all of JavaScript: no `for…of`, no `catch` without a name. nginx
  refuses to start with either, so `nginx -t` on the image is the test.
- A host with no route gets a 404 and a static page (`no-route.ts`), written by
  the connector beside `routes.conf`. The page loads nothing from outside, so it
  reads when the dashboard is down. Keep the 404: scripts rely on it.

## Why

- **The script registers, not a source.** The port is chosen when the server
  starts (Vite moves to 5174 when 5173 is taken), so a list in a source can not
  know it.
- **The listener on the port, not a wrapper.** A wrapper (`proxy run -- cmd`)
  makes local-env the parent of the dev server: signals, process trees, the
  terminal and exit codes become its problem. A Vite plugin or a Puma hook runs
  inside the server and can not use a wrapper anyway. A script gives a port,
  never a pid: `lsof` finds the process (the first of a server with workers). It
  fails when nothing listens or only `::1` does, which turns a silent 502 into
  an error.
- **The wait follows the starter, not a number.** A server can take minutes to
  boot. `proxy add` runs in the background of the script (`proxy add … &`, then
  `exec server`), so it waits as long as its parent runs: when that ends, the
  server will not come. Ten minutes only stops a server that neither listens nor
  ends. After 2 seconds it prints a line, so a wrong port is not a hang. It asks
  `lsof` (50 ms of CPU each) every 0.2 seconds at first, then every 1 and 2
  seconds, so a long boot costs almost nothing. There is no `--while <pid>`: a
  route that exists before the server listens was a 502 window, and a second way
  to say the same thing.
- **The agent cleans up.** Checking pids needs a process on the Mac:
  proxy-connector runs in a container and can not see them. The agent watches
  the pid of each route with kqueue (`core/process-exit.ts`, through `bun:ffi`),
  and sweeps the moment one ends. The sweep also runs when `host-routes.json`
  changes (the agent already watches that folder for the dashboard): that is how
  the pid of a new route gets watched, with no timer. Where kqueue is not there
  (not macOS, or the watcher failed: the agent log says so), a dead route stays
  until the next change of the file. kqueue only triggers the sweep, which still
  checks the start time, so a reused pid is never taken for the server.
- **nginx reads the file, not the connector.** On Lima's virtiofs (Colima), file
  events from the Mac never reach a container, as the dashboard's
  `watch(TOOLS_DIR…)` comment says, so a watcher in the connector would stay
  silent and a poll was the only way. Reading the file when a request comes in
  needs neither, and a write is seen on the next request. Kept 250 ms in a
  shared dictionary (`js_shared_dict_zone`), it costs the same as a route in the
  config (13,000 requests per second either way, against 4,700 reading the file
  each time).
- **No reload for a route.** Open-source nginx has no API: a route in the config
  means writing the file and sending `HUP` for each change. With the routes in a
  file njs reads, only the domain (a certificate path) is in the config.
- **The name is an error, not a replace.** Moving the traffic of a running
  server to another one would be silent and hard to see.
- **Two files, not one list.** The CLI runs on the Mac and reads
  `host-routes.json` itself, nginx reads it too, and the connector has nothing
  to do with it: no poll, and no `routes.json` rows for the dashboard to hide.
  The price is that containers cannot reach a server of the Mac by its name (the
  connector gives the proxy a network alias for each container host, and a
  change of aliases reconnects the proxy); they use `host.docker.internal`.
- **No IPv6 work.** The proxy reaches the Mac through the VM's IPv4 gateway
  (`host.docker.internal`), so a server on `::1` only gets a 502. One setting in
  the app fixes it (`127.0.0.1`), and the docs say so; a relay per route would
  be a process to manage.
- **Docs, not a package or a command that edits projects.** local-env does not
  know the user's language. The examples cover Vite, Ruby and shell.

## Limits

- Tested on Colima. Docker Desktop and OrbStack also give the proxy
  `host.docker.internal`, but are not tested.
- A missed file event (`fs.watch` can drop one under load) leaves a new route
  unwatched, so its end is seen only at the next change of the file or restart
  of the agent. There is no timer, with or without kqueue.
- Without the dashboard agent (`local-env start`), routes of ended processes
  stay (a 502) until the next `proxy add` or `proxy remove`.
- A server that starts again while the old one is still stopping gets the clash
  error, and must start once more.
- A new route is live about 30 ms after `proxy add` when nginx has not read the
  file for a second, and up to a second when it has: Lima's virtiofs caches file
  attributes for about that long. The same for a route that ends.
- A container cannot reach a server of the Mac through its `*.dev.test` name:
  there is no alias for it.
- kqueue waits in a worker, a second entry of `bun build` (`compile` in
  `package.json`). In the binary Bun stores it at `core/exit-worker.js` under
  `src/`, and `process-exit.ts` names that path: a change of entries must follow
  it, or the watcher silently falls back to nothing (the agent log shows a
  problem it can detect), and routes of ended servers stay until the next change
  of the file.
- Servers that listen on `::1` only are not reached.
