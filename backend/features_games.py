"""Luck games played with free 🎟 chips.

Chips are given for free (start + daily bonus), cannot be bought and cannot be
converted into dollars, diamonds, items or anything else of value, so these
games are free-play entertainment, not gambling with real or purchasable money.
"""
import json
import secrets

from .core import ApiError, ok, route, now_ts, today, clean, bot_db, account, protections, json_obj, PROTECTION_FIELDS

START_CHIPS = 5000
DAILY_CHIPS = 1000
MIN_BET, MAX_BET = 10, 100000
HOUSE = 0.05
ROUND_SECONDS = 60
MINES_MULT = {1: 1.35, 2: 2.16, 3: 3.78, 4: 7.56, 5: 18.9}
GUESS_OPTIONS, GUESS_MULT = 6, 5.4
WHEEL = [0, 0, 0.5, 0.5, 1.2, 1.2, 1.5, 2, 3, 0, 0.5, 10]
CHESTS = [  # key, price (chips), number of items inside
    ('bronze', 300, 1), ('silver', 800, 2), ('gold', 2000, 3), ('platinum', 4000, 4), ('diamond', 8000, 5), ('elite', 15000, 7)]
CHEST_LOOT = [('🛡', 'himoya'), ('📁', 'hujjat'), ('⚖️', 'osishdan_himoya'), ('💊', 'doridan_himoya'), ('🎭', 'maska'),
              ('⛑', 'qotildan_himoya'), ('🪤', 'slip_himoya'), ('🔫', 'miltiq')]
CHESTS_PER_DAY = 3
rng = secrets.SystemRandom()


# ------------------------------------------------------------------ chips wallet
def chips(c, uid):
    r = c.execute('SELECT balance,bonus_day FROM chips WHERE user_id=?', (uid,)).fetchone()
    if not r:
        c.execute('INSERT OR IGNORE INTO chips(user_id,balance,bonus_day) VALUES(?,?,?)', (uid, START_CHIPS, today()))
        return START_CHIPS
    if r['bonus_day'] != today():
        c.execute('UPDATE chips SET balance=balance+?,bonus_day=? WHERE user_id=? AND (bonus_day IS NULL OR bonus_day!=?)',
                  (DAILY_CHIPS, today(), uid, today()))
        return r['balance'] + DAILY_CHIPS
    return r['balance']


def chips_change(c, uid, delta):
    chips(c, uid)
    cur = c.execute('UPDATE chips SET balance=balance+? WHERE user_id=? AND balance+?>=0', (int(delta), uid, int(delta)))
    if cur.rowcount != 1:
        raise ApiError(400, 'not_enough_balance')


def read_bet(x, key='amount'):
    amount = x.int(key, err='bad_amount')
    if amount < MIN_BET:
        raise ApiError(400, 'too_small')
    if amount > MAX_BET:
        raise ApiError(400, 'too_big')
    return amount


def log_game(c, uid, game, stake, payout):
    c.execute('INSERT INTO games_log(user_id,game,stake,payout,created_at) VALUES(?,?,?,?,?)', (uid, game, stake, payout, now_ts()))


def play_single(x, game, amount, won, mult):
    chips_change(x.c, x.uid, -amount)
    payout = int(amount * mult) if won else 0
    if payout:
        chips_change(x.c, x.uid, payout)
    log_game(x.c, x.uid, game, amount, payout)
    return payout


# ------------------------------------------------------------------ state
def settle_rounds(c):
    """Finish roulette rounds whose timer ran out."""
    for r in c.execute("SELECT * FROM roulette_rounds WHERE status='open' AND ends_at IS NOT NULL AND ends_at<=?", (now_ts(),)).fetchall():
        bets = c.execute('SELECT * FROM roulette_bets WHERE round_id=?', (r['id'],)).fetchall()
        pot = sum(b['amount'] for b in bets)
        pick = rng.randrange(pot) if pot else 0
        winner = None
        for b in bets:
            if pick < b['amount']:
                winner = b
                break
            pick -= b['amount']
        payout = int(pot * (1 - HOUSE))
        if winner:
            chips_change(c, winner['user_id'], payout)
            for b in bets:
                log_game(c, b['user_id'], 'roulette', b['amount'], payout if b['user_id'] == winner['user_id'] else 0)
        c.execute("UPDATE roulette_rounds SET status='done',winner_id=?,winner_name=?,pot=?,payout=? WHERE id=?",
                  (winner['user_id'] if winner else None, winner['name'] if winner else None, pot, payout, r['id']))


