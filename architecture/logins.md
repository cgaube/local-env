# Logins

Status: done. The logins live in the [source manifest](source-manifest.md).

## What it does

A **login** is an account that a source needs the user to be signed in to. A
source declares its logins once, in its **manifest**: `local-env.yml` at the
root of the source. local-env checks them, asks the user to log in when one is
missing, and shows their state.

There are three types of login:

| Type       | For                                      | The credential                                                                              |
| ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| `registry` | Private images of the source's templates | A token that the user types, or for AWS ECR a token from an `aws` login. Dockhand keeps it. |
| `aws`      | AWS Secrets Manager, read by roles       | The AWS CLI's SSO session (`~/.aws/sso/cache`)                                              |
| `vault`    | HashiCorp Vault, read by roles           | The Vault CLI's token (`~/.vault-token`)                                                    |

local-env never keeps an AWS or a Vault secret. Roles read their secrets with
the vendor's CLI, which uses the session. local-env makes sure that the CLI is
installed, configured and logged in **before** anything runs.

The guides give the manifest format and the commands:
[Logins](../docs/1-user-guide/5-logins.md) for the user, and
[Secrets](../docs/2-write-a-source/5-secrets.md) for the author. In short:

- A source declares its logins, and the secrets that fill the variables of its
  roles and stacks, in its manifest (`logins` and `secrets`).
- `local-env install` and `deploy` ready the logins that they need before
  anything runs. `local-env login` and `logout` manage all of them.
  `local-env sources list` and `doctor` show their state.
- The dashboard shows the logins in the Overview and never logs in.

## How it works

```mermaid
flowchart LR
  manifest["&lt;source&gt;/local-env.yml<br/>name, label, logins, secrets"] -->|"secrets of the inputs it declares"| role["ansible/…/roles/&lt;role&gt;<br/>meta/argument_specs.yml: github_token<br/>local-env.yml: secrets: [npm_token], logins: [acme-dev]"]
  manifest -->|type: registry| dockhand[(Dockhand registries)]
  manifest -->|type: aws| awscfg["~/.aws/config<br/>[sso-session local-env-…] + [profile local-env-&lt;source&gt;-&lt;login&gt;]"]
  manifest -->|type: vault| vaulttoken["~/.vault-token<br/>(written by vault login)"]
  role --> extra["extra-vars.json<br/>local_env.logins, saved variables (no secret)"]
  role -->|read by local-env| pipe
  pipe["named pipe secrets.yml<br/>github_token: !unsafe …"] --> ansible["ansible-playbook"]
  extra --> ansible
  state["volumes/logins.json<br/>not asked, written profiles"] -.-> manifest
```

Each login type is a `LoginType` (`apps/cli/src/logins/types.ts`), and each
session type is a `SessionLoginType` (`aws.ts`, `vault.ts`). `prepare.ts` finds,
readies and reads the logins and secrets of a consumer, a role or a stack.
`install` does this before the sudo password. The secrets reach Ansible through
a named pipe in the run folder (`apps/cli/src/core/secret-pipe.ts`), never the
disk.

## Rules

- A new login type adds its definition to `schemas/source-manifest.json`. A unit
  test compares the types.
- local-env keeps no AWS or Vault secret. The vendor's CLI keeps the session.
- The CLI never shows, stores or passes a registry token on a command line. It
  changes only the Dockhand registry of a full host (`ghcr.io`, not
  `ghcr.io/team`).
- Logins and secrets are resolved before the sudo password. A secret that cannot
  be read stops the run before anything runs.
- A role gets secrets only from its own source. A stack gets them the same way
  (`apps/cli/src/providers/docker/stack-secrets.ts`).

## Why

- **One manifest per source.** A source had `docker/registries.json`, and the
  secret managers needed a file too. A registry and a secret manager are the
  same thing for the user: an account to sign in to, declared by the source,
  checked, shared by the sources that use it. The manifest at the root serves
  the templates and the roles, and it has room for what a source says about
  itself (`label`). It is YAML, like the `local-env.yml` of a role.
- **Company vaults, not a store of local-env.** Companies keep their secrets in
  a vault already, with SSO, audit and rotation. A copy in local-env (or in the
  Keychain) is a second place to rotate and to protect.
