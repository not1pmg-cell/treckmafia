"""Shared state for the TRECK MAFIYA Mini App backend.

Two SQLite databases are used:
  * the web database (TRECK_DB) - everything that only the Mini App knows about;
  * the bot database (MAFIA_DB_PATH) - the live mafia.py database. Balances
    (dollar / olmos), protections, hero and partner live there, so the bot and
    the Mini App always show the same numbers. Writes to it are short
    BEGIN IMMEDIATE transactions on columns mafia.py itself uses.
When MAFIA_DB_PATH is empty (local development, tests) a private file with
the same schema is created next to the web database.
"""
import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone, date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Config:
    def __init__(self):
        self.reload()

    def reload(self):
        self.DB = Path(os.environ.get('TRECK_DB', str(ROOT / 'data/treck.sqlite3')))
        self.TOKEN = os.environ.get('BOT_TOKEN', '')
        self.ADMINS = {int(x.strip()) for x in os.environ.get('ADMIN_IDS', '').split(',') if x.strip().isdigit()}
        self.BOT_DB = os.environ.get('MAFIA_DB_PATH', '').strip()
        self.OWNER_USER = os.environ.get('OWNER_USER', '').strip().lstrip('@')


CFG = Config()
PREFIX = '/treck-webapp'


class ApiError(Exception):
    def __init__(self, status, error, **extra):
        super().__init__(error)
        self.status, self.error, self.extra = status, error, extra


def ok(**values):
    return {'ok': True, **values}


def now_ts():
    return int(time.time())


def stamp():
    return datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')


def today():
    return date.today().isoformat()


def clean(v, n=1000):
    return v.strip()[:n] if isinstance(v, str) else ''


def to_int(v, default=None):
    try:
        if isinstance(v, bool):
            return default
        if isinstance(v, (int,)):
            return v
        if isinstance(v, float) and v.is_integer():
            return int(v)
        if isinstance(v, str) and v.strip().lstrip('-').isdigit():
            return int(v.strip())
    except (ValueError, TypeError):
        pass
    return default


def json_obj(value, default):
    try:
        data = json.loads(value or '')
        return data if isinstance(data, type(default)) else default
    except (ValueError, TypeError):
        return default


# --------------------------------------------------------------------------- web DB
def web_path():
    return CFG.DB


@contextmanager
def web_db():
    path = web_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=15)
    con.row_factory = sqlite3.Row
    try:
        con.execute('PRAGMA foreign_keys=ON')
        con.execute('PRAGMA busy_timeout=15000')
        yield con
        con.commit()
    except BaseException:
        con.rollback()
        raise
    finally:
        con.close()


# --------------------------------------------------------------------------- bot DB
BOT_SCHEMA = """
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
);
CREATE TABLE IF NOT EXISTS group_settings (
    chat_id INTEGER PRIMARY KEY, title TEXT DEFAULT '', invite_link TEXT DEFAULT '',
    pro INTEGER DEFAULT 0, bank_olmos INTEGER DEFAULT 0, lang TEXT DEFAULT 'uz',
    night_sec INTEGER DEFAULT 45, day_sec INTEGER DEFAULT 30
);
CREATE TABLE IF NOT EXISTS score_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, full_name TEXT, chat_id INTEGER, chat_title TEXT, points INTEGER, log_date TEXT);
CREATE TABLE IF NOT EXISTS admins (user_id INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS channels (chat_id TEXT PRIMARY KEY, link TEXT);
CREATE TABLE IF NOT EXISTS bot_settings (k TEXT PRIMARY KEY, v TEXT);
"""

BOT_DEFAULTS = {
    'maintenance': '0', 'games_total': '0', 'pro_group_price': '50',
    'shop_item_price': '1', 'hero_price': '90', 'para_price': '20', 'divorce_price': '1000',
    'rate_o2d': '1000', 'rate_d2o': '1500',
}

DEFAULT_PROTS = {"shield": 0, "docs": 0, "vote": 0, "pill": 0, "mask": 0, "helmet": 0, "slip": 0,
                 "hero_def": 0, "gun": 0, "dark": 0, "virus": 0, "pumpkin": 0, "candy": 0}
DEFAULT_TOGGLES = {"shield": True, "docs": True, "vote": True, "pill": True, "mask": True, "helmet": True,
                   "slip": True, "hero_def": True, "active_role": True}

_local_lock = threading.Lock()
_bot_cols = {}


def bot_linked():
    return bool(CFG.BOT_DB)


