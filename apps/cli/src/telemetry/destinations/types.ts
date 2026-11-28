import type { ReadRecord } from '#cli/telemetry/otlp.js'

// One vendor: reads the records of the telemetry log (OTLP, otlp.ts) and
// sends them in its format. A new vendor is one file of destinations/,
// listed in destinations/index.ts.
export type Destination<Config> = {
  type: string
  // Resolves once the vendor has them, or refused them for good (a bad
  // key): the cursor moves past them. Throws to keep them for the next try.
  send(config: Config, batch: ReadRecord[]): Promise<void>
}

// A destination with its config: where this install sends
export type ConfiguredDestination = {
  // Names its cursor in volumes/telemetry/cursors.json
  id: string
  // Who reads it
  label: string
  destination: Destination<unknown>
  config: unknown
  // shared: the maintainer's. Only when the telemetry setting is on and no
  // variable turns it off, and only the records written then.
  // all: the company's own endpoint, on its own Macs: every record, whatever
  // the user's telemetry setting.
  receives: 'shared' | 'all'
}

// Lets a typed destination and its config go in one list
export const configure = <Config>(
  id: string,
  label: string,
  destination: Destination<Config>,
  config: Config,
  receives: ConfiguredDestination['receives'] = 'shared',
): ConfiguredDestination => ({
  id,
  label,
  destination: destination as Destination<unknown>,
  config,
  receives,
})