- **The vendor's CLI owns the session.** The CLI handles SSO, MFA, profiles and
  `credential_process` as the company set them up. local-env holds no vault
  credential, and the compiled binary needs no SDK.
- **The source maps names to secrets, the role declares inputs.** The source
  knows the vault: its logins and where each secret is, once, like its logins.
  The role stays plain Ansible: an input of `argument_specs.yml`, a variable in
  its tasks, `-e github_token=…` without local-env. A Galaxy role that takes a
  token can be fed from the vault without a change: a role of the source asks
  for the name.
- **Only the role's own source.** A role of another team's source that declares
  `github_token` must not get your token: the source that owns a role decides
  what it gets. Logins can come from any source, since a company source can
  declare the accounts of every team, but the names stay per source.
- **local-env knows what to read before the run.** The inputs and the manifests
  say it: local-env makes the logins ready, checks every secret and reads only
  the ones that the tools of this install need. It cannot find them in the
  tasks.
- **One way for roles and stacks.** A secret is named after the variable it
  fills: an input of a role, a variable of a compose file. The same `secrets` of
  the manifest will serve the stacks, with one `secretCommand` per type.
- **local-env reads the secrets, not Ansible.** Ansible's lookups
  (`amazon.aws.secretsmanager_secret`, `community.hashi_vault`) need `boto3` and
  `hvac` in Ansible's Python. local-env's `ansible-core` has neither, and a role
  cannot install them for the run it is in. local-env runs the vendor's CLI,
  which it installs, with the session it just checked. A lookup of our own would
  be Python to ship and test, for the same commands.
- **The same code for roles and stacks.** A Docker stack gets its secrets from
  local-env too, before the deploy: `readSecret` serves both, and a provider is
  written once, in TypeScript.
- **Everything before the run.** A secret that cannot be read (no access, a
  wrong field, a session that ended) stops the install before any role runs, not
  in the middle. Each secret is read once, not at each use.
- **Read at every install, never kept.** Each install runs all the wanted tools
  again, and reads their secrets again: a rotated secret is picked up at the
  next install, and local-env has no copy to protect or to refresh.
- **A named pipe, not a file.** The run folder is the user's alone, but a file
  would hold the values on the disk for the whole run, and in a backup taken
  then. The pipe holds nothing on the disk: Ansible reads the values from the
  kernel.
- **The variable of the input, not a variable of local-env.**
  `{{ github_token }}` is what a role author writes anyway, and what the role's
  spec checks. The Variables form shows that the vault gives it, as it shows the
  values a profile gives.
- **`logins:` stays, for the CLI itself.** A role that syncs a bucket or writes
  to a Vault needs the login's environment, not a secret. With
  `environment: "{{ local_env.logins[name].env }}"`, the task is the same for
  AWS and Vault.
- **local-env names the AWS profile.** The source does not know the profiles of
  the user or of the other sources. A name that a source picks can be the name
  of another account in another source: its roles then read the secrets of the
  wrong account. `local-env-<source>-<login>` cannot clash, because the source
  name is unique, and it is the same on every Mac. Two sources that declare the
  same account get two profiles, but one sso-session: one login.
- **One sso-session for each Identity Center.** The SSO token belongs to the
  session, not to the profile. Profiles that share it need one browser login.
- **A clash of login names stops the install.** Extra vars are global. Picking
  one of the two would give a role the account of another source. The role names
  the source to fix it.
- **Log in before the playbook, not in it.** Without a session, the CLI fails at
  once (`Token for acme does not exist`, exit 255), and `no_log` hides the
  message. A login task in a role would stop the run in the middle, after other
  roles ran, and open a browser from the dashboard. Before the playbook, the
  user answers everything at the start and the run goes on alone.
- **local-env installs and configures the CLI.** Else, the first install cannot
  check a session: the role that installs the CLI and writes the profile runs in
  the playbook, after the check.
- **local-env writes `~/.aws/config` itself.** `aws configure set` cannot write
  an `[sso-session]` section: it writes the keys into `[default]`. The
  `sso-session` format refreshes the token without a new login, the old profile
  keys do not.
