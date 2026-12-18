# =============================================================================
# Network (codename Meryton) container image. Plain Node.js; nothing else.
# Run it with the host's network (it needs port 80 and multicast DNS).
# =============================================================================
# Small official Node.js image (Alpine Linux).
FROM node:22-alpine
# Run the app from /app.
WORKDIR /app
# Copy the application code (see .dockerignore for what's left out).
COPY app/ /app/
# The list of names.
RUN mkdir -p /data
# Port 80 (the .local names) and 8092 (this app's pages).
EXPOSE 80 8092
# Ask the app whether it's healthy every 30 seconds.
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8092/health || exit 1
# Start the server.
CMD ["node", "server.js"]
