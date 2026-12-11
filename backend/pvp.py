"""1v1 skill games with a stake: chess, checkers (Russian draughts), connect four, tic-tac-toe.

All rules, clocks and money live on the server. Matches are stored in the bot
database (table treck_pvp) so the stake escrow and the match change in one
transaction. Side 0 moves first (white / red / X).
"""
import json
import random
import secrets
import time

import chess

from . import economy as eco

GAMES = ('chess', 'checkers', 'connect4', 'ttt')
MOVE_LIMIT = {'chess': 300, 'checkers': 180, 'connect4': 60, 'ttt': 60}  # seconds per move
INVITE_TTL = 3600
MIN_STAKE = {'dollar': 100, 'diamond': 1}
MAX_STAKE = 10**9
CURRENCY_COL = {'dollar': 'dollar', 'diamond': 'olmos'}
ICON = {'dollar': '💵', 'diamond': '💎'}

SCHEMA = """
CREATE TABLE IF NOT EXISTS treck_pvp (
  code TEXT PRIMARY KEY, game TEXT NOT NULL, currency TEXT NOT NULL, stake INTEGER NOT NULL,
  creator_id INTEGER NOT NULL, creator_name TEXT NOT NULL, opponent_id INTEGER, opponent_name TEXT,
  side0 INTEGER, status TEXT NOT NULL, turn INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL,
  turn_started REAL, version INTEGER NOT NULL DEFAULT 0, result TEXT, created_at REAL NOT NULL,
  expires_at REAL NOT NULL, finished_at REAL);
CREATE INDEX IF NOT EXISTS idx_treck_pvp_creator ON treck_pvp(creator_id, created_at);
CREATE INDEX IF NOT EXISTS idx_treck_pvp_opponent ON treck_pvp(opponent_id, created_at);
CREATE INDEX IF NOT EXISTS idx_treck_pvp_status ON treck_pvp(status, expires_at);
"""


class PvpError(eco.EconomyError):
    pass


def ensure_schema(c):
    # One statement at a time: executescript() would commit the caller's transaction.
    for stmt in SCHEMA.split(';'):
        if stmt.strip():
            c.execute(stmt)


# =============================== game engines ===============================
class Chess:
    @staticmethod
    def new():
        return {'fen': chess.STARTING_FEN, 'san': [], 'ply': 0, 'last': None, 'history': []}

    @staticmethod
    def board(st):
        b = chess.Board(st['fen'])
        return b

    @classmethod
    def legal(cls, st):
        return [m.uci() for m in cls.board(st).legal_moves]

    @classmethod
    def play(cls, st, move, side):
        b = cls.board(st)
        try:
            mv = chess.Move.from_uci(str(move))
        except ValueError:
            raise PvpError(400, 'illegal_move')
        if mv not in b.legal_moves:
            raise PvpError(400, 'illegal_move')
        san = b.san(mv)
        b.push(mv)
        st['history'] = (st.get('history', []) + [b.board_fen() + (' w' if b.turn else ' b')])[-120:]
        st.update(fen=b.fen(), san=(st['san'] + [san])[-60:], ply=st['ply'] + 1, last=mv.uci())
        if b.is_checkmate():
            return ('win', 'checkmate')
        if b.is_stalemate():
            return ('draw', 'stalemate')
        if b.is_insufficient_material():
            return ('draw', 'insufficient')
        if b.halfmove_clock >= 100:
            return ('draw', 'fifty_moves')
        if st['history'].count(st['history'][-1]) >= 3:
            return ('draw', 'repetition')
        return None

    @classmethod
    def view(cls, st):
        b = cls.board(st)
        return {'fen': b.board_fen(), 'san': st['san'], 'ply': st['ply'], 'last': st['last'], 'check': b.is_check()}


