---
'local-env': minor
---

Commands that change local-env, such as `install`, `update` and `sources sync`,
now run one at a time. When one already runs, in another terminal or from the
dashboard, the next one stops at once and says which command to wait for.
`status` and `doctor` still run at any time.
