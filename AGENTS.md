# Repository Guidelines

## Project Structure

One package: the root `package.json` holds every dependency and script. `apps/`
holds what we build:

- `apps/cli/` is the CLI and its tests. `src/` and `tests/` below are in it.
- `apps/web/` is the dashboard's web app: Vite, React, TanStack Router and
  shadcn (`components.json`, at the root: base-ui, nova, lucide). It is never
  released on its own: `bun run compile` builds it into
  `services/dashboard/public/` (gitignored), which the CLI ships.
- The root holds the core stack the CLI ships, `compose.yaml` and `services/`
  (the Docker images), and the shared tooling: oxlint, oxfmt, lefthook, mise,
  changesets, `bunfig.toml` and `tsconfig.base.json`, which the `tsconfig.json`
  of each folder extends.
- Imports use the aliases of `tsconfig.base.json` (`paths`), which Bun, its
  bundler, Vite and tsc all read, never `./` or `../`: `#services/*`
  (`services/`), `#cli/*` (`apps/cli/src`), `#ui/*` (`apps/web/src`),
  `#cli-tests/*` (`apps/cli/tests`), `#ui-tests/*` (`apps/web/tests`) and
  `#package.json`. Three exceptions stay relative, as they load without the
  aliases: `services/` (each service runs in a container with only its own
  folder), `apps/web/vite.config.ts`, which imports no code of the CLI, and the
  docs site (`docs/.vitepress/`; tests import it as `#docs/*`).

- `apps/cli/src/main.ts` is the CLI entrypoint (commander). Commands are in
  `src/commands/`: `local-env --help` lists them. Hidden ones: `onboard` (a
  company's onboarding script runs it once Homebrew and local-env are installed;
  `docs/2-write-a-source/6-onboard-your-team.md`), `agent`, `telemetry-flush`
  and `ui`. `update` upgrades local-env with Homebrew first, then hands over to
  the new version (`src/core/self-update.ts`; a checkout skips it).
- `~/.local-env` (or `$LOCAL_ENV_HOME`) is the home folder: `HOME_DIR` in
  `src/core/paths.ts`. Before each command, `src/core/home.ts` writes the
  shipped files (`compose.yaml`, `services/`) there; the
  `src/core/shipped-files.ts` macro embeds them at build time. Runtime state
  (`config.json`, `volumes/`, certificates) lives only there. When
  `LOCAL_ENV_HOME` points at a checkout, its files are used in place:
  `LOCAL_ENV_HOME=. bun run local-env start` runs your working tree.
- `src/core/settings/` defines each `config.json` setting once (`parse`, `ask`,
  `apply`). `local-env setup` asks for all of them and applies them;
  `local-env config set` applies one. `apply` must be idempotent.
- Each command that runs something is a `LocalEnvCommand`
  (`src/utils/command.ts`), not a plain commander `Command`: its info says
  whether it changes local-env (`changesState`, required), runs in the
  background, is hidden, or recreates the core services. A test checks every one
  is (`tests/e2e/commands.test.ts`).
- One command that changes local-env runs at a time: `main.ts` takes the command
  lock for each `changesState` command (`architecture/command-lock.md`).
  `update` hands its lock to the new version (`LOCAL_ENV_COMMAND_LOCK_HELD`).
- Commands never call `process.exit()`: they throw with `exit(code)` or, in a
  `catch`, `fail(message, error)` (`src/utils/exit.ts`; a cancelled prompt
  throws too). `main.ts` ends every command in one place, `endCommand`, after
  `parseAsync()` resolves or rejects: the lock, telemetry, the frame. A `catch`
  that wraps a question rethrows an `ExitError` (`isExitError`). Only a signal
  handler and the agent exit by themselves: `main.ts`'s closes the frame with
  "Cancelled" and exits with 128 + the signal (`exitOnSignal`);
  `run-folder.ts`'s cleans up first, and `main.ts`'s steps aside.
- `src/utils/` holds shared helpers: logger, exec, brew, dnsmasq, prompts.
  `logger.callout(level, text)` (info, success, warn, error) is for what must
  not be missed; `logger.box` for summaries. `local-env ui`, hidden from
  `--help`, shows every piece of the output, ours and clack's, drawn by the real
  code (`src/commands/ui.ts`; `--prompts` runs the questions too). Add a new
  piece there.
