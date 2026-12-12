"""Profile, wallet, shop, VIP, daily reward, transfers, Stars invoices, stats."""
import json
import math
import re
import secrets
import time
from datetime import date, timedelta

from . import tg
from .core import (ROOT, ApiError, ok, route, bot_db, web_db, account, balances, change_balance, add_tx, setting_int,
                   setting, json_obj, protections, toggles, PROTECTION_FIELDS, PROTECTION_LABELS, DEFAULT_TOGGLES,
                   find_user, clean, to_int, today, now_ts, stamp, bot_columns, kv_get)

UI = json.loads((ROOT / 'backend/ui.json').read_text())
UI.update(json.loads((ROOT / 'backend/ui_extra.json').read_text()))
ROLES = json.loads((ROOT / 'backend/roles.json').read_text())

VIP_PLANS = {7: (8, 50), 14: (15, 100), 30: (30, 200)}          # days -> (diamond, stars)
DIAMOND_STAR_PACKS = {10: 70, 30: 200, 70: 450, 250: 1300}
DOLLAR_STAR_PACKS = {1275: 7, 12750: 70, 38250: 200}
HERO_STARS = 450
TRANSFER_FEE = 10
MIN_DOLLAR_TRANSFER = 100

SHOP_ITEMS = [  # Mini App key, mafia.py key, label (same items as the bot's /shop)
    ('himoya', 'shield', '🛡 Himoya'), ('hujjat', 'docs', '📁 Hujjat'),
    ('osishdan_himoya', 'vote', '⚖️ Ovozdan himoya'), ('miltiq', 'gun', '🔫 Miltiq'),
    ('doridan_himoya', 'pill', '💊 Doridan himoya'), ('maska', 'mask', '🎭 Maska'),
    ('qotildan_himoya', 'helmet', '⛑ Qotildan himoya'), ('slip_himoya', 'slip', '🪤 Slip'),
    ('geroy_himoya', 'hero_def', '🔰 Geroy himoyasi'), ('qora_materiya', 'dark', '🌑 Qora materiya'),
    ('virus', 'virus', '🦠 Virus'),
]


def xp_level(acc, extra_xp=0):
    xp = int(acc.get('wins') or 0) * 20 + int(acc.get('total_games') or 0) * 5 + extra_xp
    return xp, 1 + xp // 500


def daily_table():
    table = {}
    for d in range(1, 31):
        if d in (7, 14, 21, 30):
            table[d] = {'icon': '💎', 'diamond': {7: 1, 14: 2, 21: 3, 30: 5}[d], 'xp': 50}
        else:
            table[d] = {'icon': '💵', 'dollar': 100 + 50 * ((d - 1) % 7), 'xp': 20}
    return table


def daily_state(c, uid):
    row = c.execute('SELECT streak,last_day FROM daily WHERE user_id=?', (uid,)).fetchone()
    t = today()
    y = (date.today() - timedelta(days=1)).isoformat()
    streak = row['streak'] if row else 0
    last = row['last_day'] if row else None
    claimed = last == t
    if not claimed and last != y:
        streak = 0
    nxt = streak if claimed else (streak % 30) + 1
    table = daily_table()
    return {'claimed_today': claimed, 'streak': streak, 'next_streak': nxt, 'next_reward': table[nxt] if nxt else None,
            'table': table}


def vip_info(c, acc, uid):
    if not acc.get('is_vip'):
        return {'active': False, 'days_left': 0}
    row = c.execute('SELECT until FROM vip WHERE user_id=?', (uid,)).fetchone()
    if row:
        return {'active': True, 'days_left': max(1, math.ceil((row['until'] - now_ts()) / 86400))}
    return {'active': True, 'days_left': 999}


def para_card(c, b, acc, uid):
    pid = acc.get('partner_id')
    if not pid:
        return None
    p = b.execute('SELECT user_id,full_name,username FROM users WHERE user_id=?', (pid,)).fetchone()
    if not p:
        return None
    bond = c.execute("SELECT created_at FROM para_bonds WHERE status='active' AND ((a_id=? AND b_id=?) OR (a_id=? AND b_id=?)) "
                     "ORDER BY id DESC LIMIT 1", (uid, pid, pid, uid)).fetchone()
    since = time.strftime('%Y-%m-%d', time.localtime(bond['created_at'])) if bond else ''
    return {'user_id': p['user_id'], 'full_name': p['full_name'] or 'Player', 'username': p['username'] or '',
            'since': since, 'bio': ''}


