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

## Before you change a feature

Read its page in `architecture/` first: its **Rules** are what must not break,
and its **Why** gives the decisions.

| You change                                                                                                   | Read                                 |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `apps/cli/src/core/tools.ts`, `ansible.ts`, `services/dashboard/tools.ts`, `role-graph.ts`, `volumes/tools/` | `architecture/tools-and-profiles.md` |
| `apps/cli/src/skills/`, the Skills page                                                                      | `architecture/skills.md`             |
| `apps/cli/src/logins/`, secrets                                                                              | `architecture/logins.md`             |
| `apps/cli/src/telemetry/`                                                                                    | `architecture/telemetry.md`          |
| The dashboard agent, `/api/terminal`                                                                         | `architecture/dashboard-terminal.md` |
| The Docker page, `local-env deploy`, templates                                                               | `architecture/docker-catalog.md`     |
| `apps/cli/src/mcp/`                                                                                          | `architecture/mcp.md`                |
| The manifest, `src/sources/`                                                                                 | `architecture/source-manifest.md`    |
| Bootstrap roles                                                                                              | `architecture/source-bootstrap.md`   |
| The command lock                                                                                             | `architecture/command-lock.md`       |
| DNS, `src/core/dns.ts`                                                                                       | `architecture/wildcard-dns.md`       |
| `proxy add`/`remove`, `src/core/host-routes.ts`, `services/proxy-connector/`, `services/proxy/`              | `architecture/host-routes.md`        |

## Rules for every change

- `apps/cli/src/main.ts` is the CLI entrypoint (commander); `local-env --help`
  lists the commands. Each command that runs something is a `LocalEnvCommand`
  (`src/utils/command.ts`), not a plain commander `Command`: its info says
  whether it changes local-env (`changesState`, required), runs in the
  background, is hidden, or recreates the core services. A test checks every one
  is (`tests/e2e/commands.test.ts`).
- Commands never call `process.exit()`: they throw with `exit(code)` or, in a
  `catch`, `fail(message, error)` (`src/utils/exit.ts`; a cancelled prompt
  throws too). `main.ts` ends every command in one place, `endCommand`, after
  `parseAsync()` resolves or rejects. A `catch` that wraps a question rethrows
  an `ExitError` (`isExitError`). Only a signal handler and the dashboard agent
  exit by themselves.
- `~/.local-env` (or `$LOCAL_ENV_HOME`) is the home folder: `HOME_DIR` in
  `src/core/paths.ts`. Before each command, `src/core/home.ts` writes the
  shipped files (`compose.yaml`, `services/`) there, embedded at build time by
  `src/core/shipped-files.ts`. Runtime state lives only there. With
  `LOCAL_ENV_HOME=. bun run local-env start` the checkout runs in place.
- `src/core/settings/` defines each `config.json` setting once (`parse`, `ask`,
  `apply`). `apply` must be idempotent.
- `logger.callout(level, text)` is for what must not be missed; `logger.box` for
  summaries. `local-env ui` (hidden) shows every piece of the output: add a new
  piece there.
- `compose.yaml` defines the core stack. The CLI always passes
  `-f <home>/compose.yaml`. The core services have `restart: 'no'`. Their
  network, `local-env`, is `external`: `runCompose` creates it before each `up`,
  so `stop` leaves it, and `reset` removes it.
- One word for each kind of content, in the dashboard, the CLI help and the user
  guide: **apps** (Docker templates; "stack" only for Dockhand's side),
  **tools** (Ansible roles), **skills**, **MCP servers**, **profiles**,
  **routes**. "Template" and "role" stay in `docs/2-write-a-source/` and the
  code.
- `src/providers/<name>/` installs one kind of source content through its app
  (today `docker`). Each implements `Provider` (`src/providers/types.ts`) and is
  listed in `src/providers/index.ts`.
- In `apps/web/src`, `components/ui/` holds the shadcn components, as the CLI
  adds them (`bunx --bun shadcn@latest add <name>`, from the root). Everything
  else is in `features/<feature>/`: one folder per component with an `index.ts`
  that re-exports it. The routes are files in `routes/` that only map a path to
  a page of `features/`. The Vite plugin generates `routeTree.gen.ts`; it is
  committed, and oxlint and oxfmt skip it.
- Sources hold the Docker templates and Ansible roles: the CLI ships none.
  `docs/2-write-a-source/` is the guide for source authors: update it with any
  change to how templates, tools, logins or secrets are written or updated.
  Templates are plain Portainer templates, nothing local-env specific.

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
  links to the guides), how it works (one Mermaid diagram at most), its rules,
  why, then its limits. Its `README.md` gives the sections and the rules, and
  lists the files. Do not add file lists, endpoint lists or step-by-step flows
  to these files: the code and its comments give them.
- A new feature adds its file in the same pull request as its code. A change to
  a rule, a decision or a limit updates its file.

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
