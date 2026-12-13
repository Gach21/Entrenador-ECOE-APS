from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class SessionStore:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL,
                    variant_id TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    transcript TEXT NOT NULL,
                    diagnosis TEXT NOT NULL DEFAULT '',
                    management TEXT NOT NULL DEFAULT '',
                    feedback TEXT,
                    client_id TEXT NOT NULL DEFAULT '',
                    used_shared_api INTEGER NOT NULL DEFAULT 1,
                    ai_wait_ms INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            columns = {
                row["name"]
                for row in connection.execute("PRAGMA table_info(sessions)").fetchall()
            }
            if "client_id" not in columns:
                connection.execute(
                    "ALTER TABLE sessions ADD COLUMN client_id TEXT NOT NULL DEFAULT ''"
                )
            if "used_shared_api" not in columns:
                connection.execute(
                    "ALTER TABLE sessions ADD COLUMN used_shared_api INTEGER NOT NULL DEFAULT 1"
                )
            if "ai_wait_ms" not in columns:
                connection.execute(
                    "ALTER TABLE sessions ADD COLUMN ai_wait_ms INTEGER NOT NULL DEFAULT 0"
                )

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path, timeout=10)
        connection.row_factory = sqlite3.Row
        return connection

    def create(
        self,
        case_id: str,
        variant_id: str,
        mode: str,
        opening: str,
        *,
        client_id: str = "",
        used_shared_api: bool = True,
    ) -> dict[str, Any]:
        session_id = str(uuid.uuid4())
        started_at = utc_now()
        transcript = [{"speaker": "patient", "text": opening}]
        with self.lock, self._connect() as connection:
            connection.execute(
                """
                INSERT INTO sessions (id, case_id, variant_id, mode, started_at, transcript, client_id, used_shared_api)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    case_id,
                    variant_id,
                    mode,
                    started_at,
                    json.dumps(transcript, ensure_ascii=False),
                    client_id,
                    1 if used_shared_api else 0,
                ),
            )
        return self.get(session_id)

    def shared_used_today(self, client_id: str) -> int:
        today_prefix = datetime.now(timezone.utc).date().isoformat()
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT COUNT(*) AS total
                FROM sessions
                WHERE client_id = ? AND used_shared_api = 1 AND started_at LIKE ?
                """,
                (client_id, f"{today_prefix}%"),
            ).fetchone()
        return int(row["total"]) if row else 0

    def get(self, session_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            row = connection.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if row is None:
            raise KeyError("Sesión no encontrada")
        return self._decode(row)

    def append_exchange(
        self,
        session_id: str,
        student_text: str,
        patient_text: str,
        *,
        ai_wait_ms: int = 0,
    ) -> None:
        with self.lock:
            session = self.get(session_id)
            session["transcript"].extend([
                {"speaker": "student", "text": student_text},
                {"speaker": "patient", "text": patient_text},
            ])
            with self._connect() as connection:
                connection.execute(
                    "UPDATE sessions SET transcript = ?, ai_wait_ms = ai_wait_ms + ? WHERE id = ?",
                    (
                        json.dumps(session["transcript"], ensure_ascii=False),
                        max(0, int(ai_wait_ms)),
                        session_id,
                    ),
                )

    def finish(
        self,
        session_id: str,
        diagnosis: str,
        management: str,
        feedback: dict[str, Any],
    ) -> None:
        with self.lock, self._connect() as connection:
            connection.execute(
                """
                UPDATE sessions
                SET ended_at = ?, diagnosis = ?, management = ?, feedback = ?
                WHERE id = ?
                """,
                (utc_now(), diagnosis, management, json.dumps(feedback, ensure_ascii=False), session_id),
            )

    def recent(self, repository: Any, *, client_id: str = "", limit: int = 12) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM sessions WHERE client_id = ? ORDER BY started_at DESC LIMIT ?",
                (client_id, limit),
            ).fetchall()
        cases = {case["id"]: case for case in repository.list_cases()}
        result = []
        for row in rows:
            session = self._decode(row)
            case = cases.get(session["case_id"], {})
            result.append({
                "id": session["id"],
                "case_id": session["case_id"],
                "title": case.get("title", "Caso no disponible"),
                "topic": case.get("topic", ""),
                "mode": session["mode"],
                "started_at": session["started_at"],
                "ended_at": session["ended_at"],
                "score_percentage": (session["feedback"] or {}).get("score", {}).get("percentage"),
            })
        return result

    @staticmethod
    def _decode(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": row["id"],
            "case_id": row["case_id"],
            "variant_id": row["variant_id"],
            "mode": row["mode"],
            "started_at": row["started_at"],
            "ended_at": row["ended_at"],
            "transcript": json.loads(row["transcript"]),
            "diagnosis": row["diagnosis"],
            "management": row["management"],
            "feedback": json.loads(row["feedback"]) if row["feedback"] else None,
            "client_id": row["client_id"],
            "used_shared_api": bool(row["used_shared_api"]),
            "ai_wait_ms": int(row["ai_wait_ms"]),
        }

    def stats(self, repository: Any) -> dict[str, Any]:
        today_prefix = datetime.now(timezone.utc).date().isoformat()
        with self._connect() as connection:
            totals = connection.execute(
                """
                SELECT
                    COUNT(*) AS total_sessions,
                    SUM(CASE WHEN ended_at IS NOT NULL THEN 1 ELSE 0 END) AS finished_sessions,
                    COUNT(DISTINCT CASE WHEN client_id != '' THEN client_id END) AS unique_clients_total
                FROM sessions
                """
            ).fetchone()
            today = connection.execute(
                """
                SELECT
                    COUNT(*) AS sessions_today,
                    SUM(CASE WHEN used_shared_api = 1 THEN 1 ELSE 0 END) AS shared_today,
                    SUM(CASE WHEN used_shared_api = 0 THEN 1 ELSE 0 END) AS user_api_today,
                    SUM(CASE WHEN ended_at IS NOT NULL THEN 1 ELSE 0 END) AS finished_today,
                    COUNT(DISTINCT CASE WHEN client_id != '' THEN client_id END) AS unique_clients_today
                FROM sessions
                WHERE started_at LIKE ?
                """,
                (f"{today_prefix}%",),
            ).fetchone()
            top_rows = connection.execute(
                """
                SELECT case_id, COUNT(*) AS attempts
                FROM sessions
                GROUP BY case_id
                ORDER BY attempts DESC
                LIMIT 5
                """
            ).fetchall()

        cases = {case["id"]: case["title"] for case in repository.list_cases()}
        return {
            "date_utc": today_prefix,
            "unique_clients_today": int(today["unique_clients_today"] or 0),
            "unique_clients_total": int(totals["unique_clients_total"] or 0),
            "sessions_today": int(today["sessions_today"] or 0),
            "shared_today": int(today["shared_today"] or 0),
            "user_api_today": int(today["user_api_today"] or 0),
            "finished_today": int(today["finished_today"] or 0),
            "total_sessions": int(totals["total_sessions"] or 0),
            "finished_sessions": int(totals["finished_sessions"] or 0),
            "top_cases": [
                {
                    "case_id": row["case_id"],
                    "title": cases.get(row["case_id"], row["case_id"]),
                    "attempts": int(row["attempts"]),
                }
                for row in top_rows
            ],
        }
