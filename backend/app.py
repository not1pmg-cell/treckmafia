"""TRECK MAFIYA Mini App HTTP server (FastAPI)."""
import hashlib
import hmac
import json
import logging
import re
import secrets
import sqlite3
import threading
import time
from pathlib import Path
from urllib.parse import parse_qsl

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from . import core, tg
from .core import CFG, PREFIX, ROOT, ROUTES, ApiError, Ctx, ok, clean, stamp, web_db, bot_db

# feature modules register their routes on import
from . import features_profile, features_social, features_games, features_pvp, features_hero, \
    features_content, features_admin, features_market  # noqa: F401

log = logging.getLogger('treck')

app = FastAPI(title='TRECK MAFIYA', docs_url=None, redoc_url=None, openapi_url=None)


# Old tests and scripts patch these module attributes directly; keep them in sync with CFG.
def _sync_cfg():
    for name in ('DB', 'TOKEN', 'ADMINS', 'BOT_DB'):
        if name in globals() and globals()[name] is not getattr(CFG, name):
            setattr(CFG, name, globals()[name])


DB, TOKEN, ADMINS, BOT_DB = CFG.DB, CFG.TOKEN, CFG.ADMINS, CFG.BOT_DB


@app.exception_handler(ApiError)
async def api_error(request, exc):
    return JSONResponse({'ok': False, 'error': exc.error, **exc.extra}, status_code=exc.status)


@app.exception_handler(Exception)
async def server_error(request, exc):
    log.exception('Unhandled error on %s', request.url.path)
    return JSONResponse({'ok': False, 'error': 'server_error'}, status_code=500)


_sweeper_started = False


@app.on_event('startup')
def initialize():
    global _sweeper_started
    _sync_cfg()
    if CFG.BOT_DB:
        if CFG.DB.resolve() == Path(CFG.BOT_DB).resolve():
            raise RuntimeError('Web DB must be separate from original bot DB')
        with bot_db() as c:
            c.execute('SELECT user_id,dollar,olmos,wins,total_games FROM users LIMIT 1')
    with web_db() as c:
        c.execute('PRAGMA journal_mode=WAL')
        c.executescript((ROOT / 'backend/schema.sql').read_text())
    if not _sweeper_started and __import__('os').environ.get('TRECK_SWEEPER', '1') != '0':
        _sweeper_started = True
        threading.Thread(target=_sweeper, name='treck-sweeper', daemon=True).start()


def _sweeper():
    from . import tasks
    while True:
        time.sleep(20)
        try:
            tasks.run_all()
        except Exception:
            log.exception('sweeper failed')


