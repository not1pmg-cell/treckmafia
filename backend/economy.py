"""Write operations on the existing TRECK MAFIYA bot database (sherif_mafia.db).

Every operation runs in one short `BEGIN IMMEDIATE` transaction and uses the same
column formats, prices and settings as mafia.py, so the bot and the Mini App
always see the same balances.
"""
import json
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path

# Mini App field -> key inside users.protections / users.toggles in mafia.py
ITEMS = {
    'himoya': 'shield', 'hujjat': 'docs', 'qotildan_himoya': 'helmet', 'osishdan_himoya': 'vote',
    'miltiq': 'gun', 'doridan_himoya': 'pill', 'maska': 'mask', 'slip_himoya': 'slip',
    'geroy_himoya': 'hero_def', 'qora_materiya': 'dark', 'virus': 'virus',
}
ITEM_LABELS = {
    'himoya': '🛡 Himoya', 'hujjat': '📁 Hujjat', 'qotildan_himoya': '⛑ Qotildan himoya',
    'osishdan_himoya': '⚖️ Ovozdan himoya', 'miltiq': '🔫 Miltiq', 'doridan_himoya': '💊 Doridan himoya',
    'maska': '🎭 Maska', 'slip_himoya': '🪤 Slip', 'geroy_himoya': '🔰 Geroy himoyasi',
    'qora_materiya': '🌑 Qora materiya', 'virus': '🦠 Virus',
}
# Only these keys have an ON/OFF switch in the bot (DEFAULT_TOGGLES).
TOGGLES = ('himoya', 'hujjat', 'osishdan_himoya', 'doridan_himoya', 'maska', 'qotildan_himoya', 'slip_himoya', 'geroy_himoya')

DEFAULTS = {'shop_item_price': 1, 'hero_price': 90, 'rate_o2d': 1000, 'rate_d2o': 1500}
HERO = {'ball_price': 100, 'shield_price': 1200, 'reload_price': 1300, 'name_price': 2500}
# Same packs and payload format as cb_buy_olmos / ok_pay in mafia.py.
STAR_PACKS = {10: 25, 50: 100}
MAX_AMOUNT = 10**12


class EconomyError(Exception):
    def __init__(self, status, error):
        super().__init__(error)
        self.status, self.error = status, error


@contextmanager
def write(path):
    con = sqlite3.connect(Path(path).resolve(strict=True), timeout=10, isolation_level=None)
    con.row_factory = sqlite3.Row
    try:
        con.execute('PRAGMA busy_timeout=10000')
        con.execute('BEGIN IMMEDIATE')
        try:
            yield con
        except BaseException:
            con.execute('ROLLBACK')
            raise
        con.execute('COMMIT')
    finally:
        con.close()


def setting(c, key):
    row = c.execute('SELECT v FROM bot_settings WHERE k=?', (key,)).fetchone()
    try:
        return int(row[0]) if row else DEFAULTS[key]
    except (TypeError, ValueError):
        return DEFAULTS[key]


def jobj(value, default):
    try:
        data = json.loads(value or '')
    except (TypeError, ValueError):
        return default
    return data if isinstance(data, type(default)) else default


def user(c, uid):
    row = c.execute('SELECT * FROM users WHERE user_id=?', (uid,)).fetchone()
    if row is None:
        raise EconomyError(404, 'target_not_found')
    return dict(row)


def active_user(c, uid):
    u = user(c, uid)
    if u.get('banned'):
        raise EconomyError(403, 'banned')
    return u


def items(u):
    owned = jobj(u.get('protections'), {})
    return {field: max(0, int(owned.get(key, 0) or 0)) for field, key in ITEMS.items()}


def profile_fields(u):
    games = int(u.get('total_games') or 0)
    wins = int(u.get('wins') or 0)
    return {'dollar': int(u.get('dollar') or 0), 'diamond': int(u.get('olmos') or 0),
            'games_count': games, 'wins': wins, 'losses': max(0, games - wins), **items(u)}


def add_tx(c, uid, text):
    row = c.execute('SELECT transactions FROM users WHERE user_id=?', (uid,)).fetchone()
    txs = jobj(row[0] if row else '[]', [])
    txs.insert(0, f'• {text}')
    c.execute('UPDATE users SET transactions=? WHERE user_id=?', (json.dumps(txs[:15], ensure_ascii=False), uid))


def amount(value, low=1, high=MAX_AMOUNT):
    if isinstance(value, bool):
        raise EconomyError(400, 'bad_amount')
    if isinstance(value, str) and re.fullmatch(r'\s*\d{1,13}\s*', value):
        value = int(value)
    if type(value) is not int or not low <= value <= high:
        raise EconomyError(400, 'bad_amount')
    return value


