# No credentials or private datasets belong in the build context.
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm ci && npm run build:ops && npm run build && rm -rf node_modules .next/cache .next/standalone/.env .next/standalone/.env.production

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TRADR_DEPLOYMENT=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/ops ./ops
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/scripts/check-worker.mjs /app/scripts/container-entrypoint.sh ./scripts/
RUN mkdir .runtime && chown node:node .runtime && chmod 700 .runtime
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=7s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["sh", "scripts/container-entrypoint.sh"]
CMD ["node", "server.js"]
