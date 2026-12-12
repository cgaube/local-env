# Skills

## What it does

A source lists repositories of AI agent skills in its manifest: their skills are
the catalog. The profiles name the skills that they install, and the employee
picks others on the Skills page. local-env installs these skills for the agents
on the Mac (Claude Code, Codex, Cursor, GitHub Copilot and more), and keeps them
current.

```yaml
# <source>/local-env.yml: the catalog
skills:
  - acme/skills # all the skills of the repository
  - source: anthropics/skills
    skills: [pdf, docx] # only these skills
    ref: v1.4.0 # optional: a tag, a branch or a commit
```

```yaml
# <source>/ansible/<profile>/local-env.yml: what a Mac gets
skills: [code-review, shared/pdf] # this source's manifest, then shared's
```

- The skills of your profile are the skills of your profile and of the profiles
  that it includes. local-env installs them with no question. Only a profile
  installs skills: local-env ignores `skills` in another role.
- The employee picks the other skills of the catalog on the **Skills** page of
  the dashboard, like the tools: `volumes/skills/picked.json` holds the picks,
  as `<source>/<skill>`.
- `local-env skills update` fetches every listed repository. It installs the
  skills of your profile and the picked ones, removes each managed skill that is
  neither, and installs again each managed skill that is different from its
  repository.
- `local-env install`, `update`, `sources sync`, `sources add` and `onboard` end
  with the same step. When a repository fails, the step warns and the command
  goes on.
- `local-env doctor` reports the skills of your profile that are not installed
  or that no repository offers, and the repositories that failed at the last
  fetch.
- The Overview shows in **Needs attention** the skills that no source offers
  now, and the skills of your profile that a name clash blocks.
- The details of a profile show the skills that it installs.

The **Skills** page has two tabs. **Catalog** shows the skills that no source
offers now, then the skills of the sources, with a search and filters by source,
repository and status. **Other** shows the skills outside local-env. A click on
a skill name opens its details: the full description, the folder and the agents
that see it. The agents button of the catalog opens a sheet with the agent
switches. Each skill has a pick switch, like a tool: the next install installs a
picked skill and removes an unpicked one. The switch of a skill of your profile
is on and disabled. **Remove** and **Keep**, for a skill that no source offers
now, act at once. The agent switches act on **Save**. **Update skills**, in the
header, runs `local-env skills update` in the terminal of the dashboard: it
updates every skill in one step.

- **Install**, in the sidebar, counts the skills to install and to remove with
  the tools. When only skills wait, it runs `local-env skills update` in place
  of `local-env install`: no playbook and no password.

All skills are global (user scope). Each skill has one copy in
`~/.agents/skills/<name>`. Most agents read this folder themselves. Each agent
with its own folder (Claude Code: `~/.claude/skills`) gets a link to the copy.

## How it works

```mermaid
flowchart LR
  subgraph Mac
    SRC["volumes/sources/&lt;source&gt;/local-env.yml<br/>skills: the repositories"]
    ROLES["ansible/&lt;role&gt;/local-env.yml<br/>skills: names · volumes/tools/<br/>profile.json · picked.json"]
    PICKS["volumes/skills/picked.json<br/>the skills you picked"]
    CLI["local-env skills update<br/>install · update · sources sync · sources add · onboard"]
    LIB["skills library<br/>(bundled in the binary)"]
    STATE["volumes/skills/<br/>installed.json · catalog.json · agents.json"]
    COPY["~/.agents/skills/&lt;name&gt;<br/>the one copy"]
    LINK["~/.claude/skills/&lt;name&gt;<br/>a link to the copy"]
    LOCK["~/.agents/.skill-lock.json<br/>the library's lock"]
  end
  GIT[(Skill repositories)]

  CLI --> SRC
  CLI --> ROLES
  CLI --> PICKS
  CLI --> LIB
  LIB -- clone, no prompt --> GIT
  LIB --> COPY
  LIB --> LINK
  LIB --> LOCK
  CLI --> STATE
  LINK -.-> COPY
```

```mermaid
flowchart TD
  A[Take the skills lock] --> B[Read the manifests of all sources,<br/>the skills of your profile and your picks]
  B --> C[Fetch each repository, 4 at a time<br/>one spinner with a count]
  C --> D[Write catalog.json<br/>a failed fetch keeps the skills of the last one]
  D --> E[Read the disk: listSkills, installed.json, the agents]
  E --> F[Stage a copy of each skill to compare<br/>with the same handle]
  F --> G{For each skill}
  G -- "wanted, on disk, its lock source is a listed repository" --> H[Adopt: add it to installed.json]
  G -- "managed, neither picked nor in your profile" --> R[Remove it]
  G -- "managed, different from the repository" --> I[Install again: local edits are lost]
  G -- "managed, no source offers it now" --> J[Keep it: no longer offered]
  G -- "managed, not wanted, removed by hand" --> K[Take it out of installed.json]
  G -- "wanted, not on disk" --> L[Install it]
  G -- "wanted, a skill outside local-env has the name" --> M[Do not install: a warning and doctor]
  G -- "your profile installs it, no repository offers it" --> O[A warning and doctor]
  G -- "managed, a link is missing" --> N[Link it]
```