def authenticate(raw):
    if not CFG.TOKEN:
        raise ApiError(503, 'bot_token_not_configured')
    if not isinstance(raw, str) or not raw or len(raw) > 16384:
        raise ApiError(401, 'invalid_init_data')
    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True)
        fields = dict(pairs)
        if len(fields) != len(pairs):
            raise ValueError()
        given = fields.pop('hash')
        check = '\n'.join(f'{k}={v}' for k, v in sorted(fields.items()))
        key = hmac.new(b'WebAppData', CFG.TOKEN.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(hmac.new(key, check.encode(), hashlib.sha256).hexdigest(), given):
            raise ValueError()
        age = time.time() - int(fields['auth_date'])
        if not -30 <= age <= 86400:
            raise ValueError()
        u = json.loads(fields['user'])
        if type(u['id']) is not int or not 0 < u['id'] < 2 ** 53:
            raise ValueError()
        return u
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
        raise ApiError(401, 'invalid_init_data')


def _identity(u):
    """Checks ban / maintenance, registers the web user, returns flags."""
    uid = u['id']
    name = ' '.join(filter(None, [clean(u.get('first_name'), 100), clean(u.get('last_name'), 100)])) or 'Player'
    username = clean(u.get('username'), 64)
    core.ensure_local_account(uid, name, username)
    owner = uid in CFG.ADMINS
    with bot_db() as b:
        acc = core.account(b, uid)
        if acc.get('banned'):
            raise ApiError(403, 'banned')
        bot_admin = core.is_bot_admin(b, uid)
        if not owner and not bot_admin and core.setting(b, 'maintenance', '0') == '1':
            raise ApiError(503, 'maintenance')
    with web_db() as c:
        now = stamp()
        c.execute('INSERT INTO users(id,full_name,username,created_at,last_seen) VALUES(?,?,?,?,?) '
                  'ON CONFLICT(id) DO UPDATE SET full_name=excluded.full_name,username=excluded.username,last_seen=excluded.last_seen',
                  (uid, name, username, now, now))
        operator = c.execute('SELECT 1 FROM operators WHERE user_id=?', (uid,)).fetchone() is not None
    return owner or bot_admin, operator, owner


def _dispatch(route, payload, tg_user):
    _sync_cfg()
    entry = ROUTES.get(route)
    if entry is None:
        raise ApiError(404, 'unknown_route')
    fn, need_admin, need_staff, need_tm = entry
    is_admin, is_operator, is_owner = _identity(tg_user)
    with web_db() as c:
        tm = c.execute('SELECT lang FROM tournament_managers WHERE user_id=?', (tg_user['id'],)).fetchone()
        if (need_admin or route.startswith('admin')) and not is_admin \
                and not (need_staff and is_operator) and not (need_tm and tm):
            raise ApiError(403, 'forbidden')
        x = Ctx(tg_user['id'], tg_user, payload, c, is_admin, is_operator, is_owner, route)
        x.tm_lang = tm['lang'] if tm else None
        result = fn(x)
    return result if result is not None else ok()


UPLOAD_ROUTES = {'support_upload_image', 'admin_upload_banner'}
IMAGE_TYPES = {b'\xff\xd8\xff': '.jpg', b'\x89PNG': '.png', b'GIF8': '.gif', b'RIFF': '.webp'}


def _save_upload(data: bytes, allow_video=False):
    ext = next((e for sig, e in IMAGE_TYPES.items() if data.startswith(sig)), None)
    if ext == '.webp' and data[8:12] != b'WEBP':
        ext = None
    if ext is None and allow_video and data[4:8] == b'ftyp':
        ext = '.mp4'
    if ext is None:
        raise ApiError(400, 'bad_file_type')
    name = secrets.token_hex(12) + ext
    d = tg.cache_dir('uploads')
    (d / name).write_bytes(data)
    return f'{PREFIX}/uploads/{name}'


@app.post(PREFIX + '/api/{route:path}')
async def route_api(route: str, request: Request):
    ctype = request.headers.get('content-type', '')
    if route in UPLOAD_ROUTES and ctype.startswith('multipart/'):
        if int(request.headers.get('content-length', '0') or 0) > 9 * 1024 * 1024:
            raise ApiError(413, 'file_too_large')
        form = await request.form()
        u = authenticate(form.get('initData') or request.headers.get('X-Telegram-Init-Data', ''))
        f = form.get('file')
        if f is None or not hasattr(f, 'read'):
            raise ApiError(400, 'no_file')
        data = await f.read()
        if len(data) > 8 * 1024 * 1024:
            raise ApiError(413, 'file_too_large')

        def save():
            is_admin, is_operator, _ = _identity(u)
            if route == 'admin_upload_banner' and not is_admin:
                # tournament managers may upload banners too
                with web_db() as c:
                    if not c.execute('SELECT 1 FROM tournament_managers WHERE user_id=?', (u['id'],)).fetchone():
                        raise ApiError(403, 'forbidden')
            return ok(url=_save_upload(data, allow_video=route == 'admin_upload_banner'))
        return await run_in_threadpool(save)
    if int(request.headers.get('content-length', '0') or 0) > 65536:
        raise ApiError(413, 'request_too_large')
    raw = await request.body()
    if len(raw) > 65536:
        raise ApiError(413, 'request_too_large')
    try:
        p = json.loads(raw) if raw.strip() else {}
    except (ValueError, UnicodeDecodeError):
        raise ApiError(400, 'invalid_json')
    if not isinstance(p, dict):
        raise ApiError(400, 'invalid_json')
    if route == 'tournament_track_click' and not p.get('initData'):
        # sent with fetch(keepalive) without initData: anonymous click counter
        tid = core.to_int(p.get('tournament_id'))
        if tid:
            def bump():
                with web_db() as c:
                    c.execute('UPDATE content SET clicks=clicks+1 WHERE id=?', (tid,))
            await run_in_threadpool(bump)
        return ok()
    _sync_cfg()
    u = authenticate(p.get('initData') or request.headers.get('X-Telegram-Init-Data', ''))
    return await run_in_threadpool(_dispatch, route, p, u)


@app.get('/healthz')
def health():
    _sync_cfg()
    with web_db() as c:
        c.execute('SELECT 1 FROM users LIMIT 1')
    with bot_db() as b:
        b.execute('SELECT COUNT(*) FROM users').fetchone()
    return {'status': 'ok', 'database': 'sqlite', 'telegram_configured': bool(CFG.TOKEN), 'bot_db_linked': bool(CFG.BOT_DB)}


APP_VERSION = 'treck-3-' + hashlib.sha1(b''.join(
    p.read_bytes() for p in sorted((ROOT / 'js').glob('*.js')) + [ROOT / 'index.html'] if p.exists())).hexdigest()[:8]


@app.get(PREFIX + '/api/version')
def version():
    return {'version': APP_VERSION}


@app.get('/')
def root():
    return RedirectResponse(PREFIX + '/')


@app.get(PREFIX)
def slash():
    return RedirectResponse(PREFIX + '/')


@app.get(PREFIX + '/')
def index():
    return FileResponse(ROOT / 'index.html', headers={'Cache-Control': 'no-store'})


def _avatar_response(uid):
    f = tg.avatar_file(uid)
    if f is None or not f.exists():
        return Response(status_code=404, headers={'Cache-Control': 'max-age=600'})
    return FileResponse(f, media_type='image/jpeg', headers={'Cache-Control': 'max-age=3600'})


@app.get(PREFIX + '/avatar/{uid}')
async def avatar(uid: int):
    if not 0 < uid < 2 ** 53:
        return Response(status_code=404)
    return await run_in_threadpool(_avatar_response, uid)


@app.get(PREFIX + '/avatar_chat/{uid}')
async def avatar_chat(uid: int):
    return await run_in_threadpool(_avatar_response, uid)


SAFE_NAME = re.compile(r'^[A-Za-z0-9_.-]{1,80}$')


@app.get(PREFIX + '/uploads/{name}')
def uploads(name: str):
    if not SAFE_NAME.match(name) or name.startswith('.'):
        return Response(status_code=404)
    f = tg.cache_dir('uploads') / name
    if not f.exists():
        return Response(status_code=404)
    return FileResponse(f, headers={'Cache-Control': 'max-age=86400', 'X-Content-Type-Options': 'nosniff'})


@app.get(PREFIX + '/stickers/{name}')
def stickers(name: str):
    if not SAFE_NAME.match(name) or name.startswith('.'):
        return Response(status_code=404)
    f = tg.cache_dir('stickers') / name
    if not f.exists():
        return Response(status_code=404)
    media = 'application/json' if name.endswith('.json') else None
    return FileResponse(f, media_type=media, headers={'Cache-Control': 'max-age=604800'})


@app.get(PREFIX + '/assets/geroy-avatar.svg')
def geroy_avatar():
    return FileResponse(ROOT / 'images/geroy-avatar.svg', media_type='image/svg+xml', headers={'Cache-Control': 'max-age=86400'})


@app.get(PREFIX + '/statscard/{token}.svg')
def stats_card_file(token: str):
    if not SAFE_NAME.match(token):
        return Response(status_code=404)
    f = tg.cache_dir('statscards') / f'{token}.svg'
    if not f.exists():
        return Response(status_code=404)
    return FileResponse(f, media_type='image/svg+xml', headers={'Cache-Control': 'no-store'})


# ---------------------------------------------------------------- "Bizning botlar" (our bots) catalogue
OB = PREFIX + '/turnir'


def _ob_get(key):
    with web_db() as c:
        return core.kv_get(c, 'ourbots_' + key, [])


@app.get(OB + '/api/bots')
def ob_bots():
    return _ob_get('bots')


@app.get(OB + '/api/owners')
def ob_owners():
    return _ob_get('owners')


def _ob_admin(request: Request):
    u = authenticate(request.headers.get('X-Telegram-Init-Data', ''))
    is_admin, _, _ = _identity(u)
    if not is_admin:
        raise ApiError(403, 'forbidden')
    return u


@app.put(OB + '/api/admin/{key}')
async def ob_save(key: str, request: Request):
    if key not in ('bots', 'owners'):
        raise ApiError(404, 'not_found')
    raw = await request.body()
    if len(raw) > 200000:
        raise ApiError(413, 'request_too_large')
    try:
        data = json.loads(raw)
    except ValueError:
        raise ApiError(400, 'invalid_json')
    if not isinstance(data, list) or len(data) > 200 or not all(isinstance(x, dict) for x in data):
        raise ApiError(400, 'invalid_json')

    def save():
        _ob_admin(request)
        with web_db() as c:
            core.kv_set(c, 'ourbots_' + key, data)
        return ok()
    return await run_in_threadpool(save)


@app.post(OB + '/api/admin/upload')
async def ob_upload(request: Request):
    form = await request.form()
    f = form.get('photo')
    if f is None or not hasattr(f, 'read'):
        raise ApiError(400, 'no_file')
    data = await f.read()
    if len(data) > 5 * 1024 * 1024:
        raise ApiError(413, 'file_too_large')

    def save():
        _ob_admin(request)
        return {'ok': True, 'path': _save_upload(data)}
    return await run_in_threadpool(save)


@app.post(OB + '/api/admin/tg-resolve')
async def ob_resolve(request: Request):
    body = await request.json()

    def resolve():
        _ob_admin(request)
        q = clean(str((body or {}).get('query', '')), 64).lstrip('@')
        if not q:
            raise ApiError(404, 'not_found')
        try:
            chat = tg.call('getChat', chat_id=int(q) if q.lstrip('-').isdigit() else '@' + q)
        except tg.TgError:
            u = core.find_user(q)
            if not u:
                raise ApiError(404, 'not_found')
            return {'name': u['full_name'], 'username': u['username'], 'tg': u['username'],
                    'photo': f'{PREFIX}/avatar/{u["user_id"]}', 'has_photo': True}
        name = chat.get('title') or ' '.join(filter(None, [chat.get('first_name'), chat.get('last_name')]))
        return {'name': name, 'username': chat.get('username') or '', 'tg': chat.get('username') or '',
                'photo': f'{PREFIX}/avatar_chat/{chat["id"]}', 'has_photo': bool(chat.get('photo'))}
    return await run_in_threadpool(resolve)


@app.get(OB + '/api/tgphoto/{username}')
async def ob_photo(username: str):
    if not re.fullmatch(r'[A-Za-z0-9_]{3,64}', username):
        return Response(status_code=404)

    def get():
        try:
            chat = tg.call('getChat', chat_id='@' + username, timeout=6)
        except tg.TgError:
            return Response(status_code=404)
        return _avatar_response(int(chat['id']))
    return await run_in_threadpool(get)


@app.get(OB + '/{path:path}')
def ob_static(path: str):
    if path.startswith('uploads/'):
        return uploads(path.split('/', 1)[1])
    return Response(status_code=404)


for _name in ('css', 'js', 'images'):
    app.mount(PREFIX + '/' + _name, StaticFiles(directory=ROOT / _name), name=_name)
