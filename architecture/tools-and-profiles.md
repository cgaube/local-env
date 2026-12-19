# Tools and profiles

Status: done. Tools, profiles, the Profiles page of the dashboard, the stacks
that tools need and the variables that tools need.

## What it does

A **tool** is an Ansible role in a source, grouped in a collection. A
**profile** is a tool that is a set of other tools. The user picks tools on the
Tools page and a profile on the Profiles page of the dashboard, then runs
`local-env install` (the **Install** button runs it too). Picking installs
nothing.

A profile is a plain Ansible role. The tag `profile` in `galaxy_tags` marks it.
Its dependencies are the tools and profiles that it contains:

```yaml
# ansible/profiles/roles/backend/meta/main.yml
galaxy_info:
  description: Backend developer setup
  galaxy_tags: [profile]
dependencies:
  - acme.profiles.base # another profile
  - acme.runtimes.node
```

The guides give the details: [Tools](../docs/1-user-guide/4-tools.md) for the
user, and [Write a source](../docs/2-write-a-source/3-tools.md) and
[Tool variables](../docs/2-write-a-source/4-variables.md) for the author. In
short:

- local-env never uninstalls. A tool that is no longer wanted stays on the Mac.
- A role can need Docker stacks (`stacks:` in its `local-env.yml`). `install`
  deploys the missing ones once, after one confirmation.
- A role can need values, its **variables** (`meta/argument_specs.yml`). The
  Variables sheet and `local-env vars` set them. `install` asks for a required
  one without a value.
- `local-env install --dry-run` shows what the install runs, and runs nothing.

## How it works

```mermaid
sequenceDiagram
  actor user as User
  participant cli as local-env install
  participant files as volumes/tools/
  participant tmp as temporary folder (0700)
  participant ansible as ansible-playbook

  user->>cli: local-env install backend
  cli->>tmp: remove the folders of runs that are gone
  cli->>files: read profile.json, picked.json
  cli->>files: write profile.json (not with --no-save)
  cli->>files: forget the tools no longer wanted (installed.json)
  opt ansible-core is missing, or not the version this local-env pins
    cli->>ansible: uv tool install ansible-core into volumes/ansible
  end
  opt the collections of wanted tools need Galaxy collections
    cli->>tmp: write requirements.yml (every range, without the collections of the sources)
    cli->>ansible: ansible-galaxy collection install into volumes/tools/collections
  end
  cli->>files: read the inputs of the wanted tools and their Galaxy roles, and variables.json
  opt a required secret, or a missing value without a terminal
    cli->>user: name the inputs, and stop
  end
  opt a wanted tool, or a Galaxy role it includes, uses become
    cli->>user: ask for the sudo password
  end
  opt a required input has no value and no default
    cli->>user: ask for the value
    cli->>files: write variables.json (not with --no-save)
  end
  cli->>tmp: write extra-vars.json (0600): the values of the inputs of the wanted tools
  cli->>tmp: link each collection at ansible_collections/#lt;namespace#gt;/#lt;name#gt;
  cli->>tmp: write playbook.yml (the roots, by full name or absolute path)
  cli->>tmp: write callbacks/local_env.py (local-env's output callback)
  cli->>ansible: run, --extra-vars @extra-vars.json, ANSIBLE_COLLECTIONS_PATH = the links, ANSIBLE_ROLES_PATH = ansible/ of every source
  opt there is a password
    cli->>ansible: the password on stdin (--become-password-file -), then close stdin
  end
  ansible-->>cli: events as JSON lines
  cli->>user: a group for each role, a line for each task
  cli->>tmp: remove the folder (also on Ctrl-C or a kill)
  cli->>files: record the wanted tools, their revision and their values (installed.json)
```

The roles are read by `services/dashboard/tools.ts`, which the dashboard and the
CLI share. `services/dashboard/role-graph.ts` walks the dependencies. The state
is in `volumes/tools/`: `picked.json`, `profile.json`, `variables.json`,
`installed.json` and `stacks.json`. `apps/cli/src/core/tools.ts` runs the
playbook, with local-env's own Ansible (`apps/cli/src/core/ansible.ts`) and its
own callback, which `apps/cli/src/core/playbook-output.ts` draws. The stacks
that the roles need are planned before the playbook and deployed after it.

## Rules

- `local-env install` runs `ansible-playbook` on the Mac, as the user, with
  local-env's own pinned Ansible (`apps/cli/src/core/ansible.ts`, in
  `volumes/ansible/`). Never use Homebrew's `ansible` or the one on the `PATH`.
