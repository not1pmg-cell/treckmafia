import sqlite3, unittest
from backend.free_games import handle,outcome

class FreeGameTest(unittest.TestCase):
    def test_state_move_and_user_isolation(self):
        c=sqlite3.connect(':memory:')
        try:
            start=handle(c,1,'free_ttt_state',{})
            self.assertEqual(start['board'],['']*9)
            move=handle(c,1,'free_ttt_move',{'index':0,'revision':start['revision']})
            self.assertTrue(move['ok'])
            self.assertEqual(move['board'].count('X'),1)
            self.assertEqual(move['board'].count('O'),1)
            self.assertFalse(handle(c,1,'free_ttt_move',{'index':1,'revision':start['revision']})['ok'])
            self.assertEqual(handle(c,2,'free_ttt_state',{})['board'],['']*9)
            self.assertEqual(handle(c,1,'free_ttt_new',{})['board'],['']*9)
            self.assertEqual(outcome(['X','X','X','','','','','','']),'X')
        finally:c.close()