def profile_payload(x, b=None):
    c, uid = x.c, x.uid
    own = b is None
    if own:
        cm = bot_db()
        b = cm.__enter__()
    try:
        acc = account(b, uid)
        ext = c.execute('SELECT xp FROM profile_ext WHERE user_id=?', (uid,)).fetchone()
        xp, level = xp_level(acc, ext['xp'] if ext else 0)
        games, wins = int(acc.get('total_games') or 0), int(acc.get('wins') or 0)
        prots, tog = protections(acc), toggles(acc)
        prof = {'dollar': int(acc.get('dollar') or 0), 'diamond': int(acc.get('olmos') or 0), 'xp': xp, 'level': level,
                'games_count': games, 'wins': wins, 'losses': max(0, games - wins)}
        prof.update({k: int(prots.get(v, 0) or 0) for k, v in PROTECTION_FIELDS.items()})
        price = setting_int(b, 'shop_item_price')
        shop = [{'key': k, 'label': label, 'price': price, 'currency': 'diamond', 'elite': False} for k, _, label in SHOP_ITEMS]
        prot_list = [{'field': k, 'label': PROTECTION_LABELS[k], 'on': bool(tog.get(v, True))}
                     for k, v in PROTECTION_FIELDS.items() if v in DEFAULT_TOGGLES]
        total = b.execute('SELECT COUNT(*) FROM users').fetchone()[0]
        para = para_card(c, b, acc, uid)
        rates = {'sell': setting_int(b, 'rate_o2d'), 'buy': setting_int(b, 'rate_d2o')}
        vip = vip_info(c, acc, uid)
        has_hero = bool(acc.get('has_hero'))
    finally:
        if own:
            cm.__exit__(None, None, None)
    lang = 'uz'
    can_groups = x.admin or bool(c.execute('SELECT 1 FROM group_admin_cache WHERE user_id=? AND data!=?', (uid, '[]')).fetchone())
    active_games = c.execute("SELECT COUNT(*) FROM pvp_matches WHERE status='active'").fetchone()[0]
    return ok(user={'user_id': uid, 'full_name': acc.get('full_name') or x.name, 'username': acc.get('username') or x.username},
              lang=lang, ui=UI, profile=prof, rank={'title': rank_title(level)}, vip=vip,
              global_stats={'active_games': active_games, 'total_users': total}, roles=ROLES,
              shop_items=shop, active_role_shop=[], active_roles=[], owned_active_roles=[], protections=prot_list,
              para=para, has_geroy=has_hero, is_admin=x.admin, is_owner=x.owner, is_support_admin=x.admin or x.operator,
              can_manage_groups=True, daily_claim=daily_state(c, uid), exchange_rates=rates,
              data_source='existing_mafia_bot', gender=gender_of(c, uid),
              tournament_manager_lang=(lambda r: r['lang'] if r else None)(c.execute('SELECT lang FROM tournament_managers WHERE user_id=?', (uid,)).fetchone()))


def rank_title(level):
    for lim, title in ((30, '👑 Afsona'), (20, '💎 Usta'), (12, '🔥 Professional'), (6, '⭐ Tajribali'), (3, '🎯 Havaskor')):
        if level >= lim:
            return title
    return '🌱 Yangi o‘yinchi'


def gender_of(c, uid):
    row = c.execute('SELECT gender FROM profile_ext WHERE user_id=?', (uid,)).fetchone()
    return row['gender'] if row and row['gender'] in ('m', 'f') else None


@route('profile')
def profile(x):
    return profile_payload(x)


@route('set_lang')
def set_lang(x):
    # Only Uzbek labels are available; other languages fall back to Uzbek.
    return ok(lang='uz', ui=UI)


@route('set_gender')
def set_gender(x):
    g = x.p.get('gender')
    if g not in ('m', 'f'):
        raise ApiError(400, 'bad_gender')
    x.c.execute('INSERT INTO profile_ext(user_id,gender) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET gender=excluded.gender', (x.uid, g))
    return ok(gender=g)


def log_economy(c, uid, kind, item='', dollar=0, diamond=0):
    c.execute('INSERT INTO economy_log(user_id,kind,item,dollar,diamond,day) VALUES(?,?,?,?,?,?)',
              (uid, kind, item, int(dollar), int(diamond), today()))


