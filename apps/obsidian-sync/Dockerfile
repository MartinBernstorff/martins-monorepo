FROM node:24.24.0-slim
RUN npm install --global --no-fund --no-audit obsidian-headless@0.0.14 \
    && mkdir /state && chown node:node /state
COPY --chmod=755 start.sh healthcheck.mjs /usr/local/bin/
# The client keeps its sync state here.
ENV XDG_CONFIG_HOME=/state
# Has the ID 1000, so the notes belong to the first user of the server.
USER node
HEALTHCHECK --interval=1m --timeout=10s --retries=3 --start-period=2m --start-interval=5s \
    CMD ["node", "/usr/local/bin/healthcheck.mjs"]
CMD ["start.sh"]
