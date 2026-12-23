#!/bin/sh
# Pull the latest code from GitHub and restart the game with it.
set -e
cd "$(dirname "$0")"
git pull
docker compose up -d --build
docker image prune -f
docker compose ps
