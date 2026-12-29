# Docker catalog

Status: done. The Docker templates of the sources, deployed from the dashboard
or with `local-env deploy`, with their registry logins, their variables and
their secrets from the vault.

## What it does

- The dashboard's **Docker** page lists the stack templates of every source as a
  table: the title, description and categories of `templates.json`, and what a
  deploy needs (the variables it asks for, the secrets it reads from the vault,
  the registries of its private images). Like the Tools table, a filter bar (a
  search, then Source, Category and Status, with a chip for each active filter)
  narrows the rows, and pages of 10 to 100 rows follow (50 by default).
- A row shows the template with its description and categories, its source, its
  status and its addresses, then **Deploy** (until a stack of the template's
  name exists) or **Manage** (a link to the stack in Dockhand), and **Details**.
  The title and **Details** open a details pane with what a deploy needs, and,
  once deployed, **Running** or **Stopped** and **Manage in Dockhand**. The
  Tools, Profiles and Skills tables share the same cells
  (`features/table-cells`).
- **Deploy** opens the terminal sheet and runs
  `local-env deploy <source>/<folder>` on the Mac
  ([Dashboard terminal](dashboard-terminal.md)).
- `local-env deploy [template]` does the same in a terminal: a template id, a
  folder or stack name that only one source has, or a pick in a list. `--yes`
  skips the confirmation.
- Dockhand's own Templates page is hidden, and the sources are not listed there.
  The user can show the page again for other catalogs.

## How it works

```mermaid
sequenceDiagram
  participant Page as Docker page
  participant Dash as dashboard server
  participant Agent as dashboard agent (Mac)
  participant CLI as local-env deploy
  participant Vault as vault CLI (aws, vault)
  participant DH as Dockhand
  Dash->>Page: templates topic (listTemplates of /sources)
  loop when a compose container changes (projects.json, from proxy-connector)
    Dash->>DH: GET /api/stacks (names and states)
    Dash->>Page: stacks topic
  end
  Dash->>Page: routes topic (routes.json): Running, a link per host of its stack
  Page->>Dash: Deploy: start deploy acme/mail (WebSocket)
  Dash->>Agent: start deploy acme/mail
  Agent->>CLI: local-env deploy acme/mail --yes (pty)
  CLI->>DH: registry logins, if needed
  CLI->>Vault: read the template's secrets
  CLI->>Page: asks for the variables (terminal)
  CLI->>DH: POST /api/stacks (compose, envVars)
  CLI->>CLI: snapshot and template link
```

`services/dashboard/templates.ts` lists the templates of the sources.
`apps/cli/src/commands/deploy.ts` deploys one, with
`apps/cli/src/providers/docker/stack-deploy.ts`, which `install` shares for the
stacks that tools need. A stack is **Deployed** when Dockhand has a stack of the
template's name. **Running** or **Stopped** comes from the routes and from the
state of the compose containers (`volumes/proxy/projects.json`).

## Rules

- Templates are plain Portainer templates: nothing local-env specific. A stack
  is linked to the template with the same top-level compose `name:`.
- Templates declare no network. `proxy-connector` attaches every container with
  a `VIRTUAL_HOST` to the `local-env` network.
- Users deploy from the dashboard (`local-env deploy`), not from Dockhand's
  Templates page, which can not give a stack its secrets.
- The dashboard does not stop, start or remove a stack: **Manage** opens
  Dockhand's Stacks page, searched for the stack's name and opened (`search` and
  `expand`), in the local environment. The id of that environment comes from
  Dockhand with the stacks (`stacks` topic), never a fixed `1`.
- `apps update` and `sources sync` use the deployed version as the base of a
  three-way merge, so the user's edits stay.

## Why

- **Our own catalog, not Dockhand's Templates page.** A deploy from Dockhand's
  page can't get secrets from the vault. Dockhand gives a stack template only
  its compose file and a name: the template's `env` is dropped. Every way
  Dockhand has to get a secret (a secret variable, a provider's selector, an
  inline reference) lives in the stack's environment, which stays empty. We
  tried to make local-env a Vault, a 1Password Connect and an Infisical provider
  for Dockhand: each works once the stack's environment points at it, and none
  can be reached from the Templates page. Deploying ourselves gives every stack
  its logins, variables, secrets and link from the start.
- **Separate from Tools.** Roles share one set of variables for the whole
  install (`variables.json`); a stack's variables are its own. One table would
  mix the two.
- **A command, run by the agent.** The Deploy button runs the same command as
  the terminal: its questions, the vault login and the output work as in a
  terminal, with no copy of them in the page. `deploy` is apart from `install`:
  it deploys one app once, with no playbook and no sudo, and the stack then
  lives in Dockhand.
- **Deploy once.** A second copy of a template would have the same name, which
  links stacks to templates. To deploy again, the user removes the stack in
  Dockhand.
- **Docker's events, not a timer.** Dockhand has no event stream, and a stack
  removed there must not still show as deployed. A stack's state is the state of
  its containers, and `proxy-connector` already follows Docker's events for the
  routes: it writes `projects.json` when a compose container changes, and the
  dashboard asks Dockhand then. The dashboard gets no Docker socket: it is
  served to the browser. Both containers run in Docker's VM, so the file's
  events reach the dashboard on every engine.
- **The status on the card, and a Routes page apart.** A list of routes beside
  the cards showed the same apps twice, so the card says whether the app runs
  and where, and the Docker page has no list of routes. Every route, the
  containers' and the Mac's, is on the Routes page
  ([Host routes](host-routes.md)); `local-env proxy routes` lists the same.
- **Hidden, not removed.** Dockhand's Templates page stays one click away for
  other catalogs, which local-env leaves alone.

## Limits

- The variables are asked in the terminal, not in a form of the page.
- A secret rotated in the vault reaches the stack at the next template change,
  not before.
- Container templates (`"type": 1`) are not in the catalog.
- A stack deployed outside local-env, from Dockhand, has no secrets:
  `sources sync` says so.
- The sidebar step does not hide Templates in a sidebar the user changed.
- A change in Dockhand that touches no container (a stack created and never
  started) reaches the card when the page loads again.
