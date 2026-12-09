"""Free tic-tac-toe. No stakes, paid currency or prizes."""
import json
import secrets

LINES=((0,1,2),(3,4,5),(6,7,8),(0,3,6),(1,4,7),(2,5,8),(0,4,8),(2,4,6))
def outcome(board):
    for a,b,c in LINES:
        if board[a] and board[a]==board[b]==board[c]:
            return board[a]
    return 'draw' if all(board) else 'playing'

def choose(board):
    free=[i for i,x in enumerate(board) if not x]
    for mark in ('O','X'):
        for i in free:
            trial=board[:];trial[i]=mark
            if outcome(trial)==mark:return i
    return 4 if 4 in free else secrets.choice(free)

def handle(c,uid,route,p):
    c.execute('CREATE TABLE IF NOT EXISTS free_ttt(user_id INTEGER PRIMARY KEY, board TEXT NOT NULL, revision INTEGER NOT NULL)')
    row=c.execute('SELECT board,revision FROM free_ttt WHERE user_id=?',(uid,)).fetchone()
    board=json.loads(row[0]) if row else ['']*9
    revision=row[1] if row else 0
    if route=='free_ttt_new':
        board=['']*9
        revision+=1
    elif route=='free_ttt_move':
        index=p.get('index')
        if type(index) is not int or not 0<=index<=8:return {'ok':False,'error':'invalid_move'}
        if type(p.get('revision')) is not int or p['revision']!=revision:return {'ok':False,'error':'stale_game'}
        if outcome(board)!='playing' or board[index]:return {'ok':False,'error':'invalid_move'}
        board[index]='X'
        if outcome(board)=='playing':board[choose(board)]='O'
        revision+=1
    c.execute('INSERT INTO free_ttt(user_id,board,revision) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET board=excluded.board,revision=excluded.revision',(uid,json.dumps(board),revision))
    return {'ok':True,'board':board,'revision':revision,'outcome':outcome(board)}
