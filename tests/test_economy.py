"""Mini App actions write to the bot database exactly like mafia.py does."""
import hashlib, hmac, json, sqlite3, tempfile, time, unittest
from pathlib import Path
from urllib.parse import urlencode
from fastapi.testclient import TestClient
from backend import app as b

SCHEMA = """
CREATE TABLE users (user_id INTEGER PRIMARY KEY, full_name TEXT, username TEXT DEFAULT '', joined TEXT DEFAULT '',
 banned INTEGER DEFAULT 0, lang TEXT DEFAULT 'uz', dollar INTEGER DEFAULT 0, olmos INTEGER DEFAULT 0, wins INTEGER DEFAULT 0,
 total_games INTEGER DEFAULT 0, partner_id INTEGER DEFAULT NULL, is_vip INTEGER DEFAULT 0, has_hero INTEGER DEFAULT 0,
 hero_name TEXT DEFAULT 'Master', hero_lvl INTEGER DEFAULT 1, hero_pts INTEGER DEFAULT 0, hero_hp INTEGER DEFAULT 30,
 hero_max_hp INTEGER DEFAULT 80, hero_charge INTEGER DEFAULT 10, protections TEXT DEFAULT '{}', toggles TEXT DEFAULT '{}',
 active_roles TEXT DEFAULT '[]', transactions TEXT DEFAULT '[]');
CREATE TABLE group_settings (chat_id INTEGER PRIMARY KEY, title TEXT DEFAULT '', invite_link TEXT DEFAULT '', pro INTEGER DEFAULT 0,
 bank_olmos INTEGER DEFAULT 0, lang TEXT DEFAULT 'uz', night_sec INTEGER DEFAULT 45, day_sec INTEGER DEFAULT 30);
CREATE TABLE score_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, full_name TEXT, chat_id INTEGER, chat_title TEXT, points INTEGER, log_date TEXT);
CREATE TABLE admins (user_id INTEGER PRIMARY KEY);
CREATE TABLE bot_settings (k TEXT PRIMARY KEY, v TEXT);
INSERT INTO users(user_id,full_name,username,dollar,olmos,partner_id) VALUES (101,'Ali','ali',20000,200,102),(102,'Vali','vali',0,0,101),(103,'Soli','soli',0,0,NULL);
INSERT INTO admins VALUES (900);
INSERT INTO users(user_id,full_name,username) VALUES (900,'Boss','boss');
INSERT INTO bot_settings VALUES ('shop_item_price','2'),('rate_o2d','1000'),('rate_d2o','1500'),('hero_price','90');
"""


