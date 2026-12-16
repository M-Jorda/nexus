FROM node:20-alpine AS base
# Prisma's runtime query engine needs libssl.so.1.1, not present on bare Alpine.
RUN apk add --no-cache openssl
RUN npm install -g pnpm@9

WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
# pnpm applies the patched dependencies (package.json, pnpm.patchedDependencies)
# while installing: the patches must be there first.
COPY patches ./patches
COPY packages/types/package.json ./packages/types/
COPY apps/api/package.json ./apps/api/
RUN pnpm install --frozen-lockfile --prod=false

FROM base AS dev
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/types/node_modules ./packages/types/node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY tsconfig.base.json ./
COPY packages/types ./packages/types
COPY apps/api ./apps/api
# Same stub-client issue as the build stage below: deps' pnpm install ran
# Prisma's postinstall before schema.prisma existed in that stage's context.
RUN pnpm --filter @nexus/api exec prisma generate
EXPOSE 3001
CMD ["pnpm", "--filter", "@nexus/api", "run", "dev"]

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/types/node_modules ./packages/types/node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY tsconfig.base.json ./
COPY packages/types ./packages/types
COPY apps/api ./apps/api
# `pnpm install` in the deps stage ran Prisma's postinstall before schema.prisma
# existed in the build context, generating an uninitialized stub client —
# regenerate it now that the real schema is present.
RUN pnpm --filter @nexus/api exec prisma generate
# @nexus/types has runtime values (enums), not just types — the runner stage
# below needs its compiled dist/, since it can't execute the .ts source directly.
RUN pnpm --filter @nexus/types run build
RUN pnpm --filter @nexus/api run build

FROM node:20-alpine AS runner
# Prisma's runtime binaryTarget auto-detection needs the `openssl` CLI to read
# the installed OpenSSL version; without it, it silently falls back to the
# legacy 1.1.x engine even when a matching 3.0.x engine was generated.
RUN apk add --no-cache openssl
# Mel, 2026-10-05: Claude Code answers most AI work (`claude -p`,
# services/ai/claude-cli.ts) with the subscription token from .env. Pinned to
# the version checked with it; ripgrep for its code search on Alpine.
RUN apk add --no-cache libgcc libstdc++ ripgrep \
  && npm install -g @anthropic-ai/claude-code@2.1.289
ENV USE_BUILTIN_RIPGREP=0
WORKDIR /app
# Preserve the build stage's directory nesting exactly: pnpm's node_modules
# entries are relative symlinks into the root .pnpm store, so runtime module
# resolution (which walks up from the executed file) only works if the same
# relative structure — root node_modules AND apps/api/node_modules — is kept.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
# node_modules/@nexus/types is a pnpm workspace symlink to this directory —
# without it present, any runtime import of a value from @nexus/types
# (e.g. the Frequency enum) crashes at startup with ERR_MODULE_NOT_FOUND.
COPY --from=build /app/packages/types/package.json ./packages/types/package.json
COPY --from=build /app/packages/types/dist ./packages/types/dist
EXPOSE 3001
CMD ["node", "apps/api/dist/apps/api/src/main.js"]
