# Build from the root of the repository: docker build --file apps/courses/Dockerfile .
# Keep the versions of Node and pnpm the same as in .prototools.
# Claude Code is not in here, because this image is public and Claude Code is not open source. See docs/deploy.md.
FROM node:26.12.1-slim@sha256:94816674c62774da0d099a947bf4613b9e1972a2733abd0d0cd80e795f8411d0 AS base
WORKDIR /repo
RUN npm install --global --no-fund --no-audit pnpm@12.14.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/courses apps/courses
COPY packages packages

FROM base AS build
RUN pnpm install --frozen-lockfile --filter '@martins-monorepo/courses...'
RUN cd apps/courses && pnpm exec vite build

FROM base AS production
RUN pnpm install --frozen-lockfile --prod --filter '@martins-monorepo/courses...'

FROM node:26.12.1-slim@sha256:94816674c62774da0d099a947bf4613b9e1972a2733abd0d0cd80e795f8411d0
# The server keeps the courses in sync with GitHub through git and ssh.
RUN apt-get update \
    && apt-get install --yes --no-install-recommends ca-certificates git openssh-client \
    && rm -rf /var/lib/apt/lists/*
# Node only runs TypeScript outside node_modules, so this keeps the layout of the repository.
COPY --from=production /repo /repo
COPY --from=build /repo/apps/courses/dist /repo/apps/courses/dist
RUN mkdir /data && chown node:node /data
ENV COURSES_LISTEN=0.0.0.0 COURSES_PORT=3790 COURSES_DIR=/data/courses
WORKDIR /repo/apps/courses
# Has the ID 1000.
USER node
EXPOSE 3790
CMD ["node", "server/main.ts"]
