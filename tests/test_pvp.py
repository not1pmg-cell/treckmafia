"""PvP games: escrow, rules, payouts, timeouts."""
import json, sqlite3, time, unittest
from backend import pvp
from tests.test_economy import EconomyTest as Base


class PvpTest(Base):
    def bal(self, uid):
        r = self.row(uid)
        return r['dollar'], r['olmos']

    def start(self, game, currency='diamond', amount=10, a=101, b=103):
        with sqlite3.connect(self.bot) as c:
            c.execute('UPDATE users SET olmos=100, dollar=10000 WHERE user_id IN (?,?)', (a, b))
        v = self.post('pvp_create', a, game=game, currency=currency, amount=amount).json()
        self.assertEqual(v['status'], 'waiting')
        j = self.post('pvp_join', b, code=v['code']).json()
        self.assertEqual(j['status'], 'active')
        first = j['players'][0]['user_id']
        return v['code'], first, (b if first == a else a)

    def mv(self, uid, code, move):
        r = self.post('pvp_move', uid, code=code, move=move)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_ttt_win_pays_pot(self):
        code, x, o = self.start('ttt')
        self.assertEqual(self.bal(101)[1], 90)
        self.assertEqual(self.post('pvp_move', o, code=code, move=0).json()['error'], 'not_your_turn')
        for uid, m in [(x, 0), (o, 3), (x, 1), (o, 4)]:
            self.mv(uid, code, m)
        v = self.mv(x, code, 2)
        self.assertEqual((v['status'], v['result']['reason'], v['result']['you_won']), ('finished', 'three', True))
        self.assertEqual(self.bal(x)[1], 110)
        self.assertEqual(self.bal(o)[1], 90)
        self.assertFalse(self.post('pvp_state', o, code=code).json()['result']['you_won'])

    def test_connect4_and_draw_refund(self):
        code, a, b = self.start('connect4')
        for col in (0, 1, 0, 1, 0, 1):
            self.mv(a if col == 0 else b, code, col)
        v = self.mv(a, code, 0)
        self.assertEqual(v['result']['reason'], 'four')
        code, x, o = self.start('ttt')
        for uid, m in [(x, 0), (o, 1), (x, 2), (o, 4), (x, 3), (o, 5), (x, 7), (o, 6)]:
            self.mv(uid, code, m)
        v = self.mv(x, code, 8)
        self.assertTrue(v['result']['draw'])

    def test_chess_mate_and_illegal(self):
        code, w, bl = self.start('chess', 'dollar', 1000)
        self.assertEqual(self.post('pvp_move', w, code=code, move='e2e5').status_code, 400)
        for uid, m in [(w, 'f2f3'), (bl, 'e7e5'), (w, 'g2g4')]:
            self.mv(uid, code, m)
        v = self.mv(bl, code, 'd8h4')
        self.assertEqual(v['result']['reason'], 'checkmate')
        self.assertEqual(self.bal(bl)[0], 11000)
        self.assertEqual(v['board']['san'][-1], 'Qh4#')

    def test_checkers_rules(self):
        st = pvp.Checkers.new()
        moves = pvp.Checkers.legal(st, 0)
        self.assertEqual(len(moves), 7)
        # A capture is mandatory and multi-jumps are offered as full paths.
        cells = ['.'] * 64
        cells[7 * 8 + 0] = 'w'; cells[6 * 8 + 1] = 'b'; cells[4 * 8 + 3] = 'b'; cells[0 * 8 + 7] = 'b'
        st = {'board': ''.join(cells), 'last': [], 'quiet': 0}
        self.assertEqual(pvp.Checkers.legal(st, 0), [[56, 42, 28]])
        self.assertEqual(pvp.Checkers.play(st, [56, 42, 28], 0), None)
        self.assertEqual(st['board'].count('b'), 1)

    def test_cancel_expire_timeout_and_funds(self):
        with sqlite3.connect(self.bot) as c:
            c.execute('UPDATE users SET olmos=5 WHERE user_id=101')
        self.assertEqual(self.post('pvp_create', game='ttt', currency='diamond', amount=6).json()['error'], 'not_enough_balance')
        self.assertEqual(self.post('pvp_create', game='ttt', currency='dollar', amount=5).json()['error'], 'min_stake')
        v = self.post('pvp_create', game='ttt', currency='diamond', amount=5).json()
        self.assertEqual(self.bal(101)[1], 0)
        self.assertEqual(self.post('pvp_join', 101, code=v['code']).json()['error'], 'own_match')
        self.assertEqual(self.post('pvp_cancel', code=v['code']).json()['status'], 'cancelled')
        self.assertEqual(self.bal(101)[1], 5)
        v = self.post('pvp_create', game='ttt', currency='diamond', amount=5).json()
        with sqlite3.connect(self.bot) as c:
            c.execute('UPDATE treck_pvp SET expires_at=? WHERE code=?', (time.time() - 1, v['code']))
        self.assertEqual(self.post('pvp_state', code=v['code']).json()['status'], 'expired')
        self.assertEqual(self.bal(101)[1], 5)
        # Timeout after at least one move: the player who ran out of time loses.
        code, x, o = self.start('ttt')
        self.mv(x, code, 4)
        with sqlite3.connect(self.bot) as c:
            c.execute('UPDATE treck_pvp SET turn_started=? WHERE code=?', (time.time() - 61, code))
        v = self.post('pvp_state', x, code=code).json()
        self.assertEqual((v['result']['reason'], v['result']['you_won']), ('timeout', True))
        self.assertEqual(self.bal(x)[1], 110)
        mine = self.post('pvp_mine', x).json()['matches']
        self.assertTrue(any(m['code'] == code and m['you_won'] for m in mine))
        # Nobody moved: aborted, both refunded.
        code, x, o = self.start('ttt')
        with sqlite3.connect(self.bot) as c:
            c.execute('UPDATE treck_pvp SET turn_started=? WHERE code=?', (time.time() - 61, code))
        self.assertTrue(self.post('pvp_state', o, code=code).json()['result']['draw'])
        self.assertEqual((self.bal(x)[1], self.bal(o)[1]), (100, 100))

    def test_resign(self):
        code, a, b = self.start('checkers')
        v = self.post('pvp_resign', a, code=code).json()
        self.assertEqual((v['result']['reason'], v['result']['you_won']), ('resign', False))
        self.assertEqual(self.bal(b)[1], 110)
        self.assertEqual(self.post('pvp_resign', 900, code=code).status_code, 409)


if __name__ == '__main__':
    unittest.main()
