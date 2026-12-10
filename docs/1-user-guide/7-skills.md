# AI skills

Your sources can offer skills for your AI agents: Claude Code, Codex, Cursor,
GitHub Copilot and more. local-env installs them for every agent on your Mac,
and keeps them current.

## Install skills

Open the **Skills** page of the dashboard. Its **Catalog** tab shows the skills
of your sources. Search by name, or filter by source, repository or status, then
click **Install**. The toast that follows has an **Undo** button. To see the
full description of a skill, where it is and which agents see it, click its
name.

Your profile and the tools that you pick can install skills too. The Tools page
and the details of a profile name them. local-env installs them with
`local-env install`, with no question, and they have no **Remove** button. When
you change your profile, local-env keeps the skills of the old one: remove them
from the Skills page.

Each skill has one copy in `~/.agents/skills`. Most agents read this folder.
Agents with their own folder, such as Claude Code, get a link to the copy. To
turn off the links of such an agent, click the agents button of the Catalog tab,
then **Save**.

## Keep them current

```sh
local-env skills update
```

This command fetches the skill repositories of your sources. It installs the
skills of your tools, and updates the skills that changed. `local-env install`,
`local-env update` and `local-env sources sync` do the same as their last step.
On the Skills page, **Update** runs this command in the terminal of the
dashboard.

> [!WARNING]
> Do not edit an installed skill. The next update replaces your edit with the
> copy of the source, and names the skill in its output. The details of an
> edited skill on the Skills page show a warning. To change a skill for
> yourself, copy it under a new name.

## Skills of your own

local-env never changes a skill that it did not install. The Skills page shows
these skills in its **Other** tab. When one of them has the name of a skill that
a source offers, local-env does not install the skill of the source.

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
