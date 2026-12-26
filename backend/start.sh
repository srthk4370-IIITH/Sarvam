#!/bin/sh
# Fly gives one volume per machine (mounted at /persist): keep book data and the Sarvam cache there.
set -e
if [ -d /persist ]; then
  mkdir -p /persist/data /persist/cache
  rm -rf /app/data /app/.cache
  ln -s /persist/data /app/data
  ln -s /persist/cache /app/.cache
fi
exec uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port 8080