class Checkers:
    """Russian draughts: white (side 0, 'w') starts at the bottom, captures are mandatory,
    men capture backwards too, kings fly, a man promoted mid-capture keeps capturing as a king."""
    DIRS = ((-1, -1), (-1, 1), (1, -1), (1, 1))

    @staticmethod
    def new():
        s = ''.join(('b' if r < 3 else 'w' if r > 4 else '.') if (r + c) % 2 else '.' for r in range(8) for c in range(8))
        return {'board': s, 'last': [], 'quiet': 0}

    @staticmethod
    def mine(pc, side):
        return pc != '.' and pc.lower() == ('w' if side == 0 else 'b')

    @classmethod
    def _captures(cls, cells, i, side, king, taken):
        r, c = divmod(i, 8)
        out = []
        for dr, dc in cls.DIRS:
            rr, cc = r + dr, c + dc
            if king:
                while 0 <= rr < 8 and 0 <= cc < 8 and cells[rr * 8 + cc] == '.':
                    rr, cc = rr + dr, cc + dc
            if not (0 <= rr < 8 and 0 <= cc < 8):
                continue
            j = rr * 8 + cc
            pc = cells[j]
            if pc == '.' or cls.mine(pc, side) or j in taken:
                continue
            lr, lc = rr + dr, cc + dc
            while 0 <= lr < 8 and 0 <= lc < 8 and cells[lr * 8 + lc] == '.':
                land = lr * 8 + lc
                promoted = king or (side == 0 and lr == 0) or (side == 1 and lr == 7)
                nxt = list(cells); nxt[i] = '.'; nxt[land] = cells[i]
                deeper = cls._captures(nxt, land, side, promoted, taken | {j})
                out.extend([[land] + p for p in deeper] or [[land]])
                if not king:
                    break
                lr, lc = lr + dr, lc + dc
        return out

    @classmethod
    def legal_paths(cls, st, side):
        cells = st['board']
        caps, steps = [], []
        for i, pc in enumerate(cells):
            if not cls.mine(pc, side):
                continue
            king = pc.isupper()
            for p in cls._captures(cells, i, side, king, frozenset()):
                caps.append([i] + p)
            r, c = divmod(i, 8)
            fwd = -1 if side == 0 else 1
            for dr, dc in cls.DIRS:
                if not king and dr != fwd:
                    continue
                rr, cc = r + dr, c + dc
                while 0 <= rr < 8 and 0 <= cc < 8 and cells[rr * 8 + cc] == '.':
                    steps.append([i, rr * 8 + cc])
                    if not king:
                        break
                    rr, cc = rr + dr, cc + dc
        return caps or steps

    @classmethod
    def legal(cls, st, side):
        return cls.legal_paths(st, side)

    @classmethod
    def play(cls, st, move, side):
        if not isinstance(move, list) or not all(type(x) is int for x in move):
            raise PvpError(400, 'illegal_move')
        legal = cls.legal_paths(st, side)
        if move not in legal:
            raise PvpError(400, 'illegal_move')
        cells = list(st['board'])
        pc = cells[move[0]]
        captured = False
        for a, b in zip(move, move[1:]):
            ar, ac = divmod(a, 8); br, bc = divmod(b, 8)
            dr = 1 if br > ar else -1; dc = 1 if bc > ac else -1
            rr, cc = ar + dr, ac + dc
            while (rr, cc) != (br, bc):
                if cells[rr * 8 + cc] != '.':
                    cells[rr * 8 + cc] = '.'; captured = True
                rr, cc = rr + dr, cc + dc
            if (side == 0 and br == 0) or (side == 1 and br == 7):
                pc = pc.upper()
        cells[move[0]] = '.'
        cells[move[-1]] = pc
        st['board'] = ''.join(cells)
        st['last'] = move
        st['quiet'] = 0 if (captured or not pc.isupper()) else st.get('quiet', 0) + 1
        if not cls.legal_paths(st, 1 - side):
            return ('win', 'no_moves')
        if st['quiet'] >= 30:
            return ('draw', 'draw')
        return None

    @staticmethod
    def view(st):
        return {'board': st['board'], 'last': st['last']}


