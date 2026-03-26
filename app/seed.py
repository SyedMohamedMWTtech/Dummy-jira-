from __future__ import annotations

from datetime import date, datetime, timedelta
from pathlib import Path

from .database import open_connection


def seed_demo_data(db_path: Path) -> None:
    with open_connection(db_path) as connection:
        project_count = connection.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
        if project_count:
            return

        members = [
            ("Avery Chen", "Product Lead", "avery.chen@flowforge.dev", "#255f85"),
            ("Nina Patel", "Engineering Manager", "nina.patel@flowforge.dev", "#ff7a59"),
            ("Marcus Reed", "Backend Engineer", "marcus.reed@flowforge.dev", "#5c4dff"),
            ("Sofia Alvarez", "Frontend Engineer", "sofia.alvarez@flowforge.dev", "#17a87f"),
            ("Jordan Kim", "QA Strategist", "jordan.kim@flowforge.dev", "#f5a524"),
        ]
        connection.executemany(
            """
            INSERT INTO members(full_name, role, email, avatar_color)
            VALUES (?, ?, ?, ?)
            """,
            members,
        )

        projects = [
            (
                "FLOW",
                "FlowForge Core",
                "Internal workflow platform for cross-functional delivery orchestration.",
                "Avery Chen",
                "#255f85",
            ),
            (
                "NOVA",
                "Nova Experience",
                "Customer-facing productivity suite with analytics and automation modules.",
                "Nina Patel",
                "#ff7a59",
            ),
        ]
        connection.executemany(
            """
            INSERT INTO projects(project_key, name, description, lead_name, accent_color)
            VALUES (?, ?, ?, ?, ?)
            """,
            projects,
        )

        member_ids = {
            row["email"]: row["id"]
            for row in connection.execute("SELECT id, email FROM members")
        }
        project_ids = {
            row["project_key"]: row["id"]
            for row in connection.execute("SELECT id, project_key FROM projects")
        }

        now = datetime.now().replace(microsecond=0)
        due_today = date.today()
        issues = [
            (
                project_ids["FLOW"],
                101,
                "Model Jira-style workflow builder",
                "Create a visual workflow designer with named transitions, status categories, and diagram-level visibility.",
                "Open",
                "High",
                "Story",
                5,
                member_ids["sofia.alvarez@flowforge.dev"],
                member_ids["avery.chen@flowforge.dev"],
                0,
                due_today + timedelta(days=6),
                now - timedelta(days=4),
                now - timedelta(days=1, hours=3),
            ),
            (
                project_ids["FLOW"],
                102,
                "Implement transition validation engine",
                "Only allow issue movement through valid workflow transitions such as Start Progress, Resolve Issue, and Reopen Issue.",
                "Open",
                "Highest",
                "Story",
                8,
                member_ids["marcus.reed@flowforge.dev"],
                member_ids["nina.patel@flowforge.dev"],
                1,
                due_today + timedelta(days=3),
                now - timedelta(days=6),
                now - timedelta(hours=9),
            ),
            (
                project_ids["FLOW"],
                103,
                "Refactor workflow query service",
                "Replace per-column queries with a single indexed board query to reduce page load time.",
                "In Progress",
                "Medium",
                "Task",
                3,
                member_ids["marcus.reed@flowforge.dev"],
                member_ids["nina.patel@flowforge.dev"],
                0,
                due_today + timedelta(days=2),
                now - timedelta(days=2, hours=5),
                now - timedelta(hours=2),
            ),
            (
                project_ids["FLOW"],
                104,
                "Ship issue details side panel",
                "Expose comments, due dates, and assignee controls without navigating away from the board.",
                "Resolved",
                "High",
                "Story",
                5,
                member_ids["sofia.alvarez@flowforge.dev"],
                member_ids["avery.chen@flowforge.dev"],
                0,
                due_today + timedelta(days=1),
                now - timedelta(days=3),
                now - timedelta(hours=6),
            ),
            (
                project_ids["FLOW"],
                105,
                "Seed realistic demo workspace",
                "Generate representative teams, issues, and comments so the product feels alive on first run.",
                "Closed",
                "Low",
                "Task",
                2,
                member_ids["jordan.kim@flowforge.dev"],
                member_ids["avery.chen@flowforge.dev"],
                0,
                due_today - timedelta(days=1),
                now - timedelta(days=8),
                now - timedelta(days=2),
            ),
            (
                project_ids["NOVA"],
                201,
                "Introduce executive portfolio summary",
                "Summarize sprint health, throughput, and burn-down signals for leadership reviews.",
                "Open",
                "Medium",
                "Epic",
                13,
                member_ids["nina.patel@flowforge.dev"],
                member_ids["avery.chen@flowforge.dev"],
                0,
                due_today + timedelta(days=10),
                now - timedelta(days=1, hours=4),
                now - timedelta(hours=20),
            ),
            (
                project_ids["NOVA"],
                202,
                "Improve board drag interactions",
                "Add optimistic transitions and subtle drag previews to make status changes feel instant.",
                "In Progress",
                "High",
                "Story",
                5,
                member_ids["sofia.alvarez@flowforge.dev"],
                member_ids["nina.patel@flowforge.dev"],
                0,
                due_today + timedelta(days=5),
                now - timedelta(days=2),
                now - timedelta(hours=5),
            ),
            (
                project_ids["NOVA"],
                203,
                "Close regression on assignee filters",
                "Ensure assignee filters stay applied after comments and inline edits.",
                "Reopened",
                "Highest",
                "Bug",
                3,
                member_ids["jordan.kim@flowforge.dev"],
                member_ids["nina.patel@flowforge.dev"],
                0,
                due_today - timedelta(days=2),
                now - timedelta(days=6),
                now - timedelta(days=1, hours=7),
            ),
        ]

        connection.executemany(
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
            [
                (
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
                    due_date.isoformat(),
                    created_at.isoformat(),
                    updated_at.isoformat(),
                )
                for (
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
                    updated_at,
                ) in issues
            ],
        )

        issue_ids = {
            f"{row['project_key']}-{row['sequence_no']}": row["id"]
            for row in connection.execute(
                """
                SELECT issues.id, issues.sequence_no, projects.project_key
                FROM issues
                JOIN projects ON projects.id = issues.project_id
                """
            )
        }

        comments = [
            (
                issue_ids["FLOW-102"],
                member_ids["nina.patel@flowforge.dev"],
                "We should treat stalled reviews as a service-level risk, not just a notification edge case.",
                now - timedelta(hours=10),
            ),
            (
                issue_ids["FLOW-103"],
                member_ids["marcus.reed@flowforge.dev"],
                "The combined query is down to 24 ms locally after indexing project and status together.",
                now - timedelta(hours=3),
            ),
            (
                issue_ids["FLOW-104"],
                member_ids["sofia.alvarez@flowforge.dev"],
                "Drawer interactions are stable on desktop. I still need to tighten the mobile sheet behavior.",
                now - timedelta(hours=5),
            ),
            (
                issue_ids["NOVA-202"],
                member_ids["jordan.kim@flowforge.dev"],
                "Please keep optimistic state updates reversible if the server rejects a transition.",
                now - timedelta(hours=4),
            ),
        ]
        connection.executemany(
            """
            INSERT INTO comments(issue_id, author_id, body, created_at)
            VALUES (?, ?, ?, ?)
            """,
            [(issue_id, author_id, body, created_at.isoformat()) for issue_id, author_id, body, created_at in comments],
        )