@route('claim_daily')
def claim_daily(x):
    st = daily_state(x.c, x.uid)
    if st['claimed_today']:
        raise ApiError(409, 'already_claimed')
    streak = st['next_streak']
    reward = st['table'][streak]
    x.c.execute('INSERT INTO daily(user_id,streak,last_day) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET streak=excluded.streak,last_day=excluded.last_day',
                (x.uid, streak, today()))
    x.c.execute('INSERT OR IGNORE INTO daily_log(user_id,day,streak) VALUES(?,?,?)', (x.uid, today(), streak))
    x.c.execute('INSERT INTO profile_ext(user_id,xp) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET xp=xp+excluded.xp', (x.uid, reward.get('xp', 0)))
    with bot_db(write=True) as b:
        change_balance(b, x.uid, dollar=reward.get('dollar', 0), olmos=reward.get('diamond', 0),
                       note=f"Kunlik mukofot (+{reward.get('dollar') or reward.get('diamond')} {'💵' if reward.get('dollar') else '💎'})")
        acc = account(b, x.uid)
    log_economy(x.c, x.uid, 'daily', str(streak), reward.get('dollar', 0), reward.get('diamond', 0))
    x.c.commit()
    ext = x.c.execute('SELECT xp FROM profile_ext WHERE user_id=?', (x.uid,)).fetchone()
    xp, level = xp_level(acc, ext['xp'] if ext else 0)
    return ok(dollar=int(acc['dollar'] or 0), diamond=int(acc['olmos'] or 0), xp=xp, level=level, streak=streak, reward=reward)


def _profile_small(b, uid):
    acc = account(b, uid)
    prots = protections(acc)
    out = {'dollar': int(acc.get('dollar') or 0), 'diamond': int(acc.get('olmos') or 0)}
    out.update({k: int(prots.get(v, 0) or 0) for k, v in PROTECTION_FIELDS.items()})
    return out


@route('buy')
def buy(x):
    key = x.str('item_key', 40)
    item = next((i for i in SHOP_ITEMS if i[0] == key), None)
    if not item:
        raise ApiError(400, 'bad_item')
    with bot_db(write=True) as b:
        cost = setting_int(b, 'shop_item_price')
        change_balance(b, x.uid, olmos=-cost)
        acc = account(b, x.uid)
        prots = protections(acc)
        prots[item[1]] = int(prots.get(item[1], 0) or 0) + 1
        b.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(prots), x.uid))
        add_tx(b, x.uid, f'{item[1]} (-{cost} 💎)')
        prof = _profile_small(b, x.uid)
    log_economy(x.c, x.uid, 'shop', key, 0, -cost)
    return ok(profile=prof)


@route('buy_active_role')
def buy_active_role(x):
    raise ApiError(400, 'not_available')


@route('toggle_active_role')
def toggle_active_role(x):
    raise ApiError(400, 'not_available')


@route('toggle_protection')
def toggle_protection(x):
    field = x.str('field', 40)
    key = PROTECTION_FIELDS.get(field)
    if key not in DEFAULT_TOGGLES:
        raise ApiError(400, 'bad_field')
    with bot_db(write=True) as b:
        acc = account(b, x.uid)
        tog = toggles(acc)
        tog[key] = not tog.get(key, True)
        b.execute('UPDATE users SET toggles=? WHERE user_id=?', (json.dumps(tog), x.uid))
    return ok(on=tog[key])


# ------------------------------------------------------------------ VIP
def grant_vip(c, b, uid, days):
    row = c.execute('SELECT until FROM vip WHERE user_id=?', (uid,)).fetchone()
    base = max(now_ts(), row['until']) if row else now_ts()
    c.execute('INSERT INTO vip(user_id,until) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET until=excluded.until', (uid, base + days * 86400))
    if 'is_vip' in bot_columns(b):
        b.execute('UPDATE users SET is_vip=1 WHERE user_id=?', (uid,))


@route('buy_vip')
def buy_vip(x):
    days = x.int('days')
    if days not in VIP_PLANS:
        raise ApiError(400, 'bad_plan')
    price = VIP_PLANS[days][0]
    with bot_db(write=True) as b:
        acc = account(b, x.uid)
        if acc.get('is_vip'):
            raise ApiError(409, 'already_vip')
        change_balance(b, x.uid, olmos=-price, note=f'VIP {days} kun (-{price} 💎)')
        grant_vip(x.c, b, x.uid, days)
        prof = _profile_small(b, x.uid)
    log_economy(x.c, x.uid, 'vip', str(days), 0, -price)
    return ok(profile=prof, vip={'active': True, 'days_left': days})


def resolve_target(x, allow_para=True):
    t = x.p.get('target_type') or ('username' if x.p.get('username') else 'id' if x.p.get('target_user_id') else '')
    if t == 'para':
        if not allow_para:
            raise ApiError(400, 'bad_target')
        with bot_db() as b:
            pid = account(b, x.uid).get('partner_id')
        if not pid:
            raise ApiError(400, 'no_para')
        u = find_user(pid)
    elif t == 'username':
        u = find_user(x.str('username', 64))
    elif t == 'id':
        u = find_user(x.str('target_user_id', 20) or x.p.get('target_user_id'))
    else:
        raise ApiError(400, 'bad_target')
    if not u:
        raise ApiError(404, 'target_not_found')
    if u['user_id'] == x.uid:
        raise ApiError(400, 'self_transfer')
    return u


