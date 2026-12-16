"""Admin panel: users, balances, VIP, operators, broadcast, analytics."""
import json
import statistics
import threading
import time
from datetime import date, timedelta

from . import tg
from .core import (ApiError, ok, route, bot_db, web_db, account, change_balance, add_tx, setting_int, bot_columns, now_ts,
                   today, stamp, clean, to_int, json_obj, protections, PROTECTION_FIELDS, kv_get, kv_set, find_user, CFG)
from .features_profile import grant_vip, log_economy


def _log(x, target_id, target_name, field, amount=0, extra=''):
    x.c.execute('INSERT INTO admin_log(admin_id,admin_name,target_id,target_name,field,amount,extra,date) VALUES(?,?,?,?,?,?,?,?)',
                (x.uid, x.name, target_id, target_name, field, int(amount or 0), extra, stamp()))


def _user_card(c, uid):
    with bot_db() as b:
        r = b.execute('SELECT * FROM users WHERE user_id=?', (uid,)).fetchone()
    if not r:
        return None
    acc = dict(r)
    prots = protections(acc)
    tm = c.execute('SELECT lang FROM tournament_managers WHERE user_id=?', (uid,)).fetchone()
    card = {'user_id': uid, 'full_name': acc.get('full_name') or 'Player', 'username': acc.get('username') or '',
            'dollar': int(acc.get('dollar') or 0), 'diamond': int(acc.get('olmos') or 0), 'wins': int(acc.get('wins') or 0),
            'games_count': int(acc.get('total_games') or 0), 'vip_active': bool(acc.get('is_vip')),
            'geroy_level': int(acc.get('hero_lvl') or 0) if acc.get('has_hero') else 0, 'is_blocked': bool(acc.get('banned')),
            'tournament_manager_lang': tm['lang'] if tm else None}
    card.update({k: int(prots.get(v, 0) or 0) for k, v in PROTECTION_FIELDS.items()})
    return card


def _search(q, limit=20):
    q = clean(str(q or ''), 64).lstrip('@')
    if not q:
        return []
    with bot_db() as b:
        if q.isdigit():
            rows = b.execute('SELECT user_id,full_name,username FROM users WHERE user_id=?', (int(q),)).fetchall()
        else:
            like = f'%{q}%'
            rows = b.execute('SELECT user_id,full_name,username FROM users WHERE username LIKE ? OR full_name LIKE ? ORDER BY total_games DESC LIMIT ?',
                             (like, like, limit)).fetchall()
    return [{'user_id': r['user_id'], 'full_name': r['full_name'] or 'Player', 'username': r['username'] or ''} for r in rows]


@route('admin_search_user')
def admin_search_user(x):
    found = _search(x.p.get('query'), 1)
    if not found:
        raise ApiError(404, 'user_not_found')
    return ok(user=_user_card(x.c, found[0]['user_id']))


@route('admin_search_users_list', 'admin_support_users_lookup')
def admin_search_users_list(x):
    return ok(users=_search(x.p.get('query')))


@route('admin_adjust_balance')
def admin_adjust_balance(x):
    uid = x.int('user_id', lo=1)
    card = _user_card(x.c, uid)
    if not card:
        raise ApiError(404, 'user_not_found')
    d, o = to_int(x.p.get('dollar_delta'), 0) or 0, to_int(x.p.get('diamond_delta'), 0) or 0
    item_deltas = x.p.get('item_deltas') if isinstance(x.p.get('item_deltas'), dict) else {}
    hero_delta = to_int(x.p.get('geroy_level_delta'), 0) or 0
    with bot_db(write=True) as b:
        if d or o:
            b.execute('UPDATE users SET dollar=MAX(0,COALESCE(dollar,0)+?), olmos=MAX(0,COALESCE(olmos,0)+?) WHERE user_id=?', (d, o, uid))
            add_tx(b, uid, f"Admin: {'+' if d >= 0 else ''}{d} 💵, {'+' if o >= 0 else ''}{o} 💎" if d and o else
                   f"Admin: {'+' if d > 0 else ''}{d} 💵" if d else f"Admin: {'+' if o > 0 else ''}{o} 💎")
        if item_deltas:
            prots = protections(account(b, uid))
            for field, delta in item_deltas.items():
                key = PROTECTION_FIELDS.get(field)
                delta = to_int(delta, 0) or 0
                if key and delta:
                    prots[key] = max(0, int(prots.get(key, 0) or 0) + delta)
                    _log(x, uid, card['full_name'], field, delta)
            b.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(prots), uid))
        if hero_delta and 'hero_lvl' in bot_columns(b):
            acc = account(b, uid)
            lvl = max(0, int(acc.get('hero_lvl') or 1) + hero_delta) if acc.get('has_hero') else max(0, hero_delta)
            b.execute('UPDATE users SET has_hero=?, hero_lvl=?, hero_pts=? WHERE user_id=?', (1 if lvl > 0 else 0, max(1, lvl), max(1, lvl) * 1000, uid))
            _log(x, uid, card['full_name'], 'geroy_level', hero_delta)
    if d:
        _log(x, uid, card['full_name'], 'dollar', d)
    if o:
        _log(x, uid, card['full_name'], 'diamond', o)
    if d or o:
        x.c.execute('INSERT INTO economy_log(user_id,kind,item,dollar,diamond,day) VALUES(?,?,?,?,?,?)',
                    (uid, 'admin', json.dumps({'peer_name': 'Admin'}), d, o, today()))
    return ok(user=_user_card(x.c, uid))