def bot_path():
    if CFG.BOT_DB:
        return Path(CFG.BOT_DB)
    path = web_path().parent / 'bot-local.sqlite3'
    if not path.exists():
        with _local_lock:
            path.parent.mkdir(parents=True, exist_ok=True)
            c = sqlite3.connect(path)
            try:
                c.executescript(BOT_SCHEMA)
                c.commit()
            finally:
                c.close()
    return path


@contextmanager
def bot_db(write=False):
    """Connection to the bot database. write=True takes the write lock at once
    so read-check-update sequences on balances are atomic."""
    path = bot_path()
    if write:
        con = sqlite3.connect(path, timeout=15, isolation_level=None)
    else:
        con = sqlite3.connect(Path(path).resolve().as_uri() + '?mode=ro', uri=True, timeout=15, isolation_level=None)
    con.row_factory = sqlite3.Row
    try:
        con.execute('PRAGMA busy_timeout=15000')
        if write:
            con.execute('BEGIN IMMEDIATE')
        yield con
        if write:
            con.execute('COMMIT')
    except BaseException:
        if write:
            try:
                con.execute('ROLLBACK')
            except sqlite3.Error:
                pass
        raise
    finally:
        con.close()


def bot_columns(c, table='users'):
    key = (str(bot_path()), table)
    if key not in _bot_cols:
        _bot_cols[key] = {r[1] for r in c.execute(f'PRAGMA table_info({table})')}
    return _bot_cols[key]


def bot_has_table(c, table):
    return c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone() is not None


def setting(c, key, default=None):
    if default is None:
        default = BOT_DEFAULTS.get(key, '0')
    try:
        row = c.execute('SELECT v FROM bot_settings WHERE k=?', (key,)).fetchone()
    except sqlite3.Error:
        row = None
    return row[0] if row and row[0] is not None else default


def setting_int(c, key, default=None):
    try:
        return int(setting(c, key, None if default is None else str(default)))
    except (TypeError, ValueError):
        return int(default if default is not None else BOT_DEFAULTS.get(key, 0))


def account(c, uid):
    """Bot user row as dict. In linked mode a user must have pressed /start in the bot."""
    row = c.execute('SELECT * FROM users WHERE user_id=?', (uid,)).fetchone()
    if row is None:
        raise ApiError(409, 'open_bot_start_first')
    return dict(row)


def is_bot_admin(c, uid):
    try:
        return c.execute('SELECT 1 FROM admins WHERE user_id=?', (uid,)).fetchone() is not None
    except sqlite3.Error:
        return False


def add_tx(c, uid, text):
    """Same history format as mafia.py add_tx (newest first, 15 kept)."""
    if 'transactions' not in bot_columns(c):
        return
    row = c.execute('SELECT transactions FROM users WHERE user_id=?', (uid,)).fetchone()
    txs = json_obj(row[0] if row else '[]', [])
    txs.insert(0, f'• {text}')
    c.execute('UPDATE users SET transactions=? WHERE user_id=?', (json.dumps(txs[:15], ensure_ascii=False), uid))


def change_balance(c, uid, dollar=0, olmos=0, note=None):
    """Atomic balance change inside a write transaction. Raises not_enough_balance."""
    dollar, olmos = int(dollar), int(olmos)
    cur = c.execute('UPDATE users SET dollar=COALESCE(dollar,0)+?, olmos=COALESCE(olmos,0)+? '
                    'WHERE user_id=? AND COALESCE(dollar,0)+?>=0 AND COALESCE(olmos,0)+?>=0',
                    (dollar, olmos, uid, dollar, olmos))
    if cur.rowcount != 1:
        if c.execute('SELECT 1 FROM users WHERE user_id=?', (uid,)).fetchone() is None:
            raise ApiError(404, 'target_not_found')
        raise ApiError(400, 'not_enough_balance')
    if note:
        add_tx(c, uid, note)


def balances(c, uid):
    row = c.execute('SELECT dollar,olmos FROM users WHERE user_id=?', (uid,)).fetchone()
    return {'dollar': int(row['dollar'] or 0) if row else 0, 'diamond': int(row['olmos'] or 0) if row else 0}


# Mini App field name -> mafia.py protections key
PROTECTION_FIELDS = {'himoya': 'shield', 'hujjat': 'docs', 'qotildan_himoya': 'helmet', 'osishdan_himoya': 'vote',
                     'miltiq': 'gun', 'doridan_himoya': 'pill', 'maska': 'mask', 'slip_himoya': 'slip',
                     'geroy_himoya': 'hero_def', 'qora_materiya': 'dark', 'virus': 'virus'}