class Grid:
    """Connect four (7x6, drop) and tic-tac-toe (3x3)."""
    def __init__(self, cols, rows, need, drop, reason):
        self.cols, self.rows, self.need, self.drop, self.reason = cols, rows, need, drop, reason

    def new(self):
        return {'grid': '.' * (self.cols * self.rows), 'last': None}

    def legal(self, st):
        g = st['grid']
        if self.drop:
            return [c for c in range(self.cols) if g[c] == '.']
        return [i for i, ch in enumerate(g) if ch == '.']

    def play(self, st, move, side):
        if type(move) is not int or move not in self.legal(st):
            raise PvpError(400, 'illegal_move')
        g = list(st['grid'])
        if self.drop:
            idx = max(r * self.cols + move for r in range(self.rows) if g[r * self.cols + move] == '.')
        else:
            idx = move
        mark = 'x' if side == 0 else 'o'
        g[idx] = mark
        st['grid'] = ''.join(g); st['last'] = idx
        r0, c0 = divmod(idx, self.cols)
        for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
            n = 1
            for s in (1, -1):
                r, c = r0 + dr * s, c0 + dc * s
                while 0 <= r < self.rows and 0 <= c < self.cols and g[r * self.cols + c] == mark:
                    n += 1; r += dr * s; c += dc * s
            if n >= self.need:
                return ('win', self.reason)
        if '.' not in g:
            return ('draw', 'draw')
        return None

    @staticmethod
    def view(st):
        return {'grid': st['grid'], 'last': st['last']}


ENGINES = {'chess': Chess, 'checkers': Checkers, 'connect4': Grid(7, 6, 4, True, 'four'), 'ttt': Grid(3, 3, 3, False, 'three')}


def engine_legal(game, st, side):
    e = ENGINES[game]
    return e.legal(st, side) if game == 'checkers' else e.legal(st)


# =============================== matches ===============================
def _row(c, code):
    row = c.execute('SELECT * FROM treck_pvp WHERE code=?', (str(code or '')[:16],)).fetchone()
    if row is None:
        raise PvpError(404, 'not_found')
    return dict(row)


def _credit(c, uid, currency, amount, text):
    col = CURRENCY_COL[currency]
    c.execute(f'UPDATE users SET {col}={col}+? WHERE user_id=?', (amount, uid))
    eco.add_tx(c, uid, text)


def _finish(c, m, winner_side, reason, now):
    """winner_side: 0/1, or None for a draw. Pays out the pot."""
    pot = m['stake'] * 2
    other = m['opponent_id'] if m['side0'] == m['creator_id'] else m['creator_id']
    by_side = {0: m['side0'], 1: other}
    name = {'chess': 'Shaxmat', 'checkers': 'Shashka', 'connect4': 'To‘rt qator', 'ttt': 'X-O'}[m['game']]
    icon = ICON[m['currency']]
    if winner_side is None:
        for uid in by_side.values():
            _credit(c, uid, m['currency'], m['stake'], f'{name}: durang (+{m["stake"]:,} {icon})')
    else:
        _credit(c, by_side[winner_side], m['currency'], pot, f'{name}: g‘alaba (+{pot:,} {icon})')
    m.update(status='finished', finished_at=now, version=m['version'] + 1,
             result=json.dumps({'winner_side': winner_side, 'reason': reason, 'payout': pot if winner_side is not None else m['stake']}))
    c.execute('UPDATE treck_pvp SET status=?, finished_at=?, version=?, result=? WHERE code=?',
              (m['status'], now, m['version'], m['result'], m['code']))


def settle(c, m, now=None):
    """Applies time-based transitions: invite expiry and move timeouts."""
    now = now or time.time()
    if m['status'] == 'waiting' and now >= m['expires_at']:
        _credit(c, m['creator_id'], m['currency'], m['stake'], f'PvP taklif muddati o‘tdi (+{m["stake"]:,} {ICON[m["currency"]]})')
        m.update(status='expired', finished_at=now, version=m['version'] + 1)
        c.execute('UPDATE treck_pvp SET status=?, finished_at=?, version=? WHERE code=?', ('expired', now, m['version'], m['code']))
    elif m['status'] == 'active' and now - m['turn_started'] > MOVE_LIMIT[m['game']]:
        # Nobody has moved yet: the game is aborted and both stakes are refunded.
        if json.loads(m['state']).get('ply', 0) == 0:
            _finish(c, m, None, 'aborted', now)
        else:
            _finish(c, m, 1 - m['turn'], 'timeout', now)
    return m


