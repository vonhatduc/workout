# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# base — shared foundation: workdir + dependency manifests only (better caching)
# ---------------------------------------------------------------------------
FROM node:24-alpine AS base
WORKDIR /usr/src/app
COPY package*.json ./

# ---------------------------------------------------------------------------
# development — full deps, hot reload. Used by docker-compose (target: development).
# Source is bind-mounted at runtime, so `start:dev` recompiles on every edit.
# ---------------------------------------------------------------------------
FROM base AS development
RUN npm ci
COPY . .
EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# ---------------------------------------------------------------------------
# build — compile TypeScript, then drop dev dependencies for a lean node_modules
# ---------------------------------------------------------------------------
FROM base AS build
RUN npm ci
COPY . .
RUN npm run build
RUN npm prune --omit=dev

# ---------------------------------------------------------------------------
# production — slim runtime: only the compiled dist + pruned node_modules,
# run as a non-root user.
# ---------------------------------------------------------------------------
FROM node:24-alpine AS production
WORKDIR /usr/src/app
ENV NODE_ENV=production
COPY --from=build /usr/src/app/node_modules ./node_modules
COPY --from=build /usr/src/app/dist ./dist
COPY --from=build /usr/src/app/package.json ./package.json
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