def open_round(c):
    r = c.execute("SELECT * FROM roulette_rounds WHERE status='open' ORDER BY id DESC LIMIT 1").fetchone()
    if not r:
        cur = c.execute("INSERT INTO roulette_rounds(status) VALUES('open')")
        r = c.execute('SELECT * FROM roulette_rounds WHERE id=?', (cur.lastrowid,)).fetchone()
    return r


def chests_today(c, uid):
    return c.execute("SELECT COUNT(*) FROM games_log WHERE user_id=? AND game='chest' AND created_at>=strftime('%s','now','start of day')",
                     (uid,)).fetchone()[0]


@route('games_state')
def games_state(x):
    c = x.c
    settle_rounds(c)
    bal = chips(c, x.uid)
    r = open_round(c)
    bets = c.execute('SELECT name,amount,user_id FROM roulette_bets WHERE round_id=? ORDER BY amount DESC', (r['id'],)).fetchall()
    ends_in = max(0, r['ends_at'] - now_ts()) if r['ends_at'] else 0
    round_view = {'pot': sum(b['amount'] for b in bets), 'ends_in': ends_in, 'you_in': any(b['user_id'] == x.uid for b in bets),
                  'players': [{'name': b['name'], 'amount': b['amount']} for b in bets]}
    last = c.execute("SELECT * FROM roulette_rounds WHERE status='done' AND winner_id IS NOT NULL ORDER BY id DESC LIMIT 1").fetchone()
    duels = c.execute("SELECT * FROM duels WHERE status='open' ORDER BY id DESC LIMIT 40").fetchall()
    left = max(0, CHESTS_PER_DAY - chests_today(c, x.uid))
    return ok(balance={'dollar': bal, 'diamond': 0, 'chips': bal},
              rounds={'dollar': round_view, 'diamond': round_view},
              limits={'dollar': {'min': MIN_BET, 'max': MAX_BET}, 'diamond': {'min': MIN_BET, 'max': MAX_BET}},
              last_round={'winner': last['winner_name'], 'payout': last['payout'], 'currency': 'chips'} if last else None,
              duels=[{'id': d['id'], 'creator': d['creator_name'], 'amount': d['amount'], 'currency': 'dollar',
                      'is_yours': d['creator_id'] == x.uid} for d in duels],
              chests=[{'key': k, 'price': p, 'count': n, 'currency': 'chips', 'loot': [i for i, _ in CHEST_LOOT[:4]]}
                      for k, p, n in CHESTS],
              chests_left=left, guess={'options': GUESS_OPTIONS, 'multiplier': GUESS_MULT},
              single={'mines': {str(k): v for k, v in MINES_MULT.items()}}, play_enabled=True, currency='chips',
              daily_bonus=DAILY_CHIPS)


# ------------------------------------------------------------------ single player
@route('games_coin')
def games_coin(x):
    choice = x.str('choice', 10)
    if choice not in ('bosh', 'orqa'):
        raise ApiError(400, 'bad_choice')
    amount = read_bet(x)
    result = rng.choice(('bosh', 'orqa'))
    won = result == choice
    payout = play_single(x, 'coin', amount, won, 1.9)
    return ok(won=won, payout=payout, result=result, currency='chips')


@route('games_dice')
def games_dice(x):
    choice = x.str('choice', 10)
    if choice not in ('kam', 'kop'):
        raise ApiError(400, 'bad_choice')
    amount = read_bet(x)
    result = rng.randint(1, 6)
    won = (result <= 3) == (choice == 'kam')
    payout = play_single(x, 'dice', amount, won, 1.9)
    return ok(won=won, payout=payout, result=result, currency='chips')


@route('games_wheel')
def games_wheel(x):
    amount = read_bet(x)
    mult = rng.choice(WHEEL)
    payout = play_single(x, 'wheel', amount, mult > 0, mult)
    return ok(won=payout > amount, payout=payout, multiplier=mult, currency='chips')


@route('games_mines')
def games_mines(x):
    picks = x.int('picks', 1, err='bad_choice')
    if picks not in MINES_MULT:
        raise ApiError(400, 'bad_choice')
    amount = read_bet(x)
    mines = set(rng.sample(range(9), 3))
    opened = rng.sample(range(9), picks)
    hit = [i for i in opened if i in mines]
    won = not hit
    payout = play_single(x, 'mines', amount, won, MINES_MULT[picks])
    return ok(won=won, payout=payout, opened=opened + sorted(mines - set(opened)), hit=sorted(mines), currency='chips')