- The playbook and its files go in a run folder that only the user can read
  (`apps/cli/src/core/run-folder.ts`). It goes when the run ends, on SIGINT,
  SIGTERM and SIGHUP too.
- The sudo password goes to Ansible's stdin and is never on the disk. Secrets go
  through a named pipe of the run folder (`secret-pipe.ts`).
- local-env never uninstalls. It forgets the tools that are no longer wanted.
- The dashboard runs nothing on the Mac itself: it asks the dashboard agent.
- Tests fake Ansible with `tests/support/factories/ansible.ts`.
- `services/dashboard/role-graph.ts` has no imports: the web app loads it too.
  The dashboard writes `picked.json`, `profile.json` and `variables.json`;
  `install` writes `installed.json` and `stacks.json`.

## Why

- **The roles of the profile show, locked, not hidden.** A hidden row is a state
  that the user forgets: a count on **Install** then names a tool that the page
  does not show. The Skills page works the same way.
- **A button that changes color, not a toast.** A toast on every page covered
  the page and came back after each pick. **Install**, in the sidebar, shows the
  count on every page.
- **A profile is a plain Ansible role.** Ansible already resolves dependencies,
  removes duplicates and stops on cycles. A profile that contains another
  profile needs no new code. The role also works without local-env.
- **A tag marks the profile, not a folder.** `galaxy_tags` is a field of
  Ansible. A profile is a role of a collection, like the others.
- **Roles are in collections.** A full name does not clash with a role of
  another source. A collection also installs without local-env, with
  `ansible-galaxy collection install`.
- **local-env reads the files, not the output of an Ansible command.** No
  command of Ansible gives the description, the tags and the dependencies of a
  role: `ansible-doc -t role -l` reads only `meta/argument_specs.yml`. The
  dashboard runs in a container without Ansible. local-env reads only the
  formats that Ansible documents: `galaxy.yml` (`namespace`, `name`), the
  `roles/` folder and `meta/main.yml`. Ansible itself finds the roles when the
  playbook runs.
- **local-env does not use the collections of the user.** A collection in
  `~/.ansible/collections` (installed by hand, for another project) would decide
  which version a profile runs with, so the same profile would run differently
  on each Mac. local-env uses only its own folder and `ansible.builtin`. A role
  that needs a collection lists it in its `galaxy.yml`. The user's own Ansible
  setup does not change.
- **local-env installs its own `ansible-core`, with uv.** Homebrew has no
  `ansible-core` formula, only `ansible` (about 600 MB, mostly collections
  local-env does not use). uv installs a pinned `ansible-core` and its Python in
  about 100 MB, and uv itself is about 30 MB. Every Mac then runs the same
  version, the one that `bun run test:ansible` tests, whatever the user
  installed. A user's own Ansible, for other work, never changes what local-env
  runs, and local-env never changes it.
- **Every dependency is pinned, not only `ansible-core`.** `ansible-core`
  depends on packages that have no upper limit (`cryptography`, `packaging`). A
  new release of one of them changes what Ansible prints or does, on the Macs
  that install after it and not on the others: `cryptography` 51 made
  `ansible-core` 2.22 print a `CryptographyDeprecationWarning` on every run. The
  pins make every install the one that the tests ran. Renovate updates them in a
  pull request, so a change reaches us as a failing test and not as a surprise
  on a Mac.
- **Its own Python, for Ansible and for the tasks.** The Python of macOS can be
  too old for `ansible-core`, or only a stub that asks to install the Command
  Line Tools. The Python that Ansible discovers changes from Mac to Mac. uv
  installs the same Python on every Mac.
- **The commands install it when they need it.** A new local-env can pin another
  version. `install` and the bootstraps then move to it before they run, and
  `update` does too, also on a Mac that was set up with Homebrew's `ansible`.
  The user runs nothing else.
- **local-env ships its own output callback.** `ansible-core` has no callback
  that prints JSON lines. `ansible.posix.jsonl` is in the full `ansible` package
  (about 590 MB, mostly collections local-env does not use), not in
  `ansible-core`. With its own callback, local-env needs only `ansible-core`.
  The callback is a small Python file, written for local-env, that uses only the
  standard library and `ansible.plugins.callback`.
- **Galaxy collections install into `volumes/tools/collections`, not the run
  folder.** A collection then downloads one time. A second install downloads
  nothing.
