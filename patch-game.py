"""Makes the group game messages work like in Sherif Mafia.

    python3 patch-game.py mafia.py mafia.py.new

* night / day player list with roles by side ("Tinchlar - 5: ..., Mafiyalar - 2: ...")
  and "🌙 Tun tugashiga 45 soniya qoldi."
* night deaths: "Tunda 👨🏼 Tinch axoli X... vaxshiylarcha o'ldirildi. Aytishlaricha, unikiga 🤵🏻 Don kelgan."
* a player who does nothing for 2 rounds (no night action, no vote) dies:
  "Aholidan kimdir 🤵🏻 Don X o'limidan oldin: "Men o'yin paytida boshqa uxlamayma-a-a-an!" ..."
* "✅ Guruhga o'tish" button under the join message and the role message.

Every edit checks that the original text exists; if one is missing nothing is
written, so a different mafia.py is never half-patched.
"""
import ast
import sys
from pathlib import Path

src, dst = map(Path, sys.argv[1:3])
s = src.read_text(encoding='utf-8')
if 'def game_alive_block(' in s:
    print('Already patched.')
    if src != dst:
        dst.write_text(s, encoding='utf-8')
    sys.exit(0)


def rep(old, new):
    rep_any([(old, new)])


def rep_any(options, optional=False):
    """Apply the first (old, new) pair whose old text occurs exactly once."""
    global s
    for old, new in options:
        if s.count(old) == 1:
            s = s.replace(old, new)
            return
    if optional:
        return
    sys.exit(f'❌ Text not found:\n{options[0][0][:120]}\nNothing was changed.')


# 1. helpers
rep('''def format_user_link(uid: int, name: str) -> str:
    return f'<a href="tg://user?id={uid}">{esc(name)}</a>'
''', '''def format_user_link(uid: int, name: str) -> str:
    return f'<a href="tg://user?id={uid}">{esc(name)}</a>'


AFK_LIMIT = 2  # shuncha raund (tun harakati ham, ovoz ham yo'q) o'tkazib yuborgan o'yinchi o'ladi
SIDE_TITLES = (("town", "Tinchlar"), ("mafia", "Mafiyalar"), ("neutral", "Yakkalar"))


def game_alive_block(alive: list, footer: str) -> str:
    """1. Ism ... + rollar tomonlar bo'yicha (nomlarsiz) + Jami."""
    lines = [f"{i}. {format_user_link(u, p['name'])}" for i, (u, p) in enumerate(alive, 1)]
    parts = ["\\n".join(lines)]
    counts = Counter(p["role"] for _, p in alive)
    for side, title in SIDE_TITLES:
        roles = [r for r in ROLES if r[2] == side and counts.get(r[0])]
        if not roles:
            continue
        total = sum(counts[r[0]] for r in roles)
        items = ", ".join(f"{r[1]} - {counts[r[0]]}" if counts[r[0]] > 1 else r[1] for r in roles)
        parts.append(f"{title} - {total}:\\n{items}")
    parts.append(f"Jami: {len(alive)} ta o'yinchi")
    parts.append(footer)
    return "\\n\\n".join(parts)


async def game_group_kb(bot: Bot, cid: int):
    """'Guruhga o'tish' tugmasi (havola topilmasa None)."""
    g = active_games.get(cid) or {}
    link = g.get("group_link")
    if not link:
        try:
            ch = await bot.get_chat(cid)
            link = f"https://t.me/{ch.username}" if ch.username else (ch.invite_link or "")
            if not link:
                cfg = await get_group_settings(cid)
                link = cfg.get("invite_link") or ""
            if not link:
                link = (await bot.create_chat_invite_link(cid)).invite_link
        except Exception:
            link = ""
        if g is not None and link:
            g["group_link"] = link
    if not link:
        return None
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="✅ Guruhga o'tish", url=link)]])
''')

# 2. join message with "Guruhga o'tish"
rep('''        return await message.answer(f"{pe('e_join')} Siz <b>{esc(g['chat_title'])}</b> o'yiniga qo'shildingiz!")''',
    '''        return await message.answer(f"{pe('e_join')} Siz <b>{esc(g['chat_title'])}</b> o'yiniga muvaffaqiyatli qo'shildingiz!",
                                    reply_markup=await game_group_kb(message.bot, cid))''')

# 3. role message with "Guruhga o'tish"
rep('''    for uid, rk in zip(pids, pool):
        g["players"][uid]["role"] = rk
        try:
            await message.bot.send_message(uid, f"{pe('e_roles')} Sizning rolingiz: <b>{ROLES_DICT[rk][1]}</b>\\n\\n{ROLES_DICT[rk][4]}")''',
    '''    grp_kb = await game_group_kb(message.bot, cid)
    for uid, rk in zip(pids, pool):
        g["players"][uid]["role"] = rk
        g["players"][uid]["idle"] = 0
        try:
            await message.bot.send_message(uid, f"{pe('e_roles')} Sizning rolingiz: <b>{ROLES_DICT[rk][1]}</b>\\n\\n{ROLES_DICT[rk][4]}", reply_markup=grp_kb)''')

