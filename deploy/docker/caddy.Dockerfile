# syntax=docker/dockerfile:1.10
# Caddy + caddy-ratelimit (core Caddy has no rate limiting). Build context: deploy/.
# Runs as non-root; binding :80/:443 uses a file capability (compose adds NET_BIND_SERVICE only).

ARG CADDY_VERSION=2.11.7
FROM caddy:${CADDY_VERSION}-builder AS build
# mholt/caddy-ratelimit has no recent release tag: pin a reviewed commit (2026-06-12).
ARG RATELIMIT_REF=5625512f24f6f59d6f64fb3aafe5eecff0b286db
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@${RATELIMIT_REF}

FROM caddy:${CADDY_VERSION}-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
RUN apk add --no-cache libcap \
 && setcap cap_net_bind_service=+ep /usr/bin/caddy \
 && apk del libcap \
 && addgroup -S -g 10002 caddy && adduser -S -D -H -u 10002 -G caddy caddy \
 && chown -R caddy:caddy /data /config
COPY caddy/Caddyfile /etc/caddy/Caddyfile
USER caddy
