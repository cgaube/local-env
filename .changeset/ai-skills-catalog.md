---
'local-env': minor
---

Sources can now offer AI agent skills: list skill repositories under `skills` in
`local-env.yml`, and name the skills that a role or a profile installs in its
own `local-env.yml`. `local-env skills update` installs and updates them for
every agent on the Mac. `install`, `update` and `sources sync` now run it as
their last step.
