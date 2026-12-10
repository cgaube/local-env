---
'local-env': minor
---

Sources can now offer AI agent skills: list skill repositories under `skills` in
`local-env.yml`, and name the skills that every Mac gets in `skills.required`.
`local-env skills update` installs and updates them for every agent on the Mac.
`update` and `sources sync` now run it as their last step.