def spend(c, uid, dollar=0, diamond=0):
    cur = c.execute('UPDATE users SET dollar=dollar-?, olmos=olmos-? WHERE user_id=? AND dollar>=? AND olmos>=?',
                    (dollar, diamond, uid, dollar, diamond))
    if cur.rowcount != 1:
        raise EconomyError(409, 'not_enough_balance')


def done(c, uid, **extra):
    return {'ok': True, 'profile': profile_fields(user(c, uid)), **extra}


# ---------------- shop / protections ----------------
def shop_items(c):
    price = setting(c, 'shop_item_price')
    return [{'key': f, 'label': ITEM_LABELS[f], 'price': price, 'currency': 'diamond'} for f in ITEMS]


def buy(c, uid, p):
    field = p.get('item_key')
    if field not in ITEMS:
        raise EconomyError(400, 'unknown_item')
    u = active_user(c, uid)
    price = setting(c, 'shop_item_price')
    spend(c, uid, diamond=price)
    owned = jobj(u.get('protections'), {})
    owned[ITEMS[field]] = int(owned.get(ITEMS[field], 0) or 0) + 1
    c.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(owned), uid))
    add_tx(c, uid, f'Do‘kon: {ITEM_LABELS[field]} (-{price} 💎)')
    return done(c, uid)


def toggle_protection(c, uid, p):
    field = p.get('field')
    if field not in TOGGLES:
        raise EconomyError(400, 'unknown_item')
    u = active_user(c, uid)
    toggles = jobj(u.get('toggles'), {})
    key = ITEMS[field]
    toggles[key] = not toggles.get(key, True)
    c.execute('UPDATE users SET toggles=? WHERE user_id=?', (json.dumps(toggles), uid))
    return {'ok': True, 'field': field, 'on': toggles[key]}


def protections(u):
    toggles = jobj(u.get('toggles'), {})
    return [{'field': f, 'label': ITEM_LABELS[f], 'on': bool(toggles.get(ITEMS[f], True))} for f in TOGGLES]


# ---------------- exchange ----------------
def exchange(c, uid, route, p):
    count = amount(p.get('count'), 1, 10000)
    active_user(c, uid)
    if route == 'sell_diamond_for_dollar':
        gain = count * setting(c, 'rate_o2d')
        spend(c, uid, diamond=count)
        c.execute('UPDATE users SET dollar=dollar+? WHERE user_id=?', (gain, uid))
        add_tx(c, uid, f'Almashtirish: -{count} 💎 → +{gain:,} 💵')
    else:
        cost = count * setting(c, 'rate_d2o')
        spend(c, uid, dollar=cost)
        c.execute('UPDATE users SET olmos=olmos+? WHERE user_id=?', (count, uid))
        add_tx(c, uid, f'Almashtirish: +{count} 💎 ← -{cost:,} 💵')
    return done(c, uid)


def rates(c):
    return {'sell': setting(c, 'rate_o2d'), 'buy': setting(c, 'rate_d2o')}


# ---------------- hero ----------------
def hero(c, u):
    if not u.get('has_hero'):
        return {'has_geroy': False, 'diamond_price': setting(c, 'hero_price'), 'stars_price': None}
    level = int(u.get('hero_lvl') or 1)
    return {'has_geroy': True, 'geroy': {
        'name': u.get('hero_name') or 'Master', 'level': level,
        'patron': int(u.get('hero_charge') if u.get('hero_charge') is not None else 10),
        'himoya': int(u.get('hero_hp') if u.get('hero_hp') is not None else 30),
        'max_himoya': int(u.get('hero_max_hp') or 80), 'ball': int(u.get('hero_pts') or 0),
        'next_level_ball': (level + 1) * 1000, 'photo_url': '', **HERO}}


def buy_hero(c, uid):
    u = active_user(c, uid)
    if u.get('has_hero'):
        raise EconomyError(409, 'already_has_geroy')
    price = setting(c, 'hero_price')
    spend(c, uid, diamond=price)
    c.execute('UPDATE users SET has_hero=1 WHERE user_id=?', (uid,))
    add_tx(c, uid, f'Geroy sotib olindi (-{price} 💎)')
    return done(c, uid, **hero(c, user(c, uid)))