class EconomyTest(unittest.TestCase):
    def setUp(self):
        self.old = (b.DB, b.BOT_DB, b.TOKEN, b.ADMINS)
        self.tmp = tempfile.TemporaryDirectory()
        self.bot = Path(self.tmp.name) / 'sherif_mafia.db'
        with sqlite3.connect(self.bot) as c:
            c.executescript(SCHEMA)
        b.DB = Path(self.tmp.name) / 'web.sqlite3'; b.BOT_DB = str(self.bot); b.TOKEN = 'test-token'; b.ADMINS = set()
        self.client = TestClient(b.app).__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        b.DB, b.BOT_DB, b.TOKEN, b.ADMINS = self.old
        self.tmp.cleanup()

    def post(self, route, uid=101, **data):
        fields = {'auth_date': str(int(time.time())), 'user': json.dumps({'id': uid, 'first_name': 'T'})}
        key = hmac.new(b'WebAppData', b.TOKEN.encode(), hashlib.sha256).digest()
        fields['hash'] = hmac.new(key, '\n'.join(f'{k}={v}' for k, v in sorted(fields.items())).encode(), hashlib.sha256).hexdigest()
        return self.client.post('/treck-webapp/api/' + route, json={'initData': urlencode(fields), **data})

    def row(self, uid):
        with sqlite3.connect(self.bot) as c:
            c.row_factory = sqlite3.Row
            return dict(c.execute('SELECT * FROM users WHERE user_id=?', (uid,)).fetchone())

    def test_profile_uses_bot_prices(self):
        p = self.post('profile').json()
        self.assertEqual(p['exchange_rates'], {'sell': 1000, 'buy': 1500})
        self.assertEqual(p['shop_items'][0]['price'], 2)
        self.assertEqual(p['para']['user_id'], 102)
        self.assertEqual([x['count'] for x in p['star_packs']], [10, 50])

    def test_buy_and_toggle(self):
        r = self.post('buy', item_key='himoya').json()
        self.assertEqual((r['profile']['diamond'], r['profile']['himoya']), (198, 1))
        self.assertEqual(json.loads(self.row(101)['protections'])['shield'], 1)
        self.assertIn('-2 💎', json.loads(self.row(101)['transactions'])[0])
        self.assertEqual(self.post('buy', item_key='nope').status_code, 400)
        self.assertFalse(self.post('toggle_protection', field='himoya').json()['on'])
        self.assertEqual(json.loads(self.row(101)['toggles'])['shield'], False)
        self.assertTrue(self.post('toggle_protection', field='himoya').json()['on'])
        with sqlite3.connect(self.bot) as c: c.execute('UPDATE users SET olmos=1 WHERE user_id=101')
        self.assertEqual(self.post('buy', item_key='himoya').json()['error'], 'not_enough_balance')
        self.assertEqual(self.row(101)['olmos'], 1)

    def test_exchange(self):
        self.assertEqual(self.post('sell_diamond_for_dollar', count=5).json()['profile']['dollar'], 25000)
        r = self.post('buy_diamond_with_dollar', count=2).json()['profile']
        self.assertEqual((r['dollar'], r['diamond']), (22000, 197))
        self.assertEqual(self.post('buy_diamond_with_dollar', count=100).status_code, 409)
        self.assertEqual(self.post('sell_diamond_for_dollar', count=0).status_code, 400)
        self.assertEqual(len(self.post('history').json()['history']), 4)

    def test_hero(self):
        self.assertFalse(self.post('geroy_status').json()['has_geroy'])
        self.assertTrue(self.post('buy_geroy').json()['has_geroy'])
        self.assertEqual(self.row(101)['olmos'], 110)
        self.assertEqual(self.post('buy_geroy').status_code, 409)
        self.assertEqual(self.post('geroy_action', action='reload').json()['error'], 'already_max')
        self.assertEqual(self.post('geroy_action', action='shield').json()['geroy']['himoya'], 80)
        self.assertEqual(self.post('geroy_action', action='ball').json()['geroy']['level'], 1)
        self.assertEqual(self.post('geroy_action', action='rename', name='  Qora   Ritsar ').json()['geroy']['name'], 'Qora Ritsar')
        u = self.row(101)
        self.assertEqual((u['dollar'], u['olmos'], u['hero_pts']), (20000 - 1200 - 2500, 10, 1000))

    def test_transfer_lookup_para(self):
        self.assertEqual(self.post('lookup_user', target_type='username', username='@VALI').json()['user']['user_id'], 102)
        self.assertEqual(self.post('lookup_user', target_type='id', target_user_id='999').status_code, 404)
        self.assertEqual(self.post('transfer', target_type='id', target_user_id='103', kind='dollar', amount='500').status_code, 200)
        self.assertEqual(self.post('transfer', target_type='para', kind='diamond', amount=7).status_code, 200)
        self.assertEqual((self.row(103)['dollar'], self.row(102)['olmos'], self.row(101)['dollar']), (500, 7, 19500))
        self.assertEqual(self.post('transfer', target_type='username', username='ali', kind='dollar', amount=1).json()['error'], 'self_transfer')
        self.assertEqual(self.post('transfer', target_type='id', target_user_id='103', kind='dollar', amount=10**9).json()['error'], 'not_enough_balance')
        self.assertEqual(self.post('transfer', target_type='id', target_user_id='103', kind='item', field='himoya').json()['error'], 'not_enough_balance')
        self.post('buy', item_key='maska')
        self.assertEqual(self.post('transfer', target_type='id', target_user_id='103', kind='item', field='maska').status_code, 200)
        self.assertEqual(json.loads(self.row(103)['protections'])['mask'], 1)
        self.assertEqual(self.post('para_break').status_code, 200)
        self.assertIsNone(self.row(102)['partner_id'])
        self.assertEqual(self.post('transfer', target_type='para', kind='dollar', amount=1).json()['error'], 'no_para')

    def test_admin(self):
        self.assertEqual(self.post('admin_adjust_balance', user_id=102, dollar_delta=5).status_code, 403)
        r = self.post('admin_adjust_balance', 900, user_id=102, dollar_delta=5, diamond_delta=3, item_deltas={'himoya': 2}).json()
        self.assertEqual((r['user']['dollar'], r['user']['diamond'], r['user']['himoya']), (5, 3, 2))
        self.assertEqual(self.post('admin_adjust_balance', 900, user_id=102, dollar_delta=-6).status_code, 409)
        self.assertEqual(self.post('admin_search_user', 900, query='@vali').json()['user']['user_id'], 102)
        self.assertEqual(len(self.post('admin_search_users_list', 900, query='li').json()['users']), 3)
        self.assertEqual(self.post('admin_block_user', 900, user_id=900).status_code, 403)
        self.assertEqual(self.post('admin_block_user', 900, user_id=103).status_code, 200)
        self.assertEqual(self.post('profile', 103).status_code, 403)
        self.post('admin_unblock_user', 900, user_id=103)
        self.assertEqual(self.post('profile', 103).status_code, 200)
        self.assertGreater(self.post('admin_stats', 900).json()['stats']['total_dollar'], 0)

    def test_invoice_rejects_unknown_pack(self):
        self.assertEqual(self.post('currency_invoice', kind='diamond', count=11).status_code, 400)
        self.assertEqual(self.post('currency_invoice', kind='dollar', count=10).status_code, 400)

    def test_avatar_fallback(self):
        r = self.client.get('/treck-webapp/avatar/0')
        self.assertEqual(r.headers['content-type'], 'image/svg+xml')


if __name__ == '__main__':
    unittest.main()