@route('gift_vip')
def gift_vip(x):
    days = x.int('days')
    if days not in VIP_PLANS:
        raise ApiError(400, 'bad_plan')
    target = resolve_target(x)
    price = VIP_PLANS[days][0]
    with bot_db(write=True) as b:
        if account(b, target['user_id']).get('is_vip'):
            raise ApiError(409, 'already_vip')
        change_balance(b, x.uid, olmos=-price, note=f"VIP sovg'a → {target['full_name']} (-{price} 💎)")
        grant_vip(x.c, b, target['user_id'], days)
        prof = _profile_small(b, x.uid)
    log_economy(x.c, x.uid, 'vip_gift', str(days), 0, -price)
    tg.send_message(target['user_id'], f"🎁 Sizga <b>{days} kunlik VIP</b> sovg'a qilindi!")
    return ok(profile=prof)


# ------------------------------------------------------------------ Stars invoices
def new_invoice(x, kind, data, stars, title, description):
    payload = 'wtx-' + secrets.token_hex(10)
    link = tg.create_stars_invoice(title, description, payload, stars)
    cur = x.c.execute('INSERT INTO invoices(payload,user_id,kind,data,stars,created_at) VALUES(?,?,?,?,?,?)',
                      (payload, x.uid, kind, json.dumps(data), stars, now_ts()))
    return ok(link=link, invoice_id=cur.lastrowid)


@route('vip_invoice')
def vip_invoice(x):
    days = x.int('days')
    if days not in VIP_PLANS:
        raise ApiError(400, 'bad_plan')
    with bot_db() as b:
        if account(b, x.uid).get('is_vip'):
            raise ApiError(409, 'already_vip')
    return new_invoice(x, 'vip', {'days': days, 'target': x.uid}, VIP_PLANS[days][1], f'VIP {days} kun', 'TRECK MAFIYA VIP')


@route('gift_vip_invoice')
def gift_vip_invoice(x):
    days = x.int('days')
    if days not in VIP_PLANS:
        raise ApiError(400, 'bad_plan')
    target = resolve_target(x)
    with bot_db() as b:
        if account(b, target['user_id']).get('is_vip'):
            raise ApiError(409, 'already_vip')
    return new_invoice(x, 'vip', {'days': days, 'target': target['user_id']}, VIP_PLANS[days][1],
                       f"VIP sovg'a {days} kun", f"{target['full_name']} uchun VIP")


@route('geroy_invoice')
def geroy_invoice(x):
    with bot_db() as b:
        if account(b, x.uid).get('has_hero'):
            raise ApiError(409, 'already_have_one')
    return new_invoice(x, 'hero', {}, HERO_STARS, 'Geroy', 'TRECK MAFIYA shaxsiy geroy')


def currency_stars(kind, count):
    if kind == 'diamond':
        if not 1 <= count <= 100000:
            raise ApiError(400, 'bad_amount')
        return DIAMOND_STAR_PACKS.get(count) or max(1, math.ceil(count * 7))
    if kind == 'dollar':
        if not 100 <= count <= 10_000_000:
            raise ApiError(400, 'bad_amount')
        return DOLLAR_STAR_PACKS.get(count) or max(1, math.ceil(count * 7 / 1275))
    raise ApiError(400, 'bad_kind')


@route('currency_invoice')
def currency_invoice(x):
    kind = x.str('kind', 10)
    count = x.int('count', lo=1)
    stars = currency_stars(kind, count)
    icon = '💎' if kind == 'diamond' else '💵'
    return new_invoice(x, kind, {'count': count}, stars, f'{count} {icon}', 'TRECK MAFIYA balans')


