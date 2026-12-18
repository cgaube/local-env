# Troubleshooting

## Start with doctor

```sh
local-env doctor
```

It checks the DNS, the certificate, the proxy, Dockhand, your sources, their
apps, your logins, your AI skills and your MCP servers. Each problem comes with
what to do.

## A site does not open

- **The name does not resolve** (`https://mail.dev.test` is not found): the DNS
  is broken. Run `local-env setup` again: it repairs only what is broken.
- **The browser warns about the certificate:** run `local-env start`. It renews
  a certificate that is expired, or that is for another domain. If the warning
  stays, run `local-env setup`.
- **The page says "502" or does not load:** the container is stopped, or it does
  not listen on its `VIRTUAL_PORT`. Look at it in Dockhand. For a server that
  runs on your computer, see
  [A 502 on a new route](10-servers-on-your-computer.md#a-502-on-a-new-route).

## An app does not start: "network … not found"

Older versions of local-env removed their `local-env` network on
`local-env stop`. A container that was stopped then still points to the network
that was removed. Run `local-env start`, then remove the old network from the
container, and start it:

```sh
docker network disconnect -f local-env <container>
docker start <container>
```

local-env attaches it to the network again when it starts.

## "Outdated core services"

The services of local-env run an older version than the CLI: you updated
local-env, but did not restart them. Run `local-env start`.

## "local-env … is running: wait for it to end"

Only one command that changes local-env runs at a time: another one runs, in
another terminal or from the dashboard. Wait for it to end, then run your
command again. `local-env status` and `local-env doctor` run at any time.

If no other command runs, it was stopped by force: run your command again after
10 seconds.

## The install of a tool fails

- Read the task that failed: local-env shows its error under the tool.
- `local-env install --verbose` shows the full output of Ansible.
- **"not logged in"**: a tool reads a secret, and your session ended. Run the
  command that the message gives: see [Log in to your accounts](5-logins.md).
- **"A tool needs your sudo password"**: the tool uses sudo, and local-env did
  not see it. Tell the team of the source, with the name of the tool.

## The dashboard cannot install

The **Install** button needs the dashboard agent, which `local-env start` and
`local-env update` start. Run `local-env start`, then try again.

## Start again from zero

```sh
local-env reset
```

It removes everything that local-env created: its services, its data and its DNS
setup. It asks before it removes the certificate authority of mkcert, which
other projects can use. It keeps the telemetry log and install id
(`~/.local-env/volumes/telemetry`): delete that folder by hand to remove them.
Then run `local-env setup`.
