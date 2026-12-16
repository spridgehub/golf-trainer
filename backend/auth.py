"""SQLite-backed individual golfer accounts, salted scrypt auth, and per-user session storage."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
import time
from pathlib import Path
from typing import Any


SESSION_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days
AVATAR_COLORS = ["#19d68c", "#f4c430", "#3fd4ff", "#b8ff42", "#ff8a5b"]


class AuthStore:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT UNIQUE NOT NULL,
                    display_name TEXT NOT NULL,
                    password_salt TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    height_inches REAL NOT NULL DEFAULT 70.0,
                    handedness TEXT NOT NULL DEFAULT 'right',
                    camera_view TEXT NOT NULL DEFAULT 'auto',
                    gender TEXT NOT NULL DEFAULT 'male',
                    handicap TEXT NOT NULL DEFAULT '',
                    avatar_color TEXT NOT NULL DEFAULT '#19d68c',
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS auth_tokens (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    expires_at REAL NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS swing_sessions (
                    job_id TEXT PRIMARY KEY,
                    user_id INTEGER,
                    title TEXT NOT NULL,
                    total_swings INTEGER NOT NULL DEFAULT 1,
                    good_count INTEGER NOT NULL DEFAULT 0,
                    okay_count INTEGER NOT NULL DEFAULT 0,
                    poor_count INTEGER NOT NULL DEFAULT 0,
                    avg_score REAL NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
                );
                """
            )
            # Lightweight migration for existing databases without gender column
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
            if "gender" not in cols:
                conn.execute("ALTER TABLE users ADD COLUMN gender TEXT NOT NULL DEFAULT 'male'")

    @staticmethod
    def _hash_password(password: str, salt_hex: str) -> str:
        dk = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=2**14,
            r=8,
            p=1,
            dklen=32,
        )
        return dk.hex()

    @staticmethod
    def _clean_user(row: sqlite3.Row, stats: dict[str, Any] | None = None) -> dict[str, Any]:
        keys = row.keys()
        return {
            "id": row["id"],
            "username": row["username"],
            "display_name": row["display_name"],
            "height_inches": row["height_inches"],
            "handedness": row["handedness"],
            "camera_view": row["camera_view"],
            "gender": row["gender"] if "gender" in keys else "male",
            "handicap": row["handicap"],
            "avatar_color": row["avatar_color"],
            "created_at": row["created_at"],
            "stats": stats or {"sessions": 0, "swings": 0, "avg_score": 0},
        }

    def get_user_stats(self, user_id: int) -> dict[str, Any]:
        with self._conn() as conn:
            row = conn.execute(
                """
                SELECT COUNT(*) AS sessions,
                       COALESCE(SUM(total_swings), 0) AS swings,
                       COALESCE(AVG(avg_score), 0) AS avg_score
                FROM swing_sessions
                WHERE user_id = ?
                """,
                (user_id,),
            ).fetchone()
            return {
                "sessions": int(row["sessions"] or 0),
                "swings": int(row["swings"] or 0),
                "avg_score": round(float(row["avg_score"] or 0), 1),
            }

    def register(
        self,
        username: str,
        password: str,
        display_name: str = "",
        height_inches: float = 70.0,
        handedness: str = "right",
        camera_view: str = "auto",
        gender: str = "male",
        handicap: str = "",
    ) -> tuple[dict[str, Any], str]:
        uname = username.strip().lower()
        if len(uname) < 2 or len(uname) > 32 or not all(c.isalnum() or c in "._-" for c in uname):
            raise ValueError("Username must be 2–32 characters (letters, numbers, ., _, -).")
        if len(password) < 4:
            raise ValueError("Password must be at least 4 characters.")

        dname = display_name.strip() or username.strip()
        norm_gender = "female" if str(gender).lower() == "female" else "male"
        salt = secrets.token_hex(16)
        pw_hash = self._hash_password(password, salt)
        color = AVATAR_COLORS[abs(hash(uname)) % len(AVATAR_COLORS)]
        now = time.time()

        with self._conn() as conn:
            existing = conn.execute("SELECT id FROM users WHERE username = ?", (uname,)).fetchone()
            if existing:
                raise ValueError("That username is already taken.")
            cur = conn.execute(
                """
                INSERT INTO users
                    (username, display_name, password_salt, password_hash, height_inches, handedness, camera_view, gender, handicap, avatar_color, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (uname, dname, salt, pw_hash, float(height_inches), handedness, camera_view, norm_gender, handicap.strip(), color, now),
            )
            user_id = int(cur.lastrowid)
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()

        token = self._create_token(user_id)
        return self._clean_user(row, self.get_user_stats(user_id)), token

    def login(self, username: str, password: str) -> tuple[dict[str, Any], str]:
        uname = username.strip().lower()
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM users WHERE username = ?", (uname,)).fetchone()
            if not row:
                raise ValueError("Invalid username or password.")
            expected = self._hash_password(password, row["password_salt"])
            if not hmac.compare_digest(expected, row["password_hash"]):
                raise ValueError("Invalid username or password.")
            user_id = int(row["id"])

        token = self._create_token(user_id)
        return self._clean_user(row, self.get_user_stats(user_id)), token

    def _create_token(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        exp = time.time() + SESSION_TTL_SECONDS
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO auth_tokens (token, user_id, expires_at) VALUES (?, ?, ?)",
                (token, user_id, exp),
            )
        return token

    def get_user_by_token(self, token: str | None) -> dict[str, Any] | None:
        if not token:
            return None
        now = time.time()
        with self._conn() as conn:
            row = conn.execute(
                """
                SELECT u.* FROM auth_tokens t
                JOIN users u ON u.id = t.user_id
                WHERE t.token = ? AND t.expires_at > ?
                """,
                (token, now),
            ).fetchone()
            if not row:
                return None
            return self._clean_user(row, self.get_user_stats(int(row["id"])))

    def logout(self, token: str | None) -> None:
        if not token:
            return
        with self._conn() as conn:
            conn.execute("DELETE FROM auth_tokens WHERE token = ?", (token,))

    def update_profile(
        self,
        user_id: int,
        display_name: str | None = None,
        height_inches: float | None = None,
        handedness: str | None = None,
        camera_view: str | None = None,
        gender: str | None = None,
        handicap: str | None = None,
    ) -> dict[str, Any]:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                raise ValueError("User not found.")
            new_name = (display_name.strip() if display_name is not None else row["display_name"]) or row["username"]
            new_h = float(height_inches) if height_inches is not None else row["height_inches"]
            new_hand = handedness if handedness in ("right", "left") else row["handedness"]
            new_cam = camera_view if camera_view in ("auto", "dtl", "face_on") else row["camera_view"]
            new_gender = gender if gender in ("male", "female") else row["gender"]
            new_hcp = handicap.strip() if handicap is not None else row["handicap"]
            conn.execute(
                """
                UPDATE users
                SET display_name = ?, height_inches = ?, handedness = ?, camera_view = ?, gender = ?, handicap = ?
                WHERE id = ?
                """,
                (new_name, new_h, new_hand, new_cam, new_gender, new_hcp, user_id),
            )
            updated = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return self._clean_user(updated, self.get_user_stats(user_id))

    def record_swing_session(
        self,
        job_id: str,
        user_id: int | None,
        title: str,
        analysis: dict[str, Any],
    ) -> None:
        sess = analysis.get("session", {})
        counts = sess.get("counts", {})
        swings = analysis.get("swings", [])
        avg_score = (
            sum(s["evaluation"]["score"] for s in swings) / len(swings)
            if swings
            else 0.0
        )
        with self._conn() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO swing_sessions
                    (job_id, user_id, title, total_swings, good_count, okay_count, poor_count, avg_score, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    job_id,
                    user_id,
                    title,
                    int(sess.get("total_swings", len(swings) or 1)),
                    int(counts.get("Good", 0)),
                    int(counts.get("Okay", 0)),
                    int(counts.get("Poor", 0)),
                    round(float(avg_score), 1),
                    float(analysis.get("created_at", time.time())),
                ),
            )

    def list_sessions_for_user(self, user_id: int | None, limit: int = 25) -> list[dict[str, Any]]:
        with self._conn() as conn:
            if user_id is None:
                rows = conn.execute(
                    "SELECT * FROM swing_sessions WHERE user_id IS NULL ORDER BY created_at DESC LIMIT ?",
                    (limit,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM swing_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
                    (user_id, limit),
                ).fetchall()
        out = []
        for r in rows:
            total = max(int(r["total_swings"]), 1)
            out.append(
                {
                    "job_id": r["job_id"],
                    "user_id": r["user_id"],
                    "title": r["title"],
                    "created_at": r["created_at"],
                    "total_swings": int(r["total_swings"]),
                    "avg_score": float(r["avg_score"]),
                    "good_pct": round(100.0 * int(r["good_count"]) / total, 1),
                    "counts": {
                        "Good": int(r["good_count"]),
                        "Okay": int(r["okay_count"]),
                        "Poor": int(r["poor_count"]),
                    },
                }
            )
        return out

    def get_session_owner(self, job_id: str) -> int | None:
        with self._conn() as conn:
            row = conn.execute("SELECT user_id FROM swing_sessions WHERE job_id = ?", (job_id,)).fetchone()
            return row["user_id"] if row else None