def fulfill_invoice(c, inv):
    """Credit a paid invoice exactly once."""
    cur = c.execute("UPDATE invoices SET status='paid',paid_at=? WHERE id=? AND status='pending'", (now_ts(), inv['id']))
    if cur.rowcount != 1:
        return False
    data = json_obj(inv['data'], {})
    uid = inv['user_id']
    with bot_db(write=True) as b:
        if inv['kind'] == 'diamond':
            change_balance(b, uid, olmos=data['count'], note=f"+{data['count']} 💎 (⭐ {inv['stars']})")
            log_economy(c, uid, 'stars', 'diamond', 0, data['count'])
        elif inv['kind'] == 'dollar':
            change_balance(b, uid, dollar=data['count'], note=f"+{data['count']} 💵 (⭐ {inv['stars']})")
            log_economy(c, uid, 'stars', 'dollar', data['count'], 0)
        elif inv['kind'] == 'vip':
            grant_vip(c, b, data['target'], data['days'])
            add_tx(b, uid, f"VIP {data['days']} kun (⭐ {inv['stars']})")
            log_economy(c, uid, 'stars', 'vip', 0, 0)
        elif inv['kind'] == 'hero':
            if 'has_hero' in bot_columns(b):
                b.execute('UPDATE users SET has_hero=1 WHERE user_id=?', (uid,))
            add_tx(b, uid, f"Geroy (⭐ {inv['stars']})")
            log_economy(c, uid, 'stars', 'hero', 0, 0)
    c.commit()
    if inv['kind'] == 'vip' and data.get('target') != uid:
        tg.send_message(data['target'], f"🎁 Sizga <b>{data['days']} kunlik VIP</b> sovg'a qilindi!")
    return True


def check_invoices(c, only_id=None):
    sql = "SELECT * FROM invoices WHERE status='pending' AND created_at>?"
    args = [now_ts() - 3 * 86400]
    if only_id:
        sql += ' AND id=?'
        args.append(only_id)
    pending = c.execute(sql, args).fetchall()
    if not pending:
        return 0
    paid = tg.paid_payloads()
    n = 0
    for inv in pending:
        hit = paid.get(inv['payload'])
        if hit and hit[0] == inv['user_id'] and hit[1] >= inv['stars']:
            n += fulfill_invoice(c, inv)
    return n


@route('invoice_confirm')
def invoice_confirm(x):
    iid = x.int('invoice_id', lo=1, err='bad_invoice')
    inv = x.c.execute('SELECT * FROM invoices WHERE id=? AND user_id=?', (iid, x.uid)).fetchone()
    if not inv:
        raise ApiError(404, 'not_found')
    if inv['status'] == 'pending':
        for _ in range(4):
            if check_invoices(x.c, iid):
                break
            time.sleep(1.2)
    inv = x.c.execute('SELECT status FROM invoices WHERE id=?', (iid,)).fetchone()
    with bot_db() as b:
        prof = _profile_small(b, x.uid)
    return ok(status=inv['status'], profile=prof)


# ------------------------------------------------------------------ exchange / transfers
@route('sell_diamond_for_dollar', 'buy_diamond_with_dollar')
def exchange(x):
    count = x.int('count', lo=1, hi=10000)
    with bot_db(write=True) as b:
        if x.route == 'buy_diamond_with_dollar':
            rate = setting_int(b, 'rate_d2o')
            change_balance(b, x.uid, dollar=-count * rate, olmos=count, note=f'{count * rate} 💵 ➡️ {count} 💎')
        else:
            rate = setting_int(b, 'rate_o2d')
            change_balance(b, x.uid, dollar=count * rate, olmos=-count, note=f'{count} 💎 ➡️ {count * rate} 💵')
        prof = _profile_small(b, x.uid)
    return ok(profile=prof)


ITEM_FIELDS = {k: v for k, v in PROTECTION_FIELDS.items()}


@route('transfer')
def transfer(x):
    target = resolve_target(x)
    kind = x.str('kind', 10)
    tid, tname = target['user_id'], target['full_name']
    with bot_db(write=True) as b:
        account(b, tid)
        if kind == 'dollar':
            amount = x.int('amount', lo=1)
            if amount < MIN_DOLLAR_TRANSFER:
                raise ApiError(400, 'min_transfer')
            change_balance(b, x.uid, dollar=-(amount + TRANSFER_FEE), note=f"{tname} ga -{amount} 💵 (+{TRANSFER_FEE} komissiya)")
            change_balance(b, tid, dollar=amount, note=f"{x.name} dan +{amount} 💵")
            dollar, diamond = amount, 0
        elif kind == 'diamond':
            amount = x.int('amount', lo=1)
            change_balance(b, x.uid, olmos=-amount, note=f"{tname} ga -{amount} 💎")
            change_balance(b, tid, olmos=amount, note=f"{x.name} dan +{amount} 💎")
            dollar, diamond = 0, amount
        elif kind == 'item':
            field = x.str('field', 40)
            key = ITEM_FIELDS.get(field)
            if not key:
                raise ApiError(400, 'bad_item')
            src = protections(account(b, x.uid))
            if int(src.get(key, 0) or 0) < 1:
                raise ApiError(400, 'not_enough_balance')
            src[key] -= 1
            dst = protections(account(b, tid))
            dst[key] = int(dst.get(key, 0) or 0) + 1
            b.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(src), x.uid))
            b.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(dst), tid))
            add_tx(b, x.uid, f"{tname} ga {key} (-1)")
            add_tx(b, tid, f"{x.name} dan {key} (+1)")
            dollar = diamond = 0
        else:
            raise ApiError(400, 'bad_kind')
        prof = _profile_small(b, x.uid)
    item = json.dumps({'peer': tid, 'peer_name': tname, 'peer_username': target['username']}, ensure_ascii=False)
    x.c.execute('INSERT INTO economy_log(user_id,kind,item,dollar,diamond,day) VALUES(?,?,?,?,?,?)', (x.uid, 'transfer_out', item, dollar, diamond, today()))
    item2 = json.dumps({'peer': x.uid, 'peer_name': x.name, 'peer_username': x.username}, ensure_ascii=False)
    x.c.execute('INSERT INTO economy_log(user_id,kind,item,dollar,diamond,day) VALUES(?,?,?,?,?,?)', (tid, 'transfer_in', item2, dollar, diamond, today()))
    what = f'{dollar} 💵' if dollar else f'{diamond} 💎' if diamond else '1 ta buyum'
    tg.send_message(tid, f"💸 <b>{x.name}</b> sizga {what} yubordi.")
    return ok(profile=prof)


