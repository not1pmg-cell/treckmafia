"""News channel 2x: works with @name or t.me link, logs why the check failed,
and marks 2x players in the game summary.
    python3 patch-2x.py mafia.py mafia.py
Nothing is written if an expected piece of code is missing."""
import ast, sys
from pathlib import Path

src, dst = map(Path, sys.argv[1:3])
s = src.read_text(encoding='utf-8')
if '# 2x-v2' in s:
    print('Already patched.'); sys.exit(0)

OLD = '''async def check_2x_sub(bot: Bot, uid: int) -> bool:
    news_ch = await get_cfg("news_channel")
    if not news_ch:
        return False
    try:
        m = await bot.get_chat_member(news_ch, uid)
        return m.status in {"member", "administrator", "creator"}
    except Exception:
        return False
'''
NEW = '''async def check_2x_sub(bot: Bot, uid: int) -> bool:  # 2x-v2
    news_ch = (await get_cfg("news_channel") or "").strip()
    if not news_ch:
        return False
    if "t.me/" in news_ch:
        news_ch = "@" + news_ch.split("t.me/", 1)[1].split("/")[0].split("?")[0]
    elif not news_ch.startswith("@") and not news_ch.lstrip("-").isdigit():
        news_ch = "@" + news_ch
    try:
        m = await bot.get_chat_member(news_ch, uid)
        return m.status in {"member", "administrator", "creator"} or (m.status == "restricted" and getattr(m, "is_member", False))
    except Exception as e:
        logging.warning("2x tekshiruv xatosi (%s, user %s): %s — bot kanalda admin ekanini tekshiring", news_ch, uid, e)
        return False
'''
if s.count(OLD) != 1:
    sys.exit('❌ check_2x_sub not found. Nothing was changed.')
s = s.replace(OLD, NEW)

line = '''        line = f"{idx}. {format_user_link(uid, p['name'])} — {ROLES_DICT[p['role']][1]}"'''
if s.count(line) == 1:
    s = s.replace(line, line + ''' + (" · 📢 2x" if sub_2x == 2 else "")''')
ast.parse(s)
dst.write_text(s, encoding='utf-8')
print('✅ 2x patched')
