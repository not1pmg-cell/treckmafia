import asyncio
import datetime
import html
import json
import logging
import os
from urllib.parse import urlsplit
import random
import sqlite3
import time
from collections import Counter

import aiosqlite
from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.exceptions import TelegramRetryAfter
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import (
    BotCommand,
    BotCommandScopeAllGroupChats,
    BotCommandScopeAllPrivateChats,
    CallbackQuery,
    ChatMemberUpdated,
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    LabeledPrice,
    Message,
    PreCheckoutQuery,
    WebAppInfo,
)

BOT_TOKEN = os.environ["BOT_TOKEN"]
OWNER_ID = int(os.environ["OWNER_ID"])
OWNER_USER = os.environ["OWNER_USER"]
# Keep the existing database name; do not reset existing users.
DB_PATH = os.environ.get("MAFIA_DB_PATH", "sherif_mafia.db")
MINI_APP_URL = os.environ.get("MINI_APP_URL", "").strip()
if MINI_APP_URL:
    parsed = urlsplit(MINI_APP_URL)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("MINI_APP_URL must be a public HTTPS URL")


NIGHT_PHOTO_URL = "https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=1200&q=85"
DAY_PHOTO_URL = "https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=1200&q=85"

logging.basicConfig(level=logging.INFO)

DEFAULT_EMOJIS = {
    "e_pro": ("4990327912881194332", "💎"),
    "e_coin": ("4965219701572503640", "💵"),
    "e_user": ("5947004149756339523", "👤"),
    "e_win": ("5424767999515040992", "🏆"),
    "e_game": ("5305567014780150428", "🎮"),
    "e_roles": ("5339558412457882029", "🎭"),
    "e_join": ("5123248930124989216", "🎉"),
    "e_time": ("5319272710688226013", "⏳"),
    "e_night": ("5436296696759859723", "🌙"),
    "e_day": ("5436356474114685168", "☀️"),
    "e_cfg": ("5436246909498963755", "⚙️"),
    "b_cabinet": ("5947004149756339523", "🌐"),
    "b_add": ("5305789962237518029", "➕"),
    "b_shop": ("4965219701572503640", "🛒"),
    "b_join": ("5123248930124989216", "🎮"),
}

EMOJI_LABELS = {
    "e_pro": "💎 Olmos (Matn)", "e_coin": "💵 Dollar (Matn)", "e_user": "👤 Profil (Matn)",
    "e_win": "🏆 G'alaba (Matn)", "e_game": "🎮 O'yin (Matn)", "e_roles": "🎭 Rollar (Matn)",
    "e_join": "🎉 Qo'shilish (Matn)", "e_time": "⏳ Vaqt (Matn)", "e_night": "🌙 Tun (Matn)",
    "e_day": "☀️ Kun (Matn)", "e_cfg": "⚙️ Sozlama (Matn)",
    "b_cabinet": "🔘 Tugma: Kabinet", "b_add": "🔘 Tugma: Guruhga qo'shish",
    "b_shop": "🔘 Tugma: Do'kon", "b_join": "🔘 Tugma: Qo'shilish",
}

EMOJI_CACHE: dict[str, tuple[str, str]] = dict(DEFAULT_EMOJIS)
BTN_EMOJI_ENABLED = False

def pe(key: str) -> str:
    cid, fb = EMOJI_CACHE.get(key, ("", "•"))
    return f'<tg-emoji emoji-id="{cid}">{fb}</tg-emoji>' if cid else fb

def btn(text: str, callback_data: str = None, url: str = None, style: str = None, icon_key: str = None) -> InlineKeyboardButton:
    kw = {"text": text}
    if callback_data:
        kw["callback_data"] = callback_data
    if url:
        kw["url"] = url
    if style:
        kw["style"] = style
    if icon_key and BTN_EMOJI_ENABLED:
        cid, _ = EMOJI_CACHE.get(icon_key, ("", ""))
        if cid:
            kw["icon_custom_emoji_id"] = cid
    try:
        return InlineKeyboardButton(**kw)
    except TypeError:
        kw.pop("icon_custom_emoji_id", None)
        try:
            return InlineKeyboardButton(**kw)
        except TypeError:
            kw.pop("style", None)
            return InlineKeyboardButton(**kw)

def esc(s) -> str:
    return html.escape(str(s))

def today_str() -> str:
    return datetime.date.today().isoformat()

ROLES = [
    ("don", "🤵🏻 Don", "mafia", True, "Bu tunda kim o'lishini siz xal qilasiz. Siz (Mafialar sardori)siz."),
    ("mafia", "🤵🏼 Mafia", "mafia", True, "Siz Mafiasiz, Donga bo'ysunasiz va sizga qarshilik qilganlarni o'ldirasiz."),
    ("komissar", "🕵🏼 Komissar katani", "town", True, "Shaharning asosiy ximoyachisi va mafia kushandasi."),
    ("doktor", "👨🏼‍⚕ Doktor", "town", True, "Tunda kimnidir qutqarib qolishingiz mumkin."),
    ("serjant", "👮🏼 Serjant", "town", False, "Komissar o'lsa uning o'rnini siz egallaysiz."),
    ("janob", "🎖 Janob", "town", False, "Kunduzgi ovoz berishda ovozingiz ikkitaga teng bo'ladi."),
    ("tinch", "👨🏼 Tinch axoli", "town", False, "Mafiani topish va ovoz berish jarayonida ularni osish."),
    ("daydi", "🧙‍♂️ Daydi", "town", True, "Qotillikning guvoxi bo'lishingiz mumkin."),
    ("kezuvchi", "💃 Kezuvchi", "town", True, "Mehmonga borgan odamingizga uyqu dori berasiz."),
    ("advokat", "👨🏼‍💼 Advokat", "mafia", True, "Mafiani Komissar tekshiruvidan himoya qilasiz."),
    ("suidsid", "🤦🏼 Suidsid", "neutral", False, "Seni osib o'ldirishsa sen yutasan!"),
    ("omadli", "🤞🏼 Omadli", "town", False, "Hayotiga suiqasd bo'lsa omon qolishi mumkin."),
    ("bori", "🐺 Bo'ri", "neutral", False, "Mafiya o'ldirsa mafiya, Komissar o'ldirsa serjant bo'lasiz."),
    ("qotil", "🔪 Qotil", "neutral", True, "Shaxardagi xamma o'lishi kerak, sizdan tashqari."),
    ("yollanma", "🥷 Yollanma qotil", "mafia", True, "Har tun kimnidir yashirincha ovlaydi."),
    ("afsungar", "💣 Afsungar", "town", False, "Tunda o'ldirilsangiz, seni o'ldirgan ham o'ladi."),
    ("aferist", "🤹🏻 Aferist", "mafia", True, "Bir kunlik ovoz berish uchun o'z ismini aldab qo'yadi."),
    ("sehrgar", "🧙‍ Sehrgar", "neutral", False, "Oxirigacha omon qolsangiz yutasiz."),
    ("gazabkor", "🧟 G'azabkor", "neutral", True, "Kamida 3 kishini tanlasangiz g'alaba qozonasiz."),
    ("jurnalist", "👩🏼‍💻 Jurnalist", "mafia", True, "Intervyu olishga borib kelganlarni mafialarga xabar beradi."),
    ("sotqin", "🤓 Sotqin", "town", True, "Don/mafia/qotilni shaxsingizni ochiqlamasdan sota olasiz."),
    ("joker", "🤡 Joker", "neutral", True, "4 ta karta yuborasiz, o'lim kartasini tanlasa siz yutasiz!"),
    ("admiral", "🧑🏻‍✈️ Admiral", "town", False, "Komissar va serjant o'lsa Komissar roliga o'tasiz."),
    ("kimyogar", "👨‍🔬 Kimyogar", "neutral", True, "Hohlasangiz davolaysiz, hohlasangiz o'ldirasiz."),
    ("minior", "☠️ Minior", "neutral", True, "Eshik oldiga mina qo'yadi."),
    ("robingud", "🏹 Robin Gud", "town", True, "Har tunda kimnidir o'ldira olasiz."),
    ("fotoparatchi", "📸 Fotoparatchi", "town", True, "Tunda yuruvchilarni rasmga olib fosh etadi."),
    ("aygoqchi", "🦇 Ayg'oqchi", "mafia", True, "O'yinchining rolini bilib mafialarga oshkor qiladi."),
    ("konchi", "👷🏻‍♂️ Konchi", "neutral", True, "10 ta kondan birini tanlaysiz (3 o'lim, 2 💎, 5 💵)."),
    ("qaroqchi", "⚔️ Qaroqchi", "neutral", True, "Himoyalarni sindiradi va geroy bilan ura oladi."),
    ("qorbobo", "🎅🏻 Qorbobo", "town", True, "Kimgadir sovg'a (himoya) berishga ketadi."),
    ("labarant", "👩🏼‍🔬 Labarant", "town", True, "Tunda bemorlarni davolaydi."),
]
ROLES_DICT = {r[0]: r for r in ROLES}

NIGHT_ANNOUNCE = {
    "doktor": "👨🏼‍⚕ Doktor tungi navbatchilikka ketdi!",
    "qorbobo": "🎅🏻 Qorbobo kimgadir sovg'a berishga ketdi!",
    "komissar": "🕵🏼 Komissar katani yovuzlarni qidirishga ketdi!",
    "aferist": "🤹🏻 Aferist o'ljasini tanladi.",
    "labarant": "👩🏼‍🔬 Labarant davolovchi dorisini tayyorladi!",
    "don": "🤵🏻 Don o'z o'ljasini belgiladi!",
    "mafia": "🤵🏼 Mafia ovga chiqdi!",
    "qotil": "🔪 Qotil pichog'ini charxladi!",
    "joker": "🤡 Joker xursandchilik qilishga ketdi!",
}

DEFAULT_PROTS = {"shield": 0, "docs": 0, "vote": 0, "pill": 0, "mask": 0, "helmet": 0, "slip": 0, "hero_def": 0, "gun": 0, "dark": 0, "virus": 0, "pumpkin": 0, "candy": 0}
DEFAULT_TOGGLES = {"shield": True, "docs": True, "vote": True, "pill": True, "mask": True, "helmet": True, "slip": True, "hero_def": True, "active_role": True}

ADMIN_DEFAULTS = {
    "maintenance": "0", "btn_emoji_on": "0", "games_total": "0",
    "news_channel": "@treck_mafiya_news",
    "pro_group_price": "50",
    "coin_win": "100", "coin_play": "20", "ball_win": "15", "ball_play": "3",
    "shop_item_price": "1", "hero_price": "90", "para_price": "20", "divorce_price": "1000",
    "rate_o2d": "1000", "rate_d2o": "1500", "def_night": "45", "def_day": "30", "def_confirm": "15",
}

CFG_LABELS = {
    "pro_group_price": "👑 PRO guruh sotish narxi (💎)",
    "coin_win": "🏆 G'alaba mukofoti ($)", "coin_play": "🎮 Ishtirok mukofoti ($)",
    "ball_win": "⭐ G'alaba balli", "ball_play": "⭐ Ishtirok balli",
    "shop_item_price": "🛒 Do'kon himoya narxi (💎)", "hero_price": "🥷 Geroy narxi (💎)",
    "para_price": "💍 Para taklif narxi (💎)", "divorce_price": "💔 Ajrashish narxi ($)",
    "rate_o2d": "💎 1 Olmos = necha $", "rate_d2o": "💵 1 Olmos narxi ($)",
    "def_night": "🌙 Tun vaqti (s)", "def_day": "☀️ Ovoz berish vaqti (s)",
    "def_confirm": "⚖️ Tasdiqlash vaqti (s)", "news_channel": "📢 News / 2x kanal (@username)",
}

