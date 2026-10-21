# syntax=docker/dockerfile:1.10
# Headless Chromium for brief PDFs, exposed as a Playwright browser server on :3000 (internal network only).
# The web app connects with `chromium.connect(process.env.PDF_BROWSER_WS_ENDPOINT)` and prints
# http://web:3000/laporan/<id>/print. Kept out of the web image on purpose: see deploy/README.md §PDF.
# PLAYWRIGHT_VERSION must equal the playwright-core version in web/package-lock.json (client/server
# protocol is version-locked); CI checks this.

ARG NODE_IMAGE=node:22.23.3-bookworm-slim
FROM ${NODE_IMAGE}
ARG PLAYWRIGHT_VERSION=1.64.1
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    NODE_ENV=production \
    HOME=/tmp
WORKDIR /opt/pw
# --only-shell: chromium-headless-shell (no headed build), --with-deps: system libs + fonts.
RUN npm install --no-save --no-audit --no-fund "playwright@${PLAYWRIGHT_VERSION}" \
 && ./node_modules/.bin/playwright install --with-deps --only-shell chromium \
 && rm -rf /var/lib/apt/lists/* /root/.npm /tmp/*
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "require('node:net').connect(3000,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]
CMD ["./node_modules/.bin/playwright", "run-server", "--port", "3000", "--host", "0.0.0.0"]
