<h1 align="center"><img src=".github/logo.svg" width="96" height="96" alt=""> <br/>local-env</h1>

A local development environment for macOS. Your team describes its tools,
services and AI skills once, in a git repo, and local-env sets them up on every
Mac:

- **HTTPS proxy**: every container with `VIRTUAL_HOST=name` is served at
  `https://name.dev.test` with a trusted local certificate. No network setup is
  needed.
- **Dashboard**: `https://local-env.dev.test` shows what needs your attention,
  what runs, your sources and their logins, the routes, your tools and your AI
  skills.
- **Docker apps**: the dashboard's **Docker** page lists the Docker templates of
  your sources. **Deploy** installs one, with its registry logins and secrets.
  [Dockhand](https://github.com/Finsys/dockhand) runs them, at
  `https://docker.dev.test`. `local-env update` brings template changes and
  keeps your own edits.
- **Tools and profiles**: the Ansible roles of your sources (Git, Node.js…).
  Pick a profile or single tools in the dashboard, then `local-env install`
  installs them on your Mac.
- **AI skills**: the skills of your team for Claude Code, Codex, Cursor and
  more. Pick them on the dashboard's **Skills** page. local-env installs them
  for every agent on your Mac, and `local-env update` keeps them current.
- **Logins and secrets**: `local-env login` signs you in to the accounts your
  sources need (registries, AWS, Vault). Secrets are read from your company's
  vault when needed, never stored by local-env.
- **Sources**: git repos of Docker templates, Ansible roles and lists of skill
  repositories. The CLI ships none: add your team's with
  `local-env sources add`, or set up a new Mac with `local-env onboard`.

---

## Install

Requires a Mac with Apple Silicon, Homebrew and a Docker engine with Docker
Compose v2 (see
[the requirements](https://cgaube.github.io/local-env/user-guide/install)).

```sh
brew install cgaube/tap/local-env
```

The binary is also attached to every
[release](https://github.com/cgaube/local-env/releases/latest), with its
`SHA256SUMS`.

Then set it up and start it:

```sh
local-env setup    # wildcard DNS (dnsmasq) + certificates (mkcert), asks for sudo,
                   # then offers to start: proxy, dashboard, Dockhand and the catalog server
local-env sources add https://github.com/cgaube/local-env-templates-example   # your team's source, or the example
```

Open `https://local-env.dev.test/docker` and deploy an app.

`setup` is safe to re-run: it only redoes what changed or broke. With `--yes`,
it doesn't start local-env: run `local-env start`. local-env keeps its config,
certificates and Dockhand data in `~/.local-env` (or `$LOCAL_ENV_HOME`).

### From source

With [mise](https://mise.jdx.dev), which installs the tools pinned in
`mise.toml` (Bun, uv):

```sh
mise install
bun install          # also builds ./local-env
./local-env setup
```

## Documentation

The [docs site](https://cgaube.github.io/local-env) has everything:

- [User guide](https://cgaube.github.io/local-env/user-guide/install): every
  command, tools, logins, AI skills, troubleshooting
- [Write a source](https://cgaube.github.io/local-env/write-a-source/source-repo):
  Docker templates, tools, profiles, variables, secrets and AI skills. Start
  from the
  [template repo](https://github.com/cgaube/local-env-templates-example): **Use
  this template** on GitHub
- [How local-env works](architecture/README.md): each feature, and why it works
  that way, for the people who change local-env

The site is built from [`docs/`](docs): change it there, with a pull request.

## License

[MIT](LICENSE)