- **`install` does not upgrade, `update` does.** A collection stays at the
  version of its first install, so an install does the same thing each time.
  `local-env update`, which refreshes everything, upgrades the Galaxy
  collections of the wanted tools with `ansible-galaxy --upgrade`, after the
  pull of the sources, at most once a day (a stamp file in the collections
  folder): Galaxy takes seconds even with nothing new. It runs no playbook: it
  says to run `local-env install` to apply what it upgraded. If Galaxy is out of
  reach, it warns and the update goes on.
- **Only the Galaxy collections of the wanted tools install.** A source can have
  many collections. The user gets only what the tools on the Mac need.
- **The dashboard does not install Galaxy collections.** It runs in a container
  without Ansible: `local-env install` installs them, on the Mac, also when the
  dashboard asks the agent to run it. The dashboard shows a Galaxy role of a
  profile from the `galaxy.yml` of its collection, without its description.
- **The CLI links the collections of the sources, it does not install them.** A
  link takes no time and needs no network. `ansible-galaxy collection install`
  builds and copies the collection, and looks for its dependencies on Galaxy. A
  change to a role then runs at the next install, without an install of the
  collection first.
- **The profile is in `volumes/tools/profile.json`, not in `config.json`.** The
  dashboard can write only to `volumes/tools/` (`compose.yaml`). The Profiles
  page must write the profile.
- **The picks are ids in `picked.json`, not a playbook.** Ansible never runs
  them as they are: `install` adds the profile and removes the picks that the
  profile includes. A list of ids, like `profile.json`, says what the file is.
- **`install` writes its own playbook in a temporary folder.** `picked.json`
  holds only the picks. With `--no-save`, the profile of the run is not the
  saved profile. A temporary playbook holds both cases. It goes in a folder that
  only the user can read, and local-env removes it after the run.
- **The sudo password goes to Ansible on stdin, not in a file.** A file puts the
  password on the disk, and a SIGKILL or a crash leaves it there. An environment
  variable or a command-line argument (`-e ansible_become_password=…`) is
  visible to other processes of the user (`ps`). Ansible reads `-` as stdin
  until the end, before it starts the play, so the password is only in the
  memory of local-env and Ansible. Ansible also removes the spaces at the start
  and end of a password file, but only the newline from stdin: a password that
  starts or ends with a space works only on stdin. The sudo cache (`sudo -v`
  before the run) does not work: macOS keeps it for each terminal, Ansible's
  sudo has no terminal, and the cache expires after 5 minutes.
- **The run folder is removed on signals, not only at the end.** Without a
  signal handler, Ctrl-C ends the process before its `finally` runs, and the
  folder stays in `$TMPDIR`. It holds no secret, only the playbook and the
  links. A SIGKILL or a crash cannot be caught, so the next run removes the
  folders of runs whose process is gone. A folder of a run that is still active
  stays: two installs can run at the same time.
- **The playbook names each role one time.** It can name a root by path, and a
  profile names its dependencies by name. Ansible does not see that these are
  the same role, so a pick that the profile includes runs two times.
  `playbookRoots` (`services/dashboard/role-graph.ts`) removes a root that
  another root includes.
- **The temporary playbook uses absolute paths for plain roles.** It is not in
  `volumes/tools/`, so a path relative to the home folder does not work there.
  The output reads the name of the role from the end of the path, so it does not
  change.
- **`--no-save` keeps the saved profile wanted.** A profile that runs one time
  does not replace the saved profile. Without this rule, the next
  `local-env install` installs the tools of the saved profile again, as new.
- **Profiles have their own page, not a view of the Tools page.** A profile
  controls the tools of the Mac and the Docker stacks. It is the setup of the
  user, not one more tool. A dropdown in the sidebar does not work for hundreds
  of profiles, and it cannot show what a profile brings.
- **The CLI asks for the profile, it does not open the dashboard.** The user ran
  a command in the terminal and stays there. A new user, or a user whose profile
  left the sources, gets the same select.
- **local-env never uninstalls.** An Ansible role cannot always undo what it
  did. A tool can also hold data of the user. The user removes it.
- **The dashboard asks the agent to run the install.** The dashboard runs in a
  container. The install needs the Mac, the user and sometimes sudo. The
  dashboard agent is a process on the Mac that runs the real `local-env install`
  in a terminal, so the install is the same from the dashboard and from a
  terminal ([Dashboard terminal](dashboard-terminal.md)).
