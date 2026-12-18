# Install local-env

You need a Mac with Apple Silicon, Homebrew, and a Docker engine with Docker
Compose (`docker compose`, version 2).

## The Docker engine

Any Docker engine for macOS works when it gives:

- the `docker` CLI, with Docker Compose v2 (`docker compose`, not the old
  `docker-compose`): local-env runs its services with it;
- the socket `/var/run/docker.sock`, which containers can mount;
- `host.docker.internal`, which reaches the computer's own `127.0.0.1` from the
  containers and from the image builder. The dashboard reaches the dashboard
  agent there, and templates that build an image get their files there.

## Install and set up

> [!TIP]
> Your company may give you one command that does all of this page: it installs
> Homebrew and local-env, adds your team's source and asks for your profile.

```sh
brew install cgaube/tap/local-env
local-env setup
```

`setup` asks for the settings, then does the work:

- It sets up a wildcard DNS for the domain (`dev.test` by default) with dnsmasq.
  Every name of the domain then points to your computer.
- It creates a certificate with mkcert, which your computer trusts.
- It installs Ansible for the tools of your sources: its own `ansible-core`,
  with uv, in `~/.local-env`. It does not use or change an Ansible that you
  installed yourself.
- It asks whether local-env may send anonymous usage and errors to its
  maintainer (yes by default; see [Telemetry](8-telemetry.md)).
- It offers to start local-env: the proxy, Dockhand, the dashboard and the
  server of the templates.

It asks for your password (sudo) for the DNS and the certificate. You can run
`setup` again at any time: it only does again what changed or broke. With
`--yes`, it asks nothing and does not start local-env: run `local-env start`.

## Add your team's source

```sh
local-env sources add https://github.com/acme/local-env-templates
```

Your team gives you the URL. A source can also be a git repo on your computer
(`~/Projects/my-templates`). To try local-env without one, add the example
source:
`local-env sources add https://github.com/cgaube/local-env-templates-example`.
If the source needs a login (a registry of private images), local-env asks for
it now: see [Log in to your accounts](5-logins.md).

> [!WARNING]
> Add only the sources that you trust. A source's tools are Ansible roles (that
> is how a source writes a tool) and run on your computer as you, and with
> `sudo` when they ask for your password. They can change any file, and install
> any program. Use the source that your team gives you, and read the tools of
> any other source before you add it.

Then:

- Open `https://local-env.dev.test/apps`, and deploy an app: see
  [Deploy apps](3-apps.md).
- Open `https://local-env.dev.test/profiles`, and pick the profile of your job.
  Then run `local-env install`: see [Install tools](4-tools.md).

## Where local-env keeps its files

In `~/.local-env` (or `$LOCAL_ENV_HOME`): its settings (`config.json`), the
certificates, the clones of the sources and the data of Dockhand. local-env
writes no other files, except the AWS profiles of your logins in
`~/.aws/config`.

## From the source code

For the people who change local-env. With [mise](https://mise.jdx.dev), which
installs the tools that `mise.toml` pins (Bun, uv):

```sh
mise install
bun install          # also builds ./local-env
./local-env setup
```
