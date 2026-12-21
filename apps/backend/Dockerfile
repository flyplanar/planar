FROM node:22-alpine

ENV NODE_ENV=production
ENV PLANAR_DATABASE_PATH=/data/planar.sqlite

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --omit=dev --workspace=@planar/backend --workspace=@planar/shared

COPY apps/backend/src apps/backend/src
COPY packages/shared/src packages/shared/src
# The application stays owned by root; the runtime user can only write its data volume.
RUN mkdir -p /data && chown node:node /data

USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "const p=process.env.PORT||3000;fetch('http://127.0.0.1:'+p+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/backend/src/server.ts"]