The Skills page runs nothing on the Mac. The dashboard agent does each action,
like it checks the logins:

```mermaid
sequenceDiagram
  actor E as Employee
  participant P as Skills page
  participant D as Dashboard server
  participant A as local-env agent (Mac)
  participant S as skills library

  D->>A: GET /skills (the skills topic of /api/events)
  A-->>D: catalog.json, installed.json, the disk, the agents
  D-->>P: event: skills
  E->>P: pick pdf
  P->>D: POST /api/skills/pick { name, source, on }
  D->>A: POST /skills/pick (with its token)
  A->>A: check the input against catalog.json, take the skills lock
  A->>A: write picked.json
  A-->>P: { ok, message } or { ok: false, error }
  A--)D: event: skills (volumes/skills changed)
  D-->>P: event: skills
  E->>P: Install, in the sidebar
  P->>A: run local-env skills update (or install), in the terminal
  A->>S: resolveSource, installSkills, removeSkills (global, telemetry off)
```

- `GET /skills` reads only files and the disk (`report.ts`): no network, so the
  page never waits for a clone. **Update skills** fetches the repositories
  again.
- While an action or `skills update` holds the skills lock, `GET /skills` gives
  the last report again. During an install, the skill folder is on the disk
  before `installed.json` lists it, and the page shows "Name taken" for a
  moment. When the lock goes, the agent sends a new report.
- `POST /skills/<action>` takes `pick`, `remove`, `keep` and `agent`
  (`actions.ts`). The agent accepts only a skill of a source in `catalog.json`,
  or an agent that it detected. Other input gets a 400. A pick changes nothing
  on the disk.
- The dashboard server accepts the POSTs only from its own pages (the `Origin`
  header), like `/api/terminal`.
- The agent watches `volumes/skills/`, and `~/.agents/skills` when it exists, so
  a manual `npx skills` run shows on the page too. It also sends a new report
  when `volumes/tools/` or `volumes/sources/` change: a new pick, profile or
  role changes the skills of your profile.
- An agent switch makes or removes the links itself, with no fetch. The library
  removes the shared copy when it removes the last link of a skill, so local-env
  does not use it for this.

The code is in `apps/cli/src/skills/`:

