// `bun run test`: runs `bun test` with the given arguments, then lists the
// slowest tests. bun test has no such report: its JUnit file has the times.
// Bun keeps one --reporter, so pass `--dots` for dots, not `--reporter dot`.
import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { availableParallelism, tmpdir } from 'os'
import { join } from 'path'
import { styleText } from 'node:util'
import { sweepTestFolders } from '#cli-tests/support/sweep-test-folders.js'

const SLOWEST = 5

// Half the cores: each e2e file runs its tests concurrently, and each test
// starts the CLI and its fake binaries as processes. A worker per core
// starves them, and the slowest tests near their timeout.
const WORKERS = Math.max(1, Math.floor(availableParallelism() / 2))

// Bun runs up to 20 tests at once in a file. With a worker per file, that is
// about 160 CLI runs at once on 16 cores: a test that takes 3 seconds alone
// takes 15, near its timeout (setup.ts). 6 at a time is faster in total and
// the slowest tests take about half the time. An argument of the command
// line (`--max-concurrency=...`) comes last and wins.
const MAX_CONCURRENCY = 6

// A run that was interrupted or killed leaves agents and folders (see
// sweepTestFolders). The ones of an hour ago belong to no run in progress.
const startedAt = Date.now()
sweepTestFolders(tmpdir(), ({ mtimeMs }) => mtimeMs < startedAt - 3_600_000)

const dir = mkdtempSync(join(tmpdir(), 'local-env-junit-'))
const report = join(dir, 'junit.xml')

const child = Bun.spawn(
  [
    process.execPath,
    'test',
    // One process per file: e2e tests wait on child processes
    `--parallel=${WORKERS}`,
    `--max-concurrency=${MAX_CONCURRENCY}`,
    '--reporter=junit',
    `--reporter-outfile=${report}`,
    ...process.argv.slice(2),
  ],
  { stdio: ['inherit', 'inherit', 'inherit'] },
)
// Wait for bun test to end, then clean up after it, even on a Ctrl-C
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => child.kill(signal))
}
const exitCode = await child.exited
// Nothing is left after a run that ended well: each test cleans up
const sweepThisRun = () =>
  sweepTestFolders(
    tmpdir(),
    ({ birthtimeMs }) => birthtimeMs >= startedAt - 1000,
  )
sweepThisRun()
// A run that was interrupted leaves CLI processes of its tests that still run,
// and the agents they start: sweep until nothing new shows up
if (exitCode > 128) {
  for (let quiet = 0; quiet < 3;) {
    await Bun.sleep(500)
    const { killed, removed } = sweepThisRun()
    quiet = killed + removed === 0 ? quiet + 1 : 0
  }
}

const decode = (text: string) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

const attribute = (tag: string, name: string) =>
  decode(new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? '')

try {
  const tests = [
    ...readFileSync(report, 'utf8').matchAll(/<testcase\b[^>]*>/g),
  ].map(([tag]) => ({
    name: [attribute(tag, 'classname'), attribute(tag, 'name')]
      .filter(Boolean)
      .join(' > '),
    location: `${attribute(tag, 'file')}:${attribute(tag, 'line')}`,
    ms: Number(attribute(tag, 'time')) * 1000,
  }))
  const slowest = tests.sort((a, b) => b.ms - a.ms).slice(0, SLOWEST)
  if (slowest.length > 0) {
    // Unit tests take well under a millisecond
    const format = (ms: number) => ms.toFixed(ms < 10 ? 2 : 0)
    const width = Math.max(...slowest.map(({ ms }) => format(ms).length))
    console.log(`\n${SLOWEST} slowest tests:`)
    // Concurrent tests share the CPU: each time includes waiting for it
    console.log(
      styleText(
        'dim',
        '  Times overlap. For each test on its own: bun run test --max-concurrency=1',
      ),
    )
    for (const { name, location, ms } of slowest) {
      console.log(
        `  ${`${format(ms).padStart(width)} ms`}  ${name}  ${styleText('dim', location)}`,
      )
    }
  }
} catch {
  // No report: bun test failed before running anything, and said why
} finally {
  rmSync(dir, { recursive: true, force: true })
}

process.exit(exitCode)