@route('admin_grant_vip')
def admin_grant_vip(x):
    uid, days = x.int('user_id', lo=1), x.int('days', lo=1, hi=3650)
    with bot_db(write=True) as b:
        account(b, uid)
        grant_vip(x.c, b, uid, days)
    _log(x, uid, '', 'vip_days', days)
    return ok()


@route('admin_revoke_vip')
def admin_revoke_vip(x):
    uid = x.int('user_id', lo=1)
    with bot_db(write=True) as b:
        b.execute('UPDATE users SET is_vip=0 WHERE user_id=?', (uid,))
    x.c.execute('DELETE FROM vip WHERE user_id=?', (uid,))
    _log(x, uid, '', 'vip_revoke')
    return ok()


@route('admin_grant_role')
def admin_grant_role(x):
    raise ApiError(400, 'not_available')


@route('admin_block_user', 'admin_unblock_user')
def admin_block(x):
    uid = x.int('user_id', lo=1)
    if uid in CFG.ADMINS:
        raise ApiError(400, 'cannot_block_owner')
    with bot_db(write=True) as b:
        b.execute('UPDATE users SET banned=? WHERE user_id=?', (1 if x.route == 'admin_block_user' else 0, uid))
    return ok()


@route('admin_grant_tournament_manager')
def admin_grant_tm(x):
    uid = x.int('user_id', lo=1)
    lang = x.str('lang', 5) or 'uz'
    x.c.execute('INSERT OR REPLACE INTO tournament_managers(user_id,lang) VALUES(?,?)', (uid, lang))
    _log(x, uid, '', 'tournament_manager', 0, lang)
    return ok()


@route('admin_revoke_tournament_manager')
def admin_revoke_tm(x):
    uid = x.int('user_id', lo=1)
    x.c.execute('DELETE FROM tournament_managers WHERE user_id=?', (uid,))
    _log(x, uid, '', 'tournament_manager_revoke')
    return ok()


@route('admin_tournament_managers_list')
def admin_tm_list(x):
    rows = x.c.execute('SELECT t.user_id,t.lang,u.full_name,u.username FROM tournament_managers t LEFT JOIN users u ON u.id=t.user_id').fetchall()
    return ok(managers=[{'user_id': r['user_id'], 'lang': r['lang'], 'full_name': r['full_name'] or '', 'username': r['username'] or ''} for r in rows])


@route('admin_operators_list', staff=True)
def admin_operators_list(x):
    rows = x.c.execute('SELECT o.user_id,u.full_name,u.username FROM operators o LEFT JOIN users u ON u.id=o.user_id').fetchall()
    return ok(operators=[{'user_id': r['user_id'], 'full_name': r['full_name'] or '', 'username': r['username'] or ''} for r in rows])


@route('admin_operator_add')
def admin_operator_add(x):
    x.c.execute('INSERT OR IGNORE INTO operators(user_id) VALUES(?)', (x.int('user_id', lo=1),))
    return ok()


@route('admin_operator_remove')
def admin_operator_remove(x):
    x.c.execute('DELETE FROM operators WHERE user_id=?', (x.int('user_id', lo=1),))
    return ok()


