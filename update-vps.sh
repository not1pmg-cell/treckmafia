#!/usr/bin/env bash
# Updates an existing TRECK MAFIYA Mini App installation (made by install-vps.sh)
# with the code in this folder. Usage:   cd ~/treckmafia && git pull && sudo bash update-vps.sh
set -Eeuo pipefail
umask 022
[[ $EUID == 0 ]] || { echo 'Run with sudo: sudo bash update-vps.sh'; exit 1; }
SRC=$(cd -- "$(dirname -- "$0")" && pwd)
APP=/opt/treck-mafiya-web
UNIT=treck-mafiya-web.service
ENVF=/etc/treck-mafiya/web.env
[[ -d "$APP" && -f "$ENVF" ]] || { echo "No installation in $APP — run install-vps.sh first."; exit 1; }

BOT_DB=$(sed -n 's/^MAFIA_DB_PATH="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' "$ENVF" | tail -1)
WEB_DB=$(sed -n 's/^TRECK_DB=//p' "$ENVF" | tail -1)
[[ -n "$BOT_DB" && -f "$BOT_DB" ]] || { echo "Bot database not found: $BOT_DB"; exit 1; }
STAMP=$(date +%Y%m%d-%H%M%S)

echo '1/5 Backups (SQLite online backup)…'
python3 - "$BOT_DB" "$BOT_DB.before-miniapp-$STAMP" "${WEB_DB:-}" <<'PY'
import sqlite3, sys, os
def backup(src, dst):
    s, d = sqlite3.connect(src), sqlite3.connect(dst)
    with d: s.backup(d)
    s.close(); d.close(); os.chmod(dst, 0o600)
backup(sys.argv[1], sys.argv[2])
if sys.argv[3] and os.path.exists(sys.argv[3]):
    backup(sys.argv[3], sys.argv[3] + '.bak')
PY
chown --reference="$BOT_DB" "$BOT_DB.before-miniapp-$STAMP"

echo '2/5 Copying files…'
cp -a "$APP" "$APP.prev-$STAMP"
rm -rf "$APP/backend" "$APP/js" "$APP/css" "$APP/images"
cp -a "$SRC"/index.html "$SRC"/css "$SRC"/js "$SRC"/images "$SRC"/backend "$SRC"/requirements.txt "$APP/"
chmod -R a+rX "$APP"

echo '3/5 Python packages…'
"$APP/.venv/bin/pip" install -q -r "$APP/requirements.txt"

echo '4/5 Service settings…'
# The Mini App now writes balances to the bot database, so its folder must be writable for the service.
install -d -m 755 /etc/systemd/system/$UNIT.d
printf '[Service]\nReadWritePaths=%s\n' "$(dirname "$BOT_DB")" > /etc/systemd/system/$UNIT.d/50-bot-db-write.conf
if [[ -f /etc/nginx/sites-available/treck-mafiya ]] && grep -q 'client_max_body_size 1m' /etc/nginx/sites-available/treck-mafiya; then
    sed -i 's/client_max_body_size 1m;/client_max_body_size 10m;/' /etc/nginx/sites-available/treck-mafiya
    nginx -t && systemctl reload nginx
fi
systemctl daemon-reload

echo '5/5 Restart…'
systemctl restart $UNIT
sleep 3
if systemctl is-active --quiet $UNIT && curl -fsS http://127.0.0.1:8765/healthz >/dev/null; then
    echo "✅ Done. Previous version kept in $APP.prev-$STAMP, bot DB backup: $BOT_DB.before-miniapp-$STAMP"
else
    echo '❌ Service did not start — rolling back.'
    journalctl -u $UNIT -n 30 --no-pager || true
    rm -rf "$APP" && mv "$APP.prev-$STAMP" "$APP"
    rm -f /etc/systemd/system/$UNIT.d/50-bot-db-write.conf
    systemctl daemon-reload && systemctl restart $UNIT
    exit 1
fi