- **The CLI deploys the stacks, not an Ansible role.** The docker provider of
  the CLI already links the stack to its template, saves the deployed version
  for the three-way merge, rewrites `build:` and asks for registry logins. An
  Ansible role cannot do these steps. Ansible also converges: if the user
  removes a stack, the next run deploys it again.
- **The CLI looks at the names before it creates a stack.** `POST /api/stacks`
  of Dockhand replaces a stack of the same name, and its compose file, without
  an error. The CLI looks before the confirmation, and again just before the
  create, because the playbook can take minutes.
- **`stacks.json` records a stack one time.** A stack that a profile needs is a
  start for the user, not a state to keep. If the user removes it, the CLI does
  not deploy it again. A stack that exists already is recorded too.
- **The stacks are in `volumes/tools/stacks.json`, not in `installed.json`.**
  The keys of `installed.json` are role ids, and the CLI forgets the keys of
  roles that are no longer wanted.

- **One form for all the variables, not a sheet for each role.** Ansible's
  variables are global: one value goes to every role that uses the name. One
  field for each name says so, and shows when two tools declare a name
  differently. A sheet for each role showed the same variable in several places,
  with notes about which value wins.
- **The form covers what the next install runs.** Whether a profile gives a
  value has one answer there. The fields are in panels by role, so a profile
  with many tools stays readable.
- **The value of a profile always wins.** Its owner chose it. A pick that the
  profile includes runs inside the profile, so the user's value would only
  replace the owner's.
- **Picking a tool does not need its values.** The install needs them: the
  Variables button counts what is missing, and Install from the dashboard waits
  for them: a form is better than questions in the terminal sheet. The CLI in a
  terminal asks for them. A rule on the pick was hard to follow and blocked
  picks for values that a profile gives.
- **Saved values have their own tab.** They are kept for a later profile or
  pick, but they are not what the user sets now.
- **The values are per variable name, not per pick.** An unpick, a profile
  change or a role that leaves the sources does not remove a value. When the
  user picks the tool again, the values are there.
- **They are called variables.** That is what they are in Ansible, and the word
  says that a value is shared by name. "Settings" and "options" are taken by
  local-env's own settings and by command-line options.
- **`local-env vars` is its own command, not part of `install`.** `install`
  takes a profile name as its argument, and changing a value is not an install.
  `vars set` checks the value against the spec, as the sheet does.
- **Inputs come from `meta/argument_specs.yml`.** It is the format of Ansible.
  Ansible checks the values before the role runs, so a wrong value stops the
  role with a clear message. Galaxy roles have the same file. A role does not
  need local-env to declare its inputs, like a template.
- **A role cannot ask a question during the run.** Ansible runs without a
  terminal, so `pause` and `vars_prompt` do not wait. The CLI asks every
  question before Ansible starts: the sudo password, the stack variables and the
  inputs.
- **A value is per variable name, not per role.** The extra vars of Ansible are
  global: a value for `git_email` goes to every role that reads it. A value per
  role is not possible without a change of the roles.
- **The values are in `volumes/tools/variables.json`.** The dashboard can write
  only to `volumes/tools/`.
- **The CLI gives only the inputs of the wanted roles.** Extra vars win over
  every other variable of every role. A value of a role that is not wanted can
  change a role that does not declare it.
- **local-env saves a list as a list, not as text.** Ansible checks that the
  text `a,b` can be a list, but it does not change the variable: the role gets
  the text, and a `loop` on it fails. local-env splits the text at the commas
  before it saves it, and parses a dict from JSON.
- **A value that a parent role gives is not asked or passed.** A profile can
  configure its tools with `vars:` in its dependencies. Ansible accepts this for
  a required option. To ask the user would block a pick for no reason. To pass a
  saved value would replace the value of the profile, because extra vars win
  over `vars:`.
- **That value shows disabled, not hidden.** A hidden field looks like a bug,
  and the count of the panel does not match the spec. A disabled control shows
  the value of the profile where the user looks for it, and that it cannot be
  changed there.
- **A value of `defaults/main.yml` is a default.** Ansible accepts it for a
  required option, so local-env does not ask for it.
- **The dashboard sends only the values that change.** `local-env install` can
  save an answer while the page is open. A save of the whole map from the page
  would erase this answer. The server merges each change into the file as it is.
- **A click outside the sheet does not close it.** A text field saves when it
  loses the focus. A sheet that closes by a stray click can lose the text, and a
  value that is not valid disappears without a word. Save and Escape save the
  drafts first, and stop on a value that is not valid.
