# Build from the repo root: docker build -f apps/api/Dockerfile .
# The last stage is the API. `--target worker` builds the worker. See ADR-0019.
FROM node:26-slim AS build
# Keep this version the same as "packageManager" in package.json.
RUN npm install --global pnpm@12.18.0
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @job-search/api...
COPY tsconfig.base.json ./
COPY apps/api apps/api
RUN pnpm --filter @job-search/api build
RUN pnpm --filter @job-search/api deploy --prod --legacy /out

FROM node:26-slim AS runtime
# The API runs `git pull` in the vault clone, over SSH with the deploy key.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git openssh-client ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# The vault clone is a folder of the server. git must not refuse it because of its owner.
RUN git config --system --add safe.directory '*'
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist

# The worker runs `/scan` through the Agent SDK. The API runs the migrations, so the worker has none.
FROM runtime AS worker
USER node
CMD ["node", "dist/worker.js"]

FROM runtime AS api
# The API makes a resume PDF with the render script of the vault, through uv. uv installs the
# pinned packages of the script into its cache at the first render. See ADR-0036.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 \
  && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
ENV UV_CACHE_DIR=/uv-cache UV_PYTHON_DOWNLOADS=never
RUN mkdir /uv-cache && chown node:node /uv-cache
# The API runs the SQL migrations at start.
COPY --from=build /repo/apps/api/drizzle ./drizzle
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]
