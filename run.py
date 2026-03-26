from __future__ import annotations

from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

from app.config import get_settings
from app.server import create_app


class ThreadingWSGIServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True


def main() -> None:
    settings = get_settings()
    app = create_app(settings)
    with make_server(settings.host, settings.port, app, server_class=ThreadingWSGIServer) as server:
        print(f"{settings.app_name} is running on http://{settings.host}:{settings.port}")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print(f"\n{settings.app_name} stopped.")


if __name__ == "__main__":
    main()
