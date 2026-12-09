CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, full_name TEXT NOT NULL, username TEXT NOT NULL DEFAULT '',
 lang TEXT NOT NULL DEFAULT 'uz', created_at TEXT NOT NULL, last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS support (
 id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL REFERENCES users(id),
 sender_id INTEGER NOT NULL REFERENCES users(id), from_admin INTEGER NOT NULL CHECK(from_admin IN (0,1)),
 text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 1000), created_at TEXT NOT NULL,
 is_read INTEGER NOT NULL DEFAULT 0 CHECK(is_read IN (0,1))
);
CREATE INDEX IF NOT EXISTS idx_support_customer ON support(customer_id,id);
CREATE INDEX IF NOT EXISTS idx_users_seen ON users(last_seen);
