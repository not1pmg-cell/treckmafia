# TRECK MAFIYA — Mini App

Telegram Mini App for the TRECK MAFIYA bot (`mafia.py`). The Mini App reads and writes the
same database as the bot (`MAFIA_DB_PATH`, usually `sherif_mafia.db`), so balances,
protections, hero and partner are always identical in the bot and in the app.

## Ishlaydigan bo‘limlar
| Bo‘lim | Nima qiladi |
|---|---|
| Bosh sahifa | Balans, statistika, buyumlar |
| Reyting | G‘alabalar / o‘yinlar bo‘yicha top-50 |
| Do‘kon | Himoyalarni olmosga sotib olish (narx: botdagi `shop_item_price`) |
| Ayirboshlash | 💎 ↔ 💵, kurslar botdagi `rate_o2d` / `rate_d2o` |
| Olmos (Stars) | 10 💎 = 25 ⭐, 50 💎 = 100 ⭐ — botdagi bilan bir xil; to‘lovni bot (`ok_pay`) qabul qiladi |
| Himoyalar | ON/OFF (botdagi `togp:` bilan bir xil) |
| Geroy | Sotib olish, zaryad, himoya, +1000 ball, nom o‘zgartirish (botdagi narxlar) |
| O‘tkazma | Username / ID / paraga 💵, 💎 yoki 1 ta buyum (komissiyasiz, /money va /give kabi) |
| Para | Juftni ko‘rish, ajrashish, paraga o‘tkazma |
| Tarix | Botdagi oxirgi 15 ta amal |
| Yordam | Admin bilan chat |
| O‘yinlar | Bepul X-O (botga qarshi, balans o‘zgarmaydi) |
| Admin | Statistika, foydalanuvchi qidirish, balans/buyum qo‘shish-ayirish, bloklash |

Botda yo‘q funksiyalar (NFT bozor, galaktika, kazino o‘yinlari, VIP sotuvi, reklama/bayram/turnir,
global chat) `js/treck-scope.js` orqali yashirilgan. Ular serverga ulanganda shu fayldan olib tashlang.

## Serverni yangilash (oldin `install-vps.sh` bilan o‘rnatilgan bo‘lsa)
```bash
cd treckmafia && git pull
sudo bash update-vps.sh
```
Skript bot bazasidan zaxira nusxa oladi, yangi fayllarni `/opt/treck-mafiya-web` ga ko‘chiradi,
Mini App xizmatiga bot bazasiga yozish ruxsatini beradi va qayta ishga tushiradi. Bot o‘zi to‘xtatilmaydi.

Birinchi o‘rnatish: `sudo bash install-vps.sh` (domen, BotFather token, owner ID so‘raydi).

## Lokal ishga tushirish
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # BOT_TOKEN, ADMIN_IDS, MAFIA_DB_PATH ni to‘ldiring
./run.sh
```
`.env` ni hech qachon commit qilmang.

## Testlar
```bash
pip install httpx
python -m unittest discover -s tests -v
node --check js/index.js
```