@route('admin_resolve_contact', tm=True)
def admin_resolve_contact(x):
    q = x.str('username', 64).lstrip('@')
    if not q:
        return ok(found=False)
    try:
        chat = tg.call('getChat', chat_id='@' + q, timeout=6)
        return ok(found=True, id=chat['id'], title=chat.get('title') or ' '.join(filter(None, [chat.get('first_name'), chat.get('last_name')])))
    except tg.TgError:
        u = find_user(q)
        return ok(found=bool(u), id=u['user_id'] if u else None, title=u['full_name'] if u else '')


_broadcast_lock = threading.Lock()


def _broadcast(ids, text):
    with _broadcast_lock:
        for uid in ids:
            tg.send_message(uid, text)
            time.sleep(0.05)


@route('admin_broadcast')
def admin_broadcast(x):
    text = x.str('text', 3500)
    if not text:
        raise ApiError(400, 'empty')
    import html
    with bot_db() as b:
        ids = [r[0] for r in b.execute('SELECT user_id FROM users WHERE COALESCE(banned,0)=0')]
    threading.Thread(target=_broadcast, args=(ids, html.escape(text)), daemon=True).start()
    _log(x, None, 'all', 'broadcast', len(ids))
    return ok(queued=len(ids))


@route('admin_todays_birthdays')
def admin_todays_birthdays(x):
    md = date.today().strftime('%m-%d')
    rows = x.c.execute("SELECT p.user_id,u.full_name,u.username FROM profile_ext p JOIN users u ON u.id=p.user_id WHERE substr(p.birth,6,5)=?", (md,)).fetchall()
    greeted = set(kv_get(x.c, 'bday_' + today(), []))
    return ok(birthdays=[{'user_id': r['user_id'], 'full_name': r['full_name'], 'username': r['username'],
                          'already_greeted': r['user_id'] in greeted} for r in rows])


@route('admin_greet_birthday')
def admin_greet_birthday(x):
    uid = x.int('user_id', lo=1)
    gift = x.int('diamond_gift', 0, lo=0, hi=1000)
    greeted = kv_get(x.c, 'bday_' + today(), [])
    if uid in greeted:
        raise ApiError(409, 'already_greeted')
    if gift:
        with bot_db(write=True) as b:
            change_balance(b, uid, olmos=gift, note=f"🎂 Tug'ilgan kun sovg'asi +{gift} 💎")
        _log(x, uid, '', 'diamond', gift, 'birthday')
    kv_set(x.c, 'bday_' + today(), greeted + [uid])
    tg.send_message(uid, "🎂 Tug'ilgan kuningiz bilan! TRECK MAFIYA jamoasi sizni tabriklaydi!" + (f" Sizga {gift} 💎 sovg'a." if gift else ''))
    return ok()


@route('admin_activity')
def admin_activity(x):
    inv = x.c.execute("SELECT i.*,u.full_name,u.username FROM invoices i LEFT JOIN users u ON u.id=i.user_id WHERE i.status='paid' "
                      "ORDER BY i.paid_at DESC LIMIT 50").fetchall()
    purchases = []
    for r in inv:
        d = json_obj(r['data'], {})
        purchases.append({'user_id': r['user_id'], 'full_name': r['full_name'] or '', 'username': r['username'] or '',
                          'kind': 'dollar' if r['kind'] == 'dollar' else 'diamond', 'amount': d.get('count') or d.get('days') or 1,
                          'stars': r['stars'], 'date': time.strftime('%Y-%m-%d %H:%M', time.localtime(r['paid_at'] or r['created_at'])),
                          'source': 'webapp'})
    claims = x.c.execute('SELECT d.user_id,d.streak,u.full_name,u.username FROM daily_log d LEFT JOIN users u ON u.id=d.user_id WHERE d.day=? '
                         'ORDER BY d.streak DESC LIMIT 100', (today(),)).fetchall()
    gives = x.c.execute('SELECT * FROM admin_log ORDER BY id DESC LIMIT 50').fetchall()
    return ok(purchases=purchases, daily_claims=[dict(r) for r in claims],
              admin_gives=[{'admin_user_id': g['admin_id'], 'admin_name': g['admin_name'], 'target_name': g['target_name'] or str(g['target_id'] or ''),
                            'field': g['field'], 'amount': g['amount'], 'date': g['date'], 'source': 'webapp', 'extra': g['extra']} for g in gives])


