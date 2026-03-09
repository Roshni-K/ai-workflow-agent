FROM node:22.14.0-slim

WORKDIR /app

ENV NODE_ENV production
ENV PORT 3000

# Install curl for healthcheck and git for repo cloning
RUN apt-get update && apt-get install -y curl git && apt-get install postgresql -y && rm -rf /var/lib/apt/lists/*

# Create app user/group with home directory
RUN groupadd -r nodejs -g 1001 && \
    useradd -r -m -u 1001 -g nodejs aura

# Copy all files from CI (includes package.json, dist, node_modules)
COPY . .

# Change ownership to non-root user
RUN chown -R aura:nodejs /app /home/aura

# Switch to non-root user
USER aura

EXPOSE 3000

HEALTHCHECK --retries=5 --interval=1m --timeout=10s \
  CMD curl -f http://localhost:${PORT}/ok || exit 1

CMD ["npm", "start"]
