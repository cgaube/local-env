# Skills

## What it does

A source lists repositories of AI agent skills in its manifest: the catalog. A
profile names the skills it installs, and the employee picks others on the
Skills page. local-env installs them for the agents on the Mac, and keeps them
current with `local-env skills update`. The guides give the details:
[AI skills](../docs/1-user-guide/6-skills.md) for the user and
[Offer AI skills](../docs/2-write-a-source/9-skills.md) for the author.

- All skills are global. Each has one copy in `~/.agents/skills/<name>`. An
  agent with its own folder (Claude Code) gets a link to it.
- `install`, `sources sync`, `sources add`, `sources remove` and `onboard` end
  with the same step. When a repository fails, the step warns and the command
  goes on.
- `update` installs nothing. It says which repositories and skills wait, without
  a clone.
- local-env never changes a skill that it did not install.

## How it works

```mermaid
flowchart TD
  A[Take the skills lock] --> B[Read the manifests of all sources,<br/>the skills of your profile and your picks]
  B --> C[Ask each repository for its commit, then clone<br/>those that changed or whose files the plan needs]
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

`plan.ts` decides what to do, with no I/O. `update.ts` reads the disk, runs the
plan and calls the library. `library.ts` is the only module that imports the
[skills](https://github.com/vercel-labs/skills) library. The Skills page runs
nothing on the Mac: the dashboard agent does each action
(`apps/cli/src/skills/actions.ts`), and reads the report of the page from files
and the disk, with no network (`report.ts`).

## Rules

- `apps/cli/src/skills/library.ts` is the only module that imports the Vercel
  `skills` library. Every call is global and passes `telemetry: false`. Git
  never prompts.
- Never touch a skill that local-env did not install. `installed.json` records
  the ones it did.
- `plan.ts` is pure: it does no I/O. Put the decisions there.
- A repository is skipped only when its `ref` and `skills` list match the last
  successful fetch, and its commit is the same or its skill folders are. A
  managed skill of it needs no clone only while its folder has the digest
  recorded at that commit.
- A skill change writes a `skill` log record that only the company's endpoint
  gets (`shared` is false).
- Tests run the real library on local git repositories with a temporary `HOME`
  (`tests/support/skills.ts`). Bun's `os.homedir()` reads `HOME` only at start:
  never test it in-process.

## Why

- **The Vercel skills library, not `gh skill`.** The library installs for many
  agents in one call, keeps one copy with a link for each agent, and records
  each skill in a lock. `gh skill` takes one agent for each call, copies the
  skill, rewrites its `SKILL.md`, and is a preview.
- **A library in the binary, not the `skills` CLI.** The library never prompts
  or prints, and gives typed `SKILLS_*` errors. local-env needs no Node and
  downloads nothing at run time.
- **Ask before cloning.** A catalog can list many repositories, and every
  install ran a clone of each. `git ls-remote` costs one request, transfers no
  files, and works with any git host and login, with no API rate limit. When it
  fails, the clone runs and says why.
- **Compare the skill folders, not only the commit.** A code repository moves on
  with every change. git already hashes each folder, so two file lists with no
  file contents say whether a skill changed. `npx skills update` compares the
  same hashes through the GitHub API, which needs a token and only covers
  GitHub.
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
  The same goes for [MCP servers](mcp.md): `mcp update` when only they wait, and
  the full install when skills and MCP servers wait together.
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
  has: the rest of the install goes on. The update, `doctor` and the Overview of
  the dashboard (`unknown` of the report) all say it, so a skill of a source
  that does not exist is not a skill that waits for the next install.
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
- **A pick names its source, and a gone source drops it.** Two sources can offer
  one skill name, so a pick of a removed source is never moved to another one:
  the update drops it and says so. A copy that nothing manages (kept by the
  employee) and whose lock names the listed repository is not a name clash: the
  page offers it, and the next update takes it over once it is wanted. The page
  calls it `unmanaged` (**On your Mac**). Its switch asks first, then picks: the
  next update, with the other picks, adopts it. The Other tab has **Adopt** for
  the same skill: the same confirm, a pick, and the update at once. A pick is
  the employee's consent, so nothing adopts a copy by itself.
- **A pick is a JSON call to the agent, the install is a terminal run.** A pick
  only writes `picked.json`, so it never waits for the terminal. The install
  fetches, can fail on one repository and names what it changed: the terminal
  shows it.
- **The update runs in the terminal.** An update fetches every repository, can
  fail on one, and can reset local edits. The output of `skills update` names
  each of these. A toast can not. It takes the command lock, like `install`.
- **The update does not ask first.** It resets local edits from the CLI and from
  `sources sync` too, like `npx skills update`. The details of an edited skill
  warn before, and the output names each reset skill after.
- **The skills lock, not the command lock.** A long `install` must not block a
  click on the Skills page. Two runs at once can break the lock of the library.

## Limits

- A file outside its folder that a skill reaches through a symlink does not
  count as a change of the skill.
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
