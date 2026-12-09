import ast,re,sys
from pathlib import Path
src,dst=map(Path,sys.argv[1:]); s=src.read_text()
if 'def cabinet_button(' not in s:
    if 'import os\n' not in s: s=s.replace('import logging\n','import logging\nimport os\n',1)
    if '    WebAppInfo,\n' not in s: s=s.replace('    PreCheckoutQuery,\n','    PreCheckoutQuery,\n    WebAppInfo,\n',1)
    s,n=re.subn(r'^BOT_TOKEN\s*=.*$', 'BOT_TOKEN = os.environ["BOT_TOKEN"]',s,count=1,flags=re.M); assert n==1
    s,n=re.subn(r'^DB_PATH\s*=.*$', 'DB_PATH = os.environ.get("MAFIA_DB_PATH", "sherif_mafia.db")\nMINI_APP_URL = os.environ.get("MINI_APP_URL", "").strip()',s,count=1,flags=re.M); assert n==1
    s,n=re.subn(r'^OWNER_ID\s*=.*$', 'OWNER_ID = int(os.environ["OWNER_ID"])',s,count=1,flags=re.M); assert n==1
    s,n=re.subn(r'^OWNER_USER\s*=.*$', 'OWNER_USER = os.environ["OWNER_USER"]',s,count=1,flags=re.M); assert n==1
    old='def profile_kb() -> InlineKeyboardMarkup:'
    assert old in s
    s=s.replace(old,'''def cabinet_button(private: bool, fallback: str = "back_profile") -> InlineKeyboardButton:
    if private and MINI_APP_URL.startswith("https://"):
        return InlineKeyboardButton(text="🌐 Shaxsiy kabinet", web_app=WebAppInfo(url=MINI_APP_URL))
    return btn("🌐 Shaxsiy kabinet", callback_data=fallback, style="primary", icon_key="b_cabinet")


def profile_kb(private: bool = False) -> InlineKeyboardMarkup:''',1)
    for cb,new in [('cabinet_stats','cabinet_button(private, "cabinet_stats")'),('back_profile','cabinet_button(True)')]:
        old=f'btn("🌐 Shaxsiy kabinet", callback_data="{cb}", style="primary", icon_key="b_cabinet")'; assert old in s; s=s.replace(old,new,1)
    s=s.replace('reply_markup=profile_kb())','reply_markup=profile_kb(message.chat.type == "private"))',1)
    s=s.replace('reply_markup=profile_kb())','reply_markup=profile_kb(call.message.chat.type == "private"))',1)
# Fix known callback typo if present in previous GitHub variant.
s=s.replace('await call.message.edit_text(await render_profile(call.from_user.id, call.from_user.full_name), reply_markup=profile_kb(message.chat.type == "private"))','await call.message.edit_text(await render_profile(call.from_user.id, call.from_user.full_name), reply_markup=profile_kb(call.message.chat.type == "private"))')
assert 'WebAppInfo' in s and '[cabinet_button(True)]' in s and 'MINI_APP_URL' in s
ast.parse(s); dst.write_text(s)
