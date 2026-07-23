FROM node:24-bookworm AS dashboard-build
WORKDIR /app/dashboard
COPY dashboard/package*.json ./
RUN npm ci
COPY dashboard ./
RUN npm run build

FROM debian:bookworm-slim AS engine-build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY engine ./engine
RUN cmake -S engine -B engine/build -DCMAKE_BUILD_TYPE=Release && cmake --build engine/build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=engine-build /app/engine/build/odysseus_engine ./engine/build/odysseus_engine
COPY --from=dashboard-build /app/dashboard/.output ./dashboard/.output
COPY cpp-gateway.js ./
EXPOSE 10000
CMD ["sh", "-c", "PORT=4174 node dashboard/.output/server/index.mjs & PORT=10000 FRONTEND_PORT=4174 node cpp-gateway.js"]
