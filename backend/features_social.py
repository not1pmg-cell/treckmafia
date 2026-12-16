"""Para (couples), Galaxy, Fate, Two Hearts, global chat, Diamond City."""
import hashlib
import json
import random
import re
import time

from . import tg
from .core import (ApiError, ok, route, bot_db, account, change_balance, add_tx, setting_int, bot_columns, json_obj,
                   find_user, clean, now_ts, today, PREFIX)
from .features_profile import gender_of, log_economy

PARA_MIN, PARA_MAX = 1, 100
LISTER_LOCK_DAYS = 7
GALAXY_FREE = 3
GALAXY_PRICE = 1
REQUEST_COOLDOWN = 3600


def _names(ids):
    ids = [i for i in ids if i]
    if not ids:
        return {}
    with bot_db() as b:
        q = ','.join('?' * len(ids))
        return {r['user_id']: (r['full_name'] or 'Player', r['username'] or '') for r in
                b.execute(f'SELECT user_id,full_name,username FROM users WHERE user_id IN ({q})', ids)}


def partner_of(uid):
    with bot_db() as b:
        acc = account(b, uid)
    return acc.get('partner_id')


def active_bond(c, uid, pid=None):
    row = c.execute("SELECT * FROM para_bonds WHERE status='active' AND (a_id=? OR b_id=?) ORDER BY id DESC LIMIT 1", (uid, uid)).fetchone()
    if row and pid and pid not in (row['a_id'], row['b_id']):
        return None
    return row


def restrictions(c, uid):
    r = c.execute('SELECT no_pair,no_break FROM para_restrict WHERE user_id=?', (uid,)).fetchone()
    return (bool(r['no_pair']), bool(r['no_break'])) if r else (False, False)


def make_pair(c, a, b_id, lister=None, price=0):
    """Pair two users in the bot DB (partner_id) and record the bond."""
    for u in (a, b_id):
        if restrictions(c, u)[0]:
            raise ApiError(403, 'restricted')
    with bot_db(write=True) as b:
        pa, pb = account(b, a), account(b, b_id)
        if pa.get('partner_id') or pb.get('partner_id'):
            raise ApiError(409, 'already_has_para' if pa.get('partner_id') else 'target_gone')
        b.execute('UPDATE users SET partner_id=? WHERE user_id=?', (b_id, a))
        b.execute('UPDATE users SET partner_id=? WHERE user_id=?', (a, b_id))
    c.execute("UPDATE para_bonds SET status='ended',ended_at=? WHERE status='active' AND (a_id IN (?,?) OR b_id IN (?,?))",
              (now_ts(), a, b_id, a, b_id))
    c.execute('INSERT INTO para_bonds(a_id,b_id,lister_id,price,created_at) VALUES(?,?,?,?,?)', (a, b_id, lister, price, now_ts()))
    # clean pending things of both
    c.execute("UPDATE para_listings SET status='closed' WHERE status='active' AND user_id IN (?,?)", (a, b_id))
    c.execute("UPDATE para_requests SET status='closed' WHERE status='pending' AND (from_id IN (?,?) OR to_id IN (?,?))", (a, b_id, a, b_id))
    c.execute('DELETE FROM para_seekers WHERE user_id IN (?,?)', (a, b_id))


