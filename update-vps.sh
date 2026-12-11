#!/usr/bin/env bash
# Update an existing TRECK MAFIYA Mini App installation (made by install-vps.sh)
# to this version. The bot (mafiabot.service) and its database are not changed.
set -Eeuo pipefail
[[ $EUID == 0 ]] || { echo 'sudo bash update-vps.sh'; exit 1; }
SRC=$(cd -- "$(dirname -- "$0")" && pwd)
APP=/opt/treck-mafiya-web
ENVF=/etc/treck-mafiya/web.env
[[ -d "$APP" && -f "$ENVF" ]] || { echo 'No existing install found. Use install-vps.sh first.'; exit 1; }
DB=$(sed -n 's/^MAFIA_DB_PATH="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' "$ENVF")
[[ "$DB" = /* && -f "$DB" ]] || { echo "Bot database not found: $DB"; exit 1; }
BACKUP="$DB.before-miniapp-$(date +%Y%m%d-%H%M%S)"
python3 - "$DB" "$BACKUP" <<'PY'
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as src, sqlite3.connect(sys.argv[2]) as dst: src.backup(dst)
PY
chown --reference="$DB" "$BACKUP"; chmod 600 "$BACKUP"
cp -a "$APP" "$APP.prev-$(date +%Y%m%d-%H%M%S)"
rm -rf "$APP/css" "$APP/js" "$APP/images" "$APP/backend"
cp -a "$SRC"/index.html "$SRC"/css "$SRC"/js "$SRC"/images "$SRC"/backend "$SRC"/requirements.txt "$APP/"
chmod -R a+rX "$APP"
"$APP/.venv/bin/pip" install -q -r "$APP/requirements.txt"
install -d -m 755 /etc/systemd/system/treck-mafiya-web.service.d
printf '[Service]\nReadWritePaths=%s\n' "$(dirname "$DB")" >/etc/systemd/system/treck-mafiya-web.service.d/10-bot-db-write.conf
systemctl daemon-reload
systemctl restart treck-mafiya-web
sleep 2
curl -fsS http://127.0.0.1:8765/healthz && echo
echo "Done. Bot DB backup: $BACKUP"
