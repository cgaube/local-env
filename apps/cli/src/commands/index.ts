import type { Command } from 'commander'
import { agentCommand } from '#cli/commands/agent.js'
import { appsCommand } from '#cli/commands/apps.js'
import { configCommand } from '#cli/commands/config.js'
import { deployCommand } from '#cli/commands/deploy.js'
import { doctorCommand } from '#cli/commands/doctor.js'
import { installCommand } from '#cli/commands/install.js'
import { loginCommand, logoutCommand } from '#cli/commands/login.js'
import { onboardCommand } from '#cli/commands/onboard.js'
import { proxyCommand } from '#cli/commands/proxy.js'
import { resetCommand } from '#cli/commands/reset.js'
import { setupCommand } from '#cli/commands/setup.js'
import { mcpCommand } from '#cli/commands/mcp.js'
import { skillsCommand } from '#cli/commands/skills.js'
import { startCommand } from '#cli/commands/start.js'
import { statusCommand } from '#cli/commands/status.js'
import { stopCommand } from '#cli/commands/stop.js'
import { telemetryFlushCommand } from '#cli/commands/telemetry-flush.js'
import { sourcesCommand } from '#cli/commands/sources.js'
import { uiCommand } from '#cli/commands/ui.js'
import { updateCommand } from '#cli/commands/update.js'
import { varsCommand } from '#cli/commands/vars.js'

export const commands: Command[] = [
  setupCommand,
  startCommand,
  stopCommand,
  statusCommand,
  configCommand,
  updateCommand,
  sourcesCommand,
  loginCommand,
  logoutCommand,
  installCommand,
  deployCommand,
  appsCommand,
  skillsCommand,
  mcpCommand,
  varsCommand,
  proxyCommand,
  doctorCommand,
  resetCommand,
  uiCommand,
  agentCommand,
  onboardCommand,
  telemetryFlushCommand,
]
