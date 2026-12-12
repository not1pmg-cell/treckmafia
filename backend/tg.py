"""Small Telegram Bot API client (stdlib only) used by the Mini App backend."""
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from .core import CFG, ApiError, web_path


class TgError(Exception):
    pass


def enabled():
    return bool(CFG.TOKEN) and ':' in CFG.TOKEN


def call(method, timeout=12, **params):
    if not enabled():
        raise TgError('bot_token_not_configured')
    data = {k: (json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else v)
            for k, v in params.items() if v is not None}
    req = urllib.request.Request(f'https://api.telegram.org/bot{CFG.TOKEN}/{method}',
                                 data=urllib.parse.urlencode(data).encode(), method='POST')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode())
        except Exception:
            raise TgError(f'http_{e.code}')
    except Exception as e:  # network
        raise TgError('network') from e
    if not body.get('ok'):
        raise TgError(body.get('description') or 'telegram_error')
    return body.get('result')


def download(file_id, dest: Path, timeout=15):
    info = call('getFile', file_id=file_id)
    path = info.get('file_path')
    if not path:
        raise TgError('no_file')
    url = f'https://api.telegram.org/file/bot{CFG.TOKEN}/{path}'
    dest.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=timeout) as r:
        data = r.read(8 * 1024 * 1024)
    tmp = dest.with_suffix(dest.suffix + '.tmp')
    tmp.write_bytes(data)
    tmp.replace(dest)
    return dest


def cache_dir(name):
    d = web_path().parent / name
    d.mkdir(parents=True, exist_ok=True)
    return d


_avatar_lock = threading.Lock()
_avatar_miss = {}


def avatar_file(uid: int):
    """Cached profile photo of a user or chat; None if it has none."""
    d = cache_dir('avatars')
    f = d / f'{uid}.jpg'
    if f.exists() and time.time() - f.stat().st_mtime < 86400:
        return f
    if _avatar_miss.get(uid, 0) > time.time() or not enabled():
        return f if f.exists() else None
    with _avatar_lock:
        try:
            if uid > 0:
                photos = call('getUserProfilePhotos', user_id=uid, limit=1, timeout=6)
                items = (photos or {}).get('photos') or []
                if not items:
                    _avatar_miss[uid] = time.time() + 3600
                    return f if f.exists() else None
                size = sorted(items[0], key=lambda p: p.get('width', 0))
                pick = next((p for p in size if p.get('width', 0) >= 160), size[-1])
                download(pick['file_id'], f)
            else:
                chat = call('getChat', chat_id=uid, timeout=6)
                photo = (chat or {}).get('photo')
                if not photo:
                    _avatar_miss[uid] = time.time() + 3600
                    return f if f.exists() else None
                download(photo['small_file_id'], f)
            return f
        except Exception:
            _avatar_miss[uid] = time.time() + 600
            return f if f.exists() else None


def send_message(chat_id, text, **kw):
    try:
        return call('sendMessage', chat_id=chat_id, text=text, parse_mode='HTML', disable_web_page_preview=True, **kw)
    except TgError:
        return None


_me = {}


def bot_username():
    if 'u' not in _me:
        try:
            _me['u'] = call('getMe')['username']
        except Exception:
            return ''
    return _me['u']


def create_stars_invoice(title, description, payload, stars):
    """Invoice link paid in Telegram Stars. The payload has no '_' so the bot's
    own olmos handler ignores it; the Mini App verifies it itself."""
    try:
        return call('createInvoiceLink', title=title[:32], description=description[:255], payload=payload,
                    currency='XTR', prices=[{'label': title[:32], 'amount': int(stars)}])
    except TgError as e:
        raise ApiError(502, 'invoice_failed') from e


def star_transactions(limit=100):
    try:
        res = call('getStarTransactions', limit=limit, offset=0)
    except TgError:
        return []
    return (res or {}).get('transactions') or []


def paid_payloads():
    """invoice_payload -> (user_id, amount, charge id) for recent incoming Stars payments."""
    out = {}
    for t in star_transactions():
        src = t.get('source') or {}
        if src.get('type') != 'user':
            continue
        payload = src.get('invoice_payload')
        if payload:
            out[payload] = ((src.get('user') or {}).get('id'), int(t.get('amount') or 0), t.get('id'))
    return out


def prepare_inline(user_id, title, text, button_text, url):
    """savePreparedInlineMessage — used by Telegram.WebApp.shareMessage."""
    result = {
        'type': 'article', 'id': str(int(time.time() * 1000)), 'title': title[:64],
        'input_message_content': {'message_text': text[:4000], 'parse_mode': 'HTML'},
        'reply_markup': {'inline_keyboard': [[{'text': button_text[:64], 'url': url}]]},
    }
    try:
        r = call('savePreparedInlineMessage', user_id=user_id, result=result,
                 allow_user_chats=True, allow_group_chats=True, allow_channel_chats=True, allow_bot_chats=False)
        return r['id']
    except TgError as e:
        raise ApiError(502, 'share_failed') from e
