import { Command } from 'commander'
import { LocalEnvCommand } from '#cli/utils/command.js'
import { runSkillsUpdate } from '#cli/skills/update.js'
import { closeFrameWithCallout } from '#cli/utils/logger.js'
import { exit, fail } from '#cli/utils/exit.js'

// The AI agent skills that the sources offer
// (docs/3-how-it-works/skills.md). The dashboard's Skills page installs and
// removes them; the CLI only keeps them current.
const updateCommand = new LocalEnvCommand('update', {
  title: 'Update skills',
  changesState: true,
})
  .description(
    'Fetch the skill repositories of the sources, install the skills of your profile and update the installed ones',
  )
  .action(async () => {
    try {
      const { summary, failed } = await runSkillsUpdate()
      closeFrameWithCallout(
        failed.length > 0 ? 'warn' : 'success',
        [
          failed.length > 0
            ? 'Skills updated, with failures'
            : 'Skills updated',
          ...summary,
        ].join('\n'),
        { tinted: true },
      )
      // For scripts: a repository could not be fetched
      if (failed.length > 0) exit()
    } catch (error) {
      fail('Skills update failed:', error)
    }
  })

export const skillsCommand = new Command('skills').description(
  'Keep the AI agent skills of the sources current',
)

skillsCommand.addCommand(updateCommand)
