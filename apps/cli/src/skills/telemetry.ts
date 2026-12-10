import { writeRecords } from '#cli/telemetry/telemetry.js'
import { PRIVATE_PREFIX, type TelemetryRecord } from '#cli/telemetry/otlp.js'

// What local-env did to a skill, for the company: it learns which skills are
// installed, updated and removed. Never for the maintainer, who gets only
// the count of `local-env skills update` runs: each line says it is not
// shared (docs/3-how-it-works/telemetry.md).
export type SkillEvent = {
  action: 'install' | 'update' | 'remove'
  skill: string
  repository: string
  source: string
  // The SKILLS_* code when it failed
  error: string | null
}

export const skillRecord = (
  event: SkillEvent,
  // The page's action, through the dashboard agent
  fromDashboard = Boolean(process.env.LOCAL_ENV_FROM_DASHBOARD),
): TelemetryRecord => ({
  kind: 'log',
  eventName: 'skill',
  time: Date.now(),
  severity: event.error ? 'error' : 'info',
  attributes: {
    'local_env.source': 'cli',
    'local_env.skill.action': event.action,
    'local_env.outcome': event.error ? 'failure' : 'success',
    'local_env.from_dashboard': fromDashboard,
    ...(event.error ? { 'local_env.error.code': event.error } : {}),
    [`${PRIVATE_PREFIX}skill`]: event.skill,
    [`${PRIVATE_PREFIX}repository`]: event.repository,
    [`${PRIVATE_PREFIX}source`]: event.source,
  },
})

export const recordSkillEvents = (
  events: SkillEvent[],
  fromDashboard?: boolean,
) =>
  writeRecords(
    events.map((event) => skillRecord(event, fromDashboard)),
    undefined,
    false,
  )