@route('admin_groups')
def admin_groups(x):
    with bot_db() as b:
        cols = bot_columns(b, 'group_settings')
        rows = b.execute('SELECT * FROM group_settings ORDER BY chat_id').fetchall()
        games = {}
        if b.execute("SELECT 1 FROM sqlite_master WHERE name='score_logs'").fetchone():
            games = {r[0]: r[1] for r in b.execute('SELECT chat_id,COUNT(DISTINCT log_date) FROM score_logs GROUP BY chat_id')}
    week = (date.today() - timedelta(days=7)).isoformat()
    return ok(groups=[{'chat_id': r['chat_id'], 'title': r['title'] or str(r['chat_id']), 'invite_link': r['invite_link'] or '',
                       'is_premium': bool(r['pro']) if 'pro' in cols else False, 'games_count': games.get(r['chat_id'], 0),
                       'member_count': None, 'active': games.get(r['chat_id'], 0) > 0, 'open': bool(r['invite_link'])} for r in rows])


@route('admin_stats')
def admin_stats(x):
    c = x.c
    with bot_db() as b:
        n = b.execute('SELECT COUNT(*) FROM users').fetchone()[0]
        vip = b.execute('SELECT COUNT(*) FROM users WHERE is_vip=1').fetchone()[0] if 'is_vip' in bot_columns(b) else 0
        tot = b.execute('SELECT COALESCE(SUM(dollar),0),COALESCE(SUM(olmos),0) FROM users').fetchone()
        groups = b.execute('SELECT COUNT(*) FROM group_settings').fetchone()[0] if b.execute("SELECT 1 FROM sqlite_master WHERE name='group_settings'").fetchone() else 0
        games_total = setting_int(b, 'games_total', 0)
        joined = {}
        if 'joined' in bot_columns(b):
            for k, days in (('today', 0), ('week', 6), ('month', 29)):
                joined[k] = b.execute('SELECT COUNT(*) FROM users WHERE joined>=?', ((date.today() - timedelta(days=days)).isoformat(),)).fetchone()[0]
    active = {k: c.execute("SELECT COUNT(*) FROM users WHERE last_seen>=datetime('now',?)", (f'-{d} days',)).fetchone()[0]
              for k, d in (('dau', 1), ('wau', 7), ('mau', 30))}
    webn = c.execute('SELECT COUNT(*) FROM users').fetchone()[0] or 1

    def retention(days):
        cohort = c.execute("SELECT COUNT(*) FROM users WHERE created_at<=datetime('now',?)", (f'-{days} days',)).fetchone()[0]
        back = c.execute("SELECT COUNT(*) FROM users WHERE created_at<=datetime('now',?) AND last_seen>=datetime(created_at,?)",
                         (f'-{days} days', f'+{days} days')).fetchone()[0]
        return f'{round(back * 100 / cohort)}%' if cohort else '—'
    r1, r7 = retention(1), retention(7)
    return ok(stats={'activated_users': webn, 'total_users': n, **active, **{k + '_activated': v for k, v in active.items()},
                     'new_activated_today': joined.get('today', 0), 'new_activated_week': joined.get('week', 0),
                     'new_activated_month': joined.get('month', 0), 'total_groups_active': groups, 'total_groups': groups,
                     'active_games': c.execute("SELECT COUNT(*) FROM pvp_matches WHERE status='active'").fetchone()[0],
                     'total_games': games_total, 'vip_count': vip, 'total_dollar': tot[0], 'total_diamond': tot[1],
                     'retention_d1': r1, 'retention_d7': r7, 'retention_d1_activated': r1, 'retention_d7_activated': r7})


# ------------------------------------------------------------------ analytics (admin/…)
def _days(x, default=7):
    d = to_int(x.p.get('days'), default) or default
    return max(1, min(365, d))


@route('admin/economy_wealth')
def economy_wealth(x):
    with bot_db() as b:
        rows = b.execute('SELECT user_id,full_name,username,dollar,olmos FROM users WHERE COALESCE(banned,0)=0').fetchall()
    dollars = [int(r['dollar'] or 0) for r in rows] or [0]
    dias = [int(r['olmos'] or 0) for r in rows] or [0]
    top_d = sorted(rows, key=lambda r: -(r['dollar'] or 0))[:10]
    top_o = sorted(rows, key=lambda r: -(r['olmos'] or 0))[:10]
    fmt = lambda r: {'user_id': r['user_id'], 'full_name': r['full_name'] or '', 'username': r['username'] or '',
                     'dollar': int(r['dollar'] or 0), 'diamond': int(r['olmos'] or 0)}
    return ok(avg_dollar=round(statistics.mean(dollars)), avg_diamond=round(statistics.mean(dias), 1),
              median_dollar=statistics.median(dollars), median_diamond=statistics.median(dias),
              top_dollar=[fmt(r) for r in top_d], top_diamond=[fmt(r) for r in top_o])


