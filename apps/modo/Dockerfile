# Build from the root of the repository: docker build --file apps/modo/Dockerfile .
# Keep the versions of Node and pnpm the same as in .prototools.
FROM node:26.12.1-slim@sha256:94816674c62774da0d099a947bf4613b9e1972a2733abd0d0cd80e795f8411d0 AS base
WORKDIR /repo
RUN npm install --global --no-fund --no-audit pnpm@12.14.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/modo apps/modo
COPY packages packages

FROM base AS build
RUN pnpm install --frozen-lockfile --filter '@martins-monorepo/modo...'
RUN cd apps/modo && pnpm exec vite build

FROM base AS production
RUN pnpm install --frozen-lockfile --prod --filter '@martins-monorepo/modo...'

FROM node:26.12.1-slim@sha256:94816674c62774da0d099a947bf4613b9e1972a2733abd0d0cd80e795f8411d0
# Node only runs TypeScript outside node_modules, so this keeps the layout of the repository.
COPY --from=production /repo /repo
COPY --from=build /repo/apps/modo/dist /repo/apps/modo/dist
RUN mkdir /data && chown node:node /data
ENV MODO_LISTEN=0.0.0.0 MODO_PORT=3791 MODO_DATABASE=/data/modo.sqlite
WORKDIR /repo/apps/modo
# Has the ID 1000.
USER node
EXPOSE 3791
CMD ["node", "server/main.ts"]
