from __future__ import annotations

import io
import json
import tempfile
import unittest
from pathlib import Path
from wsgiref.util import setup_testing_defaults

from app.config import BASE_DIR, Settings
from app.database import initialize_database
from app.seed import seed_demo_data
from app.server import create_app
from app.services import WorkflowService


class WorkflowServiceTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "test.db"
        initialize_database(self.db_path)
        seed_demo_data(self.db_path)
        self.service = WorkflowService(self.db_path)

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    def test_bootstrap_returns_expected_shape(self) -> None:
        payload = self.service.bootstrap()
        self.assertEqual(payload["meta"]["statuses"][0], "Open")
        self.assertGreaterEqual(payload["dashboard"]["total_issues"], 8)
        self.assertTrue(payload["projects"])
        self.assertTrue(payload["members"])
        self.assertIn("workflow", payload["meta"])

    def test_create_issue_generates_next_project_key(self) -> None:
        issue = self.service.create_issue(
            {
                "project_id": 1,
                "title": "Draft rollout playbook",
                "description": "Write the internal launch sequence for stakeholder communications.",
                "status": "Open",
                "priority": "Medium",
                "issue_type": "Task",
                "story_points": 3,
                "assignee_id": None,
                "reporter_id": 1,
                "blocked": False,
                "due_date": None,
            }
        )
        self.assertEqual(issue["issue_key"], "FLOW-106")


class WorkflowServerTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        temp_path = Path(self.temp_dir.name)
        settings = Settings(
            base_dir=BASE_DIR,
            data_dir=temp_path,
            static_dir=BASE_DIR / "static",
            db_path=temp_path / "app.db",
        )
        self.app = create_app(settings)

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    def test_bootstrap_endpoint(self) -> None:
        status, _, payload = self.invoke("GET", "/api/bootstrap")
        self.assertEqual(status, "200 OK")
        self.assertIn("issues", payload)
        self.assertIn("dashboard", payload)

    def test_workspace_route_serves_html(self) -> None:
        status, headers, payload = self.invoke_raw("GET", "/")
        self.assertEqual(status, "200 OK")
        self.assertIn(("Content-Type", "text/html; charset=utf-8"), headers)
        self.assertIn("Delivery Command Center", payload.decode("utf-8"))

    def test_workflow_builder_route_serves_html(self) -> None:
        status, headers, payload = self.invoke_raw("GET", "/workflow-builder")
        self.assertEqual(status, "200 OK")
        self.assertIn(("Content-Type", "text/html; charset=utf-8"), headers)
        self.assertIn("Workflow Builder", payload.decode("utf-8"))

    def test_workflow_preview_route_serves_html(self) -> None:
        status, headers, payload = self.invoke_raw("GET", "/workflow-preview")
        self.assertEqual(status, "200 OK")
        self.assertIn(("Content-Type", "text/html; charset=utf-8"), headers)
        self.assertIn("Workflow Preview", payload.decode("utf-8"))

    def test_transition_endpoint_moves_issue(self) -> None:
        status, _, payload = self.invoke("POST", "/api/issues/1/transition", {"transition_id": "start-progress-open"})
        self.assertEqual(status, "200 OK")
        self.assertEqual(payload["status"], "In Progress")

    def invoke(self, method: str, path: str, body: dict | None = None):
        status, headers, response = self.invoke_raw(method, path, body)
        payload = json.loads(response.decode("utf-8"))
        return status, headers, payload

    def invoke_raw(self, method: str, path: str, body: dict | None = None):
        environ = {}
        setup_testing_defaults(environ)
        raw_body = json.dumps(body).encode("utf-8") if body is not None else b""
        environ["REQUEST_METHOD"] = method
        environ["PATH_INFO"] = path
        environ["CONTENT_LENGTH"] = str(len(raw_body))
        environ["CONTENT_TYPE"] = "application/json"
        environ["wsgi.input"] = io.BytesIO(raw_body)
        captured: dict[str, object] = {}

        def start_response(status, headers):
            captured["status"] = status
            captured["headers"] = headers

        response = b"".join(self.app(environ, start_response))
        return captured["status"], captured["headers"], response


if __name__ == "__main__":
    unittest.main()
