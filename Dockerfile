FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY apps/web/public ./apps/web/public
RUN mkdir -p /data && chown -R node:node /data
USER node
ENV HOST=0.0.0.0 PORT=8787 LOAF_DATA=/data/state.json
EXPOSE 8787
VOLUME ["/data"]
CMD ["node","server/index.mjs"]
