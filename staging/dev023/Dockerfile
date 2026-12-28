FROM gcr.io/cloud-sql-connectors/cloud-sql-proxy@sha256:b239a84edd20cfcf1fef20a8d297ac578a73e5cb0ba0eaaf5498782de4f9f861 AS proxy
FROM node:24.12.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ARG REVISION
RUN node staging/dev023/project.mjs && PROJED_RELEASE_ID=stg-${REVISION} PROJED_SOURCE_REVISION=${REVISION} npm run build:dev-139:cloud-run && node staging/dev023/bind.mjs
FROM node:24.12.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund
# The slim image has no OS CA bundle. Give the Go proxy Node's pinned Mozilla roots.
RUN node -e "require('fs').writeFileSync('/app/public-roots.pem',require('tls').rootCertificates.join('\n')+'\n')"
ENV SSL_CERT_FILE=/app/public-roots.pem
COPY --from=proxy /cloud-sql-proxy /cloud-sql-proxy
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/db/migrations ./db/migrations
COPY --from=build /app/scripts/lib/dev139-apply-migrations.mjs ./scripts/lib/
COPY --from=build /app/binding.json ./
COPY --from=build /app/config/dev-139/s3-managed.profile.json ./config/dev-139/
COPY --from=build /app/staging/dev023/origins.mjs /app/staging/dev023/server.mjs /app/staging/dev023/launch.mjs ./staging/dev023/
USER node
ENTRYPOINT ["node","staging/dev023/launch.mjs"]
