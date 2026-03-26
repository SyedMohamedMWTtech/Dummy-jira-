# FlowForge

FlowForge is a modern Jira-style workflow application built in Python with a lightweight architecture: standard-library WSGI server, SQLite persistence, a dedicated workflow-builder page, and a broader issue workspace view.

## What it includes

- Portfolio-style workspace with projects, assignees, and live workload visibility
- Dedicated Jira-like workflow builder with add-node, add-transition, labeling, preview, and image export
- Jira-style workflow states: `Open`, `In Progress`, `Resolved`, `Reopened`, and `Closed`
- Named transitions such as `Start Progress`, `Resolve Issue`, `Close Issue`, and `Reopen Issue`
- Drag-and-drop transitions, quick issue creation, comments, and inline updates
- SQLite-backed persistence with indexed queries and seeded demo data
- No external Python dependencies required

## Run locally

```bash
python3 run.py
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080) for the dedicated workflow builder.

Additional routes:

- `http://127.0.0.1:8080/workflow-preview` for the read-only preview tab
- `http://127.0.0.1:8080/workspace` for the broader issue workspace view

## Verify

```bash
python3 -m unittest discover -s tests -v
```

## Architecture

- `app/database.py`: schema creation and optimized SQLite connection settings
- `app/repository.py`: data access layer for projects, members, issues, comments, and dashboard metrics
- `app/services.py`: validation and workflow business logic
- `app/server.py`: WSGI app and JSON API routes
- `static/`: responsive board UI, styling, and client-side interactions

## Notes

- Data is stored in `data/flowforge.db`
- Demo data is seeded automatically on first run
- The project is intentionally dependency-light so it starts fast on a clean Python install
