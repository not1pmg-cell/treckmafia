"""Support chat, tournaments, holidays and group settings."""
import json
import math
import time

from . import tg
from .core import ApiError, ok, route, bot_db, web_db, account, setting_int, bot_columns, now_ts, stamp, clean, to_int, json_obj, kv_get, kv_set


# ------------------------------------------------------------------ support
def _support_msg(r):
    return {'id': r['id'], 'text': r['text'], 'date': r['created_at'], 'image_url': '', 'is_from_admin': bool(r['from_admin']),
            'is_read': bool(r['is_read']), 'admin_user_id': r['sender_id'] if r['from_admin'] else None,
            'admin_name': 'TRECK MAFIYA Support'}


def _target(c, p):
    uid = to_int(p.get('customer_user_id', p.get('user_id')))
    if not uid:
        raise ApiError(400, 'invalid_user_id')
    row = c.execute('SELECT * FROM users WHERE id=?', (uid,)).fetchone()
    if not row:
        raise ApiError(404, 'user_not_found')
    return row


@route('support_unread')
def support_unread(x):
    return ok(unread=x.c.execute('SELECT COUNT(*) FROM support WHERE customer_id=? AND from_admin=1 AND is_read=0', (x.uid,)).fetchone()[0])


@route('support_history')
def support_history(x):
    x.c.execute('UPDATE support SET is_read=1 WHERE customer_id=? AND from_admin=1', (x.uid,))
    rows = x.c.execute('SELECT * FROM support WHERE customer_id=? ORDER BY id DESC LIMIT 100', (x.uid,)).fetchall()[::-1]
    return ok(messages=[_support_msg(r) for r in rows])


@route('support_clear_chat')
def support_clear_chat(x):
    x.c.execute('DELETE FROM support WHERE customer_id=?', (x.uid,))
    return ok()


def _notify_staff(c, text, exclude):
    from .core import CFG
    ids = set(CFG.ADMINS) | {r[0] for r in c.execute('SELECT user_id FROM operators')}
    for i in ids - {exclude}:
        tg.send_message(i, text)


@route('support_send', 'admin_support_reply', staff=True)
def support_send(x):
    is_reply = x.route == 'admin_support_reply'
    if is_reply and not (x.admin or x.operator):
        raise ApiError(403, 'forbidden')
    dest = _target(x.c, x.p)['id'] if is_reply else x.uid
    text = clean(x.p.get('text'))
    image = clean(x.p.get('image_url'), 200)
    if image:
        text = (text + '\n' if text else '') + '🖼 ' + image
    if not text:
        raise ApiError(400, 'text_only')
    if x.c.execute("SELECT COUNT(*) FROM support WHERE sender_id=? AND created_at>=datetime('now','-1 minute')", (x.uid,)).fetchone()[0] >= 10:
        raise ApiError(429, 'rate_limited')
    mid = x.c.execute('INSERT INTO support(customer_id,sender_id,from_admin,text,created_at) VALUES(?,?,?,?,?)',
                      (dest, x.uid, int(is_reply), text[:1000], stamp())).lastrowid
    if is_reply:
        tg.send_message(dest, '💬 Yordam xizmatidan javob keldi. Mini App → Yordam bo‘limini oching.')
    else:
        _notify_staff(x.c, f'🆘 Yangi murojaat: <b>{x.name}</b> (ID {x.uid})', x.uid)
    return ok(message=_support_msg(x.c.execute('SELECT * FROM support WHERE id=?', (mid,)).fetchone()))


@route('admin_support_list', staff=True)
def admin_support_list(x):
    rows = x.c.execute('SELECT s.*,u.full_name,u.username, EXISTS(SELECT 1 FROM support z WHERE z.customer_id=s.customer_id AND z.from_admin=0 AND z.is_read=0) unread '
                       'FROM support s JOIN users u ON u.id=s.customer_id WHERE s.id IN (SELECT MAX(id) FROM support GROUP BY customer_id) ORDER BY s.id DESC LIMIT 100')
    return ok(conversations=[dict(customer_user_id=r['customer_id'], full_name=r['full_name'], username=r['username'], unread=bool(r['unread']),
                                  last_text=r['text'], last_from_admin=bool(r['from_admin']), date=r['created_at']) for r in rows])


@route('admin_support_thread', staff=True)
def admin_support_thread(x):
    dest = _target(x.c, x.p)
    x.c.execute('UPDATE support SET is_read=1 WHERE customer_id=? AND from_admin=0', (dest['id'],))
    rows = x.c.execute('SELECT * FROM support WHERE customer_id=? ORDER BY id DESC LIMIT 100', (dest['id'],)).fetchall()[::-1]
    return ok(customer={'user_id': dest['id'], 'full_name': dest['full_name'], 'username': dest['username']},
              messages=[_support_msg(r) for r in rows])


