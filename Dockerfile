# Scoreboard - single container, no npm dependencies.
FROM node:22-alpine
ENV NODE_ENV=production PORT=47823 DATA_DIR=/data
WORKDIR /app
RUN mkdir -p /data
COPY package.json ./
COPY server ./server
COPY public ./public
VOLUME ["/data"]
EXPOSE 47823
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:47823/api/meta >/dev/null || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
