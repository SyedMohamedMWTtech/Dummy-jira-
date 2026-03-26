from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from typing import Any

from .repository import WorkflowRepository
from .workflow import (
    WORKFLOW_STATUSES,
    STATUS_CATEGORIES,
    allowed_transitions_for,
    build_workflow_definition,
    is_done_status,
    normalize_status,
    transition_by_id,
)

PRIORITIES = ("Highest", "High", "Medium", "Low")
ISSUE_TYPES = ("Epic", "Story", "Task", "Bug")


class WorkflowError(Exception):
    status_code = 400


class NotFoundError(WorkflowError):
    status_code = 404


class ValidationError(WorkflowError):
    status_code = 422


@dataclass
class WorkflowService:
    db_path: Path

    def __post_init__(self) -> None:
        self.repository = WorkflowRepository(self.db_path)
        self.repository.normalize_legacy_statuses()

    def bootstrap(self, raw_filters: dict[str, Any] | None = None) -> dict[str, Any]:
        filters = self._normalize_filters(raw_filters or {})
        projects = self.repository.list_projects()
        members = self.repository.list_members()
        issues = self.repository.list_issues(filters)
        metrics = self.repository.get_dashboard_metrics(filters)
        return {
            "meta": {
                "statuses": list(WORKFLOW_STATUSES),
                "priorities": list(PRIORITIES),
                "issue_types": list(ISSUE_TYPES),
                "workflow": build_workflow_definition(),
            },
            "filters": filters,
            "projects": projects,
            "members": members,
            "dashboard": {
                "total_issues": metrics["total_issues"] or 0,
                "active_issues": metrics["active_issues"] or 0,
                "completed_issues": metrics["completed_issues"] or 0,
                "blocked_issues": metrics["blocked_issues"] or 0,
                "due_soon": metrics["due_soon"] or 0,
                "flow_load": metrics["flow_load"] or 0,
                "completion_rate": self._completion_rate(metrics),
            },
            "issues": self._sort_issues(issues),
        }

    def get_issue(self, issue_id: int) -> dict[str, Any]:
        issue = self.repository.get_issue(issue_id)
        if issue is None:
            raise NotFoundError("Issue not found.")
        return self._decorate_issue(issue)

    def create_issue(self, payload: dict[str, Any]) -> dict[str, Any]:
        normalized = self._normalize_issue_payload(payload, creating=True)
        issue = self.repository.create_issue(normalized)
        return self._decorate_issue(issue)

    def update_issue(self, issue_id: int, payload: dict[str, Any]) -> dict[str, Any]:
        self.get_issue(issue_id)
        normalized = self._normalize_issue_payload(payload, creating=False)
        if not normalized:
            raise ValidationError("No valid fields were provided for update.")
        normalized["updated_at"] = self._now()
        issue = self.repository.update_issue(issue_id, normalized)
        if issue is None:
            raise NotFoundError("Issue not found.")
        return self._decorate_issue(issue)

    def transition_issue(self, issue_id: int, transition_id: str) -> dict[str, Any]:
        issue = self.get_issue(issue_id)
        transition = transition_by_id(transition_id)
        if transition is None:
            raise ValidationError("Invalid workflow transition.")
        if transition["from"] != issue["status"]:
            raise ValidationError("Transition is not allowed from the current status.")
        return self.update_issue(issue_id, {"status": transition["to"]})

    def add_comment(self, issue_id: int, payload: dict[str, Any]) -> dict[str, Any]:
        author_id = self._as_int(payload.get("author_id"), "author_id")
        body = str(payload.get("body", "")).strip()
        if not body:
            raise ValidationError("Comment body is required.")
        issue = self.repository.add_comment(issue_id, author_id, body, self._now())
        if issue is None:
            raise NotFoundError("Issue not found.")
        return self._decorate_issue(issue)

    def _normalize_filters(self, raw_filters: dict[str, Any]) -> dict[str, Any]:
        filters: dict[str, Any] = {}
        if raw_filters.get("project_id"):
            filters["project_id"] = self._as_int(raw_filters.get("project_id"), "project_id")
        if raw_filters.get("assignee_id"):
            filters["assignee_id"] = self._as_int(raw_filters.get("assignee_id"), "assignee_id")
        if raw_filters.get("priority"):
            priority = str(raw_filters["priority"]).strip()
            if priority not in PRIORITIES:
                raise ValidationError("Invalid priority filter.")
            filters["priority"] = priority
        if raw_filters.get("status"):
            status = str(raw_filters["status"]).strip()
            if status not in WORKFLOW_STATUSES:
                raise ValidationError("Invalid status filter.")
            filters["status"] = status
        if raw_filters.get("query"):
            filters["query"] = str(raw_filters["query"]).strip()
        return filters

    def _normalize_issue_payload(self, payload: dict[str, Any], *, creating: bool) -> dict[str, Any]:
        normalized: dict[str, Any] = {}

        def maybe_assign(field: str, value: Any) -> None:
            if value is not None:
                normalized[field] = value

        if creating or "project_id" in payload:
            project_id = self._as_int(payload.get("project_id"), "project_id")
            self._ensure_project_exists(project_id)
            maybe_assign("project_id", project_id)
        if creating or "title" in payload:
            title = str(payload.get("title", "")).strip()
            if not title:
                raise ValidationError("Issue title is required.")
            maybe_assign("title", title)
        if creating or "description" in payload:
            description = str(payload.get("description", "")).strip()
            maybe_assign("description", description)
        if creating or "status" in payload:
            status = normalize_status(str(payload.get("status", "Open")).strip())
            if status not in WORKFLOW_STATUSES:
                raise ValidationError("Invalid workflow status.")
            maybe_assign("status", status)
        if creating or "priority" in payload:
            priority = str(payload.get("priority", "Medium")).strip()
            if priority not in PRIORITIES:
                raise ValidationError("Invalid issue priority.")
            maybe_assign("priority", priority)
        if creating or "issue_type" in payload:
            issue_type = str(payload.get("issue_type", "Task")).strip()
            if issue_type not in ISSUE_TYPES:
                raise ValidationError("Invalid issue type.")
            maybe_assign("issue_type", issue_type)
        if creating or "story_points" in payload:
            story_points = self._as_int(payload.get("story_points", 0), "story_points")
            if story_points < 0 or story_points > 40:
                raise ValidationError("Story points must be between 0 and 40.")
            maybe_assign("story_points", story_points)
        if creating or "assignee_id" in payload:
            assignee_id = payload.get("assignee_id")
            normalized_assignee_id = self._as_nullable_int(assignee_id, "assignee_id")
            if normalized_assignee_id is not None:
                self._ensure_member_exists(normalized_assignee_id, "assignee_id")
            normalized["assignee_id"] = normalized_assignee_id
        if creating or "reporter_id" in payload:
            reporter_value = payload.get("reporter_id")
            if reporter_value is not None or creating:
                reporter_id = self._as_int(reporter_value, "reporter_id")
                self._ensure_member_exists(reporter_id, "reporter_id")
                maybe_assign("reporter_id", reporter_id)
        if creating or "blocked" in payload:
            normalized["blocked"] = self._as_bool(payload.get("blocked", False))
        if creating or "due_date" in payload:
            normalized["due_date"] = self._normalize_date(payload.get("due_date"))

        if creating:
            normalized.setdefault("description", "")
            normalized.setdefault("status", "Open")
            normalized.setdefault("priority", "Medium")
            normalized.setdefault("issue_type", "Task")
            normalized.setdefault("story_points", 0)
            normalized.setdefault("assignee_id", None)
            normalized.setdefault("blocked", False)
            normalized["created_at"] = self._now()
            normalized["updated_at"] = normalized["created_at"]
        return normalized

    def _sort_issues(self, issues: list[dict[str, Any]]) -> list[dict[str, Any]]:
        status_order = {status: index for index, status in enumerate(WORKFLOW_STATUSES)}
        priority_order = {priority: index for index, priority in enumerate(PRIORITIES)}
        return sorted(
            [self._decorate_issue(issue) for issue in issues],
            key=lambda issue: (
                status_order.get(issue["status"], 999),
                priority_order.get(issue["priority"], 999),
                -self._sort_stamp(issue["updated_at"]).timestamp(),
            ),
        )

    def _completion_rate(self, metrics: dict[str, Any]) -> int:
        total = metrics["total_issues"] or 0
        completed = metrics["completed_issues"] or 0
        if total == 0:
            return 0
        return round((completed / total) * 100)

    def _normalize_date(self, value: Any) -> str | None:
        if value in (None, ""):
            return None
        try:
            return date.fromisoformat(str(value)).isoformat()
        except ValueError as exc:
            raise ValidationError("due_date must be a valid ISO date.") from exc

    def _as_int(self, value: Any, field_name: str) -> int:
        try:
            return int(value)
        except (TypeError, ValueError) as exc:
            raise ValidationError(f"{field_name} must be an integer.") from exc

    def _as_nullable_int(self, value: Any, field_name: str) -> int | None:
        if value in (None, "", "null"):
            return None
        return self._as_int(value, field_name)

    def _as_bool(self, value: Any) -> bool:
        if isinstance(value, bool):
            return value
        return str(value).strip().lower() in {"1", "true", "yes", "on"}

    def _ensure_project_exists(self, project_id: int) -> None:
        if not self.repository.project_exists(project_id):
            raise ValidationError("project_id does not reference an existing project.")

    def _ensure_member_exists(self, member_id: int, field_name: str) -> None:
        if not self.repository.member_exists(member_id):
            raise ValidationError(f"{field_name} does not reference an existing member.")

    def _sort_stamp(self, raw_value: str) -> datetime:
        return datetime.fromisoformat(raw_value)

    def _decorate_issue(self, issue: dict[str, Any]) -> dict[str, Any]:
        next_issue = dict(issue)
        next_issue["status"] = normalize_status(next_issue["status"])
        next_issue["status_category"] = STATUS_CATEGORIES[next_issue["status"]]
        next_issue["is_done"] = is_done_status(next_issue["status"])
        next_issue["allowed_transitions"] = allowed_transitions_for(next_issue["status"])
        return next_issue

    def _now(self) -> str:
        return datetime.now().replace(microsecond=0).isoformat()
