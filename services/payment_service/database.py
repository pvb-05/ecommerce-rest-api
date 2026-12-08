import os
import sqlite3 as sqlite

DB_NAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), "payments.db")


def connect():
    conn = sqlite.connect(DB_NAME)
    conn.row_factory = sqlite.Row
    return conn


def init():
    conn = connect()
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS payments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            user_id TEXT NOT NULL,
            amount REAL NOT NULL,
            method TEXT NOT NULL,
            status TEXT NOT NULL,
            transaction_code TEXT,
            checkout_url TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    existing_cols = {
        row["name"] for row in cursor.execute("PRAGMA table_info(payments)").fetchall()
    }
    if "checkout_url" not in existing_cols:
        cursor.execute("ALTER TABLE payments ADD COLUMN checkout_url TEXT")

    try:
        cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id)")
    except sqlite.IntegrityError:
        pass

    conn.commit()
    conn.close()
