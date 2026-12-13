"""Olmos giveaway in the news channel (like Sherif Mafia).

    python3 patch-giveaway.py mafia.py mafia.py

Admin writes to the bot in private:   /olmos 77      (77 people get 1 💎 each)
                                       /olmos 50 2    (50 people get 2 💎 each)
The bot posts to the news channel: "Kanalimiz a'zolariga 77 ta 💎 sovg'a qilmoqdamiz!"
with a "💎 Olish" button. Only channel members can take it, once per person; the
post shows who took it and how many are left.  /olmos_stop stops the last one.
Nothing is written if an expected piece of code is missing.
"""
import ast
import sys
from pathlib import Path

src, dst = map(Path, sys.argv[1:3])
s = src.read_text(encoding='utf-8')
ANN_OLD = """    await call.answer(f"🎉 Tabriklaymiz! Siz {g['per_user']} ta 💎 yutib oldingiz!", show_alert=True)
    gw_schedule(call.bot, gid)
"""
ANN_NEW = """    await call.answer(f"🎉 Tabriklaymiz! Siz {g['per_user']} ta 💎 yutib oldingiz!", show_alert=True)
    try:  # gw-announce
        await call.bot.send_message(g["chat_id"], f"🎉 Kanalimiz a'zosi {format_user_link(uid, call.from_user.full_name)} {g['per_user']} ta 💎 yutib oldi!",
                                    reply_to_message_id=g["message_id"], disable_notification=True)
    except Exception as e:
        logging.warning("giveaway announce: %s", e)
    gw_schedule(call.bot, gid)
"""


def add_announce(text):
    if '# gw-announce' in text:
        return text
    if text.count(ANN_OLD) != 1:
        sys.exit('❌ giveaway claim handler not found. Nothing was changed.')
    return text.replace(ANN_OLD, ANN_NEW)


if 'giveaway_router' in s:
    s = add_announce(s)
    ast.parse(s)
    dst.write_text(s, encoding='utf-8')
    print('✅ Giveaway: announcement message added')
    sys.exit(0)

