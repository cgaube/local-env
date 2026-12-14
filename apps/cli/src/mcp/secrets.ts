import {
  ensureSessions,
  readSecrets,
  resolveSecret,
  sourceSecrets,
  type WantedSecret,
} from '#cli/logins/prepare.js'
import { mcpSecretNames } from '#services/dashboard/source-manifest.js'
import type { Offer } from '#cli/mcp/plan.js'

// The secrets of the servers, from the vault: each `${secret:NAME}` of a
// server names a secret of its own source, which local-env reads with the
// user's session (logins/prepare.ts, as for the roles and the Docker stacks).
// The value goes into the agent's config file, as when the employee pastes a
// token there by hand (architecture/mcp.md). A server whose secret can't be
// read is skipped, with the reason: the others go on.
export type ServerSecrets = {
  // By server name, then secret name
  values: Map<string, Record<string, string>>
  // By server name: why it is not installed
  skipped: Map<string, string>
}

export const readServerSecrets = async (
  chosen: Map<string, Offer>,
): Promise<ServerSecrets> => {
  const result: ServerSecrets = { values: new Map(), skipped: new Map() }
  const secretsOf = sourceSecrets()
  const wanted = new Map<string, WantedSecret[]>()
  for (const [name, { source, server }] of chosen) {
    const names = mcpSecretNames(server)
    if (names.length === 0) continue
    const consumer = { label: `MCP server ${name}`, source }
    const problems: string[] = []
    const secrets = names.flatMap((secret) => {
      const found = resolveSecret(consumer, secret, secretsOf, problems)
      return found ? [found] : []
    })
    if (problems.length > 0) result.skipped.set(name, problems.join('\n'))
    else wanted.set(name, secrets)
  }
  if (wanted.size === 0) return result

  try {
    await ensureSessions(
      [...wanted.values()].flat().map(({ type, login, consumer }) => ({
        type,
        login,
        needs: [consumer.label],
      })),
    )
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    for (const name of wanted.keys()) result.skipped.set(name, reason)
    return result
  }
  for (const [name, secrets] of wanted) {
    try {
      result.values.set(name, await readSecrets(secrets, name))
    } catch (error) {
      result.skipped.set(
        name,
        error instanceof Error ? error.message : String(error),
      )
    }
  }
  return result
}
