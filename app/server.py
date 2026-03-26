from __future__ import annotations

import json
import mimetypes
import traceback
from pathlib import Path
from urllib.parse import parse_qs

from .config import Settings, get_settings
from .database import initialize_database
from .seed import seed_demo_data
from .services import NotFoundError, ValidationError, WorkflowError, WorkflowService


class WorkflowWSGIApp:
    def __init__(self, settings: Settings):
        self.settings = settings
        initialize_database(settings.db_path)
        seed_demo_data(settings.db_path)
        self.service = WorkflowService(settings.db_path)

    def __call__(self, environ, start_response):
        method = environ["REQUEST_METHOD"].upper()
        path = environ.get("PATH_INFO", "/")

        try:
            if path == "/" and method == "GET":
                return self._serve_page("index.html", start_response)
            if path == "/home" and method == "GET":
                return self._serve_page("index.html", start_response)
            if path == "/workspace" and method == "GET":
                return self._serve_page("index.html", start_response)
            if path == "/workflow-builder" and method == "GET":
                return self._serve_page("workflow-builder.html", start_response)
            if path == "/workflow-preview" and method == "GET":
                return self._serve_page("workflow-preview.html", start_response)
            if path.startswith("/static/") and method == "GET":
                return self._serve_static(path, start_response)
            if path == "/health" and method == "GET":
                return self._json_response(start_response, 200, {"ok": True, "app": self.settings.app_name})
            if path == "/api/bootstrap" and method == "GET":
                filters = self._parse_query(environ)
                return self._json_response(start_response, 200, self.service.bootstrap(filters))
            if path == "/api/issues" and method == "POST":
                payload = self._parse_json_body(environ)
                issue = self.service.create_issue(payload)
                return self._json_response(start_response, 201, issue)
            if path.startswith("/api/issues/"):
                return self._handle_issue_routes(path, method, environ, start_response)
            return self._json_response(start_response, 404, {"error": "Route not found."})
        except WorkflowError as exc:
            return self._json_response(start_response, exc.status_code, {"error": str(exc)})
        except Exception:
            traceback.print_exc()
            return self._json_response(
                start_response,
                500,
                {"error": "An unexpected error occurred while handling the request."},
            )

    def _handle_issue_routes(self, path: str, method: str, environ, start_response):
        parts = [part for part in path.split("/") if part]
        if len(parts) < 3:
            return self._json_response(start_response, 404, {"error": "Route not found."})
        issue_id = self._parse_issue_id(parts[2])

        if len(parts) == 3:
            if method == "GET":
                return self._json_response(start_response, 200, self.service.get_issue(issue_id))
            if method == "PATCH":
                payload = self._parse_json_body(environ)
                issue = self.service.update_issue(issue_id, payload)
                return self._json_response(start_response, 200, issue)
            return self._json_response(start_response, 405, {"error": "Method not allowed."})

        if len(parts) == 4 and parts[3] == "transition" and method == "POST":
            payload = self._parse_json_body(environ)
            issue = self.service.transition_issue(issue_id, str(payload.get("transition_id", "")).strip())
            return self._json_response(start_response, 200, issue)

        if len(parts) == 4 and parts[3] == "comments" and method == "POST":
            payload = self._parse_json_body(environ)
            issue = self.service.add_comment(issue_id, payload)
            return self._json_response(start_response, 200, issue)

        return self._json_response(start_response, 404, {"error": "Route not found."})

    def _serve_page(self, filename: str, start_response):
        page_path = self.settings.static_dir / filename
        return self._serve_file(page_path, start_response, content_type="text/html; charset=utf-8")

    def _serve_static(self, path: str, start_response):
        relative_path = path.removeprefix("/static/")
        file_path = (self.settings.static_dir / relative_path).resolve()
        static_root = self.settings.static_dir.resolve()
        if not str(file_path).startswith(str(static_root)):
            return self._json_response(start_response, 403, {"error": "Forbidden."})
        return self._serve_file(file_path, start_response)

    def _serve_file(self, file_path: Path, start_response, content_type: str | None = None):
        if not file_path.exists() or not file_path.is_file():
            return self._json_response(start_response, 404, {"error": "File not found."})
        media_type = content_type or f"{mimetypes.guess_type(file_path.name)[0] or 'application/octet-stream'}"
        body = file_path.read_bytes()
        headers = [
            ("Content-Type", media_type),
            ("Content-Length", str(len(body))),
            ("Cache-Control", "no-cache"),
        ]
        start_response("200 OK", headers)
        return [body]

    def _parse_query(self, environ) -> dict[str, str]:
        parsed = parse_qs(environ.get("QUERY_STRING", ""), keep_blank_values=False)
        return {key: values[-1] for key, values in parsed.items() if values}

    def _parse_json_body(self, environ) -> dict:
        length = int(environ.get("CONTENT_LENGTH") or 0)
        if length == 0:
            return {}
        raw_body = environ["wsgi.input"].read(length)
        if not raw_body:
            return {}
        return json.loads(raw_body.decode("utf-8"))

    def _parse_issue_id(self, raw_issue_id: str) -> int:
        try:
            return int(raw_issue_id)
        except ValueError as exc:
            raise ValidationError("issue_id must be an integer.") from exc

    def _json_response(self, start_response, status_code: int, payload: dict | list):
        body = json.dumps(payload, ensure_ascii=True).encode("utf-8")
        start_response(
            f"{status_code} {self._reason_phrase(status_code)}",
            [
                ("Content-Type", "application/json; charset=utf-8"),
                ("Content-Length", str(len(body))),
                ("Cache-Control", "no-cache"),
            ],
        )
        return [body]

    def _reason_phrase(self, status_code: int) -> str:
        phrases = {
            200: "OK",
            201: "Created",
            400: "Bad Request",
            403: "Forbidden",
            404: "Not Found",
            405: "Method Not Allowed",
            422: "Unprocessable Entity",
            500: "Internal Server Error",
        }
        return phrases.get(status_code, "OK")


def create_app(settings: Settings | None = None) -> WorkflowWSGIApp:
    return WorkflowWSGIApp(settings or get_settings())