# 4. night list (GitHub version uses cfg timers, the server version fixed 30 s)
rep_any([
    ('''        await bot.send_message(cid, f"<b>Tirik o'yinchilar:</b>\\n\\n{alive_lines}\\n\\nTonggacha {pe('e_time')} <b>{cfg['night_sec']} sekund</b> qoldi", reply_markup=bot_kb)''',
     '''        await bot.send_message(cid, game_alive_block(alive, f"🌙 Tun tugashiga {cfg['night_sec']} soniya qoldi."), reply_markup=bot_kb)'''),
    ('''        await bot.send_message(cid, f"<b>Tirik o'yinchilar:</b>\\n\\n{alive_lines}\\n\\nTonggacha {pe('e_time')} <b>30 sekund</b> qoldi", reply_markup=bot_kb)''',
     '''        await bot.send_message(cid, game_alive_block(alive, "🌙 Tun tugashiga 30 soniya qoldi."), reply_markup=bot_kb)'''),
])

# 5. who killed whom
rep('''        healed, kills = set(), set()''', '''        healed, kills = set(), {}''')
rep_any([('''                if mode == "kill":
                    kills.add(tid)''', '''                if mode == "kill":
                    kills.setdefault(tid, "komissar")''')], optional=True)
rep('''            elif rk in {"don", "qotil", "yollanma", "robingud"}:
                kills.add(tid)''', '''            elif rk in {"don", "qotil", "yollanma", "robingud"}:
                kills.setdefault(tid, rk)''')
rep('''        events = []
        for vid in kills:
            if vid in healed:
                events.append(f"💉 Doktor {format_user_link(vid, g['players'][vid]['name'])} ni o'limdan saqlab qoldi!")
            elif await use_protection(vid, "shield"):
                events.append(f"🛡️ {format_user_link(vid, g['players'][vid]['name'])} ning himoyasi hayotini saqlab qoldi!")
            else:
                g["players"][vid]["alive"] = False
                events.append(f"💀 Tunda {format_user_link(vid, g['players'][vid]['name'])} ({ROLES_DICT[g['players'][vid]['role']][1]}) o'ldirildi!")

        if not events:
            events.append("<i>Ishonish qiyin! Lekin, bu tunda hech kim o'lmadi...</i>")

        await bot.send_photo(cid, photo=DAY_PHOTO_URL, caption=f"{pe('e_day')} <b>{g['night_num']}-kun boshlandi.</b>")
        await bot.send_message(cid, "\\n".join(events))
''', '''        events, deaths = [], []
        for vid, killer in kills.items():
            if vid not in g["players"]:
                continue
            if vid in healed:
                events.append(f"💉 Doktor {format_user_link(vid, g['players'][vid]['name'])} ni o'limdan saqlab qoldi!")
            elif await use_protection(vid, "shield"):
                events.append(f"🛡️ {format_user_link(vid, g['players'][vid]['name'])} ning himoyasi hayotini saqlab qoldi!")
            else:
                g["players"][vid]["alive"] = False
                deaths.append(f"Tunda {ROLES_DICT[g['players'][vid]['role']][1]} {format_user_link(vid, g['players'][vid]['name'])}...\\n"
                              f"vaxshiylarcha o'ldirildi. Aytishlaricha, unikiga {ROLES_DICT[killer][1]} kelgan.")

        await bot.send_photo(cid, photo=DAY_PHOTO_URL, caption=f"{pe('e_day')} <b>{g['night_num']}-kun boshlandi.</b>")
        if deaths:
            await bot.send_message(cid, "Tunda o'ldirilganlar:\\n\\n" + "\\n\\n".join(deaths))
        if events:
            await bot.send_message(cid, "\\n".join(events))
        if not deaths and not events:
            await bot.send_message(cid, "<i>Ishonish qiyin! Lekin, bu tunda hech kim o'lmadi...</i>")

        # Faol bo'lmaganlar (AFK): tunda harakat qilmagan va kunduzi ovoz bermagan
        for uid, p in list(g["players"].items()):
            if not p["alive"]:
                continue
            signals = []
            if ROLES_DICT[p["role"]][3]:
                signals.append(uid in g["actions"])
            if g["night_num"] > 1:
                signals.append(uid in g.get("votes", {}))
            if not signals:
                continue
            p["idle"] = 0 if any(signals) else p.get("idle", 0) + 1
            if p["idle"] >= AFK_LIMIT:
                p["alive"] = False
                await bot.send_message(cid, f"Aholidan kimdir {ROLES_DICT[p['role']][1]} {format_user_link(uid, p['name'])} o'limidan oldin:\\n"
                                            "\\"Men o'yin paytida boshqa uxlamayma-a-a-a-a-a-an!\\" - deb qichqirganini eshitgan.")
''')

# 6. day list
rep_any([
    ('''        await bot.send_message(cid, f"⚖️ <b>Ovoz berish vaqti! ({cfg['day_sec']} sekund)</b>", reply_markup=bot_kb)''',
     '''        await bot.send_message(cid, game_alive_block(alive_now, f"⚖️ Ovoz berishga {cfg['day_sec']} soniya qoldi."), reply_markup=bot_kb)'''),
    ('''        await bot.send_message(cid, f"<b>Tirik o'yinchilar:</b>\\n\\n{alive_day_lines}\\n\\n{pe('e_day')} Kunduzgi munozara uchun <b>30 sekund</b> berildi.")''',
     '''        await bot.send_message(cid, game_alive_block(alive_now, f"{pe('e_day')} Kunduzgi munozara uchun 30 soniya berildi."))'''),
])

ast.parse(s)
dst.write_text(s, encoding='utf-8')
print(f'✅ Patched -> {dst}')
