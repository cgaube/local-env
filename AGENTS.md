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

- `src/main.ts` is the CLI entrypoint (commander).
- `src/commands/*.ts` implements commands: `setup`, `start`, `stop`, `status`,
  `update`, `sources` (add, list, remove, sync, links, bootstrap), `login`,
  `logout`, `install`, `deploy`, `vars` (list, set, unset), `proxy routes`,
  `skills update`, `doctor`, and `onboard` (hidden): a company's onboarding
  script runs it once Homebrew and local-env are installed. It chains
  `setup --yes` (its `--domain`, and telemetry off, on the first setup only),
  `sources add`, `start`, the sources' bootstraps, `login` (every login; one
  that fails only warns) and `install` (`--profile`, else the profile select),
  with one summary at the end (`docs/2-write-a-source/6-onboard-your-team.md`;
  the script is `onboarding.sh` in the template source). `update` first upgrades
  local-env with Homebrew when a newer version is out, then hands over to the
  new version (`src/core/self-update.ts`; a checkout skips it). It refreshes the
  core stack and the sources, then lists the stacks whose template changed and
  offers to run the `sources sync` flow. Last, it upgrades the Galaxy
  collections of the wanted tools (`upgradeGalaxyCollections`), without running
  the playbook, and ends with the skills step (`runSkillsStep`). `sources sync`
  pulls the sources first (`--no-pull` to skip): it is the everyday command
  after a template change, `update` refreshes everything.
- `~/.local-env` (or `$LOCAL_ENV_HOME`) is the home folder: `HOME_DIR` in
  `src/core/paths.ts`. Before each command, `src/core/home.ts` writes the
  shipped files (`compose.yaml`, `services/`) there. The
  `src/core/shipped-files.ts` macro embeds them at build time. Runtime state
  (`config.json`, `services/proxy/certs/`, `volumes/`) lives only in the home
  folder. `src/core/config.ts` reads and writes `config.json` (the domain); the
  CLI passes it to compose as `LOCAL_ENV_DOMAIN`.
- Before each command, `src/core/update-check.ts` says when a newer version can
  be installed (an `info` callout). It reads the version of the Homebrew formula
  (`src/core/homebrew.ts` names the tap), which the release workflow updates
  last, at most once a day, and keeps the answer in `update-check.json` in the
  home folder. A checkout skips it, except in tests, which point
  `LOCAL_ENV_FORMULA_URL` at a fake.
- When `LOCAL_ENV_HOME` points at a checkout, its files are used in place:
  `LOCAL_ENV_HOME=. bun run local-env start` runs your working tree.
- `src/core/settings/` defines each `config.json` setting once (`parse`, `ask`,
  `apply`). `local-env setup` asks for all of them and applies them;
  `local-env config set` applies one. `apply` must be idempotent.
- `src/telemetry/` writes the telemetry log and sends it: its anonymous part to
  the maintainer, all of it to a company's OpenTelemetry endpoint.
  `telemetry.ts` appends every signal, whatever the setting, to
  `volumes/telemetry/otlp/<UTC date>.jsonl` (OTLP JSON lines, built by hand in
  `otlp.ts`; 14 days kept): `main.ts` records a `command` span, with an
  `exception` event from the last `logger.error`, scrubbed, once the command
  ends (`endCommand`, after `parseAsync()`). Each line says whether the
  maintainer may get it (`local_env.telemetry.shared`: the `telemetry` setting,
  on by default, `LOCAL_ENV_DISABLE_TELEMETRY`, `DO_NOT_TRACK` and `CI`, both
  when a command starts and when it ends; `reset` keeps `volumes/telemetry/`). A
  destination is an adapter (`destinations/types.ts`, listed in
  `destinations/index.ts`) that reads the log from its cursor
  (`volumes/telemetry/cursors.json`); the only one is `otlp.ts` (OTLP/HTTP
  JSON), for both: the maintainer's PostHog project, built in (its
  `/i/v1/traces`; only the shared records, `anonymize` on: `anonymize.ts` drops
  `local_env.private.*` and takes the names of sources, logins, hosts and AWS
  accounts out of error messages), and the company's, set up only by
  OpenTelemetry's standard variables (`OTEL_EXPORTER_OTLP_ENDPOINT`, `_HEADERS`,
  `OTEL_RESOURCE_ATTRIBUTES`; `LOCAL_ENV_OTEL_EXPORTER_OTLP_ENDPOINT` and
  `_HEADERS` win over them; `OTEL_SDK_DISABLED` sends nothing at all): every
  record, whatever the setting, as OTLP/HTTP JSON, in place of the maintainer's
  (a `company-endpoint` block: its lines are not shared); `doctor` and
  `config set telemetry` show it. A company may also collect the file with its
  own collector. A detached `local-env telemetry-flush` (hidden) runs them once
  a command ends, so it never waits, one at a time (`flush.lock`,
  proper-lockfile); what failed goes with the next one (no timer). Turning it
  off moves the maintainer's cursor to the end. local-env gives the environment
  (a checkout is `development`), never a config file. The tests get
  `DO_NOT_TRACK=1`; `tests/support/fake-otlp.ts` is an OTLP receiver: its `env`
  is a company's endpoint, its `maintainerEnv` points PostHog at it
  (`LOCAL_ENV_POSTHOG_URL`). Only the CLI changes the setting: the dashboard has
  no switch for it, so nobody thinks about it again. The dashboard records no
  signals of its own yet. A source never configures telemetry.
  `architecture/telemetry.md` gives the format, explains why, and what is not
  built yet.
