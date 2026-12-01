# Kanban Studio

Project boards with an AI assistant: accounts, multiple boards per user, editable columns, cards with priority and due dates, search and filters, and day or night colors.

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

Sign in with the demo account `user` / `password`, or register your own account from the sign-in screen. Sessions use an HttpOnly cookie, so you stay signed in across reloads and tabs until you log out. Boards, account settings, and the theme choice are stored in SQLite.

Stop with `.\scripts\stop.ps1` on Windows or `./scripts/stop.sh` on macOS and Linux.

The database is stored in the Docker volume `pm-data` and survives container restarts.

The backend API can be explored at <http://localhost:8000/docs>.

The root `.env` file is passed to the Docker container.
