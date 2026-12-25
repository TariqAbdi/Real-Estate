
# Stage 1: Dependencies and Prisma generation
FROM node:22-alpine AS builder

WORKDIR /app

RUN apk add --no-cache openssl

COPY package*.json ./

RUN npm ci

COPY prisma ./prisma/

RUN npx prisma generate

# Remove development dependencies
RUN npm prune --omit=dev


# Stage 2: Production runtime
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8800

RUN apk add --no-cache openssl

# Copy production dependencies and generated Prisma Client
COPY --from=builder --chown=node:node /app/node_modules ./node_modules

# Copy package metadata and Prisma schema
COPY --chown=node:node package*.json ./
COPY --chown=node:node prisma ./prisma/

# Copy backend application
COPY --chown=node:node app.js ./
COPY --chown=node:node controllers ./controllers
COPY --chown=node:node routes ./routes
COPY --chown=node:node middleware ./middleware
COPY --chown=node:node lib ./lib

USER node

EXPOSE 8800

CMD ["node", "app.js"]