async def init_db():
    global BTN_EMOJI_ENABLED
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("""
            CREATE TABLE IF NOT EXISTS users (
                user_id INTEGER PRIMARY KEY, full_name TEXT, username TEXT DEFAULT '',
                joined TEXT DEFAULT '', banned INTEGER DEFAULT 0, lang TEXT DEFAULT 'uz',
                dollar INTEGER DEFAULT 0, olmos INTEGER DEFAULT 0, wins INTEGER DEFAULT 0,
                total_games INTEGER DEFAULT 0, partner_id INTEGER DEFAULT NULL,
                is_vip INTEGER DEFAULT 0, has_hero INTEGER DEFAULT 0, hero_name TEXT DEFAULT 'Master',
                hero_lvl INTEGER DEFAULT 1, hero_pts INTEGER DEFAULT 0, hero_hp INTEGER DEFAULT 30,
                hero_max_hp INTEGER DEFAULT 80, hero_charge INTEGER DEFAULT 10,
                protections TEXT DEFAULT '{}', toggles TEXT DEFAULT '{}',
                active_roles TEXT DEFAULT '[]', transactions TEXT DEFAULT '[]'
            )
        """)
        for sql in [
            "ALTER TABLE users ADD COLUMN joined TEXT DEFAULT ''",
            "ALTER TABLE users ADD COLUMN banned INTEGER DEFAULT 0",
            "ALTER TABLE users ADD COLUMN has_hero INTEGER DEFAULT 0",
            "ALTER TABLE users ADD COLUMN hero_name TEXT DEFAULT 'Master'",
            "ALTER TABLE users ADD COLUMN hero_lvl INTEGER DEFAULT 1",
            "ALTER TABLE users ADD COLUMN hero_pts INTEGER DEFAULT 0",
            "ALTER TABLE users ADD COLUMN hero_hp INTEGER DEFAULT 30",
            "ALTER TABLE users ADD COLUMN hero_max_hp INTEGER DEFAULT 80",
            "ALTER TABLE users ADD COLUMN hero_charge INTEGER DEFAULT 10",
            "ALTER TABLE users ADD COLUMN toggles TEXT DEFAULT '{}'",
            "ALTER TABLE users ADD COLUMN transactions TEXT DEFAULT '[]'",
        ]:
            try:
                await db.execute(sql)
            except Exception:
                pass

        await db.execute("""
            CREATE TABLE IF NOT EXISTS group_settings (
                chat_id INTEGER PRIMARY KEY, title TEXT DEFAULT '', invite_link TEXT DEFAULT '',
                pro INTEGER DEFAULT 0, bank_olmos INTEGER DEFAULT 0, lang TEXT DEFAULT 'uz',
                night_sec INTEGER DEFAULT 45, day_sec INTEGER DEFAULT 30
            )
        """)
        for sql in [
            "ALTER TABLE group_settings ADD COLUMN title TEXT DEFAULT ''",
            "ALTER TABLE group_settings ADD COLUMN invite_link TEXT DEFAULT ''",
            "ALTER TABLE group_settings ADD COLUMN pro INTEGER DEFAULT 0",
            "ALTER TABLE group_settings ADD COLUMN bank_olmos INTEGER DEFAULT 0",
        ]:
            try:
                await db.execute(sql)
            except Exception:
                pass

        await db.execute("CREATE TABLE IF NOT EXISTS score_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, full_name TEXT, chat_id INTEGER, chat_title TEXT, points INTEGER, log_date TEXT)")
        await db.execute("CREATE TABLE IF NOT EXISTS admins (user_id INTEGER PRIMARY KEY)")
        await db.execute("CREATE TABLE IF NOT EXISTS channels (chat_id TEXT PRIMARY KEY, link TEXT)")
        await db.execute("CREATE TABLE IF NOT EXISTS bot_settings (k TEXT PRIMARY KEY, v TEXT)")
        await db.execute("CREATE TABLE IF NOT EXISTS custom_emojis (k TEXT PRIMARY KEY, emoji_id TEXT, fallback TEXT)")
        await db.commit()

        cur = await db.execute("SELECT k, emoji_id, fallback FROM custom_emojis")
        for r in await cur.fetchall():
            EMOJI_CACHE[r[0]] = (r[1], r[2])

    BTN_EMOJI_ENABLED = (await get_cfg("btn_emoji_on")) == "1"

async def save_custom_emoji(key: str, emoji_id: str, fallback: str):
    EMOJI_CACHE[key] = (emoji_id, fallback)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("INSERT OR REPLACE INTO custom_emojis (k, emoji_id, fallback) VALUES (?, ?, ?)", (key, emoji_id, fallback))
        await db.commit()

async def get_cfg(k: str) -> str:
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("SELECT v FROM bot_settings WHERE k = ?", (k,))
        row = await cur.fetchone()
        return row[0] if row else ADMIN_DEFAULTS.get(k, "")

async def set_cfg(k: str, v: str):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("INSERT OR REPLACE INTO bot_settings (k, v) VALUES (?, ?)", (k, str(v)))
        await db.commit()

async def is_admin(uid: int) -> bool:
    if uid == OWNER_ID:
        return True
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("SELECT 1 FROM admins WHERE user_id = ?", (uid,))
        return (await cur.fetchone()) is not None

async def del_cmd_now(message: Message):
    try:
        await message.delete()
    except Exception:
        pass

async def check_2x_sub(bot: Bot, uid: int) -> bool:
    news_ch = await get_cfg("news_channel")
    if not news_ch:
        return False
    try:
        m = await bot.get_chat_member(news_ch, uid)
        return m.status in {"member", "administrator", "creator"}
    except Exception:
        return False

async def get_unsub_channels(bot: Bot, uid: int) -> list[dict]:
    if await is_admin(uid):
        return []
    bad = []
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute("SELECT * FROM channels")
        rows = await cur.fetchall()
    for ch in rows:
        try:
            m = await bot.get_chat_member(ch["chat_id"], uid)
            if m.status in {"left", "kicked"}:
                bad.append(dict(ch))
        except Exception:
            pass
    return bad

async def get_group_settings(chat_id: int, title: str = "", link: str = "") -> dict:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute("SELECT * FROM group_settings WHERE chat_id = ?", (chat_id,))
        row = await cur.fetchone()
        if not row:
            dn, dd = int(await get_cfg("def_night")), int(await get_cfg("def_day"))
            await db.execute("INSERT INTO group_settings (chat_id, title, invite_link, night_sec, day_sec) VALUES (?, ?, ?, ?, ?)", (chat_id, title, link, dn, dd))
            await db.commit()
            cur = await db.execute("SELECT * FROM group_settings WHERE chat_id = ?", (chat_id,))
            row = await cur.fetchone()
        else:
            if title:
                await db.execute("UPDATE group_settings SET title = ? WHERE chat_id = ?", (title, chat_id))
            if link:
                await db.execute("UPDATE group_settings SET invite_link = ? WHERE chat_id = ?", (link, chat_id))
            await db.commit()
        return dict(row)

async def get_user(user_id: int, full_name: str = "O'yinchi", username: str = "") -> dict:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute("SELECT * FROM users WHERE user_id = ?", (user_id,))
        row = await cur.fetchone()
        if not row:
            await db.execute(
                "INSERT INTO users (user_id, full_name, username, joined, protections, toggles) VALUES (?, ?, ?, ?, ?, ?)",
                (user_id, full_name, username or "", today_str(), json.dumps(DEFAULT_PROTS), json.dumps(DEFAULT_TOGGLES)),
            )
            await db.commit()
            cur = await db.execute("SELECT * FROM users WHERE user_id = ?", (user_id,))
            row = await cur.fetchone()
        elif full_name != "O'yinchi":
            await db.execute("UPDATE users SET full_name = ?, username = ? WHERE user_id = ?", (full_name, username or "", user_id))
            await db.commit()
        return dict(row)

async def add_tx(user_id: int, text: str):
    u = await get_user(user_id)
    txs = json.loads(u["transactions"] or "[]")
    txs.insert(0, f"• {text}")
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET transactions = ? WHERE user_id = ?", (json.dumps(txs[:15]), user_id))
        await db.commit()

async def update_balance(user_id: int, dollar_delta: int = 0, olmos_delta: int = 0):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET dollar = dollar + ?, olmos = olmos + ? WHERE user_id = ?", (dollar_delta, olmos_delta, user_id))
        await db.commit()

async def use_protection(user_id: int, prot_type: str) -> bool:
    u = await get_user(user_id)
    toggles = {**DEFAULT_TOGGLES, **json.loads(u["toggles"] or "{}")}
    if not toggles.get(prot_type, True):
        return False
    prots = {**DEFAULT_PROTS, **json.loads(u["protections"] or "{}")}
    if prots.get(prot_type, 0) > 0:
        prots[prot_type] -= 1
        async with aiosqlite.connect(DB_PATH) as db:
            await db.execute("UPDATE users SET protections = ? WHERE user_id = ?", (json.dumps(prots), user_id))
            await db.commit()
        return True
    return False

async def record_game_result(user_id: int, full_name: str, chat_id: int, chat_title: str, won: bool, reward_dollar: int, points: int):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "UPDATE users SET total_games = total_games + 1, wins = wins + ?, dollar = dollar + ? WHERE user_id = ?",
            (1 if won else 0, reward_dollar, user_id),
        )
        await db.execute(
            "INSERT INTO score_logs (user_id, full_name, chat_id, chat_title, points, log_date) VALUES (?, ?, ?, ?, ?, ?)",
            (user_id, full_name, chat_id, chat_title, points, today_str()),
        )
        await db.commit()

async def set_partner(user1_id: int, user2_id: int | None):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET partner_id = ? WHERE user_id = ?", (user2_id, user1_id))
        if user2_id:
            await db.execute("UPDATE users SET partner_id = ? WHERE user_id = ?", (user1_id, user2_id))
        await db.commit()
router = Router()
admin_router = Router()
active_games: dict[int, dict] = {}
giveaways: dict[str, dict] = {}

def format_user_link(uid: int, name: str) -> str:
    return f'<a href="tg://user?id={uid}">{esc(name)}</a>'


AFK_LIMIT = 2  # shuncha raund (tun harakati ham, ovoz ham yo'q) o'tkazib yuborgan o'yinchi o'ladi
SIDE_TITLES = (("town", "Tinchlar"), ("mafia", "Mafiyalar"), ("neutral", "Yakkalar"))


def game_alive_block(alive: list, footer: str) -> str:
    """1. Ism ... + rollar tomonlar bo'yicha (nomlarsiz) + Jami."""
    lines = [f"{i}. {format_user_link(u, p['name'])}" for i, (u, p) in enumerate(alive, 1)]
    parts = ["\n".join(lines)]
    counts = Counter(p["role"] for _, p in alive)
    for side, title in SIDE_TITLES:
        roles = [r for r in ROLES if r[2] == side and counts.get(r[0])]
        if not roles:
            continue
        total = sum(counts[r[0]] for r in roles)
        items = ", ".join(f"{r[1]} - {counts[r[0]]}" if counts[r[0]] > 1 else r[1] for r in roles)
        parts.append(f"{title} - {total}:\n{items}")
    parts.append(f"Jami: {len(alive)} ta o'yinchi")
    parts.append(footer)
    return "\n\n".join(parts)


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
    return InlineKeyboardMarkup(inline_keyboard=[[btn("✅ Guruhga o'tish", url=link, style="primary")]])

async def build_player_ball_top(days: int) -> str:
    since = (datetime.date.today() - datetime.timedelta(days=days - 1)).isoformat()
    titles = {1: "🕐 Bugungi TOP 10 o‘yinchilar", 7: "📅 Haftalik TOP 10 o‘yinchilar", 30: "📆 30 kunlik TOP 10 o‘yinchilar", 365: "🏆 Barcha vaqtdagi TOP 10"}
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        rows = await (await db.execute("SELECT full_name, SUM(points) as pts FROM score_logs WHERE log_date >= ? GROUP BY user_id ORDER BY pts DESC LIMIT 10", (since,))).fetchall()
    lines = [f"<b>{titles.get(days, '🏆 Reyting')}</b>\n"]
    if not rows:
        lines.append("<i>Hali ma'lumot yo'q</i>")
    else:
        for i, r in enumerate(rows, 1):
            lines.append(f"{i}. {esc(r['full_name'])} – <b>{r['pts']} ball</b>")
    return "\n".join(lines)

