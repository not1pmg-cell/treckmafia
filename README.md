# TRECK MAFIYA — Mini App core

Independent Telegram Mini App based on the supplied Sherif 2 frontend. Riki is unchanged.

## Implemented
- FastAPI backend under `/treck-webapp/api/` (routes in `backend/features_*.py`). Telegram initData HMAC auth, admin = `ADMIN_IDS` + bot `admins` table, support operators, tournament managers.
- Balances, protections, VIP, hero and partner are read from **and written to** the live bot DB (`MAFIA_DB_PATH`) in short `BEGIN IMMEDIATE` transactions, so the bot and the Mini App show the same numbers. Everything else lives in the separate web DB (`TRECK_DB`).
- Profile, shop (bot's `shop_item_price`), protections on/off, daily reward, olmos⇄dollar exchange (bot's `rate_o2d`/`rate_d2o`), transfers, VIP (olmos or Stars), history, leaderboards, global stats, achievements, stats card.
- Galaxy / Taqdir / Bashorat (para market, random para, fate), Two hearts, Diamond city, global chat, support chat.
- Games: coin, dice, wheel, mines, guess, chests, roulette, duels and 1v1 chess / checkers / connect four / X-O. They use free 🎟 chips (5 000 start, +1 000 a day) that cannot be bought or exchanged.
- Hero: buy, upgrades, rename, photo, market, auctions (with anti-sniping).
- NFT market: real Telegram gifts and Telegram Premium bought with olmos; the bot pays them from its Stars balance (`sendGift`, `giftPremiumSubscription`). Admin sets prices in the Admin → NFT tab. Collectible resale/auctions stay empty (bots cannot hold them).
- Telegram Stars invoices (olmos, dollars, VIP, hero) are verified with `getStarTransactions` before crediting.
- Tournaments, holidays, birthday ads, groups (premium from group balance), full admin panel and analytics.

## Limits
- Group weapon/extra toggles are stored in the web DB; the current `mafia.py` does not read them yet.
- Invite links (`?startapp=pvp_…`) need the Mini App set as the bot's Main Mini App in BotFather.

## Update an existing VPS installation
```bash
cd ~/treckmafia && git pull && sudo bash update-vps.sh
```
The script backs up both databases, copies the new code, installs packages, lets the service write to the bot DB folder and restarts it (with automatic rollback if it does not start).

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
