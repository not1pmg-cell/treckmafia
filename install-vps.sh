#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]] || { echo 'sudo bash install-vps.sh'; exit 1; }
SRC=$(cd -- "$(dirname -- "$0")" && pwd)
APP=/opt/treck-mafiya-web
SERVICE=mafiabot.service
PORT=8765
read -rp 'Mini App domain (e.g. app.example.com): ' DOMAIN
[[ "$DOMAIN" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,}$ ]] || { echo 'Invalid domain'; exit 1; }
read -rp 'Certificate email: ' EMAIL
[[ "$EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || exit 1
read -rsp 'New BotFather token: ' BOT_TOKEN; echo
[[ "$BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || { echo 'Invalid token format'; exit 1; }
read -rp 'Owner Telegram numeric ID: ' OWNER_ID
[[ "$OWNER_ID" =~ ^[0-9]+$ ]] || exit 1
read -rp 'Owner Telegram username (without @): ' OWNER_USER
OWNER_USER=${OWNER_USER#@}; [[ "$OWNER_USER" =~ ^[A-Za-z0-9_]+$ ]] || exit 1
BOTDIR=$(systemctl show "$SERVICE" -p WorkingDirectory --value)
[[ "$BOTDIR" = /* && -f "$BOTDIR/mafia.py" ]] || { echo 'Existing mafiabot.service working directory or mafia.py not found. No changes made.'; exit 1; }
EXEC=$(systemctl show "$SERVICE" -p ExecStart --value)
[[ "$EXEC" == *mafia.py* ]] || { echo 'Service does not directly run mafia.py; inspect manually.'; exit 1; }
read -rp "Existing database path [$BOTDIR/sherif_mafia.db]: " DB
DB=${DB:-$BOTDIR/sherif_mafia.db}
[[ "$DB" = /* && -f "$DB" && "$DB" != *$'\n'* && "$DB" != *'"'* && "$DB" != *'\'* ]] || { echo 'Existing database not found or path invalid. No reset performed.'; exit 1; }
DB_USER=$(stat -c '%U' "$DB")
[[ "$DB_USER" != root && "$DB_USER" != UNKNOWN ]] || { echo 'Original DB must have a non-root service owner; inspect manually.'; exit 1; }
runuser -u "$DB_USER" -- python3 - "$DB" <<'PY'
import sqlite3,sys
from pathlib import Path
with sqlite3.connect(Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True) as c:
    c.execute('SELECT user_id,dollar,olmos,total_games,wins,protections,toggles FROM users LIMIT 1')
PY
# Never replace an existing deployment or virtual host automatically.
[[ ! -e "$APP" && ! -e /etc/systemd/system/treck-mafiya-web.service && ! -e /etc/nginx/sites-available/treck-mafiya && ! -e /etc/nginx/sites-enabled/treck-mafiya && ! -e /etc/systemd/system/mafiabot.service.d/90-treck-miniapp.conf ]] || { echo 'Existing TRECK deployment detected; inspect before reinstall.'; exit 1; }
if command -v ss >/dev/null && ss -Hlt "sport = :$PORT" | grep -q .; then echo "Port $PORT is busy"; exit 1; fi
getent ahosts "$DOMAIN" >/dev/null || { echo 'DNS missing: point the domain to your VPS first.'; exit 1; }
if ! command -v certbot >/dev/null || ! command -v nginx >/dev/null || ! command -v curl >/dev/null; then
    apt-get update -o Acquire::Retries=3
    NEEDRESTART_MODE=l apt-get install -y python3-venv nginx certbot python3-certbot-nginx curl
fi
nginx -t
if nginx -T 2>&1 | grep -E '^[[:space:]]*server_name[[:space:]]' | grep -Fq "$DOMAIN"; then echo 'Domain already configured in nginx; refusing to overwrite.'; exit 1; fi
install -d -m 755 "$APP"
cp -a "$SRC"/index.html "$SRC"/css "$SRC"/js "$SRC"/images "$SRC"/backend "$SRC"/requirements.txt "$APP/"
chmod -R a+rX "$APP"
python3 -m venv "$APP/.venv"
"$APP/.venv/bin/pip" install -r "$APP/requirements.txt"
chmod -R a+rX "$APP/.venv"
install -d -m 700 /etc/treck-mafiya
printf 'BOT_TOKEN=%s\nADMIN_IDS=%s\nTRECK_DB=/var/lib/treck-mafiya/treck.sqlite3\nMAFIA_DB_PATH="%s"\n' "$BOT_TOKEN" "$OWNER_ID" "$DB" >/etc/treck-mafiya/web.env
cat >/etc/systemd/system/treck-mafiya-web.service <<EOF
[Unit]
Description=TRECK MAFIYA Mini App
After=network.target
[Service]
WorkingDirectory=$APP
EnvironmentFile=/etc/treck-mafiya/web.env
ExecStart=$APP/.venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port $PORT
User=$DB_USER
StateDirectory=treck-mafiya
# The Mini App writes purchases/transfers into the bot database (same file mafia.py uses).
ReadWritePaths=$(dirname "$DB")
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=read-only
Restart=on-failure
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now treck-mafiya-web
for i in {1..20}; do if curl -fsS "http://127.0.0.1:$PORT/healthz"; then break; fi; sleep 1; done
curl -fsS "http://127.0.0.1:$PORT/healthz" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["bot_db_linked"] and d["telegram_configured"]'
cat >/etc/nginx/sites-available/treck-mafiya <<EOF
server {
    listen 80;
    server_name $DOMAIN;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        client_max_body_size 1m;
    }
}
EOF
ln -s /etc/nginx/sites-available/treck-mafiya /etc/nginx/sites-enabled/treck-mafiya
nginx -t
systemctl enable --now nginx
systemctl reload nginx
certbot --nginx --non-interactive --agree-tos --email "$EMAIL" --redirect -d "$DOMAIN"
curl -fsS "https://$DOMAIN/healthz"
curl -fsS "https://$DOMAIN/treck-webapp/" >/dev/null
# Patch only the launch button on the existing live source, rather than replacing other bot logic.
python3 "$SRC/patch-bot.py" "$BOTDIR/mafia.py" "$BOTDIR/mafia.py.treck-new"
BACKUP="$BOTDIR/mafia.py.before-treck-$(date +%Y%m%d-%H%M%S)"
cp -a "$BOTDIR/mafia.py" "$BACKUP"
chmod 600 "$BACKUP"
# SQLite online backup: preserves committed data even when WAL is active.
python3 - "$DB" "$BACKUP.db" <<'PY'
import sqlite3,sys
with sqlite3.connect(sys.argv[1]) as src, sqlite3.connect(sys.argv[2]) as dst: src.backup(dst)
PY
chown --reference="$BOTDIR/mafia.py" "$BOTDIR/mafia.py.treck-new"
chmod --reference="$BOTDIR/mafia.py" "$BOTDIR/mafia.py.treck-new"
printf 'BOT_TOKEN=%s\nOWNER_ID=%s\nOWNER_USER=@%s\nMAFIA_DB_PATH="%s"\nMINI_APP_URL=https://%s/treck-webapp/\n' "$BOT_TOKEN" "$OWNER_ID" "$OWNER_USER" "$DB" "$DOMAIN" >/etc/treck-mafiya/bot.env
install -d -m 755 /etc/systemd/system/mafiabot.service.d
printf '[Service]\nEnvironmentFile=/etc/treck-mafiya/bot.env\n' >/etc/systemd/system/mafiabot.service.d/90-treck-miniapp.conf
mv "$BOTDIR/mafia.py.treck-new" "$BOTDIR/mafia.py"
systemctl daemon-reload
systemctl restart "$SERVICE"
sleep 3
systemctl is-active --quiet "$SERVICE"
echo "Mini App URL: https://$DOMAIN/treck-webapp/"
echo "Bot source and database backups: $BACKUP and $BACKUP.db"
echo 'Open /start in a private bot chat to test the cabinet. Unsupported API routes are still not implemented.'