async def build_rich_top() -> str:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        d_rows = await (await db.execute("SELECT user_id, full_name, dollar FROM users ORDER BY dollar DESC LIMIT 10")).fetchall()
        o_rows = await (await db.execute("SELECT user_id, full_name, olmos FROM users ORDER BY olmos DESC LIMIT 10")).fetchall()

    out = [f"{pe('e_coin')} <b>Dollar boylar (TOP 10):</b>"]
    for i, r in enumerate(d_rows, 1):
        prefix = "⭐️" if i == 1 else str(i)
        out.append(f"{prefix}. {esc(r['full_name'])} (<code>{r['user_id']}</code>) — {r['dollar']}💵")

    out.append(f"\n{pe('e_pro')} <b>Olmos boylar (TOP 10):</b>")
    for i, r in enumerate(o_rows, 1):
        out.append(f"{i}. {esc(r['full_name'])} (<code>{r['user_id']}</code>) — {r['olmos']}💎")
    return "\n".join(out)

async def build_group_ball_top(period: str) -> str:
    headers = {"day": "🕐 Kunlik guruhlar (TOP 10)", "week": "📅 Haftalik guruhlar (TOP 10)", "month": "📆 Oylik guruhlar (TOP 10)", "all": "🏆 Barcha guruhlar (TOP 10)"}
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        if period == "all":
            rows = await (await db.execute("SELECT chat_title, SUM(points) as pts FROM score_logs GROUP BY chat_id ORDER BY pts DESC LIMIT 10")).fetchall()
        else:
            days = 1 if period == "day" else (7 if period == "week" else 30)
            since = (datetime.date.today() - datetime.timedelta(days=days - 1)).isoformat()
            rows = await (await db.execute("SELECT chat_title, SUM(points) as pts FROM score_logs WHERE log_date >= ? GROUP BY chat_id ORDER BY pts DESC LIMIT 10", (since,))).fetchall()
    lines = [f"<b>{headers.get(period, 'Guruhlar statistikasi')}</b>\n"]
    if not rows:
        lines.append("<i>Hali ma'lumot yo'q</i>")
    else:
        for i, r in enumerate(rows, 1):
            lines.append(f"{i}. {esc(r['chat_title'] or 'Guruh')} — <b>{r['pts']} ball</b>")
    return "\n".join(lines)

def render_hero_card(u: dict) -> str:
    lvl = u.get("hero_lvl", 1)
    pts = u.get("hero_pts", 0)
    next_pts = (lvl + 1) * 1000
    return (
        f"🥷 <b>Geroy: {esc(u.get('hero_name', 'Master'))}</b>\n\n"
        f"⭐️ Daraja: <b>{lvl}</b>\n"
        f"👊 Kuch: <b>{'maksimal uradi' if lvl >= 10 else f'{lvl * 10}%'}</b>\n"
        f"🖤 Himoya: <b>{u.get('hero_hp', 30)}</b>\n"
        f"♥️ Max himoya: <b>{float(u.get('hero_max_hp', 80))}</b>\n"
        f"🩸 Zaryad miqdori: <b>{u.get('hero_charge', 10)}</b>\n"
        f"☑️ Jami ballari: <b>{pts} ball</b>\n\n"
        f"⏫ Keyingi daraja = {lvl + 1} => <b>{next_pts} ball</b>\n\n"
        f"🛒 <b>Xaridlar uchun:</b>\n"
        f"➕ 1000 Ball qo'shish = 💎 100\n"
        f"🛡 Himoyani yangilash = 💶 1200\n"
        f"🩸 Qurolni zaryadlash = 💶 1300\n"
        f"🖋 Geroy nomini o'zgertirish = 💶 2500"
    )

def cabinet_button(private: bool, fallback: str = "back_profile") -> InlineKeyboardButton:
    if private and MINI_APP_URL:
        return InlineKeyboardButton(
            text="🌐 Shaxsiy kabinet",
            web_app=WebAppInfo(url=MINI_APP_URL),
        )
    return btn("🌐 Shaxsiy kabinet", callback_data=fallback, style="primary", icon_key="b_cabinet")


def profile_kb(private: bool = False) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [cabinet_button(private, "cabinet_stats")],
        [btn("🛡 Himoyalar", callback_data="protections", style="success", icon_key="b_shop")],
        [btn("Para 💍", callback_data="partner"), btn("🛒 Do'kon", callback_data="shop", icon_key="b_shop")],
        [btn("💎 Xarid qilish", callback_data="buy_dollar", icon_key="b_shop"), btn("💎 Xarid qilish", callback_data="buy_olmos", icon_key="b_shop")],
        [btn("🥷 Mening geroyim", callback_data="my_hero", style="success"), btn("💎 Premium Guruhlar", callback_data="premium_groups", style="success")],
    ])

async def render_profile(uid: int, name: str) -> str:
    u = await get_user(uid, name)
    news_ch = await get_cfg("news_channel")
    partner_line = ""
    if u["partner_id"]:
        p = await get_user(u["partner_id"])
        partner_line = f"\n💍 Sizning juftingiz: <b>{esc(p['full_name'])}</b>\n"
    return (
        f"{pe('e_user')} <b>{esc(u['full_name'])}</b>\n\n"
        f"{pe('e_coin')} Dollar: <b>{u['dollar']}</b>\n"
        f"{pe('e_pro')} Olmos: <b>{u['olmos']}</b>\n\n"
        f"📊 Statistika:\n"
        f"{pe('e_win')} G'alabalar: {u['wins']}\n"
        f"{pe('e_game')} Jami o'yinlar: {u['total_games']}\n"
        f"{partner_line}\n"
        f"📢 {news_ch} kanalga obuna bo'lsangiz <b>2x mukofot</b> beriladi!"
    )

@router.message(Command("start"), F.chat.type == "private")
async def cmd_start(message: Message):
    u = await get_user(message.from_user.id, message.from_user.full_name, message.from_user.username)
    if u.get("banned"):
        return await message.answer("❌ Siz bloklangansiz.")
    if await get_cfg("maintenance") == "1" and not await is_admin(message.from_user.id):
        return await message.answer("🛠 Texnik ishlar ketmoqda.")

    args = message.text.split(maxsplit=1)
    payload = args[1] if len(args) > 1 else ""
    bad_chs = await get_unsub_channels(message.bot, message.from_user.id)
    if bad_chs:
        rows = [[btn(f"📢 Kanal {i}", url=ch["link"], style="primary")] for i, ch in enumerate(bad_chs, 1)]
        rows.append([btn("✅ Tekshirish", callback_data=f"subchk:{payload}", style="success")])
        return await message.answer("📢 <b>Botdan foydalanish uchun kanallarga obuna bo'ling:</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))

    if payload.startswith("join_"):
        cid = int(payload.replace("join_", ""))
        g = active_games.get(cid)
        if not g or g["phase"] != "reg":
            return await message.answer("❌ Ro'yxatdan o'tish yakunlangan.")
        g["players"][message.from_user.id] = {"name": message.from_user.full_name, "role": None, "alive": True}
        bot_info = await message.bot.get_me()
        if g.get("lobby_msg_id"):
            try:
                names = ", ".join([format_user_link(k, v["name"]) for k, v in g["players"].items()])
                await message.bot.edit_message_text(
                    chat_id=cid, message_id=g["lobby_msg_id"],
                    text=f"Ro'yxatdan o'tish davom etmoqda!\nRo'yxatdan o'tganlar:\n\n{names}\n\nJami: {len(g['players'])} ta o'yinchi",
                    reply_markup=InlineKeyboardMarkup(inline_keyboard=[[btn("Qo'shilish", url=f"https://t.me/{bot_info.username}?start=join_{cid}", style="success", icon_key="b_join")]])
                )
            except Exception:
                pass
        return await message.answer(f"{pe('e_join')} Siz <b>{esc(g['chat_title'])}</b> o'yiniga muvaffaqiyatli qo'shildingiz!",
                                    reply_markup=await game_group_kb(message.bot, cid))

    bot_info = await message.bot.get_me()
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [cabinet_button(True)],
        [btn("➕ Guruhga qo'shish", url=f"https://t.me/{bot_info.username}?startgroup=true", icon_key="b_add")],
        [btn("✍️ Savollar uchun", url=f"https://t.me/{OWNER_USER.lstrip('@')}", style="success"), btn("💎 Premium Guruhlar", callback_data="premium_groups")],
    ])
    await message.answer(f"Salom!\nMen TRECK MAFIYA botiman. Guruhga qo'shing va 45 kishilik o'yindan zavqlaning.\n\nAdmin: 🤵🏻 {OWNER_USER}", reply_markup=kb)

@router.callback_query(F.data.startswith("subchk:"))
async def cb_subchk(call: CallbackQuery):
    if await get_unsub_channels(call.bot, call.from_user.id):
        return await call.answer("❌ Hali obuna bo'lmadingiz!", show_alert=True)
    await call.message.delete()

@router.message(Command("profile"))
async def cmd_profile(message: Message):
    if message.chat.type in {"group", "supergroup"}:
        await del_cmd_now(message)
    await message.answer(await render_profile(message.from_user.id, message.from_user.full_name), reply_markup=profile_kb(message.chat.type == "private"))

@router.callback_query(F.data == "back_profile")
async def cb_back_profile(call: CallbackQuery, state: FSMContext):
    await state.clear()
    await call.message.edit_text(await render_profile(call.from_user.id, call.from_user.full_name), reply_markup=profile_kb(call.message.chat.type == "private"))

@router.callback_query(F.data == "cabinet_stats")
async def cb_cabinet_stats(call: CallbackQuery):
    u = await get_user(call.from_user.id)
    prots = {**DEFAULT_PROTS, **json.loads(u["protections"] or "{}")}
    wr = round((u["wins"] / u["total_games"]) * 100, 1) if u["total_games"] > 0 else 0
    await call.answer(
        f"🆔 ID: {u['user_id']}\n"
        f"🛡 Himoya: {prots['shield']} | 📁 Hujjat: {prots['docs']}\n"
        f"⚖️ Ovoz: {prots['vote']} | ⛑️ Qotil: {prots['helmet']}\n"
        f"🥷 Geroy: {'Bor' if u.get('has_hero') else 'Yoq'} | 📈 Winrate: {wr}%",
        show_alert=True,
    )

# --- HIMOYALAR ---
@router.callback_query(F.data == "protections")
async def cb_protections(call: CallbackQuery):
    u = await get_user(call.from_user.id)
    toggles = {**DEFAULT_TOGGLES, **json.loads(u["toggles"] or "{}")}
    prots = {**DEFAULT_PROTS, **json.loads(u["protections"] or "{}")}
    def tb(em, k, pfx=""):
        on = toggles.get(k, True)
        return btn(f"{em} {pfx}— {'ON' if on else 'OFF'}", callback_data=f"togp:{k}", style="success" if on else "danger")
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [tb("🛡️", "shield"), tb("📁", "docs"), tb("⚖️", "vote")],
        [tb("💊", "pill"), tb("🎭", "mask"), tb("⛑️", "helmet")],
        [tb("🪤", "slip"), tb("🔰", "hero_def")],
        [tb("🃏", "active_role", "Faol rol ")],
        [btn("⬅️ Orqaga", callback_data="back_profile", style="danger")],
    ])
    txt = f"🛡️ <b>Himoyalarni yoqish yoki o'chirish:</b>\n\n<i>Zaxira: 🛡️ {prots['shield']} | 📁 {prots['docs']} | ⚖️ {prots['vote']} | 💊 {prots['pill']} | 🎭 {prots['mask']} | ⛑️ {prots['helmet']}</i>"
    await call.message.edit_text(txt, reply_markup=kb)

@router.callback_query(F.data.startswith("togp:"))
async def cb_togp(call: CallbackQuery):
    k = call.data.split(":")[1]
    u = await get_user(call.from_user.id)
    toggles = {**DEFAULT_TOGGLES, **json.loads(u["toggles"] or "{}")}
    toggles[k] = not toggles.get(k, True)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET toggles = ? WHERE user_id = ?", (json.dumps(toggles), call.from_user.id))
        await db.commit()
    await call.answer(f"{'✅ ON' if toggles[k] else '❌ OFF'}")
    await cb_protections(call)

