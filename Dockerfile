# Full House — production image (Next.js standalone) + a tools image for migrations / imports.
FROM node:22-alpine AS base
RUN corepack enable && apk add --no-cache libc6-compat
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

# migrations, seed, Sheets import:  docker compose run --rm tools pnpm db:migrate
FROM deps AS tools
COPY . .
CMD ["pnpm", "db:migrate"]

FROM node:22-alpine AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S fh && adduser -S fh -G fh && mkdir -p /data/storage && chown fh:fh /data/storage
COPY --from=build --chown=fh:fh /app/.next/standalone ./
COPY --from=build --chown=fh:fh /app/.next/static ./.next/static
COPY --from=build --chown=fh:fh /app/public ./public
USER fh
EXPOSE 3000
CMD ["node", "server.js"]
