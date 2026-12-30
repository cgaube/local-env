import { COMPILED } from '#cli-tests/support/run-cli.js'
import {
  createLinkedStack,
  MAIL_V1,
  MAIL_V2,
} from '#cli-tests/support/stacks.js'

// A linked stack whose template changed, pulled already
const createOutdated = async () => {
  const linked = await createLinkedStack()
  linked.publish(MAIL_V2)
  await linked.cli.run(['update', '--dry-run'])
  return linked
}

describe.concurrent('local-env apps update', () => {
  test('--dry-run shows the differences and changes nothing', async () => {
    const { cli, stack } = await createOutdated()
    await using _ = cli

    const result = await cli.run(['apps', 'update', '--dry-run'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('mail (acme/mail): template changed')
    expect(result.output).toContain('Dry run: nothing was changed')
    expect(stack().content).toBe(MAIL_V1)
  })

  test('--yes applies the template changes', async () => {
    const { cli, stack } = await createOutdated()
    await using _ = cli

    const result = await cli.run(['apps', 'update', '--yes'])

    expect(result.exitCode).toBe(0)
    expect(result.output).toContain('mail: updated and redeployed')
    expect(stack().content).toBe(MAIL_V2)
  })

  test.skipIf(COMPILED)('asks before it applies a change', async () => {
    const { cli, stack } = await createOutdated()
    await using _ = cli

    const result = await cli.run(['apps', 'update'], {
      answers: [{ ask: 'Apply template changes to "mail"', answer: 'later' }],
    })

    expect(result.exitCode).toBe(0)
    expect(stack().content).toBe(MAIL_V1)
  })
})