# --- DO'KON ---
@router.callback_query(F.data == "shop")
async def cb_shop(call: CallbackQuery):
    p = int(await get_cfg("shop_item_price"))
    hp = int(await get_cfg("hero_price"))
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [btn("VIP foydalanuvchi", callback_data="vip_info")],
        [btn(f"🛡️ — {p} 💎", callback_data=f"sbuy:shield:{p}", style="success"), btn(f"📁 — {p} 💎", callback_data=f"sbuy:docs:{p}", style="success")],
        [btn(f"⚖️ — {p} 💎", callback_data=f"sbuy:vote:{p}", style="success"), btn(f"🔫 — {p} 💎", callback_data=f"sbuy:gun:{p}", style="success")],
        [btn(f"💊 — {p} 💎", callback_data=f"sbuy:pill:{p}", style="success"), btn(f"🎭 — {p} 💎", callback_data=f"sbuy:mask:{p}", style="success")],
        [btn(f"⛑️ — {p} 💎", callback_data=f"sbuy:helmet:{p}", style="success"), btn(f"🪤 — {p} 💎", callback_data=f"sbuy:slip:{p}", style="success")],
        [btn(f"🔰 — {p} 💎", callback_data=f"sbuy:hero_def:{p}", style="success"), btn(f"🌑 — {p} 💎", callback_data=f"sbuy:dark:{p}", style="success")],
        [btn(f"🦠 — {p} 💎", callback_data=f"sbuy:virus:{p}", style="success"), btn(f"🎃 Qovoq — {p} 💎", callback_data=f"sbuy:pumpkin:{p}", style="success")],
        [btn(f"🍬 Konfet — {p} 💎", callback_data=f"sbuy:candy:{p}", style="success")],
        [btn(f"🥷 Geroy — {hp} 💎", callback_data="buy_hero_now", style="success")],
        [btn("🧾 O'tkazmalar tarixi", callback_data="tx_history")],
        [btn("⬅️ Orqaga", callback_data="back_profile", style="danger")],
    ])
    txt = (
        "🛒 <b>Do'kon — Nima sotib olamiz?</b>\n\n"
        "📁 <b>Hujjatlar</b> — Soxta hujjat tekshiruvdan himoya qiladi.\n"
        "🛡️ <b>Himoya</b> — Bir marta hayotingizni saqlab qoladi.\n"
        "⚖️ <b>Ovozdan himoya</b> — Kunduzgi osilishdan qutqaradi.\n"
        "⛑️ <b>Qotildan himoya</b> — Qotildan himoyalaydi.\n"
        "🔫 <b>Miltiq</b> — Himoyani yorib o'tadi.\n"
        "💊 <b>Doridan himoya</b> — Uyqu doridan saqlaydi.\n"
        "🎭 <b>Maska</b> — Daydi sizni taniy olmaydi.\n"
        "🥷 <b>Geroy</b> — Maxsus kuch va himoya egasi."
    )
    await call.message.edit_text(txt, reply_markup=kb)

@router.callback_query(F.data.startswith("sbuy:"))
async def cb_sbuy(call: CallbackQuery):
    _, item, cost_s = call.data.split(":")
    cost = int(cost_s)
    u = await get_user(call.from_user.id)
    if u["olmos"] < cost:
        return await call.answer("❌ Olmos yetarli emas!", show_alert=True)
    prots = {**DEFAULT_PROTS, **json.loads(u["protections"] or "{}")}
    prots[item] = prots.get(item, 0) + 1
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET olmos = olmos - ?, protections = ? WHERE user_id = ?", (cost, json.dumps(prots), call.from_user.id))
        await db.commit()
    await add_tx(call.from_user.id, f"{item} (-{cost} 💎)")
    await call.answer("✅ Muvaffaqiyatli sotib olindi!", show_alert=True)

@router.callback_query(F.data == "vip_info")
async def cb_vip_info(call: CallbackQuery):
    await call.answer(f"👑 VIP maqom olish uchun {OWNER_USER} ga yozing!", show_alert=True)

@router.callback_query(F.data == "tx_history")
async def cb_tx_history(call: CallbackQuery):
    u = await get_user(call.from_user.id)
    txs = json.loads(u["transactions"] or "[]")
    body = "\n".join(txs) if txs else "<i>Hali o'tkazmalar tarixi bo'sh.</i>"
    await call.message.edit_text(f"🧾 <b>O'tkazmalar tarixi:</b>\n\n{body}", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[btn("⬅️ Orqaga", callback_data="shop", style="danger")]]))

# --- DOLLAR VA OLMOS ALMASHTIRISH ---
@router.callback_query(F.data == "buy_dollar")
async def cb_buy_dollar(call: CallbackQuery):
    u = await get_user(call.from_user.id)
    rate = int(await get_cfg("rate_o2d"))
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [btn(f"1 💎 ➡️ {rate:,} $", callback_data=f"ex:1:{rate}"), btn(f"5 💎 ➡️ {5*rate:,} $", callback_data=f"ex:5:{5*rate}")],
        [btn(f"10 💎 ➡️ {10*rate:,} $", callback_data=f"ex:10:{10*rate}"), btn(f"20 💎 ➡️ {20*rate:,} $", callback_data=f"ex:20:{20*rate}")],
        [btn("💵 Pulni olmosga almashtirish", callback_data="m2o_menu", style="success")],
        [btn("⬅️ Orqaga", callback_data="back_profile", style="danger")],
    ])
    await call.message.edit_text(f"💎 ➡️ 💵 <b>Olmosni pulga almashtirish</b>\n\nKurs: <b>1 💎 = {rate:,} 💵</b>\nBalansingiz: <b>{u['dollar']} 💵 | {u['olmos']} 💎</b>", reply_markup=kb)

@router.callback_query(F.data.startswith("ex:"))
async def cb_ex(call: CallbackQuery):
    _, o, d = call.data.split(":")
    o, d = int(o), int(d)
    u = await get_user(call.from_user.id)
    if u["olmos"] < o:
        return await call.answer("❌ Olmos yetarli emas!", show_alert=True)
    await update_balance(call.from_user.id, dollar_delta=d, olmos_delta=-o)
    await add_tx(call.from_user.id, f"{o} 💎 ➡️ {d} 💵")
    await call.answer(f"✅ +{d:,} 💵 qo'shildi!", show_alert=True)
    await cb_buy_dollar(call)

@router.callback_query(F.data == "m2o_menu")
async def cb_m2o_menu(call: CallbackQuery):
    u = await get_user(call.from_user.id)
    rate = int(await get_cfg("rate_d2o"))
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [btn(f"{rate:,} $ ➡️ 1 💎", callback_data=f"m2o:{rate}:1"), btn(f"{5*rate:,} $ ➡️ 5 💎", callback_data=f"m2o:{5*rate}:5")],
        [btn("⬅️ Orqaga", callback_data="buy_dollar", style="danger")],
    ])
    await call.message.edit_text(f"💵 ➡️ 💎 <b>Pulni olmosga almashtirish</b>\n\nKurs: <b>{rate:,} 💵 = 1 💎</b>\nBalansingiz: <b>{u['dollar']} 💵 | {u['olmos']} 💎</b>", reply_markup=kb)

@router.callback_query(F.data.startswith("m2o:"))
async def cb_m2o(call: CallbackQuery):
    _, d, o = call.data.split(":")
    d, o = int(d), int(o)
    u = await get_user(call.from_user.id)
    if u["dollar"] < d:
        return await call.answer("❌ Dollar yetarli emas!", show_alert=True)
    await update_balance(call.from_user.id, dollar_delta=-d, olmos_delta=o)
    await add_tx(call.from_user.id, f"{d} 💵 ➡️ {o} 💎")
    await call.answer(f"✅ +{o} 💎 qo'shildi!", show_alert=True)
    await cb_m2o_menu(call)

@router.callback_query(F.data == "buy_olmos")
async def cb_buy_olmos(call: CallbackQuery):
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [btn("⭐ 25 Stars ➡️ 10 💎", callback_data="stars:10:25", style="primary")],
        [btn("⭐ 100 Stars ➡️ 50 💎", callback_data="stars:50:100", style="primary")],
        [btn("💳 Karta orqali olish", url=f"https://t.me/{OWNER_USER.lstrip('@')}", style="success")],
        [btn("⬅️ Orqaga", callback_data="back_profile", style="danger")],
    ])
    await call.message.edit_text("💎 <b>Qancha olmos sotib olmoqchisiz?</b>", reply_markup=kb)

@router.callback_query(F.data.startswith("stars:"))
async def cb_stars(call: CallbackQuery):
    _, o, st = call.data.split(":")
    await call.message.answer_invoice(title=f"{o} 💎 Olmos", description="TRECK MAFIYA olmos paketi", payload=f"olmos_{o}", currency="XTR", prices=[LabeledPrice(label="Olmos", amount=int(st))])
    await call.answer()

@router.pre_checkout_query()
async def pre_chk(q: PreCheckoutQuery):
    await q.answer(ok=True)

@router.message(F.successful_payment)
async def ok_pay(message: Message):
    amt = int(message.successful_payment.invoice_payload.split("_")[1])
    await update_balance(message.from_user.id, olmos_delta=amt)
    await message.answer(f"✅ Hisobingizga <b>{amt} 💎</b> qo'shildi!")

# --- PARA MENYUSI ---
@router.callback_query(F.data == "partner")
async def cb_partner(call: CallbackQuery):
    u = await get_user(call.from_user.id)
    if u["partner_id"]:
        p = await get_user(u["partner_id"])
        txt = f"💍 Sizning juftingiz: <b>{esc(p['full_name'])}</b>\n\nAjrashish uchun guruhda <code>/dpara</code> yozing."
    else:
        txt = "💍 <b>Juftlik (Para)</b>\n\nGuruhda biror o'yinchining xabariga reply qilib <code>/para</code> deb yozing!"
    await call.message.edit_text(txt, reply_markup=InlineKeyboardMarkup(inline_keyboard=[[btn("⬅️ Orqaga", callback_data="back_profile", style="danger")]]))

# --- 💎 PREMIUM GURUHLAR (TOP 5 FAQAT /GSEND QILINGAN) ---
@router.callback_query(F.data == "premium_groups")
async def cb_premium_groups(call: CallbackQuery):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        rows = await (await db.execute("SELECT * FROM group_settings WHERE bank_olmos > 0 AND invite_link != '' ORDER BY bank_olmos DESC LIMIT 5")).fetchall()

    kb_rows = [[btn(f"{idx}. {g['title'] or 'Guruh'} - {g['bank_olmos']} 💎", url=g["invite_link"])] for idx, g in enumerate(rows, 1)]
    kb_rows.append([btn("⬅️ Orqaga", callback_data="back_profile", style="danger")])
    text = f"{pe('e_pro')} <b>Premium Guruhlar:</b>" if rows else f"{pe('e_pro')} <b>Premium Guruhlar:</b>\n\n<i>Hali guruhlarga /gsend orqali olmos o'tkazilmagan.</i>"
    await call.message.edit_text(text, reply_markup=InlineKeyboardMarkup(inline_keyboard=kb_rows))

# --- GEROY VA UPGRADE ---
class HeroRenameState(StatesGroup):
    waiting_name = State()

@router.callback_query(F.data == "my_hero")
async def cb_my_hero(call: CallbackQuery, state: FSMContext):
    await state.clear()
    u = await get_user(call.from_user.id)
    h_price = int(await get_cfg("hero_price"))
    if not u.get("has_hero"):
        kb = InlineKeyboardMarkup(inline_keyboard=[
            [btn(f"🥷 Geroy sotib olish ({h_price} 💎)", callback_data="buy_hero_now", style="success")],
            [btn("⬅️ Orqaga", callback_data="back_profile", style="danger")],
        ])
        return await call.message.edit_text(f"Sizda hali geroy yo'q.\n\nGeroy olish narxi: <b>{h_price} 💎</b>", reply_markup=kb)
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [btn("➕ 1000 Ball (100 💎)", callback_data="hero_up:pts", style="success")],
        [btn("🛡 Himoya (1200 💵)", callback_data="hero_up:hp", style="primary"), btn("🩸 Zaryad (1300 💵)", callback_data="hero_up:chg", style="primary")],
        [btn("🖋 Nomni o'zgartirish (2500 💵)", callback_data="hero_rename")],
        [btn("⬅️ Orqaga", callback_data="back_profile", style="danger")],
    ])
    await call.message.edit_text(render_hero_card(u), reply_markup=kb)

