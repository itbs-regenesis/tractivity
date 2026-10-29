# syntax=docker/dockerfile:1
# Three images from one file:
#   runner  the web app (Next.js standalone server), what runs all day
#   tools   the same code with every dependency, for the one shot jobs: database migration,
#           creating the first Manager, resetting 2FA
# Build: docker compose -f docker/compose.yml build

ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
# The exact pnpm release comes from "packageManager" in package.json
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# --ignore-scripts: the repo's "prepare" script installs git hooks, which a container has no use for
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

FROM deps AS build
COPY . .
# Nothing here reads the database: pages are rendered on demand
RUN pnpm build

FROM base AS tools
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json drizzle.config.ts ./
COPY drizzle ./drizzle
COPY src ./src
COPY scripts ./scripts
COPY data ./data
USER node
CMD ["node_modules/.bin/tsx", "scripts/db-migrate.ts"]

FROM node:${NODE_VERSION}-bookworm-slim AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    # Longer than any proxy idle timeout in front of the app, so a reused socket is never reset
    KEEP_ALIVE_TIMEOUT=65000
WORKDIR /app
# The app is started with plain node. The package manager and corepack that come with the base
# image are not used at run time, and their bundled libraries (undici, brace-expansion) are what
# a vulnerability scan flags in this image, so they are removed.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
# Ready means: the database answers and it has exactly the migrations this build ships
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