- **The CLI does not give a default.** Ansible does not apply the `default` of a
  spec. As an extra var, the default wins over the `vars/` of the role and over
  `set_fact`. The role gives its default itself.
- **The values go in a file, not on the command line.** `-e name=value` shows in
  `ps` for every process of the user. The file is in the run folder, mode 0600,
  and the run folder goes when the run ends.
- **A changed value makes the roles that use it changed.** A role applies a
  value only when it runs: a new git email changes nothing on the Mac until the
  next install. The Install button turns primary, as for a new revision, so the
  user does not think that the value applies already. `installed.json` records
  the values that each role got, so the dashboard compares them.
- **A missing value without a terminal stops the install before Ansible.** If
  the install starts, the role fails in the middle of the run. The message names
  each input and the roles that use it.
- **Secrets are not supported yet.** A secret must not be on the disk, in an
  environment variable or on a command line. local-env has no store for it yet.
  A required secret stops the install before Ansible: the role fails without it.

## Limits

- local-env does not uninstall tools.
- A dependency is found by name in all the sources. If two sources have a role
  with this name, local-env records both as wanted. Ansible runs only the first
  one that it finds. If two sources have a collection with the same name, the
  CLI links only the collection of the first source.
- A Galaxy collection that a `galaxy.yml` names by a git URL or a path installs,
  but the dashboard cannot match its roles to it: they show as **Missing**.
- The revision of a tool does not change when a new version of a Galaxy
  collection comes out. Only a change of the range in `galaxy.yml` does.
- Of `local-env.yml`, only `secrets` and `logins` are in the revision: they
  change the run. A change of `label`, `stacks` or `skills` is not a new
  revision. The card of your profile shows the stacks to deploy and the skills
  to install. A new stack does not count on the Install button.
- The dashboard shows a Galaxy role without its description and its tags: the
  collection is not in the sources.
- The scan for `become` finds only `become: true` or `yes`. A role with a
  templated value (`become: "{{ … }}"`) fails without the password. The CLI then
  names the role.
- `cryptography` stays below 51 until `ansible-core` stops importing DSA, which
  `cryptography` 51 warns about (a comment in `ansible-requirements.txt` says
  so). Renovate proposes 51, and its pull request fails until then.
- local-env's Python has only what `ansible-core` needs. A module that needs
  another Python library (`boto3`, `hvac`) fails.
- The first install of `ansible-core` needs the network: uv downloads it from
  PyPI and its Python from GitHub. A Python that an older pin used stays in
  `volumes/ansible/python/`.
- With `--verbose`, stdin is a pipe, not the terminal: a role that asks a
  question (`pause`, `vars_prompt`) gets no answer. The CLI cannot name a role
  that needs a password it did not ask for: Ansible's own output shows the
  error.
- `local-env setup` does not ask for a profile yet.
- When the profile is saved, the dashboard does not install it. The user starts
  the install with the Install button, or with `local-env install`.
- When profiles are in the sources, the sidebar does not show the domain.
- Only stack templates (`"type": 3`) can be stacks of a tool. Container
  templates have no folder to name them.
- The CLI does not use the `env` entries of a template in `templates.json`. It
  asks only for the required variables of the compose file.
- The dashboard does not show the stacks that `local-env install` deployed.
- local-env does not support secrets (`no_log: true`) yet. It never shows, asks
  for or saves them, and it does not give a secret from `variables.json` to
  Ansible. If a wanted role requires one without a default, `local-env install`
  stops and names it. The dashboard shows it as not supported.
- The dashboard reads the inputs of a Galaxy role only after the first install
  of its collection. Before, the sheet does not show them, and the install
  installs the collection, then asks.
- A changed value of an input of a Galaxy role does not make a tool changed:
  `installed.json` records only the roles of the sources.
- The sheet shows a `list` or a `dict` as a text field. An item of a list cannot
  contain a comma. A list of dicts is not possible in the sheet: write it in
  `variables.json`.
- When two roles declare the same input with different types or choices, the
  sheet and the CLI use the first declaration.
- A required `bool` without a value shows its switch off. To save `false`, the
  user turns it on, then off.
- When a role that runs sets a variable for a dependency, no user value goes to
  any role for this name: extra vars are global. Another role that includes the
  same dependency without the value gets the role's default.
- local-env reads `defaults/main.yml` (or `.yaml`) only, not a `defaults/main/`
  folder. It does not evaluate Jinja: a `when:` on a dependency entry, or a
  value that is `"{{ … }}"`, counts as given.
