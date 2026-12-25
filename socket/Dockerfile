
# Stage 1: Dependencies
FROM node:22-alpine AS deps

WORKDIR /app

RUN apk add --no-cache openssl

COPY socket/package*.json ./

RUN npm ci


# Stage 2: Generate Prisma Client
FROM deps AS builder

COPY api/prisma ./prisma

RUN npx prisma generate --schema=./prisma/schema.prisma


# Stage 3: Production dependencies
FROM node:22-alpine AS prod-deps

WORKDIR /app

RUN apk add --no-cache openssl

COPY socket/package*.json ./

RUN npm ci --omit=dev


# Stage 4: Production runtime
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

RUN apk add --no-cache openssl

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules

COPY --from=builder --chown=node:node \
  /app/node_modules/.prisma ./node_modules/.prisma

COPY --chown=node:node socket/ ./

USER node

EXPOSE 4000

CMD ["node", "app.js"]