@router.callback_query(F.data == "buy_hero_now")
async def cb_buy_hero_now(call: CallbackQuery, state: FSMContext):
    u = await get_user(call.from_user.id)
    h_price = int(await get_cfg("hero_price"))
    if u["olmos"] < h_price:
        return await call.answer(f"❌ {h_price} 💎 olmos yetarli emas!", show_alert=True)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET olmos = olmos - ?, has_hero = 1 WHERE user_id = ?", (h_price, call.from_user.id))
        await db.commit()
    await call.answer("🎉 Geroy sotib olindi!", show_alert=True)
    await cb_my_hero(call, state)

@router.callback_query(F.data.startswith("hero_up:"))
async def cb_hero_up(call: CallbackQuery, state: FSMContext):
    act = call.data.split(":")[1]
    u = await get_user(call.from_user.id)
    async with aiosqlite.connect(DB_PATH) as db:
        if act == "pts":
            if u["olmos"] < 100:
                return await call.answer("❌ 100 💎 kerak!", show_alert=True)
            new_pts = u.get("hero_pts", 0) + 1000
            new_lvl = max(1, new_pts // 1000)
            await db.execute("UPDATE users SET olmos = olmos - 100, hero_pts = ?, hero_lvl = ? WHERE user_id = ?", (new_pts, new_lvl, call.from_user.id))
        elif act == "hp":
            if u["dollar"] < 1200:
                return await call.answer("❌ 1200 💵 kerak!", show_alert=True)
            await db.execute("UPDATE users SET dollar = dollar - 1200, hero_hp = hero_max_hp WHERE user_id = ?", (call.from_user.id,))
        elif act == "chg":
            if u["dollar"] < 1300:
                return await call.answer("❌ 1300 💵 kerak!", show_alert=True)
            await db.execute("UPDATE users SET dollar = dollar - 1300, hero_charge = 10 WHERE user_id = ?", (call.from_user.id,))
        await db.commit()
    await call.answer("✅ Yangilandi!", show_alert=True)
    await cb_my_hero(call, state)

@router.callback_query(F.data == "hero_rename")
async def cb_hero_rename(call: CallbackQuery, state: FSMContext):
    u = await get_user(call.from_user.id)
    if u["dollar"] < 2500:
        return await call.answer("❌ 2500 💵 kerak!", show_alert=True)
    await state.set_state(HeroRenameState.waiting_name)
    await call.message.edit_text("🖋 Geroyingiz uchun yangi nom yuboring (2500 💵):")

@router.message(HeroRenameState.waiting_name)
async def msg_hero_rename(message: Message, state: FSMContext):
    await state.clear()
    u = await get_user(message.from_user.id)
    if u["dollar"] < 2500:
        return await message.answer("❌ 2500 💵 yetarli emas.")
    name = (message.text or "Master")[:25]
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET dollar = dollar - 2500, hero_name = ? WHERE user_id = ?", (name, message.from_user.id))
        await db.commit()
    await message.answer(f"✅ Geroy nomi <b>{esc(name)}</b> ga o'zgartirildi!")

# --- /CHANGE RANDOM GIVEAWAY ---
def render_change_text(gw: dict) -> str:
    users = gw["users"]
    u_lines = "\n".join([f"{i}. {format_user_link(uid, uname)}" for i, (uid, uname) in enumerate(users, 1)])
    body = f"\n\n{u_lines}" if u_lines else ""
    return (
        f"{format_user_link(gw['creator_id'], gw['creator_name'])} kimgadir <b>{gw['amount']} ta</b> {pe('e_pro')} sovg'a qilmoqchi!\n"
        f"Ishtirokchilar soni: <b>{len(users)}/50</b>{body}"
    )

def change_kb(gid: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[
        btn("Qo'shilish", callback_data=f"gwjoin:{gid}", style="primary", icon_key="b_join"),
        btn("To'xtatish", callback_data=f"gwstop:{gid}", style="danger"),
    ]])

