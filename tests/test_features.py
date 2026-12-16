import hashlib, hmac, json, os, sqlite3, tempfile, time, unittest
from pathlib import Path
from urllib.parse import urlencode

os.environ['TRECK_SWEEPER'] = '0'
from fastapi.testclient import TestClient
from backend import app as b
from backend.core import CFG, BOT_SCHEMA


def signed(uid, name='User'):
    fields = {'auth_date': str(int(time.time())), 'user': json.dumps({'id': uid, 'first_name': name, 'username': f'user{uid}'})}
    key = hmac.new(b'WebAppData', b.TOKEN.encode(), hashlib.sha256).digest()
    fields['hash'] = hmac.new(key, '\n'.join(f'{k}={v}' for k, v in sorted(fields.items())).encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


class FeatureTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        self.botdb = d / 'bot.db'
        with sqlite3.connect(self.botdb) as c:
            c.executescript(BOT_SCHEMA)
            for uid, name in ((1, 'Ali'), (2, 'Laylo'), (3, 'Bek'), (999, 'Owner')):
                c.execute("INSERT INTO users(user_id,full_name,username,dollar,olmos,wins,total_games,protections,toggles) VALUES(?,?,?,?,?,?,?,?,?)",
                          (uid, name, f'user{uid}', 50000, 500, 3, 10, '{}', '{}'))
            c.execute("INSERT INTO group_settings(chat_id,title,invite_link,bank_olmos) VALUES(-100,'Guruh','https://t.me/guruh',100)")
        self.old = (b.DB, b.BOT_DB, b.TOKEN, b.ADMINS)
        b.DB, b.BOT_DB, b.TOKEN, b.ADMINS = d / 'web.db', str(self.botdb), 'test-token', {999}
        self.client = TestClient(b.app).__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        b.DB, b.BOT_DB, b.TOKEN, b.ADMINS = self.old
        CFG.DB, CFG.BOT_DB, CFG.TOKEN, CFG.ADMINS = self.old
        self.tmp.cleanup()

    def post(self, route, uid=1, _code=200, **data):
        r = self.client.post('/treck-webapp/api/' + route, json={'initData': signed(uid), **data})
        self.assertEqual(r.status_code, _code, f'{route}: {r.text}')
        return r.json()

    def bot(self, sql, *a):
        with sqlite3.connect(self.botdb) as c:
            return c.execute(sql, a).fetchone()

    def test_profile_shop_transfer(self):
        p = self.post('profile')
        self.assertEqual(p['profile']['diamond'], 500)
        self.assertTrue(p['ui']['games_you_won'])
        self.post('buy', item_key='himoya')
        self.assertEqual(self.bot('SELECT olmos FROM users WHERE user_id=1')[0], 499)
        self.assertEqual(self.post('toggle_protection', field='himoya')['on'], False)
        self.post('transfer', target_type='id', target_user_id='2', kind='dollar', amount='1000')
        self.assertEqual(self.bot('SELECT dollar FROM users WHERE user_id=2')[0], 51000)
        self.assertEqual(self.bot('SELECT dollar FROM users WHERE user_id=1')[0], 50000 - 1010)
        self.post('transfer', target_type='username', username='user2', kind='item', field='himoya')
        self.post('transfer', 1, 400, target_type='id', target_user_id='2', kind='diamond', amount='999999')
        self.post('sell_diamond_for_dollar', count=1)
        self.post('buy_vip', days=7)
        self.assertEqual(self.bot('SELECT is_vip FROM users WHERE user_id=1')[0], 1)
        self.post('buy_vip', 1, 409, days=7)
        d = self.post('claim_daily')
        self.assertEqual(d['streak'], 1)
        self.post('claim_daily', 1, 409)
        self.assertTrue(self.post('history')['history'])
        self.assertTrue(self.post('global_overview')['top'])
        self.assertTrue(self.post('ai_insights')['has_data'])
        self.assertTrue(self.post('stats_card')['url'].endswith('.svg'))
        self.post('achievements')
        self.post('leaderboard', category='games_count')

    def test_games_and_pvp(self):
        s = self.post('games_state')
        self.assertEqual(s['balance']['dollar'], 5000)
        self.post('games_coin', amount=100, choice='bosh')
        self.post('games_dice', amount=100, choice='kam')
        self.post('games_wheel', amount=100)
        self.post('games_mines', amount=100, picks=2)
        self.post('games_guess', amount=100, choice=3)
        self.post('games_chest_open', chest='bronze')
        self.post('games_coin', 1, 400, amount=10 ** 9, choice='bosh')
        self.post('games_duel_create', amount=200)
        duel = self.post('games_state', 2)['duels'][0]
        self.post('games_duel_join', 2, duel_id=duel['id'])
        self.post('games_roulette_bet', amount=100)
        self.post('games_roulette_bet', 2, amount=100)
        self.assertTrue(self.post('games_state')['rounds']['dollar']['ends_in'] > 0)
        for game in ('chess', 'checkers', 'connect4', 'ttt'):
            v = self.post('pvp_create', game=game, amount=100)
            v = self.post('pvp_join', 2, code=v['code'])
            self.assertEqual(v['status'], 'active')
            for _ in range(6):
                v1 = self.post('pvp_state', 1, code=v['code'])
                if v1['status'] != 'active':
                    break
                mover = 1 if v1['your_turn'] else 2
                st = self.post('pvp_state', mover, code=v['code'])
                self.assertTrue(st['legal'], game)
                v = self.post('pvp_move', mover, code=v['code'], move=st['legal'][0])
            self.post('pvp_resign', 1, code=v['code']) if v['status'] == 'active' else None
        self.assertTrue(self.post('pvp_mine')['matches'])

    def test_para_galaxy_heart_city_chat(self):
        self.post('para_state', 1)
        self.post('set_gender', 1, gender='m')
        self.post('set_gender', 2, gender='f')
        self.post('para_create', 2, price=10, note='salom')
        lst = self.post('para_browse', 1)['listings']
        self.assertEqual(len(lst), 1)
        self.post('para_pay', 1, listing_id=lst[0]['id'])
        self.assertEqual(self.bot('SELECT partner_id FROM users WHERE user_id=1')[0], 2)
        st = self.post('para_state', 2)
        self.assertTrue(st['bond']['is_lister'])
        self.post('heart_start', 1)
        self.post('heart_tap', 2, count=10)
        self.assertEqual(self.post('heart_state', 1)['phase'], 'live')
        self.post('heart_top')
        self.post('para_break', 1)
        self.assertIsNone(self.bot('SELECT partner_id FROM users WHERE user_id=1')[0])
        # galaxy
        g = self.post('love_galaxy', 1)
        self.assertEqual(g['available'], 1)
        r = self.post('find_random_para', 1, preview=1)
        self.post('find_random_para', 1, target=r['target']['user_id'])
        inc = self.post('para_state', 2)['incoming']
        self.post('para_respond', 2, request_id=inc[0]['id'], accept=True)
        self.assertEqual(self.bot('SELECT partner_id FROM users WHERE user_id=2')[0], 1)
        self.assertTrue(self.post('fate', 1, q='@user3')['score'] > 0)
        # city
        self.post('city_state')
        self.post('city_buy', key='tree')
        self.post('city_upgrade')
        self.assertTrue(self.post('city_explore')['plots'])
        # chat
        self.post('global_chat_send', text='salom hammaga')
        self.post('global_chat_send', 1, 400, text='http://spam.example')
        h = self.post('global_chat_history', 2)
        self.assertEqual(h['messages'][0]['text'], 'salom hammaga')
        self.post('global_chat_delete', 1, 403, message_id=1)
        self.post('global_chat_delete', 999, message_id=1)

    def test_hero_market_auction(self):
        self.post('geroy_status')
        self.post('buy_geroy')
        self.post('geroy_action', action='ball')
        self.post('geroy_market/create', price=50)
        lst = self.post('geroy_market/list', 2)['listings']
        self.post('geroy_market/buy', 2, listing_id=lst[0]['id'])
        self.assertEqual(self.bot('SELECT has_hero FROM users WHERE user_id=2')[0], 1)
        self.assertEqual(self.bot('SELECT has_hero FROM users WHERE user_id=1')[0], 0)
        self.post('geroy_auction/create', 2, start_price=5, hours=1)
        a = self.post('geroy_auction/list', 3)['auctions'][0]
        self.post('geroy_auction/bid', 3, auction_id=a['id'], amount=a['min_bid'])
        self.post('geroy_market/admin/create', 999, name='Admin hero', level=3, price=30, mode='sale')
        self.post('geroy_market/admin/list', 999)

    def test_admin_and_content(self):
        self.post('admin_stats', 1, 403)
        self.post('admin_stats', 999)
        u = self.post('admin_search_user', 999, query='user1')['user']
        self.assertEqual(u['user_id'], 1)
        self.post('admin_adjust_balance', 999, user_id=1, dollar_delta=5, diamond_delta=-5)
        self.post('admin_grant_vip', 999, user_id=1, days=3)
        self.post('admin_revoke_vip', 999, user_id=1)
        t = self.post('admin_tournament_save', 999, entity='tournament', kind='tournament', title='Kubok', status='active')
        self.assertEqual(self.post('tournament')['info']['title'], 'Kubok')
        self.post('admin_holiday_save', 999, title='Navro‘z', status='active')
        self.assertTrue(self.post('holiday')['active'])
        self.post('admin_tournament_delete', 999, entity='tournament', id=t['id'])
        for r in ('admin/economy_wealth', 'admin/economy_groups', 'admin/economy_flow', 'admin/economy_items', 'admin/economy_trend',
                  'admin/vip_growth', 'admin/user_growth', 'admin/revenue', 'admin/health_score', 'admin/funnel', 'admin/top_roles',
                  'admin/games_log', 'admin_activity', 'admin_groups', 'admin_operators_list', 'admin_todays_birthdays',
                  'admin_tournament_managers_list', 'admin_holidays_list', 'admin_tournaments_list', 'admin_premium_list'):
            self.post(r, 999)
        self.post('admin_operator_add', 999, user_id=3)
        self.post('support_send', 1, text='yordam')
        self.assertTrue(self.post('admin_support_list', 3)['conversations'])
        self.post('admin_support_reply', 3, customer_user_id=1, text='javob')
        self.assertEqual(self.post('support_unread', 1)['unread'], 1)
        self.post('admin_block_user', 999, user_id=3)
        self.post('profile', 3, 403)
        self.post('admin_unblock_user', 999, user_id=3)
        self.post('group_premium_status', 999, chat_id=-100)
        self.post('buy_group_premium', 999, chat_id=-100, period='week')
        self.assertEqual(self.bot('SELECT pro FROM group_settings WHERE chat_id=-100')[0], 1)
        self.post('premium_groups_top')
        self.post('nft_market_list')
        self.post('premium_market_list')
        self.post('resale_market_types')


if __name__ == '__main__':
    unittest.main()