@route('lookup_user')
def lookup_user(x):
    if x.p.get('target_type') == 'username':
        u = find_user(x.str('username', 64))
    else:
        u = find_user(x.p.get('target_user_id'))
    if not u:
        raise ApiError(404, 'target_not_found')
    return ok(user={**u, 'is_self': u['user_id'] == x.uid})


@route('history')
def history(x):
    rows = x.c.execute("SELECT * FROM economy_log WHERE user_id=? AND kind IN ('transfer_in','transfer_out','admin') ORDER BY id DESC LIMIT 60",
                       (x.uid,)).fetchall()
    out = []
    for r in rows:
        meta = json_obj(r['item'], {})
        for typ, amt in (('dollar', r['dollar']), ('diamond', r['diamond'])):
            if amt:
                out.append({'direction': 'in' if r['kind'] in ('transfer_in',) or (r['kind'] == 'admin' and amt > 0) else 'out',
                            'amount': abs(amt), 'type': typ,
                            'counterparty': meta.get('peer_name') or ('Admin' if r['kind'] == 'admin' else 'Mafia bot'),
                            'counterparty_user_id': meta.get('peer'), 'counterparty_username': meta.get('peer_username') or '',
                            'caption': 'admin' if r['kind'] == 'admin' else 'webapp', 'date': r['day']})
    if not out:
        with bot_db() as b:
            acc = account(b, x.uid)
        for item in json_obj(acc.get('transactions'), []):
            if not isinstance(item, str):
                continue
            m = re.search(r'([+-])\s*([\d,]+)\s*(💎|💵|\$)', item)
            if not m:
                continue
            out.append(dict(direction='in' if m[1] == '+' else 'out', amount=int(m[2].replace(',', '')),
                            type='diamond' if m[3] == '💎' else 'dollar', counterparty='Mafia bot', caption=item.lstrip('• ')[:200], date=''))
    return ok(history=out)


# ------------------------------------------------------------------ stats / leaderboards
def leaderboard_rows(uid, category, limit=50):
    fields = {'wins': 'wins', 'games_count': 'total_games'}
    if category not in fields:
        raise ApiError(400, 'invalid_category')
    field = fields[category]
    with bot_db() as b:
        rows = b.execute(f'SELECT user_id,full_name,wins,total_games,{field} AS value FROM users WHERE COALESCE(banned,0)=0 '
                         f'ORDER BY {field} DESC,user_id ASC LIMIT ?', (limit,)).fetchall()
    out = []
    for i, r in enumerate(rows, 1):
        lvl = 1 + (int(r['wins'] or 0) * 20 + int(r['total_games'] or 0) * 5) // 500
        out.append({'rank': i, 'user_id': r['user_id'], 'full_name': r['full_name'] or 'Player', category: r['value'] or 0,
                    'wins': r['wins'] or 0, 'games_count': r['total_games'] or 0, 'level': lvl, 'is_me': r['user_id'] == uid})
    return out


@route('leaderboard')
def leaderboard(x):
    return ok(leaderboard=leaderboard_rows(x.uid, x.p.get('category', 'wins')))


