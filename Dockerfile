# AcademicFlow: build the React website, then run the API that serves it.
FROM node:22-slim AS web
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/ ./
# Download the small embedding model used by Ask AcademicFlow, so it works from the first question
RUN node -e "require('./src/services/rag/embedder').available().then((ok) => console.log('Embedding model ready:', ok))"
COPY --from=web /app/client/dist /app/client/dist
EXPOSE 5000
CMD ["node", "src/server.js"]
