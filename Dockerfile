FROM node:26-bookworm-slim
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY backend/*.mjs ./backend/
COPY site/*.html site/*.css site/*.js site/*.mjs site/*.svg site/*.webp site/*.png site/project.json site/archive.json site/snapshot.json ./site/
COPY site/admin ./site/admin
COPY site/tokens ./site/tokens
COPY site/fonts ./site/fonts
COPY site/icons ./site/icons
ENV HOST=0.0.0.0 PORT=8080 MEMAQ_DB=/data/registry.sqlite
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/status').then(r=>process.exit(r.ok?0:1))"
CMD ["node","backend/server.mjs"]
