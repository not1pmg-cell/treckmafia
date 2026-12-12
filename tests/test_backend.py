import os, tempfile, time, json, hmac, hashlib, unittest
from urllib.parse import urlencode
from pathlib import Path
from fastapi.testclient import TestClient
from backend import app as b

def signed(uid=101, age=0):
    fields={'auth_date':str(int(time.time())-age),'user':json.dumps({'id':uid,'first_name':f'Test {uid}','username':f'test{uid}'})}
    key=hmac.new(b'WebAppData',b.TOKEN.encode(),hashlib.sha256).digest()
    fields['hash']=hmac.new(key,'\n'.join(f'{k}={v}' for k,v in sorted(fields.items())).encode(),hashlib.sha256).hexdigest()
    return urlencode(fields)

class CoreTest(unittest.TestCase):
    def test_core(self):
        with tempfile.TemporaryDirectory() as d:
            b.DB=Path(d)/'test.sqlite3';b.TOKEN='test-token';b.ADMINS={999}
            with TestClient(b.app) as c:
                def post(route, uid=101, **data): return c.post('/treck-webapp/api/'+route,json={'initData':signed(uid),**data})
                self.assertEqual(c.get('/healthz').status_code,200)
                self.assertEqual(c.get('/treck-webapp/').status_code,200)
                self.assertEqual(c.get('/treck-webapp/images/treck-logo.png').status_code,200)
                self.assertEqual(post('profile').json()['user']['user_id'],101)
                self.assertEqual(post('profile',102).json()['global_stats']['total_users'],2)
                self.assertEqual(post('admin_stats').status_code,403)
                self.assertEqual(post('profile',initData=signed(101,90000)).status_code,401)
                self.assertEqual(post('profile',initData=signed()+'x').status_code,401)
                self.assertEqual(post('support_send',text='hello').status_code,200)
                self.assertEqual(post('support_history',102).json()['messages'],[])
                self.assertEqual(post('admin_support_list',999).json()['conversations'][0]['customer_user_id'],101)
                self.assertEqual(post('admin_support_thread',999,customer_user_id=101).json()['messages'][0]['text'],'hello')
                self.assertEqual(post('admin_support_reply',999,customer_user_id=101,text='reply').status_code,200)
                self.assertEqual(post('support_unread').json()['unread'],1)
                self.assertEqual(len(post('support_history').json()['messages']),2)
                self.assertEqual(post('support_unread').json()['unread'],0)
                self.assertEqual(post('admin_stats',999).json()['stats']['total_users'],3)
                self.assertEqual(post('games_dice').status_code,400)  # implemented now: missing choice is rejected
                self.assertEqual(post('currency_invoice').status_code,400)  # implemented now: missing amount is rejected
                self.assertEqual(post('support_clear_chat').status_code,200)
                self.assertEqual(post('support_history').json()['messages'],[])
            with TestClient(b.app) as c:
                self.assertEqual(c.post('/treck-webapp/api/profile',json={'initData':signed()}).json()['global_stats']['total_users'],3)
            b.TOKEN=''
            with TestClient(b.app) as c:
                self.assertEqual(c.post('/treck-webapp/api/profile',json={'initData':'x'}).status_code,503)
if __name__=='__main__': unittest.main()
