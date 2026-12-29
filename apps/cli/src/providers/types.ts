// Something the sources changed, that `update` says and leaves to you
export type Pending = {
  // "Apps changed: mail"
  what: string
  // The command that applies it
  command: string
}

// A provider installs one kind of content from the sources, through its own
// app (Dockhand for docker/)
export type Provider = {
  name: string
  // Starts the provider's app and points it at every source. Idempotent: runs
  // on every start and after sources change.
  provision: () => Promise<void>
  // What the sources changed since it was installed. Changes nothing.
  pending: (options: { dryRun: boolean }) => Promise<Pending[]>
}
