# Offer AI skills

Your team can give each employee the same AI agent skills: a code review, the
rules of your design system, the steps of your release. A skill is a folder with
a `SKILL.md`, in a git repository. List the repository in the manifest of your
source. Then each employee installs its skills from the **Skills** page of the
dashboard.

```yaml
# local-env.yml
name: acme
skills:
  required: [code-review]
  repositories:
    - acme/ai-skills # all the skills of the repository
    - source: anthropics/skills
      skills: [pdf, docx] # only these skills
      ref: v1.4.0 # optional: a tag, a branch or a commit
```

## The repositories

An entry of `repositories` is the repository, or a mapping with a `source`:

- `source` is what `npx skills add` accepts: `owner/repo` on GitHub, a git URL
  (`https://git.acme.com/ai/skills.git`, `git@git.acme.com:ai/skills.git`), or
  the URL of one skill folder.
- `skills` gives only some skills of the repository, by name. A public
  repository can hold many skills, examples and templates among them: name the
  skills that you want.
- `ref` pins the repository to a tag, a branch or a commit. Without it, each
  update gets the default branch.

local-env clones each repository with the git login of the Mac, as
`npx skills add` does. A private repository works when the employee can clone
it. Git never asks for a password: if the clone fails, the dashboard and
`local-env doctor` show the error and how to log in (for example
`gh auth login`).

To keep your skills in the source repository itself, list the source repository.
local-env does not read a `skills/` folder of the source on its own.

## Required skills

`required` names the skills that every Mac gets, with no question. Each name
must be a skill of one of your repositories. `local-env sources add` refuses the
source when a required skill is in none of them, or in two of them.

- `sources add`, `sources sync`, `update`, `skills update` and `onboard` install
  them.
- The Skills page has no Remove button for them.
- When an employee removes one by hand, the next update installs it again.
- When a skill with the same name is already installed outside local-env,
  local-env does not replace it. The employee sees a warning, and
  `local-env doctor` reports it.

## Change a skill

Change the skill in its repository, then push. Each Mac gets the change at its
next `local-env update`, `sources sync` or `skills update`.

An employee who edits an installed copy loses the edit at the next update. The
output names the skill. To change a skill for yourself only, copy it under a new
name: local-env does not manage that copy.

When you take a skill out of your repositories, local-env keeps it on each Mac.
The Skills page shows it as no longer offered, with Remove and Keep.
