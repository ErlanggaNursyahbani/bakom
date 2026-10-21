# syntax=docker/dockerfile:1.10
# Bakom COMINT web (Next.js standalone). Build context: repo root.
#   docker build -f deploy/docker/web.Dockerfile -t bakom/web .                  -> runtime (default)
#   docker build -f deploy/docker/web.Dockerfile --target migrate -t bakom/web-migrate .
# Requires `output: "standalone"` in web/next.config.ts (the build stage fails loudly without it).
# PDF rendering does NOT happen in this image: Chromium runs in pdf.Dockerfile (see deploy/README.md).

ARG NODE_IMAGE=node:22.23.3-bookworm-slim
ARG RUNTIME_IMAGE=gcr.io/distroless/nodejs22-debian12:nonroot

# --- deps: exact lockfile install (dev deps included: build + migrate need them) ---
FROM ${NODE_IMAGE} AS deps
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo/web
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# --- build ---
FROM deps AS build
COPY web/ ./
RUN npm run build
RUN test -f .next/standalone/server.js \
    || { echo "web/next.config.ts must set output: 'standalone'" >&2; exit 1; }
# Writable cache dir for the read-only runtime (owned by distroless 'nonroot', uid 65532).
RUN mkdir -p /out/cache

# --- migrate: one-off ops image for `npm run db:migrate` / `npm run db:seed` (never serves traffic) ---
FROM deps AS migrate
COPY web/ ./
COPY db/migrations /repo/db/migrations
COPY data/seed /repo/data/seed
USER node
CMD ["npm", "run", "db:migrate"]

# --- runtime: distroless, no shell, no package manager, non-root ---
FROM ${RUNTIME_IMAGE} AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=build /repo/web/.next/standalone ./
COPY --from=build /repo/web/.next/static ./.next/static
COPY --from=build /repo/web/public ./public
COPY --from=build --chown=65532:65532 /out/cache ./.next/cache
COPY deploy/docker/healthcheck.cjs /app/healthcheck.cjs
USER 65532:65532
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["/nodejs/bin/node", "/app/healthcheck.cjs"]
CMD ["server.js"]
