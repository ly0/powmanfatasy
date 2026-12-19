FROM node:24-bookworm-slim
WORKDIR /srv/valley
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && mkdir /srv/valley/.data && chown node:node /srv/valley/.data
COPY index.html town.html game.css server.cjs ./
COPY battle/ ./battle/
COPY server/ ./server/
COPY js/ ./js/
COPY assets/ ./assets/
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=18765
EXPOSE 18765
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:18765/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.cjs"]