def side_of(m, uid):
    if m['status'] == 'waiting' or m['side0'] is None:
        return None
    if uid == m['side0']:
        return 0
    if uid in (m['creator_id'], m['opponent_id']):
        return 1
    return None


def view(m, uid, invite_base=''):
    now = time.time()
    st = json.loads(m['state'])
    you = side_of(m, uid)
    limit = MOVE_LIMIT[m['game']]
    creator = {'name': m['creator_name'], 'user_id': m['creator_id']}
    players = None
    if m['side0'] is not None:
        other = m['opponent_id'] if m['side0'] == m['creator_id'] else m['creator_id']
        names = {m['creator_id']: m['creator_name'], m['opponent_id']: m['opponent_name']}
        players = [{'name': names[m['side0']], 'user_id': m['side0']}, {'name': names[other], 'user_id': other}]
    clocks = [limit * 1000, limit * 1000]
    if m['status'] == 'active':
        clocks[m['turn']] = max(0, int((limit - (now - m['turn_started'])) * 1000))
    active = m['status'] == 'active'
    your_turn = active and you is not None and you == m['turn']
    result = json.loads(m['result']) if m['result'] else None
    if result is not None:
        result = {**result, 'draw': result['winner_side'] is None,
                  'you_won': you is not None and result['winner_side'] == you}
    return {'ok': True, 'code': m['code'], 'game': m['game'], 'currency': m['currency'], 'stake': m['stake'],
            'pot': m['stake'] * 2, 'status': m['status'], 'version': m['version'], 'turn': m['turn'],
            'is_creator': uid == m['creator_id'],
            'can_join': m['status'] == 'waiting' and uid != m['creator_id'],
            'you_side': you, 'your_turn': your_turn, 'creator': creator, 'players': players,
            'board': ENGINES[m['game']].view(st) if m['status'] != 'waiting' else None,
            'legal': engine_legal(m['game'], st, m['turn']) if your_turn else [],
            'time_control': [limit, 0], 'clocks': clocks,
            'expires_in': max(0, int(m['expires_at'] - now)) if m['status'] == 'waiting' else 0,
            'invite_link': f'{invite_base}pvp_{m["code"]}' if invite_base else '',
            'result': result}


def create(c, uid, p):
    game, currency = p.get('game'), p.get('currency')
    if game not in GAMES or currency not in CURRENCY_COL:
        raise PvpError(400, 'bad_game')
    stake = eco.amount(p.get('amount'), 1, MAX_STAKE)
    if stake < MIN_STAKE[currency]:
        raise PvpError(400, 'min_stake')
    me = eco.active_user(c, uid)
    open_count = c.execute("SELECT COUNT(*) FROM treck_pvp WHERE creator_id=? AND status='waiting'", (uid,)).fetchone()[0]
    if open_count >= 5:
        raise PvpError(429, 'too_many_open')
    eco.spend(c, uid, **({'dollar': stake} if currency == 'dollar' else {'diamond': stake}))
    eco.add_tx(c, uid, f'PvP taklif: tikish (-{stake:,} {ICON[currency]})')
    code = secrets.token_hex(5)
    now = time.time()
    c.execute('INSERT INTO treck_pvp(code,game,currency,stake,creator_id,creator_name,status,state,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
              (code, game, currency, stake, uid, (me.get('full_name') or 'O‘yinchi')[:64], 'waiting', json.dumps(ENGINES[game].new()), now, now + INVITE_TTL))
    return _row(c, code)


