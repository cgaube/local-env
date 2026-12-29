---
'local-env': minor
---

`local-env update` now updates only local-env, its services and your sources,
then lists what changed and the command to apply it. Apply app changes with the
new `local-env apps update` or the **Update apps** button on the Apps page, and
get newer Galaxy collections with `local-env install --upgrade`. `update` no
longer takes `--yes`.
