#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
docker build -t pm-app .
docker rm -f pm-app >/dev/null 2>&1 || true
docker run -d --name pm-app --mount type=volume,source=pm-data,target=/data --env-file .env -p 127.0.0.1:8000:8000 pm-app
echo "Running at http://localhost:8000"