@route('global_overview')
def global_overview(x):
    with bot_db() as b:
        acc = account(b, x.uid)
        totals = b.execute('SELECT COUNT(*) n,COALESCE(SUM(total_games),0) played FROM users').fetchone()
        days, today_games = [], 0
        if b.execute("SELECT 1 FROM sqlite_master WHERE name='score_logs'").fetchone():
            days = b.execute('SELECT log_date,COUNT(*) n FROM score_logs GROUP BY log_date ORDER BY log_date DESC LIMIT 14').fetchall()
            today_games = b.execute('SELECT COUNT(DISTINCT chat_id||\'-\'||log_date) FROM score_logs WHERE log_date=?', (today(),)).fetchone()[0]
        rank = b.execute('SELECT COUNT(*)+1 FROM users WHERE COALESCE(banned,0)=0 AND wins>?', (acc.get('wins') or 0,)).fetchone()[0]
        joined = b.execute("SELECT COUNT(*) FROM users WHERE joined=?", (today(),)).fetchone()[0] if 'joined' in bot_columns(b) else 0
        total_games = setting_int(b, 'games_total', 0)
    online_ids = {r[0] for r in x.c.execute("SELECT id FROM users WHERE last_seen>=datetime('now','-5 minutes')")}
    top = leaderboard_rows(x.uid, 'wins', 10)
    for p in top:
        p['online'] = p['user_id'] in online_ids
    live = x.c.execute("SELECT COUNT(*) FROM pvp_matches WHERE status='active'").fetchone()[0]
    return ok(total_players=totals['n'], player_game_entries=totals['played'], total_games=total_games, live_games=live,
              active_games=live, online=len(online_ids), players_today=joined, games_today=today_games,
              activity=[{'date': d['log_date'], 'n': d['n']} for d in reversed(days)], recent=[], top=top,
              me={'rank': rank, 'wins': acc.get('wins') or 0, 'games_count': acc.get('total_games') or 0},
              dist={'wins': acc.get('wins') or 0, 'losses': max(0, (acc.get('total_games') or 0) - (acc.get('wins') or 0))},
              live_games_available=True)


@route('achievements')
def achievements(x):
    with bot_db() as b:
        acc = account(b, x.uid)
    games, wins = int(acc.get('total_games') or 0), int(acc.get('wins') or 0)
    pvp = x.c.execute("SELECT COUNT(*) FROM pvp_matches WHERE status='finished' AND (p0=? OR p1=?)", (x.uid, x.uid)).fetchone()[0]
    streak = x.c.execute('SELECT streak FROM daily WHERE user_id=?', (x.uid,)).fetchone()
    tasks = [('🎮', 'Birinchi o‘yin', games, 1), ('🏆', 'Birinchi g‘alaba', wins, 1), ('🎭', '10 ta o‘yin', games, 10),
             ('⭐', '10 ta g‘alaba', wins, 10), ('🏅', '100 ta o‘yin', games, 100), ('👑', '100 ta g‘alaba', wins, 100),
             ('⚔️', '5 ta PvP o‘yin', pvp, 5), ('🔥', '7 kun ketma-ket', streak['streak'] if streak else 0, 7)]
    result = [dict(icon=i, name=n, cur=min(v, g), goal=g, pct=min(100, int(v * 100 / g)), unlocked=v >= g) for i, n, v, g in tasks]
    rivals = [r for r in leaderboard_rows(x.uid, 'wins', 50) if not r['is_me']][:3]
    return ok(has_data=True, achievements=result, unlocked=sum(a['unlocked'] for a in result), total_ach=len(result),
              rivals=[{'name': r['full_name'], 'user_id': r['user_id'], 'wins': r['wins']} for r in rivals], next_level=None)


