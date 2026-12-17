import { renderNoRoute } from '#services/proxy-connector/no-route.js'
import {
  renderConf,
  renderUpstreams,
  toHosts,
  type Route,
} from '#services/proxy-connector/render.js'

const container: Route = {
  hosts: ['mail.dev.test', 'smtp.dev.test'],
  url: 'https://mail.dev.test',
  container: 'mail-1',
  stack: 'mail',
  port: '8025',
  status: 'running',
}

describe('toHosts', () => {
  test('adds the domain to a short host and keeps a full one', () => {
    expect(toHosts('mail, Shop.example.com', 'dev.test')).toEqual([
      'mail.dev.test',
      'shop.example.com',
    ])
  })
})

describe('renderUpstreams', () => {
  test('gives each host of a container its name and port on the proxy network', () => {
    expect(
      JSON.parse(
        renderUpstreams([
          container,
          {
            ...container,
            hosts: ['app.dev.test'],
            container: 'app',
            port: '3000',
          },
        ]),
      ),
    ).toEqual({
      'mail.dev.test': 'http://mail-1:8025',
      'smtp.dev.test': 'http://mail-1:8025',
      'app.dev.test': 'http://app:3000',
    })
  })

  test('is empty without containers', () => {
    expect(JSON.parse(renderUpstreams([]))).toEqual({})
  })
})

describe('renderConf', () => {
  test('has the certificate of the domain and one server for every host', () => {
    const conf = renderConf('dev.test')

    expect(conf).toContain('ssl_certificate /etc/nginx/certs/dev.test.crt;')
    expect(conf).toContain('ssl_certificate_key /etc/nginx/certs/dev.test.key;')
    expect(conf).toContain('listen 443 ssl default_server;')
    expect(conf.match(/^server \{/gm)).toHaveLength(1)
  })

  test('does not change with the routes, so a route never reloads nginx', () => {
    expect(renderConf('dev.test')).toBe(renderConf('dev.test'))
    expect(renderConf('dev.test')).not.toContain('mail')
  })

  test('answers 404 with the page when nothing is routed to the host', () => {
    const conf = renderConf('dev.test')

    expect(conf).toContain("if ($upstream = '')")
    expect(conf).toContain('return 404;')
    expect(conf).toContain('error_page 404 /no-route.html;')
    expect(conf).toContain('proxy_pass $upstream;')
  })

  test('the page names the domain and works without the dashboard', () => {
    const page = renderNoRoute('dev.test')

    expect(page).toContain('https://local-env.dev.test')
    expect(page).toContain('local-env proxy add')
    // One file: nothing is loaded from elsewhere
    expect(page).not.toMatch(/(src|href)="https?:\/\/(?!local-env\.)/)
  })
})
