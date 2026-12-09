import argparse
import sys
import threading

import uvicorn

from .app import create_app
from .settings import Settings


def _exit_on_stdin_eof(server: uvicorn.Server) -> None:
    """The shell holds our stdin. When it closes (shell quit or crashed), shut down."""

    def wait() -> None:
        try:
            while sys.stdin.buffer.read(1024):
                pass
        finally:
            server.should_exit = True

    threading.Thread(target=wait, name="stdin-watch", daemon=True).start()


def main() -> None:
    parser = argparse.ArgumentParser(prog="app-backend")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--token", help="Auth token (defaults to $APP_TOKEN). For local dev only.")
    parser.add_argument("--exit-on-stdin-eof", action="store_true", help="Used by the desktop shell.")
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()

    settings = Settings.from_env(args.token)
    app = create_app(settings)
    app.state.collections.start_auto_pull()  # pushes to the active collection show up without a restart
    config = uvicorn.Config(app, host=args.host, port=args.port, log_level="info")
    server = uvicorn.Server(config)
    if args.exit_on_stdin_eof:
        _exit_on_stdin_eof(server)
    server.run()


if __name__ == "__main__":
    main()
