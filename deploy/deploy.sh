#!/usr/bin/env bash
# 部署到自架伺服器：npm test → 上傳網站檔案 → docker compose 啟動 nginx。
# 用法：bash deploy/deploy.sh            （預設主機 hpserver、目錄 ~/apps/workplanner）
#       DEPLOY_HOST=myserver bash deploy/deploy.sh
set -euo pipefail
HOST="${DEPLOY_HOST:-hpserver}"
DIR="${DEPLOY_DIR:-apps/workplanner}"
cd "$(dirname "$0")/.."

npm test --silent

FILES=(index.html styles.css sw.js manifest.webmanifest js icons)
echo "→ 上傳網站檔案到 $HOST:~/$DIR/site"
ssh "$HOST" "mkdir -p $DIR/site && find $DIR/site -mindepth 1 -delete"
tar czf - "${FILES[@]}" | ssh "$HOST" "tar xzf - -C $DIR/site"
scp -q deploy/compose.yml deploy/nginx.conf "$HOST:$DIR/"

echo "→ 啟動容器"
ssh "$HOST" "cd $DIR && docker compose up -d && docker compose exec -T web nginx -s reload"
ssh "$HOST" "curl -fsS -o /dev/null -w 'http://127.0.0.1:8088 → %{http_code}\n' http://127.0.0.1:8088/"