- `src/core/certificate.ts` checks the mkcert certificate (missing, expired,
  expiring within 30 days, wrong domain, other CA) and renews it. `start` and
  `update` call it. `src/core/dns.ts` sets up dnsmasq and `/etc/resolver`, and
  skips sudo when they are already correct.
- Each command that runs something is a `LocalEnvCommand`
  (`src/utils/command.ts`), not a plain commander `Command`: its info, beside
  it, tells `main.ts` its title, whether it changes local-env (`changesState`,
  required), runs in the background, is hidden from `--help`, or recreates the
  core services. A test checks every one is (`tests/e2e/commands.test.ts`).
- One command that changes local-env runs at a time: `main.ts` takes the command
  lock (`src/core/command-lock.ts`, proper-lockfile, `command.lock` in the home
  folder) for each `changesState` command once the frame is open; a second one
  stops at once and names the first. `update` hands its lock over to the new
  version (`LOCAL_ENV_COMMAND_LOCK_HELD`). `architecture/command-lock.md`
  explains why.
- Commands never call `process.exit()`: they throw with `exit(code)` or, in a
  `catch`, `fail(message, error)` (`src/utils/exit.ts`; a cancelled prompt
  throws too). `main.ts` ends every command in one place, `endCommand`, after
  `parseAsync()` resolves or rejects: the lock, telemetry, the frame. A `catch`
  that wraps a question rethrows an `ExitError` (`isExitError`). Only a signal
  handler and the agent exit by themselves: `main.ts`'s, while a command runs,
  closes the frame with "Cancelled" and exits with 128 + the signal, which
  telemetry records as cancelled (`exitOnSignal`, `src/utils/exit.ts`);
  `run-folder.ts`'s cleans up first, and `main.ts`'s steps aside.
- `src/utils/` holds shared helpers: logger, exec, brew, dnsmasq, prompts.
  `logger.callout(level, text)` (`callout.ts`: info, success, warn, error) is
  for what must not be missed; `logger.box` for summaries. `local-env ui`,
  hidden from `--help`, shows every piece of the output, ours and clack's, drawn
  by the real code (`src/commands/ui.ts`; `--prompts` runs the questions too).
  Add a new piece there.
- `compose.yaml` defines the core stack: `nginx-proxy`, `dockhand`,
  `catalog-server`, `proxy-connector`, `dashboard`. The CLI always passes
  `-f <home>/compose.yaml`. The core services have `restart: 'no'`: after a
  reboot, `local-env start` brings them back with the dashboard agent. Its
  network, `local-env`, is `external`: `runCompose` creates it before each `up`
  (`src/core/network.ts`), so `stop` (`compose down`) leaves it, and the stopped
  apps attached to it can still start. `reset` removes it.
