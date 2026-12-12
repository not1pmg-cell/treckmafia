"""1v1 board games (chess, checkers, connect four, tic-tac-toe) for free 🎟 chips.
All rules are enforced here; the client only picks one of the legal moves."""
import json
import secrets
import time

import chess

from . import tg
from .core import ApiError, ok, route, now_ts
from .features_games import chips_change, log_game, MIN_BET, MAX_BET

GAMES = {'chess': 300, 'checkers': 180, 'connect4': 60, 'ttt': 60}   # seconds per move
INVITE_TTL = 24 * 3600
FEE = 0.05


# ------------------------------------------------------------------ engines
def chess_new():
    return {'fen': chess.STARTING_FEN, 'san': [], 'last': None, 'ply': 0}


def chess_board(st):
    return chess.Board(st['fen'])


def chess_legal(st):
    return [m.uci() for m in chess_board(st).legal_moves]


def chess_move(st, move, side):
    b = chess_board(st)
    if (b.turn == chess.WHITE) != (side == 0):
        raise ApiError(409, 'not_your_turn')
    try:
        m = chess.Move.from_uci(str(move))
    except ValueError:
        raise ApiError(400, 'illegal')
    if m not in b.legal_moves:
        raise ApiError(400, 'illegal')
    san = b.san(m)
    b.push(m)
    st.update(fen=b.fen(), last=m.uci(), ply=st['ply'] + 1, san=(st['san'] + [san])[-120:])
    if b.is_checkmate():
        return ('win', 'checkmate')
    if b.is_stalemate():
        return ('draw', 'stalemate')
    if b.is_insufficient_material() or b.can_claim_fifty_moves() or b.can_claim_threefold_repetition():
        return ('draw', 'draw')
    return None


def chess_view(st):
    b = chess_board(st)
    return {'fen': st['fen'], 'last': st['last'], 'check': b.is_check(), 'san': st['san'], 'ply': st['ply']}


# Russian checkers: men move forward, capture both ways, captures are mandatory,
# multi-captures continue, kings fly. 'w' (side 0) starts at the bottom.
DIRS = ((-1, -1), (-1, 1), (1, -1), (1, 1))


def ck_new():
    s = ''.join(('b' if r < 3 else 'w' if r > 4 else '.') if (r + c) % 2 else '.' for r in range(8) for c in range(8))
    return {'board': s, 'last': [], 'quiet': 0}


def _own(ch, side):
    return ch != '.' and (ch.lower() == 'w') == (side == 0)


def _captures_from(cells, i, side, king, taken):
    r0, c0 = divmod(i, 8)
    paths = []
    for dr, dc in DIRS:
        r, c = r0 + dr, c0 + dc
        if king:
            while 0 <= r < 8 and 0 <= c < 8 and cells[r * 8 + c] == '.':
                r += dr
                c += dc
        if not (0 <= r < 8 and 0 <= c < 8):
            continue
        mid = r * 8 + c
        ch = cells[mid]
        if ch == '.' or _own(ch, side) or mid in taken:
            continue
        r2, c2 = r + dr, c + dc
        while 0 <= r2 < 8 and 0 <= c2 < 8 and cells[r2 * 8 + c2] == '.':
            land = r2 * 8 + c2
            new = list(cells)
            new[land], new[i] = new[i], '.'
            promote = not king and ((side == 0 and r2 == 0) or (side == 1 and r2 == 7))
            if promote:
                new[land] = new[land].upper()
            further = _captures_from(new, land, side, king or promote, taken | {mid})
            if further:
                paths += [[land] + p for p in further]
            else:
                paths.append([land])
            if not king:
                break
            r2 += dr
            c2 += dc
    return paths


def ck_legal(st, side):
    cells = list(st['board'])
    caps, moves = [], []
    for i, ch in enumerate(cells):
        if not _own(ch, side):
            continue
        king = ch.isupper()
        for p in _captures_from(cells, i, side, king, frozenset()):
            caps.append([i] + p)
        r0, c0 = divmod(i, 8)
        for dr, dc in DIRS:
            if not king and dr != (-1 if side == 0 else 1):
                continue
            r, c = r0 + dr, c0 + dc
            while 0 <= r < 8 and 0 <= c < 8 and cells[r * 8 + c] == '.':
                moves.append([i, r * 8 + c])
                if not king:
                    break
                r += dr
                c += dc
    return caps or moves


