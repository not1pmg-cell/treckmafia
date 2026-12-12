"""Periodic jobs (run by the background sweeper every ~20 s)."""
import logging

from .core import web_db, bot_db, bot_columns, now_ts

log = logging.getLogger('treck.tasks')


def _safe(fn, *a):
    try:
        with web_db() as c:
            fn(c, *a)
    except Exception:
        log.exception('task %s failed', getattr(fn, '__name__', fn))


def expire_vip(c):
    rows = c.execute('SELECT user_id FROM vip WHERE until<=?', (now_ts(),)).fetchall()
    if not rows:
        return
    with bot_db(write=True) as b:
        if 'is_vip' in bot_columns(b):
            for r in rows:
                b.execute('UPDATE users SET is_vip=0 WHERE user_id=?', (r['user_id'],))
    c.execute('DELETE FROM vip WHERE until<=?', (now_ts(),))


def expire_group_premium(c):
    rows = c.execute('SELECT chat_id FROM group_premium WHERE until<=?', (now_ts(),)).fetchall()
    if not rows:
        return
    with bot_db(write=True) as b:
        if 'pro' in bot_columns(b, 'group_settings'):
            for r in rows:
                b.execute('UPDATE group_settings SET pro=0 WHERE chat_id=?', (r['chat_id'],))
    c.execute('DELETE FROM group_premium WHERE until<=?', (now_ts(),))


def run_all():
    from .features_games import settle_rounds
    from .features_pvp import sweep
    from .features_hero import settle_auctions
    from .features_profile import check_invoices
    from .features_admin import snapshot_economy
    for fn in (settle_rounds, sweep, settle_auctions, expire_vip, expire_group_premium, check_invoices, snapshot_economy):
        _safe(fn)
