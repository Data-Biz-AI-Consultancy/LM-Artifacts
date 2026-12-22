FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY src/shared/package.json src/shared/package.json
COPY src/server/package.json src/server/package.json
COPY src/web/package.json src/web/package.json
RUN npm ci --include=optional
COPY src/shared src/shared
COPY src/server src/server
RUN npm run build --workspace=@lm-artifacts/shared \
  && npm run build --workspace=@lm-artifacts/server \
  && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8787
ENV DATA_DIR=/data
ENV APP_ORIGIN=http://localhost:8080
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/src/shared/package.json ./src/shared/package.json
COPY --from=build /app/src/shared/dist ./src/shared/dist
COPY --from=build /app/src/server/package.json ./src/server/package.json
COPY --from=build /app/src/server/dist ./src/server/dist
RUN mkdir -p /data
EXPOSE 8787
VOLUME ["/data"]
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=8 \
  CMD node -e "fetch('http://127.0.0.1:8787/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server/dist/index.js"]
