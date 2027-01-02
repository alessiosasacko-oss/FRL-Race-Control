# FRL Race Control – container build for self-hosting (Coolify, any Docker host).
# Same app as on Vercel: `npm run build` + `next start`. Data stays in Supabase.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci --no-audit --no-fund

FROM base AS build
# Public, non-secret: next.config.ts allows Supabase storage images for this host.
ARG SUPABASE_URL
ENV SUPABASE_URL=$SUPABASE_URL NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm prune --omit=dev

FROM base AS run
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 AUTH_TRUST_HOST=true \
    DOTENV_CONFIG_PATH=/secrets/env/app.env DOTENV_CONFIG_QUIET=true
COPY --from=build /app ./
# Next.js keeps optimized images in .next/cache: the app user must be able to write there.
RUN mkdir -p /app/.next/cache && chown -R node:node /app/.next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:3000/manifest.webmanifest').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Settings come from normal environment variables or, if mounted, from one env file
# (e.g. a Google Secret Manager secret at /secrets/env/app.env). Missing file = no-op.
CMD ["node", "-r", "dotenv/config", "node_modules/next/dist/bin/next", "start"]
