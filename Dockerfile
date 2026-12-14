FROM node:24-alpine AS base

# 1. Dependências
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

# 2. Builder
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Variáveis necessárias no momento do BUILD (para o Frontend estático)
ARG NEXT_PUBLIC_DIRECTUS_URL
ENV NEXT_PUBLIC_DIRECTUS_URL=$NEXT_PUBLIC_DIRECTUS_URL

# Desativa telemetria durante o build
ENV NEXT_TELEMETRY_DISABLED 1

RUN npm run build

# 3. Runner (Produção)
FROM base AS runner
WORKDIR /app

ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1
ENV PORT 3000

# Horário de Brasília (Sergipe, sem horário de verão). Sem isto o container
# roda em UTC: o lembrete "das 8h" saía às 5h e "hoje" virava amanhã às 21h.
RUN apk add --no-cache tzdata
ENV TZ=America/Maceio

# Cria usuário não-root por segurança
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copia arquivos públicos e o build standalone
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

# Só verifica se o Next responde (o Directus fora não derruba o container).
# O server.js standalone escuta em $HOSTNAME (o nome do container), não em
# 127.0.0.1 — por isso o teste usa $(hostname).
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- "http://$(hostname):3000/api/health" >/dev/null || exit 1

CMD ["node", "server.js"]
