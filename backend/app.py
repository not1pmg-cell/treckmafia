"""Independent TRECK MAFIYA community backend. No payment processing."""
import hashlib, hmac, json, os, sqlite3, time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qsl
from datetime import datetime, timezone
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
DB = Path(os.environ.get('TRECK_DB', str(ROOT / 'data/treck.sqlite3')))
TOKEN = os.environ.get('BOT_TOKEN', '')
ADMINS = {int(x.strip()) for x in os.environ.get('ADMIN_IDS','').split(',') if x.strip().isdigit()}
PREFIX = '/treck-webapp'

# The original bot DB remains authoritative; never run web schema migrations on it.
BOT_DB = os.environ.get('MAFIA_DB_PATH', '').strip()
PROTECTION_FIELDS = {'himoya':'shield','hujjat':'docs','qotildan_himoya':'helmet','osishdan_himoya':'vote','miltiq':'gun','doridan_himoya':'pill','maska':'mask','slip_himoya':'slip','geroy_himoya':'hero_def'}
PROTECTION_LABELS = {'himoya':'🛡 Himoya','hujjat':'📁 Hujjat','qotildan_himoya':'⛑ Qotildan himoya','osishdan_himoya':'⚖ Ovozdan himoya','miltiq':'Miltiq','doridan_himoya':'💊 Doridan himoya','maska':'🎭 Maska','slip_himoya':'🪤 Slip','geroy_himoya':'Geroy himoyasi'}

@contextmanager
def bot_db():
    path = Path(BOT_DB).resolve(strict=True)
    con = sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=5)
    con.row_factory = sqlite3.Row
    try:
        con.execute('PRAGMA query_only=ON')
        yield con
    finally:
        con.close()

def bot_account(uid):
    with bot_db() as c:
        row=c.execute('SELECT * FROM users WHERE user_id=?',(uid,)).fetchone()
        if row is None: raise ApiError(409,'open_bot_start_first')
        account=dict(row)
        if account.get('banned'): raise ApiError(403,'banned')
        admin=c.execute('SELECT 1 FROM admins WHERE user_id=?',(uid,)).fetchone() is not None
        if uid not in ADMINS and not admin:
            setting=c.execute("SELECT v FROM bot_settings WHERE k='maintenance'").fetchone()
            if setting and setting[0]=='1': raise ApiError(503,'maintenance')
        return account,admin

def json_obj(value,default):
    try:
        data=json.loads(value or '')
        return data if isinstance(data,type(default)) else default
    except (ValueError,TypeError):
        return default

def shared_profile(c,r):
    result=profile(c,r)
    if not BOT_DB: return result
    row,staff=bot_account(r['id'])
    games=int(row.get('total_games') or 0); wins=int(row.get('wins') or 0)
    result['user'].update(full_name=row.get('full_name') or r['full_name'],username=row.get('username') or '')
    p=result['profile']
    p.update(dollar=int(row.get('dollar') or 0),diamond=int(row.get('olmos') or 0),games_count=games,wins=wins,losses=max(0,games-wins))
    owned=json_obj(row.get('protections'),{}); toggles=json_obj(row.get('toggles'),{})
    p.update({k:int(owned.get(v,0)) for k,v in PROTECTION_FIELDS.items()})
    result['protections']=[{'field':k,'label':PROTECTION_LABELS[k],'on':bool(toggles.get(v,True))} for k,v in PROTECTION_FIELDS.items() if v!='gun']
    result['has_geroy']=bool(row.get('has_hero'))
    result['vip']['active']=bool(row.get('is_vip'))
    result['is_admin']=result['is_support_admin']=bool(staff or r['id'] in ADMINS)
    result['global_stats']['total_users']=shared_count()
    result['data_source']='existing_mafia_bot'
    result['roles']=json.loads((ROOT/'backend/roles.json').read_text())
    with bot_db() as legacy:
        result['para']=partner_info(legacy,row)
        result['exchange_rates']={'sell':legacy_setting(legacy,'rate_o2d',1000),'buy':legacy_setting(legacy,'rate_d2o',1500)}
    
    return result

def shared_count():
    with bot_db() as c: return c.execute('SELECT COUNT(*) FROM users').fetchone()[0]

