// Every command has e2e tests: a `describe('local-env <command>')` block in
// tests/e2e/commands/. Coverage can't measure the CLI processes the e2e tests
// start, so this is the rule CI enforces instead.
import type { Command } from 'commander'
import { Glob } from 'bun'
import { readFileSync } from 'fs'
import { join } from 'path'
import { commands } from '#cli/commands/index.js'
import { LocalEnvCommand } from '#cli/utils/command.js'

const COMMANDS_DIR = join(import.meta.dir, 'commands')

// The commands that run something: `sources add`, not `sources`
const leafCommands = (
  command: Command,
  parents: string[] = [],
): [string, Command][] => {
  const path = [...parents, command.name()]
  return command.commands.length > 0
    ? command.commands.flatMap((sub) => leafCommands(sub, path))
    : [[path.join(' '), command]]
}

const leaves = commands.flatMap((command) => leafCommands(command))

// "local-env config set, applied" -> "config set", also in
// describe.concurrent()
const testedCommands = () =>
  new Set(
    [...new Glob('**/*.test.ts').scanSync({ cwd: COMMANDS_DIR })].flatMap(
      (file) =>
        [
          ...readFileSync(join(COMMANDS_DIR, file), 'utf8').matchAll(
            /describe(?:\.\w+)*\(\s*['"`]local-env ([a-z][a-z -]*[a-z])/g,
          ),
        ].map(([, command]) => command!),
    ),
  )

const tested = testedCommands()

test.each(leaves.map(([path]) => path))(
  'local-env %s has e2e tests',
  (command) => {
    expect(
      tested.has(command),
      `Add describe('local-env ${command}') to tests/e2e/commands/`,
    ).toBe(true)
  },
)

// Its info says whether it takes the command lock: a plain Command would take
// none, without a word
test.each(leaves)('local-env %s is a LocalEnvCommand', (path, command) => {
  expect(
    command instanceof LocalEnvCommand,
    `Make local-env ${path} a new LocalEnvCommand(name, info)`,
  ).toBe(true)
})
