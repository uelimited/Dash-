FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY frontend/package*.json ./frontend/
RUN npm ci --prefix frontend
COPY backend ./backend
COPY Database ./Database
COPY frontend ./frontend
ENV NEXT_TELEMETRY_DISABLED=1 DASH_CONTAINER=1
RUN npm --prefix frontend run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 DASH_CONTAINER=1 DASH_STORAGE=supabase PORT=3000
COPY --from=build --chown=node:node /app/backend ./backend
COPY --from=build --chown=node:node /app/Database ./Database
COPY --from=build --chown=node:node /app/frontend ./frontend
RUN python3 -m venv /opt/dash-python && /opt/dash-python/bin/pip install --no-cache-dir -r /app/backend/requirements.txt
ENV DASH_PYTHON=/opt/dash-python/bin/python
RUN mkdir /app/data && chown node:node /app/data
ENV DASH_SQLITE_PATH=/app/data/dash.sqlite
VOLUME /app/data
EXPOSE 3000
USER node
WORKDIR /app/frontend
CMD ["node", "scripts/dev.mjs", "start"]
