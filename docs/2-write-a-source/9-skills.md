# Offer AI skills

Your team can give each employee the same AI agent skills: a code review, the
rules of your design system, the steps of your release. A skill is a folder with
a `SKILL.md`, in a git repository. Two files decide what each computer gets:

- The manifest of your source lists the repositories. Their skills are the
  catalog of the **Skills** page of the dashboard. An employee can install any
  of them from there.
- The `local-env.yml` of a profile names the skills that it installs.
  `local-env install` installs them with the tools.

```yaml
# local-env.yml, at the root of the source
name: acme
skills:
  - acme/ai-skills # all the skills of the repository
  - source: anthropics/skills
    skills: [pdf, docx] # only these skills
    ref: v1.4.0 # optional: a tag, a branch or a commit
```

```yaml
# ansible/profiles/roles/frontend/local-env.yml
label: Frontend
skills:
  - code-review # a skill that the manifest of this source lists
  - shared/pdf # a skill that the manifest of the source shared lists
```

## The repositories

An entry of `skills` in the manifest is the repository, or a mapping with a
`source`:

- `source` is what `npx skills add` accepts: `owner/repo` on GitHub, a git URL
  (`https://git.acme.com/ai/skills.git`, `git@git.acme.com:ai/skills.git`), or
  the URL of one skill folder.
- When your skills live in a repository that holds other things, such as your
  application code, name their folder (`acme/app/skills`). local-env then
  downloads only that folder, not the whole repository.
- `skills` gives only some skills of the repository, by name. A public
  repository can hold many skills, examples and templates among them: name the
  skills that you want.
- `ref` pins the repository to a tag, a branch or a commit. Without it, each
  update gets the default branch.

An update first asks each repository for its commit (`git ls-remote`). When the
commit moved, it downloads the list of files to see whether a folder with a
`SKILL.md` changed. It clones the repository only when one did, when its
manifest entry changed, or when a skill of it must be installed or repaired. A
repository that is a folder on the computer is read each time.

local-env clones each repository with the git login of the computer, as
`npx skills add` does. A private repository works when the employee can clone
it. Git never asks for a password: if the clone fails, the dashboard and
`local-env doctor` show the error and how to log in (for example
`gh auth login`).

To keep your skills in the source repository itself, list the source repository.
local-env does not read a `skills/` folder of the source on its own.

`local-env sources add` refuses the source when a repository can't be fetched,
or has no skill of a name that `skills` gives.

## The skills of a profile

`skills` in the `local-env.yml` of a profile names the skills that it installs.
A name is a skill of a repository that the manifest of the same source lists.
`<source>/<skill>` is a skill that the manifest of another source lists, by its
manifest `name`, as for stacks. Only profiles install skills: local-env ignores
`skills` in the `local-env.yml` of another role.

- An employee gets the skills of their profile, and of the profiles that it
  includes. Put the skills of every computer in a base profile that the others
  include.
- `local-env install` installs them after the playbook. `sources add`,
  `sources sync`, `skills update` and `onboard` install them too.
- Their switch on the Skills page is on, and the employee cannot turn it off.
  When an employee removes one by hand, the next update installs it again.
- The employee picks the other skills of the catalog on the Skills page.
- When the profile changes, the next install removes the skills of the old
  profile that the employee did not pick.
- When a skill with the same name is already installed outside local-env,
  local-env does not replace it. The employee sees a warning, and
  `local-env doctor` reports it.
- When no repository of that manifest has a skill of that name, local-env does
  not install it, even when another source offers it. The update and
  `local-env doctor` say so. A skill of another source needs that source on the
  computer too.

## Change a skill

Change the skill in its repository, then push. Each computer gets the change at
its next `local-env sources sync` or `skills update`. `local-env update` says
that it waits.

An employee who edits an installed copy loses the edit at the next update. The
output names the skill. To change a skill for yourself only, copy it under a new
name: local-env does not manage that copy.

When you take a skill out of your repositories, local-env keeps it on each
computer. The Skills page shows it as no longer offered, with Remove and Keep.