def bond_view(c, uid):
    pid = partner_of(uid)
    if not pid:
        return None
    bond = active_bond(c, uid, pid)
    names = _names([uid, pid])
    days = int((now_ts() - bond['created_at']) // 86400) if bond else 0
    is_lister = bool(bond and bond['lister_id'] == uid and bond['price'])
    days_left = max(0, LISTER_LOCK_DAYS - days) if is_lister else 0
    refund = int(bond['price'] * days_left / LISTER_LOCK_DAYS) if is_lister else 0
    return {'me_id': uid, 'me_name': names.get(uid, ('Siz',))[0], 'partner_id': pid,
            'partner_name': names.get(pid, ('Player',))[0], 'partner_username': names.get(pid, ('', ''))[1],
            'days': days, 'price': bond['price'] if bond else 0, 'is_lister': is_lister,
            'refund_due': refund, 'days_left': days_left}


@route('para_state')
def para_state(x):
    c, uid = x.c, x.uid
    g = gender_of(c, uid)
    out = {'gender': g, 'min': PARA_MIN, 'max': PARA_MAX, 'bond': bond_view(c, uid), 'listing': None,
           'seeking': bool(c.execute('SELECT 1 FROM para_seekers WHERE user_id=?', (uid,)).fetchone())}
    lst = c.execute("SELECT id,price,note FROM para_listings WHERE user_id=? AND status='active'", (uid,)).fetchone()
    if lst:
        out['listing'] = dict(lst)
    inc = c.execute("SELECT id,from_id FROM para_requests WHERE to_id=? AND status='pending' ORDER BY id DESC LIMIT 30", (uid,)).fetchall()
    outg = c.execute("SELECT id,to_id FROM para_requests WHERE from_id=? AND status='pending' ORDER BY id DESC LIMIT 30", (uid,)).fetchall()
    names = _names([r['from_id'] for r in inc] + [r['to_id'] for r in outg])
    out['incoming'] = [{'id': r['id'], 'user_id': r['from_id'], 'name': names.get(r['from_id'], ('Player',))[0]} for r in inc]
    out['outgoing'] = [{'id': r['id'], 'user_id': r['to_id'], 'name': names.get(r['to_id'], ('Player',))[0]} for r in outg]
    return ok(**out)


@route('para_browse')
def para_browse(x):
    c, uid = x.c, x.uid
    g = gender_of(c, uid)
    if g == 'f':
        rows = c.execute('SELECT s.user_id FROM para_seekers s JOIN profile_ext p ON p.user_id=s.user_id '
                         "WHERE p.gender='m' AND s.user_id!=? ORDER BY s.since DESC LIMIT 60", (uid,)).fetchall()
        ids = [r['user_id'] for r in rows]
        names = _names(ids)
        mine = {r['to_id']: r for r in c.execute("SELECT to_id,status,created_at FROM para_requests WHERE from_id=? ORDER BY id", (uid,))}
        boys = []
        with bot_db() as b:
            for i in ids:
                acc = b.execute('SELECT partner_id FROM users WHERE user_id=?', (i,)).fetchone()
                if not acc or acc['partner_id']:
                    continue
                req = mine.get(i)
                boys.append({'id': i, 'user_id': i, 'name': names.get(i, ('Player',))[0],
                             'requested': bool(req and req['status'] == 'pending'),
                             'cooldown': bool(req and req['status'] == 'declined' and now_ts() - req['created_at'] < REQUEST_COOLDOWN)})
        return ok(mode='f', gender=g, boys=boys)
    rows = c.execute("SELECT l.id,l.user_id,l.price,l.note FROM para_listings l WHERE l.status='active' AND l.user_id!=? "
                     "ORDER BY l.id DESC LIMIT 60", (uid,)).fetchall()
    names = _names([r['user_id'] for r in rows])
    return ok(mode='m', gender=g, listings=[{'id': r['id'], 'user_id': r['user_id'], 'name': names.get(r['user_id'], ('Player',))[0],
                                             'price': r['price'], 'note': r['note']} for r in rows])


def _need_free(c, uid):
    if partner_of(uid):
        raise ApiError(409, 'already_has_para')
    if restrictions(c, uid)[0]:
        raise ApiError(403, 'restricted')


@route('para_create')
def para_create(x):
    if gender_of(x.c, x.uid) != 'f':
        raise ApiError(400, 'no_gender')
    _need_free(x.c, x.uid)
    price = x.int('price', lo=PARA_MIN, hi=PARA_MAX, err='bad_price')
    note = re.sub(r'\s+', ' ', x.str('note', 120))
    if re.search(r'(https?://|t\.me/|@\w{4,})', note, re.I):
        raise ApiError(400, 'no_links')
    x.c.execute("UPDATE para_listings SET status='closed' WHERE user_id=? AND status='active'", (x.uid,))
    x.c.execute('INSERT INTO para_listings(user_id,price,note,created_at) VALUES(?,?,?,?)', (x.uid, price, note, now_ts()))
    return ok()


@route('para_cancel')
def para_cancel(x):
    x.c.execute("UPDATE para_listings SET status='closed' WHERE user_id=? AND status='active'", (x.uid,))
    return ok()


@route('para_pay')
def para_pay(x):
    _need_free(x.c, x.uid)
    lid = x.int('listing_id', lo=1, err='not_found')
    lst = x.c.execute("SELECT * FROM para_listings WHERE id=? AND status='active'", (lid,)).fetchone()
    if not lst:
        raise ApiError(404, 'target_gone')
    if lst['user_id'] == x.uid:
        raise ApiError(400, 'self')
    with bot_db(write=True) as b:
        if account(b, lst['user_id']).get('partner_id'):
            raise ApiError(409, 'target_gone')
        change_balance(b, x.uid, olmos=-lst['price'], note=f"Mahr -{lst['price']} 💎")
        change_balance(b, lst['user_id'], olmos=lst['price'], note=f"Mahr +{lst['price']} 💎")
    try:
        make_pair(x.c, x.uid, lst['user_id'], lister=lst['user_id'], price=lst['price'])
    except ApiError:
        with bot_db(write=True) as b:   # undo payment
            change_balance(b, lst['user_id'], olmos=-lst['price'])
            change_balance(b, x.uid, olmos=lst['price'], note=f"Mahr qaytdi +{lst['price']} 💎")
        raise
    log_economy(x.c, x.uid, 'para', 'mahr', 0, -lst['price'])
    tg.send_message(lst['user_id'], f"💞 <b>{x.name}</b> mahrni to'ladi — endi siz parasiz!")
    return ok()


@route('para_seek')
def para_seek(x):
    if gender_of(x.c, x.uid) != 'm':
        raise ApiError(400, 'no_gender')
    if x.p.get('on'):
        _need_free(x.c, x.uid)
        x.c.execute('INSERT OR REPLACE INTO para_seekers(user_id,since) VALUES(?,?)', (x.uid, now_ts()))
    else:
        x.c.execute('DELETE FROM para_seekers WHERE user_id=?', (x.uid,))
    return ok()


def create_request(c, uid, name, target):
    _need_free(c, uid)
    if target == uid:
        raise ApiError(400, 'self')
    if partner_of(target):
        raise ApiError(409, 'target_gone')
    if restrictions(c, target)[0]:
        raise ApiError(409, 'target_gone')
    last = c.execute("SELECT status,created_at FROM para_requests WHERE from_id=? AND to_id=? ORDER BY id DESC LIMIT 1", (uid, target)).fetchone()
    if last and last['status'] == 'pending':
        raise ApiError(409, 'already_requested')
    if last and last['status'] == 'declined' and now_ts() - last['created_at'] < REQUEST_COOLDOWN:
        raise ApiError(429, 'cooldown')
    if c.execute("SELECT COUNT(*) FROM para_requests WHERE from_id=? AND status='pending'", (uid,)).fetchone()[0] >= 5:
        raise ApiError(429, 'too_many_requests')
    with bot_db() as b:
        price = setting_int(b, 'para_price')
        if (account(b, uid).get('olmos') or 0) < price:
            raise ApiError(400, 'need_diamonds')
    cur = c.execute('INSERT INTO para_requests(from_id,to_id,created_at) VALUES(?,?,?)', (uid, target, now_ts()))
    tg.send_message(target, f"💌 <b>{name}</b> sizga para taklif qildi! Mini App → 💘 Taqdir → Mening kartam bo'limida javob bering.")
    return cur.lastrowid


@route('para_request')
def para_request(x):
    target = x.int('target_id', lo=1, err='not_found')
    create_request(x.c, x.uid, x.name, target)
    return ok()


@route('para_cancel_request')
def para_cancel_request(x):
    rid = x.int('request_id', lo=1, err='not_found')
    x.c.execute("UPDATE para_requests SET status='cancelled' WHERE id=? AND from_id=? AND status='pending'", (rid, x.uid))
    return ok()


@route('para_respond')
def para_respond(x):
    rid = x.int('request_id', lo=1, err='not_found')
    req = x.c.execute("SELECT * FROM para_requests WHERE id=? AND to_id=? AND status='pending'", (rid, x.uid)).fetchone()
    if not req:
        raise ApiError(404, 'not_found')
    if not x.p.get('accept'):
        x.c.execute("UPDATE para_requests SET status='declined' WHERE id=?", (rid,))
        return ok()
    _need_free(x.c, x.uid)
    with bot_db(write=True) as b:
        price = setting_int(b, 'para_price')
        change_balance(b, req['from_id'], olmos=-price, note=f'Para (-{price} 💎)')
    try:
        make_pair(x.c, req['from_id'], x.uid)
    except ApiError:
        with bot_db(write=True) as b:
            change_balance(b, req['from_id'], olmos=price, note=f'Para qaytdi (+{price} 💎)')
        raise
    log_economy(x.c, req['from_id'], 'para', 'request', 0, -price)
    tg.send_message(req['from_id'], f"💞 <b>{x.name}</b> taklifingizni qabul qildi — endi siz parasiz!")
    return ok()


@route('para_break')
def para_break(x):
    pid = partner_of(x.uid)
    if not pid:
        raise ApiError(400, 'no_para')
    if restrictions(x.c, x.uid)[1] or restrictions(x.c, pid)[1]:
        raise ApiError(403, 'break_locked')
    view = bond_view(x.c, x.uid)
    refund = view['refund_due'] if view else 0
    with bot_db(write=True) as b:
        if refund:
            try:
                change_balance(b, x.uid, olmos=-refund, note=f'Mahr qaytarildi -{refund} 💎')
            except ApiError:
                raise ApiError(400, 'need_refund')
            change_balance(b, pid, olmos=refund, note=f'Mahr qaytdi +{refund} 💎')
        b.execute('UPDATE users SET partner_id=NULL WHERE user_id IN (?,?)', (x.uid, pid))
    x.c.execute("UPDATE para_bonds SET status='ended',ended_at=? WHERE status='active' AND (a_id IN (?,?) OR b_id IN (?,?))",
                (now_ts(), x.uid, pid, x.uid, pid))
    tg.send_message(pid, f"💔 <b>{x.name}</b> parani bekor qildi.")
    return ok(refunded=refund)


@route('para_share')
def para_share(x):
    view = bond_view(x.c, x.uid)
    if not view:
        raise ApiError(400, 'no_para')
    bot = tg.bot_username()
    text = (f"💞 <b>{view['me_name']}</b> & <b>{view['partner_name']}</b>\n"
            f"TRECK MAFIYA'da birga {view['days']} kun!")
    url = f'https://t.me/{bot}' if bot else 'https://t.me'
    return ok(prepared_id=tg.prepare_inline(x.uid, 'Juftlik kartasi', text, '💘 Taqdirni topish', url))


@route('para_admin', admin=True)
def para_admin(x):
    c, act = x.c, x.str('action', 30)
    if act == 'overview':
        stats = {'waiting': c.execute("SELECT COUNT(*) FROM para_listings WHERE status='active'").fetchone()[0],
                 'bonded': c.execute("SELECT COUNT(*) FROM para_bonds WHERE status='active'").fetchone()[0],
                 'seekers': c.execute('SELECT COUNT(*) FROM para_seekers').fetchone()[0],
                 'pending_requests': c.execute("SELECT COUNT(*) FROM para_requests WHERE status='pending'").fetchone()[0]}
        rows = c.execute("SELECT id,user_id,price,note FROM para_listings WHERE status='active' ORDER BY id DESC LIMIT 100").fetchall()
        names = _names([r['user_id'] for r in rows])
        return ok(stats=stats, listings=[{**dict(r), 'name': names.get(r['user_id'], ('Player',))[0]} for r in rows])
    if act == 'remove_listing':
        c.execute("UPDATE para_listings SET status='removed' WHERE id=?", (x.int('listing_id', lo=1),))
        return ok()
    if act == 'search':
        q = x.str('query', 64).lstrip('@')
        if not q:
            return ok(users=[])
        with bot_db() as b:
            if q.isdigit():
                rows = b.execute('SELECT user_id,full_name,username,partner_id FROM users WHERE user_id=?', (int(q),)).fetchall()
            else:
                like = f'%{q}%'
                rows = b.execute('SELECT user_id,full_name,username,partner_id FROM users WHERE full_name LIKE ? OR username LIKE ? LIMIT 20',
                                 (like, like)).fetchall()
            pnames = {r['user_id']: r['full_name'] for r in b.execute(
                'SELECT user_id,full_name FROM users WHERE user_id IN (%s)' % ','.join('?' * len(rows)),
                [r['partner_id'] or 0 for r in rows])} if rows else {}
        out = []
        for r in rows:
            u = r['user_id']
            lst = c.execute("SELECT id,price,note FROM para_listings WHERE user_id=? AND status='active'", (u,)).fetchone()
            np_, nb = restrictions(c, u)
            out.append({'id': u, 'user_id': u, 'name': r['full_name'] or 'Player', 'username': r['username'] or '',
                        'gender': gender_of(c, u), 'has_para': bool(r['partner_id']), 'partner': pnames.get(r['partner_id'], ''),
                        'listing': dict(lst) if lst else None,
                        'seeking': bool(c.execute('SELECT 1 FROM para_seekers WHERE user_id=?', (u,)).fetchone()),
                        'pending_in': c.execute("SELECT COUNT(*) FROM para_requests WHERE to_id=? AND status='pending'", (u,)).fetchone()[0],
                        'pending_out': c.execute("SELECT COUNT(*) FROM para_requests WHERE from_id=? AND status='pending'", (u,)).fetchone()[0],
                        'no_pair': np_, 'no_break': nb})
        return ok(users=out)
    if act == 'pair':
        a, b_ = x.int('user_pk', lo=1), x.int('user_pk2', lo=1)
        if a == b_:
            raise ApiError(400, 'self')
        make_pair(c, a, b_)
        return ok()
    if act == 'force_break':
        u = x.int('user_pk', lo=1)
        pid = partner_of(u)
        with bot_db(write=True) as b:
            b.execute('UPDATE users SET partner_id=NULL WHERE user_id IN (?,?)', (u, pid or 0))
        c.execute("UPDATE para_bonds SET status='ended',ended_at=? WHERE status='active' AND (a_id=? OR b_id=?)", (now_ts(), u, u))
        return ok()
    if act == 'clear_requests':
        u = x.int('user_pk', lo=1)
        c.execute("UPDATE para_requests SET status='cancelled' WHERE status='pending' AND (from_id=? OR to_id=?)", (u, u))
        c.execute('DELETE FROM para_seekers WHERE user_id=?', (u,))
        return ok()
    if act in ('restrict', 'lock_pair'):
        u = x.int('user_pk', lo=1)
        c.execute('INSERT OR IGNORE INTO para_restrict(user_id) VALUES(?)', (u,))
        if act == 'lock_pair':
            on = int(bool(x.p.get('on')))
            pid = partner_of(u)
            c.execute('UPDATE para_restrict SET no_break=? WHERE user_id=?', (on, u))
            if pid:
                c.execute('INSERT OR IGNORE INTO para_restrict(user_id) VALUES(?)', (pid,))
                c.execute('UPDATE para_restrict SET no_break=? WHERE user_id=?', (on, pid))
        else:
            if 'no_pair' in x.p:
                c.execute('UPDATE para_restrict SET no_pair=? WHERE user_id=?', (int(bool(x.p['no_pair'])), u))
            if 'no_break' in x.p:
                c.execute('UPDATE para_restrict SET no_break=? WHERE user_id=?', (int(bool(x.p['no_break'])), u))
        return ok()
    if act == 'couple_card':
        u = x.int('user_pk', lo=1)
        pid = partner_of(u)
        if not pid:
            raise ApiError(400, 'no_para')
        n = _names([u, pid])
        return ok(image_url=f'{PREFIX}/avatar/{pid}', names=f"{n.get(u, ('?',))[0]} 💞 {n.get(pid, ('?',))[0]}")
    raise ApiError(400, 'bad_action')


# ------------------------------------------------------------------ Galaxy (random para)
def _galaxy_pool(c, uid, gender):
    want = 'f' if gender == 'm' else 'm'
    rows = c.execute("SELECT p.user_id FROM profile_ext p JOIN users u ON u.id=p.user_id WHERE p.gender=? AND p.user_id!=? "
                     "AND u.last_seen>=datetime('now','-3 days')", (want, uid)).fetchall()
    ids = [r['user_id'] for r in rows if not restrictions(c, r['user_id'])[0]]
    if not ids:
        return []
    with bot_db() as b:
        q = ','.join('?' * len(ids))
        return [r['user_id'] for r in b.execute(f'SELECT user_id FROM users WHERE user_id IN ({q}) AND partner_id IS NULL '
                                                 'AND COALESCE(banned,0)=0', ids)]


def _galaxy_tries(c, uid):
    r = c.execute('SELECT n,last_target FROM galaxy_tries WHERE user_id=? AND day=?', (uid, today())).fetchone()
    return (r['n'], r['last_target']) if r else (0, None)


@route('love_galaxy')
def love_galaxy(x):
    c, uid = x.c, x.uid
    g = gender_of(c, uid)
    has_para = bool(partner_of(uid))
    pend = c.execute("SELECT created_at FROM para_requests WHERE from_id=? AND status='pending' ORDER BY id DESC LIMIT 1", (uid,)).fetchone()
    pending_minutes = 0
    if pend and now_ts() - pend['created_at'] < 3600:
        pending_minutes = max(1, (3600 - (now_ts() - pend['created_at'])) // 60)
    n, _ = _galaxy_tries(c, uid)
    available = len(_galaxy_pool(c, uid, g)) if g else 0
    return ok(gender=g, has_para=has_para, pending_minutes=pending_minutes, available=available,
              remaining=max(0, GALAXY_FREE - n), price=GALAXY_PRICE)


@route('find_random_para')
def find_random_para(x):
    c, uid = x.c, x.uid
    g = gender_of(c, uid)
    if not g:
        raise ApiError(400, 'no_gender')
    _need_free(c, uid)
    n, last = _galaxy_tries(c, uid)
    target = to = x.p.get('target')
    if to:   # confirm: send the request to the user shown in the preview
        to = int(to) if str(to).isdigit() else 0
        if to != last:
            raise ApiError(409, 'target_gone')
        if to not in _galaxy_pool(c, uid, g):
            raise ApiError(409, 'target_gone')
        create_request(c, uid, x.name, to)
        return ok(remaining=max(0, GALAXY_FREE - n))
    pend = c.execute("SELECT created_at FROM para_requests WHERE from_id=? AND status='pending' ORDER BY id DESC LIMIT 1", (uid,)).fetchone()
    if pend and now_ts() - pend['created_at'] < 3600:
        raise ApiError(409, 'pending_request')
    pool = [p for p in _galaxy_pool(c, uid, g) if p != last] or _galaxy_pool(c, uid, g)
    if not pool:
        raise ApiError(404, 'no_match')
    charged = False
    if n >= GALAXY_FREE:
        with bot_db(write=True) as b:
            try:
                change_balance(b, uid, olmos=-GALAXY_PRICE, note=f'Galaktika (-{GALAXY_PRICE} 💎)')
            except ApiError:
                raise ApiError(400, 'need_diamonds')
        charged = True
    target = random.choice(pool)
    c.execute('INSERT INTO galaxy_tries(user_id,day,n,last_target) VALUES(?,?,1,?) ON CONFLICT(user_id,day) DO UPDATE SET n=n+1,last_target=excluded.last_target',
              (uid, today(), target))
    name = _names([target]).get(target, ('Player',))[0]
    return ok(target={'user_id': target, 'name': name}, charged=charged, paid=charged,
              next_paid=n + 1 >= GALAXY_FREE, price=GALAXY_PRICE, remaining=max(0, GALAXY_FREE - n - 1))


# ------------------------------------------------------------------ Fate (numerology fun)
LETTERS = {ch: (i % 9) + 1 for i, ch in enumerate('abcdefghijklmnopqrstuvwxyz')}
VOWELS = set('aeiouo‘')


def _reduce(n):
    while n > 9:
        n = sum(int(d) for d in str(n))
    return max(1, n)


def _nums(uid, name):
    s = re.sub(r'[^a-z]', '', (name or '').lower().replace('ʻ', '').replace("'", ''))
    name_num = _reduce(sum(LETTERS.get(ch, 0) for ch in s) or uid % 9 + 1)
    soul_num = _reduce(sum(LETTERS.get(ch, 0) for ch in s if ch in VOWELS) or uid % 7 + 1)
    life_num = _reduce(sum(int(d) for d in str(uid)))
    return {'user_id': uid, 'name': name, 'life_num': life_num, 'name_num': name_num, 'soul_num': soul_num, 'has_birth': False}


@route('fate')
def fate(x):
    q = x.str('q', 64)
    if not q:
        raise ApiError(400, 'empty')
    u = find_user(q)
    if not u:
        raise ApiError(404, 'not_found')
    if u['user_id'] == x.uid:
        raise ApiError(400, 'self')
    me = find_user(x.uid) or {'user_id': x.uid, 'full_name': x.name}
    a, b = _nums(x.uid, me['full_name']), _nums(u['user_id'], u['full_name'])
    seed = int(hashlib.sha256(f'{min(x.uid, u["user_id"])}:{max(x.uid, u["user_id"])}'.encode()).hexdigest(), 16)
    harmony = 100 - abs(a['life_num'] - b['life_num']) * 6 - abs(a['soul_num'] - b['soul_num']) * 4
    score = max(12, min(99, int(harmony * 0.6 + (seed % 40))))
    m = {'heart': max(5, min(100, score + seed % 17 - 8)), 'talk': max(5, min(100, score + (seed >> 8) % 23 - 11)),
         'passion': max(5, min(100, score + (seed >> 16) % 29 - 14))}
    verdict = 't1' if score >= 85 else 't2' if score >= 65 else 't3' if score >= 45 else 't4' if score >= 30 else 't5'
    rel = 'soul' if score >= 85 else 'fire' if m['passion'] >= 70 else 'calm' if m['talk'] >= 60 else 'storm' if score < 35 else 'neutral'
    return ok(score=score, verdict=verdict, rel=rel, metrics=m, a=a, b=b)


# ------------------------------------------------------------------ Two hearts (couple tap game)
HEART_GOAL, HEART_SECONDS, HEART_RESULT_KEEP = 120, 20, 45


def _pair(c, uid):
    pid = partner_of(uid)
    if not pid:
        raise ApiError(400, 'no_para')
    a, b = sorted((uid, pid))
    return f'{a}:{b}', a, b, pid


def _heart_finish(c, r):
    if r['finished']:
        return
    score = r['a_taps'] + r['b_taps']
    sync = r['sync_hits'] >= 12
    if sync:
        score = int(score * 1.5)
    c.execute('UPDATE heart_rounds SET finished=1 WHERE pair=?', (r['pair'],))
    best = c.execute('SELECT best FROM heart_best WHERE pair=?', (r['pair'],)).fetchone()
    if not best or score > best['best']:
        n = _names([r['a_id'], r['b_id']])
        names = f"{n.get(r['a_id'], ('?',))[0].split(' ')[0]} & {n.get(r['b_id'], ('?',))[0].split(' ')[0]}"
        c.execute('INSERT INTO heart_best(pair,a_id,b_id,names,best) VALUES(?,?,?,?,?) ON CONFLICT(pair) DO UPDATE SET best=excluded.best,names=excluded.names',
                  (r['pair'], r['a_id'], r['b_id'], names, score))


def _heart_view(c, uid, key, pid):
    r = c.execute('SELECT * FROM heart_rounds WHERE pair=?', (key,)).fetchone()
    pname = _names([pid]).get(pid, ('Sherik',))[0]
    base = {'goal': HEART_GOAL, 'partner_name': pname}
    if not r:
        return {**base, 'phase': 'idle'}
    t = time.time()
    me_a = uid == r['a_id']
    you, partner = (r['a_taps'], r['b_taps']) if me_a else (r['b_taps'], r['a_taps'])
    if t < r['ends_at']:
        return {**base, 'phase': 'live', 'left': round(r['ends_at'] - t, 2), 'meter': r['a_taps'] + r['b_taps'], 'you': you, 'partner': partner}
    _heart_finish(c, r)
    if t < r['ends_at'] + HEART_RESULT_KEEP:
        sync = r['sync_hits'] >= 12
        score = (r['a_taps'] + r['b_taps']) * (1.5 if sync else 1)
        return {**base, 'phase': 'result', 'score': int(score), 'sync': sync, 'reached': r['a_taps'] + r['b_taps'] >= HEART_GOAL,
                'meter': r['a_taps'] + r['b_taps'], 'you': you, 'partner': partner}
    return {**base, 'phase': 'idle'}


@route('heart_start')
def heart_start(x):
    key, a, b, pid = _pair(x.c, x.uid)
    r = x.c.execute('SELECT ends_at FROM heart_rounds WHERE pair=?', (key,)).fetchone()
    t = time.time()
    if not r or t >= r['ends_at']:
        x.c.execute('INSERT OR REPLACE INTO heart_rounds(pair,a_id,b_id,started_at,ends_at) VALUES(?,?,?,?,?)',
                    (key, a, b, t, t + HEART_SECONDS))
    return ok(**_heart_view(x.c, x.uid, key, pid))


@route('heart_tap')
def heart_tap(x):
    key, a, b, pid = _pair(x.c, x.uid)
    n = max(0, min(25, x.int('count', 0, err='bad_count')))
    r = x.c.execute('SELECT * FROM heart_rounds WHERE pair=?', (key,)).fetchone()
    t = time.time()
    if not r or t >= r['ends_at'] + 0.5:
        view = _heart_view(x.c, x.uid, key, pid)
        return ok(ended=True, **view)
    me_a = x.uid == r['a_id']
    other_last = r['b_last'] if me_a else r['a_last']
    sync = 1 if other_last and abs(t - other_last) <= 1.0 else 0
    if me_a:
        x.c.execute('UPDATE heart_rounds SET a_taps=a_taps+?,a_last=?,sync_hits=sync_hits+? WHERE pair=?', (n, t, sync, key))
    else:
        x.c.execute('UPDATE heart_rounds SET b_taps=b_taps+?,b_last=?,sync_hits=sync_hits+? WHERE pair=?', (n, t, sync, key))
    return ok(ended=False, **_heart_view(x.c, x.uid, key, pid))


@route('heart_state')
def heart_state(x):
    key, a, b, pid = _pair(x.c, x.uid)
    return ok(**_heart_view(x.c, x.uid, key, pid))


@route('heart_top')
def heart_top(x):
    rows = x.c.execute('SELECT * FROM heart_best ORDER BY best DESC LIMIT 20').fetchall()
    return ok(top=[{'rank': i, 'names': r['names'], 'best': r['best'], 'me': x.uid in (r['a_id'], r['b_id'])}
                   for i, r in enumerate(rows, 1)])


# ------------------------------------------------------------------ Global chat
LINK_RE = re.compile(r'(https?://|www\.|t\.me/|telegram\.me/)', re.I)


def _gchat_msg(c, r):
    reply = None
    if r['reply_to']:
        rr = c.execute('SELECT name,text,deleted FROM gchat WHERE id=?', (r['reply_to'],)).fetchone()
        if rr and not rr['deleted']:
            reply = {'name': rr['name'], 'text': rr['text'][:120]}
    return {'id': r['id'], 'user_id': r['user_id'], 'name': r['name'], 'text': r['text'], 'ts': r['ts'], 'reply': reply}


@route('global_chat_history')
def global_chat_history(x):
    after = x.int('after_id', 0, err='bad_id')
    if after:
        rows = x.c.execute('SELECT * FROM gchat WHERE id>? AND deleted=0 ORDER BY id LIMIT 100', (after,)).fetchall()
    else:
        rows = x.c.execute('SELECT * FROM gchat WHERE deleted=0 ORDER BY id DESC LIMIT 80', ()).fetchall()[::-1]
    return ok(me=x.uid, can_moderate=x.admin or x.operator, messages=[_gchat_msg(x.c, r) for r in rows])


@route('global_chat_send')
def global_chat_send(x):
    text = re.sub(r'[ \t]+', ' ', x.str('text', 600)).strip()
    if not text:
        raise ApiError(400, 'empty')
    if len(text) > 500:
        raise ApiError(400, 'too_long')
    mute = x.c.execute('SELECT until FROM gchat_mutes WHERE user_id=?', (x.uid,)).fetchone()
    if mute and mute['until'] > now_ts():
        raise ApiError(403, 'muted')
    if not (x.admin or x.operator) and LINK_RE.search(text):
        raise ApiError(400, 'links')
    recent = x.c.execute('SELECT COUNT(*) FROM gchat WHERE user_id=? AND ts>?', (x.uid, now_ts() - 60)).fetchone()[0]
    last = x.c.execute('SELECT MAX(ts) FROM gchat WHERE user_id=?', (x.uid,)).fetchone()[0] or 0
    if recent >= 15 or now_ts() - last < 1:
        raise ApiError(429, 'rate_limited')
    reply = x.int('reply_to', 0, err='bad_id') or None
    x.c.execute('INSERT INTO gchat(user_id,name,text,reply_to,ts) VALUES(?,?,?,?,?)', (x.uid, x.name, text, reply, now_ts()))
    x.c.execute('DELETE FROM gchat WHERE id < (SELECT MAX(id) FROM gchat) - 5000')
    return ok()


@route('global_chat_delete', staff=True)
def global_chat_delete(x):
    if not (x.admin or x.operator):
        raise ApiError(403, 'forbidden')
    x.c.execute('UPDATE gchat SET deleted=1 WHERE id=?', (x.int('message_id', lo=1),))
    return ok()


@route('global_chat_mute', staff=True)
def global_chat_mute(x):
    if not (x.admin or x.operator):
        raise ApiError(403, 'forbidden')
    uid = x.int('user_id', lo=1)
    minutes = x.int('minutes', 30, lo=1, hi=60 * 24 * 30)
    x.c.execute('INSERT OR REPLACE INTO gchat_mutes(user_id,until) VALUES(?,?)', (uid, now_ts() + minutes * 60))
    return ok()


# ------------------------------------------------------------------ Diamond city
HOUSES = ['🛖', '🏠', '🏡', '🏘️', '🏢', '🏬', '🏨', '🏰', '🏯', '🏛️']
CATALOG = [('tree', '🌳', 2), ('flower', '🌷', 1), ('pool', '🏊', 12), ('car', '🚗', 8), ('fountain', '⛲', 6),
           ('wheel', '🎡', 20), ('statue', '🗽', 30), ('heli', '🚁', 40), ('dog', '🐕', 4), ('tent', '⛺', 3),
           ('rocket', '🚀', 50), ('crown', '👑', 60)]
CAT = {k: (i, p) for k, i, p in CATALOG}


def _city_row(c, uid):
    r = c.execute('SELECT * FROM city WHERE user_id=?', (uid,)).fetchone()
    if not r:
        c.execute('INSERT OR IGNORE INTO city(user_id) VALUES(?)', (uid,))
        r = c.execute('SELECT * FROM city WHERE user_id=?', (uid,)).fetchone()
    return r


def _plot(r, names, me=None, partner=None):
    items = [{'key': k, 'icon': CAT[k][0]} for k in json_obj(r['items'], []) if k in CAT]
    owner = names.get(r['user_id'], ('Player',))[0]
    return {'user_id': r['user_id'], 'owner': owner, 'name': r['name'] or '', 'level': r['level'],
            'house': HOUSES[min(len(HOUSES), r['level']) - 1], 'invested': r['invested'], 'items': items,
            'me': r['user_id'] == me, 'is_partner': r['user_id'] == partner}


def _city_state(c, uid):
    r = _city_row(c, uid)
    pid = partner_of(uid)
    names = _names([uid, pid])
    rank = c.execute('SELECT COUNT(*)+1 FROM city WHERE invested>?', (r['invested'],)).fetchone()[0]
    partner = None
    if pid:
        pr = c.execute('SELECT * FROM city WHERE user_id=?', (pid,)).fetchone()
        if pr:
            partner = _plot(pr, names)
    return ok(me=_plot(r, names, uid), rank=rank, max_items=3 + r['level'],
              next_cost=None if r['level'] >= len(HOUSES) else r['level'] * 10,
              catalog=[{'key': k, 'icon': i, 'price': p} for k, i, p in CATALOG], partner=partner)


@route('city_state')
def city_state(x):
    return _city_state(x.c, x.uid)


def _city_pay(x, cost, what):
    with bot_db(write=True) as b:
        try:
            change_balance(b, x.uid, olmos=-cost, note=f'Shahar: {what} (-{cost} 💎)')
        except ApiError:
            raise ApiError(400, 'need_diamonds')
    log_economy(x.c, x.uid, 'city', what, 0, -cost)


@route('city_upgrade')
def city_upgrade(x):
    r = _city_row(x.c, x.uid)
    if r['level'] >= len(HOUSES):
        raise ApiError(400, 'max_level')
    cost = r['level'] * 10
    _city_pay(x, cost, f"daraja {r['level'] + 1}")
    x.c.execute('UPDATE city SET level=level+1,invested=invested+? WHERE user_id=?', (cost, x.uid))
    return _city_state(x.c, x.uid)


@route('city_buy')
def city_buy(x):
    key = x.str('key', 20)
    if key not in CAT:
        raise ApiError(400, 'bad_item')
    r = _city_row(x.c, x.uid)
    items = json_obj(r['items'], [])
    if len(items) >= 3 + r['level']:
        raise ApiError(400, 'full')
    _city_pay(x, CAT[key][1], key)
    items.append(key)
    x.c.execute('UPDATE city SET items=?,invested=invested+? WHERE user_id=?', (json.dumps(items), CAT[key][1], x.uid))
    return _city_state(x.c, x.uid)


@route('city_remove')
def city_remove(x):
    key = x.str('key', 20)
    r = _city_row(x.c, x.uid)
    items = json_obj(r['items'], [])
    if key in items:
        items.remove(key)
        x.c.execute('UPDATE city SET items=? WHERE user_id=?', (json.dumps(items), x.uid))
    return _city_state(x.c, x.uid)


@route('city_rename')
def city_rename(x):
    name = re.sub(r'\s+', ' ', x.str('name', 40))
    if LINK_RE.search(name):
        raise ApiError(400, 'bad_item')
    _city_row(x.c, x.uid)
    x.c.execute('UPDATE city SET name=? WHERE user_id=?', (name, x.uid))
    return _city_state(x.c, x.uid)


@route('city_explore')
def city_explore(x):
    rows = x.c.execute('SELECT * FROM city ORDER BY invested DESC, level DESC, user_id LIMIT 50').fetchall()
    pid = partner_of(x.uid)
    names = _names([r['user_id'] for r in rows])
    plots = []
    for i, r in enumerate(rows, 1):
        p = _plot(r, names, x.uid, pid)
        p['rank'] = i
        plots.append(p)
    return ok(plots=plots, total=x.c.execute('SELECT COUNT(*) FROM city').fetchone()[0])