CODE = r'''
# ==========================================
# NEWS KANALDA OLMOS TARQATISH (/olmos)
# ==========================================
giveaway_router = Router()
GW_SHOW = 35          # postda ko'rsatiladigan ismlar soni
_gw_locks: dict = {}
_gw_edit_tasks: dict = {}


async def gw_init():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("CREATE TABLE IF NOT EXISTS giveaways (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, message_id INTEGER, "
                         "total INTEGER, per_user INTEGER, left_count INTEGER, active INTEGER DEFAULT 1, created TEXT)")
        await db.execute("CREATE TABLE IF NOT EXISTS giveaway_claims (gid INTEGER, user_id INTEGER, name TEXT, amount INTEGER, "
                         "ts REAL, PRIMARY KEY (gid, user_id))")
        await db.commit()


def gw_kb(gid: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="💎 Olish", callback_data=f"gw:{gid}")]])


async def gw_text(gid: int) -> str:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        g = await (await db.execute("SELECT * FROM giveaways WHERE id = ?", (gid,))).fetchone()
        rows = await (await db.execute("SELECT user_id, name, amount FROM giveaway_claims WHERE gid = ? ORDER BY ts", (gid,))).fetchall()
    people = g["total"]
    left = g["left_count"]
    head = (f"🎁 Kanalimiz a'zolariga <b>{people * g['per_user']} ta 💎</b> sovg'a qilmoqdamiz!\n"
            f"Qoldi: <b>{left * g['per_user']} ta 💎</b>")
    if not g["active"] or left <= 0:
        head = f"✅ <b>{people * g['per_user'] if left <= 0 else (people - left) * g['per_user']} ta 💎</b> tarqatildi. Sovg'a yakunlandi!"
    lines = [f"{i}) {format_user_link(r['user_id'], r['name'])} {r['amount']}💎" for i, r in enumerate(rows[:GW_SHOW], 1)]
    body = "\n\nOlganlar:\n" + "\n".join(lines) if lines else "\n\n<i>Birinchi bo'lib oling!</i>"
    more = f"\nva boshqa {len(rows) - GW_SHOW} ta kishi" if len(rows) > GW_SHOW else ""
    return head + body + more


async def gw_refresh(bot: Bot, gid: int, delay: float = 2.0):
    """Postni ko'p bosishda ham Telegram limitiga tushmasdan yangilaydi."""
    await asyncio.sleep(delay)
    _gw_edit_tasks.pop(gid, None)
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        g = await (await db.execute("SELECT * FROM giveaways WHERE id = ?", (gid,))).fetchone()
    if not g:
        return
    done = not g["active"] or g["left_count"] <= 0
    try:
        await bot.edit_message_text(await gw_text(gid), chat_id=g["chat_id"], message_id=g["message_id"],
                                    reply_markup=None if done else gw_kb(gid))
    except Exception as e:
        if "not modified" not in str(e):
            logging.warning("giveaway edit: %s", e)


def gw_schedule(bot: Bot, gid: int, delay: float = 2.0):
    if gid not in _gw_edit_tasks:
        _gw_edit_tasks[gid] = asyncio.create_task(gw_refresh(bot, gid, delay))


async def gw_is_admin(uid: int) -> bool:
    if uid == OWNER_ID:
        return True
    fn = globals().get("is_admin")
    try:
        return bool(fn and await fn(uid))
    except Exception:
        return False


def gw_channel(raw: str) -> str:
    ch = (raw or "").strip()
    if "t.me/" in ch:
        ch = "@" + ch.split("t.me/", 1)[1].split("/")[0].split("?")[0]
    elif ch and not ch.startswith("@") and not ch.lstrip("-").isdigit():
        ch = "@" + ch
    return ch


@giveaway_router.message(Command("olmos"), F.chat.type == "private")
async def cmd_giveaway(message: Message):
    if not await gw_is_admin(message.from_user.id):
        return
    parts = (message.text or "").split()
    if len(parts) < 2 or not parts[1].isdigit():
        return await message.answer("Foydalanish:\n<code>/olmos 77</code> — 77 kishiga 1 💎 dan\n"
                                    "<code>/olmos 50 2</code> — 50 kishiga 2 💎 dan\n<code>/olmos_stop</code> — oxirgisini to'xtatish")
    people = int(parts[1])
    per = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 1
    if not (1 <= people <= 10000 and 1 <= per <= 1000):
        return await message.answer("❌ Noto'g'ri son.")
    ch = gw_channel(await get_cfg("news_channel"))
    if not ch:
        return await message.answer("❌ News kanal ulanmagan (/admin → 📢 News kanal ulash).")
    await gw_init()
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("INSERT INTO giveaways (chat_id, message_id, total, per_user, left_count, created) VALUES (0, 0, ?, ?, ?, ?)",
                               (people, per, people, datetime.datetime.now().isoformat(timespec="seconds")))
        gid = cur.lastrowid
        await db.commit()
    try:
        post = await message.bot.send_message(ch, await gw_text(gid), reply_markup=gw_kb(gid))
    except Exception as e:
        async with aiosqlite.connect(DB_PATH) as db:
            await db.execute("DELETE FROM giveaways WHERE id = ?", (gid,))
            await db.commit()
        return await message.answer(f"❌ Kanalga yuborib bo'lmadi: {esc(str(e))}\nBot kanalda admin bo'lishi va post yoza olishi kerak.")
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE giveaways SET chat_id = ?, message_id = ? WHERE id = ?", (post.chat.id, post.message_id, gid))
        await db.commit()
    try:
        await message.bot.pin_chat_message(post.chat.id, post.message_id, disable_notification=True)
    except Exception:
        pass
    await message.answer(f"✅ {ch} kanaliga joylandi: {people} kishiga {per} 💎 dan (jami {people * per} 💎).")


@giveaway_router.message(Command("olmos_stop"), F.chat.type == "private")
async def cmd_giveaway_stop(message: Message):
    if not await gw_is_admin(message.from_user.id):
        return
    await gw_init()
    async with aiosqlite.connect(DB_PATH) as db:
        row = await (await db.execute("SELECT id FROM giveaways WHERE active = 1 ORDER BY id DESC LIMIT 1")).fetchone()
        if not row:
            return await message.answer("Faol sovg'a yo'q.")
        await db.execute("UPDATE giveaways SET active = 0 WHERE id = ?", (row[0],))
        await db.commit()
    gw_schedule(message.bot, row[0], 0)
    await message.answer("⏹ To'xtatildi.")


@giveaway_router.callback_query(F.data.startswith("gw:"))
async def cb_giveaway(call: CallbackQuery):
    gid = int(call.data.split(":")[1])
    uid = call.from_user.id
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        g = await (await db.execute("SELECT * FROM giveaways WHERE id = ?", (gid,))).fetchone()
        known = await (await db.execute("SELECT 1 FROM users WHERE user_id = ?", (uid,))).fetchone()
    if not g or not g["active"] or g["left_count"] <= 0:
        return await call.answer("😔 Sovg'alar tugadi!", show_alert=True)
    try:
        m = await call.bot.get_chat_member(g["chat_id"], uid)
        member = m.status in {"member", "administrator", "creator"} or (m.status == "restricted" and getattr(m, "is_member", False))
    except Exception:
        member = False
    if not member:
        return await call.answer("📢 Avval kanalga a'zo bo'ling, keyin «💎 Olish»ni bosing.", show_alert=True)
    if not known:
        me = await call.bot.get_me()
        return await call.answer(f"🤖 Avval @{me.username} botiga /start yozing, keyin qayta bosing.", show_alert=True)
    lock = _gw_locks.setdefault(gid, asyncio.Lock())
    async with lock:
        async with aiosqlite.connect(DB_PATH) as db:
            if await (await db.execute("SELECT 1 FROM giveaway_claims WHERE gid = ? AND user_id = ?", (gid, uid))).fetchone():
                return await call.answer("✅ Siz allaqachon oldingiz!", show_alert=True)
            cur = await db.execute("UPDATE giveaways SET left_count = left_count - 1 WHERE id = ? AND active = 1 AND left_count > 0", (gid,))
            if cur.rowcount != 1:
                return await call.answer("😔 Sovg'alar tugadi!", show_alert=True)
            await db.execute("INSERT INTO giveaway_claims (gid, user_id, name, amount, ts) VALUES (?, ?, ?, ?, ?)",
                             (gid, uid, call.from_user.full_name[:40], g["per_user"], time.time()))
            await db.execute("UPDATE users SET olmos = olmos + ? WHERE user_id = ?", (g["per_user"], uid))
            await db.commit()
    try:
        await add_tx(uid, f"Kanal sovg'asi +{g['per_user']} 💎")
    except Exception:
        pass
    await call.answer(f"🎉 Tabriklaymiz! Siz {g['per_user']} ta 💎 yutib oldingiz!", show_alert=True)
    gw_schedule(call.bot, gid)


'''

anchor = 'async def main():'
if s.count(anchor) != 1:
    sys.exit('❌ "async def main():" not found. Nothing was changed.')
s = s.replace(anchor, CODE + anchor)
inc = '    dp.include_router(admin_router)\n'
if s.count(inc) == 1:
    s = s.replace(inc, '    dp.include_router(giveaway_router)\n' + inc)
else:
    inc2 = '    dp.include_router(router)\n'
    if s.count(inc2) != 1:
        sys.exit('❌ include_router not found. Nothing was changed.')
    s = s.replace(inc2, '    dp.include_router(giveaway_router)\n' + inc2)
for name in ('aiosqlite', 'Router', 'InlineKeyboardButton', 'CallbackQuery', 'Command', 'datetime', 'OWNER_ID', 'add_tx', 'format_user_link', 'get_cfg', 'esc'):
    if name not in s.split(CODE)[0]:
        sys.exit(f'❌ {name} is missing in this mafia.py. Nothing was changed.')
s = add_announce(s)
ast.parse(s)
dst.write_text(s, encoding='utf-8')
print('✅ Giveaway added: /olmos 77')
