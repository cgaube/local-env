import { existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

// What a test run leaves behind when it is interrupted or killed: each e2e
// test makes a `local-env-test-*` folder and runs the CLI with it as its
// LOCAL_ENV_HOME, and its `start` spawns a dashboard agent that is detached,
// so it outlives the test. `createCli` ends the agent and removes the folder
// when the test ends (`asyncDispose`), but that does not run on a Ctrl-C or a
// kill, and the CLI processes of the tests that were running keep going for a
// while. `tests/run.ts` calls this to end them and remove the folders.

const FOLDER = /^local-env-test-[A-Za-z0-9]{6}$/
const HOME = /LOCAL_ENV_HOME=(\S+)\/(local-env-test-[A-Za-z0-9]{6})\/home/

// The processes of this user that run with a test folder as their home
// (`ps eww` appends the environment): the folder's name and their pid
const testProcesses = (root: string) => {
  const { stdout } = Bun.spawnSync(['ps', 'eww', '-A', '-o', 'pid=,command='])
  const found: { pid: number; folder: string }[] = []
  for (const line of stdout.toString().split('\n')) {
    const match = HOME.exec(line)
    const pid = Number(line.trim().split(/\s+/)[0])
    // Under /var/folders the root can be spelled with or without /private
    if (!match || !pid || pid === process.pid) continue
    if (!match[1]!.endsWith(root.replace(/^\/private/, ''))) continue
    found.push({ pid, folder: match[2]! })
  }
  return found
}

// Ends the processes and removes the test folders in `root` that `selected`
// accepts (their stats). The processes of a folder that is gone go too: its
// owner can no longer find them. How many of each.
export const sweepTestFolders = (
  root: string,
  selected: (stat: { birthtimeMs: number; mtimeMs: number }) => boolean,
) => {
  const picked = (name: string) => {
    try {
      return selected(statSync(join(root, name)))
    } catch {
      // Gone
      return true
    }
  }
  let killed = 0
  for (const { pid, folder } of testProcesses(root)) {
    if (!picked(folder)) continue
    try {
      process.kill(pid, 'SIGKILL')
      killed++
    } catch {
      // Ended since we listed it
    }
  }
  let removed = 0
  for (const name of readdirSync(root)) {
    if (!FOLDER.test(name) || !picked(name)) continue
    if (existsSync(join(root, name))) {
      rmSync(join(root, name), { recursive: true, force: true })
      removed++
    }
  }
  return { killed, removed }
}
