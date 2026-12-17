// Where a request goes, read when it comes in: no route is in nginx's config,
// so a new one needs no reload (architecture/host-routes.md).
//   upstreams.json    written by proxy-connector: { host: "http://container:port" }
//   host-routes.json  written on the Mac by `local-env proxy add`
// A container wins a name that both have. The two files are read at most every
// 250 ms and kept in a shared dictionary (js_shared_dict_zone in
// local-env.conf), which keeps a request as cheap as a route in the config.
import fs from 'fs'

const DIR = '/etc/nginx/routes'
const KEEP_MS = 250
// How the proxy reaches a server on the Mac
const MAC = 'host.docker.internal'

function read(name) {
  try {
    return JSON.parse(fs.readFileSync(DIR + '/' + name, 'utf8'))
    // oxlint-disable-next-line no-unused-vars
  } catch (error) {
    // Not written yet, or cut off: no routes
    return null
  }
}

function table() {
  const cache = ngx.shared.routecache
  const now = Date.now()
  const kept = cache.get('table')
  if (kept !== undefined && now - Number(cache.get('at')) < KEEP_MS) {
    return JSON.parse(kept)
  }

  const routes = {}
  // njs is not the whole of JavaScript: no for...of, no catch without a name
  const hostRoutes = read('host-routes.json')
  if (Array.isArray(hostRoutes)) {
    hostRoutes.forEach(function (entry) {
      const port = entry && entry.port
      if (
        typeof entry.host === 'string' &&
        Number.isInteger(port) &&
        port > 0 &&
        port < 65536
      ) {
        routes[entry.host] = 'http://' + MAC + ':' + port
      }
    })
  }
  const containers = read('upstreams.json')
  if (containers) {
    Object.keys(containers).forEach(function (host) {
      routes[host] = containers[host]
    })
  }

  cache.set('table', JSON.stringify(routes))
  cache.set('at', String(now))
  return routes
}

// '' when nothing is routed to the name
function upstream(request) {
  const host = (request.headersIn.host || '').split(':')[0].toLowerCase()
  const routes = table()
  return Object.prototype.hasOwnProperty.call(routes, host) ? routes[host] : ''
}

export default { upstream }
