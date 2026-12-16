"""Shop of real Telegram gifts and Telegram Premium, paid with olmos.

The bot sends the gift / Premium from its own Telegram Stars balance
(Bot API sendGift / giftPremiumSubscription). The admin sets an olmos price for
each item; items without a price are not sold. Collectible (resale/auction)
NFTs need a Telegram business account, which bots cannot use, so those
sections stay empty.
"""
import gzip
import json
import time

from . import tg
from .core import ApiError, ok, route, bot_db, account, change_balance, now_ts, clean, kv_get, kv_set, PREFIX, CFG
from .features_profile import _profile_small, log_economy

PREMIUM_STARS = {3: 1000, 6: 1500, 12: 2500}


def _sticker_files(gift):
    """Download the gift sticker once: animated .tgs -> lottie .json, plus a thumbnail."""
    gid = gift['id']
    d = tg.cache_dir('stickers')
    poster = anim = None
    st = gift.get('sticker') or {}
    try:
        thumb = (st.get('thumbnail') or {}).get('file_id')
        if thumb:
            f = d / f'{gid}.webp'
            if not f.exists():
                tg.download(thumb, f)
            poster = f'{PREFIX}/stickers/{gid}.webp'
        if st.get('is_animated') and st.get('file_id'):
            j = d / f'{gid}.json'
            if not j.exists():
                raw = d / f'{gid}.tgs'
                tg.download(st['file_id'], raw)
                j.write_bytes(gzip.decompress(raw.read_bytes()))
                raw.unlink(missing_ok=True)
            anim = f'{PREFIX}/stickers/{gid}.json'
    except Exception:
        pass
    return poster, anim


def sync_gifts(c):
    gifts = (tg.call('getAvailableGifts') or {}).get('gifts') or []
    for g in gifts:
        poster, anim = _sticker_files(g)
        c.execute('INSERT INTO gift_catalog(gift_id,star_count,sticker_path,anim_path,total,remains,synced_at) VALUES(?,?,?,?,?,?,?) '
                  'ON CONFLICT(gift_id) DO UPDATE SET star_count=excluded.star_count,sticker_path=excluded.sticker_path,'
                  'anim_path=excluded.anim_path,total=excluded.total,remains=excluded.remains,synced_at=excluded.synced_at',
                  (g['id'], int(g.get('star_count') or 0), poster, anim, g.get('total_count'), g.get('remaining_count'), now_ts()))
    ids = [g['id'] for g in gifts]
    if ids:
        c.execute(f"DELETE FROM gift_catalog WHERE gift_id NOT IN ({','.join('?' * len(ids))})", ids)
    return len(gifts)


def _gift_item(r):
    return {'id': r['gift_id'], 'sticker_path': r['sticker_path'], 'anim_path': r['anim_path'], 'stock': r['stock'],
            'limited': bool(r['total']), 'total': r['total'], 'remains': r['remains'], 'diamond_price': r['diamond_price'],
            'stars_price': r['star_count'], 'availability_total': r['total'], 'availability_remains': r['remains'],
            'is_active': bool(r['diamond_price'])}


def _budget_left(c):
    budget = kv_get(c, 'stars_budget')
    if budget is None:
        return None
    spent = c.execute("SELECT COALESCE(SUM(stars),0) FROM shop_purchases WHERE status='sent' AND id>?", (kv_get(c, 'stars_budget_from', 0),)).fetchone()[0]
    return max(0, int(budget) - spent)


def _recipient(c, uid, to):
    if not to:
        return uid, None
    to = clean(str(to), 32).lstrip('@')
    with bot_db() as b:
        r = b.execute('SELECT user_id FROM users WHERE lower(username)=lower(?)', (to,)).fetchone()
    if not r:
        r = c.execute('SELECT id AS user_id FROM users WHERE lower(username)=lower(?)', (to,)).fetchone()
    if not r:
        raise ApiError(404, 'user_not_found_tg')
    return r['user_id'], to


def _charge_and_send(x, kind, ref, price, stars, to, send, sticker=None, months=None):
    budget = _budget_left(x.c)
    if budget is not None and budget < stars:
        raise ApiError(503, 'not_available')
    rid, rname = _recipient(x.c, x.uid, to)
    with bot_db(write=True) as b:
        try:
            change_balance(b, x.uid, olmos=-price, note=f"{'Premium' if kind == 'premium' else 'Sovg‘a'} (-{price} 💎)")
        except ApiError:
            raise ApiError(400, 'not_enough_diamond')
    pid = x.c.execute('INSERT INTO shop_purchases(user_id,kind,ref,months,diamond_price,stars,status,recipient,recipient_id,sticker_path,date) '
                      'VALUES(?,?,?,?,?,?,?,?,?,?,?)', (x.uid, kind, ref, months, price, stars, 'pending', rname, rid, sticker,
                                                       time.strftime('%Y-%m-%d %H:%M'))).lastrowid
    x.c.commit()
    try:
        send(rid)
        x.c.execute("UPDATE shop_purchases SET status='sent' WHERE id=?", (pid,))
    except tg.TgError as e:
        with bot_db(write=True) as b:
            change_balance(b, x.uid, olmos=price, note=f'Qaytarildi (+{price} 💎)')
        x.c.execute("UPDATE shop_purchases SET status='refunded' WHERE id=?", (pid,))
        x.c.commit()
        msg = str(e).lower()
        raise ApiError(503, 'stars_balance_low' if 'balance' in msg or 'not enough' in msg else 'not_available')
    log_economy(x.c, x.uid, 'nft' if kind == 'gift' else 'premium', ref, 0, -price)
    with bot_db() as b:
        return ok(profile=_profile_small(b, x.uid))