def hero_action(c, uid, p):
    u = active_user(c, uid)
    if not u.get('has_hero'):
        raise EconomyError(409, 'no_geroy')
    action = p.get('action')
    if action == 'reload':
        if int(u.get('hero_charge') or 0) >= 10:
            raise EconomyError(409, 'already_max')
        spend(c, uid, dollar=HERO['reload_price'])
        c.execute('UPDATE users SET hero_charge=10 WHERE user_id=?', (uid,))
        add_tx(c, uid, f'Geroy zaryadi (-{HERO["reload_price"]:,} 💵)')
    elif action == 'shield':
        if int(u.get('hero_hp') or 0) >= int(u.get('hero_max_hp') or 80):
            raise EconomyError(409, 'already_max')
        spend(c, uid, dollar=HERO['shield_price'])
        c.execute('UPDATE users SET hero_hp=hero_max_hp WHERE user_id=?', (uid,))
        add_tx(c, uid, f'Geroy himoyasi (-{HERO["shield_price"]:,} 💵)')
    elif action == 'ball':
        spend(c, uid, diamond=HERO['ball_price'])
        pts = int(u.get('hero_pts') or 0) + 1000
        c.execute('UPDATE users SET hero_pts=?, hero_lvl=? WHERE user_id=?', (pts, max(1, pts // 1000), uid))
        add_tx(c, uid, f'Geroy +1000 ball (-{HERO["ball_price"]} 💎)')
    elif action == 'rename':
        name = ' '.join(str(p.get('name') or '').split())[:25]
        if not name:
            raise EconomyError(400, 'bad_name')
        spend(c, uid, dollar=HERO['name_price'])
        c.execute('UPDATE users SET hero_name=? WHERE user_id=?', (name, uid))
        add_tx(c, uid, f'Geroy nomi o‘zgardi (-{HERO["name_price"]:,} 💵)')
    else:
        raise EconomyError(400, 'unknown_action')
    return done(c, uid, geroy=hero(c, user(c, uid))['geroy'])


# ---------------- users / transfer / para ----------------
def find_target(c, uid, p):
    kind = p.get('target_type')
    if kind == 'para':
        pid = user(c, uid).get('partner_id')
        if not pid:
            raise EconomyError(409, 'no_para')
        return user(c, int(pid))
    if kind == 'id':
        raw = str(p.get('target_user_id', '')).strip()
        if not re.fullmatch(r'\d{1,15}', raw):
            raise EconomyError(400, 'bad_target')
        row = c.execute('SELECT * FROM users WHERE user_id=?', (int(raw),)).fetchone()
    elif kind == 'username':
        name = str(p.get('username', '')).strip().lstrip('@')
        if not re.fullmatch(r'[A-Za-z0-9_]{3,32}', name):
            raise EconomyError(400, 'bad_target')
        row = c.execute('SELECT * FROM users WHERE lower(username)=lower(?) ORDER BY user_id LIMIT 1', (name,)).fetchone()
    else:
        raise EconomyError(400, 'bad_target')
    if row is None:
        raise EconomyError(404, 'target_not_found')
    return dict(row)


def lookup(c, uid, p):
    t = find_target(c, uid, p)
    return {'ok': True, 'user': {'user_id': t['user_id'], 'full_name': t.get('full_name') or '',
                                 'username': t.get('username') or '', 'is_self': t['user_id'] == uid}}


def transfer(c, uid, p):
    me = active_user(c, uid)
    t = find_target(c, uid, p)
    if t['user_id'] == uid:
        raise EconomyError(400, 'self_transfer')
    if t.get('banned'):
        raise EconomyError(404, 'target_not_found')
    kind = p.get('kind')
    sender = me.get('full_name') or str(uid)
    receiver = t.get('full_name') or str(t['user_id'])
    if kind in ('dollar', 'diamond'):
        value = amount(p.get('amount'))
        col, icon = ('dollar', '💵') if kind == 'dollar' else ('olmos', '💎')
        spend(c, uid, **({'dollar': value} if kind == 'dollar' else {'diamond': value}))
        c.execute(f'UPDATE users SET {col}={col}+? WHERE user_id=?', (value, t['user_id']))
        add_tx(c, uid, f'{receiver} ga o‘tkazma (-{value:,} {icon})')
        add_tx(c, t['user_id'], f'{sender} dan o‘tkazma (+{value:,} {icon})')
    elif kind == 'item':
        field = p.get('field')
        if field not in ITEMS:
            raise EconomyError(400, 'unknown_item')
        key = ITEMS[field]
        mine = jobj(me.get('protections'), {})
        if int(mine.get(key, 0) or 0) < 1:
            raise EconomyError(409, 'not_enough_balance')
        theirs = jobj(t.get('protections'), {})
        mine[key] = int(mine[key]) - 1
        theirs[key] = int(theirs.get(key, 0) or 0) + 1
        c.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(mine), uid))
        c.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(theirs), t['user_id']))
        add_tx(c, uid, f'{receiver} ga {ITEM_LABELS[field]} berildi')
        add_tx(c, t['user_id'], f'{sender} dan {ITEM_LABELS[field]} keldi')
    else:
        raise EconomyError(400, 'bad_kind')
    return done(c, uid)


