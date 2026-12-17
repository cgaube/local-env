import { LocalEnvCommand } from '#cli/utils/command.js'
import { existsSync } from 'fs'
import {
  readContainerRoutes,
  readHostRoutes,
  ROUTES_FILE,
} from '#cli/core/host-routes.js'
import { shortenHome } from '#cli/core/paths.js'
import { execCompose, isDockerRunning, logger } from '#cli/utils/index.js'
import { exit, fail } from '#cli/utils/exit.js'

type Route = {
  hosts: string[]
  url: string
  container: string
  port: string
}

// By compose service: the container name is free to change
const isProxyRunning = async () => {
  const { stdout } = await execCompose(
    ['ps', '--status', 'running', '--services', 'nginx-proxy'],
    { capture: true },
  )
  return (stdout ?? '').split('\n').includes('nginx-proxy')
}

type Row = { host: string; name: string; port: string; url: string }

const renderRoutes = (rows: Row[]) => {
  const headers = {
    host: 'HOST',
    name: 'SOURCE',
    port: 'PORT',
    url: 'URL',
  }

  const widths = {
    host: Math.max(headers.host.length, ...rows.map((r) => r.host.length)),
    name: Math.max(headers.name.length, ...rows.map((r) => r.name.length)),
    port: Math.max(headers.port.length, ...rows.map((r) => r.port.length)),
  }

  const format = (row: typeof headers) =>
    [
      row.host.padEnd(widths.host),
      row.name.padEnd(widths.name),
      row.port.padEnd(widths.port),
      row.url,
    ].join('  ')

  logger.log([format(headers), ...rows.map(format)].join('\n'))
}

export const routesCommand = new LocalEnvCommand('routes', {
  title: 'Proxy routes',
  changesState: false,
})
  .description(
    'List active proxy routes: running containers and servers on this Mac',
  )
  .action(async () => {
    try {
      if (!(await isDockerRunning())) {
        logger.error('Docker is not running. Start Docker and retry.')
        exit()
      }
      if (!(await isProxyRunning()) || !existsSync(ROUTES_FILE)) {
        logger.warn(
          'The proxy is not running. Start it with `local-env start`.',
        )
        return
      }

      const containers = readContainerRoutes<Route>()
      // Not in routes.json: nginx reads the file of `proxy add` itself
      const rows: Row[] = [
        ...containers.map((route) => ({
          host: route.hosts.join(','),
          name: route.container,
          port: route.port,
          url: route.url,
        })),
        ...readHostRoutes().map((route) => ({
          host: route.host,
          name: `mac ${shortenHome(route.folder)}`,
          port: String(route.port),
          url: `https://${route.host}`,
        })),
      ].sort((a, b) => a.host.localeCompare(b.host))
      if (rows.length === 0) {
        logger.info(
          'No active routes. Start a container with VIRTUAL_HOST, or add a server of this Mac with `local-env proxy add`.',
        )
        return
      }
      renderRoutes(rows)
    } catch (error) {
      fail('Error listing proxy routes:', error)
    }
  })
