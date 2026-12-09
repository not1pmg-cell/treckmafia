# TRECK MAFIYA — Mini App core

Independent Telegram Mini App based on the supplied Sherif 2 frontend. Riki is unchanged.

## Implemented
- Python / FastAPI HTTP API under `/treck-webapp/api/`; SQLite schema and automatic initialization (WAL).
- Telegram WebApp initData HMAC authentication, timestamp validation, server-side admin allowlist.
- Persistent Telegram user profiles and activity counts; private text support messages, admin replies, unread counts and deletion.
- Frontend assets hosted at `/treck-webapp/`, default avatar, health check, version endpoint, extracted Uzbek HTML labels (not a complete translation dictionary).

## Not implemented
This is a core integration, not a complete replacement for the original Sherif server. Mafia game engine, groups, tournaments, economy, rankings, payments, VIP, NFT market, public chat, image upload, full translations and Telegram bot update handling are not implemented. Some read-only endpoints return empty states where no data exists. Unimplemented operations return HTTP 501, and the UI still contains original menus. No payments can be processed. Full browser/Telegram testing and security review remain necessary before public release.

## Run on Ubuntu
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
nano .env
./run.sh
```
Set `BOT_TOKEN` to the token of your own TRECK MAFIYA bot and `ADMIN_IDS` to comma-separated numeric Telegram user IDs. Never commit the .env or share the token. The database is created at `data/treck.sqlite3` on startup. The application binds to localhost port 8000. Set up an HTTPS reverse proxy to this port; configure the existing bot's Mini App URL in BotFather as `https://YOUR-DOMAIN/treck-webapp/`. Do not use GitHub Pages for the Python backend. Telegram bot message/update processing is separate and not included.

## GitHub
Create a private, empty repository named `treckmafia` at https://github.com/new. Do not initialize it with a README. From this folder run:
```bash
git init -b main
git add .
git commit -m "Initialize TRECK MAFIYA frontend and core backend"
git remote add origin https://github.com/not1pmg-cell/treckmafia.git
git push -u origin main
```
If using GitHub CLI, authenticate using `gh auth login`, then create and push with `gh repo create treckmafia --private --source=. --remote=origin --push` instead of manually creating the repository and adding a remote.

## Tests
```bash
pip install httpx
python -m unittest discover -s tests -v
node --check js/index.js
```
The integration test uses a temporary database and synthetic signed Telegram data. No actual bot token is included. Tests cover signature failures, expired credentials, admin restrictions, persistence, support isolation, admin reply, and unimplemented operations.
