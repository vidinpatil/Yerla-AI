This folder is runtime app storage for local development.

What lives here:
- `pod_system.db` and SQLite side files created by the backend
- local app state generated while running the repo in dev/test mode

What this folder is not:
- it is not frontend source code
- it is not safe to treat as disposable if you want to keep local data

Important behavior:
- the app recreates this folder if it is missing
- deleting it can reset local repo-backed app data
- packaged Tauri builds store runtime data in `%APPDATA%\\YERLA AI`, not here

Do not rename or remove this folder as part of source-code cleanup.
