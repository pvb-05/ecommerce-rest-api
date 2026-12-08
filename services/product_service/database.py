import os
import sqlite3 as sqlite

DB_NAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), "products.db")


def connect():
    conn = sqlite.connect(DB_NAME)
    conn.row_factory = sqlite.Row
    return conn


def init():
    conn = connect()
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            price REAL NOT NULL CHECK(price >= 0),
            stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
            image_url TEXT,
            description TEXT
        )
    """)
    conn.commit()
    conn.close()
