import os
import sqlite3
from contextlib import contextmanager
from typing import List, Dict, Optional

APP_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(APP_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "scale.db")

os.makedirs(DATA_DIR, exist_ok=True)

@contextmanager
def connect():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    try:
        yield con
        con.commit()
    finally:
        con.close()

def init_db():
    with connect() as con:
        cur = con.cursor()
        # Master data formula
        cur.execute("""
        CREATE TABLE IF NOT EXISTS formulas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nama TEXT NOT NULL UNIQUE COLLATE NOCASE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        """)

        # Master data bahan
        cur.execute("""
        CREATE TABLE IF NOT EXISTS bahan (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nama TEXT NOT NULL UNIQUE COLLATE NOCASE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        """)

def save_formula_name(nama: str) -> int:
    if not nama.strip():
        raise ValueError("Nama formula wajib diisi")
    with connect() as con:
        cur = con.cursor()
        cur.execute("INSERT INTO formulas (nama) VALUES (?)", (nama.strip(),))
        return cur.lastrowid
    
def save_bahan_name(nama: str) -> int:
    if not nama.strip():
        raise ValueError("Nama bahan wajib diisi")
    with connect() as con:
        cur = con.cursor()
        cur.execute("INSERT INTO bahan (nama) VALUES (?)", (nama.strip(),))
        return cur.lastrowid
    
def get_formula_by_id(fid: int):
    with connect() as con:
        cur = con.cursor()
        cur.execute("SELECT id, nama, created_at FROM formulas WHERE id = ?", (fid,))
        row = cur.fetchone()
        if not row:
            return None
        data = dict(row)
        cur.execute("""
            SELECT nama, berat_mg, persen
            FROM formula_items
            WHERE formula_id = ?
            ORDER BY id ASC
        """, (fid,))
        data["bahan"] = [dict(r) for r in cur.fetchall()]
        return data
    
def save_weigh_session(formula_id: int, steps: List[Dict], started_at: str = None, ended_at: str = None) -> int:
    total_target = sum(float(s.get("target_mg", 0) or 0) for s in steps)
    total_actual = sum(float(s.get("actual_mg", 0) or 0) for s in steps)
    if total_target <= 0 or total_actual < 0:
        raise ValueError("Data steps tidak valid")

    with connect() as con:
        cur = con.cursor()
        cur.execute("""
            INSERT INTO weigh_sessions (formula_id, started_at, ended_at, total_target_mg, total_actual_mg, status)
            VALUES (?, ?, ?, ?, ?, 'done')
        """, (int(formula_id), started_at, ended_at, total_target, total_actual))
        sid = cur.lastrowid

        for i, s in enumerate(steps, start=1):
            cur.execute("""
                INSERT INTO weigh_steps (session_id, step_index, ingredient, target_mg, actual_mg, completed_at)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (
                sid,
                int(s.get("step_index", i)),
                (s.get("ingredient") or "").strip(),
                float(s.get("target_mg") or 0),
                float(s.get("actual_mg") or 0),
                s.get("completed_at")
            ))
        return sid
    
# ====== WEIGH HISTORY ======

def list_weigh_sessions(search: Optional[str] = None, limit: int = 50, offset: int = 0):
    with connect() as con:
        cur = con.cursor()
        if search:
            cur.execute("""
                SELECT ws.id, ws.formula_id, f.nama AS formula_nama,
                       ws.started_at, ws.ended_at,
                       ws.total_target_mg, ws.total_actual_mg, ws.status,
                       ws.created_at
                FROM weigh_sessions ws
                JOIN formulas f ON f.id = ws.formula_id
                WHERE LOWER(f.nama) LIKE LOWER(?)
                ORDER BY ws.id DESC
                LIMIT ? OFFSET ?
            """, (f"%{search}%", int(limit), int(offset)))
        else:
            cur.execute("""
                SELECT ws.id, ws.formula_id, f.nama AS formula_nama,
                       ws.started_at, ws.ended_at,
                       ws.total_target_mg, ws.total_actual_mg, ws.status,
                       ws.created_at
                FROM weigh_sessions ws
                JOIN formulas f ON f.id = ws.formula_id
                ORDER BY ws.id DESC
                LIMIT ? OFFSET ?
            """, (int(limit), int(offset)))
        return [dict(r) for r in cur.fetchall()]

def get_weigh_session(session_id: int):
    with connect() as con:
        cur = con.cursor()
        cur.execute("""
            SELECT ws.id, ws.formula_id, f.nama AS formula_nama,
                   ws.started_at, ws.ended_at,
                   ws.total_target_mg, ws.total_actual_mg, ws.status,
                   ws.created_at
            FROM weigh_sessions ws
            JOIN formulas f ON f.id = ws.formula_id
            WHERE ws.id = ?
        """, (int(session_id),))
        head = cur.fetchone()
        if not head:
            return None
        head = dict(head)
        cur.execute("""
            SELECT step_index, ingredient, target_mg, actual_mg, completed_at
            FROM weigh_steps
            WHERE session_id = ?
            ORDER BY step_index ASC
        """, (int(session_id),))
        head["steps"] = [dict(r) for r in cur.fetchall()]
        return head