def shared_leaderboard(uid,category):
    fields={'wins':'wins','games_count':'total_games'}
    if category not in fields: raise ApiError(400,'invalid_category')
    field=fields[category]
    with bot_db() as c:
        rows=c.execute(f'SELECT user_id,full_name,{field} AS value FROM users WHERE COALESCE(banned,0)=0 ORDER BY {field} DESC,user_id ASC LIMIT 50').fetchall()
        return ok(leaderboard=[{'rank':i,'user_id':r['user_id'],'full_name':r['full_name'] or 'Player',category:r['value'] or 0,'is_me':r['user_id']==uid} for i,r in enumerate(rows,1)])

def shared_hero(uid):
    r,_=bot_account(uid)
    if not r.get('has_hero'):
        return ok(has_geroy=False,diamond_price=90,stars_price=None)
    level=int(r.get('hero_lvl') or 1)
    return ok(has_geroy=True,geroy={'name':r.get('hero_name') or 'Master','level':level,'patron':r.get('hero_charge',10),'himoya':r.get('hero_hp',30),'max_himoya':r.get('hero_max_hp',80),'ball':r.get('hero_pts',0),'next_level_ball':(level+1)*1000,'reload_price':1300,'shield_price':1200})


def legacy_setting(c,key,default):
    row=c.execute('SELECT v FROM bot_settings WHERE k=?',(key,)).fetchone()
    try: return int(row[0]) if row else default
    except (ValueError,TypeError): return default

def partner_info(c,row):
    pid=row.get('partner_id')
    if not pid: return None
    p=c.execute('SELECT user_id,full_name,username FROM users WHERE user_id=?',(pid,)).fetchone()
    return dict(p) if p else None

def legacy_read(route,uid,p,web):
    row,_=bot_account(uid)
    with bot_db() as c:
        if route=='premium_groups_top':
            sql="SELECT chat_id,title,bank_olmos AS balance,invite_link FROM group_settings WHERE bank_olmos>0 AND invite_link LIKE 'https://t.me/%'"
            params=[]
            if p.get('lang') in ('uz','ru','en'): sql+=' AND lang=?';params.append(p['lang'])
            rows=c.execute(sql+' ORDER BY bank_olmos DESC LIMIT 5',params).fetchall()
            groups=[]
            import re
            for g in rows:
                d=dict(g)
                if not re.fullmatch(r'https://t\.me/[A-Za-z0-9_+/=-]+',d['invite_link'] or ''): d['invite_link']=''
                groups.append(d)
            return ok(groups=groups)
        if route=='global_overview':
            totals=c.execute('SELECT COUNT(*) n,COALESCE(SUM(total_games),0) played FROM users').fetchone()
            days=c.execute('SELECT log_date,COUNT(*) n FROM score_logs GROUP BY log_date ORDER BY log_date DESC LIMIT 14').fetchall()
            top=shared_leaderboard(uid,'wins')['leaderboard'][:10]
            rank=c.execute('SELECT COUNT(*)+1 FROM users WHERE COALESCE(banned,0)=0 AND wins>?',(row.get('wins',0),)).fetchone()[0]
            return ok(total_players=totals['n'],player_game_entries=totals['played'],total_games=legacy_setting(c,'games_total',0),live_games=0,online=web.execute("SELECT COUNT(*) FROM users WHERE last_seen>=datetime('now','-5 minutes')").fetchone()[0],players_today=c.execute("SELECT COUNT(*) FROM users WHERE joined=date('now')").fetchone()[0],games_today=0,activity=[{'date':x['log_date'],'n':x['n']} for x in reversed(days)],recent=[],top=top,me={'rank':rank,'wins':row.get('wins',0),'games_count':row.get('total_games',0)},live_games_available=False)
        if route=='achievements':
            games=row.get('total_games',0) or 0;wins=row.get('wins',0) or 0
            tasks=[('🎮','Birinchi o‘yin',games,1),('🏆','Birinchi g‘alaba',wins,1),('🎭','10 ta o‘yin',games,10),('⭐','10 ta g‘alaba',wins,10),('🏅','100 ta o‘yin',games,100)]
            result=[dict(icon=i,name=n,cur=v,goal=g,pct=min(100,int(v*100/g)),unlocked=v>=g) for i,n,v,g in tasks]
            return ok(has_data=games>0,achievements=result,unlocked=sum(x['unlocked'] for x in result),total_ach=len(result),rivals=[])
        if route=='history':
            import re
            result=[]
            for item in json_obj(row.get('transactions'),[]):
                if not isinstance(item,str): continue
                m=re.search(r'([+-])\s*([\d,]+)\s*(💎|💵|\$)',item)
                if not m: continue
                result.append(dict(direction='in' if m[1]=='+' else 'out',amount=int(m[2].replace(',','')),type='diamond' if m[3]=='💎' else 'dollar',counterparty='Mafia bot',caption=item[:300],date=''))
            return ok(history=result)
    return None

