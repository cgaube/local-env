import { Command } from 'commander'

// What main.ts needs to know about a command, beside it in its own file
export type CommandInfo = {
  // Shown at the top of its output; else its path, capitalized
  title?: string
  // Changes local-env: one such command at a time (core/command-lock.ts).
  // Required, so each new command says it.
  changesState: boolean
  // Run by local-env itself, in the background: no frame of its own for the
  // user, no callouts, no telemetry
  background?: boolean
  // Not in --help: for working on local-env, run once by a company's
  // onboarding script, or in the background
  hidden?: boolean
  // Recreates the core services anyway: no "Outdated core services" callout
  recreatesServices?: boolean
}

// A command that runs something (`sources add`, not `sources`): a commander
// Command with its info. tests/e2e/commands.test.ts checks every one is.
export class LocalEnvCommand extends Command {
  constructor(
    name: string,
    readonly info: CommandInfo,
  ) {
    super(name)
  }
}

// `sources add`: its names, from the top command down
export const commandPath = (command: Command) => {
  const names: string[] = []
  for (let c: Command | null = command; c?.parent; c = c.parent) {
    names.unshift(c.name())
  }
  return names.join(' ')
}

export const infoOf = (command: Command): CommandInfo =>
  command instanceof LocalEnvCommand ? command.info : { changesState: false }