@route('admin_support_delete_conversation', staff=True)
def admin_support_delete(x):
    dest = _target(x.c, x.p)
    x.c.execute('DELETE FROM support WHERE customer_id=?', (dest['id'],))
    return ok()


@route('admin_support_search_users', staff=True)
def admin_support_search_users(x):
    q = x.str('query', 64).lstrip('@')
    if not q:
        return ok(users=[])
    like = f'%{q}%'
    rows = x.c.execute('SELECT id,full_name,username FROM users WHERE CAST(id AS TEXT)=? OR full_name LIKE ? OR username LIKE ? LIMIT 20',
                       (q, like, like)).fetchall()
    return ok(users=[{'user_id': r['id'], 'full_name': r['full_name'], 'username': r['username']} for r in rows])


# ------------------------------------------------------------------ tournaments / ads / holidays (stored as JSON)
CONTENT_FIELDS = ('kind', 'title', 'banner_text', 'banner_image', 'banner_images', 'event_date', 'contact_username',
                  'contact_button_text', 'lang', 'status', 'winner_name', 'winner_team', 'winner_user_id', 'target_user_id')


def _content(row, c=None):
    d = json_obj(row['data'], {})
    d['id'] = row['id']
    d['clicks'] = row['clicks']
    imgs = d.get('banner_images')
    if isinstance(imgs, str):
        d['banner_images'] = json_obj(imgs, [])
    d.setdefault('banner_images', [])
    d['active'] = d.get('status') == 'active'
    if d.get('target_user_id'):
        tid = to_int(d['target_user_id'])
        if tid and c is not None:
            u = c.execute('SELECT full_name,username FROM users WHERE id=?', (tid,)).fetchone()
            if u:
                d['target_full_name'], d['target_username'] = u['full_name'], u['username']
    return d


def _items(c, entity):
    return [_content(r, c) for r in c.execute('SELECT * FROM content WHERE entity=? ORDER BY id DESC LIMIT 300', (entity,)).fetchall()]


def _lang_ok(item, lang):
    return not item.get('lang') or item.get('lang') == lang


@route('tournament')
def tournament(x):
    lang = x.str('view_lang', 5) if x.admin and x.p.get('view_lang') else 'uz'
    items = [i for i in _items(x.c, 'tournament') if _lang_ok(i, lang)]
    public = [i for i in items if not i.get('target_user_id')]
    active = [i for i in public if i.get('status') == 'active']
    personal = next((i for i in items if to_int(i.get('target_user_id')) == x.uid and i.get('status') == 'active'), None)
    info = active[0] if active else {'active': False, 'title': 'Turnirlar', 'banner_text': ''}
    if active and info.get('contact_username'):
        info['contact_user_id'] = None
    return ok(info=info, next_up=[i for i in public if i.get('status') == 'upcoming'][:10],
              history=[i for i in public if i.get('status') == 'finished'][:10], personal=personal)


@route('tournament_track_click')
def tournament_track_click(x):
    tid = x.int('tournament_id', 0)
    if tid:
        x.c.execute('UPDATE content SET clicks=clicks+1 WHERE id=?', (tid,))
    return ok()


@route('holiday')
def holiday(x):
    items = [i for i in _items(x.c, 'holiday') if _lang_ok(i, 'uz')]
    return ok(active=[i for i in items if i.get('status') == 'active'], upcoming=[i for i in items if i.get('status') == 'upcoming'])


@route('admin_tournaments_list', tm=True)
def admin_tournaments_list(x):
    items = _items(x.c, 'tournament')
    if not x.admin:
        items = [i for i in items if i.get('owner_id') == x.uid or i.get('lang') == x.tm_lang]
    return ok(tournaments=items)


@route('admin_holidays_list')
def admin_holidays_list(x):
    return ok(holidays=_items(x.c, 'holiday'))