@route('ai_insights')
def ai_insights(x):
    with bot_db() as b:
        acc = account(b, x.uid)
        games, wins = int(acc.get('total_games') or 0), int(acc.get('wins') or 0)
        rank = b.execute('SELECT COUNT(*)+1 FROM users WHERE COALESCE(banned,0)=0 AND wins>?', (wins,)).fetchone()[0]
        total = b.execute('SELECT COUNT(*) FROM users').fetchone()[0] or 1
        week = (date.today() - timedelta(days=6)).isoformat()
        g7 = 0
        if b.execute("SELECT 1 FROM sqlite_master WHERE name='score_logs'").fetchone():
            g7 = b.execute('SELECT COUNT(*) FROM score_logs WHERE user_id=? AND log_date>=?', (x.uid, week)).fetchone()[0]
    if games == 0:
        return ok(has_data=False)
    rate = round(wins * 100 / games)
    skill = min(100, int(rate * 0.7 + min(games, 300) / 10))
    label = '👑 Usta' if skill >= 75 else '🔥 Kuchli' if skill >= 55 else '⭐ O‘rta' if skill >= 35 else '🌱 Boshlovchi'
    strengths = [s for s, cond in (('G‘alaba foizi yuqori', rate >= 50), ('Tajribali', games >= 50), ('Faol', g7 >= 5)) if cond] or ['Har o‘yin — tajriba']
    focus = [s for s, cond in (('Ko‘proq o‘ynang', games < 30), ('Kunduzi ovoz berishda ehtiyot bo‘ling', rate < 50), ('Har kuni kiring', g7 < 3)) if cond] or ['Shu tempni saqlang']
    tip = ('Tunda kim nimani qilganini eslab qoling va kunduzi dalil bilan gapiring.\n\n'
           'Himoya buyumlarini o‘chirib-yoqish orqali ularni kerakli o‘yinga saqlang.')
    lessons = [{'title': 'Kuzatuv', 'text': 'Ovoz berishda kim kimga ergashganini kuzating — mafiya ko‘pincha bir-birini qo‘llaydi.'},
               {'title': 'Sabr', 'text': 'Birinchi kunda shoshilib ovoz bermang, avval gaplarni tinglang.'}]
    return ok(has_data=True, win_rate=rate, wins=wins, total_games=games, games_7d=g7, roles_played=0,
              best_role=None, best_rate=None, fav_role=None, fav_games=0, skill_label=label, skill_pct=skill,
              rank=rank, percentile=max(1, round(rank * 100 / total)), strengths=strengths, focus=focus,
              tip=tip, tip_role='Mafia', guides=[], lessons=lessons)


@route('stats_card')
def stats_card(x):
    import html
    with bot_db() as b:
        acc = account(b, x.uid)
        rank = b.execute('SELECT COUNT(*)+1 FROM users WHERE COALESCE(banned,0)=0 AND wins>?', (acc.get('wins') or 0,)).fetchone()[0]
    games, wins = int(acc.get('total_games') or 0), int(acc.get('wins') or 0)
    xp, level = xp_level(acc)
    rate = round(wins * 100 / games) if games else 0
    name = html.escape((acc.get('full_name') or x.name)[:28])
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1a0f2e"/><stop offset="1" stop-color="#3b1259"/></linearGradient>
<linearGradient id="a" x1="0" x2="1"><stop offset="0" stop-color="#f472b6"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs>
<rect width="1080" height="1350" fill="url(#g)"/>
<text x="540" y="170" fill="#e9d5ff" font-family="Arial,sans-serif" font-size="54" font-weight="700" text-anchor="middle">TRECK MAFIYA</text>
<text x="540" y="300" fill="#fff" font-family="Arial,sans-serif" font-size="72" font-weight="700" text-anchor="middle">{name}</text>
<text x="540" y="370" fill="#c4b5fd" font-family="Arial,sans-serif" font-size="40" text-anchor="middle">LVL {level} · {html.escape(rank_title(level))}</text>
<g font-family="Arial,sans-serif" text-anchor="middle">
<rect x="90" y="470" width="420" height="260" rx="36" fill="#ffffff14"/><text x="300" y="600" fill="#fff" font-size="96" font-weight="700">{games}</text><text x="300" y="670" fill="#c4b5fd" font-size="36">o'yin</text>
<rect x="570" y="470" width="420" height="260" rx="36" fill="#ffffff14"/><text x="780" y="600" fill="#fff" font-size="96" font-weight="700">{wins}</text><text x="780" y="670" fill="#c4b5fd" font-size="36">g'alaba</text>
<rect x="90" y="780" width="420" height="260" rx="36" fill="#ffffff14"/><text x="300" y="910" fill="#fff" font-size="96" font-weight="700">{rate}%</text><text x="300" y="980" fill="#c4b5fd" font-size="36">g'alaba foizi</text>
<rect x="570" y="780" width="420" height="260" rx="36" fill="#ffffff14"/><text x="780" y="910" fill="#fff" font-size="96" font-weight="700">#{rank}</text><text x="780" y="980" fill="#c4b5fd" font-size="36">reyting</text>
</g>
<rect x="190" y="1130" width="700" height="14" rx="7" fill="#ffffff22"/><rect x="190" y="1130" width="{int(700 * (xp % 500) / 500)}" height="14" rx="7" fill="url(#a)"/>
<text x="540" y="1230" fill="#e9d5ff" font-family="Arial,sans-serif" font-size="34" text-anchor="middle">@{html.escape(tg.bot_username() or 'treck_mafiya')}</text>
</svg>'''
    token = f'{x.uid}-{secrets.token_hex(6)}'
    d = tg.cache_dir('statscards')
    for old in d.glob(f'{x.uid}-*.svg'):
        old.unlink(missing_ok=True)
    (d / f'{token}.svg').write_text(svg, encoding='utf-8')
    return ok(url=f'/treck-webapp/statscard/{token}.svg')