- `library.ts` is the only module that imports the
  [skills](https://github.com/vercel-labs/skills) library. Every call is global
  and passes `telemetry: false`. While a call runs, git cannot ask for a
  password: `GIT_TERMINAL_PROMPT=0`, and SSH runs with `BatchMode=yes` when the
  user has no `GIT_SSH_COMMAND` of their own.
- `catalog.ts` reads the repositories of the manifests and fetches them, and
  gives the skills of your profile (`wantedSkills` of
  `services/dashboard/role-graph.ts`, on the roots of `install`). `sources add`
  uses `checkSourceSkills`: it refuses a source whose repository can't be
  fetched, or has no skill of a name that the manifest gives.
- A profile takes each skill only from the repositories that the manifest of the
  source it names lists: its own for `pdf`, the source `shared` for `shared/pdf`
  (`wantersFrom` of `plan.ts`). `Role.skills` holds the names as
  `<source>/<skill>`.
- `plan.ts` decides what to do, with no I/O. `update.ts` reads the disk, runs
  the plan and prints the result.
- `agents.ts` gives the agents: `universal` (the shared copy) and the agents
  with their own folder that `detectAgents()` finds, minus the agents in
  `agents.json`.
- `state.ts` reads and writes `volumes/skills/`, and holds the skills lock.
- `checks.ts` gives the checks of `doctor`.
- `report.ts` and `actions.ts` give `GET /skills` and `POST /skills/<action>` of
  the dashboard agent. The page is `apps/web/src/features/skills/`.

The files in `volumes/skills/`:

| File             | What it holds                                                        |
| ---------------- | -------------------------------------------------------------------- |
| `installed.json` | The skills that local-env manages, the source and digest of each one |
| `catalog.json`   | The skills of each repository from the last fetch, and its error     |
| `agents.json`    | The agents with their own folder that the employee turned off        |
| `picked.json`    | The skills that the employee picked, as `<source>/<skill>`           |
| `skills.lock`    | Held while a run changes skills. A second run waits 5 s, then stops  |

To find a changed skill, local-env installs the repository's copy into a
temporary folder, with the same library call and options. Then it compares the
two folders file by file. The library writes both copies, so its rules for links
and ignored files are the same on each side. When the commit of the repository
is the commit of the lock, the difference is a local edit, and the output says
so.

Each install, update and remove is a `skill` record in the telemetry log, for
the company only ([Telemetry](telemetry.md)).

## Why

- **The Vercel skills library, not `gh skill`.** The library installs for many
  agents in one call, keeps one copy with a link for each agent, and records
  each skill in a lock. `gh skill` takes one agent for each call, copies the
  skill, rewrites its `SKILL.md`, and is a preview.
- **A library in the binary, not the `skills` CLI.** The library never prompts
  or prints, and gives typed `SKILLS_*` errors. local-env needs no Node and
  downloads nothing at run time.
- **Global skills only.** Project skills belong to each code repository.
- **Only the sources fill the catalog.** The dashboard shows what the company
  offers. An employee can already run `npx skills add` for anything else.
- **The manifest gives the catalog, the profiles give the installs.** The
  company decides what the page shows. The profile already decides the tools and
  the stacks of each employee, so it decides the skills too: a frontend profile
  gets the frontend skills. A base profile that the others include gives the
  skills of every Mac.
- **Only profiles, not other roles.** The profile is the one place that says
  what an employee gets. A skill in a tool that someone picks would be a second
  place, and a tool that another profile includes would bring skills that its
  author did not choose.
- **Pick, then install, like the tools.** One way to work for everything that
  local-env installs. The **Install** button of the sidebar applies the whole
  setup, so a pick shows in its count at once.
- **Install runs only the skills step when only skills wait.** An install of a
  skill copies a folder. A playbook run and a password for that would be slow.
- **An unpicked skill is removed, an unpicked tool is not.** An Ansible role can
  not always undo what it did. A skill is a folder that local-env owns, and a
  skill that stays is still active in the agents.
- **The switch of a skill of your profile is disabled.** The profile gives it,
  like its tools. To stop a skill, change the profile, or pick another one.
- **A skill of an old profile is removed.** When nothing picks it, the next
  install removes it, like an unpicked skill.
- **A skill on the disk from a listed repository is managed only once wanted.**
  An employee who installed it with `npx skills` keeps it as it is, until they
  pick it or a profile installs it.
- **A bare name is of the profile's own source, `<source>/<skill>` of another.**
  As for stacks. The manifest of a source says what the profiles can use from
  it, and a skill of another source is never a silent fallback.
- **A profile that names an unknown skill warns.** Like a stack that no source
  has: the rest of the install goes on.
- **installed.json records only ownership, and a digest.** The lock of the
  library and the disk hold the state of the files. A manual
  `bunx skills update` or `remove` can change them, so local-env reads them
  again on each run. The digest is the hash of the folder after the last install
  or update. The skills library finds local edits only in project skills, so the
  agent compares this digest with the folder, and the page warns before an
  update resets the edits.
- **Local edits are lost.** A managed skill belongs to its repository. Edit the
  repository, or copy the skill under a new name. A skip would need a new state,
  a button, and skills that stop getting updates.
- **A skill that no source offers is kept.** A line in the output is easy to
  miss, and an automatic remove can take away a skill that the employee uses.
- **A name clash refuses the install.** The name is how the employee calls the
  skill in the agent. A rename changes it with no word.
- **Only agents with their own folder get a switch.** An agent that reads the
  shared copy has no link to remove: a switch would do nothing.
- **The library's telemetry is always off.** Employees agreed to the telemetry
  of local-env, not to the telemetry of a third party. For a repository that is
  not on GitHub, the library sends its name and the names of its skills. The
  company counts skills with the telemetry of local-env.
- **A pick is a JSON call to the agent, the install is a terminal run.** A pick
  only writes `picked.json`, so it never waits for the terminal. The install
  fetches, can fail on one repository and names what it changed: the terminal
  shows it.
- **The update runs in the terminal.** An update fetches every repository, can
  fail on one, and can reset local edits. The output of `skills update` names
  each of these. A toast can not. It takes the command lock, like `install`.
- **The update does not ask first.** It resets local edits from the CLI and from
  `local-env update` too, like `npx skills update`. The details of an edited
  skill warn before, and the output names each reset skill after.
- **The skills lock, not the command lock.** A long `install` must not block a
  click on the Skills page. Two runs at once can break the lock of the library.

## Limits

- `detectAgents()` finds an agent by its folder in the home folder. An agent
  that never ran gets the skills when its folder exists.
- local-env does not record a manual `npx skills` run. Such a run sends the
  library's telemetry, unless `DISABLE_TELEMETRY=1` is set.
- For a GitHub shorthand (`owner/repo`), the library asks `api.github.com` for
  the name of the repository, with no token. The library never calls the
  security audit of skills.sh: only its CLI does.
- A skill comes only from a repository. A `skills/` folder in the source repo is
  not read: list the source repo itself.
- The skills of a profile run once (`install <profile> --no-save`) are not
  installed: the skills follow the saved profile.
- A profile that names a skill of another source needs that source on the Mac.
  local-env does not add it: the update and `doctor` warn. Stacks and
  dependencies of other sources work the same way.
