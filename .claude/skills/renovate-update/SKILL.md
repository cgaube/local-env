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
per package. Each one carries a patch changeset (`.changeset/renovate-*.md`).

Never merge, push or comment without asking first.

## 1. Read the pull request

- `gh pr list --label dependencies` when no number is given.
- `gh pr view <n>` and `gh pr checks <n>`.
- From the table, note each package, its update type and the files it touches.
- Read the release notes in the description. For a major, read every version in
  the jump, and its migration guide (WebFetch the changelog or the release page
  when the description is cut off or has no notes). List each breaking change
  and whether local-env uses what it changes: grep the repo for the APIs,
  options and config it names.

## 2. Decide how far to test

CI runs typecheck, oxlint, oxfmt and every test (`test:cli`, `test:web`,
`test:ansible`). It does not run the compiled binary, Docker, the dashboard in a
browser, or the release and docs workflows.

| The update is in…                                   | Test                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Dev and test tooling (jsdom, vitest, oxlint, types) | Green CI is enough                                                                          |
| What the CLI ships (commander, execa, clack…)       | `bun run test:cli:bin`, then a few commands: `local-env status`, `local-env ui`             |
| The dashboard or the images (react, vite, oven/bun) | `bun run compile`, `local-env start`, `local-env status`, open `https://local-env.<domain>` |
| `bun` or `uv` in `mise.toml`                        | `mise install`, then `bun run test`                                                         |
| A GitHub Action                                     | Read its notes; one in `release.yml` or `docs.yml` is only tested by the next release       |
| ansible-core (pinned in `src/core/ansible.ts`)      | `bun run test:ansible`                                                                      |

A minor or patch group with green CI needs nothing more, unless a note in it
says otherwise.

## 3. Test locally

- `gh pr checkout <n>`, then `bun install` (it also builds `./local-env`).
- Run what the table asks for, and `bun run check`.

## 4. Fix what breaks

- Fix on the Renovate branch, with the repo's conventions (AGENTS.md). Renovate
  then stops updating that branch, so the fix stays.
- Commit messages: short, imperative, lowercase (`adapt to jsdom 31`).
- A change users see (output, behavior) rewrites the changeset text for them,
  and updates the docs (`docs/`) in the same branch.
- When the fix is too large, or the major is not worth it now, say so: closing
  the pull request makes Renovate wait for the next major.

## 5. Report

One short summary: the breaking changes that touch local-env, what you tested
and its result, what you changed, and whether it is ready to merge.
