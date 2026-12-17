# syntax=docker/dockerfile:1.7
# Rinkair: multi-stage build producing a small image with no node_modules at runtime.
# The build stage runs on the build machine's platform: its output is plain
# JavaScript, so multi-arch images need no emulated npm install.
# NODE_IMAGE can point at a mirror, e.g. public.ecr.aws/docker/library/node:24-bookworm-slim
ARG NODE_IMAGE=node:24-bookworm-slim

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /src
COPY package.json package-lock.json .npmrc ./
COPY packages/rules/package.json packages/rules/
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
# Build metadata shown in the app and at /api/health (ARGs are visible to RUN as environment variables).
ARG RINKAIR_VERSION
ARG RINKAIR_BUILD=docker
ARG RINKAIR_COMMIT=unknown
RUN npm run build

FROM ${NODE_IMAGE} AS runtime
ARG RINKAIR_VERSION=dev
ARG RINKAIR_BUILD=docker
ARG RINKAIR_COMMIT=unknown
ARG BUILD_DATE
LABEL org.opencontainers.image.title="Rinkair" \
      org.opencontainers.image.description="Air quality checks for ice rinks with fuel-burning resurfacers" \
      org.opencontainers.image.source="https://github.com/lobojoel2003/Rinkair" \
      org.opencontainers.image.url="https://github.com/lobojoel2003/Rinkair" \
      org.opencontainers.image.documentation="https://github.com/lobojoel2003/Rinkair#readme" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later" \
      org.opencontainers.image.version="${RINKAIR_VERSION}" \
      org.opencontainers.image.revision="${RINKAIR_COMMIT}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      io.rinkair.build="${RINKAIR_BUILD}"
ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    RINKAIR_DATA_DIR=/data
WORKDIR /app
COPY --from=build --chown=node:node /src/dist/ ./
COPY --chown=node:node LICENSE README.md ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server.mjs"]
