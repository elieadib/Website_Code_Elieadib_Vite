#!/bin/bash
set -e

APP_DIR="/mnt/user/appdata/Website_Code_Elieadib_Vite"
REPO_URL="https://github.com/elieadib/Website_Code_Elieadib_Vite.git"

echo "=================================================="
echo " Updating Website_Code_Elieadib_Vite (Port 3003)"
echo "=================================================="

mkdir -p "$APP_DIR/config" "$APP_DIR/data"
cd "$APP_DIR"

git config --global --add safe.directory "$APP_DIR"

if [ ! -d ".git" ]; then
  echo "Cloning repository into $APP_DIR..."
  git init -b main
  git remote add origin "$REPO_URL"
fi

git fetch origin main
git reset --hard origin/main

docker compose down
docker compose up -d --build

echo "✅ Website_Code_Elieadib_Vite is live on port 3003!"
