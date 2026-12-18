---
layout: home
hero:
  name: local-env
  tagline:
    A local development environment for macOS. Your team's apps, tools, AI
    skills and MCP servers on every computer.
  image:
    src: /logo.svg
    alt: local-env
  actions:
    - theme: brand
      text: Install local-env
      link: /user-guide/install
    - theme: alt
      text: Write a source
      link: /write-a-source/source-repo
features:
  - icon: 🔒
    title: An HTTPS proxy
    details:
      Every container with <code>VIRTUAL_HOST=name</code> is served at
      <code>https://name.dev.test</code>, with a certificate that your computer
      trusts.
    link: /user-guide/everyday
  - icon: 📦
    title: A catalog of apps
    details:
      The Docker apps of your sources. One click deploys one, with its secrets
      from your vault, and its containers update on their own.
    link: /user-guide/apps
  - icon: 🛠️
    title: Tools
    details:
      The tools of your sources (Git, Node.js, a CLI…), which <code>local-env
      install</code> installs on your computer.
    link: /user-guide/tools
  - icon: 🤖
    title: AI skills and MCP servers
    details:
      The skills and the MCP servers of your team for Claude Code, Codex, Cursor
      and more. Pick them on the dashboard. local-env sets them up for every
      agent on your computer and keeps them current.
    link: /user-guide/skills
  - icon: 🔑
    title: Logins and secrets
    details:
      <code>local-env login</code> signs you in to the accounts your sources
      need (registries, AWS, Vault). Secrets come from your company's vault,
      never stored by local-env.
    link: /user-guide/logins
  - icon: 📊
    title: A dashboard
    details:
      At <code>https://local-env.dev.test</code> — your apps and routes, your
      sources, your tools, your profile, your AI skills and your MCP servers.
    link: /user-guide/everyday
---

::: tip Sources

Your team's **sources** hold the apps, the tools, the lists of skills and the
MCP servers: git repos that you add with `local-env sources add`. local-env
ships none. To write one, start from the
[template](https://github.com/cgaube/local-env-templates-example): see
[Create a source](2-write-a-source/1-source-repo.md#start-from-the-template).

:::

## User guide

For everyone who runs local-env on their computer.

- [Install local-env](1-user-guide/1-install.md)
- [Everyday use](1-user-guide/2-everyday.md)
- [Deploy apps](1-user-guide/3-apps.md)
- [Install tools](1-user-guide/4-tools.md)
- [Log in to your accounts](1-user-guide/5-logins.md)
- [AI skills](1-user-guide/6-skills.md)
- [MCP servers](1-user-guide/7-mcp-servers.md)
- [Telemetry](1-user-guide/8-telemetry.md)
- [Troubleshooting](1-user-guide/9-troubleshooting.md)

## Write a source

For the teams that give templates, tools, skills and MCP servers to the others.

- [Create a source](2-write-a-source/1-source-repo.md): the repo and its
  manifest
- [Docker templates](2-write-a-source/2-docker-templates.md)
- [Write tools and profiles](2-write-a-source/3-tools.md)
- [Tool variables](2-write-a-source/4-variables.md)
- [Secrets](2-write-a-source/5-secrets.md): from AWS Secrets Manager and
  HashiCorp Vault, for tools and Docker templates
- [Offer AI skills](2-write-a-source/9-skills.md): the skill repositories of
  your team, and the skills that every computer gets
- [Offer MCP servers](2-write-a-source/10-mcp-servers.md): the servers of your
  team, and the ones that every computer gets
