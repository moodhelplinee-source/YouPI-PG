FROM node:24.24.0-bookworm-slim AS verify
WORKDIR /probe
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node apps ./apps
COPY --chown=node:node packages ./packages
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node qa-mz/probe.mjs ./
RUN chown node:node /probe
USER node
RUN npm ci --ignore-scripts --no-fund --no-audit
RUN --network=none node probe.mjs
FROM node:24.24.0-bookworm-slim
WORKDIR /app
COPY --from=verify /probe/result.json ./
COPY qa-mz/report.mjs ./
USER node
CMD ["node","report.mjs"]