@route('catalog_status')
def catalog_status(x):
    n = x.c.execute('SELECT COUNT(*) FROM gift_catalog WHERE diamond_price>0').fetchone()[0]
    return ok(configured=n > 0, items=[])


@route('nft_market_list')
def nft_market_list(x):
    rows = x.c.execute('SELECT * FROM gift_catalog WHERE diamond_price>0 AND (stock IS NULL OR stock>0) '
                       'AND (total IS NULL OR remains>0) ORDER BY diamond_price').fetchall()
    return ok(items=[_gift_item(r) for r in rows])


@route('nft_market_buy')
def nft_market_buy(x):
    gid = x.str('id', 64)
    r = x.c.execute('SELECT * FROM gift_catalog WHERE gift_id=? AND diamond_price>0', (gid,)).fetchone()
    if not r or r['stock'] == 0:
        raise ApiError(404, 'not_available')
    if r['stock'] is not None:
        x.c.execute('UPDATE gift_catalog SET stock=stock-1 WHERE gift_id=? AND stock>0', (gid,))
    try:
        return _charge_and_send(x, 'gift', gid, r['diamond_price'], r['star_count'], x.p.get('to'),
                                lambda uid: tg.call('sendGift', user_id=uid, gift_id=gid, text='TRECK MAFIYA 🎁'), r['sticker_path'])
    except ApiError:
        if r['stock'] is not None:
            x.c.execute('UPDATE gift_catalog SET stock=stock+1 WHERE gift_id=?', (gid,))
        raise


@route('nft_market_feed')
def nft_market_feed(x):
    rows = x.c.execute("SELECT p.*,u.full_name FROM shop_purchases p LEFT JOIN users u ON u.id=p.user_id WHERE p.status='sent' ORDER BY p.id DESC LIMIT 20").fetchall()
    return ok(items=[{'title': 'Telegram Premium' if r['kind'] == 'premium' else "Telegram sovg'asi", 'sticker_path': r['sticker_path'],
                      'name': r['full_name'] or 'Player', 'diamond_price': r['diamond_price'], 'kind': r['kind'], 'months': r['months'],
                      'date': r['date']} for r in rows])


@route('nft_market_my_purchases')
def my_purchases(x):
    rows = x.c.execute('SELECT * FROM shop_purchases WHERE user_id=? ORDER BY id DESC LIMIT 50', (x.uid,)).fetchall()
    return ok(items=[{'kind': r['kind'] if r['kind'] == 'premium' else 'gift', 'months': r['months'], 'sticker_path': r['sticker_path'],
                      'recipient': r['recipient'], 'status': r['status'], 'date': r['date'], 'diamond_price': r['diamond_price'],
                      'title': ''} for r in rows])


@route('premium_market_list')
def premium_market_list(x):
    rows = x.c.execute('SELECT * FROM premium_prices WHERE diamond_price>0 AND (stock IS NULL OR stock>0) ORDER BY months').fetchall()
    return ok(items=[{'id': r['months'], 'months': r['months'], 'diamond_price': r['diamond_price'], 'stock': r['stock']} for r in rows])


@route('premium_market_buy')
def premium_market_buy(x):
    months = x.int('id')
    r = x.c.execute('SELECT * FROM premium_prices WHERE months=? AND diamond_price>0', (months,)).fetchone()
    if not r or months not in PREMIUM_STARS or r['stock'] == 0:
        raise ApiError(404, 'not_available')
    if r['stock'] is not None:
        x.c.execute('UPDATE premium_prices SET stock=stock-1 WHERE months=? AND stock>0', (months,))
    stars = PREMIUM_STARS[months]
    try:
        return _charge_and_send(x, 'premium', str(months), r['diamond_price'], stars, x.p.get('to'),
                                lambda uid: tg.call('giftPremiumSubscription', user_id=uid, month_count=months, star_count=stars,
                                                    text='TRECK MAFIYA 👑'), months=months)
    except ApiError:
        if r['stock'] is not None:
            x.c.execute('UPDATE premium_prices SET stock=stock+1 WHERE months=?', (months,))
        raise


# Collectible NFTs (resale market, own auctions) are not available to bots.
@route('resale_market_types', 'own_nft_list', 'own_nft_winners')
def empty_items(x):
    return ok(items=[])


@route('resale_market_list')
def resale_market_list(x):
    return ok(items=[], total=0, has_more=False)


@route('resale_market_buy', 'own_nft_buy', 'own_nft_bid', 'own_nft_detail', 'own_nft_watch')
def not_available(x):
    raise ApiError(400, 'not_available')