- The dashboard agent runs `local-env install`, `update`, `deploy` and
  `skills update` for the dashboard, in a pty (`Bun.Terminal`), on the Mac.
  `local-env start` and `update` spawn `local-env agent` (hidden) detached
  (`src/core/agent.ts`), or replace one of another program (an `update` from the
  dashboard leaves that to the agent, which replaces itself once the run ends);
  `stop` and `reset` end it. It listens on `127.0.0.1:17081`
  (`LOCAL_ENV_AGENT_PORT`; tests give `0`, a free port, which `agent.json`
  gives) and wants the token it writes to `volumes/agent/token`, which only the
  dashboard mounts. The dashboard pipes `/api/terminal` (WebSocket, its own
  Origin only) to it; the page shows it with xterm.js (`features/terminal/`).
  The agent also watches `volumes/tools/`, `volumes/sources/`, `volumes/skills/`
  and `~/.agents/skills` on the Mac and streams each change, and each run's
  start and end, on `GET /events`, which the dashboard follows: on some engines
  (Lima), the Mac's file events never reach the container.
  `services/dashboard/agent-protocol.ts` holds the messages.
  `architecture/dashboard-terminal.md` explains why.
- `services/proxy/` builds the nginx proxy (plain `nginx:alpine`). It includes
  the routes that `proxy-connector` generates into `volumes/proxy/routes.conf`.
  Certificates are generated into `services/proxy/certs/` in the home folder by
  `local-env setup`.
- `services/catalog-server/server.ts` serves the `docker/` folder of every
  source: the build contexts and the compose files Dockhand and the CLI read.
- `services/dashboard/` serves the dashboard at `https://local-env.dev.test`:
  `server.ts` serves the app built from `apps/web` (`public/`, with the app's
  routes falling back to `index.html`) and streams its data on `/api/events`:
  `volumes/proxy/routes.json` (like `local-env proxy routes`), the core
  services, the sources' content counts, their Docker templates
  (`services/dashboard/templates.ts`), the tools and whether the dashboard agent
  runs. The Docker page (`features/docker/`) is the catalog of the sources'
  stack templates (what a deploy asks for, reads from the vault and logs in to;
  **Running** or **Stopped** once Dockhand has a stack of its name, from the
  `stacks` topic, which the server asks Dockhand on its network when
  `proxy-connector`, from Docker's events, rewrites
  `volumes/proxy/projects.json` (the state of every compose container), and the
  live routes), whose **Deploy** runs `local-env deploy <source>/<folder>`
  through the dashboard agent, then **Other apps**, the routes no template
  deployed. `local-env deploy` (`src/commands/deploy.ts`) deploys one template
  once, with `src/providers/docker/stack-deploy.ts` (shared with `install`:
  registry logins, vault secrets, asked `${NAME:?help}` variables,
  `POST /stacks`, the link). `architecture/docker-catalog.md` explains why. The
  Overview (`features/overview/`) starts with **Needs attention**
  (`attention.ts`: what the page sees that waits for you, each with a command to
  copy or a page) beside **Health** (the core services and the agent; the table
  in a sheet), then Sources, each with its logins. A core service with a
  `local-env.app` label gets a link in the sidebar.
