import { resolveInside } from '#cli/core/paths.js'
import { listSources, SOURCES_DIR } from '#cli/sources/sources.js'
import { currentRoots, listCatalog } from '#cli/core/tools.js'
import {
  type SkillWanter,
  wantedMcpServers,
} from '#services/dashboard/role-graph.js'
import { tryReadSourceManifest } from '#services/dashboard/source-manifest.js'
import type { Offer } from '#cli/mcp/plan.js'
import { readPicked } from '#cli/mcp/state.js'

// The servers of the sources' manifests, by name, in the order of the
// sources, then of their manifest: the catalog. A source whose manifest is
// not valid offers nothing: `local-env doctor` says why.
export const listedServers = (
  sources = listSources(),
): Map<string, Offer[]> => {
  const offers = new Map<string, Offer[]>()
  for (const source of sources) {
    const manifest = tryReadSourceManifest(resolveInside(SOURCES_DIR, source))
    for (const server of manifest?.mcpServers ?? []) {
      offers.set(server.name, [
        ...(offers.get(server.name) ?? []),
        { source, server },
      ])
    }
  }
  return offers
}

// By server name: the profiles that install it. Your profile and the profiles
// it includes, among the roots of `local-env install`: only a profile has
// servers (services/dashboard/tools.ts).
export type WantedServers = Map<string, SkillWanter[]>

export const wantedServersOfTools = (): WantedServers => {
  const catalog = listCatalog()
  return wantedMcpServers(
    catalog,
    currentRoots(catalog).map(({ id }) => id),
  )
}

// The wanter of a server picked on the MCP page
export const PICKED = 'picked'

// The servers to install: those of the profile, and those picked on the MCP
// page (picked.json), each from the source it names
export const wantedServersWithPicks = (): WantedServers => {
  const wanted = new Map(wantedServersOfTools())
  for (const id of readPicked()) {
    const [source, name] = id.split('/') as [string, string]
    wanted.set(name, [
      ...(wanted.get(name) ?? []),
      { id: PICKED, label: 'you', source },
    ])
  }
  return wanted
}
