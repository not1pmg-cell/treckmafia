"""Personal hero (geroy): status, upgrades, market and auctions. Hero data lives in the bot DB."""
import json

from . import tg
from .core import ApiError, ok, route, bot_db, account, change_balance, add_tx, setting_int, bot_columns, now_ts, clean, PREFIX
from .features_profile import _profile_small, log_economy

HERO_STARS = 450
BALL_PRICE, SHIELD_PRICE, RELOAD_PRICE, NAME_PRICE = 100, 1200, 1300, 2500
MARKET_MIN = 20
AUCTION_HOURS = [1, 3, 6, 12, 24]
AUCTION_STEP = 0.05
SNIPE_WINDOW = 60
HERO_COLS = ('hero_name', 'hero_lvl', 'hero_pts', 'hero_hp', 'hero_max_hp', 'hero_charge')


def _need_cols(b):
    if 'has_hero' not in bot_columns(b):
        raise ApiError(503, 'hero_not_supported')


def hero_snapshot(acc):
    return {'name': acc.get('hero_name') or 'Master', 'level': int(acc.get('hero_lvl') or 1), 'patron': int(acc.get('hero_charge') or 0),
            'himoya': int(acc.get('hero_hp') or 0), 'max_himoya': int(acc.get('hero_max_hp') or 80), 'ball': int(acc.get('hero_pts') or 0)}


def hero_view(c, uid, acc):
    g = hero_snapshot(acc)
    photo = c.execute('SELECT url FROM hero_photos WHERE user_id=?', (uid,)).fetchone()
    g.update(photo_url=photo['url'] if photo else None, next_level_ball=(g['level'] + 1) * 1000, reload_price=RELOAD_PRICE,
             shield_price=SHIELD_PRICE, ball_price=BALL_PRICE, name_price=NAME_PRICE)
    return g


@route('geroy_status')
def geroy_status(x):
    with bot_db() as b:
        acc = account(b, x.uid)
        price = setting_int(b, 'hero_price')
    if not acc.get('has_hero'):
        return ok(has_geroy=False, diamond_price=price, stars_price=HERO_STARS)
    return ok(has_geroy=True, geroy=hero_view(x.c, x.uid, acc))


@route('buy_geroy')
def buy_geroy(x):
    with bot_db(write=True) as b:
        _need_cols(b)
        acc = account(b, x.uid)
        if acc.get('has_hero'):
            raise ApiError(409, 'already_have_one')
        price = setting_int(b, 'hero_price')
        change_balance(b, x.uid, olmos=-price, note=f'Geroy (-{price} 💎)')
        b.execute('UPDATE users SET has_hero=1 WHERE user_id=?', (x.uid,))
        prof = _profile_small(b, x.uid)
    log_economy(x.c, x.uid, 'hero', 'buy', 0, -price)
    return ok(profile=prof)