def ck_apply(st, path, side):
    cells = list(st['board'])
    i = path[0]
    piece = cells[i]
    captured = False
    for nxt in path[1:]:
        r0, c0 = divmod(i, 8)
        r1, c1 = divmod(nxt, 8)
        dr = 1 if r1 > r0 else -1
        dc = 1 if c1 > c0 else -1
        r, c = r0 + dr, c0 + dc
        while (r, c) != (r1, c1):
            if cells[r * 8 + c] != '.':
                cells[r * 8 + c] = '.'
                captured = True
            r += dr
            c += dc
        cells[i] = '.'
        if (side == 0 and r1 == 0) or (side == 1 and r1 == 7):
            piece = piece.upper()
        cells[nxt] = piece
        i = nxt
    st['board'] = ''.join(cells)
    st['last'] = list(path)
    st['quiet'] = 0 if captured or piece.islower() else st.get('quiet', 0) + 1


def ck_move(st, move, side):
    if not isinstance(move, list) or not all(isinstance(m, int) for m in move):
        raise ApiError(400, 'illegal')
    if move not in ck_legal(st, side):
        raise ApiError(400, 'illegal')
    ck_apply(st, move, side)
    if not ck_legal(st, 1 - side):
        return ('win', 'no_moves')
    if st['quiet'] >= 40:
        return ('draw', 'draw')
    return None


def _line_win(grid, cols, rows, n, last):
    mark = grid[last]
    r0, c0 = divmod(last, cols)
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        cnt = 1
        for s in (1, -1):
            r, c = r0 + dr * s, c0 + dc * s
            while 0 <= r < rows and 0 <= c < cols and grid[r * cols + c] == mark:
                cnt += 1
                r += dr * s
                c += dc * s
        if cnt >= n:
            return True
    return False


def c4_new():
    return {'grid': '.' * 42, 'last': None}


def c4_legal(st):
    return [c for c in range(7) if st['grid'][c] == '.']


def c4_move(st, move, side):
    if move not in c4_legal(st):
        raise ApiError(400, 'illegal')
    g = list(st['grid'])
    row = max(r for r in range(6) if g[r * 7 + move] == '.')
    idx = row * 7 + move
    g[idx] = 'x' if side == 0 else 'o'
    st['grid'], st['last'] = ''.join(g), idx
    if _line_win(st['grid'], 7, 6, 4, idx):
        return ('win', 'four')
    if '.' not in st['grid']:
        return ('draw', 'draw')
    return None


def ttt_new():
    return {'grid': '.' * 9, 'last': None}


def ttt_legal(st):
    return [i for i, ch in enumerate(st['grid']) if ch == '.']


def ttt_move(st, move, side):
    if move not in ttt_legal(st):
        raise ApiError(400, 'illegal')
    g = list(st['grid'])
    g[move] = 'x' if side == 0 else 'o'
    st['grid'], st['last'] = ''.join(g), move
    if _line_win(st['grid'], 3, 3, 3, move):
        return ('win', 'three')
    if '.' not in st['grid']:
        return ('draw', 'draw')
    return None


ENGINES = {
    'chess': (chess_new, lambda st, side: chess_legal(st), chess_move, chess_view),
    'checkers': (ck_new, ck_legal, ck_move, lambda st: st),
    'connect4': (c4_new, lambda st, side: c4_legal(st), c4_move, lambda st: st),
    'ttt': (ttt_new, lambda st, side: ttt_legal(st), ttt_move, lambda st: st),
}


# ------------------------------------------------------------------ match helpers
def _get(c, code):
    m = c.execute('SELECT * FROM pvp_matches WHERE code=?', (str(code)[:16],)).fetchone()
    if not m:
        raise ApiError(404, 'not_found')
    return dict(m)


def _finish(c, m, winner_side, reason):
    """winner_side: 0/1, or None for a draw."""
    pot = m['stake'] * 2
    res = {'reason': reason, 'draw': winner_side is None, 'winner_side': winner_side}
    players = (m['p0'], m['p1'])
    if winner_side is None:
        for p in players:
            chips_change(c, p, m['stake'])
            log_game(c, p, 'pvp_' + m['game'], m['stake'], m['stake'])
        res['payout'] = m['stake']
    else:
        payout = int(pot * (1 - FEE))
        chips_change(c, players[winner_side], payout)
        log_game(c, players[winner_side], 'pvp_' + m['game'], m['stake'], payout)
        log_game(c, players[1 - winner_side], 'pvp_' + m['game'], m['stake'], 0)
        res['payout'] = payout
    c.execute("UPDATE pvp_matches SET status='finished',result=?,version=version+1 WHERE code=?", (json.dumps(res), m['code']))