@router.message(Command("change"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_change_gw(message: Message):
    await del_cmd_now(message)
    parts = (message.text or "").split()
    if len(parts) < 2 or not parts[1].isdigit() or int(parts[1]) <= 0:
        return
    amt = int(parts[1])
    s = await get_user(message.from_user.id, message.from_user.full_name)
    if s["olmos"] < amt:
        return await message.answer("❌ Olmos yetarli emas.")

    await update_balance(message.from_user.id, olmos_delta=-amt)
    gid = f"{message.chat.id}_{int(time.time())}"
    gw = {"chat_id": message.chat.id, "creator_id": message.from_user.id, "creator_name": message.from_user.full_name, "amount": amt, "users": [], "msg_id": None, "done": False}
    giveaways[gid] = gw
    sent = await message.answer(render_change_text(gw), reply_markup=change_kb(gid))
    gw["msg_id"] = sent.message_id
    try:
        await message.bot.pin_chat_message(message.chat.id, sent.message_id, disable_notification=True)
    except Exception:
        pass

@router.callback_query(F.data.startswith("gwjoin:"))
async def cb_gw_join(call: CallbackQuery):
    gid = call.data.split(":", 1)[1]
    gw = giveaways.get(gid)
    if not gw or gw["done"]:
        return await call.answer("❌ Bu giveaway yakunlangan!", show_alert=True)
    uid = call.from_user.id
    if any(u == uid for u, _ in gw["users"]):
        return await call.answer("✅ Siz allaqachon qo'shilgansiz!")
    if len(gw["users"]) >= 50:
        return await call.answer("❌ Joy to'lgan (50/50)!", show_alert=True)

    await get_user(uid, call.from_user.full_name)
    gw["users"].append((uid, call.from_user.full_name))
    try:
        await call.message.edit_text(render_change_text(gw), reply_markup=change_kb(gid))
    except Exception:
        pass
    await call.answer("🎉 Qo'shildingiz!")

@router.callback_query(F.data.startswith("gwstop:"))
async def cb_gw_stop(call: CallbackQuery):
    gid = call.data.split(":", 1)[1]
    gw = giveaways.get(gid)
    if not gw or gw["done"]:
        return await call.answer("❌ Allaqachon tugagan!")
    if call.from_user.id != gw["creator_id"] and not await is_admin(call.from_user.id):
        return await call.answer("❌ Faqat yaratuvchi yoki admin to'xtata oladi!", show_alert=True)

    gw["done"] = True
    giveaways.pop(gid, None)
    try:
        await call.bot.unpin_chat_message(gw["chat_id"], gw["msg_id"])
    except Exception:
        pass

    if not gw["users"]:
        await update_balance(gw["creator_id"], olmos_delta=gw["amount"])
        return await call.message.edit_text("❌ Hech kim qatnashmadi, olmoslar qaytarildi.")

    win_id, win_name = random.choice(gw["users"])
    await update_balance(win_id, olmos_delta=gw["amount"])
    await call.message.edit_text(
        f"{pe('e_win')} <b>Giveaway yakunlandi!</b>\n\n"
        f"🎁 Mukofot: <b>{gw['amount']}</b> {pe('e_pro')}\n"
        f"🏆 G'olib: {format_user_link(win_id, win_name)} (jami {len(gw['users'])} ishtirokchi ichidan)!"
    )

# --- GURUH BUYRUQLARI ---
@router.message(Command("money"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_money(message: Message):
    await del_cmd_now(message)
    if not message.reply_to_message or not message.reply_to_message.from_user:
        return
    t = message.reply_to_message.from_user
    parts = (message.text or "").split()
    if len(parts) < 2 or not parts[1].isdigit():
        return
    amt = int(parts[1])
    s = await get_user(message.from_user.id, message.from_user.full_name)
    if s["dollar"] < amt or t.id == message.from_user.id:
        return await message.answer("❌ Mablag' yetarli emas.")
    await get_user(t.id, t.full_name)
    await update_balance(message.from_user.id, dollar_delta=-amt)
    await update_balance(t.id, dollar_delta=amt)
    await message.answer(f"{pe('e_coin')} {format_user_link(message.from_user.id, message.from_user.full_name)} ➡️ {format_user_link(t.id, t.full_name)} ga <b>{amt:,}</b> o'tkazdi!")

@router.message(Command("give"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_give(message: Message):
    await del_cmd_now(message)
    if not message.reply_to_message or not message.reply_to_message.from_user:
        return
    t = message.reply_to_message.from_user
    parts = (message.text or "").split()
    if len(parts) < 2 or not parts[1].isdigit():
        return
    amt = int(parts[1])
    s = await get_user(message.from_user.id, message.from_user.full_name)
    if s["olmos"] < amt or t.id == message.from_user.id:
        return await message.answer("❌ Olmos yetarli emas.")
    await get_user(t.id, t.full_name)
    await update_balance(message.from_user.id, olmos_delta=-amt)
    await update_balance(t.id, olmos_delta=amt)
    await message.answer(f"{pe('e_pro')} {format_user_link(message.from_user.id, message.from_user.full_name)} ➡️ {format_user_link(t.id, t.full_name)} ga <b>{amt}</b> o'tkazdi!")

@router.message(Command("gsend"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_gsend(message: Message):
    await del_cmd_now(message)
    parts = (message.text or "").split()
    if len(parts) < 2 or not parts[1].isdigit():
        return
    amt = int(parts[1])
    s = await get_user(message.from_user.id, message.from_user.full_name)
    if s["olmos"] < amt:
        return await message.answer("❌ Olmos yetarli emas.")

    link = ""
    try:
        link = f"https://t.me/{message.chat.username}" if message.chat.username else (await message.bot.create_chat_invite_link(message.chat.id)).invite_link
    except Exception:
        pass
    await get_group_settings(message.chat.id, message.chat.title or "", link)
    await update_balance(message.from_user.id, olmos_delta=-amt)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE group_settings SET bank_olmos = bank_olmos + ? WHERE chat_id = ?", (amt, message.chat.id))
        await db.commit()
    cfg = await get_group_settings(message.chat.id)
    await message.answer(f"{pe('e_pro')} {format_user_link(message.from_user.id, message.from_user.full_name)} guruh bankiga <b>+{amt}</b> o'tkazdi! (Jami: <b>{cfg['bank_olmos']}</b>)")

@router.message(Command("ginfo"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_ginfo(message: Message):
    await del_cmd_now(message)
    cfg = await get_group_settings(message.chat.id, message.chat.title or "")
    await message.answer(f"🏦 <b>Guruh hisoboti:</b> {esc(cfg['title'])}\n{pe('e_pro')} Bank: <b>{cfg['bank_olmos']}</b>\n👑 PRO: <b>{'Ha' if cfg['pro'] else 'Yoq'}</b>")

@router.message(Command("geroyinfo"))
async def cmd_geroyinfo(message: Message):
    await del_cmd_now(message)
    t = message.reply_to_message.from_user if (message.reply_to_message and message.reply_to_message.from_user) else message.from_user
    u = await get_user(t.id, t.full_name)
    if not u.get("has_hero"):
        return await message.answer(f"👤 {format_user_link(t.id, t.full_name)} da Geroy yo'q.")
    await message.answer(render_hero_card(u))

@router.message(Command("para"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_para(message: Message):
    await del_cmd_now(message)
    if not message.reply_to_message or not message.reply_to_message.from_user:
        return
    t = message.reply_to_message.from_user
    p_cost = int(await get_cfg("para_price"))
    s = await get_user(message.from_user.id, message.from_user.full_name)
    if s["olmos"] < p_cost or t.id == message.from_user.id:
        return await message.answer(f"❌ {p_cost} 💎 kerak.")
    kb = InlineKeyboardMarkup(inline_keyboard=[[btn("💍 Qabul qilish", callback_data=f"gp:y:{message.from_user.id}:{t.id}", style="success"), btn("❌ Rad etish", callback_data=f"gp:n:{message.from_user.id}:{t.id}", style="danger")]])
    await message.answer(f"💌 {format_user_link(message.from_user.id, message.from_user.full_name)} ➡️ {format_user_link(t.id, t.full_name)} ga Para so'rovi yubordi!", reply_markup=kb)

@router.callback_query(F.data.startswith("gp:"))
async def cb_gp(call: CallbackQuery):
    _, ans, sid, tid = call.data.split(":")
    sid, tid = int(sid), int(tid)
    if call.from_user.id != tid:
        return await call.answer("❌ Sizga emas!", show_alert=True)
    if ans == "n":
        return await call.message.edit_text("❌ Rad etildi.")
    p_cost = int(await get_cfg("para_price"))
    await update_balance(sid, olmos_delta=-p_cost)
    await set_partner(sid, tid)
    await call.message.edit_text("🎉 Tabriklaymiz! Endi rasmiy juftliksiz! 💍")

@router.message(Command("mypara"))
async def cmd_mypara(message: Message):
    await del_cmd_now(message)
    u = await get_user(message.from_user.id, message.from_user.full_name)
    if not u["partner_id"]:
        return await message.answer("💔 Sizning parangiz yo'q.")
    p = await get_user(u["partner_id"])
    await message.answer(f"💍 Sizning parangiz: {format_user_link(p['user_id'], p['full_name'])}")

@router.message(Command("dpara"))
async def cmd_dpara(message: Message):
    await del_cmd_now(message)
    u = await get_user(message.from_user.id)
    if not u["partner_id"]:
        return
    pid = u["partner_id"]
    await set_partner(message.from_user.id, None)
    await set_partner(pid, None)
    await message.answer("💔 Parani uzdingiz.")

@router.message(Command("top", "top1", "top7", "top30"))
async def cmd_admin_only_tops(message: Message):
    await del_cmd_now(message)
    if not await is_admin(message.from_user.id):
        return
    cmd = message.text.split()[0].lstrip("/").split("@")[0]
    days = 1 if cmd == "top1" else (7 if cmd == "top7" else (30 if cmd == "top30" else 365))
    await message.answer(await build_player_ball_top(days))

# --- TO'LIQ O'YIN LOOP (1-RASMdagidek TUNGI STATUSLAR + KUNDUZGI OVOZ BERISH) ---
@router.message(Command("game"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_game(message: Message):
    await del_cmd_now(message)
    cid = message.chat.id
    bot_info = await message.bot.get_me()
    if cid in active_games and active_games[cid]["phase"] == "reg":
        g = active_games[cid]
        if g.get("lobby_msg_id"):
            try:
                await message.bot.delete_message(cid, g["lobby_msg_id"])
            except Exception:
                pass
        names = ", ".join([format_user_link(k, v["name"]) for k, v in g["players"].items()]) or "<i>Hali hech kim yo'q</i>"
        s = await message.answer(f"Ro'yxatdan o'tish davom etmoqda!\nRo'yxatdan o'tganlar:\n\n{names}\n\nJami: {len(g['players'])} ta o'yinchi", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[btn("Qo'shilish", url=f"https://t.me/{bot_info.username}?start=join_{cid}", style="success", icon_key="b_join")]]))
        g["lobby_msg_id"] = s.message_id
        return
    active_games[cid] = {"chat_title": message.chat.title or "Guruh", "players": {}, "phase": "reg", "night_num": 0, "started_at": time.time(), "actions": {}, "votes": {}, "lobby_msg_id": None}
    s = await message.answer("Ro'yxatdan o'tish davom etmoqda!\nRo'yxatdan o'tganlar:\n\n<i>Hali hech kim yo'q</i>\n\nJami: 0 ta o'yinchi", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[btn("Qo'shilish", url=f"https://t.me/{bot_info.username}?start=join_{cid}", style="success", icon_key="b_join")]]))
    active_games[cid]["lobby_msg_id"] = s.message_id

@router.message(Command("stop"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_stop(message: Message):
    await del_cmd_now(message)
    m = await message.bot.get_chat_member(message.chat.id, message.from_user.id)
    if m.status not in {"administrator", "creator"} and not await is_admin(message.from_user.id):
        return
    g = active_games.pop(message.chat.id, None)
    if g:
        if g.get("lobby_msg_id"):
            try:
                await message.bot.delete_message(message.chat.id, g["lobby_msg_id"])
            except Exception:
                pass
        await message.answer("🛑 O'yin to'xtatildi.")

@router.message(Command("start"), F.chat.type.in_({"group", "supergroup"}))
async def cmd_grp_start(message: Message):
    await del_cmd_now(message)
    cid = message.chat.id
    g = active_games.get(cid)
    if not g or g["phase"] != "reg":
        return await cmd_game(message)
    if len(g["players"]) < 4:
        return await message.answer("⚠️ Kamida 4 ta o'yinchi kerak!")
    g["phase"] = "night"
    pids = list(g["players"].keys())
    random.shuffle(pids)
    pool = ["don", "komissar", "doktor", "tinch"]
    while len(pool) < len(pids):
        pool.append(random.choice([r[0] for r in ROLES]))
    grp_kb = await game_group_kb(message.bot, cid)
    for uid, rk in zip(pids, pool):
        g["players"][uid]["role"] = rk
        g["players"][uid]["idle"] = 0
        try:
            await message.bot.send_message(uid, f"{pe('e_roles')} Sizning rolingiz: <b>{ROLES_DICT[rk][1]}</b>\n\n{ROLES_DICT[rk][4]}", reply_markup=grp_kb)
        except Exception:
            pass
    bot_info = await message.bot.get_me()
    await message.answer(f"{pe('e_game')} <b>O'yin boshlandi!</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[btn("Botga o'tish", url=f"https://t.me/{bot_info.username}", style="primary")]]))
    asyncio.create_task(game_loop(message.bot, cid))

@router.callback_query(F.data.startswith("nact:"))
async def cb_nact(call: CallbackQuery):
    _, cid_s, tid_s = call.data.split(":")
    cid, tid = int(cid_s), int(tid_s)
    g = active_games.get(cid)
    if not g or g["phase"] != "night":
        return await call.answer("Tun tugagan!", show_alert=True)
    uid = call.from_user.id
    if uid not in g["players"] or not g["players"][uid]["alive"]:
        return await call.answer("Siz o'yinda emassiz!")
    rk = g["players"][uid]["role"]
    g["actions"][uid] = tid
    await call.message.edit_text("✅ Tanlovingiz qabul qilindi!")
    ann = NIGHT_ANNOUNCE.get(rk, f"⚡ {ROLES_DICT[rk][1]} o'z harakatini tanladi!")
    await call.bot.send_message(cid, ann)

@router.callback_query(F.data.startswith("dvote:"))
async def cb_dvote(call: CallbackQuery):
    _, cid_s, tid_s = call.data.split(":")
    cid, tid = int(cid_s), int(tid_s)
    g = active_games.get(cid)
    if not g or g["phase"] != "day":
        return await call.answer("Ovoz berish tugagan!", show_alert=True)
    uid = call.from_user.id
    if uid not in g["players"] or not g["players"][uid]["alive"] or uid in g["votes"]:
        return await call.answer("Mumkin emas!")
    g["votes"][uid] = tid
    v_lnk = format_user_link(uid, g["players"][uid]["name"])
    if tid == 0:
        await call.message.edit_text("🤐 Ovoz bermadingiz.")
        await call.bot.send_message(cid, f"{v_lnk} - hech kimga ovoz bermadi")
    else:
        t_lnk = format_user_link(tid, g["players"][tid]["name"])
        await call.message.edit_text("✅ Ovozingiz qabul qilindi!")
        await call.bot.send_message(cid, f"{v_lnk} - {t_lnk}ga ovoz berdi")

async def game_loop(bot: Bot, cid: int):
    cfg = await get_group_settings(cid)
    pro_mult = 2 if cfg.get("pro") else 1
    win_base = int(await get_cfg("coin_win"))
    play_base = int(await get_cfg("coin_play"))
    b_win = int(await get_cfg("ball_win"))
    b_play = int(await get_cfg("ball_play"))
    bot_info = await bot.get_me()
    bot_kb = InlineKeyboardMarkup(inline_keyboard=[[btn("Botga o'tish", url=f"https://t.me/{bot_info.username}", style="primary")]])

    while cid in active_games:
        g = active_games[cid]
        g["night_num"] += 1
        g["phase"] = "night"
        g["actions"] = {}

        alive = [(u, p) for u, p in g["players"].items() if p["alive"]]

        await bot.send_photo(cid, photo=NIGHT_PHOTO_URL, caption=f"{pe('e_night')} <b>{g['night_num']}-tun boshlandi. Rollar o'z vazifasini bajarishlari mumkin.</b>", reply_markup=bot_kb)
        await bot.send_message(cid, game_alive_block(alive, f"🌙 Tun tugashiga {cfg['night_sec']} soniya qoldi."), reply_markup=bot_kb)

        for uid, p in alive:
            rk = p["role"]
            if ROLES_DICT[rk][3]:
                rows = [[btn(tp["name"], callback_data=f"nact:{cid}:{tu}")] for tu, tp in alive if (tu != uid or rk == "doktor")]
                rows.append([btn("🚷 Dam olish", callback_data=f"nact:{cid}:0", style="danger")])
                try:
                    await bot.send_message(uid, f"{pe('e_night')} <b>{ROLES_DICT[rk][1]}</b>, tungi harakatingizni tanlang:", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))
                except Exception:
                    pass

        await asyncio.sleep(cfg["night_sec"])
        if cid not in active_games:
            return

        healed, kills = set(), {}
        for aid, tid in g["actions"].items():
            if tid == 0 or aid not in g["players"] or not g["players"][aid]["alive"]:
                continue
            rk = g["players"][aid]["role"]
            if rk in {"doktor", "labarant", "qorbobo"}:
                healed.add(tid)
            elif rk in {"don", "qotil", "yollanma", "robingud"}:
                kills.setdefault(tid, rk)
            elif rk in {"komissar", "aygoqchi"} and tid in g["players"]:
                try:
                    await bot.send_message(aid, f"🔍 Tekshiruv natijasi: <b>{esc(g['players'][tid]['name'])}</b> — {ROLES_DICT[g['players'][tid]['role']][1]}")
                except Exception:
                    pass

        events, deaths = [], []
        for vid, killer in kills.items():
            if vid not in g["players"]:
                continue
            if vid in healed:
                events.append(f"💉 Doktor {format_user_link(vid, g['players'][vid]['name'])} ni o'limdan saqlab qoldi!")
            elif await use_protection(vid, "shield"):
                events.append(f"🛡️ {format_user_link(vid, g['players'][vid]['name'])} ning himoyasi hayotini saqlab qoldi!")
            else:
                g["players"][vid]["alive"] = False
                deaths.append(f"Tunda {ROLES_DICT[g['players'][vid]['role']][1]} {format_user_link(vid, g['players'][vid]['name'])}...\n"
                              f"vaxshiylarcha o'ldirildi. Aytishlaricha, unikiga {ROLES_DICT[killer][1]} kelgan.")

        await bot.send_photo(cid, photo=DAY_PHOTO_URL, caption=f"{pe('e_day')} <b>{g['night_num']}-kun boshlandi.</b>")
        if deaths:
            await bot.send_message(cid, "Tunda o'ldirilganlar:\n\n" + "\n\n".join(deaths))
        if events:
            await bot.send_message(cid, "\n".join(events))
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
                await bot.send_message(cid, f"Aholidan kimdir {ROLES_DICT[p['role']][1]} {format_user_link(uid, p['name'])} o'limidan oldin:\n"
                                            "\"Men o'yin paytida boshqa uxlamayma-a-a-a-a-a-an!\" - deb qichqirganini eshitgan.")

        # G'olibni tekshirish
        alive_now = [(u, p) for u, p in g["players"].items() if p["alive"]]
        mafias = [u for u, p in alive_now if ROLES_DICT[p["role"]][2] == "mafia"]
        others = [u for u, p in alive_now if ROLES_DICT[p["role"]][2] != "mafia"]
        win_team = "town" if not mafias else ("mafia" if len(mafias) >= len(others) else None)
        if win_team:
            for uid, p in g["players"].items():
                won = ROLES_DICT[p["role"]][2] == win_team
                sub_2x = 2 if await check_2x_sub(bot, uid) else 1
                rew = (win_base if won else play_base) * sub_2x * pro_mult
                pts = (b_win if won else b_play) * sub_2x * pro_mult
                await record_game_result(uid, p["name"], cid, g["chat_title"], won, rew, pts)
            await set_cfg("games_total", str(int(await get_cfg("games_total")) + 1))
            await bot.send_message(cid, f"{pe('e_win')} <b>O'yin tugadi!</b> G'olib jamoa: <b>{'🕊 Tinch aholi' if win_team == 'town' else '🔫 Mafiya'}</b>!")
            active_games.pop(cid, None)
            return

        # Kunduzgi ovoz berish
        g["phase"] = "day"
        g["votes"] = {}
        await bot.send_message(cid, game_alive_block(alive_now, f"⚖️ Ovoz berishga {cfg['day_sec']} soniya qoldi."), reply_markup=bot_kb)
        for uid, _ in alive_now:
            v_rows = [[btn(tp["name"], callback_data=f"dvote:{cid}:{tu}")] for tu, tp in alive_now if tu != uid]
            v_rows.append([btn("🤐 Ovoz bermaslik", callback_data=f"dvote:{cid}:0", style="danger")])
            try:
                await bot.send_message(uid, "⚖️ <b>Kimni osish kerakligini tanlang:</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=v_rows))
            except Exception:
                pass

        await asyncio.sleep(cfg["day_sec"])
        if cid not in active_games:
            return

        cnt = Counter([t for t in g["votes"].values() if t != 0])
        if cnt:
            top_id, _ = cnt.most_common(1)[0]
            g["players"][top_id]["alive"] = False
            await bot.send_message(cid, f"⚖️ {format_user_link(top_id, g['players'][top_id]['name'])} kunduzgi yig'ilishda osildi! U — <b>{ROLES_DICT[g['players'][top_id]['role']][1]}</b> edi.")
        else:
            await bot.send_message(cid, "🤷‍♂️ Hech kim osilmadi.")

        alive_after = [(u, p) for u, p in g["players"].items() if p["alive"]]
        mafias = [u for u, p in alive_after if ROLES_DICT[p["role"]][2] == "mafia"]
        others = [u for u, p in alive_after if ROLES_DICT[p["role"]][2] != "mafia"]
        win_team = "town" if not mafias else ("mafia" if len(mafias) >= len(others) else None)
        if win_team:
            for uid, p in g["players"].items():
                won = ROLES_DICT[p["role"]][2] == win_team
                sub_2x = 2 if await check_2x_sub(bot, uid) else 1
                rew = (win_base if won else play_base) * sub_2x * pro_mult
                pts = (b_win if won else b_play) * sub_2x * pro_mult
                await record_game_result(uid, p["name"], cid, g["chat_title"], won, rew, pts)
            await set_cfg("games_total", str(int(await get_cfg("games_total")) + 1))
            await bot.send_message(cid, f"{pe('e_win')} <b>O'yin tugadi!</b> G'olib jamoa: <b>{'🕊 Tinch aholi' if win_team == 'town' else '🔫 Mafiya'}</b>!")
            active_games.pop(cid, None)
            return

# ==========================================
# SUPER ADMIN PANEL (/ADMIN)
# ==========================================
class AdminState(StatesGroup):
    waiting_input = State()
    post_content = State()

def admin_main_kb() -> InlineKeyboardMarkup:
    be = "ON ✅" if BTN_EMOJI_ENABLED else "OFF ❌"
    return InlineKeyboardMarkup(inline_keyboard=[
        [btn("📊 Statistika (Alohida)", callback_data="adm:stat_menu"), btn("📢 Post yuborish", callback_data="adm:post", style="primary")],
        [btn("💲 Narxlar va Kurslar", callback_data="adm:prices", style="success"), btn("⏱ Vaqtlar sozlamasi", callback_data="adm:timers")],
        [btn("👥 Guruhlar (PRO)", callback_data="adm:groups"), btn("🎮 Faol o'yinlar", callback_data="adm:games")],
        [btn("👮 Adminlar", callback_data="adm:admins"), btn("📌 Majburiy kanallar", callback_data="adm:channels")],
        [btn("📢 News kanal ulash", callback_data="admform:news_channel"), btn("💰 Balans / VIP", callback_data="adm:give", style="success")],
        [btn("🔍 Foydalanuvchi", callback_data="adm:find"), btn("🛠 Texnik rejim", callback_data="adm:maint")],
        [btn("✨ Premium Emojilar", callback_data="adm:emojis"), btn(f"🔘 Tugma Emoji: {be}", callback_data="adm:tog_be")],
        [btn("🚫 Ban / Unban", callback_data="adm:ban", style="danger"), btn("🔄 Hammani Reset", callback_data="adm:reset_ask", style="danger")],
        [btn("💾 Bazani yuklash", callback_data="adm:backup")],
    ])

@admin_router.message(Command("admin"), F.chat.type == "private")
async def cmd_admin(message: Message, state: FSMContext):
    if not await is_admin(message.from_user.id):
        return
    await state.clear()
    await message.answer(f"{pe('e_cfg')} <b>TRECK MAFIYA — Super Admin Panel</b>", reply_markup=admin_main_kb())

@admin_router.callback_query(F.data == "adm:home")
async def cb_adm_home(call: CallbackQuery, state: FSMContext):
    if not await is_admin(call.from_user.id):
        return
    await state.clear()
    await call.message.edit_text(f"{pe('e_cfg')} <b>TRECK MAFIYA — Super Admin Panel</b>", reply_markup=admin_main_kb())

@admin_router.callback_query(F.data == "adm:tog_be")
async def cb_adm_tog_be(call: CallbackQuery):
    global BTN_EMOJI_ENABLED
    BTN_EMOJI_ENABLED = not BTN_EMOJI_ENABLED
    await set_cfg("btn_emoji_on", "1" if BTN_EMOJI_ENABLED else "0")
    await call.message.edit_reply_markup(reply_markup=admin_main_kb())
    await call.answer(f"Tugma emojilari: {'YOQILDI' if BTN_EMOJI_ENABLED else 'OCHIRILDI'}")

@admin_router.callback_query(F.data == "adm:emojis")
async def cb_adm_emojis(call: CallbackQuery):
    rows = [[btn(lbl, callback_data=f"setem:{k}")] for k, lbl in EMOJI_LABELS.items()]
    rows.append([btn("⬅️ Orqaga", callback_data="adm:home", style="danger")])
    await call.message.edit_text("✨ <b>Qaysi joyning Premium emojisini o'zgartirmoqchisiz?</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))

@admin_router.callback_query(F.data.startswith("setem:"))
async def cb_setem(call: CallbackQuery, state: FSMContext):
    key = call.data.split(":", 1)[1]
    await state.set_state(AdminState.waiting_input)
    await state.update_data(act=f"em_{key}")
    await call.message.edit_text(f"✨ <b>{EMOJI_LABELS.get(key, key)}</b> uchun yangi <b>Telegram Premium emoji</b> yuboring:")

@admin_router.callback_query(F.data == "adm:groups")
async def cb_adm_groups(call: CallbackQuery):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        rows = await (await db.execute("SELECT * FROM group_settings ORDER BY pro DESC, bank_olmos DESC LIMIT 25")).fetchall()
    pro_price = await get_cfg("pro_group_price")
    kb_rows = [[btn(f"{'👑 PRO' if g['pro'] else '▫️ Oddiy'} | {g['title'] or g['chat_id']} ({g['bank_olmos']}💎)"[:38], callback_data=f"admgrp:{g['chat_id']}", style="success" if g["pro"] else None)] for g in rows]
    kb_rows.append([btn(f"💲 PRO guruh narxi ({pro_price} 💎)", callback_data="acfg:pro_group_price", style="primary")])
    kb_rows.append([btn("⬅️ Orqaga", callback_data="adm:home", style="danger")])
    await call.message.edit_text("👥 <b>Guruhlar (PRO sotish va boshqarish):</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=kb_rows))

@admin_router.callback_query(F.data.startswith("admgrp:"))
async def cb_adm_grp_toggle(call: CallbackQuery):
    cid = int(call.data.split(":")[1])
    link = ""
    try:
        ch = await call.bot.get_chat(cid)
        link = f"https://t.me/{ch.username}" if ch.username else (await call.bot.create_chat_invite_link(cid)).invite_link
    except Exception:
        pass
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE group_settings SET pro = 1 - pro, invite_link = COALESCE(NULLIF(?, ''), invite_link) WHERE chat_id = ?", (link, cid))
        await db.commit()
    await call.answer("✅ Guruh PRO holati yangilandi!")
    await cb_adm_groups(call)

@admin_router.callback_query(F.data == "adm:stat_menu")
async def cb_adm_stat_menu(call: CallbackQuery):
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [btn("📊 Umumiy va Iqtisodiyot", callback_data="ast:gen", style="primary")],
        [btn("🕐 Bugungi TOP 10", callback_data="ast:p_1"), btn("📅 Haftalik TOP 10", callback_data="ast:p_7")],
        [btn("📆 30 kunlik TOP 10", callback_data="ast:p_30"), btn("💰 Boylar ($, 💎)", callback_data="ast:rich", style="success")],
        [btn("👥 Gr: Kunlik", callback_data="ast:g_day"), btn("👥 Gr: Haftalik", callback_data="ast:g_week")],
        [btn("👥 Gr: Oylik", callback_data="ast:g_month"), btn("👥 Gr: Hammasi", callback_data="ast:g_all")],
        [btn("⬅️ Orqaga", callback_data="adm:home", style="danger")],
    ])
    await call.message.edit_text("📊 <b>Alohida Statistika:</b>", reply_markup=kb)

@admin_router.callback_query(F.data.startswith("ast:"))
async def cb_ast_view(call: CallbackQuery):
    kind = call.data.split(":")[1]
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [btn("📢 News kanalga yuborish", callback_data="ast_news", style="success")],
        [btn("⬅️ Orqaga", callback_data="adm:stat_menu", style="danger")],
    ])
    if kind == "gen":
        async with aiosqlite.connect(DB_PATH) as db:
            u_all = (await (await db.execute("SELECT COUNT(*) FROM users")).fetchone())[0]
            sum_d = (await (await db.execute("SELECT COALESCE(SUM(dollar), 0) FROM users")).fetchone())[0]
            sum_o = (await (await db.execute("SELECT COALESCE(SUM(olmos), 0) FROM users")).fetchone())[0]
            g_all = (await (await db.execute("SELECT COUNT(*) FROM group_settings")).fetchone())[0]
            g_pro = (await (await db.execute("SELECT COUNT(*) FROM group_settings WHERE pro = 1")).fetchone())[0]
        text = f"📊 <b>UMUMIY STATISTIKA</b>\n\n👤 Odamlar: <b>{u_all}</b>\n💵 Jami Dollar: <b>{sum_d:,}</b>\n💎 Jami Olmos: <b>{sum_o:,}</b>\n👥 Guruhlar: <b>{g_all}</b> (👑 PRO: <b>{g_pro}</b>)\n🎮 O'yinlar: <b>{await get_cfg('games_total')}</b>"
    elif kind.startswith("p_"):
        text = await build_player_ball_top(int(kind.split("_")[1]))
    elif kind == "rich":
        text = await build_rich_top()
    else:
        text = await build_group_ball_top(kind.split("_")[1])
    await call.message.edit_text(text, reply_markup=kb)

@admin_router.callback_query(F.data == "ast_news")
async def cb_ast_news(call: CallbackQuery):
    news_ch = await get_cfg("news_channel")
    try:
        await call.bot.send_message(news_ch, call.message.html_text)
        await call.answer(f"✅ {news_ch} kanaliga yuborildi!", show_alert=True)
    except Exception as e:
        await call.answer(f"❌ Xato: {e}", show_alert=True)

@admin_router.callback_query(F.data == "adm:prices")
async def cb_adm_prices(call: CallbackQuery):
    keys = ["pro_group_price", "coin_win", "coin_play", "ball_win", "ball_play", "shop_item_price", "hero_price", "para_price", "divorce_price", "rate_o2d", "rate_d2o"]
    rows = [[btn(f"{CFG_LABELS[k]} ({await get_cfg(k)})", callback_data=f"acfg:{k}")] for k in keys]
    rows.append([btn("⬅️ Orqaga", callback_data="adm:home", style="danger")])
    await call.message.edit_text("💲 <b>Narxlar va Kurslar sozlamasi:</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))

@admin_router.callback_query(F.data == "adm:timers")
async def cb_adm_timers(call: CallbackQuery):
    keys = ["def_night", "def_day", "def_confirm"]
    rows = [[btn(f"{CFG_LABELS[k]} ({await get_cfg(k)}s)", callback_data=f"acfg:{k}")] for k in keys]
    rows.append([btn("⬅️ Orqaga", callback_data="adm:home", style="danger")])
    await call.message.edit_text("⏱ <b>Vaqtlar sozlamasi:</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))

@admin_router.callback_query(F.data.startswith("acfg:"))
async def cb_acfg_ask(call: CallbackQuery, state: FSMContext):
    key = call.data.split(":", 1)[1]
    await state.set_state(AdminState.waiting_input)
    await state.update_data(act=f"cfg_{key}")
    await call.message.edit_text(f"✍️ <b>{CFG_LABELS.get(key, key)}</b> uchun yangi qiymatni yuboring:")

@admin_router.callback_query(F.data == "adm:games")
async def cb_adm_games(call: CallbackQuery):
    rows = [[btn(f"🛑 {g['chat_title'][:22]}", callback_data=f"astop:{cid}", style="danger")] for cid, g in active_games.items()]
    rows.append([btn("⬅️ Orqaga", callback_data="adm:home", style="danger")])
    await call.message.edit_text(f"🎮 <b>Faol o'yinlar: {len(active_games)}</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))

@admin_router.callback_query(F.data.startswith("astop:"))
async def cb_astop(call: CallbackQuery):
    active_games.pop(int(call.data.split(":")[1]), None)
    await call.answer("🛑 To'xtatildi!")
    await cb_adm_games(call)

@admin_router.callback_query(F.data == "adm:admins")
async def cb_adm_admins(call: CallbackQuery):
    async with aiosqlite.connect(DB_PATH) as db:
        rows = await (await db.execute("SELECT user_id FROM admins")).fetchall()
    lst = "\n".join([f"• <code>{r[0]}</code>" for r in rows]) or "Qo'shimcha adminlar yo'q."
    kb = [[btn("➕ Admin qo'shish", callback_data="admform:add_admin", style="success"), btn("➖ Olish", callback_data="admform:del_admin", style="danger")], [btn("⬅️ Orqaga", callback_data="adm:home", style="danger")]]
    await call.message.edit_text(f"👮 <b>Adminlar:</b>\n👑 Egasi: <code>{OWNER_ID}</code>\n{lst}", reply_markup=InlineKeyboardMarkup(inline_keyboard=kb))

@admin_router.callback_query(F.data == "adm:channels")
async def cb_adm_channels(call: CallbackQuery):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        rows = await (await db.execute("SELECT * FROM channels")).fetchall()
    kb = [[btn(f"❌ {ch['link']}", callback_data=f"chdel:{ch['chat_id']}", style="danger")] for ch in rows]
    kb.append([btn("➕ Kanal qo'shish", callback_data="admform:add_ch", style="success")])
    kb.append([btn("⬅️ Orqaga", callback_data="adm:home", style="danger")])
    await call.message.edit_text("📌 <b>Majburiy kanallar:</b>", reply_markup=InlineKeyboardMarkup(inline_keyboard=kb))

@admin_router.callback_query(F.data.startswith("chdel:"))
async def cb_chdel(call: CallbackQuery):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM channels WHERE chat_id = ?", (call.data.split(":", 1)[1],))
        await db.commit()
    await cb_adm_channels(call)

@admin_router.callback_query(F.data == "adm:maint")
async def cb_adm_maint(call: CallbackQuery):
    nv = "0" if await get_cfg("maintenance") == "1" else "1"
    await set_cfg("maintenance", nv)
    await call.answer(f"Texnik rejim: {'YOQILDI' if nv == '1' else 'OCHIRILDI'}", show_alert=True)

@admin_router.callback_query(F.data == "adm:reset_ask")
async def cb_adm_reset_ask(call: CallbackQuery):
    kb = InlineKeyboardMarkup(inline_keyboard=[[btn("✅ HA, HAMMANI NOLLASH", callback_data="adm:reset_go", style="danger")], [btn("⬅️ Orqaga", callback_data="adm:home", style="success")]])
    await call.message.edit_text("⚠️ <b>Barcha o'yinchilarning pul, olmos va ballarini 0 ga tushirishni tasdiqlaysizmi?</b>", reply_markup=kb)

@admin_router.callback_query(F.data == "adm:reset_go")
async def cb_adm_reset_go(call: CallbackQuery):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE users SET dollar=0, olmos=0, wins=0, total_games=0, partner_id=NULL")
        await db.execute("DELETE FROM score_logs")
        await db.commit()
    await call.answer("🔄 Barcha foydalanuvchilar reset qilindi!", show_alert=True)
    await cb_adm_home(call, None)

@admin_router.callback_query(F.data == "adm:backup")
async def cb_adm_backup(call: CallbackQuery):
    src = sqlite3.connect(DB_PATH)
    dst = sqlite3.connect("backup.db")
    src.backup(dst)
    dst.close()
    src.close()
    await call.message.answer_document(FSInputFile("backup.db"), caption="💾 TRECK MAFIYA baza nusxasi")
    await call.answer()

@admin_router.callback_query(F.data == "adm:post")
async def cb_adm_post(call: CallbackQuery, state: FSMContext):
    await state.set_state(AdminState.post_content)
    await call.message.edit_text("📢 Barcha foydalanuvchi va guruhlarga yuboriladigan postni yuboring:")

@admin_router.message(AdminState.post_content)
async def msg_adm_post(message: Message, state: FSMContext):
    await state.clear()
    async with aiosqlite.connect(DB_PATH) as db:
        u_ids = [r[0] for r in await (await db.execute("SELECT user_id FROM users WHERE banned = 0")).fetchall()]
        g_ids = [r[0] for r in await (await db.execute("SELECT chat_id FROM group_settings")).fetchall()]
    ok = 0
    for tid in set(u_ids + g_ids):
        try:
            await message.bot.copy_message(tid, message.chat.id, message.message_id)
            ok += 1
        except Exception:
            pass
    await message.answer(f"✅ Post <b>{ok}</b> ta joyga yuborildi!", reply_markup=admin_main_kb())

@admin_router.callback_query(F.data.in_({"adm:give", "adm:find", "adm:ban"}))
async def cb_adm_qform(call: CallbackQuery, state: FSMContext):
    act = call.data.split(":")[1]
    await state.set_state(AdminState.waiting_input)
    await state.update_data(act=act)
    p = {"give": "💰 Format: <code>ID dollar olmos vip</code>", "find": "🔍 Foydalanuvchi ID yuboring:", "ban": "🚫 Ban/Unban ID yuboring:"}
    await call.message.edit_text(p[act])

@admin_router.callback_query(F.data.startswith("admform:"))
async def cb_adm_form(call: CallbackQuery, state: FSMContext):
    act = call.data.split(":")[1]
    await state.set_state(AdminState.waiting_input)
    await state.update_data(act=act)
    p = {"add_admin": "➕ Admin ID yuboring:", "del_admin": "➖ Admin ID yuboring:", "add_ch": "📌 Kanal @username yuboring:", "news_channel": "📢 News kanal @username yuboring:"}
    await call.message.edit_text(p[act])

@admin_router.message(AdminState.waiting_input)
async def msg_adm_input(message: Message, state: FSMContext):
    act = (await state.get_data())["act"]
    await state.clear()
    txt = (message.text or "").strip()
    try:
        if act.startswith("em_"):
            key = act[3:]
            eid, fb = "", "⭐"
            if message.entities:
                for ent in message.entities:
                    if ent.type == "custom_emoji" and ent.custom_emoji_id:
                        eid = ent.custom_emoji_id
                        fb = (message.text or "⭐")[ent.offset:ent.offset + ent.length] or "⭐"
                        break
            if not eid and txt.isdigit():
                eid = txt
            if not eid:
                return await message.answer("❌ Telegram Premium emoji yuboring!", reply_markup=admin_main_kb())
            await save_custom_emoji(key, eid, fb)
            return await message.answer(f"✅ Emoji yangilandi: <tg-emoji emoji-id=\"{eid}\">{fb}</tg-emoji>", reply_markup=admin_main_kb())
        elif act.startswith("cfg_"):
            await set_cfg(act[4:], txt)
            res = f"✅ Saqlandi: <b>{esc(txt)}</b>"
        elif act == "news_channel":
            await set_cfg("news_channel", txt)
            res = f"✅ News kanal ulandi: <b>{esc(txt)}</b>"
        else:
            async with aiosqlite.connect(DB_PATH) as db:
                db.row_factory = aiosqlite.Row
                if act == "add_admin":
                    await db.execute("INSERT OR IGNORE INTO admins (user_id) VALUES (?)", (int(txt),))
                    res = "✅ Admin qo'shildi!"
                elif act == "del_admin":
                    await db.execute("DELETE FROM admins WHERE user_id = ?", (int(txt),))
                    res = "✅ Admin o'chirildi!"
                elif act == "add_ch":
                    ch = await message.bot.get_chat(txt)
                    lnk = f"https://t.me/{ch.username}" if ch.username else (await message.bot.create_chat_invite_link(ch.id)).invite_link
                    await db.execute("INSERT OR REPLACE INTO channels (chat_id, link) VALUES (?, ?)", (str(ch.id), lnk))
                    res = f"✅ Kanal qo'shildi: {lnk}"
                elif act == "ban":
                    row = await (await db.execute("SELECT banned FROM users WHERE user_id = ?", (int(txt),))).fetchone()
                    nb = 1 - row["banned"]
                    await db.execute("UPDATE users SET banned = ? WHERE user_id = ?", (nb, int(txt)))
                    res = "🚫 Bloklandi!" if nb else "✅ Bandan chiqarildi!"
                elif act == "find":
                    row = await (await db.execute("SELECT * FROM users WHERE user_id = ?", (int(txt),))).fetchone()
                    res = f"👤 <b>{esc(row['full_name'])}</b>\n💵 {row['dollar']} | 💎 {row['olmos']} | 🏆 {row['wins']}/{row['total_games']}"
                elif act == "give":
                    parts = txt.split()
                    uid, d, o = int(parts[0]), int(parts[1]), int(parts[2])
                    v = int(parts[3]) if len(parts) > 3 else 0
                    await get_user(uid)
                    await db.execute("UPDATE users SET dollar = dollar + ?, olmos = olmos + ?, is_vip = MAX(is_vip, ?) WHERE user_id = ?", (d, o, v, uid))
                    res = f"✅ <code>{uid}</code> ga +{d} 💵 va +{o} 💎 berildi!"
                await db.commit()
    except Exception as e:
        res = f"❌ Xatolik: <code>{esc(e)}</code>"
    await message.answer(res, reply_markup=admin_main_kb())

async def set_cmds(bot: Bot):
    await bot.set_my_commands([
        BotCommand(command="start", description="Botni boshlash"),
        BotCommand(command="profile", description="Shaxsiy kabinet"),
        BotCommand(command="mypara", description="Mening parangiz"),
    ], scope=BotCommandScopeAllPrivateChats())
    await bot.set_my_commands([
        BotCommand(command="game", description="O'yin yaratish"),
        BotCommand(command="start", description="O'yinni boshlash"),
        BotCommand(command="stop", description="O'yinni to'xtatish"),
        BotCommand(command="give", description="Olmos o'tkazish (reply)"),
        BotCommand(command="money", description="Pul o'tkazish (reply)"),
        BotCommand(command="change", description="Random 50 kishilik giveaway"),
        BotCommand(command="gsend", description="Guruh balansiga olmos"),
        BotCommand(command="ginfo", description="Guruh balansi hisoboti"),
        BotCommand(command="geroyinfo", description="Geroy ma'lumoti (reply)"),
        BotCommand(command="para", description="Para so'rovi (reply)"),
        BotCommand(command="mypara", description="Mening parangiz"),
        BotCommand(command="dpara", description="Parani uzish"),
    ], scope=BotCommandScopeAllGroupChats())

async def main():
    await init_db()
    bot = Bot(token=BOT_TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = Dispatcher(storage=MemoryStorage())
    dp.include_router(admin_router)
    dp.include_router(router)
    await bot.delete_webhook(drop_pending_updates=True)
    await set_cmds(bot)
    await dp.start_polling(bot)

if __name__ == "__main__":
    asyncio.run(main())
