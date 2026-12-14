# PURE ACADEMY server and deployment

The site uses a small PowerShell server and stores account data in a private data directory. Registration, login, admin access, payment review, and course access require this server to stay running.

Accounts created before this server was installed only exist in the browser that created them. They cannot be collected from other devices; students need to register with the server once. Their locally saved profile details are prefilled in the registration form where available.

## Start locally on Windows

Open PowerShell in the project folder and run:

```powershell
Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process -Force
.\server.ps1
```

Open the site only through the server: `http://127.0.0.1:8080/`. Do not open the HTML file directly or use VS Code Live Server; its different origin cannot reach this API.

The admin password is kept in the local `.admin-password` file encrypted for the Windows account that created it; it is excluded from Git and is never written in the source. To set or change it, run:

```powershell
$securePassword = Read-Host "New admin password" -AsSecureString
$securePassword | ConvertFrom-SecureString | Set-Content -LiteralPath .admin-password -Encoding ASCII
```

For this machine, the configured login is username `Ahasan` and the password you entered. Open `http://127.0.0.1:8080/` and visit `http://127.0.0.1:8080/admin/admin.html` for the dashboard. The student list and payment review are available separately at `/admin/students.html` and `/admin/payments.html`; all pages use the same admin session. The encrypted password file can only be read by the same Windows account on this machine. For another server account or host, provide `ADMIN_PASSWORD` as a process environment variable instead.

## Deploy on a Docker host

The included Docker setup can run on a VPS or any hosting provider that supports Docker containers. Static-only hosting (for example, uploading these files to a static site bucket) cannot run the login, registration, payment, or admin APIs.

1. Build/deploy this project from its root using `Dockerfile` (or `docker compose up --build -d` on a machine with Docker Compose).
2. Set `ADMIN_PASSWORD` as a private environment secret in the hosting dashboard. `ADMIN_USERNAME` defaults to `Ahasan`; set it if you want a different username. Never commit passwords or `.env` files.
3. Configure the host to send traffic to the container's `PORT`. The server binds to that port automatically. Terminate HTTPS at the hosting provider or reverse proxy and set `COOKIE_SECURE=true`.
4. Attach persistent storage at `/app/data` (or set `DATA_PATH` to the mounted directory). Without persistent storage, accounts, sessions, payment reviews, and uploaded course videos can be lost when the host replaces the container. Back up this directory.
5. Set the hosting health-check path to `/healthz`, if the provider supports health checks.

For a local Docker test, set a password without putting it in the command history, then start the container:

```powershell
$securePassword = Read-Host "Admin password" -AsSecureString
$env:ADMIN_PASSWORD = [Net.NetworkCredential]::new("", $securePassword).Password
docker compose up --build -d
```

Open `http://127.0.0.1:8080/` and `http://127.0.0.1:8080/admin/admin.html`. The bundled `docker-compose.yml` uses a named persistent volume and is convenient for testing on a Docker machine. On hosted platforms, configure the same persistent mount and environment variables in the provider settings. Do not expose the app directly over public plain HTTP; use the provider's HTTPS endpoint.

The server seeds `course-videos.json` into a new data directory from the bundled defaults. If migrating an existing deployment, copy its `users.json`, `sessions.json`, `course-videos.json`, and any uploaded `Videos` folder into the persistent data directory before starting the new deployment. Existing seed videos remain in the image; uploaded videos are written to the persistent data directory.

Course payment submissions and review status are stored in `users.json` under the configured data directory. Students see a pending status after submitting a transaction ID and cannot open course class pages until an administrator signs in at `/admin/admin.html`, checks the transaction ID in **পেমেন্ট যাচাই**, and approves it. If the ID is incorrect, the administrator can cancel that submission; the student can then submit a new transaction ID.

The dashboard considers an active account online when it has sent a heartbeat within the last 75 seconds. User passwords are stored as salted PBKDF2 hashes. User sessions use persistent HttpOnly, SameSite cookies and stay signed in across browser and server restarts until the user logs out or the account is deactivated. Session token hashes are stored in `sessions.json`. Admin sessions use HttpOnly, SameSite cookies and expire after eight hours.
