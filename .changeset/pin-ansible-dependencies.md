---
'local-env': patch
---

local-env's Ansible now installs the same version of every package it needs, not
only ansible-core, so a new release of one of them no longer changes what
Ansible prints. Run `local-env update` once: it installs Ansible again.