def _save_content(x, entity):
    data = {k: x.p.get(k) for k in CONTENT_FIELDS if k in x.p}
    for k, v in list(data.items()):
        data[k] = clean(v, 4000) if isinstance(v, str) else v
    if not data.get('title'):
        raise ApiError(400, 'title_required')
    if data.get('status') not in ('active', 'upcoming', 'finished'):
        data['status'] = 'upcoming'
    if not x.admin:
        data['lang'] = x.tm_lang
        data['owner_id'] = x.uid
    iid = to_int(x.p.get('id'))
    if iid:
        row = x.c.execute('SELECT data FROM content WHERE id=? AND entity=?', (iid, entity)).fetchone()
        if not row:
            raise ApiError(404, 'not_found')
        old = json_obj(row['data'], {})
        if not x.admin and old.get('owner_id') != x.uid and old.get('lang') != x.tm_lang:
            raise ApiError(403, 'forbidden')
        old.update(data)
        x.c.execute('UPDATE content SET data=? WHERE id=?', (json.dumps(old, ensure_ascii=False), iid))
        return ok(id=iid)
    cur = x.c.execute('INSERT INTO content(entity,data,created_at) VALUES(?,?,?)', (entity, json.dumps(data, ensure_ascii=False), now_ts()))
    return ok(id=cur.lastrowid)


@route('admin_tournament_save', tm=True)
def admin_tournament_save(x):
    return _save_content(x, 'tournament')


@route('admin_holiday_save')
def admin_holiday_save(x):
    return _save_content(x, 'holiday')


@route('admin_tournament_delete', tm=True)
def admin_tournament_delete(x):
    iid = x.int('id', lo=1)
    row = x.c.execute("SELECT data FROM content WHERE id=? AND entity='tournament'", (iid,)).fetchone()
    if row and not x.admin:
        d = json_obj(row['data'], {})
        if d.get('owner_id') != x.uid and d.get('lang') != x.tm_lang:
            raise ApiError(403, 'forbidden')
    x.c.execute("DELETE FROM content WHERE id=? AND entity='tournament'", (iid,))
    return ok()


@route('admin_holiday_delete')
def admin_holiday_delete(x):
    x.c.execute("DELETE FROM content WHERE id=? AND entity='holiday'", (x.int('id', lo=1),))
    return ok()


# ------------------------------------------------------------------ groups
def _group_ids_for(x):
    """Groups of the bot where the user is an administrator (cached 10 minutes)."""
    row = x.c.execute('SELECT data,ts FROM group_admin_cache WHERE user_id=?', (x.uid,)).fetchone()
    if row and now_ts() - row['ts'] < 600:
        return json_obj(row['data'], [])
    with bot_db() as b:
        groups = [r['chat_id'] for r in b.execute('SELECT chat_id FROM group_settings ORDER BY chat_id LIMIT 300')]
    mine = []
    if tg.enabled():
        deadline = time.time() + 20
        for gid in groups:
            if time.time() > deadline:
                break
            try:
                m = tg.call('getChatMember', chat_id=gid, user_id=x.uid, timeout=4)
                if m.get('status') in ('creator', 'administrator'):
                    mine.append(gid)
            except tg.TgError:
                continue
    elif x.admin:
        mine = groups
    x.c.execute('INSERT OR REPLACE INTO group_admin_cache(user_id,data,ts) VALUES(?,?,?)', (x.uid, json.dumps(mine), now_ts()))
    return mine


def _check_group(x, chat_id):
    if x.admin:
        return
    if chat_id not in _group_ids_for(x):
        raise ApiError(403, 'not_group_admin')


@route('my_groups')
def my_groups(x):
    ids = _group_ids_for(x)
    if not ids:
        return ok(groups=[])
    with bot_db() as b:
        q = ','.join('?' * len(ids))
        rows = b.execute(f'SELECT chat_id,title FROM group_settings WHERE chat_id IN ({q})', ids).fetchall()
    return ok(groups=[{'chat_id': r['chat_id'], 'title': r['title'] or str(r['chat_id'])} for r in rows])


WEAPONS = [('himoya', '🛡 Himoya'), ('hujjat', '📁 Hujjat'), ('osishdan_himoya', '⚖️ Ovozdan himoya'), ('miltiq', '🔫 Miltiq'),
           ('doridan_himoya', '💊 Doridan himoya'), ('maska', '🎭 Maska'), ('qotildan_himoya', '⛑ Qotildan himoya'),
           ('slip_himoya', '🪤 Slip'), ('geroy', '🥷 Geroy')]
MORE = [('allow_vip_join', '👑 VIP o‘yinchilar'), ('auto_start', '▶️ Avto start'), ('show_roles', '🎭 O‘lganda rolni ko‘rsatish'),
        ('silence_dead', '🤐 O‘lganlarni jim qilish')]


@route('group_settings')
def group_settings(x):
    chat_id = x.int('chat_id')
    _check_group(x, chat_id)
    saved = {(r['grp'], r['field']): bool(r['on_']) for r in x.c.execute('SELECT grp,field,on_ FROM group_toggles WHERE chat_id=?', (chat_id,))}
    return ok(weapons=[{'field': f, 'label': l, 'on': saved.get(('weapons', f), True)} for f, l in WEAPONS],
              more=[{'field': f, 'label': l, 'on': saved.get(('more', f), f != 'silence_dead')} for f, l in MORE])


