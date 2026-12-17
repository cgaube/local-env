// The page nginx answers (404) for a host nothing is routed to. One static
// file with no request to anywhere: it must read when the dashboard is down,
// which is when you most need it. The logo is the dashboard's own, unplugged
// (apps/web/src/features/error-page/broken-logo).

export const NO_ROUTE_FILE = 'no-route.html'

export const renderNoRoute = (domain: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nothing routed here</title>
<style>
  :root { color-scheme: dark light; --bg: #282a36; --fg: #f8f8f2; --muted: #a6accd; --card: #343746; --accent: #bd93f9; }
  @media (prefers-color-scheme: light) {
    :root { --bg: #fafafa; --fg: #282a36; --muted: #5b6078; --card: #ffffff; --accent: #7c4dcc; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 2rem; background: var(--bg); color: var(--fg); font: 16px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif; }
  main { max-width: 32rem; text-align: center; }
  svg { width: 10rem; height: 10rem; animation: float 4s ease-in-out infinite; }
  h1 { margin: 1rem 0 .25rem; font-size: 1.5rem; }
  p { margin: .5rem 0; color: var(--muted); }
  code { font: .875rem ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--card); border: 1px solid color-mix(in srgb, var(--muted) 30%, transparent); border-radius: .375rem; padding: .125rem .375rem; color: var(--fg); }
  ul { list-style: none; margin: 1rem 0; padding: 0; display: grid; gap: .75rem; text-align: left; }
  li { background: var(--card); border: 1px solid color-mix(in srgb, var(--muted) 30%, transparent); border-radius: .75rem; padding: .75rem 1rem; }
  li strong { display: block; }
  a { color: var(--accent); }
  .dangle { transform-box: view-box; animation: dangle 2.4s ease-in-out infinite alternate; }
  .dangle.left { transform-origin: 9px 31px; }
  .dangle.right { transform-origin: 31px 25px; animation-delay: -1.2s; }
  .spark { transform-box: fill-box; transform-origin: center; animation: spark 1.6s steps(1, end) infinite; }
  @keyframes float { 50% { transform: translateY(-6px); } }
  @keyframes dangle { from { transform: rotate(-4deg); } to { transform: rotate(4deg); } }
  @keyframes spark { 0%, 40% { opacity: 1; transform: scale(1); } 20% { opacity: .4; transform: scale(.7); } 60%, 100% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { svg, .dangle, .spark { animation: none; } }
</style>
</head>
<body>
<main>
  <svg viewBox="-10 -6 68 68" aria-hidden="true">
    <defs>
      <linearGradient id="deck" x1="1" y1="1" x2="47" y2="47" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#bd93f9" />
        <stop offset="1" stop-color="#ff79c6" />
      </linearGradient>
      <mask id="gap" maskUnits="userSpaceOnUse">
        <rect x="-10" y="-6" width="68" height="68" fill="#fff" />
        <rect x="-2" y="6" width="44" height="44" rx="12" fill="#000" />
      </mask>
    </defs>
    <rect x="9" y="1" width="38" height="38" rx="9" fill="url(#deck)" opacity=".55" mask="url(#gap)" />
    <rect x="1" y="9" width="38" height="38" rx="9" fill="url(#deck)" />
    <g transform="rotate(14 9 31)"><g class="dangle left">
      <path d="M9 31C11.8 23.6 15.6 23.1 17.2 24.6" fill="none" stroke="#fff" stroke-width="5.4" stroke-linecap="round" />
    </g></g>
    <g transform="rotate(-16 31 25)"><g class="dangle right">
      <path d="M24 31.4C26.6 32.2 29 30.4 31 25" fill="none" stroke="#fff" stroke-width="5.4" stroke-linecap="round" />
    </g></g>
    <g class="spark">
      <path d="M21 26.2V27.4M21 31.4V32.6M17.8 29.4H19M23 29.4H24.2M18.7 27.1L19.6 28M22.4 30.8L23.3 31.7M23.3 27.1L22.4 28M19.6 30.8L18.7 31.7" stroke="#f1fa8c" stroke-width="1.2" stroke-linecap="round" />
    </g>
  </svg>
  <h1>Nothing is plugged in here.</h1>
  <p><code id="host">this address</code> has no route.</p>
  <ul>
    <li><strong>A container?</strong> Give it a <code>VIRTUAL_HOST</code> and make sure it is running.</li>
    <li><strong>A server on your Mac?</strong> Run <code id="cmd">local-env proxy add &lt;name&gt; &lt;port&gt;</code>. It must still be running.</li>
  </ul>
  <p>The routes in use are on <a href="https://local-env.${domain}">local-env.${domain}</a>.</p>
</main>
<script>
  var host = location.hostname
  document.getElementById('host').textContent = host
  var name = host.split('.')[0]
  if (/^[a-z0-9-]+$/.test(name)) document.getElementById('cmd').textContent = 'local-env proxy add ' + name + ' <port>'
</script>
</body>
</html>
`