- Before each command, `src/core/update-check.ts` says when a newer version can
  be installed (it reads the Homebrew formula, at most once a day). A checkout
  skips it, except in tests, which point `LOCAL_ENV_FORMULA_URL` at a fake.
- `src/core/certificate.ts` checks the mkcert certificate and renews it;
  `src/core/dns.ts` sets up dnsmasq and `/etc/resolver` and skips sudo when they
  are already correct (`architecture/wildcard-dns.md`). `start` and `update`
  call them.
- `src/telemetry/` writes the telemetry log and sends it
  (`architecture/ telemetry.md`: the format, the destinations, why). Rules:
  every signal is logged whatever the setting, and each line says whether the
  maintainer may get it; only the CLI changes the setting (the dashboard has no
  switch); a source never configures telemetry; local-env gives the environment
  (a checkout is `development`), never a config file. The tests get
  `DO_NOT_TRACK=1`; `tests/support/fake-otlp.ts` is an OTLP receiver (`env` is a
  company's endpoint, `maintainerEnv` points PostHog at it).
- `compose.yaml` defines the core stack: `nginx-proxy`, `dockhand`,
  `catalog-server`, `proxy-connector`, `dashboard`. The CLI always passes
  `-f <home>/compose.yaml`. The core services have `restart: 'no'`: after a
  reboot, `local-env start` brings them back with the dashboard agent. Its
  network, `local-env`, is `external`: `runCompose` creates it before each `up`
  (`src/core/network.ts`), so `stop` leaves it, and the stopped apps attached to
  it can still start. `reset` removes it.
- The dashboard agent (`local-env agent`, hidden) runs `install`, `update`,
  `deploy` and `skills update` for the dashboard, in a pty, on the Mac. `start`
  and `update` spawn it detached (`src/core/agent.ts`); `stop` and `reset` end
  it. It listens on `127.0.0.1:17081` (`LOCAL_ENV_AGENT_PORT`; tests give `0`)
  and wants the token in `volumes/agent/token`, which only the dashboard mounts.
  It also watches `volumes/` and `~/.agents/skills` and streams each change on
  `GET /events`, because on some engines (Lima) the Mac's file events never
  reach the container. The messages are in
  `services/dashboard/agent-protocol.ts` (`architecture/dashboard-terminal.md`).
- `services/proxy/` builds the nginx proxy (plain `nginx:alpine`) and includes
  `volumes/proxy/routes.conf`. Certificates are generated into
  `services/proxy/certs/` in the home folder by `local-env setup`.
  `services/proxy-connector/connector.ts` turns running containers with a
  `VIRTUAL_HOST` into routes: it attaches them to the proxy network, writes
  `routes.conf`, `routes.json`, `services.json` and `projects.json`, and reloads
  nginx.
- `services/catalog-server/server.ts` serves the `docker/` folder of every
  source: the build contexts and the compose files Dockhand and the CLI read.
- `services/dashboard/` serves the dashboard at `https://local-env.dev.test`:
  `server.ts` serves the app built from `apps/web` (`public/`) and streams its
  data on `/api/events`. Its Docker page and `local-env deploy` are the catalog
  of the sources' stack templates (`architecture/docker-catalog.md`). A core
  service with a `local-env.app` label gets a link in the sidebar.
- In `apps/web/src`, `components/ui/` holds the shadcn components, as the CLI
  adds them (`bunx --bun shadcn@latest add <name>`, from the root: it needs a
  `package.json` beside `components.json`). Everything else is in
  `features/<feature>/`: one folder per component with an `index.ts` that
  re-exports it, and the feature's logic beside them. `lib/` is for helpers
  shared by features. `features/layout/navigation.ts` lists the sidebar. The
  routes are files in `routes/` (TanStack Router's file-based routing) that only
  map a path to a page of `features/`. The Vite plugin generates
  `routeTree.gen.ts` from them, on `dev`, `build:web` and the tests; it is
  committed, so typecheck runs without a build, and oxlint and oxfmt skip it.
- `src/sources/` clones, pulls and removes sources: git repos cloned into
  `volumes/sources/<name>`. A source's manifest, `local-env.yml` at its root,
  gives its `name` (unique), `label`, `logins`, `secrets`, `skills` and
  `bootstrap` (`services/dashboard/source-manifest.ts`, shared with the
  dashboard; `architecture/source-manifest.md`). `schemas/source-manifest.json`
  is its JSON schema: a new login type or field goes there too (a unit test
  compares the types). Bootstrap roles make the Mac ready for the logins, so
  they run before them and get no secret (`architecture/source-bootstrap.md`).
- `src/providers/<name>/` installs one kind of source content through its app.
  Today only `docker` (Dockhand, reads `docker/`; `steps/` are idempotent
  provisioning steps run on every `start`). Each provider implements `Provider`
  from `src/providers/types.ts` and is listed in `src/providers/index.ts`.
- Tools are the Ansible roles of the sources (`ansible/<collection>/roles/`); a
  profile is a role tagged `profile` (`architecture/tools-and-profiles.md`).
  `services/dashboard/tools.ts` and `role-graph.ts` list them and walk their
  dependencies, for the dashboard and the CLI. State is in `volumes/tools/`: the
  dashboard writes `picked.json`, `profile.json` and `variables.json`;
  `local-env install` writes `installed.json` and `stacks.json` too. Rules:
  - `install` runs `ansible-playbook` on the Mac, as the user, with local-env's
    own pinned Ansible (`src/core/ansible.ts`, in `volumes/ansible/`), never
    Homebrew's `ansible` or the `PATH`'s. It writes its own playbook into a run
    folder only the user can read (`src/core/run-folder.ts`), removed when the
    run ends, on SIGINT, SIGTERM and SIGHUP too.
  - The sudo password goes to Ansible's stdin and is never on the disk. Secrets
    go through a named pipe of the run folder (`src/core/secret-pipe.ts`).
  - local-env never uninstalls: it forgets the tools no longer wanted.
  - Ansible prints JSON events through local-env's own callback
    (`src/core/ansible-callback/local_env.py`), which
    `src/core/playbook-output.ts` draws with clack. Tests fake Ansible with
    `tests/support/factories/ansible.ts`.
  - The dashboard runs nothing on the Mac itself: it asks the dashboard agent.
- AI skills (`architecture/skills.md`): a source lists skill repositories in its
  manifest; only a profile or a pick makes one wanted. `apps/cli/src/skills/`
  installs them with the Vercel `skills` package, used as a library:
  `library.ts` is the only module that imports it, every call is global with its
  telemetry off, and git never prompts. Never touch a skill that local-env did
  not install (`volumes/skills/installed.json` records the ones it did).
  `plan.ts` is pure. A skill change writes a `skill` log record that only the
  company's endpoint gets. Tests run the real library on local git repositories
  with a temporary `HOME` (`tests/support/skills.ts`): Bun's `os.homedir()`
  reads `HOME` only at start, so never test it in-process.
- `volumes/` in the home folder holds runtime data: the Dockhand database, the
  sources, the tools, the skills and the dashboard agent's files.

## Docs (the site)

- `docs/` is the docs site (https://cgaube.github.io/local-env), in two
  sections: `1-user-guide/` (the guide for users) and `2-write-a-source/` (the
  guide for source authors); `index.md` is its home. VitePress builds it
  (`docs/.vitepress/`: `config.ts`, and `sidebar.ts`, which builds the sidebar
  from the folders), and `.github/workflows/docs.yml` publishes it to GitHub
  Pages with each release (`release.yml` calls it once the version is released,
  so a merged docs change waits for the next release; run it by hand to publish
  sooner). Its theme (`theme/style.css`) takes the logo's colors, and the logo
  is `docs/public/logo.svg`, a copy of `.github/logo.svg`. A page is named by
  its `# ` title; a number before a dash orders the folders and files and is not
  in the URLs (`1-user-guide/1-install.md` is `/user-guide/install`). Links
  between pages are relative links to the `.md` files, numbers included, so they
  work on GitHub too. `bun run docs:dev` serves it with hot reload;
  `bun run docs:build` (in CI) fails on a link to a page that does not exist.
  Write `{{ }}` only in code: VitePress reads it as Vue elsewhere.
- A change that users or source authors see updates their guide in the same pull
  request.

## Feature docs

- `architecture/` (not on the docs site) holds one file for each feature, for
  the people and the agents that change local-env: what it does (short, with
  links to the guides), how it works (one Mermaid diagram at most) and why, then
  its limits. Its `README.md` gives the sections and the rules, and lists the
  files. Do not add file lists, endpoint lists or step-by-step flows to these
  files: the code and its comments give them.
- A new feature adds its file in the same pull request as its code. A change to
  a decision or a limit updates its file. Read the file of a feature before you
  change it: its "Why" section gives the decisions.

## Sources

`docs/2-write-a-source/` is the guide for source authors. Update it with any
change to how templates, tools, logins or secrets are written, linked or
updated.

- The CLI ships no templates. Sources hold them: `docker/templates.json` is a
  Portainer template list whose stack entries point to
  `docker/<folder>/compose.yaml`; roles are in `ansible/<name>/`.
  `catalog-server` serves the list with those entries pointed at itself. Users
  deploy them from the dashboard's Docker page (`local-env deploy`), not from
  Dockhand's Templates page, which can't give a stack its secrets: the
  provisioning steps hide that page (`steps/sidebar.ts`) and remove the lists
  local-env registered there before (`steps/template-sources.ts`).
- Templates are plain Portainer templates: nothing local-env specific. A
  deployed stack is linked to the template with the same top-level compose
  `name:`, so templates that should get updates need a unique `name:`. Stacks
  without a matching name (container templates, `"type": 1`) are matched by
  image: `sources sync` asks once and records the answer; `update` doesn't ask.
  The user can apply a change, skip that version (`skip` in the link), or unlink
  the stack (`{ "ignored": true }`, which wins over a matching `name:`).
  `sources links --forget <stack>` undoes both. The deployed version of each
  stack is in `volumes/template-links.json`, and `catalog-server` saves every
  compose version it serves in `volumes/template-snapshots/`: `update` and
  `sources sync` use the deployed version as the base of a three-way merge, so
  users' own edits are kept (`src/providers/docker/template-link.ts`,
  `template-sync.ts`).
- Templates declare no network and set `VIRTUAL_HOST: <name>` (and
  `VIRTUAL_PORT` if the image exposes more than one port). `proxy-connector`
  attaches every container with a `VIRTUAL_HOST` to the `local-env` network,
  where only the container name is registered, so service names like `db` don't
  clash between stacks. A short name gets the configured domain.
- Routed containers also join `local-env-hosts`, where `proxy-connector` gives
  nginx every routed host as an alias: containers can call
  `https://<host>.<domain>`. They trust the certificate once the mkcert CA is
  mounted (`SSL_CERT_FILE`).
- Use moving image tags (`latest`, a major version) so Dockhand auto-update can
  pull new images.
- A relative `build:` builds when Dockhand deploys it. `catalog-server` rewrites
  it to a git URL on `127.0.0.1:17080` (`host.docker.internal` for Docker's
  builder) and serves a single-commit copy of each source from
  `volumes/build-contexts/`. The CLI applies the same rewrite to compare
  templates with stacks (`services/catalog-server/template-compose.ts`).
  `update` redeploys stacks whose build folders changed
  (`src/providers/docker/stack-builds.ts`).
- `${HOST_HOME}` in a template is replaced with the Mac home folder
  (`catalog-server` gets it as `HOST_HOME: ${HOME}`): Dockhand's `~` is its own.
- Logins (`architecture/logins.md`): a source lists the accounts it needs in the
  `logins` of its manifest, each with a `type`. `src/logins/` reads them: a
  `LoginType` per file (`types.ts`), `declared.ts`, `state.ts` ("don't ask
  again", in `volumes/logins.json`), `index.ts` (the types, and the check that
  `sources add` runs). A `registry` login is for private images
  (`registryLoginsStep`, `registryTokensStep`); a registry login with
  `login: <login>` gets its tokens from that session login (`registryToken`).
  The CLI only changes the Dockhand registry of a full host (`ghcr.io`, not
  `ghcr.io/team`), and never shows, stores or passes a token on a command line.
- `aws` and `vault` logins are for the secrets of roles and stacks: local-env
  keeps no secret, the vendor's CLI keeps the session. A `SessionLoginType`
  describes its CLI as data, and `session.ts` runs it. The manifest maps secrets
  by the name of the variable each fills; a role gets the ones it declares as
  inputs or asks for (`secrets:` in its `local-env.yml`), and only from its own
  source. `src/logins/wanted.ts`, on top of `prepare.ts` (which serves any
  consumer, a role or a stack), resolves the logins and secrets of a run before
  the sudo password, and one that cannot be read stops it before anything runs.
  A Docker stack gets its secrets the same way
  (`src/providers/docker/stack-secrets.ts`, saved in Dockhand as secret
  variables).

## Build, Test, and Development Commands

- This repository uses Bun, not npm, pnpm or yarn. `mise.toml` pins its version
  (and uv's, for `test:ansible`); `mise install` sets them up, and CI uses the
  same file through `jdx/mise-action`. No Node: the changesets scripts run its
  CLI on Bun (`bun --bun x changeset`), even where a Node is installed (CI's
  runners).
- `mise install` also installs lefthook and the git hooks (`lefthook.yml`).
  Before a commit, the hooks fix the staged files with oxlint and oxfmt; before
  a push, they run `bun run check`.
- `dependencies` is what the binary and the dashboard ship: the packages their
  code imports (`bun add`). `devDependencies` is the build, test and lint
  tooling, and the types (`bun add -d`). Bun bundles both the same way, and
  nothing is installed at runtime: the split says what ships, for a review of
  the third-party code.
- `bun install` installs the dependencies and builds the `./local-env` binary.
  Every script runs from the root. `bun run local-env <command>` runs the CLI
  from source, in the current directory.
- `bun run compile` builds `./local-env`. The binary is what the repo produces
  and it embeds the core stack (`services/`): `build:web` runs first (`apps/web`
  into `services/dashboard/public/`), then everything typechecks and the CLI
  compiles. `shipped-files.ts` embeds text as is and other files (images, fonts)
  as base64. The root `prepare` runs it on `bun install`. It isn't named
  `build`: `bun build` is Bun's own bundler.
- `bun run check` runs typecheck, oxlint and the oxfmt check: the pre-push hook,
  kept fast. The tests run in CI.
- `bun run fmt` formats with oxfmt.
- `bun run dev` serves the dashboard with hot reload. Its `/api` goes to the
  running dashboard (`https://local-env.<domain>`, the domain of `config.json`
  in the home folder, or `LOCAL_ENV_DASHBOARD_URL`), so it shows your live data.
  To see a change in the real dashboard, `bun run compile` then
  `local-env start` (or `bun run local-env start`) rebuilds it.

## Coding Style

- 2-space indentation, LF, UTF-8, final newline (`.editorconfig`).
- oxfmt: single quotes, no semicolons, trailing commas, print width 80.
- ESM with `.js` import extensions. Command files are kebab-case; exported
  commands are camelCase with a `Command` suffix (`startCommand`).
- In `apps/web`, imports name the `.ts`/`.tsx` file, or a component's folder
  (`#ui/features/copy/copy-button`); files are kebab-case and components
  PascalCase. Use shadcn components and their variants, with semantic colors
  (`text-muted-foreground`), before custom markup.

## Testing

`bun run test` runs `test:cli`, then `test:web`. `test:cli` runs every CLI test,
one process per file, then lists the 5 slowest (`tests/run.ts`); `test:cli:unit`
and `test:cli:e2e` run one folder, and `test:cli:coverage` the unit tests. While
working on a change, run the tests of what you change (`bun test <file>`, from
the root, where `bunfig.toml` preloads `tests/setup.ts`), and `bun run test`
before opening a pull request. CI runs them all on every pull request; the
pre-push hook doesn't, to stay fast. `bun test <file>` runs Bun's own runner,
not the `test` script: fine for one file, without the report. `test:web` runs
Vitest (jsdom, React Testing Library, user-event) on `tests/`, which mirrors
`src/`; `tests/support/render-app.tsx` renders the whole app at a path, fed by a
fake event stream. `bun run test:cli:coverage` shows the lines the unit tests
miss: Bun can't measure the CLI processes the e2e tests start, and lists only
the files the tests import, so its total says little.

- `tests/e2e/commands/<command>.test.ts`: every command has a
  `describe('local-env <command>')` block (`sources add`, `config set`…), which
  `tests/e2e/commands.test.ts` enforces. Each test runs the CLI as a child
  process through `createCli()` (`tests/support/run-cli.ts`): a temporary
  `LOCAL_ENV_HOME`, fake binaries, a fake Dockhand and scripted answers.
  `bun run test:cli:bin` compiles `./local-env` and runs the e2e tests against
  it (`LOCAL_ENV_BIN`), which also checks the files it embeds; tests with
  answers skip then (`test.skipIf(COMPILED)`). It needs macOS on Apple Silicon:
  run it before a release.
- `tests/unit/` mirrors `src/` and `services/`, for logic without processes.
  `tests/setup.ts` gives them a temporary `LOCAL_ENV_HOME` first.
- `bun run test:ansible` (`apps/cli/ansible-tests/`, outside `tests/`, so
  `test:cli` never runs it; its own CI step) is the only test of a real binary
  besides git: it runs local-env's Ansible callback in each ansible-core version
  that `tests/support/ansible-samples.ts` lists (the pinned one of
  `src/core/ansible.ts` among them), with uv (`mise.toml`), and checks that it
  prints the events of `tests/fixtures/ansible/events/`. The unit tests draw
  those events (`playbook-output.test.ts`). After a change to the callback, the
  sample role or the versions: `UPDATE_ANSIBLE_FIXTURES=1 bun run test:ansible`.
- Questions: `cli.run(args, { answers: [{ ask, answer }] })`. A Bun plugin
  (`tests/support/fake-prompts-plugin.ts`) loads `fake-prompts.ts` in place of
  `src/utils/prompt.ts`, so every question must go through that module. An
  unexpected question, or an answer never used, fails the test.
- External binaries are faked (`tests/support/fake-bin.ts`): `cli.bin.on()` sets
  a reply, `cli.bin.calls()` lists the calls. A call without a reply fails. PATH
  holds only the stubs and the real git, so tests never reach the real Docker,
  Homebrew or sudo. A new binary goes in `FAKED_COMMANDS`. `machineReady` also
  puts the fake `ansible-playbook` and `ansible-galaxy` where local-env's own
  Ansible goes (`ansibleInstalled`, `{ pinned: false }` to make it install). A
  rule can `touch` a file, and another match only `ifFile` it exists: a call
  that changes the next ones (a login that opens a session).
  `tests/support/machine.ts` sets up common states (`machineReady`,
  `dockerStopped`).
- Dockhand is a stateful fake (`tests/support/fake-dockhand.ts`) that the CLI
  reaches through `LOCAL_ENV_DOCKHAND_URL`. Add the routes a test needs there.
- Factories in `tests/support/factories/` build test data: config, certificates
  (`tests/fixtures/certs/`), Docker rows, Dockhand objects, templates, and real
  git repos shaped like sources (`cli.createSource()`).
  `tests/support/stacks.ts` sets up a stack linked to its template.
- Tests use the domain `local-env-e2e.test` and build port 47080: the CLI reads
  `/etc/resolver/<domain>` and checks the port on the real machine.
- Use snapshots for printed output (tables, lists), and explicit `expect`s for
  behavior (calls, files, exit codes).
- e2e `describe` blocks are `describe.concurrent`, as every test has its own
  home, temporary folder, fakes and Dockhand port. Bun can't run snapshots
  concurrently: keep tests with snapshots in a plain `describe`.
- Test files use the globals `describe`, `test`, `expect` and hooks, without
  importing `bun:test` (`tests/globals.d.ts`), and only APIs Vitest also has
  (`test.skipIf`, not `test.if`), so a move to Vitest stays cheap. Bun APIs stay
  in `tests/support/`.

Validate changes against Docker with `local-env start`, `local-env status` and
`local-env update --dry-run`.

## Commits

Short, imperative, lowercase messages (for example `fix bucket script`).

## Changesets

Versions and `CHANGELOG.md` are managed with changesets
(`.changeset/config.json`). It versions the root package, `local-env`, and tags
its releases `v<version>`.

- A pull request that changes what users get adds a changeset, which CI
  requires: `changeset status` checks the files the binary ships
  (`changedFilePatterns` in `.changeset/config.json`). Add a path there when the
  binary starts shipping it. For a change users would notice:
  `bun run changeset`, pick patch, minor or major, and describe the change for
  users. For a refactor, or a `bun.lock` change that only updates tooling
  (oxlint, Vitest…): `bun run changeset --empty`, which releases nothing. Commit
  the generated `.changeset/*.md` with the change. Other changes (docs, tests,
  CI) need none.
- A changeset is for users: it becomes their release notes. Keep it short, two
  or three sentences at most: what changes for them, and what they must do, if
  anything. No how it works, no internals, no file paths: the docs and the pull
  request hold those.
- To release, `bun run version-packages` applies the pending changesets: it
  bumps `package.json` (which `local-env --version` reads) and writes
  `CHANGELOG.md`.