# ------------------------------------------------------------------ admin
@route('admin_nft_sync')
def admin_nft_sync(x):
    try:
        return ok(count=sync_gifts(x.c))
    except tg.TgError:
        raise ApiError(502, 'telegram_error')


@route('admin_premium_sync')
def admin_premium_sync(x):
    for m in PREMIUM_STARS:
        x.c.execute('INSERT OR IGNORE INTO premium_prices(months) VALUES(?)', (m,))
    return ok(count=len(PREMIUM_STARS))


@route('admin_nft_resale_sync')
def admin_nft_resale_sync(x):
    return ok(count=0)


@route('admin_nft_list')
def admin_nft_list(x):
    if not x.c.execute('SELECT 1 FROM gift_catalog LIMIT 1').fetchone():
        try:
            sync_gifts(x.c)
        except tg.TgError:
            pass
    rows = x.c.execute('SELECT * FROM gift_catalog ORDER BY star_count').fetchall()
    return ok(items=[_gift_item(r) for r in rows])


def _price_args(x):
    raw = x.p.get('diamond_price')
    price = None if raw in ('', None) else x.int('diamond_price', lo=1, hi=1_000_000, err='bad_price')
    stock = x.p.get('stock')
    stock = None if stock in ('', None) else x.int('stock', lo=0, hi=1_000_000)
    return price, stock


@route('admin_nft_set_price')
def admin_nft_set_price(x):
    price, stock = _price_args(x)
    x.c.execute('UPDATE gift_catalog SET diamond_price=?, stock=? WHERE gift_id=?', (price, stock, x.str('id', 64)))
    return ok()


@route('admin_premium_list')
def admin_premium_list(x):
    if not x.c.execute('SELECT 1 FROM premium_prices').fetchone():
        admin_premium_sync(x)
    rows = x.c.execute('SELECT * FROM premium_prices ORDER BY months').fetchall()
    return ok(items=[{'id': r['months'], 'months': r['months'], 'stars_price': PREMIUM_STARS.get(r['months'], 0),
                      'diamond_price': r['diamond_price'], 'stock': r['stock']} for r in rows])


@route('admin_premium_set_price')
def admin_premium_set_price(x):
    price, stock = _price_args(x)
    x.c.execute('UPDATE premium_prices SET diamond_price=?, stock=? WHERE months=?', (price, stock, x.int('id')))
    return ok()


@route('admin_nft_stars_balance')
def admin_nft_stars_balance(x):
    try:
        real = int((tg.call('getMyStarBalance') or {}).get('amount') or 0)
    except tg.TgError:
        real = 0
    budget = kv_get(x.c, 'stars_budget')
    left = _budget_left(x.c)
    return ok(balance=min(real, left) if left is not None else real, budget=budget, real_balance=real, can_edit_budget=x.owner)


@route('admin_nft_set_budget')
def admin_nft_set_budget(x):
    if not x.owner:
        raise ApiError(403, 'forbidden')
    raw = x.p.get('budget')
    budget = None if raw in ('', None) else x.int('budget', lo=0, hi=10_000_000)
    kv_set(x.c, 'stars_budget', budget)
    last = x.c.execute('SELECT COALESCE(MAX(id),0) FROM shop_purchases').fetchone()[0]
    kv_set(x.c, 'stars_budget_from', last)
    return ok()


def _history(x, kind):
    rows = x.c.execute("SELECT p.*,u.full_name,u.username FROM shop_purchases p LEFT JOIN users u ON u.id=p.user_id WHERE p.kind=? "
                       "AND p.date>=? ORDER BY p.id DESC LIMIT 100", (kind, time.strftime('%Y-%m-%d'))).fetchall()
    return ok(items=[{'buyer_name': r['full_name'] or '', 'buyer_user_id': r['user_id'], 'buyer_username': r['username'] or '',
                      'date': r['date'], 'diamond_price': r['diamond_price'], 'error_text': '', 'months': r['months'],
                      'recipient': r['recipient'], 'status': r['status'], 'title': 'Telegram Premium' if kind == 'premium' else "Telegram sovg'asi"}
                     for r in rows])


@route('admin_nft_purchase_history')
def admin_nft_history(x):
    return _history(x, 'gift')


@route('admin_premium_purchase_history')
def admin_premium_history(x):
    return _history(x, 'premium')


@route('admin_nft_resale_purchase_history')
def admin_resale_history(x):
    return ok(items=[])


@route('admin_resale_types', 'admin_own_nft_list', 'admin_own_soon_list')
def admin_resale_types(x):
    return ok(items=[], rate=None, sold=0, sold_sum=0, sold_total=0)


@route('admin_resale_listings')
def admin_resale_listings(x):
    return ok(items=[], next_offset='')


@route('admin_resale_rate_set', 'admin_resale_type_set', 'admin_resale_listing_pick', 'admin_resale_listing_soon',
       'admin_resale_listing_hide', 'admin_resale_buy_self', 'admin_resale_to_own', 'admin_own_nft_set', 'admin_own_nft_sync')
def admin_resale_noop(x):
    raise ApiError(400, 'not_available')
