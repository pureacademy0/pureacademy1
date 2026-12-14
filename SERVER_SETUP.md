# PURE ACADEMY self-hosted server

The site now uses a small PowerShell server and stores account data in a private `data\users.json` file. No external service or package is required. Keep this server running for registration, login, admin access, and live-status updates.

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

## Hosting for multiple people

For remote access, run this server on a Windows machine reachable by the website, set `LISTEN_PREFIX` to an appropriate listener prefix, and put it behind HTTPS. Set `COOKIE_SECURE=true` when HTTPS is terminated by a reverse proxy. Do not expose the server over plain public HTTP. Configure the firewall/reverse proxy and persistent backups for the `data` folder. This implementation is intended for a small self-hosted site; it is not a substitute for a hardened, managed production deployment.

Course payment submissions and review status are stored in `data\users.json`. Students see a pending status after submitting a transaction ID and cannot open course class pages until an administrator signs in at `/admin/admin.html`, checks the transaction ID in **পেমেন্ট যাচাই**, and approves it. If the ID is incorrect, the administrator can cancel that submission; the student can then submit a new transaction ID. Keep the server running for submissions, reviews, and class-access checks.

The dashboard considers an active account online when it has sent a heartbeat within the last 75 seconds. User passwords are stored as salted PBKDF2 hashes. User sessions use persistent HttpOnly, SameSite cookies and stay signed in across browser and server restarts until the user logs out or the account is deactivated. Session token hashes are stored in `data\sessions.json`. Admin sessions use HttpOnly, SameSite cookies and expire after eight hours.
