---
'local-env': minor
---

A server that runs on your Mac, not in Docker, can now get a name like
`https://myapp.dev.test`. The script that starts it runs
`local-env proxy add myapp <port>`, and the route ends with the server.
`local-env proxy remove` removes one. The dashboard has a new Routes page that
lists these routes with your containers' (it replaces Other apps on the Docker
page), and `proxy routes` lists them too.