@route('admin/economy_groups')
def economy_groups(x):
    with bot_db() as b:
        if 'bank_olmos' not in bot_columns(b, 'group_settings'):
            return ok(groups=[])
        rows = b.execute('SELECT title,chat_id,bank_olmos FROM group_settings WHERE bank_olmos>0 ORDER BY bank_olmos DESC LIMIT 30').fetchall()
    return ok(groups=[{'title': r['title'] or str(r['chat_id']), 'balance': r['bank_olmos']} for r in rows])


@route('admin/economy_flow')
def economy_flow(x):
    since = (date.today() - timedelta(days=_days(x) - 1)).isoformat()
    rows = x.c.execute('SELECT day, SUM(CASE WHEN dollar>0 THEN dollar ELSE 0 END) di, SUM(CASE WHEN dollar<0 THEN -dollar ELSE 0 END) do, '
                       'SUM(CASE WHEN diamond>0 THEN diamond ELSE 0 END) gi, SUM(CASE WHEN diamond<0 THEN -diamond ELSE 0 END) go '
                       "FROM economy_log WHERE day>=? AND kind NOT IN ('transfer_in','transfer_out') GROUP BY day ORDER BY day", (since,)).fetchall()
    return ok(series=[{'date': r['day'], 'dollar_in': r['di'], 'dollar_out': r['do'], 'diamond_in': r['gi'], 'diamond_out': r['go']} for r in rows])


@route('admin/economy_items')
def economy_items(x):
    rows = x.c.execute("SELECT item,COUNT(*) n FROM economy_log WHERE kind='shop' GROUP BY item ORDER BY n DESC").fetchall()
    return ok(items=[{'item_key': r['item'], 'count': r['n']} for r in rows])


def snapshot_economy(c):
    if c.execute('SELECT 1 FROM econ_daily WHERE day=?', (today(),)).fetchone():
        return
    with bot_db() as b:
        tot = b.execute('SELECT COUNT(*),COALESCE(SUM(dollar),0),COALESCE(SUM(olmos),0) FROM users').fetchone()
        vip = b.execute('SELECT COUNT(*) FROM users WHERE is_vip=1').fetchone()[0] if 'is_vip' in bot_columns(b) else 0
    c.execute('INSERT OR IGNORE INTO econ_daily(day,users,total_dollar,total_diamond,vip) VALUES(?,?,?,?,?)', (today(), tot[0], tot[1], tot[2], vip))


@route('admin/economy_trend')
def economy_trend(x):
    snapshot_economy(x.c)
    since = (date.today() - timedelta(days=_days(x, 30) - 1)).isoformat()
    rows = x.c.execute('SELECT * FROM econ_daily WHERE day>=? ORDER BY day', (since,)).fetchall()
    return ok(points=[{'date': r['day'], 'total_dollar': r['total_dollar'], 'total_diamond': r['total_diamond']} for r in rows])


@route('admin/vip_growth')
def vip_growth(x):
    snapshot_economy(x.c)
    since = (date.today() - timedelta(days=_days(x, 30) - 1)).isoformat()
    return ok(points=[{'date': r['day'], 'value': r['vip']} for r in x.c.execute('SELECT * FROM econ_daily WHERE day>=? ORDER BY day', (since,))])


@route('admin/user_growth')
def user_growth(x):
    snapshot_economy(x.c)
    since = (date.today() - timedelta(days=_days(x, 30) - 1)).isoformat()
    return ok(points=[{'date': r['day'], 'value': r['users']} for r in x.c.execute('SELECT * FROM econ_daily WHERE day>=? ORDER BY day', (since,))])


@route('admin/revenue')
def revenue(x):
    def since(days):
        return x.c.execute("SELECT COALESCE(SUM(stars),0) FROM invoices WHERE status='paid' AND paid_at>=?", (now_ts() - days * 86400,)).fetchone()[0]
    rows = x.c.execute("SELECT date(paid_at,'unixepoch') d,SUM(stars) s FROM invoices WHERE status='paid' AND paid_at>=? GROUP BY d ORDER BY d",
                       (now_ts() - 30 * 86400,)).fetchall()
    return ok(today=since(1), week=since(7), month=since(30), series=[{'date': r['d'], 'stars': r['s']} for r in rows])


