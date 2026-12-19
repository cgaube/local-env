FROM oven/bun:1.4.5-alpine

WORKDIR /app
COPY server.ts tools.ts role-graph.ts source-manifest.ts bootstrap.ts templates.ts catalog.ts compose-variables.ts agent-protocol.ts ./
# Built by `bun run compile` from apps/web
COPY public ./public

EXPOSE 80
CMD ["bun", "server.ts"]