def tick(c, m):
    """Apply timeouts / invite expiry. Returns the fresh row."""
    t = time.time()
    if m['status'] == 'waiting' and now_ts() > m['expires_at']:
        cur = c.execute("UPDATE pvp_matches SET status='expired',version=version+1 WHERE code=? AND status='waiting'", (m['code'],))
        if cur.rowcount:
            chips_change(c, m['creator_id'], m['stake'])
    elif m['status'] == 'active' and m['turn_started'] and t - m['turn_started'] > GAMES[m['game']] + 2:
        _finish(c, m, 1 - m['turn'], 'timeout')
    return _get(c, m['code'])


def sweep(c):
    for m in c.execute("SELECT * FROM pvp_matches WHERE status IN ('waiting','active')").fetchall():
        tick(c, dict(m))


def view(c, m, uid):
    m = tick(c, m)
    names = json.loads(m['names'])
    st = json.loads(m['state'])
    you = 0 if uid == m['p0'] else 1 if uid == m['p1'] else None
    if m['status'] == 'waiting':
        you = None
    base = GAMES[m['game']] * 1000
    clocks = [base, base]
    if m['status'] == 'active' and m['turn_started']:
        clocks[m['turn']] = max(0, int(base - (time.time() - m['turn_started']) * 1000))
    new, legal_fn, _, view_fn = ENGINES[m['game']]
    players = [{'user_id': m['p0'], 'name': names.get(str(m['p0']), 'Player')} if m['p0'] else None,
               {'user_id': m['p1'], 'name': names.get(str(m['p1']), 'Player')} if m['p1'] else None]
    your_turn = m['status'] == 'active' and you is not None and you == m['turn']
    result = json.loads(m['result']) if m['result'] else None
    if result:
        result = {**result, 'you_won': you is not None and result.get('winner_side') == you}
    bot = tg.bot_username()
    return ok(code=m['code'], game=m['game'], status=m['status'], version=m['version'], stake=m['stake'], pot=m['stake'] * 2,
              currency='chips', creator={'user_id': m['creator_id'], 'name': names.get(str(m['creator_id']), 'Player')},
              players=players, is_creator=uid == m['creator_id'],
              can_join=m['status'] == 'waiting' and uid != m['creator_id'], you_side=you, your_turn=your_turn, turn=m['turn'],
              time_control=[GAMES[m['game']], 0], clocks=clocks, expires_in=max(0, m['expires_at'] - now_ts()),
              invite_link=f'https://t.me/{bot}?startapp=pvp_{m["code"]}' if bot else '',
              board=view_fn(st) if m['status'] != 'waiting' else None,
              legal=legal_fn(st, m['turn']) if your_turn else [], result=result)


# ------------------------------------------------------------------ routes
@route('pvp_create')
def pvp_create(x):
    game = x.str('game', 10)
    if game not in GAMES:
        raise ApiError(400, 'bad_game')
    stake = x.int('amount', err='bad_amount')
    if not MIN_BET <= stake <= MAX_BET:
        raise ApiError(400, 'bad_amount')
    if x.c.execute("SELECT COUNT(*) FROM pvp_matches WHERE creator_id=? AND status='waiting'", (x.uid,)).fetchone()[0] >= 3:
        raise ApiError(429, 'too_many')
    chips_change(x.c, x.uid, -stake)
    code = secrets.token_urlsafe(6).replace('-', 'a').replace('_', 'b')
    st = ENGINES[game][0]()
    x.c.execute('INSERT INTO pvp_matches(code,game,stake,creator_id,names,status,state,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)',
                (code, game, stake, x.uid, json.dumps({str(x.uid): x.name[:40]}), 'waiting', json.dumps(st), now_ts(), now_ts() + INVITE_TTL))
    return view(x.c, _get(x.c, code), x.uid)


@route('pvp_state')
def pvp_state(x):
    return view(x.c, _get(x.c, x.p.get('code', '')), x.uid)