@route('admin/health_score')
def health_score(x):
    c = x.c
    total = c.execute('SELECT COUNT(*) FROM users').fetchone()[0] or 1
    wau = c.execute("SELECT COUNT(*) FROM users WHERE last_seen>=datetime('now','-7 days')").fetchone()[0]
    new = c.execute("SELECT COUNT(*) FROM users WHERE created_at>=datetime('now','-7 days')").fetchone()[0]
    plays = c.execute('SELECT COUNT(*) FROM games_log WHERE created_at>=?', (now_ts() - 7 * 86400,)).fetchone()[0]
    paid = c.execute("SELECT COUNT(*) FROM invoices WHERE status='paid' AND paid_at>=?", (now_ts() - 30 * 86400,)).fetchone()[0]
    b = {'growth': min(100, new * 10), 'retention': min(100, round(wau * 100 / total)), 'economy': min(100, 40 + paid * 10),
         'gameplay': min(100, plays), 'server': 100}
    return ok(overall=round(sum(b.values()) / len(b)), breakdown=b)


@route('admin/funnel')
def funnel(x):
    c = x.c
    with bot_db() as b:
        bot_users = b.execute('SELECT COUNT(*) FROM users').fetchone()[0]
        played = b.execute('SELECT COUNT(*) FROM users WHERE total_games>0').fetchone()[0]
        won = b.execute('SELECT COUNT(*) FROM users WHERE wins>0').fetchone()[0]
    web = c.execute('SELECT COUNT(*) FROM users').fetchone()[0]
    payers = c.execute("SELECT COUNT(DISTINCT user_id) FROM invoices WHERE status='paid'").fetchone()[0]
    steps, prev = [], None
    for key, n in (('bot', bot_users), ('webapp', web), ('played', played), ('won', won), ('paid', payers)):
        steps.append({'key': key, 'count': n, 'pct_of_prev': round(n * 100 / prev) if prev else 100,
                      'pct_of_total': round(n * 100 / bot_users) if bot_users else 0})
        prev = n or 1
    return ok(steps=steps)


@route('admin/top_roles')
def top_roles(x):
    return ok(roles=[])   # the bot does not record per-role statistics


@route('admin/games_log')
def games_log(x):
    c = x.c
    since = now_ts() - _days(x, 7) * 86400
    tot = c.execute('SELECT COALESCE(SUM(stake),0) s,COALESCE(SUM(payout),0) p FROM games_log WHERE created_at>=?', (since,)).fetchone()
    games = c.execute('SELECT game,COUNT(*) plays,COUNT(DISTINCT user_id) players,SUM(stake) s,SUM(payout) p FROM games_log WHERE created_at>=? '
                      'GROUP BY game ORDER BY plays DESC', (since,)).fetchall()
    per = c.execute('SELECT g.user_id,u.full_name,u.username,COUNT(*) plays,SUM(g.payout-g.stake) net FROM games_log g LEFT JOIN users u ON u.id=g.user_id '
                    'WHERE g.created_at>=? GROUP BY g.user_id', (since,)).fetchall()
    recent = c.execute('SELECT g.*,u.full_name FROM games_log g LEFT JOIN users u ON u.id=g.user_id ORDER BY g.id DESC LIMIT 30').fetchall()
    row = lambda r: {'user_id': r['user_id'], 'full_name': r['full_name'] or '', 'name': r['full_name'] or '', 'username': r['username'] or '',
                     'plays': r['plays'], 'games': r['plays'], 'net': r['net']}
    return ok(totals={'staked': tot['s'], 'paid': tot['p'], 'house': tot['s'] - tot['p'], 'to_owner': 0, 'pool': 0, 'pool_paid_all': 0,
                      'rtp': round(tot['p'] * 100 / tot['s']) if tot['s'] else 0},
              games=[{'game': g['game'], 'plays': g['plays'], 'players': g['players'], 'net': g['p'] - g['s'],
                      'rtp': round(g['p'] * 100 / g['s']) if g['s'] else 0} for g in games],
              losers=[row(r) for r in sorted(per, key=lambda r: r['net'])[:10] if r['net'] < 0],
              winners=[row(r) for r in sorted(per, key=lambda r: -r['net'])[:10] if r['net'] > 0],
              recent=[{'game': r['game'], 'name': r['full_name'] or '', 'plays': 1, 'ts': r['created_at'], 'net': r['payout'] - r['stake']} for r in recent])
