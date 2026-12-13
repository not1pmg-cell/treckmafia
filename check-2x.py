"""Shows why the news channel 2x does not work.   sudo python3 check-2x.py [user_id]"""
import json, re, sqlite3, subprocess, sys, urllib.parse, urllib.request
BOT_DIR = '/home/ubuntu/mafiabot'
token = ''
try:
    pid = subprocess.run(['systemctl', 'show', '-p', 'MainPID', '--value', 'mafiabot.service'], capture_output=True, text=True).stdout.strip()
    env = open(f'/proc/{pid}/environ', 'rb').read().decode(errors='ignore').split('\0')
    token = next((e.split('=', 1)[1] for e in env if e.startswith('BOT_TOKEN=')), '')
except Exception:
    pass
if not token:
    m = re.search(r'BOT_TOKEN\s*=\s*["\']([0-9]+:[\w-]+)["\']', open(f'{BOT_DIR}/mafia.py').read())
    token = m.group(1) if m else ''
if not token:
    sys.exit('Bot tokeni topilmadi.')


def api(method, **p):
    try:
        with urllib.request.urlopen(f'https://api.telegram.org/bot{token}/{method}?' + urllib.parse.urlencode(p), timeout=10) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return json.load(e)


ch = sqlite3.connect(f'{BOT_DIR}/sherif_mafia.db').execute("SELECT v FROM bot_settings WHERE k='news_channel'").fetchone()
ch = ch[0] if ch else ''
me = api('getMe')['result']
print('Bot:', '@' + me['username'], '| Kanal:', ch or '(yo‘q)')
r = api('getChatMember', chat_id=ch, user_id=me['id'])
if not r.get('ok'):
    print('❌ Kanalni tekshirib bo‘lmadi:', r.get('description'))
    print('   → Botni kanalga ADMIN qilib qo‘shing.')
else:
    st = r['result']['status']
    print('Botning kanaldagi holati:', st, '✅' if st == 'administrator' else '❌ admin emas — botni kanalga admin qiling')
if len(sys.argv) > 1:
    r = api('getChatMember', chat_id=ch, user_id=sys.argv[1])
    print(f'Foydalanuvchi {sys.argv[1]}:', r['result']['status'] if r.get('ok') else '❌ ' + r.get('description', ''))
