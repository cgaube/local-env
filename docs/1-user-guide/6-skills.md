# AI skills

Your sources can offer skills for your AI agents: Claude Code, Codex, Cursor,
GitHub Copilot and more. local-env installs them for every agent on your
computer, and keeps them current.

## Install skills

Skills work like the tools: you pick them, then you install them.

1. Open the **Skills** page of the dashboard. Its **Catalog** tab shows the
   skills of your sources.
2. Search by name, or filter by source, repository or status.
3. Turn on the switch of each skill that you want. To see the full description
   of a skill, where it is and which agents see it, click its name.
4. Click the **Install** button, at the bottom of the sidebar.

When only skills wait, the **Install** button runs `local-env skills update` in
the terminal of the dashboard: no playbook and no password. To remove a skill,
turn off its switch, then click the **Install** button.

Your profile can install skills too. The details of a profile on the Profiles
page name them. Their switch is on, and you cannot turn it off. When you change
your profile, the next install removes the skills of the old profile that you
did not pick.

Each skill has one copy in `~/.agents/skills`. Most agents read this folder.
Agents with their own folder, such as Claude Code, get a link to the copy. To
turn off the links of such an agent, click **Configure agents** at the top of
the page, then **Save**.

## Keep them current

```sh
local-env skills update
```

This command fetches the skill repositories of your sources. It installs the
skills that you picked and the skills of your profile, removes the ones that
nothing wants now, and updates all the skills that changed. `local-env install`,
`local-env sources sync`, `local-env sources add` and `local-env sources remove`
do the same as their last step. `local-env update` only says which skills wait.
A pick is saved with the name of its source: when you remove a source, its picks
go, and the output names them. Pick the skills again from the source that offers
them now. On the Skills page, **Update skills** runs this command in the
terminal of the dashboard: it updates all your skills in one step.

> [!WARNING]
> Do not edit an installed skill. The next update replaces your edit with the
> copy of the source, and names the skill in its output. The details of an
> edited skill on the Skills page show a warning. To change a skill for
> yourself, copy it under a new name.

To read what an installed skill tells your agents, open its details on the
Skills page and choose **View content**: the modal shows its `SKILL.md`.

## Skills of your own

local-env never changes a skill that it did not install. The Skills page shows
these skills in its **Other** tab. When one of them has the name of a skill that
a source offers, local-env does not install the skill of the source.

When a source lists the repository that one of your skills came from, the
Catalog tab shows the skill as **On your computer**. Turn its switch on to adopt
it. local-env asks first, then picks the skill. The next update, with the other
skills you picked, manages your copy from then on. It replaces the copy if it
differs from the repository: your edits are lost. The **Other** tab has an
**Adopt** button for the same skill. It asks the same question, then runs the
update at once. **Keep** and **Adopt** go in opposite ways, so you can change
your mind later.

When a source stops offering a skill, local-env keeps it. The Skills page and
the Overview show it, with **Remove** and **Keep**. **Keep** makes it one of
your own skills.

## Telemetry

local-env installs skills with the
[skills](https://github.com/vercel-labs/skills) library from Vercel, and always
turns off the telemetry of that library. When you run `npx skills` yourself, set
`DISABLE_TELEMETRY=1` to turn it off:

```sh
alias skills='DISABLE_TELEMETRY=1 npx skills'
```
