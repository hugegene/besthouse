# The BestHouse benchmark website (the leaderboard), not the skill.
# Build:  docker build -t besthouse-website .
# Run:    docker run -p 8787:8787 -v besthouse-data:/data -e BESTHOUSE_SITE_URL=https://your-address.example besthouse-website
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY skills/besthouse/lib/schema ./skills/besthouse/lib/schema
COPY skills/besthouse/lib/model ./skills/besthouse/lib/model
COPY simulation ./simulation
COPY web ./web
RUN mkdir -p /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=8787 BESTHOUSE_DB=/data/besthouse.db
VOLUME /data
EXPOSE 8787
USER node
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "web/server.mjs"]
