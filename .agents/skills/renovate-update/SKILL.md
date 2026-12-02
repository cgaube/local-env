---
name: renovate-update
description:
  Review, test and fix a Renovate dependency update pull request of local-env
  (branches `renovate/*`, label `dependencies`). Use when asked to handle,
  check, test, fix or merge a Renovate or dependency update PR, or the monthly
  updates.
---

# Handle a Renovate pull request

Renovate (`.github/renovate.json5`) opens its pull requests on the 1st of the
month: one for every minor and patch (`renovate/all-minor-patch`) and one for
each major (`renovate/<package>-<major>.x`). Security fixes come any day, one
per package. Each one carries a changeset (`.changeset/renovate-*.md`): a patch
one when the update ships (`dependencies`, the images), an empty one when it is
tooling only (`devDependencies`). `.github/scripts/renovate-changeset.sh` writes
it.

Never merge, push or comment without asking first.

## 1. Read the pull request

- `gh pr list --label dependencies` when no number is given.
- `gh pr view <n>` and `gh pr checks <n>`.
- From the table, note each package, its update type and the files it touches.
- Read the release notes in the description. For a major, read every version in
  the jump, and its migration guide (fetch the changelog or the release page
  when the description is cut off or has no notes). List each breaking change
  and whether local-env uses what it changes: grep the repo for the APIs,
  options and config it names.

## 2. Look for what local-env could use

For a major, and for a minor of a package local-env leans on (Bun, React,
TanStack, Vite, commander, clack, Tailwind, shadcn, Vitest, oxlint), read the
notes again for what is new, not only what breaks:

- **Should use:** a new API that replaces code we wrote around a gap (a helper,
  a workaround, a comment that says "until X supports Y"), a deprecation of
  something we use (it breaks at the next major: migrate now), a fix that lets
  us drop a pin or a patch, a faster or safer default.
- **Could use:** a feature that would improve the CLI, the dashboard, the tests
  or the tooling, if we chose to.

Back each one with the repo: grep for the code it would replace or improve, and
name the files. Leave out what local-env has no use for: a short list of real
fits beats a summary of the changelog. Bun releases often: check its notes for
built-ins that replace a dependency in `package.json` or code in `src/utils/`.

Don't change the Renovate pull request for these: it stays an update. Offer each
one as a follow-up (a GitHub issue or its own branch) and ask first.

## 3. Decide how far to test

CI runs typecheck, oxlint, oxfmt and every test (`test:cli`, `test:web`,
`test:ansible`). It does not run the compiled binary, Docker, the dashboard in a
browser, or the release and docs workflows.

| The update is in…                                                   | Test                                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Dev and test tooling (jsdom, vitest, oxlint, types)                 | Green CI is enough                                                                          |
| What the CLI ships (commander, execa, clack…)                       | `bun run test:cli:bin`, then a few commands: `local-env status`, `local-env ui`             |
| The dashboard or the images (react, vite, oven/bun)                 | `bun run compile`, `local-env start`, `local-env status`, open `https://local-env.<domain>` |
| `bun` or `uv` in `mise.toml`                                        | `mise install`, then `bun run test`                                                         |
| A GitHub Action                                                     | Read its notes; one in `release.yml` or `docs.yml` is only tested by the next release       |
| ansible-core and its packages (`src/core/ansible-requirements.txt`) | `bun run test:ansible`                                                                      |

A minor or patch group with green CI needs nothing more, unless a note in it
says otherwise.

## 4. Test locally

- `gh pr checkout <n>`, then `bun install` (it also builds `./local-env`).
- Run what the table asks for, and `bun run check`.

## 5. Fix what breaks

- Fix on the Renovate branch, with the repo's conventions (AGENTS.md). Renovate
  then stops updating that branch, so the fix stays.
- Commit messages: short, imperative, lowercase (`adapt to jsdom 31`).
- A change users see (output, behavior) rewrites the changeset text for them,
  and updates the docs (`docs/`) in the same branch.
- When the fix is too large, or the major is not worth it now, say so: closing
  the pull request makes Renovate wait for the next major.

## 6. Report

For each pull request, short:

- **Breaking:** the changes that touch local-env, and how they were handled.
- **Tested:** what you ran, and the result.
- **Changed:** your commits on the branch, if any.
- **Verdict:** ready to merge, needs you (say what), or close.
- **To adopt:** the "should use" ideas, then the "could use" ones, each with the
  files it touches and a rough size (small, medium, large). Ask which to open as
  issues.