def para_break(c, uid):
    pid = active_user(c, uid).get('partner_id')
    if not pid:
        raise EconomyError(409, 'no_para')
    c.execute('UPDATE users SET partner_id=NULL WHERE user_id IN (?,?)', (uid, pid))
    return {'ok': True, 'refunded': False}


# ---------------- admin ----------------
def admin_user(c, u):
    return {'user_id': u['user_id'], 'full_name': u.get('full_name') or '', 'username': u.get('username') or '',
            'vip_active': bool(u.get('is_vip')), 'is_blocked': bool(u.get('banned')),
            'geroy_level': int(u.get('hero_lvl') or 1) if u.get('has_hero') else None,
            **profile_fields(u)}


def admin_search(c, p):
    q = str(p.get('query', '')).strip().lstrip('@')
    if re.fullmatch(r'\d{1,15}', q):
        row = c.execute('SELECT * FROM users WHERE user_id=?', (int(q),)).fetchone()
    elif re.fullmatch(r'[A-Za-z0-9_]{3,32}', q):
        row = c.execute('SELECT * FROM users WHERE lower(username)=lower(?) LIMIT 1', (q,)).fetchone()
    else:
        row = None
    if row is None:
        raise EconomyError(404, 'user_not_found')
    return {'ok': True, 'user': admin_user(c, dict(row))}


def admin_search_list(c, p):
    q = str(p.get('query', '')).strip().lstrip('@')[:64]
    if not q:
        return {'ok': True, 'users': []}
    like = '%' + q.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_') + '%'
    rows = c.execute("SELECT user_id,full_name,username FROM users WHERE full_name LIKE ? ESCAPE '\\' OR username LIKE ? ESCAPE '\\' ORDER BY user_id LIMIT 20", (like, like)).fetchall()
    return {'ok': True, 'users': [dict(r) for r in rows]}


def admin_adjust(c, admin_id, p):
    try:
        uid = int(p.get('user_id'))
    except (TypeError, ValueError):
        raise EconomyError(400, 'invalid_user_id')
    u = user(c, uid)

    def delta(v):
        if v in (None, '', 0):
            return 0
        if isinstance(v, bool) or not isinstance(v, int) or abs(v) > MAX_AMOUNT:
            raise EconomyError(400, 'bad_amount')
        return v
    d_dollar, d_diamond = delta(p.get('dollar_delta')), delta(p.get('diamond_delta'))
    if int(u.get('dollar') or 0) + d_dollar < 0 or int(u.get('olmos') or 0) + d_diamond < 0:
        raise EconomyError(409, 'negative_balance')
    c.execute('UPDATE users SET dollar=dollar+?, olmos=olmos+? WHERE user_id=?', (d_dollar, d_diamond, uid))
    item_deltas = p.get('item_deltas') or {}
    if not isinstance(item_deltas, dict):
        raise EconomyError(400, 'bad_amount')
    if item_deltas:
        owned = jobj(u.get('protections'), {})
        for field, v in item_deltas.items():
            if field not in ITEMS:
                raise EconomyError(400, 'unknown_item')
            new = int(owned.get(ITEMS[field], 0) or 0) + delta(v)
            if new < 0:
                raise EconomyError(409, 'negative_balance')
            owned[ITEMS[field]] = new
        c.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(owned), uid))
    if d_dollar or d_diamond:
        parts = [f'{d:+,} {i}' for d, i in ((d_dollar, '💵'), (d_diamond, '💎')) if d]
        add_tx(c, uid, 'Admin: ' + ', '.join(parts))
    return {'ok': True, 'user': admin_user(c, user(c, uid))}


def admin_block(c, admin_id, p, blocked):
    try:
        uid = int(p.get('user_id'))
    except (TypeError, ValueError):
        raise EconomyError(400, 'invalid_user_id')
    user(c, uid)
    if blocked and (uid == admin_id or c.execute('SELECT 1 FROM admins WHERE user_id=?', (uid,)).fetchone()):
        raise EconomyError(403, 'cannot_block_admin')
    c.execute('UPDATE users SET banned=? WHERE user_id=?', (int(blocked), uid))
    return {'ok': True}
