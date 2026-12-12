# The multi-arch index digest of node:26-bookworm-slim (CI's Node 26): bump the tag and digest together.
ARG NODE_IMAGE=node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f

FROM ${NODE_IMAGE} AS dependencies

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
# The web app is already built into web/dist and desktop-only code never runs in the server image.
# Keep the Claude binary and PLUGIN_PACKAGES (core/rules.ts): agents and vault plugins depend on them.
RUN npm ci --omit=dev && npm cache clean --force \
  && rm -rf \
    node_modules/@aiden0z \
    node_modules/echarts \
    node_modules/maplibre-gl \
    node_modules/@maplibre \
    node_modules/@zxcvbn-ts \
    node_modules/@ghostery \
    node_modules/@electron-internal \
    node_modules/@dnd-kit \
    node_modules/@types \
    node_modules/d3-force \
    node_modules/sonner \
    node_modules/uqr \
    node_modules/docx-preview \
    node_modules/foliate-js \
    node_modules/node-pty/prebuilds/darwin-arm64 \
    node_modules/node-pty/prebuilds/darwin-x64 \
    node_modules/node-pty/prebuilds/win32-arm64 \
    node_modules/node-pty/prebuilds/win32-x64 \
    node_modules/@excalidraw/excalidraw/dist/dev \
  && find node_modules -type d -name '*musl*' -prune -exec rm -rf '{}' + \
  && find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \) -delete \
  && find node_modules -path '*/mermaid/dist/mermaid.js' -delete \
  && find node_modules -path '*/mermaid/dist/mermaid.min.js' -delete \
  && find node_modules -path '*/mermaid/dist/mermaid.esm.mjs' -delete \
  && find node_modules -path '*/mermaid/dist/mermaid.esm.min.mjs' -delete \
  && find node_modules -type d \( -path '*/mermaid/dist/chunks/mermaid.esm' -o -path '*/mermaid/dist/chunks/mermaid.esm.min' \) -prune -exec rm -rf '{}' +

# web/dist is the same on every platform: build it natively, not under QEMU.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build

FROM ${NODE_IMAGE}

# Vault plugins can be installed from git repositories; the app calls git itself.
RUN apt-get update \
  && apt-get install --no-install-recommends -y git \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8793 \
    VAULTITE_VAULT=/vault \
    VAULTITE_LOCAL=/data \
    PATH=/app/bin:$PATH

# --chown on each COPY: a later chown -R would copy the whole dependency tree into another layer.
COPY --chown=node:node --from=dependencies /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/package.json /app/server.ts /app/LICENSE /app/NOTICE ./
COPY --chown=node:node --from=build /app/bin ./bin
COPY --chown=node:node --from=build /app/bundles ./bundles
COPY --chown=node:node --from=build /app/core ./core
COPY --chown=node:node --from=build /app/electron ./electron
# examples/vault backs `vau sandbox`, so a first-time user can make a vault inside the container.
COPY --chown=node:node --from=build /app/examples/vault ./examples/vault
COPY --chown=node:node --from=build /app/plugins ./plugins
COPY --chown=node:node --from=build /app/web/dist ./web/dist
COPY --chown=node:node --from=build /app/web/public ./web/public
COPY --chown=node:node --from=build /app/web/src ./web/src

RUN mkdir -p /vault /data && chown node:node /vault /data

VOLUME ["/vault", "/data"]
EXPOSE 8793

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "const h = process.env.HOST; const host = !h || h === '0.0.0.0' || h === '::' ? '127.0.0.1' : h.includes(':') ? `[${h}]` : h; fetch(`http://${host}:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

USER node
CMD ["node", "--max-semi-space-size=8", "server.ts"]