- **The dashboard never logs in.** It runs in a container. A login opens a
  browser or asks for a password: it belongs to a terminal on the Mac.
- **In the Sources card, not a card or a page of their own.** Logins belong to
  sources: each one shows under the source that needs it. What to do about one
  is in Needs attention, with the other problems of the page, so that the top of
  the Overview answers "is everything OK?".
- **The agent builds the list, not the container.** Mounting `~/.aws` and
  `~/.vault-token` into the dashboard gives a container the user's sessions. The
  agent already runs on the Mac as the user, behind a token, with the CLI's
  code: the dashboard needs no copy of it.
- **On open and on Check logins, no polling.** A login changes when the user
  logs in in a terminal: they come back and refresh. A timer would call AWS and
  Vault every minute for nothing.
- **ECR tokens from an `aws` login.** The ECR credential helper
  (`docker-credential-ecr-login`) serves only the docker CLI: Dockhand calls the
  Docker Engine API and sends the login itself. Dockhand has no ECR support
  ([Finsys/dockhand#1583](https://github.com/Finsys/dockhand/issues/1583)), and
  the one proposed there uses fixed IAM keys or an instance role, which Macs
  with SSO do not have. The `aws` login already holds the SSO session, so
  local-env gets the token with it and saves it like any registry login. 6 hours
  is half the life of a token: a deploy always gets one with 6 hours left or
  more.

## Limits

- Only `registry`, `aws` and `vault`. A new type is a new file in
  `apps/cli/src/logins/` and a line in its list.
- A registry token cannot come from a vault yet. An ECR token comes from an
  `aws` login; no other registry gets its token from a CLI.
- local-env gets a new ECR token only when a command runs. Dockhand has no hook
  before a pull, and its registry login is a fixed username and password: it
  cannot ask for a login at pull time, as the docker CLI asks its credential
  helpers (`docker-credential-ecr-login`). 12 hours after the last token,
  Dockhand's auto-update finds its registry check fails, skips the update and
  sends no notification: running apps keep running, and the update waits for the
  next command that gets a token. A pull from Dockhand's own page fails until
  then: `local-env login`. A timer was left out on purpose. A login at pull time
  would need a change to Dockhand.
- A secret rotated in the vault reaches a stack when local-env redeploys it (a
  template change), not before: the stack keeps the value Dockhand saved. A
  stack deployed from Dockhand, not with local-env, has no secrets: Dockhand's
  Templates page can't give them, which is why it is hidden
  ([Docker catalog](docker-catalog.md)).
- A role that uses `local_env.logins` runs only with local-env, unless it gives
  a default (`| default({'AWS_PROFILE': 'acme'})`). A role that takes a secret
  as an input runs without local-env with `-e`.
- A secret is text: an input of another type gets text, which Ansible converts
  and checks.
- local-env reads a secret of a role of the run even when the role skips the
  task that uses it (`when:`, tags): it cannot know which tasks will run.
- A binary secret (AWS `SecretBinary`) stops the install: local-env reads text
  only.
- If the CLI is killed with `kill -9` before Ansible reads the pipe, its writer
  (`/bin/cat`) stays, waiting, with the values in its stdin, until the Mac
  restarts. A Ctrl-C or a `kill` stops it.
- The values are in the memory of Ansible for the whole run. A task without
  `no_log` can print one.
- Two roles of one install that name the same login without its source must find
  the same login.
- The Vault CLI keeps one token, in `~/.vault-token`. Two Vault servers log each
  other out: the status of the other one is `logged-out`, and the next install
  logs in again. A token helper by address would fix it.
- The `vault` type supports static reads only. Dynamic secrets (leases) are not
  renewed.
- local-env checks the session at the start of the install. A session that ends
  during the run makes the role fail; the next install logs in again.
- A renamed login or source gives a new profile name. The user's own
  `aws --profile` commands must use the new name.
- On the first install from the dashboard, the CLI installs, but the login stops
  the run: the user logs in in a terminal, then installs again.
- The dashboard shows the logins only when the dashboard agent runs, the
  registries too.
- The dashboard does not list the logins that the next install needs before it
  runs: the install says it, and stops before anything runs.