@route('games_guess')
def games_guess(x):
    choice = x.int('choice', err='bad_choice')
    if not 1 <= choice <= GUESS_OPTIONS:
        raise ApiError(400, 'bad_choice')
    amount = read_bet(x)
    result = rng.randint(1, GUESS_OPTIONS)
    payout = play_single(x, 'guess', amount, result == choice, GUESS_MULT)
    return ok(won=result == choice, payout=payout, result=result, currency='chips')


@route('games_chest_open')
def games_chest_open(x):
    key = x.str('chest', 20)
    chest = next((ch for ch in CHESTS if ch[0] == key), None)
    if not chest:
        raise ApiError(400, 'bad_chest')
    if chests_today(x.c, x.uid) >= CHESTS_PER_DAY:
        raise ApiError(429, 'daily_limit')
    chips_change(x.c, x.uid, -chest[1])
    log_game(x.c, x.uid, 'chest', chest[1], 0)
    loot = [rng.choice(CHEST_LOOT) for _ in range(chest[2])]
    with bot_db(write=True) as b:
        acc = account(b, x.uid)
        prots = protections(acc)
        for _, field in loot:
            k = PROTECTION_FIELDS[field]
            prots[k] = int(prots.get(k, 0) or 0) + 1
        b.execute('UPDATE users SET protections=? WHERE user_id=?', (json.dumps(prots), x.uid))
    return ok(items=[{'icon': i, 'field': f} for i, f in loot])


# ------------------------------------------------------------------ roulette (shared pot)
@route('games_roulette_bet')
def games_roulette_bet(x):
    amount = read_bet(x)
    settle_rounds(x.c)
    r = open_round(x.c)
    if x.c.execute('SELECT 1 FROM roulette_bets WHERE round_id=? AND user_id=?', (r['id'], x.uid)).fetchone():
        raise ApiError(409, 'already_in')
    chips_change(x.c, x.uid, -amount)
    x.c.execute('INSERT INTO roulette_bets(round_id,user_id,name,amount) VALUES(?,?,?,?)', (r['id'], x.uid, x.name[:40], amount))
    n = x.c.execute('SELECT COUNT(*) FROM roulette_bets WHERE round_id=?', (r['id'],)).fetchone()[0]
    if n >= 2 and not r['ends_at']:
        x.c.execute('UPDATE roulette_rounds SET ends_at=? WHERE id=?', (now_ts() + ROUND_SECONDS, r['id']))
    return ok()


# ------------------------------------------------------------------ duels
@route('games_duel_create')
def games_duel_create(x):
    amount = read_bet(x)
    if x.c.execute("SELECT COUNT(*) FROM duels WHERE creator_id=? AND status='open'", (x.uid,)).fetchone()[0] >= 3:
        raise ApiError(429, 'too_many_duels')
    chips_change(x.c, x.uid, -amount)
    x.c.execute('INSERT INTO duels(creator_id,creator_name,amount,created_at) VALUES(?,?,?,?)', (x.uid, x.name[:40], amount, now_ts()))
    return ok()


@route('games_duel_cancel')
def games_duel_cancel(x):
    did = x.int('duel_id', lo=1, err='not_found')
    cur = x.c.execute("UPDATE duels SET status='cancelled' WHERE id=? AND creator_id=? AND status='open'", (did, x.uid))
    if cur.rowcount != 1:
        raise ApiError(404, 'not_found')
    amount = x.c.execute('SELECT amount FROM duels WHERE id=?', (did,)).fetchone()['amount']
    chips_change(x.c, x.uid, amount)
    return ok()


@route('games_duel_join')
def games_duel_join(x):
    did = x.int('duel_id', lo=1, err='not_found')
    d = x.c.execute("SELECT * FROM duels WHERE id=? AND status='open'", (did,)).fetchone()
    if not d:
        raise ApiError(404, 'not_found')
    if d['creator_id'] == x.uid:
        raise ApiError(400, 'own_duel')
    chips_change(x.c, x.uid, -d['amount'])
    winner = rng.choice((d['creator_id'], x.uid))
    payout = int(d['amount'] * 2 * (1 - HOUSE))
    cur = x.c.execute("UPDATE duels SET status='done',joiner_id=?,winner_id=? WHERE id=? AND status='open'", (x.uid, winner, did))
    if cur.rowcount != 1:
        raise ApiError(404, 'not_found')
    chips_change(x.c, winner, payout)
    log_game(x.c, d['creator_id'], 'duel', d['amount'], payout if winner == d['creator_id'] else 0)
    log_game(x.c, x.uid, 'duel', d['amount'], payout if winner == x.uid else 0)
    return ok(you_won=winner == x.uid, payout=payout if winner == x.uid else 0, currency='chips')
