import hashlib, hmac, json, sqlite3, tempfile, time, unittest
from pathlib import Path
from urllib.parse import urlencode
from fastapi.testclient import TestClient
from backend import app as b

class SharedBotDBTest(unittest.TestCase):
    def test_live_read_and_preserve_existing_db(self):
        old=(b.DB,b.BOT_DB,b.TOKEN,b.ADMINS)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                source=Path(tmp)/'sherif_mafia.db'
                with sqlite3.connect(source) as c:
                    c.executescript("""
                    CREATE TABLE users(user_id INTEGER PRIMARY KEY,full_name TEXT,username TEXT,dollar INTEGER,olmos INTEGER,wins INTEGER,total_games INTEGER,protections TEXT,toggles TEXT,banned INTEGER DEFAULT 0,has_hero INTEGER DEFAULT 0,is_vip INTEGER DEFAULT 0);
                    CREATE TABLE admins(user_id INTEGER PRIMARY KEY);
                    CREATE TABLE bot_settings(k TEXT PRIMARY KEY,v TEXT);
                    INSERT INTO users VALUES(101,'Mafia player','player',120,8,4,10,'{"shield":3}','{"shield":false}',0,0,0);
                    INSERT INTO users VALUES(102,'Blocked','blocked',0,0,0,0,'{}','{}',1,0,0);
                    """)
                b.DB=Path(tmp)/'support.sqlite3';b.BOT_DB=str(source);b.TOKEN='test-token';b.ADMINS=set()
                def signed(uid):
                    fields={'auth_date':str(int(time.time())),'user':json.dumps({'id':uid,'first_name':'Test'})}
                    key=hmac.new(b'WebAppData',b.TOKEN.encode(),hashlib.sha256).digest()
                    fields['hash']=hmac.new(key,'\n'.join(f'{k}={v}' for k,v in sorted(fields.items())).encode(),hashlib.sha256).hexdigest()
                    return urlencode(fields)
                with TestClient(b.app) as client:
                    def post(route,uid=101,**extra):return client.post('/treck-webapp/api/'+route,json={'initData':signed(uid),**extra})
                    self.assertTrue(client.get('/healthz').json()['bot_db_linked'])
                    p=post('profile').json()
                    self.assertEqual(p['profile']['dollar'],120)
                    self.assertEqual(p['profile']['diamond'],8)
                    self.assertEqual(p['profile']['wins'],4)
                    self.assertEqual(p['profile']['games_count'],10)
                    self.assertEqual(p['profile']['himoya'],3)
                    self.assertFalse(next(x for x in p['protections'] if x['field']=='himoya')['on'])
                    self.assertEqual(post('leaderboard',category='wins').json()['leaderboard'][0]['user_id'],101)
                    self.assertEqual(post('profile',uid=102).status_code,403)
                    self.assertEqual(post('profile',uid=103).status_code,409)
                    self.assertEqual(post('admin_stats').status_code,403)
                    self.assertEqual(post('support_send',text='hello').status_code,200)
                    with sqlite3.connect(source) as c:
                        c.execute('UPDATE users SET wins=5 WHERE user_id=101')
                    self.assertEqual(post('profile').json()['profile']['wins'],5)
                    # toggles are now written to the bot DB, protections stay untouched
                    self.assertTrue(post('toggle_protection',field='himoya').json()['on'])
                    with sqlite3.connect(source) as c:
                        prots,togs=c.execute('SELECT protections,toggles FROM users WHERE user_id=101').fetchone()
                        self.assertEqual(prots,'{"shield":3}')
                        self.assertTrue(json.loads(togs)['shield'])
                        self.assertIsNone(c.execute("SELECT name FROM sqlite_master WHERE name='support'").fetchone())
        finally:
            b.DB,b.BOT_DB,b.TOKEN,b.ADMINS=old

if __name__=='__main__':unittest.main()