@route('geroy_action')
def geroy_action(x):
    act = x.str('action', 20)
    with bot_db(write=True) as b:
        _need_cols(b)
        acc = account(b, x.uid)
        if not acc.get('has_hero'):
            raise ApiError(400, 'need_geroy')
        if act == 'ball':
            change_balance(b, x.uid, olmos=-BALL_PRICE, note=f'Geroy +1000 ball (-{BALL_PRICE} 💎)')
            pts = int(acc.get('hero_pts') or 0) + 1000
            b.execute('UPDATE users SET hero_pts=?, hero_lvl=? WHERE user_id=?', (pts, max(1, pts // 1000), x.uid))
        elif act == 'shield':
            if int(acc.get('hero_hp') or 0) >= int(acc.get('hero_max_hp') or 80):
                raise ApiError(400, 'already_max')
            change_balance(b, x.uid, dollar=-SHIELD_PRICE, note=f'Geroy himoya (-{SHIELD_PRICE} 💵)')
            b.execute('UPDATE users SET hero_hp=hero_max_hp WHERE user_id=?', (x.uid,))
        elif act == 'reload':
            if int(acc.get('hero_charge') or 0) >= 10:
                raise ApiError(400, 'already_max')
            change_balance(b, x.uid, dollar=-RELOAD_PRICE, note=f'Geroy zaryad (-{RELOAD_PRICE} 💵)')
            b.execute('UPDATE users SET hero_charge=10 WHERE user_id=?', (x.uid,))
        elif act == 'rename':
            name = clean(x.p.get('name'), 60)
            if len(name) < 2:
                raise ApiError(400, 'bad_name')
            change_balance(b, x.uid, dollar=-NAME_PRICE, note=f'Geroy nomi (-{NAME_PRICE} 💵)')
            b.execute('UPDATE users SET hero_name=? WHERE user_id=?', (name, x.uid))
        elif act == 'photo':
            url = clean(x.p.get('photo_url'), 200)
            if not url.startswith(PREFIX + '/uploads/'):
                raise ApiError(400, 'bad_photo')
            x.c.execute('INSERT OR REPLACE INTO hero_photos(user_id,url) VALUES(?,?)', (x.uid, url))
        else:
            raise ApiError(400, 'bad_action')
        acc = account(b, x.uid)
        prof = _profile_small(b, x.uid)
    return ok(profile=prof, geroy=hero_view(x.c, x.uid, acc))


# ------------------------------------------------------------------ market
def _in_market(c, uid):
    return bool(c.execute("SELECT 1 FROM hero_listings WHERE seller_id=? AND status='active'", (uid,)).fetchone() or
                c.execute("SELECT 1 FROM hero_auctions WHERE seller_id=? AND status='active'", (uid,)).fetchone())


def _listing(c, r, uid):
    hero = json.loads(r['hero'])
    if r['seller_id']:
        photo = c.execute('SELECT url FROM hero_photos WHERE user_id=?', (r['seller_id'],)).fetchone()
        hero['photo_url'] = photo['url'] if photo else None
    return {'id': r['id'], 'price': r['price'], 'status': r['status'], 'seller_name': r['seller_name'],
            'is_own': r['seller_id'] == uid, 'geroy': hero}


def _transfer_hero(b, seller_id, buyer_id, snapshot):
    """Give the buyer the seller's current hero (or an admin hero) and remove it from the seller."""
    buyer = account(b, buyer_id)
    if buyer.get('has_hero'):
        raise ApiError(409, 'already_have_one')
    if seller_id:
        src = account(b, seller_id)
        if not src.get('has_hero'):
            raise ApiError(409, 'sold_or_not_exist')
        snap = hero_snapshot(src)
        b.execute('UPDATE users SET has_hero=0 WHERE user_id=?', (seller_id,))
    else:
        snap = snapshot
    b.execute('UPDATE users SET has_hero=1,hero_name=?,hero_lvl=?,hero_pts=?,hero_hp=?,hero_max_hp=?,hero_charge=? WHERE user_id=?',
              (snap['name'], snap['level'], snap['ball'], snap['himoya'], snap['max_himoya'], snap['patron'], buyer_id))


def _photo_move(c, seller_id, buyer_id):
    if seller_id:
        c.execute('UPDATE OR REPLACE hero_photos SET user_id=? WHERE user_id=?', (buyer_id, seller_id))


def _market_route(x, sub):
    c = x.c
    if sub == 'list':
        page = x.int('page', 1, lo=1, hi=1000)
        rows = c.execute("SELECT * FROM hero_listings WHERE status='active' ORDER BY id DESC LIMIT 21 OFFSET ?", ((page - 1) * 20,)).fetchall()
        return ok(listings=[_listing(c, r, x.uid) for r in rows[:20]], has_more=len(rows) > 20)
    if sub == 'my':
        rows = c.execute('SELECT * FROM hero_listings WHERE seller_id=? ORDER BY id DESC LIMIT 30', (x.uid,)).fetchall()
        with bot_db() as b:
            acc = account(b, x.uid)
        return ok(listings=[_listing(c, r, x.uid) for r in rows], has_geroy=bool(acc.get('has_hero')),
                  geroy=hero_snapshot(acc) if acc.get('has_hero') else None)
    if sub == 'create':
        price = x.int('price', lo=MARKET_MIN, hi=1_000_000, err='bad_price')
        with bot_db() as b:
            acc = account(b, x.uid)
        if not acc.get('has_hero'):
            raise ApiError(400, 'need_geroy')
        if _in_market(c, x.uid):
            raise ApiError(409, 'in_market')
        c.execute('INSERT INTO hero_listings(seller_id,seller_name,price,hero,created_at) VALUES(?,?,?,?,?)',
                  (x.uid, x.name[:40], price, json.dumps(hero_snapshot(acc)), now_ts()))
        return ok()
    if sub == 'update_price':
        price = x.int('price', lo=MARKET_MIN, hi=1_000_000, err='bad_price')
        c.execute("UPDATE hero_listings SET price=? WHERE id=? AND seller_id=? AND status='active'", (price, x.int('listing_id', lo=1), x.uid))
        return ok()
    if sub == 'cancel':
        c.execute("UPDATE hero_listings SET status='cancelled' WHERE id=? AND seller_id=? AND status='active'", (x.int('listing_id', lo=1), x.uid))
        return ok()
    if sub == 'buy':
        lid = x.int('listing_id', lo=1)
        r = c.execute("SELECT * FROM hero_listings WHERE id=? AND status='active'", (lid,)).fetchone()
        if not r:
            raise ApiError(404, 'sold_or_not_exist')
        if r['seller_id'] == x.uid:
            raise ApiError(400, 'cannot_buy_own')
        with bot_db(write=True) as b:
            try:
                change_balance(b, x.uid, olmos=-r['price'], note=f"Geroy sotib olindi (-{r['price']} 💎)")
            except ApiError:
                raise ApiError(400, 'not_enough_diamond')
            _transfer_hero(b, r['seller_id'], x.uid, json.loads(r['hero']))
            if r['seller_id']:
                change_balance(b, r['seller_id'], olmos=r['price'], note=f"Geroy sotildi (+{r['price']} 💎)")
            prof = _profile_small(b, x.uid)
        c.execute("UPDATE hero_listings SET status='sold',buyer_id=? WHERE id=?", (x.uid, lid))
        _photo_move(c, r['seller_id'], x.uid)
        log_economy(c, x.uid, 'hero_market', str(lid), 0, -r['price'])
        if r['seller_id']:
            tg.send_message(r['seller_id'], f"🥷 Geroyingiz {r['price']} 💎 ga sotildi!")
        return ok(profile=prof)
    if sub.startswith('admin/'):
        if not x.admin:
            raise ApiError(403, 'forbidden')
        act = sub[6:]
        if act == 'list':
            rows = c.execute("SELECT * FROM hero_listings WHERE status='active' ORDER BY id DESC LIMIT 100").fetchall()
            return ok(listings=[_listing(c, r, x.uid) for r in rows])
        if act == 'cancel':
            c.execute("UPDATE hero_listings SET status='cancelled' WHERE id=?", (x.int('listing_id', lo=1),))
            return ok()
        if act == 'create':
            name = clean(x.p.get('name'), 60) or 'Master'
            level = x.int('level', 1, lo=1, hi=100)
            mode = x.str('mode', 10)
            hero = {'name': name, 'level': level, 'patron': 10, 'himoya': 80, 'max_himoya': 80, 'ball': level * 1000}
            if mode == 'auction':
                price = x.int('price', lo=1, hi=1_000_000, err='bad_price')
                hours = x.int('hours', 6)
                if hours not in AUCTION_HOURS:
                    hours = 6
                c.execute('INSERT INTO hero_auctions(seller_id,seller_name,start_price,hero,ends_at,created_at) VALUES(NULL,?,?,?,?,?)',
                          ('TRECK MAFIYA', price, json.dumps(hero), now_ts() + hours * 3600, now_ts()))
            else:
                price = x.int('price', lo=MARKET_MIN, hi=1_000_000, err='bad_price')
                c.execute('INSERT INTO hero_listings(seller_id,seller_name,price,hero,created_at) VALUES(NULL,?,?,?,?)',
                          ('TRECK MAFIYA', price, json.dumps(hero), now_ts()))
            return ok()
    raise ApiError(404, 'unknown_route')


for _sub in ('list', 'my', 'create', 'update_price', 'cancel', 'buy', 'admin/list', 'admin/cancel', 'admin/create'):
    route('geroy_market/' + _sub)(lambda x, _s=_sub: _market_route(x, _s))


# ------------------------------------------------------------------ auctions
def min_bid(a):
    return a['start_price'] if not a['current_bid'] else a['current_bid'] + max(1, int(a['current_bid'] * AUCTION_STEP))


def settle_auctions(c):
    for a in c.execute("SELECT * FROM hero_auctions WHERE status='active' AND ends_at<=?", (now_ts(),)).fetchall():
        if not a['leader_id']:
            c.execute("UPDATE hero_auctions SET status='expired' WHERE id=?", (a['id'],))
            continue
        try:
            with bot_db(write=True) as b:
                _transfer_hero(b, a['seller_id'], a['leader_id'], json.loads(a['hero']))
                if a['seller_id']:
                    change_balance(b, a['seller_id'], olmos=a['current_bid'], note=f"Auksion: geroy sotildi (+{a['current_bid']} 💎)")
            c.execute("UPDATE hero_auctions SET status='sold' WHERE id=?", (a['id'],))
            _photo_move(c, a['seller_id'], a['leader_id'])
            tg.send_message(a['leader_id'], f"🏆 Auksionda geroyni {a['current_bid']} 💎 ga yutdingiz!")
        except ApiError:
            with bot_db(write=True) as b:   # winner cannot receive it: refund the bid
                change_balance(b, a['leader_id'], olmos=a['current_bid'], note=f"Auksion qaytarildi (+{a['current_bid']} 💎)")
            c.execute("UPDATE hero_auctions SET status='failed' WHERE id=?", (a['id'],))


def _auction_card(c, a, uid):
    hero = json.loads(a['hero'])
    if a['seller_id']:
        photo = c.execute('SELECT url FROM hero_photos WHERE user_id=?', (a['seller_id'],)).fetchone()
        hero['photo_url'] = photo['url'] if photo else None
    return {'id': a['id'], 'geroy': hero, 'seller_name': a['seller_name'], 'ends_in': max(0, a['ends_at'] - now_ts()),
            'current_bid': a['current_bid'], 'start_price': a['start_price'], 'leader_name': a['leader_name'],
            'you_lead': a['leader_id'] == uid, 'min_bid': min_bid(a), 'is_yours': a['seller_id'] == uid}


def _auction_route(x, sub):
    c = x.c
    settle_auctions(c)
    if sub == 'list':
        rows = c.execute("SELECT * FROM hero_auctions WHERE status='active' ORDER BY ends_at LIMIT 50").fetchall()
        with bot_db() as b:
            acc = account(b, x.uid)
        mine = [r for r in rows if r['seller_id'] == x.uid]
        return ok(durations=AUCTION_HOURS, has_geroy=bool(acc.get('has_hero')),
                  in_market=bool(c.execute("SELECT 1 FROM hero_listings WHERE seller_id=? AND status='active'", (x.uid,)).fetchone()),
                  my=[_auction_card(c, r, x.uid) for r in mine], auctions=[_auction_card(c, r, x.uid) for r in rows])
    if sub == 'create':
        price = x.int('start_price', lo=1, hi=1_000_000, err='bad_price')
        hours = x.int('hours', 6)
        if hours not in AUCTION_HOURS:
            raise ApiError(400, 'bad_price')
        with bot_db() as b:
            acc = account(b, x.uid)
        if not acc.get('has_hero'):
            raise ApiError(400, 'need_geroy')
        if c.execute("SELECT 1 FROM hero_auctions WHERE seller_id=? AND status='active'", (x.uid,)).fetchone():
            raise ApiError(409, 'have_active')
        if c.execute("SELECT 1 FROM hero_listings WHERE seller_id=? AND status='active'", (x.uid,)).fetchone():
            raise ApiError(409, 'in_market')
        c.execute('INSERT INTO hero_auctions(seller_id,seller_name,start_price,hero,ends_at,created_at) VALUES(?,?,?,?,?,?)',
                  (x.uid, x.name[:40], price, json.dumps(hero_snapshot(acc)), now_ts() + hours * 3600, now_ts()))
        return ok()
    if sub == 'bid':
        aid = x.int('auction_id', lo=1)
        amount = x.int('amount', lo=1, err='bid_too_low')
        a = c.execute("SELECT * FROM hero_auctions WHERE id=? AND status='active'", (aid,)).fetchone()
        if not a or a['ends_at'] <= now_ts():
            raise ApiError(409, 'ended')
        if a['seller_id'] == x.uid:
            raise ApiError(400, 'own')
        if a['leader_id'] == x.uid:
            raise ApiError(409, 'already_leader')
        if amount < min_bid(a):
            raise ApiError(400, 'bid_too_low')
        with bot_db(write=True) as b:
            if account(b, x.uid).get('has_hero'):
                raise ApiError(409, 'already_have_one')
            change_balance(b, x.uid, olmos=-amount, note=f'Auksion taklifi (-{amount} 💎)')
            if a['leader_id']:
                change_balance(b, a['leader_id'], olmos=a['current_bid'], note=f"Auksion: taklif qaytdi (+{a['current_bid']} 💎)")
        extended = a['ends_at'] - now_ts() < SNIPE_WINDOW
        cur = c.execute("UPDATE hero_auctions SET leader_id=?,leader_name=?,current_bid=?,ends_at=? WHERE id=? AND current_bid=? AND status='active'",
                        (x.uid, x.name[:40], amount, a['ends_at'] + (SNIPE_WINDOW if extended else 0), aid, a['current_bid']))
        if cur.rowcount != 1:
            with bot_db(write=True) as b:
                change_balance(b, x.uid, olmos=amount, note=f'Auksion: taklif qaytdi (+{amount} 💎)')
                if a['leader_id']:
                    change_balance(b, a['leader_id'], olmos=-a['current_bid'])
            raise ApiError(409, 'bid_too_low')
        if a['leader_id']:
            tg.send_message(a['leader_id'], f"⚠️ Geroy auksionida taklifingiz oshirildi: {amount} 💎")
        return ok(extended=extended)
    if sub == 'cancel':
        aid = x.int('auction_id', lo=1)
        a = c.execute("SELECT * FROM hero_auctions WHERE id=? AND status='active'", (aid,)).fetchone()
        if not a or (a['seller_id'] != x.uid and not x.admin):
            raise ApiError(404, 'not_found')
        if a['leader_id']:
            raise ApiError(409, 'has_bids')
        c.execute("UPDATE hero_auctions SET status='cancelled' WHERE id=?", (aid,))
        return ok()
    raise ApiError(404, 'unknown_route')


for _sub in ('list', 'create', 'bid', 'cancel'):
    route('geroy_auction/' + _sub)(lambda x, _s=_sub: _auction_route(x, _s))
route('geroy_auction')(lambda x: _auction_route(x, 'list'))
route('geroy_market')(lambda x: _market_route(x, 'list'))