app = FastAPI(title='TRECK MAFIYA', docs_url=None, redoc_url=None, openapi_url=None)

class ApiError(Exception):
    def __init__(self, status, error): self.status, self.error = status, error

@app.exception_handler(ApiError)
async def api_error(request, exc):
    return JSONResponse({'ok':False,'error':exc.error}, status_code=exc.status)

@contextmanager
def db():
    DB.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB, timeout=10)
    con.row_factory = sqlite3.Row
    try:
        con.execute('PRAGMA foreign_keys=ON')
        con.execute('PRAGMA busy_timeout=10000')
        with con: yield con
    finally: con.close()

@app.on_event('startup')
def initialize():
    if BOT_DB:
        if DB.resolve() == Path(BOT_DB).resolve(): raise RuntimeError('Web support DB must be separate from original bot DB')
        with bot_db() as c:
            c.execute('SELECT user_id,dollar,olmos,wins,total_games,protections,toggles FROM users LIMIT 1')
    with db() as c:
        c.execute('PRAGMA journal_mode=WAL')
        c.executescript((ROOT/'backend/schema.sql').read_text())

def authenticate(raw):
    if not TOKEN: raise ApiError(503,'bot_token_not_configured')
    if not isinstance(raw,str) or not raw or len(raw)>16384: raise ApiError(401,'invalid_init_data')
    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True)
        fields = dict(pairs)
        if len(fields)!=len(pairs): raise ValueError()
        given = fields.pop('hash')
        check = '\n'.join(f'{k}={v}' for k,v in sorted(fields.items()))
        key = hmac.new(b'WebAppData', TOKEN.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(hmac.new(key,check.encode(),hashlib.sha256).hexdigest(), given): raise ValueError()
        age = time.time()-int(fields['auth_date'])
        if not -30 <= age <= 86400: raise ValueError()
        u = json.loads(fields['user'])
        if type(u['id']) is not int or not 0<u['id']<2**53: raise ValueError()
        return u
    except (ValueError,KeyError,TypeError,AttributeError,OverflowError): raise ApiError(401,'invalid_init_data')

def ok(**values): return {'ok':True,**values}
def stamp(): return datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')
def clean(v,n=1000): return v.strip()[:n] if isinstance(v,str) else ''
def user_dict(r): return {'user_id':r['id'],'full_name':r['full_name'],'username':r['username']}
def count(c): return c.execute('SELECT COUNT(*) FROM users').fetchone()[0]
def get_user(c,uid):
    row=c.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone()
    if not row: raise ApiError(404,'user_not_found')
    return row

def target(c,p):
    try: uid=int(p.get('customer_user_id',p.get('user_id',0)))
    except (ValueError,TypeError): raise ApiError(400,'invalid_user_id')
    return get_user(c,uid)

def message(r):
    return {'id':r['id'],'text':r['text'],'date':r['created_at'],'image_url':'','is_from_admin':bool(r['from_admin']),'is_read':bool(r['is_read']),'admin_user_id':r['sender_id'] if r['from_admin'] else None,'admin_name':'TRECK MAFIYA Support'}

UI=json.loads((ROOT/'backend/ui.json').read_text())
def profile(c,r):
    uid=r['id']; admin=uid in ADMINS
    return ok(user=user_dict(r), lang=r['lang'], ui=UI, profile={'dollar':0,'diamond':0,'xp':0,'level':1,'games_count':0,'wins':0,'losses':0}, rank={'title':'TRECK MAFIYA'}, vip={'active':False,'days_left':0}, global_stats={'active_games':0,'total_users':count(c)}, roles=[],shop_items=[],active_role_shop=[],active_roles=[],owned_active_roles=[],protections=[],para=None,has_geroy=False,is_admin=admin,is_owner=admin,is_support_admin=admin,can_manage_groups=False, daily_claim={'claimed_today':True,'streak':0,'next_streak':1,'table':{}})

@app.get('/healthz')
def health():
    with db() as c: c.execute('SELECT 1 FROM users LIMIT 1')
    if BOT_DB: shared_count()
    return {'status':'ok','database':'sqlite','telegram_configured':bool(TOKEN),'bot_db_linked':bool(BOT_DB)}

@app.get(PREFIX+'/api/version')
def version(): return {'version':'treck-core-2'}

@app.post(PREFIX+'/api/{route:path}')
async def route_api(route:str,request:Request):
    if int(request.headers.get('content-length','0') or 0)>32768: raise ApiError(413,'request_too_large')
    raw=await request.body()
    if len(raw)>32768: raise ApiError(413,'request_too_large')
    try: p=json.loads(raw)
    except (ValueError,UnicodeDecodeError): raise ApiError(400,'invalid_json')
    if not isinstance(p,dict): raise ApiError(400,'invalid_json')
    u=authenticate(p.get('initData') or request.headers.get('X-Telegram-Init-Data',''))
    uid=u['id']; admin=uid in ADMINS
    if BOT_DB:
        _,staff=bot_account(uid)
        admin=admin or staff
    if route.startswith('admin') and not admin: raise ApiError(403,'forbidden')
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        name=' '.join(filter(None,[clean(u.get('first_name'),100),clean(u.get('last_name'),100)])) or 'Player'
        now=stamp()
        c.execute('INSERT INTO users(id,full_name,username,created_at,last_seen) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET full_name=excluded.full_name,username=excluded.username,last_seen=excluded.last_seen',(uid,name,clean(u.get('username'),64),now,now))
        r=get_user(c,uid)
        if route=='profile': return shared_profile(c,r)
        if route=='catalog_status':
            return ok(configured=False,items=[],reason='verified_inventory_not_connected')
        if route in ('free_ttt_state','free_ttt_new','free_ttt_move'):
            from .free_games import handle
            result=handle(c,uid,route,p)
            if not result['ok']: raise ApiError(409,result['error'])
            return result
        if BOT_DB and route in ('premium_groups_top','global_overview','achievements','history'):
            return legacy_read(route,uid,p,c)
        if route=='geroy_status' and BOT_DB: return shared_hero(uid)
        if route=='games_state' and BOT_DB:
            account,_=bot_account(uid)
            return ok(balance={'dollar':int(account.get('dollar') or 0),'diamond':int(account.get('olmos') or 0)},rounds={},duels=[],chests=[],limits={},guess={},single={},play_enabled=False)
        if route=='exchange_rates' and BOT_DB:
            with bot_db() as legacy:
                return ok(sell=legacy_setting(legacy,'rate_o2d',1000),buy=legacy_setting(legacy,'rate_d2o',1500),exchange_enabled=False)
        if route=='set_lang':
            # Only Uzbek labels extracted from the HTML are available.
            if p.get('lang')!='uz': raise ApiError(400,'language_not_available')
            return ok(lang='uz',ui=UI)
        if route=='global_overview': return ok(total_players=shared_count() if BOT_DB else count(c),online=c.execute("SELECT COUNT(*) FROM users WHERE last_seen>=datetime('now','-5 minutes')").fetchone()[0],live_games=0,total_games=0,players_today=c.execute("SELECT COUNT(*) FROM users WHERE created_at>=date('now')").fetchone()[0],games_today=0,activity=[],recent=[])
        if route=='tournament': return ok(info={'active':False,'title':'Turnirlar'},history=[],next_up=[],personal=None)
        if route=='holiday': return ok(active=[],upcoming=[])
        if route=='achievements': return ok(has_data=False,achievements=[],unlocked=0,total_ach=0)
        if route=='leaderboard': return shared_leaderboard(uid,p.get('category','wins')) if BOT_DB else ok(leaderboard=[])
        if route=='history': return ok(history=[])
        if route=='my_groups': return ok(groups=[])
        if route=='support_unread': return ok(unread=c.execute('SELECT COUNT(*) FROM support WHERE customer_id=? AND from_admin=1 AND is_read=0',(uid,)).fetchone()[0])
        if route=='support_history':
            c.execute('UPDATE support SET is_read=1 WHERE customer_id=? AND from_admin=1',(uid,))
            return ok(messages=[message(x) for x in c.execute('SELECT * FROM support WHERE customer_id=? ORDER BY id DESC LIMIT 100',(uid,)).fetchall()[::-1]])
        if route=='support_clear_chat':
            c.execute('DELETE FROM support WHERE customer_id=?',(uid,));return ok()
        if route in ('support_send','admin_support_reply'):
            dest=target(c,p)['id'] if admin and route=='admin_support_reply' else uid
            text=clean(p.get('text'))
            if p.get('image_url') or not text: raise ApiError(400,'text_only')
            if c.execute("SELECT COUNT(*) FROM support WHERE sender_id=? AND created_at>=datetime('now','-1 minute')",(uid,)).fetchone()[0]>=10: raise ApiError(429,'rate_limited')
            mid=c.execute('INSERT INTO support(customer_id,sender_id,from_admin,text,created_at) VALUES(?,?,?,?,?)',(dest,uid,int(route=='admin_support_reply'),text,now)).lastrowid
            return ok(message=message(c.execute('SELECT * FROM support WHERE id=?',(mid,)).fetchone()))
        if route=='admin_support_list':
            rows=c.execute('SELECT s.*,u.full_name,u.username, EXISTS(SELECT 1 FROM support x WHERE x.customer_id=s.customer_id AND x.from_admin=0 AND x.is_read=0) unread FROM support s JOIN users u ON u.id=s.customer_id WHERE s.id IN (SELECT MAX(id) FROM support GROUP BY customer_id) ORDER BY s.id DESC LIMIT 100')
            return ok(conversations=[dict(customer_user_id=x['customer_id'],full_name=x['full_name'],username=x['username'],unread=bool(x['unread']),last_text=x['text'],last_from_admin=bool(x['from_admin']),date=x['created_at']) for x in rows])
        if route=='admin_support_thread':
            dest=target(c,p); c.execute('UPDATE support SET is_read=1 WHERE customer_id=? AND from_admin=0',(dest['id'],))
            return ok(customer=user_dict(dest),messages=[message(x) for x in c.execute('SELECT * FROM support WHERE customer_id=? ORDER BY id DESC LIMIT 100',(dest['id'],)).fetchall()[::-1]])
        if route=='admin_support_delete_conversation':
            dest=target(c,p);c.execute('DELETE FROM support WHERE customer_id=?',(dest['id'],));return ok()
        if route=='admin_stats':
            n=shared_count() if BOT_DB else count(c); active={k:c.execute('SELECT COUNT(*) FROM users WHERE last_seen>=datetime(\'now\',?)',(f'-{days} days',)).fetchone()[0] for k,days in [('dau',1),('wau',7),('mau',30)]}
            new={f'new_activated_{k}':c.execute('SELECT COUNT(*) FROM users WHERE created_at>=datetime(\'now\',?)',(f'-{days} days',)).fetchone()[0] for k,days in [('today',1),('week',7),('month',30)]}
            return ok(stats={'activated_users':n,'total_users':n,**active,**{k+'_activated':v for k,v in active.items()},**new,'total_groups_active':0,'total_groups':0,'active_games':0,'total_games':0,'vip_count':0,'total_dollar':0,'total_diamond':0,'retention_d1': '—','retention_d7':'—','retention_d1_activated':'—','retention_d7_activated':'—'})
        raise ApiError(501,'feature_not_implemented')

@app.get('/')
def root(): return RedirectResponse(PREFIX+'/')
@app.get(PREFIX)
def slash(): return RedirectResponse(PREFIX+'/')
@app.get(PREFIX+'/')
def index(): return FileResponse(ROOT/'index.html',headers={'Cache-Control':'no-store'})
@app.get(PREFIX+'/avatar/{uid}')
def avatar(uid:int): return FileResponse(ROOT/'images/username.png')
for name in ('css','js','images'):
    app.mount(PREFIX+'/'+name,StaticFiles(directory=ROOT/name),name=name)
