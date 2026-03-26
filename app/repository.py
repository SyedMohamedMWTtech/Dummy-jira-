from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any

from .database import open_connection
from .workflow import LEGACY_STATUS_MAP, STATUS_CLOSED, STATUS_RESOLVED, is_done_status, normalize_status


class WorkflowRepository:
    def __init__(self, db_path: Path):
        self.db_path = db_path

    def project_exists(self, project_id: int) -> bool:
        with open_connection(self.db_path) as connection:
            row = connection.execute(
                "SELECT 1 FROM projects WHERE id = ?",
                (project_id,),
            ).fetchone()
        return row is not None

    def member_exists(self, member_id: int) -> bool:
        with open_connection(self.db_path) as connection:
            row = connection.execute(
                "SELECT 1 FROM members WHERE id = ?",
                (member_id,),
            ).fetchone()
        return row is not None

    def normalize_legacy_statuses(self) -> None:
        with open_connection(self.db_path) as connection:
            for legacy_status, next_status in LEGACY_STATUS_MAP.items():
                connection.execute(
                    "UPDATE issues SET status = ? WHERE status = ?",
                    (next_status, legacy_status),
                )

    def list_projects(self) -> list[dict[str, Any]]:
        with open_connection(self.db_path) as connection:
            rows = connection.execute(
                """
                SELECT
                    projects.*,
                    COUNT(issues.id) AS issue_count,
                    SUM(CASE WHEN issues.status NOT IN (?, ?) THEN 1 ELSE 0 END) AS open_count
                FROM projects
                LEFT JOIN issues ON issues.project_id = projects.id
                GROUP BY projects.id
                ORDER BY projects.name
                """,
                (STATUS_RESOLVED, STATUS_CLOSED),
            ).fetchall()
        return [dict(row) for row in rows]

    def list_members(self) -> list[dict[str, Any]]:
        with open_connection(self.db_path) as connection:
            rows = connection.execute(
                """
                SELECT members.*, COUNT(issues.id) AS assigned_count
                FROM members
                LEFT JOIN issues ON issues.assignee_id = members.id
                GROUP BY members.id
                ORDER BY members.full_name
                """
            ).fetchall()
        return [dict(row) for row in rows]

    def list_issues(self, filters: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        filters = filters or {}
        where_clauses = []
        params: list[Any] = []

        if filters.get("project_id"):
            where_clauses.append("issues.project_id = ?")
            params.append(filters["project_id"])
        if filters.get("assignee_id"):
            where_clauses.append("issues.assignee_id = ?")
            params.append(filters["assignee_id"])
        if filters.get("priority"):
            where_clauses.append("issues.priority = ?")
            params.append(filters["priority"])
        if filters.get("status"):
            where_clauses.append("issues.status = ?")
            params.append(filters["status"])
        if filters.get("query"):
            where_clauses.append("(issues.title LIKE ? OR issues.description LIKE ? OR projects.name LIKE ?)")
            needle = f"%{filters['query']}%"
            params.extend([needle, needle, needle])

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        with open_connection(self.db_path) as connection:
            rows = connection.execute(
                f"""
                SELECT
                    issues.*,
                    projects.project_key,
                    projects.name AS project_name,
                    projects.accent_color AS project_color,
                    assignee.full_name AS assignee_name,
                    assignee.avatar_color AS assignee_color,
                    reporter.full_name AS reporter_name,
                    (
                        SELECT COUNT(*)
                        FROM comments
                        WHERE comments.issue_id = issues.id
                    ) AS comment_count
                FROM issues
                JOIN projects ON projects.id = issues.project_id
                LEFT JOIN members AS assignee ON assignee.id = issues.assignee_id
                JOIN members AS reporter ON reporter.id = issues.reporter_id
                {where_sql}
                ORDER BY issues.updated_at DESC, issues.id DESC
                """,
                params,
            ).fetchall()
        return [self._serialize_issue_row(row) for row in rows]

    def get_issue(self, issue_id: int) -> dict[str, Any] | None:
        with open_connection(self.db_path) as connection:
            row = connection.execute(
                """
                SELECT
                    issues.*,
                    projects.project_key,
                    projects.name AS project_name,
                    projects.accent_color AS project_color,
                    assignee.full_name AS assignee_name,
                    assignee.avatar_color AS assignee_color,
                    reporter.full_name AS reporter_name
                FROM issues
                JOIN projects ON projects.id = issues.project_id
                LEFT JOIN members AS assignee ON assignee.id = issues.assignee_id
                JOIN members AS reporter ON reporter.id = issues.reporter_id
                WHERE issues.id = ?
                """,
                (issue_id,),
            ).fetchone()
            if row is None:
                return None
            comments = connection.execute(
                """
                SELECT
                    comments.id,
                    comments.body,
                    comments.created_at,
                    members.full_name AS author_name,
                    members.avatar_color AS author_color
                FROM comments
                JOIN members ON members.id = comments.author_id
                WHERE comments.issue_id = ?
                ORDER BY comments.created_at DESC
                """,
                (issue_id,),
            ).fetchall()

        issue = self._serialize_issue_row(row)
        issue["comments"] = [dict(comment) for comment in comments]
        return issue

    def create_issue(self, payload: dict[str, Any]) -> dict[str, Any]:
        with open_connection(self.db_path) as connection:
            sequence_no = connection.execute(
                "SELECT COALESCE(MAX(sequence_no), 0) + 1 FROM issues WHERE project_id = ?",
                (payload["project_id"],),
            ).fetchone()[0]
            cursor = connection.execute(
                """
                INSERT INTO issues(
                    project_id,
                    sequence_no,
                    title,
                    description,
                    status,
                    priority,
                    issue_type,
                    story_points,
                    assignee_id,
                    reporter_id,
                    blocked,
                    due_date,
                    created_at,
                    updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["project_id"],
                    sequence_no,
                    payload["title"],
                    payload["description"],
                    payload["status"],
                    payload["priority"],
                    payload["issue_type"],
                    payload["story_points"],
                    payload["assignee_id"],
                    payload["reporter_id"],
                    payload["blocked"],
                    payload["due_date"],
                    payload["created_at"],
                    payload["updated_at"],
                ),
            )
            issue_id = cursor.lastrowid
        return self.get_issue(issue_id)

    def update_issue(self, issue_id: int, fields: dict[str, Any]) -> dict[str, Any] | None:
        assignments = ", ".join(f"{field} = ?" for field in fields)
        params = list(fields.values()) + [issue_id]
        with open_connection(self.db_path) as connection:
            cursor = connection.execute(
                f"UPDATE issues SET {assignments} WHERE id = ?",
                params,
            )
            if cursor.rowcount == 0:
                return None
        return self.get_issue(issue_id)

    def add_comment(self, issue_id: int, author_id: int, body: str, created_at: str) -> dict[str, Any] | None:
        with open_connection(self.db_path) as connection:
            issue_exists = connection.execute(
                "SELECT 1 FROM issues WHERE id = ?",
                (issue_id,),
            ).fetchone()
            if issue_exists is None:
                return None
            connection.execute(
                """
                INSERT INTO comments(issue_id, author_id, body, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (issue_id, author_id, body, created_at),
            )
            connection.execute(
                "UPDATE issues SET updated_at = ? WHERE id = ?",
                (created_at, issue_id),
            )
        return self.get_issue(issue_id)

    def get_dashboard_metrics(self, filters: dict[str, Any] | None = None) -> dict[str, Any]:
        filters = filters or {}
        where_clauses = []
        params: list[Any] = []

        if filters.get("project_id"):
            where_clauses.append("project_id = ?")
            params.append(filters["project_id"])
        if filters.get("assignee_id"):
            where_clauses.append("assignee_id = ?")
            params.append(filters["assignee_id"])
        if filters.get("priority"):
            where_clauses.append("priority = ?")
            params.append(filters["priority"])
        if filters.get("status"):
            where_clauses.append("status = ?")
            params.append(filters["status"])
        if filters.get("query"):
            where_clauses.append("id IN (SELECT issues.id FROM issues JOIN projects ON projects.id = issues.project_id WHERE issues.title LIKE ? OR issues.description LIKE ? OR projects.name LIKE ?)")
            needle = f"%{filters['query']}%"
            params.extend([needle, needle, needle])

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        today = date.today().isoformat()

        with open_connection(self.db_path) as connection:
            row = connection.execute(
                f"""
                SELECT
                    COUNT(*) AS total_issues,
                    SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS active_issues,
                    SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS completed_issues,
                    SUM(CASE WHEN blocked = 1 AND status NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS blocked_issues,
                    SUM(CASE WHEN due_date IS NOT NULL AND due_date >= date(?) AND due_date <= date(?, '+7 day') AND status NOT IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) AS due_soon,
                    SUM(CASE WHEN status IN ('Open', 'In Progress', 'Reopened') THEN story_points ELSE 0 END) AS flow_load
                FROM issues
                {where_sql}
                """,
                [today, today, *params],
            ).fetchone()
        return dict(row)

    def _serialize_issue_row(self, row: Any) -> dict[str, Any]:
        issue = dict(row)
        issue["issue_key"] = f"{issue['project_key']}-{issue['sequence_no']}"
        issue["blocked"] = bool(issue["blocked"])
        issue["status"] = normalize_status(issue["status"])
        issue["is_done"] = is_done_status(issue["status"])
        return issue
