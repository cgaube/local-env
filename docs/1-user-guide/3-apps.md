# Deploy apps

An **app** is something that runs in Docker: a mail catcher, a database, a wiki.
Your sources offer them (their authors write them as Docker templates). Deploy
them from the dashboard or in a terminal. Dockhand, which runs them, calls a
deployed app a **stack**: that word only shows there.

## From the dashboard

Open `https://local-env.dev.test/apps`. The page lists the apps of every source,
as a table. Search them, or filter them by source, category and status (running,
stopped or not deployed), as on the Tools page. Click a row to open its details,
which say what the deploy needs:

- **Asks for**: values that only you can give (a password for the app). The
  terminal asks for them.
- **From your vault**: secrets that local-env reads from your company's vault
  with your session. You never type them.
- **Private images**: the registry login that the images need.

In the details, click **Deploy**. The terminal opens and runs `local-env deploy`
on your computer. It asks for the values, logs in to the registry when needed,
reads the secrets, then deploys the app and prints its address. Once its stack
is in Dockhand, its row says **Running**, with a link to the app, or **Stopped**
while the app does not run. The **Routes** page lists every address behind the
proxy, including the containers that no app of your sources deployed: a stack
that you made in Dockhand, or a container that you started with a
`VIRTUAL_HOST`.

Once an app is deployed, its row has a **Manage** button (and the details have
**Manage in Dockhand**). It opens Dockhand on that app's stack: stop or start
it, read its logs, edit it or remove it there.

The dashboard needs `local-env start` to run things on your computer. Without
it, use the terminal.

An app that you run on the computer, not in Docker, gets its name too: see
[Servers on your computer](10-servers-on-your-computer.md).

## In a terminal

```sh
local-env deploy acme/mail   # <source>/<app>
local-env deploy mail        # the name alone, when only one source has it
local-env deploy             # pick one in a list
```

`--yes` deploys without asking first. A value that only you can give still needs
a terminal.

## After the deploy

- Dockhand, at `https://docker.dev.test`, manages the app's stack: its logs, its
  containers, its variables. Change it there.
- When your team changes the app, `local-env update` says so.
  `local-env apps update`, or **Update apps** on the Apps page, shows the change
  and applies it. Your own edits to the stack are kept.
- Secrets from the vault are read again before each app change: a rotated secret
  reaches the app then.
- An app deploys once. To deploy it again, remove its stack in Dockhand first.

## Other catalogs

Dockhand's own **Templates** page is hidden: your sources' apps are deployed
from the dashboard, which gives them their secrets and keeps them up to date. To
use other catalogs (Lissy93, a vendor's list), show the page again: in Dockhand,
hover over the version at the bottom of the sidebar, click the pencil, then the
eye of **Templates**. Add the catalog under **Settings → Templates**. Their
stacks get Dockhand's image updates, not app updates.
