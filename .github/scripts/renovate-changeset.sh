#!/bin/sh
# Writes the changeset of a Renovate branch, named after it (renovate/all:
# .changeset/renovate-all.md). Renovate runs it in the branch (postUpgradeTasks
# in .github/renovate.json5), before it commits, and commits the file with the
# updates. CI wants a changeset whenever bun.lock or the images change.
#
# - a patch changeset when the update ships: a change in `dependencies` of
#   package.json, or in the images (services/, compose.yaml);
# - an empty one, which releases nothing, when it is tooling only
#   (devDependencies).
#
# It reads the working tree against HEAD, the branch's base. If it cannot tell,
# it writes the patch one: a release nobody needed costs less than a missed one.
# It runs in Renovate's container, which has Node and no Bun.
set -eu

name=$(printf '%s' "$1" | tr -c 'a-zA-Z0-9-' '-')
file=".changeset/$name.md"

ships=$(
  node -e '
    const { execSync } = require("node:child_process")
    const fs = require("node:fs")
    try {
      const before = JSON.parse(execSync("git show HEAD:package.json"))
      const after = JSON.parse(fs.readFileSync("package.json", "utf8"))
      const images = execSync("git status --porcelain -- services compose.yaml")
      const same = JSON.stringify(before.dependencies) === JSON.stringify(after.dependencies)
      console.log(same && images.toString().trim() === "" ? "no" : "yes")
    } catch {
      console.log("yes")
    }
  '
)

if [ "$ships" = yes ]; then
  cat > "$file" << 'CHANGESET'
---
'local-env': patch
---

Update dependencies.
CHANGESET
else
  printf -- '---\n---\n' > "$file"
fi
