"""Olmos konkurs (random winner) in the news channel.

    python3 patch-konkurs.py mafia.py mafia.py

Admin in private:  /konkurs 50 60   -> 50 💎 prize, draw in 60 minutes
                   /konkurs_stop    -> draw the last konkurs now
Channel members press "🎟 Qatnashish"; at the end one random participant gets
the prize:  "🎉 50 ta 💎 sovg'a yakunlandi! G'olib: X  👥 Ishtirokchilar: N"
and "🎉 Kanalimiz a'zosi X 50 ta 💎 yutib oldi!".
Survives bot restarts (the draw time is stored in the DB).
"""
import ast
import sys
from pathlib import Path

src, dst = map(Path, sys.argv[1:3])
s = src.read_text(encoding='utf-8')
if 'konkurs_router' in s:
    print('Already patched.')
    sys.exit(0)

CODE = r'''
# ==========================================
# NEWS KANALDA OLMOS KONKURSI (/konkurs) — tasodifiy g'olib
# ==========================================
konkurs_router = Router()
_kk_lock = asyncio.Lock()
_kk_loop_started = False


async def kk_init():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("CREATE TABLE IF NOT EXISTS konkurs (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, message_id INTEGER, "
                         "prize INTEGER, ends_at REAL, active INTEGER DEFAULT 1, winner_id INTEGER, winner_name TEXT)")
        await db.execute("CREATE TABLE IF NOT EXISTS konkurs_users (kid INTEGER, user_id INTEGER, name TEXT, PRIMARY KEY (kid, user_id))")
        await db.commit()


def kk_channel(raw: str) -> str:
    ch = (raw or "").strip()
    if "t.me/" in ch:
        ch = "@" + ch.split("t.me/", 1)[1].split("/")[0].split("?")[0]
    elif ch and not ch.startswith("@") and not ch.lstrip("-").isdigit():
        ch = "@" + ch
    return ch


async def kk_is_admin(uid: int) -> bool:
    if uid == OWNER_ID:
        return True
    fn = globals().get("is_admin")
    try:
        return bool(fn and await fn(uid))
    except Exception:
        return False


def kk_kb(kid: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="🎟 Qatnashish", callback_data=f"kk:{kid}")]])


async def kk_count(db, kid: int) -> int:
    return (await (await db.execute("SELECT COUNT(*) FROM konkurs_users WHERE kid = ?", (kid,))).fetchone())[0]


def kk_open_text(prize: int, ends_at: float, n: int) -> str:
    end = datetime.datetime.fromtimestamp(ends_at, datetime.timezone(datetime.timedelta(hours=5))).strftime("%H:%M")
    return (f"🎁 Kanalimiz a'zolari uchun <b>{prize} ta 💎</b> konkurs!\n\n"
            f"Qatnashish uchun «🎟 Qatnashish» tugmasini bosing — g'olib tasodifiy tanlanadi.\n\n"
            f"⏳ Yakun: <b>{end}</b> (Toshkent vaqti)\n👥 Ishtirokchilar: <b>{n}</b>")


async def kk_draw(bot: Bot, kid: int):
    """Tasodifiy g'olibni tanlaydi, olmosni beradi va postni yakunlaydi (bir marta)."""
    async with _kk_lock:
        async with aiosqlite.connect(DB_PATH) as db:
            db.row_factory = aiosqlite.Row
            k = await (await db.execute("SELECT * FROM konkurs WHERE id = ? AND active = 1", (kid,))).fetchone()
            if not k:
                return
            rows = await (await db.execute("SELECT user_id, name FROM konkurs_users WHERE kid = ?", (kid,))).fetchall()
            players = list(rows)
            random.shuffle(players)
            winner = None
            for p in players:   # g'olib hali ham kanal a'zosi bo'lishi kerak
                try:
                    m = await bot.get_chat_member(k["chat_id"], p["user_id"])
                    if m.status in {"member", "administrator", "creator"} or (m.status == "restricted" and getattr(m, "is_member", False)):
                        winner = p
                        break
                except Exception:
                    continue
            await db.execute("UPDATE konkurs SET active = 0, winner_id = ?, winner_name = ? WHERE id = ?",
                             (winner["user_id"] if winner else None, winner["name"] if winner else None, kid))
            if winner:
                await db.execute("UPDATE users SET olmos = olmos + ? WHERE user_id = ?", (k["prize"], winner["user_id"]))
            await db.commit()
    if winner:
        w_link = format_user_link(winner["user_id"], winner["name"])
        text = f"🎉 <b>{k['prize']} ta 💎</b> sovg'a yakunlandi!\n\nG'olib: {w_link}\n👥 Ishtirokchilar: <b>{len(rows)}</b>"
        try:
            await add_tx(winner["user_id"], f"Konkurs g'olibi +{k['prize']} 💎")
        except Exception:
            pass
    else:
        text = f"🎁 <b>{k['prize']} ta 💎</b> konkurs yakunlandi.\n\nIshtirokchi bo'lmadi — g'olib yo'q."
    try:
        await bot.edit_message_text(text, chat_id=k["chat_id"], message_id=k["message_id"], reply_markup=None)
    except Exception as e:
        logging.warning("konkurs edit: %s", e)
    if winner:
        try:
            await bot.send_message(k["chat_id"], f"🎉 Kanalimiz a'zosi {w_link} {k['prize']} ta 💎 yutib oldi!", reply_to_message_id=k["message_id"])
        except Exception as e:
            logging.warning("konkurs announce: %s", e)
        try:
            await bot.send_message(winner["user_id"], f"🎉 Tabriklaymiz! Siz konkursda <b>{k['prize']} ta 💎</b> yutib oldingiz!")
        except Exception:
            pass


async def kk_loop(bot: Bot):
    await kk_init()
    while True:
        try:
            async with aiosqlite.connect(DB_PATH) as db:
                due = await (await db.execute("SELECT id FROM konkurs WHERE active = 1 AND ends_at <= ?", (time.time(),))).fetchall()
            for (kid,) in due:
                await kk_draw(bot, kid)
        except Exception as e:
            logging.warning("konkurs loop: %s", e)
        await asyncio.sleep(15)


def kk_start_loop(bot: Bot):
    global _kk_loop_started
    if not _kk_loop_started:
        _kk_loop_started = True
        asyncio.create_task(kk_loop(bot))


async def kk_on_startup(bot: Bot):
    kk_start_loop(bot)


@konkurs_router.message(Command("konkurs"), F.chat.type == "private")
async def cmd_konkurs(message: Message):
    if not await kk_is_admin(message.from_user.id):
        return
    parts = (message.text or "").split()
    if len(parts) < 3 or not parts[1].isdigit() or not parts[2].isdigit():
        return await message.answer("Foydalanish:\n<code>/konkurs 50 60</code> — 50 💎, 60 daqiqadan keyin tasodifiy g'olib\n"
                                    "<code>/konkurs_stop</code> — oxirgi konkursni hozir yakunlash")
    prize, minutes = int(parts[1]), int(parts[2])
    if not (1 <= prize <= 100000 and 1 <= minutes <= 10080):
        return await message.answer("❌ Noto'g'ri son (daqiqa: 1 — 10080).")
    ch = kk_channel(await get_cfg("news_channel"))
    if not ch:
        return await message.answer("❌ News kanal ulanmagan (/admin → 📢 News kanal ulash).")
    await kk_init()
    ends_at = time.time() + minutes * 60
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("INSERT INTO konkurs (chat_id, message_id, prize, ends_at) VALUES (0, 0, ?, ?)", (prize, ends_at))
        kid = cur.lastrowid
        await db.commit()
    try:
        post = await message.bot.send_message(ch, kk_open_text(prize, ends_at, 0), reply_markup=kk_kb(kid))
    except Exception as e:
        async with aiosqlite.connect(DB_PATH) as db:
            await db.execute("DELETE FROM konkurs WHERE id = ?", (kid,))
            await db.commit()
        return await message.answer(f"❌ Kanalga yuborib bo'lmadi: {esc(str(e))}")
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE konkurs SET chat_id = ?, message_id = ? WHERE id = ?", (post.chat.id, post.message_id, kid))
        await db.commit()
    try:
        await message.bot.pin_chat_message(post.chat.id, post.message_id, disable_notification=True)
    except Exception:
        pass
    kk_start_loop(message.bot)
    await message.answer(f"✅ Konkurs {ch} kanalida boshlandi: {prize} 💎, {minutes} daqiqa.")


@konkurs_router.message(Command("konkurs_stop"), F.chat.type == "private")
async def cmd_konkurs_stop(message: Message):
    if not await kk_is_admin(message.from_user.id):
        return
    await kk_init()
    async with aiosqlite.connect(DB_PATH) as db:
        row = await (await db.execute("SELECT id FROM konkurs WHERE active = 1 ORDER BY id DESC LIMIT 1")).fetchone()
    if not row:
        return await message.answer("Faol konkurs yo'q.")
    await kk_draw(message.bot, row[0])
    await message.answer("✅ Konkurs yakunlandi.")


@konkurs_router.callback_query(F.data.startswith("kk:"))
async def cb_konkurs(call: CallbackQuery):
    kid = int(call.data.split(":")[1])
    uid = call.from_user.id
    kk_start_loop(call.bot)
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        k = await (await db.execute("SELECT * FROM konkurs WHERE id = ?", (kid,))).fetchone()
        known = await (await db.execute("SELECT 1 FROM users WHERE user_id = ?", (uid,))).fetchone()
    if not k or not k["active"] or k["ends_at"] <= time.time():
        return await call.answer("⌛ Konkurs yakunlangan!", show_alert=True)
    try:
        m = await call.bot.get_chat_member(k["chat_id"], uid)
        member = m.status in {"member", "administrator", "creator"} or (m.status == "restricted" and getattr(m, "is_member", False))
    except Exception:
        member = False
    if not member:
        return await call.answer("📢 Avval kanalga a'zo bo'ling, keyin «🎟 Qatnashish»ni bosing.", show_alert=True)
    if not known:
        me = await call.bot.get_me()
        return await call.answer(f"🤖 Avval @{me.username} botiga /start yozing, keyin qayta bosing.", show_alert=True)
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("INSERT OR IGNORE INTO konkurs_users (kid, user_id, name) VALUES (?, ?, ?)", (kid, uid, call.from_user.full_name[:40]))
        await db.commit()
        n = await kk_count(db, kid)
    if cur.rowcount != 1:
        return await call.answer(f"✅ Siz allaqachon qatnashyapsiz! 👥 {n} kishi", show_alert=True)
    await call.answer(f"🎟 Siz konkursda qatnashyapsiz! Omad! 👥 {n} kishi", show_alert=True)
    try:
        await call.message.edit_text(kk_open_text(k["prize"], k["ends_at"], n), reply_markup=kk_kb(kid))
    except Exception:
        pass


'''

anchor = 'async def main():'
if s.count(anchor) != 1:
    sys.exit('❌ "async def main():" not found. Nothing was changed.')
s = s.replace(anchor, CODE + anchor)
inc = '    dp.include_router(admin_router)\n'
if s.count(inc) != 1:
    inc = '    dp.include_router(router)\n'
    if s.count(inc) != 1:
        sys.exit('❌ include_router not found. Nothing was changed.')
s = s.replace(inc, '    dp.include_router(konkurs_router)\n    dp.startup.register(kk_on_startup)\n' + inc)
before = s.split(CODE)[0]
for name in ('aiosqlite', 'Router', 'InlineKeyboardButton', 'CallbackQuery', 'Command', 'datetime', 'random', 'OWNER_ID', 'add_tx', 'format_user_link', 'get_cfg', 'esc'):
    if name not in before:
        sys.exit(f'❌ {name} is missing in this mafia.py. Nothing was changed.')
ast.parse(s)
dst.write_text(s, encoding='utf-8')
print('✅ Konkurs added: /konkurs 50 60')