def join(c, uid, p):
    m = settle(c, _row(c, p.get('code')))
    if m['status'] != 'waiting':
        raise PvpError(409, 'not_waiting')
    if m['creator_id'] == uid:
        raise PvpError(400, 'own_match')
    me = eco.active_user(c, uid)
    eco.spend(c, uid, **({'dollar': m['stake']} if m['currency'] == 'dollar' else {'diamond': m['stake']}))
    eco.add_tx(c, uid, f'PvP: tikish (-{m["stake"]:,} {ICON[m["currency"]]})')
    side0 = random.choice([m['creator_id'], uid])
    now = time.time()
    cur = c.execute("UPDATE treck_pvp SET opponent_id=?, opponent_name=?, side0=?, status='active', turn=0, turn_started=?, version=version+1 WHERE code=? AND status='waiting'",
                    (uid, (me.get('full_name') or 'O‘yinchi')[:64], side0, now, m['code']))
    if cur.rowcount != 1:
        raise PvpError(409, 'not_waiting')
    return _row(c, m['code'])


def move(c, uid, p):
    m = settle(c, _row(c, p.get('code')))
    if m['status'] != 'active':
        raise PvpError(409, 'not_active')
    side = side_of(m, uid)
    if side is None:
        raise PvpError(403, 'not_player')
    if side != m['turn']:
        raise PvpError(409, 'not_your_turn')
    st = json.loads(m['state'])
    outcome = ENGINES[m['game']].play(st, p.get('move'), side)
    if m['game'] != 'chess':
        st['ply'] = st.get('ply', 0) + 1
    now = time.time()
    m.update(state=json.dumps(st), turn=1 - side, turn_started=now, version=m['version'] + 1)
    c.execute('UPDATE treck_pvp SET state=?, turn=?, turn_started=?, version=? WHERE code=?',
              (m['state'], m['turn'], now, m['version'], m['code']))
    if outcome:
        kind, reason = outcome
        _finish(c, m, side if kind == 'win' else None, reason, now)
    return m


def resign(c, uid, p):
    m = settle(c, _row(c, p.get('code')))
    if m['status'] != 'active':
        raise PvpError(409, 'not_active')
    side = side_of(m, uid)
    if side is None:
        raise PvpError(403, 'not_player')
    _finish(c, m, 1 - side, 'resign', time.time())
    return m


def cancel(c, uid, p):
    m = settle(c, _row(c, p.get('code')))
    if m['creator_id'] != uid:
        raise PvpError(403, 'not_player')
    if m['status'] != 'waiting':
        raise PvpError(409, 'not_waiting')
    _credit(c, uid, m['currency'], m['stake'], f'PvP taklif bekor qilindi (+{m["stake"]:,} {ICON[m["currency"]]})')
    m.update(status='cancelled', finished_at=time.time(), version=m['version'] + 1)
    c.execute('UPDATE treck_pvp SET status=?, finished_at=?, version=? WHERE code=?', ('cancelled', m['finished_at'], m['version'], m['code']))
    return m


def settle_user(c, uid):
    rows = c.execute("SELECT * FROM treck_pvp WHERE (creator_id=? OR opponent_id=?) AND status IN ('waiting','active')", (uid, uid)).fetchall()
    for r in rows:
        settle(c, dict(r))


def mine(c, uid):
    rows = c.execute('SELECT * FROM treck_pvp WHERE creator_id=? OR opponent_id=? ORDER BY created_at DESC LIMIT 20', (uid, uid)).fetchall()
    out = []
    for r in rows:
        m = dict(r)
        v = view(m, uid)
        opp = None
        if m['opponent_id']:
            opp = m['opponent_name'] if uid == m['creator_id'] else m['creator_name']
        res = v['result'] or {}
        out.append({'code': m['code'], 'game': m['game'], 'status': m['status'], 'your_turn': v['your_turn'],
                    'draw': bool(res.get('draw')), 'you_won': bool(res.get('you_won')), 'opponent': opp,
                    'stake': m['stake'], 'currency': m['currency']})
    return {'ok': True, 'matches': out}


def needs_settle(m, now=None):
    now = now or time.time()
    return (m['status'] == 'waiting' and now >= m['expires_at']) or \
           (m['status'] == 'active' and now - m['turn_started'] > MOVE_LIMIT[m['game']])
