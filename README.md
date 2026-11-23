# Project Management MVP

## Run

Windows:

```powershell
.\scripts\start.ps1
```

macOS or Linux:

```sh
./scripts/start.sh
```

Open <http://localhost:8000>.

Sign in with `user` / `password`. The demo login is a client-side gate, not a security boundary. The backend board API now stores changes in SQLite; the frontend will use that API in Part 7.

Stop with `.\scripts\stop.ps1` on Windows or `./scripts/stop.sh` on macOS and Linux.

The database is stored in the Docker volume `pm-data` and survives container restarts.

The backend API can be explored at <http://localhost:8000/docs>.

The root `.env` file is passed to the Docker container.
