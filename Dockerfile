FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node public ./public
RUN mkdir -p /app/data && chown node:node /app/data
ENV NODE_ENV=production
EXPOSE 3000
# Railway mounts a fresh volume as root. Give only its directory to the app.
CMD ["sh","-ec","chown node:node /app/data && exec setpriv --reuid=node --regid=node --init-groups node server.js"]