- In `apps/web/src`, `components/ui/` holds the shadcn components, as the CLI
  adds them (`bunx --bun shadcn@latest add <name>`, from the root: it needs a
  `package.json` beside `components.json`). Everything else is in
  `features/<feature>/`: one folder per component with an `index.ts` that
  re-exports it, and the feature's logic beside them
  (`features/routes/routes.ts`). `lib/` is for helpers shared by features.
  `features/layout/navigation.ts` lists the sidebar. The routes are files in
  `routes/` (TanStack Router's file-based routing): a file is a path
  (`routes/tools.tsx` is `/tools`) and only maps it to a page of `features/`.
  The Vite plugin generates `routeTree.gen.ts` from them, on `dev`, `build:web`
  and the tests; it is committed, so typecheck runs without a build, and oxlint
  and oxfmt skip it.
- `services/proxy-connector/connector.ts` turns running containers into routes:
  it attaches each container with a `VIRTUAL_HOST` to the proxy network, adds
  the domain to short hosts, writes `routes.conf` and `routes.json`, and reloads
  nginx. It also writes `services.json` (the core services) and `projects.json`
  (every compose container's state), which the dashboard watches.
- `src/sources/` clones, pulls and removes sources: git repos (URL or local
  path) cloned into `volumes/sources/<name>` in the home folder. A source's
  manifest, `local-env.yml` at its root, gives its `name` (unique: the folder,
  the same on every Mac; else the repo's name), its `label` and its `logins`
  (`services/dashboard/source-manifest.ts`, shared with the dashboard;
  `architecture/source-manifest.md`). Its `bootstrap` lists roles that make the
  Mac ready for its logins (a CLI, an AWS profile): they run before the logins,
  so they and their dependencies get no secret, name no login and need no stack
  (`services/dashboard/bootstrap.ts`, shared with the dashboard, resolves and
  checks them and hashes their folders, their dependencies' and the values of
  their inputs; `src/core/bootstrap-plan.ts` gives it the CLI's sources;
  `sources add` refuses a source that breaks it, `doctor` reports it).
  `src/core/bootstrap.ts` runs them through `runPlaybook`, one playbook for all,
  and records the hash by source in `volumes/tools/bootstrap.json` once it
  succeeds: `install` and `login` run the ones that never ran or changed first,
  `sources add` asks, `sources sync` and `update` ask for a changed one,
  `sources bootstrap` runs them anyway, `start` never
  (`architecture/source-bootstrap.md`). Their roles count as wanted, like the
  profile and the picks. The dashboard's Tools page leaves out the roles they
  list; the Overview shows each bootstrap in its source's panel and in Needs
  attention (`features/bootstrap/`).
- `src/providers/<name>/` installs one kind of source content through its app:
  `docker` (Dockhand, reads `docker/`; `steps/` are idempotent provisioning
  steps run on every `start`). Each provider implements `Provider` from
  `src/providers/types.ts` (`provision`, `update`) and is listed in
  `src/providers/index.ts`.
- Tools are the Ansible roles of the sources, grouped in collections:
  `ansible/<collection>/galaxy.yml` (namespace, name) and
  `ansible/<collection>/roles/<role>/`, named `<namespace>.<collection>.<role>`
  (a folder without `galaxy.yml` is a plain role, named by its folder). A
  profile is a role tagged `profile` (`galaxy_tags`) whose dependencies are
  other roles or profiles; `local-env.yml` beside `meta/` gives the name to show
  (`label:`) and lists the stack templates a role needs (`stacks:`).
  `services/dashboard/tools.ts`, shared by the dashboard and the CLI, lists them
  (`meta/main.yml`: description, tags, dependencies; a revision hash of the
  files, of `local-env.yml` only `secrets` and `logins`; whether a task uses
  `become`; the stacks) and reads and writes `volumes/tools/`: `picked.json`,
  the ids of the picked roles (`<source>/<full name>`), written by the dashboard
  (`PUT /api/tools/picked`); `profile.json`, written by the dashboard's Profiles
  page (`PUT /api/tools/profile`, `features/profiles/`) and
  `local-env install <profile>` (`--no-save` skips it); `variables.json`, the
  values of the roles' inputs (`meta/argument_specs.yml`, entry point `main`) by
  variable name, written by the dashboard's Variables sheet, one form for the
  whole next install (`features/tools/variables-sheet/`,
  `PATCH /api/tools/variables`, which merges the names that change; a value that
  a profile sets in its dependency `vars:` wins and is not passed), and by
  `local-env install`, which asks for a missing required one and passes the
  wanted roles' values with `--extra-vars @<run folder>/extra-vars.json`
  (`no_log` options are never shown, asked or saved); `installed.json` and
  `stacks.json`, written by `local-env install` (`src/core/tools.ts`), which
  also forgets the tools no longer wanted (it never uninstalls).
  `services/dashboard/role-graph.ts` (no imports: the web app loads it too)
  walks the dependencies, by name in any source: the profile and the picks are
  the roots. `install` writes its own playbook of the roots (by full name, a
  plain role by absolute path) in a folder only the user can read
  (`src/core/run-folder.ts`), links every source's collections there as
  `ansible_collections/<namespace>/<name>`, and runs `ansible-playbook` on the
  Mac, as the user, with local-env's own Ansible (`src/core/ansible.ts`: a
  pinned `ansible-core` and Python that `uv tool install` puts in
  `volumes/ansible/`, run by path, never Homebrew's `ansible` or the `PATH`'s;
  `setup`, `update`, `install` and the bootstraps install it when it is missing
  or another version, `doctor` checks it; the tasks run on its Python too), with
  `ANSIBLE_COLLECTIONS_PATH` on those links and `ANSIBLE_ROLES_PATH` on every
  source's `ansible/`, for dependencies by name. First, it installs the Galaxy
  collections that the collections of the wanted roles need (`galaxy.yml`
  `dependencies`, without the sources' own) into `volumes/tools/collections/`
  with `ansible-galaxy` (`src/core/galaxy-collections.ts`; `update` upgrades
  them); the dashboard shows their roles in a profile's details
  (`externalRoles`). When a wanted role uses `become`, the CLI asks for the
  password (`askPassword`, required) and writes it to Ansible's stdin
  (`--become-password-file -`): it is never on the disk. The folder goes when
  the run ends, on SIGINT, SIGTERM and SIGHUP too; the next run removes the ones
  of runs that were killed. Ansible prints its events as JSON lines through
  local-env's own callback (`src/core/ansible-callback/local_env.py`, embedded
  in the binary and written into the run folder: ansible-core is enough), which
  `src/core/playbook-output.ts` draws with clack: a group per role, a spinner
  per task, a line per result (`install --verbose` shows Ansible's own output).
  Tests fake them with `tests/support/factories/ansible.ts`. The stacks the
  wanted roles need are planned before the playbook (one confirmation, `--yes`
  to skip it, then registry logins and required variables) and deployed after it
  with Dockhand's `POST /stacks` (a new ECR token first: a role may have set up
  its login), linked to their template, once: `stacks.json` keeps them from
  coming back (`src/providers/docker/required-stacks.ts`, on top of
  `stack-deploy.ts`). The dashboard runs nothing on the Mac itself: it asks the
  dashboard agent. `architecture/tools-and-profiles.md` explains why.
- AI skills (`architecture/skills.md`): a source lists skill repositories in the
  `skills` of its manifest (each narrowed by `skills` and pinned by `ref`): the
  catalog. Only a profile names skills it installs, in the `skills` of its
  `local-env.yml` (`Role.skills`, empty for other roles; `wantedSkills` of
  `role-graph.ts`, on the roots of `install`): those of your profile: `<skill>`
  from its own source's manifest, `<source>/<skill>` from another's, as for
  stacks (`wantersFrom`), installed with no question. `apps/cli/src/skills/`
  installs them with the Vercel `skills` package, used as a library:
  `library.ts` is the only module that imports it, every call is global with its
  telemetry off, and git never prompts. Each skill has one copy in
  `~/.agents/skills/<name>` (the agents that read this folder can't be turned
  off); each detected agent with its own folder (Claude Code) gets a relative
  link to it, unless `volumes/skills/agents.json` turns it off.
  `volumes/skills/installed.json` records only the skills local-env installed
  (never touch the others), `catalog.json` the last fetch of each repository (a
  failed fetch keeps the skills of the one before), `picked.json` the skills
  picked on the Skills page (`<source>/<skill>`, wanted like those of the
  profile: `wantedSkillsWithPicks`), `skills.lock` the skills lock (not the
  command lock: a pick must not wait for a long `install`).
  `local-env skills update` (`update.ts`) fetches every repository, stages each
  skill in a temp folder and compares it with the installed copy (a folder
  digest), then acts on the pure plan of `plan.ts`: install the wanted ones,
  remove a managed one that nothing wants, install again a changed one (local
  edits are reset), adopt a wanted one installed from a listed repository, keep
  and report one that no source offers now, refuse a name that a skill outside
  local-env takes, warn for a name that no repository offers. `install`,
  `update`, `sources sync`, `sources add` (which first refuses a source whose
  repositories can't be fetched or lack a named skill: `checkSourceSkills`) and
  `onboard` run the same step, which never stops the command; `doctor` reports
  it (`checks.ts`). The dashboard's Skills page (`features/skills/`) gets the
  `skills` topic of `/api/events` from the agent's `GET /skills` (`report.ts`:
  files and the disk, no network) and posts `/api/skills/<action>` (pick,
  remove, keep, agent; own Origin only), which the agent runs as JSON
  (`actions.ts`), checked against `catalog.json` and the detected agents. A pick
  only writes `picked.json`: the **Install** button at the bottom of the sidebar
  (`features/layout/nav-install/`) applies it, and runs
  `local-env skills update` in place of `install` when only skills wait. Each
  install, update and remove writes a `skill` log record that only the company's
  endpoint gets (`telemetry.ts`, `shared` false). Tests run the real library on
  local git repositories with a temporary `HOME` (`tests/support/skills.ts`):
  Bun's `os.homedir()` reads `HOME` only at start, so never test it in-process.
- `volumes/` in the home folder holds runtime data: the Dockhand database, the
  sources, the tools (`volumes/tools/`), the skills (`volumes/skills/`) and the
  dashboard agent's files (`volumes/agent/`).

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

- `docs/2-write-a-source/` is the guide for source authors. Update it with any
  change to how templates and tools are written, linked or updated.
- The CLI ships no templates. Sources hold them: `docker/templates.json` is a
  Portainer template list whose stack entries point to
  `docker/<folder>/compose.yaml`; `ansible/<name>/` will hold roles.
  `catalog-server` serves the list with those entries pointed at itself. Users
  deploy them from the dashboard's Docker page (`local-env deploy`), not from
  Dockhand's Templates page, which can't give a stack its secrets: the
  provisioning steps hide that page (`steps/sidebar.ts`) and remove the lists
  local-env registered there before (`steps/template-sources.ts`).
- Templates are plain Portainer templates: nothing local-env specific. A
  deployed stack is linked to the template with the same top-level compose
  `name:`, so templates that should get updates need a unique `name:`. Stacks
  without a matching name (container templates, `"type": 1`, whose compose file
  Dockhand generates) are matched by image: `sources sync` asks once and records
  the answer, or "never ask again". `update` doesn't ask, so stacks made by hand
  don't come up on every update. When a template changes, the user can apply it,
  skip that version (`skip` in the link: asked again when the template changes
  again) or unlink the stack (`{ "ignored": true }`, which wins over a matching
  `name:`). `sources links --forget <stack>` undoes both. The CLI generates
  those compose files with Dockhand's own API (`/api/templates/compose`). The
  deployed version of each stack is recorded in `volumes/template-links.json`.
  `catalog-server` saves every compose version it serves in
  `volumes/template-snapshots/`; `update` and `sources sync` use the deployed
  version as the base of a three-way merge, so users' own edits are kept
  (`src/providers/docker/template-link.ts`, `template-sync.ts`).
- Set `VIRTUAL_HOST: <name>` (and `VIRTUAL_PORT` if the app doesn't listen on 80
  and its image exposes more than one port: a single exposed port is used by
  default). A short name gets the configured domain: `mail` is served at
  `https://mail.dev.test`. Templates from elsewhere work unchanged, and the
  values can be edited in Dockhand.
- Templates declare no network. `services/proxy-connector` attaches every
  container with a `VIRTUAL_HOST` to the `local-env` network, so nginx can route
  to it. Only the container name is registered there, so service names like `db`
  don't clash between stacks.
- Use moving image tags (`latest`, a major version) so Dockhand auto-update can
  pull new images.
- A relative `build:` in a template builds when Dockhand deploys it.
  `catalog-server` rewrites it to a git URL on `127.0.0.1:17080`, which Docker's
  builder reaches as `host.docker.internal`, and serves a single-commit copy of
  each source from `volumes/build-contexts/` (the clones are shallow). The CLI
  applies the same rewrite to compare templates with stacks
  (`services/catalog-server/template-compose.ts`). `update` redeploys with a
  build the stacks whose build folders changed
  (`src/providers/docker/stack-builds.ts`).
- Routed containers also join `local-env-hosts`, where `proxy-connector` gives
  nginx every routed host as an alias: containers can call
  `https://<host>.<domain>`, which otherwise resolves to themselves. They trust
  the certificate once the mkcert CA is mounted (`SSL_CERT_FILE`).
- A source lists the accounts it needs in the `logins` of its manifest, each
  with a `type` (`architecture/logins.md`). `src/logins/` reads them: a
  `LoginType` per file (`types.ts`), `declared.ts` (the logins of one type in
  every source, grouped by identity), `state.ts` ("don't ask again", in
  `volumes/logins.json`), `index.ts` (the types, and the check of a manifest's
  logins that `sources add` runs). `schemas/source-manifest.json` is the JSON
  schema of the manifest, for editors: a new login type or field goes there too
  (a unit test compares the types). A `registry` login (`host`, optional
  `usernameHelp` and `tokenHelp`, shown in the prompts) is for private images.
  The `registryLoginsStep` (`src/logins/registry.ts`) asks for a login for each
  host that Dockhand has no login for, on every provisioning and `sources sync`
  (only a hint without a terminal), and saves it in Dockhand with its registry
  API. `local-env login [<source>/<name>…]` and `logout`
  (`src/commands/login.ts`) manage every login: without a name, `login` fixes
  what does not work in every source (sessions logged out, registry logins
  missing, a new token for each ECR registry past half of its life); a named
  login is logged in to again (a new token, even a fresh one). A registry login
  with `login: <login>` gets its tokens from that session login, whose type says
  how (`registryToken`: the `aws` type runs `aws ecr get-login-password` for an
  ECR host, username `AWS`, 12 hours). `registryTokensStep`
  (`src/logins/registry-tokens.ts`) saves a new token in Dockhand when the one
  there has lived half of its life, on start, sync, deploy, install and update;
  `volumes/logins.json` keeps when it was saved and when it expires. A login
  stays per host in Dockhand, shared by the sources that use that host. The CLI
  only changes the Dockhand registry of a full host (`ghcr.io`, not
  `ghcr.io/team`), and never shows, stores or passes the token on a command
  line.
- `aws` and `vault` logins are for the secrets of roles: local-env keeps no
  secret, the vendor's CLI keeps the session. A `SessionLoginType` describes its
  CLI as data (`types.ts`; `aws.ts`, `vault.ts`), and `session.ts` runs it: the
  status, and the login and logout with the terminal handed over. The manifest
  maps the source's secrets by the name of the variable each fills
  (`secrets: { github_token: { login, ref, field } }`; `src/logins/secrets.ts`
  checks them). A role of the source gets the ones it declares as inputs
  (`meta/argument_specs.yml`, usually `no_log`) or asks for
  (`secrets: [npm_token]` in its `local-env.yml`): `Role.secrets` in
  `services/dashboard/tools.ts`, and `role-graph.ts` marks those inputs `vault`
  (never asked, saved or passed by the user; the Variables form shows "From the
  vault", `vars set` refuses them). Only the role's own source gives it secrets.
  A role that runs the CLI itself names the login (`logins: [acme-dev]` or
  `[<source>/acme-dev]`). Before the sudo password, `install` resolves both
  (`src/logins/wanted.ts`, on top of `prepare.ts`, which finds, readies and
  reads for any consumer, a role today and a stack next: a login in its source
  first, then any source; a name the source does not declare, a secret or a
  login that is not valid, or one name for two secrets or two logins stops it; a
  value a profile sets wins and is not read), installs the CLI with Homebrew,
  writes `~/.aws/config` (`[profile local-env-<source>-<login>]`, an
  `sso-session` for each start URL; never a section it did not write, which
  `volumes/logins.json` records) and checks the session. Logged out, it offers
  to log in, except without a terminal or from the dashboard: the agent sets
  `LOCAL_ENV_FROM_DASHBOARD=1`. Then it reads the secrets the roles of the run
  get, once each (the command of the type's `secretCommand`, run by `readSecret`
  in `session.ts`); one that cannot be read stops it before anything runs. It
  passes `local_env.logins` (by the name the roles use: `env`,
  `profile`/`region` or `address`/`namespace`; no secret) in the extra vars
  file, and each secret as the variable of its name through a named pipe of the
  run folder (`src/core/secret-pipe.ts`: `--extra-vars @secrets.yml`, each value
  `!unsafe`, nothing on the disk; a secret wins over a saved value). The fake
  `ansible-playbook` reads the pipe like Ansible, and skips it when it checks
  the files of the run folder. `sources list`, `login`, `logout` and `doctor`
  show and manage every type (`listing.ts`). The dashboard's Overview shows the
  logins of each source in the Sources card, and those that wait for you in
  Needs attention: `/api/logins` asks the dashboard agent's `GET /logins`, which
  builds the list on the Mac (`report.ts`), on page open and on Check logins,
  never on a timer.
- A Docker stack gets the `secrets` of its template's source the same way
  (`src/providers/docker/stack-secrets.ts`): the variables of its compose file
  that the manifest names, read with `logins/prepare.ts` (the stack is the
  consumer) and saved in Dockhand as secret variables (`PUT /stacks/:name/env`
  with the stack's other variables as they are; a secret comes back as `***`,
  which Dockhand keeps). `deploy` and `install` pass them when they deploy a
  stack (`stack-deploy.ts`); `sources sync` and `update` read them again before
  a template change redeploys the stack, and `sources sync` says when a linked
  stack lacks some (deployed outside local-env).
- `${HOST_HOME}` in a template is replaced with the Mac home folder in the same
  pass (`catalog-server` gets it as `HOST_HOME: ${HOME}`). Dockhand gives
  compose only each stack's variables, and `~` is Dockhand's own home there.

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
