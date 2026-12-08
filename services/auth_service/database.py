import os
import sqlite3 as sqlite
from werkzeug.security import generate_password_hash

DB_NAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), "users.db")


def connect():
    conn = sqlite.connect(DB_NAME)
    conn.row_factory = sqlite.Row
    return conn


def init():
    conn = connect()
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'CUSTOMER',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    if not cursor.execute("SELECT id FROM users WHERE email = 'admin@shop.com'").fetchone():
        cursor.execute(
            "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)",
            ("Quản trị viên", "admin@shop.com", generate_password_hash("123456"), "ADMIN")
        )
    conn.commit()
    conn.close()
