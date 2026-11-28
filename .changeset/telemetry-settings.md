---
'local-env': minor
---

local-env now sends anonymous usage and errors to its maintainer: the commands
you run, how long they take and what fails, with a random id. Turn it off with
`local-env config set telemetry false`. A company can send every command to its
own OpenTelemetry backend instead, and a Mac set up with `local-env onboard`
sends nothing to the maintainer.
