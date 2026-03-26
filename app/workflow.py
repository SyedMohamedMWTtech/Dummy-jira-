from __future__ import annotations

from typing import Any


STATUS_OPEN = "Open"
STATUS_IN_PROGRESS = "In Progress"
STATUS_RESOLVED = "Resolved"
STATUS_REOPENED = "Reopened"
STATUS_CLOSED = "Closed"

STATUS_CATEGORY_TODO = "To Do"
STATUS_CATEGORY_IN_PROGRESS = "In Progress"
STATUS_CATEGORY_DONE = "Done"

WORKFLOW_STATUSES = (
    STATUS_OPEN,
    STATUS_IN_PROGRESS,
    STATUS_RESOLVED,
    STATUS_REOPENED,
    STATUS_CLOSED,
)

STATUS_CATEGORIES = {
    STATUS_OPEN: STATUS_CATEGORY_TODO,
    STATUS_IN_PROGRESS: STATUS_CATEGORY_IN_PROGRESS,
    STATUS_RESOLVED: STATUS_CATEGORY_DONE,
    STATUS_REOPENED: STATUS_CATEGORY_TODO,
    STATUS_CLOSED: STATUS_CATEGORY_DONE,
}

STATUS_COLORS = {
    STATUS_OPEN: "#4C6E91",
    STATUS_IN_PROGRESS: "#F3C74F",
    STATUS_RESOLVED: "#1F8F3A",
    STATUS_REOPENED: "#4C6E91",
    STATUS_CLOSED: "#1F8F3A",
}

WORKFLOW_TRANSITIONS = (
    {
        "id": "create-issue",
        "name": "Create Issue",
        "from": None,
        "to": STATUS_OPEN,
        "style": "entry",
    },
    {
        "id": "start-progress-open",
        "name": "Start Progress",
        "from": STATUS_OPEN,
        "to": STATUS_IN_PROGRESS,
        "style": "primary",
    },
    {
        "id": "stop-progress",
        "name": "Stop Progress",
        "from": STATUS_IN_PROGRESS,
        "to": STATUS_OPEN,
        "style": "return",
    },
    {
        "id": "resolve-open",
        "name": "Resolve Issue",
        "from": STATUS_OPEN,
        "to": STATUS_RESOLVED,
        "style": "primary",
    },
    {
        "id": "resolve-progress",
        "name": "Resolve Issue",
        "from": STATUS_IN_PROGRESS,
        "to": STATUS_RESOLVED,
        "style": "progress",
    },
    {
        "id": "resolve-reopened",
        "name": "Resolve Issue",
        "from": STATUS_REOPENED,
        "to": STATUS_RESOLVED,
        "style": "recovery",
    },
    {
        "id": "close-open",
        "name": "Close Issue",
        "from": STATUS_OPEN,
        "to": STATUS_CLOSED,
        "style": "closing",
    },
    {
        "id": "close-progress",
        "name": "Close Issue",
        "from": STATUS_IN_PROGRESS,
        "to": STATUS_CLOSED,
        "style": "closing",
    },
    {
        "id": "close-resolved",
        "name": "Close Issue",
        "from": STATUS_RESOLVED,
        "to": STATUS_CLOSED,
        "style": "closing",
    },
    {
        "id": "reopen-resolved",
        "name": "Reopen Issue",
        "from": STATUS_RESOLVED,
        "to": STATUS_REOPENED,
        "style": "return",
    },
    {
        "id": "reopen-closed",
        "name": "Reopen Issue",
        "from": STATUS_CLOSED,
        "to": STATUS_REOPENED,
        "style": "return",
    },
    {
        "id": "start-progress-reopened",
        "name": "Start Progress",
        "from": STATUS_REOPENED,
        "to": STATUS_IN_PROGRESS,
        "style": "recovery",
    },
)

LEGACY_STATUS_MAP = {
    "Backlog": STATUS_OPEN,
    "Ready": STATUS_OPEN,
    "In Review": STATUS_RESOLVED,
    "Done": STATUS_CLOSED,
}


def build_workflow_definition() -> dict[str, Any]:
    return {
        "statuses": [
            {
                "name": status,
                "category": STATUS_CATEGORIES[status],
                "color": STATUS_COLORS[status],
            }
            for status in WORKFLOW_STATUSES
        ],
        "transitions": list(WORKFLOW_TRANSITIONS),
    }


def allowed_transitions_for(status: str) -> list[dict[str, Any]]:
    return [transition for transition in WORKFLOW_TRANSITIONS if transition["from"] == status]


def transition_by_id(transition_id: str) -> dict[str, Any] | None:
    for transition in WORKFLOW_TRANSITIONS:
        if transition["id"] == transition_id:
            return transition
    return None


def normalize_status(status: str) -> str:
    return LEGACY_STATUS_MAP.get(status, status)


def is_done_status(status: str) -> bool:
    return STATUS_CATEGORIES.get(status) == STATUS_CATEGORY_DONE