PROTECTION_LABELS = {'himoya': '🛡 Himoya', 'hujjat': '📁 Hujjat', 'qotildan_himoya': '⛑ Qotildan himoya',
                     'osishdan_himoya': '⚖ Ovozdan himoya', 'miltiq': '🔫 Miltiq', 'doridan_himoya': '💊 Doridan himoya',
                     'maska': '🎭 Maska', 'slip_himoya': '🪤 Slip', 'geroy_himoya': '🔰 Geroy himoyasi',
                     'qora_materiya': '🌑 Qora materiya', 'virus': '🦠 Virus'}


def protections(acc):
    return {**DEFAULT_PROTS, **json_obj(acc.get('protections'), {})}


def toggles(acc):
    return {**DEFAULT_TOGGLES, **json_obj(acc.get('toggles'), {})}


# --------------------------------------------------------------------------- kv store (web DB)
def kv_get(c, key, default=None):
    row = c.execute('SELECT v FROM kv WHERE k=?', (key,)).fetchone()
    if not row:
        return default
    try:
        return json.loads(row[0])
    except ValueError:
        return default


def kv_set(c, key, value):
    c.execute('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', (key, json.dumps(value, ensure_ascii=False)))


# --------------------------------------------------------------------------- web users
def web_user(c, uid):
    row = c.execute('SELECT * FROM users WHERE id=?', (uid,)).fetchone()
    return dict(row) if row else None


def display_name(c, uid, bot=None):
    u = web_user(c, uid)
    if u:
        return u['full_name']
    if bot is not None:
        r = bot.execute('SELECT full_name FROM users WHERE user_id=?', (uid,)).fetchone()
        if r and r[0]:
            return r[0]
    else:
        with bot_db() as b:
            r = b.execute('SELECT full_name FROM users WHERE user_id=?', (uid,)).fetchone()
            if r and r[0]:
                return r[0]
    return 'Player'


def find_user(query, uid_self=None):
    """Find a bot user by numeric id or @username. Returns dict(user_id, full_name, username) or None."""
    q = clean(str(query or ''), 64).lstrip('@')
    if not q:
        return None
    with bot_db() as b:
        if q.isdigit():
            r = b.execute('SELECT user_id,full_name,username FROM users WHERE user_id=?', (int(q),)).fetchone()
        else:
            r = b.execute('SELECT user_id,full_name,username FROM users WHERE lower(username)=lower(?)', (q,)).fetchone()
    if r:
        return {'user_id': r['user_id'], 'full_name': r['full_name'] or 'Player', 'username': r['username'] or ''}
    with web_db() as c:
        if q.isdigit():
            r = c.execute('SELECT id,full_name,username FROM users WHERE id=?', (int(q),)).fetchone()
        else:
            r = c.execute('SELECT id,full_name,username FROM users WHERE lower(username)=lower(?)', (q,)).fetchone()
    if r and not bot_linked():
        return {'user_id': r['id'], 'full_name': r['full_name'], 'username': r['username']}
    return None


def ensure_local_account(uid, name, username):
    """Without a linked bot DB every Mini App user gets a local bot row."""
    if bot_linked():
        return
    with bot_db(write=True) as b:
        b.execute("INSERT OR IGNORE INTO users(user_id,full_name,username,joined,protections,toggles) VALUES(?,?,?,?,?,?)",
                  (uid, name or 'Player', username or '', today(), json.dumps(DEFAULT_PROTS), json.dumps(DEFAULT_TOGGLES)))


# --------------------------------------------------------------------------- route registry
ROUTES = {}


def route(*names, admin=False, staff=False, tm=False):
    """Register a handler fn(x) for one or more API route names.
    admin: owner/bot admins only. staff: admins + support operators.
    tm: admins + tournament managers. Routes named admin* are admin-only by default."""
    def deco(fn):
        for n in names:
            ROUTES[n] = (fn, admin, staff, tm)
        return fn
    return deco


class Ctx:
    """Per-request context handed to every handler."""
    def __init__(self, uid, tg_user, payload, c, is_admin, is_operator, is_owner, route=''):
        self.route = route
        self.uid = uid
        self.tg = tg_user
        self.p = payload
        self.c = c                      # web DB connection
        self.admin = is_admin
        self.operator = is_operator
        self.owner = is_owner
        self.tm_lang = None
        self.name = ' '.join(filter(None, [clean(tg_user.get('first_name'), 100), clean(tg_user.get('last_name'), 100)])) or 'Player'
        self.username = clean(tg_user.get('username'), 64)

    def int(self, key, default=None, lo=None, hi=None, err='bad_amount'):
        v = to_int(self.p.get(key), default)
        if v is None or (lo is not None and v < lo) or (hi is not None and v > hi):
            raise ApiError(400, err)
        return v

    def str(self, key, n=1000):
        return clean(self.p.get(key), n)