@route('group_toggle')
def group_toggle(x):
    chat_id = x.int('chat_id')
    _check_group(x, chat_id)
    grp, field = x.str('group', 10), x.str('field', 40)
    valid = {f for f, _ in WEAPONS} if grp == 'weapons' else {f for f, _ in MORE} if grp == 'more' else set()
    if field not in valid:
        raise ApiError(400, 'bad_field')
    cur = x.c.execute('SELECT on_ FROM group_toggles WHERE chat_id=? AND grp=? AND field=?', (chat_id, grp, field)).fetchone()
    default = not (grp == 'more' and field == 'silence_dead')
    new = not (bool(cur['on_']) if cur else default)
    x.c.execute('INSERT OR REPLACE INTO group_toggles(chat_id,grp,field,on_) VALUES(?,?,?,?)', (chat_id, grp, field, int(new)))
    return ok(on=new)


def _premium_prices(b):
    month = setting_int(b, 'pro_group_price')
    return {'week': max(1, math.ceil(month / 3)), 'month': month}


def _group_premium(x, chat_id):
    with bot_db() as b:
        g = b.execute('SELECT * FROM group_settings WHERE chat_id=?', (chat_id,)).fetchone()
        if not g:
            raise ApiError(404, 'group_not_found')
        prices = _premium_prices(b)
    row = x.c.execute('SELECT until FROM group_premium WHERE chat_id=?', (chat_id,)).fetchone()
    days = max(0, math.ceil((row['until'] - now_ts()) / 86400)) if row else 0
    is_prem = bool(g['pro']) if 'pro' in g.keys() else False
    return ok(is_premium=is_prem, days_left=days if row else (999 if is_prem else 0),
              balance=int(g['bank_olmos'] or 0) if 'bank_olmos' in g.keys() else 0, prices=prices)


@route('group_premium_status')
def group_premium_status(x):
    chat_id = x.int('chat_id')
    _check_group(x, chat_id)
    return _group_premium(x, chat_id)


@route('buy_group_premium')
def buy_group_premium(x):
    chat_id = x.int('chat_id')
    _check_group(x, chat_id)
    period = x.str('period', 10)
    if period not in ('week', 'month'):
        raise ApiError(400, 'bad_period')
    with bot_db(write=True) as b:
        cols = bot_columns(b, 'group_settings')
        if 'bank_olmos' not in cols or 'pro' not in cols:
            raise ApiError(503, 'not_supported')
        price = _premium_prices(b)[period]
        cur = b.execute('UPDATE group_settings SET bank_olmos=bank_olmos-?, pro=1 WHERE chat_id=? AND bank_olmos>=?', (price, chat_id, price))
        if cur.rowcount != 1:
            raise ApiError(400, 'not_enough_balance')
    row = x.c.execute('SELECT until FROM group_premium WHERE chat_id=?', (chat_id,)).fetchone()
    base = max(now_ts(), row['until']) if row else now_ts()
    x.c.execute('INSERT OR REPLACE INTO group_premium(chat_id,until) VALUES(?,?)', (chat_id, base + (7 if period == 'week' else 30) * 86400))
    return ok()


@route('admin_reset_group_balance')
def admin_reset_group_balance(x):
    with bot_db(write=True) as b:
        b.execute('UPDATE group_settings SET bank_olmos=0 WHERE chat_id=?', (x.int('chat_id'),))
    return ok()


@route('premium_groups_top')
def premium_groups_top(x):
    import re
    with bot_db() as b:
        cols = bot_columns(b, 'group_settings')
        if 'bank_olmos' not in cols:
            return ok(groups=[])
        sql = "SELECT chat_id,title,bank_olmos AS balance,invite_link FROM group_settings WHERE bank_olmos>0 AND invite_link LIKE 'https://t.me/%'"
        args = []
        if x.p.get('lang') in ('uz', 'ru', 'en') and 'lang' in cols:
            sql += ' AND lang=?'
            args.append(x.p['lang'])
        rows = b.execute(sql + ' ORDER BY bank_olmos DESC LIMIT 5', args).fetchall()
    out = []
    for g in rows:
        d = dict(g)
        if not re.fullmatch(r'https://t\.me/[A-Za-z0-9_+/=-]+', d['invite_link'] or ''):
            d['invite_link'] = ''
        out.append(d)
    return ok(groups=out)