@route('pvp_mine')
def pvp_mine(x):
    rows = x.c.execute('SELECT * FROM pvp_matches WHERE creator_id=? OR p0=? OR p1=? ORDER BY created_at DESC LIMIT 20',
                       (x.uid, x.uid, x.uid)).fetchall()
    out = []
    for m in rows:
        m = tick(x.c, dict(m))
        names = json.loads(m['names'])
        you = 0 if x.uid == m['p0'] else 1 if x.uid == m['p1'] else None
        opp = m['p1'] if you == 0 else m['p0'] if you == 1 else None
        res = json.loads(m['result']) if m['result'] else {}
        out.append({'code': m['code'], 'game': m['game'], 'status': m['status'], 'stake': m['stake'], 'currency': 'chips',
                    'opponent': names.get(str(opp)) if opp else None,
                    'your_turn': m['status'] == 'active' and you == m['turn'],
                    'draw': bool(res.get('draw')), 'you_won': you is not None and res.get('winner_side') == you})
    return ok(matches=out)


@route('pvp_join')
def pvp_join(x):
    m = tick(x.c, _get(x.c, x.p.get('code', '')))
    if m['status'] != 'waiting':
        raise ApiError(409, 'not_waiting')
    if m['creator_id'] == x.uid:
        raise ApiError(400, 'own_match')
    chips_change(x.c, x.uid, -m['stake'])
    sides = [m['creator_id'], x.uid]
    secrets.SystemRandom().shuffle(sides)
    names = json.loads(m['names'])
    names[str(x.uid)] = x.name[:40]
    cur = x.c.execute("UPDATE pvp_matches SET status='active',p0=?,p1=?,names=?,turn=0,turn_started=?,version=version+1 "
                      "WHERE code=? AND status='waiting'", (sides[0], sides[1], json.dumps(names), time.time(), m['code']))
    if cur.rowcount != 1:
        raise ApiError(409, 'not_waiting')
    tg.send_message(m['creator_id'], f"⚔️ <b>{x.name}</b> taklifingizni qabul qildi — o'yin boshlandi!")
    return view(x.c, _get(x.c, m['code']), x.uid)


@route('pvp_move')
def pvp_move(x):
    m = tick(x.c, _get(x.c, x.p.get('code', '')))
    if m['status'] != 'active':
        raise ApiError(409, 'conflict')
    side = 0 if x.uid == m['p0'] else 1 if x.uid == m['p1'] else None
    if side is None:
        raise ApiError(403, 'not_player')
    if side != m['turn']:
        raise ApiError(409, 'not_your_turn')
    st = json.loads(m['state'])
    outcome = ENGINES[m['game']][2](st, x.p.get('move'), side)
    cur = x.c.execute('UPDATE pvp_matches SET state=?,turn=?,turn_started=?,version=version+1 WHERE code=? AND version=?',
                      (json.dumps(st), 1 - side, time.time(), m['code'], m['version']))
    if cur.rowcount != 1:
        raise ApiError(409, 'conflict')
    if outcome:
        kind, reason = outcome
        _finish(x.c, _get(x.c, m['code']), side if kind == 'win' else None, reason)
    return view(x.c, _get(x.c, m['code']), x.uid)


@route('pvp_resign')
def pvp_resign(x):
    m = tick(x.c, _get(x.c, x.p.get('code', '')))
    if m['status'] != 'active':
        raise ApiError(409, 'conflict')
    side = 0 if x.uid == m['p0'] else 1 if x.uid == m['p1'] else None
    if side is None:
        raise ApiError(403, 'not_player')
    _finish(x.c, m, 1 - side, 'resign')
    return view(x.c, _get(x.c, m['code']), x.uid)


@route('pvp_cancel')
def pvp_cancel(x):
    m = tick(x.c, _get(x.c, x.p.get('code', '')))
    if m['creator_id'] != x.uid or m['status'] != 'waiting':
        raise ApiError(409, 'not_waiting')
    cur = x.c.execute("UPDATE pvp_matches SET status='cancelled',version=version+1 WHERE code=? AND status='waiting'", (m['code'],))
    if cur.rowcount:
        chips_change(x.c, x.uid, m['stake'])
    return view(x.c, _get(x.c, m['code']), x.uid)


@route('pvp_share_prepare')
def pvp_share_prepare(x):
    m = _get(x.c, x.p.get('code', ''))
    bot = tg.bot_username()
    if not bot:
        raise ApiError(502, 'share_failed')
    names = {'chess': 'Shaxmat', 'checkers': 'Shashka', 'connect4': "To'rt qator", 'ttt': 'X-O'}
    text = f"⚔️ <b>{x.name}</b> sizni <b>{names[m['game']]}</b> o'yiniga chaqirdi!\nTikish: {m['stake']} 🎟"
    return ok(prepared_id=tg.prepare_inline(x.uid, names[m['game']], text, "▶️ O'ynash", f'https://t.me/{bot}?startapp=pvp_{m["code"]}'))
