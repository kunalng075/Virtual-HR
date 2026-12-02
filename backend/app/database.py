import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from .config import get_settings

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('employer', 'virtual_hr')),
    job_title TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used_at TEXT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    assigned_to_id INTEGER NOT NULL,
    created_by_id INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Completed')),
    progress_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (assigned_to_id) REFERENCES users (id),
    FOREIGN KEY (created_by_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    contact_details TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_id INTEGER NOT NULL,
    scheduled_by_id INTEGER NOT NULL,
    task_id INTEGER NULL,
    interview_date TEXT NOT NULL,
    interview_time TEXT NOT NULL,
    interview_mode TEXT NOT NULL CHECK (interview_mode IN ('Voice', 'Video', 'Chat')),
    status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled')),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (candidate_id) REFERENCES candidates (id),
    FOREIGN KEY (scheduled_by_id) REFERENCES users (id),
    FOREIGN KEY (task_id) REFERENCES tasks (id)
);

CREATE TABLE IF NOT EXISTS interview_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    interview_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    sender_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (interview_id) REFERENCES interviews (id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users (id)
);
"""


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_connection() -> sqlite3.Connection:
    db_path = Path(get_settings().database_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=10.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
    except sqlite3.OperationalError:
        pass
    return conn


def get_db() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, ddl: str) -> None:
    cols = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def _ensure_initial_user(conn: sqlite3.Connection, email: str, password: str, name: str, role: str, job_title: str, now: str) -> None:
    from .security import hash_password

    existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
    if existing:
        return

    conn.execute(
        "INSERT INTO users (email, password_hash, name, role, job_title, phone, created_at) VALUES (?, ?, ?, ?, ?, '', ?)",
        (email, hash_password(password), name, role, job_title, now),
    )


def init_db() -> None:
    settings = get_settings()
    now = utc_now_iso()

    conn = get_connection()
    try:
        conn.executescript(SCHEMA_SQL)
        _ensure_column(conn, "users", "job_title", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "phone", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "tasks", "progress_note", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "candidates", "notes", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "interviews", "status", "TEXT NOT NULL DEFAULT 'Scheduled'")
        _ensure_column(conn, "interviews", "notes", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "interviews", "updated_at", f"TEXT NOT NULL DEFAULT '{now}'")

        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if user_count == 0:
            _ensure_initial_user(
                conn,
                settings.default_employer_email,
                settings.default_employer_password,
                settings.default_employer_name,
                "employer",
                "Hiring Lead",
                now,
            )
            _ensure_initial_user(
                conn,
                settings.default_hr_email,
                settings.default_hr_password,
                settings.default_hr_name,
                "virtual_hr",
                "HR Coordinator",
                now,
            )

        conn.commit()
    finally:
        conn.close()
